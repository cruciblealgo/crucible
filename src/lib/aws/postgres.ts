import { Pool, type PoolClient, type QueryResult } from 'pg';

const TRANSIENT_PG_CODES = new Set(['57P01', '57P02', '57P03', '08001', '08003', '08006', '40001']);
const TRANSIENT_PG_MESSAGES = [
  'connection terminated unexpectedly',
  'server closed the connection unexpectedly',
  'econnreset',
  'etimedout',
  'timeout expired',
  'remaining connection slots are reserved',
];

let _pool: Pool | null = null;

function buildConnectionString(): string | undefined {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const host = process.env.AWS_RDS_HOST;
  const user = process.env.AWS_RDS_MASTER_USER;
  const password = process.env.AWS_RDS_MASTER_PASSWORD;
  const db = process.env.AWS_RDS_DB_NAME || 'crucible';
  const port = process.env.AWS_RDS_PORT || '5432';
  if (host && user && password) {
    return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${db}`;
  }
  return undefined;
}

export function getPgPool(): Pool {
  if (_pool) return _pool;
  const connectionString = buildConnectionString();
  if (!connectionString) {
    throw new Error(
      'Missing AWS RDS PostgreSQL configuration: set DATABASE_URL or AWS_RDS_HOST/AWS_RDS_MASTER_USER/AWS_RDS_MASTER_PASSWORD.'
    );
  }

  _pool = new Pool({
    connectionString,
    ssl: connectionString.includes('localhost') || connectionString.includes('127.0.0.1')
      ? false
      : { rejectUnauthorized: false },
    max: Number(process.env.PG_POOL_MAX || 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  _pool.on('error', (err) => {
    console.error('[AWS-RDS] Unexpected idle client error:', err.message);
  });

  return _pool;
}

export async function resetPgPool(): Promise<void> {
  if (_pool) {
    await _pool.end().catch(() => {});
    _pool = null;
  }
}

function isTransientPgError(err: any): boolean {
  if (!err) return false;
  if (err.code && TRANSIENT_PG_CODES.has(String(err.code).toUpperCase())) return true;
  const msg = String(err.message || '').toLowerCase();
  return TRANSIENT_PG_MESSAGES.some((m) => msg.includes(m));
}

export async function executePgWithRetry<T>(
  op: () => Promise<T>,
  maxRetries = 3,
  baseDelayMs = 120
): Promise<T> {
  let lastErr: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await op();
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries && isTransientPgError(err)) {
        const delay = baseDelayMs * Math.pow(2, attempt) + Math.floor(Math.random() * 40);
        await new Promise((r) => setTimeout(r, delay));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

function sanitizeIdentifier(ident: string): string {
  const clean = ident.trim().replace(/^["']|["']$/g, '');
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*(\.[a-zA-Z_][a-zA-Z0-9_]*)?$/.test(clean)) {
    throw new Error(`Invalid SQL identifier: ${ident}`);
  }
  return clean
    .split('.')
    .map((part) => `"${part}"`)
    .join('.');
}

function parseSelectColumns(columns?: string): string {
  if (!columns || columns.trim() === '*') return '*';
  // Strip PostgREST embedded resource syntax if simple, or map column list
  const parts = columns
    .split(',')
    .map((c) => c.trim())
    .filter((c) => c && !c.includes('('));
  if (parts.length === 0) return '*';
  return parts.map((c) => (c === '*' ? '*' : sanitizeIdentifier(c))).join(', ');
}

type FilterClause = {
  type: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'is' | 'ilike' | 'like' | 'contains' | 'not' | 'or';
  column?: string;
  op?: string;
  value: any;
};

export interface PgQueryResult<T = any> {
  data: T | null;
  error: { message: string; code?: string; details?: string } | null;
  count?: number | null;
}

class PostgresQueryBuilder<T = any> implements PromiseLike<PgQueryResult<T>> {
  private table: string;
  private userId: string | null;
  private isServiceRole: boolean;
  private mode: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private selectCols = '*';
  private wantReturning = false;
  private countMode: 'exact' | 'planned' | 'estimated' | null = null;
  private headOnly = false;
  private payload: any = null;
  private upsertOptions: { onConflict?: string; ignoreDuplicates?: boolean } = {};
  private filters: FilterClause[] = [];
  private orders: Array<{ column: string; ascending: boolean; nullsFirst?: boolean }> = [];
  private limitVal: number | null = null;
  private offsetVal: number | null = null;
  private singleMode: 'none' | 'single' | 'maybeSingle' = 'none';

  constructor(table: string, userId: string | null, isServiceRole: boolean) {
    this.table = table;
    this.userId = userId;
    this.isServiceRole = isServiceRole;
  }

  select(columns = '*', options?: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean }): this {
    if (this.mode === 'select') {
      this.selectCols = parseSelectColumns(columns);
    } else {
      this.wantReturning = true;
      this.selectCols = parseSelectColumns(columns);
    }
    if (options?.count) this.countMode = options.count;
    if (options?.head) this.headOnly = true;
    return this;
  }

  insert(values: any | any[]): this {
    this.mode = 'insert';
    this.payload = values;
    return this;
  }

  update(values: Record<string, any>): this {
    this.mode = 'update';
    this.payload = values;
    return this;
  }

  upsert(
    values: any | any[],
    options?: { onConflict?: string; ignoreDuplicates?: boolean }
  ): this {
    this.mode = 'upsert';
    this.payload = values;
    this.upsertOptions = options || {};
    return this;
  }

  delete(): this {
    this.mode = 'delete';
    return this;
  }

  eq(column: string, value: any): this {
    this.filters.push({ type: 'eq', column, value });
    return this;
  }

  neq(column: string, value: any): this {
    this.filters.push({ type: 'neq', column, value });
    return this;
  }

  gt(column: string, value: any): this {
    this.filters.push({ type: 'gt', column, value });
    return this;
  }

  gte(column: string, value: any): this {
    this.filters.push({ type: 'gte', column, value });
    return this;
  }

  lt(column: string, value: any): this {
    this.filters.push({ type: 'lt', column, value });
    return this;
  }

  lte(column: string, value: any): this {
    this.filters.push({ type: 'lte', column, value });
    return this;
  }

  in(column: string, values: any[]): this {
    this.filters.push({ type: 'in', column, value: values });
    return this;
  }

  is(column: string, value: null | boolean): this {
    this.filters.push({ type: 'is', column, value });
    return this;
  }

  ilike(column: string, value: string): this {
    this.filters.push({ type: 'ilike', column, value });
    return this;
  }

  like(column: string, value: string): this {
    this.filters.push({ type: 'like', column, value });
    return this;
  }

  contains(column: string, value: any): this {
    this.filters.push({ type: 'contains', column, value });
    return this;
  }

  not(column: string, op: string, value: any): this {
    this.filters.push({ type: 'not', column, op, value });
    return this;
  }

  match(obj: Record<string, any>): this {
    for (const [k, v] of Object.entries(obj)) {
      this.eq(k, v);
    }
    return this;
  }

  filter(column: string, op: string, value: any): this {
    const cleanOp = op.replace(/^not\./, '');
    const negated = op.startsWith('not.');
    if (negated) {
      return this.not(column, cleanOp, value);
    }
    switch (cleanOp) {
      case 'eq': return this.eq(column, value);
      case 'neq': return this.neq(column, value);
      case 'gt': return this.gt(column, value);
      case 'gte': return this.gte(column, value);
      case 'lt': return this.lt(column, value);
      case 'lte': return this.lte(column, value);
      case 'in': return this.in(column, Array.isArray(value) ? value : String(value).replace(/^\(|\)$/g, '').split(','));
      case 'is': return this.is(column, value);
      case 'ilike': return this.ilike(column, value);
      case 'like': return this.like(column, value);
      default: return this.eq(column, value);
    }
  }

  or(expr: string): this {
    this.filters.push({ type: 'or', value: expr });
    return this;
  }

  order(column: string, options?: { ascending?: boolean; nullsFirst?: boolean }): this {
    this.orders.push({
      column,
      ascending: options?.ascending !== false,
      nullsFirst: options?.nullsFirst,
    });
    return this;
  }

  limit(n: number): this {
    this.limitVal = n;
    return this;
  }

  range(from: number, to: number): this {
    this.offsetVal = from;
    this.limitVal = Math.max(0, to - from + 1);
    return this;
  }

  single(): this {
    this.singleMode = 'single';
    return this;
  }

  maybeSingle(): this {
    this.singleMode = 'maybeSingle';
    return this;
  }

  private buildWhere(params: any[]): string {
    if (this.filters.length === 0) return '';
    const clauses: string[] = [];

    const compileSimple = (col: string, op: string, val: any): string => {
      const ident = sanitizeIdentifier(col);
      if (op === 'eq') {
        if (val === null) return `${ident} IS NULL`;
        params.push(val);
        return `${ident} = $${params.length}`;
      }
      if (op === 'neq') {
        if (val === null) return `${ident} IS NOT NULL`;
        params.push(val);
        return `${ident} <> $${params.length}`;
      }
      if (op === 'gt') { params.push(val); return `${ident} > $${params.length}`; }
      if (op === 'gte') { params.push(val); return `${ident} >= $${params.length}`; }
      if (op === 'lt') { params.push(val); return `${ident} < $${params.length}`; }
      if (op === 'lte') { params.push(val); return `${ident} <= $${params.length}`; }
      if (op === 'ilike') { params.push(val); return `${ident} ILIKE $${params.length}`; }
      if (op === 'like') { params.push(val); return `${ident} LIKE $${params.length}`; }
      if (op === 'is') {
        if (val === null) return `${ident} IS NULL`;
        return `${ident} IS ${val ? 'TRUE' : 'FALSE'}`;
      }
      if (op === 'in') {
        const arr = Array.isArray(val) ? val : [];
        if (arr.length === 0) return 'FALSE';
        params.push(arr);
        return `${ident} = ANY($${params.length})`;
      }
      if (op === 'contains') {
        params.push(typeof val === 'object' ? JSON.stringify(val) : val);
        return `${ident} @> $${params.length}`;
      }
      params.push(val);
      return `${ident} = $${params.length}`;
    };

    for (const f of this.filters) {
      if (f.type === 'not' && f.column) {
        clauses.push(`NOT (${compileSimple(f.column, f.op || 'eq', f.value)})`);
      } else if (f.type === 'or') {
        const parts = String(f.value)
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
        const orClauses = parts.map((p) => {
          const m = p.match(/^([a-zA-Z0-9_]+)\.(eq|neq|gt|gte|lt|lte|is|ilike|like)\.(.+)$/);
          if (!m) return 'TRUE';
          const [, col, op, rawVal] = m;
          const val = rawVal === 'null' ? null : rawVal === 'true' ? true : rawVal === 'false' ? false : rawVal;
          return compileSimple(col, op, val);
        });
        if (orClauses.length > 0) {
          clauses.push(`(${orClauses.join(' OR ')})`);
        }
      } else if (f.column) {
        clauses.push(compileSimple(f.column, f.type, f.value));
      }
    }

    return clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  }

  private async runWithSession<R>(fn: (client: PoolClient) => Promise<R>): Promise<R> {
    const pool = getPgPool();
    return executePgWithRetry(async () => {
      const client = await pool.connect();
      try {
        if (!this.isServiceRole) {
          await client.query('BEGIN');
          await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [this.userId || '']);
          const res = await fn(client);
          await client.query('COMMIT');
          return res;
        }
        return await fn(client);
      } catch (err) {
        if (!this.isServiceRole) {
          await client.query('ROLLBACK').catch(() => {});
        }
        throw err;
      } finally {
        client.release();
      }
    });
  }

  private async execute(): Promise<PgQueryResult<T>> {
    try {
      const tableIdent = sanitizeIdentifier(
        this.table.includes('.') ? this.table : `public.${this.table}`
      );
      const params: any[] = [];

      let result: QueryResult;
      let totalCount: number | null = null;

      if (this.mode === 'select') {
        const whereSql = this.buildWhere(params);
        const orderSql =
          this.orders.length > 0
            ? `ORDER BY ${this.orders
                .map(
                  (o) =>
                    `${sanitizeIdentifier(o.column)} ${o.ascending ? 'ASC' : 'DESC'}${
                      o.nullsFirst === true ? ' NULLS FIRST' : o.nullsFirst === false ? ' NULLS LAST' : ''
                    }`
                )
                .join(', ')}`
            : '';
        const limitSql = this.limitVal !== null ? `LIMIT ${Number(this.limitVal)}` : '';
        const offsetSql = this.offsetVal !== null ? `OFFSET ${Number(this.offsetVal)}` : '';

        result = await this.runWithSession(async (client) => {
          if (this.countMode === 'exact') {
            const cRes = await client.query(`SELECT COUNT(*)::int AS count FROM ${tableIdent} ${whereSql}`, params);
            totalCount = cRes.rows[0]?.count ?? 0;
          }
          if (this.headOnly) {
            return { rows: [], rowCount: 0 } as unknown as QueryResult;
          }
          const sql = `SELECT ${this.selectCols} FROM ${tableIdent} ${whereSql} ${orderSql} ${limitSql} ${offsetSql}`;
          return client.query(sql, params);
        });
      } else if (this.mode === 'insert' || this.mode === 'upsert') {
        const rows = Array.isArray(this.payload) ? this.payload : [this.payload];
        if (rows.length === 0) {
          return { data: [] as any, error: null, count: 0 };
        }
        const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
        const colList = cols.map(sanitizeIdentifier).join(', ');
        const valueTuples = rows.map((row) => {
          const placeholders = cols.map((col) => {
            const v = row[col];
            params.push(v === undefined ? null : v);
            return `$${params.length}`;
          });
          return `(${placeholders.join(', ')})`;
        });

        let conflictSql = '';
        if (this.mode === 'upsert') {
          const conflictCols = (this.upsertOptions.onConflict || 'id')
            .split(',')
            .map((c) => sanitizeIdentifier(c.trim()))
            .join(', ');
          if (this.upsertOptions.ignoreDuplicates) {
            conflictSql = `ON CONFLICT (${conflictCols}) DO NOTHING`;
          } else {
            const updateSet = cols
              .filter((c) => !(this.upsertOptions.onConflict || 'id').split(',').map((x) => x.trim()).includes(c))
              .map((c) => `${sanitizeIdentifier(c)} = EXCLUDED.${sanitizeIdentifier(c)}`)
              .join(', ');
            conflictSql = updateSet
              ? `ON CONFLICT (${conflictCols}) DO UPDATE SET ${updateSet}`
              : `ON CONFLICT (${conflictCols}) DO NOTHING`;
          }
        }

        const returningSql = this.wantReturning ? `RETURNING ${this.selectCols}` : '';
        const sql = `INSERT INTO ${tableIdent} (${colList}) VALUES ${valueTuples.join(', ')} ${conflictSql} ${returningSql}`;
        result = await this.runWithSession((client) => client.query(sql, params));
      } else if (this.mode === 'update') {
        const entries = Object.entries(this.payload || {});
        if (entries.length === 0) {
          return { data: null, error: { message: 'Empty update payload' } };
        }
        const setSql = entries
          .map(([col, val]) => {
            params.push(val === undefined ? null : val);
            return `${sanitizeIdentifier(col)} = $${params.length}`;
          })
          .join(', ');
        const whereSql = this.buildWhere(params);
        const returningSql = this.wantReturning ? `RETURNING ${this.selectCols}` : '';
        const sql = `UPDATE ${tableIdent} SET ${setSql} ${whereSql} ${returningSql}`;
        result = await this.runWithSession((client) => client.query(sql, params));
      } else {
        // delete
        const whereSql = this.buildWhere(params);
        const returningSql = this.wantReturning ? `RETURNING ${this.selectCols}` : '';
        const sql = `DELETE FROM ${tableIdent} ${whereSql} ${returningSql}`;
        result = await this.runWithSession((client) => client.query(sql, params));
      }

      const rows = result.rows || [];
      if (this.singleMode === 'single') {
        if (rows.length === 0) {
          return { data: null, error: { message: 'Row not found', code: 'PGRST116' }, count: totalCount };
        }
        return { data: rows[0] as T, error: null, count: totalCount };
      }
      if (this.singleMode === 'maybeSingle') {
        return { data: (rows[0] ?? null) as T, error: null, count: totalCount };
      }

      return { data: (this.headOnly ? null : rows) as T, error: null, count: totalCount };
    } catch (err: any) {
      return {
        data: null,
        error: {
          message: err?.message || 'PostgreSQL query failed',
          code: err?.code,
          details: err?.detail,
        },
        count: null,
      };
    }
  }

  then<TResult1 = PgQueryResult<T>, TResult2 = never>(
    onfulfilled?: ((value: PgQueryResult<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export function createPostgresQueryClient(options: {
  userId?: string | null;
  isServiceRole?: boolean;
}) {
  const userId = options.userId || null;
  const isServiceRole = Boolean(options.isServiceRole);

  return {
    from<T = any>(table: string) {
      return new PostgresQueryBuilder<T>(table, userId, isServiceRole);
    },
    async rpc<T = any>(fnName: string, args: Record<string, any> = {}): Promise<PgQueryResult<T>> {
      try {
        const fnIdent = sanitizeIdentifier(fnName.includes('.') ? fnName : `public.${fnName}`);
        const keys = Object.keys(args || {});
        const params: any[] = [];
        const argList = keys
          .map((k) => {
            if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(k)) {
              throw new Error(`Invalid RPC parameter name: ${k}`);
            }
            params.push(args[k]);
            return `${k} => $${params.length}`;
          })
          .join(', ');

        const pool = getPgPool();
        const res = await executePgWithRetry(async () => {
          const client = await pool.connect();
          try {
            if (!isServiceRole) {
              await client.query('BEGIN');
              await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userId || '']);
              const r = await client.query(`SELECT * FROM ${fnIdent}(${argList})`, params);
              await client.query('COMMIT');
              return r;
            }
            return await client.query(`SELECT * FROM ${fnIdent}(${argList})`, params);
          } catch (err) {
            if (!isServiceRole) await client.query('ROLLBACK').catch(() => {});
            throw err;
          } finally {
            client.release();
          }
        });

        // Unwrap single scalar column if function returns a scalar named after fnName
        if (res.rows.length === 1 && Object.keys(res.rows[0]).length === 1 && fnName in res.rows[0]) {
          return { data: res.rows[0][fnName] as T, error: null };
        }
        return { data: (res.rows.length <= 1 ? (res.rows[0] ?? null) : res.rows) as T, error: null };
      } catch (err: any) {
        return {
          data: null,
          error: { message: err?.message || 'RPC execution failed', code: err?.code },
        };
      }
    },
  };
}
