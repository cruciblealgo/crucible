import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface SqliteQueryResult<T = any> {
  data: T | null;
  error: { message: string; code?: string; details?: string } | null;
  count?: number | null;
}

type FilterFn = (row: Record<string, any>) => boolean;

let _db: any = null;
let _sqliteUnavailable = false;
const _memoryTables = new Map<string, Map<string, Record<string, any>>>();

function getSqliteDb(): any | null {
  if (_sqliteUnavailable) return null;
  if (_db) return _db;

  try {
    const dbPath = process.env.SQLITE_DB_PATH?.trim() || path.join(process.cwd(), 'data', 'crucible-local.db');
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    // Load node:sqlite dynamically so Next.js edge bundlers do not statically analyze it
    const sqliteModuleName = 'node:' + 'sqlite';
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseSync } = require(sqliteModuleName);
    _db = new DatabaseSync(dbPath);
    _db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS crucible_records (
        table_name TEXT NOT NULL,
        id TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (table_name, id)
      );
      CREATE INDEX IF NOT EXISTS idx_crucible_records_table ON crucible_records (table_name);
    `);

    return _db;
  } catch {
    _sqliteUnavailable = true;
    _db = null;
    return null;
  }
}

function readTableRows(tableName: string): Array<Record<string, any>> {
  const db = getSqliteDb();
  if (!db) {
    const tbl = _memoryTables.get(tableName);
    return tbl ? Array.from(tbl.values()) : [];
  }
  const stmt = db.prepare('SELECT data FROM crucible_records WHERE table_name = ?');
  const rows = stmt.all(tableName) as Array<{ data: string }>;
  return rows.map((r) => {
    try {
      return JSON.parse(r.data);
    } catch {
      return {};
    }
  });
}

function writeTableRow(tableName: string, row: Record<string, any>): Record<string, any> {
  const db = getSqliteDb();
  const now = new Date().toISOString();
  const id = String(row.id || crypto.randomUUID());
  const normalized: Record<string, any> = {
    ...row,
    id,
    created_at: row.created_at || now,
    updated_at: row.updated_at || now,
  };
  if (!db) {
    if (!_memoryTables.has(tableName)) _memoryTables.set(tableName, new Map());
    _memoryTables.get(tableName)!.set(id, normalized);
    return normalized;
  }
  const stmt = db.prepare(`
    INSERT INTO crucible_records (table_name, id, data, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(table_name, id) DO UPDATE SET
      data = excluded.data,
      updated_at = excluded.updated_at
  `);
  stmt.run(tableName, id, JSON.stringify(normalized), normalized.created_at, normalized.updated_at);
  return normalized;
}

function deleteTableRow(tableName: string, id: string): void {
  const db = getSqliteDb();
  if (!db) {
    _memoryTables.get(tableName)?.delete(id);
    return;
  }
  const stmt = db.prepare('DELETE FROM crucible_records WHERE table_name = ? AND id = ?');
  stmt.run(tableName, id);
}

function pickColumns(row: Record<string, any>, columns?: string): Record<string, any> {
  if (!columns || columns.trim() === '*') return row;
  const parts = columns
    .split(',')
    .map((c) => c.trim())
    .filter((c) => c && !c.includes('('));
  if (parts.length === 0 || parts.includes('*')) return row;
  const out: Record<string, any> = {};
  for (const col of parts) {
    if (col in row) out[col] = row[col];
  }
  return out;
}

function matchLike(value: any, pattern: string, caseInsensitive: boolean): boolean {
  const str = String(value ?? '');
  const escaped = pattern
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/%/g, '.*')
    .replace(/_/g, '.');
  const regex = new RegExp(`^${escaped}$`, caseInsensitive ? 'i' : '');
  return regex.test(str);
}

class SqliteQueryBuilder<T = any> implements PromiseLike<SqliteQueryResult<T>> {
  private table: string;
  private mode: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private selectCols?: string;
  private payload: any = null;
  private filters: FilterFn[] = [];
  private orderByCols: Array<{ col: string; ascending: boolean }> = [];
  private limitVal?: number;
  private rangeVal?: [number, number];
  private singleMode: 'none' | 'single' | 'maybeSingle' = 'none';
  private countMode = false;
  private headOnly = false;

  constructor(table: string) {
    this.table = table;
  }

  select(columns?: string, options?: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean }) {
    if (this.mode === 'select') {
      this.selectCols = columns;
    }
    if (options?.count) this.countMode = true;
    if (options?.head) this.headOnly = true;
    return this;
  }

  insert(rows: Record<string, any> | Array<Record<string, any>>) {
    this.mode = 'insert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  update(values: Record<string, any>) {
    this.mode = 'update';
    this.payload = values;
    return this;
  }

  upsert(rows: Record<string, any> | Array<Record<string, any>>, _options?: { onConflict?: string }) {
    this.mode = 'upsert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  delete() {
    this.mode = 'delete';
    return this;
  }

  eq(col: string, val: any) {
    this.filters.push((r) => r[col] === val);
    return this;
  }

  neq(col: string, val: any) {
    this.filters.push((r) => r[col] !== val);
    return this;
  }

  gt(col: string, val: any) {
    this.filters.push((r) => r[col] > val);
    return this;
  }

  gte(col: string, val: any) {
    this.filters.push((r) => r[col] >= val);
    return this;
  }

  lt(col: string, val: any) {
    this.filters.push((r) => r[col] < val);
    return this;
  }

  lte(col: string, val: any) {
    this.filters.push((r) => r[col] <= val);
    return this;
  }

  in(col: string, vals: any[]) {
    const set = new Set(vals || []);
    this.filters.push((r) => set.has(r[col]));
    return this;
  }

  is(col: string, val: any) {
    this.filters.push((r) => (val === null ? r[col] == null : r[col] === val));
    return this;
  }

  ilike(col: string, pattern: string) {
    this.filters.push((r) => matchLike(r[col], pattern, true));
    return this;
  }

  like(col: string, pattern: string) {
    this.filters.push((r) => matchLike(r[col], pattern, false));
    return this;
  }

  contains(col: string, val: any) {
    this.filters.push((r) => {
      const cur = r[col];
      if (Array.isArray(cur) && Array.isArray(val)) {
        return val.every((v) => cur.includes(v));
      }
      if (typeof cur === 'string' && typeof val === 'string') {
        return cur.includes(val);
      }
      return false;
    });
    return this;
  }

  not(col: string, op: string, val: any) {
    if (op === 'is' && val === null) {
      this.filters.push((r) => r[col] != null);
    } else if (op === 'eq') {
      this.filters.push((r) => r[col] !== val);
    }
    return this;
  }

  match(obj: Record<string, any>) {
    for (const [k, v] of Object.entries(obj || {})) {
      this.eq(k, v);
    }
    return this;
  }

  filter(col: string, op: string, val: any) {
    if (op === 'eq') return this.eq(col, val);
    if (op === 'neq') return this.neq(col, val);
    if (op === 'gt') return this.gt(col, val);
    if (op === 'gte') return this.gte(col, val);
    if (op === 'lt') return this.lt(col, val);
    if (op === 'lte') return this.lte(col, val);
    if (op === 'ilike') return this.ilike(col, val);
    return this;
  }

  or(expr: string) {
    const clauses = expr.split(',').map((c) => c.trim()).filter(Boolean);
    this.filters.push((r) =>
      clauses.some((clause) => {
        const [col, op, ...rest] = clause.split('.');
        const val = rest.join('.');
        if (op === 'eq') return String(r[col] ?? '') === val;
        if (op === 'ilike') return matchLike(r[col], val, true);
        if (op === 'is' && val === 'null') return r[col] == null;
        return false;
      })
    );
    return this;
  }

  order(col: string, options?: { ascending?: boolean }) {
    this.orderByCols.push({ col, ascending: options?.ascending !== false });
    return this;
  }

  limit(n: number) {
    this.limitVal = n;
    return this;
  }

  range(from: number, to: number) {
    this.rangeVal = [from, to];
    return this;
  }

  single() {
    this.singleMode = 'single';
    return this;
  }

  maybeSingle() {
    this.singleMode = 'maybeSingle';
    return this;
  }

  private async execute(): Promise<SqliteQueryResult<T>> {
    try {
      if (this.mode === 'insert' || this.mode === 'upsert') {
        const inserted = (this.payload as Array<Record<string, any>>).map((row) =>
          writeTableRow(this.table, row)
        );
        const mapped = inserted.map((r) => pickColumns(r, this.selectCols));
        if (this.singleMode !== 'none') {
          return { data: (mapped[0] ?? null) as T, error: null };
        }
        return { data: mapped as T, error: null, count: mapped.length };
      }

      let rows = readTableRows(this.table);
      const matched = rows.filter((r) => this.filters.every((fn) => fn(r)));

      if (this.mode === 'update') {
        const now = new Date().toISOString();
        const updated = matched.map((r) =>
          writeTableRow(this.table, { ...r, ...this.payload, updated_at: now })
        );
        const mapped = updated.map((r) => pickColumns(r, this.selectCols));
        if (this.singleMode !== 'none') {
          return { data: (mapped[0] ?? null) as T, error: null };
        }
        return { data: mapped as T, error: null, count: mapped.length };
      }

      if (this.mode === 'delete') {
        for (const r of matched) {
          if (r.id) deleteTableRow(this.table, String(r.id));
        }
        return { data: matched as T, error: null, count: matched.length };
      }

      // select mode
      let result = [...matched];
      if (this.orderByCols.length > 0) {
        result.sort((a, b) => {
          for (const { col, ascending } of this.orderByCols) {
            const av = a[col];
            const bv = b[col];
            if (av === bv) continue;
            if (av == null) return ascending ? 1 : -1;
            if (bv == null) return ascending ? -1 : 1;
            const cmp = av < bv ? -1 : 1;
            return ascending ? cmp : -cmp;
          }
          return 0;
        });
      }

      const totalCount = result.length;

      if (this.rangeVal) {
        result = result.slice(this.rangeVal[0], this.rangeVal[1] + 1);
      } else if (this.limitVal !== undefined) {
        result = result.slice(0, this.limitVal);
      }

      if (this.headOnly) {
        return { data: null, error: null, count: this.countMode ? totalCount : null };
      }

      const mapped = result.map((r) => pickColumns(r, this.selectCols));

      if (this.singleMode === 'single') {
        if (mapped.length === 0) {
          return { data: null, error: { message: 'Row not found', code: 'PGRST116' } };
        }
        return { data: mapped[0] as T, error: null };
      }

      if (this.singleMode === 'maybeSingle') {
        return { data: (mapped[0] ?? null) as T, error: null };
      }

      return { data: mapped as T, error: null, count: this.countMode ? totalCount : undefined };
    } catch (err: any) {
      return {
        data: null,
        error: { message: err?.message || 'SQLite query error' },
      };
    }
  }

  then<TResult1 = SqliteQueryResult<T>, TResult2 = never>(
    onfulfilled?: ((value: SqliteQueryResult<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export function createSqliteQueryClient() {
  return {
    from<T = any>(table: string) {
      return new SqliteQueryBuilder<T>(table);
    },
    async rpc<T = any>(_fn: string, _args?: Record<string, any>): Promise<SqliteQueryResult<T>> {
      return { data: null, error: null };
    },
  };
}
