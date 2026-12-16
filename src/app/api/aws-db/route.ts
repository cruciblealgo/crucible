import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createCognitoAuthAdapter } from '@/lib/aws/cognito';
import { createPostgresQueryClient } from '@/lib/aws/postgres';

const ALLOWED_TABLES = new Set([
  'deployments',
  'active_bots',
  'strategy_telemetry',
  'user_strategies',
  'paper_trades',
]);

const ALLOWED_METHODS = new Set([
  'select',
  'insert',
  'update',
  'upsert',
  'delete',
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'in',
  'is',
  'ilike',
  'like',
  'order',
  'limit',
  'range',
  'single',
  'maybeSingle',
]);

/**
 * Authenticated browser-to-RDS proxy.
 * Requires a valid user session, enforces a strict table/method allowlist,
 * scopes queries to the authenticated user_id, and runs with isServiceRole: false.
 */
export async function POST(req: NextRequest) {
  const cookieStore = await cookies();
  const auth = createCognitoAuthAdapter({
    get: (name) => cookieStore.get(name)?.value,
    set: () => {},
  });
  const { data: userData } = await auth.getUser();
  const userId = userData.user?.id;

  if (!userId) {
    return NextResponse.json(
      { data: null, error: { message: 'Authentication required' } },
      { status: 401 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const { table, rpcName, operations } = body as {
    table?: string;
    rpcName?: string;
    operations?: Array<{ method: string; args: any[] }>;
  };

  if (rpcName) {
    return NextResponse.json(
      { data: null, error: { message: 'Direct RPC execution is not permitted' } },
      { status: 403 }
    );
  }

  if (!table || typeof table !== 'string' || !Array.isArray(operations) || operations.length === 0) {
    return NextResponse.json(
      { data: null, error: { message: 'Invalid query payload' } },
      { status: 400 }
    );
  }

  const normalizedTable = table.trim().toLowerCase();
  if (!ALLOWED_TABLES.has(normalizedTable)) {
    return NextResponse.json(
      { data: null, error: { message: 'Table access not permitted' } },
      { status: 403 }
    );
  }

  const db = createPostgresQueryClient({ userId, isServiceRole: false });
  let builder: any = db.from(normalizedTable);
  let isWriteMode = false;

  for (const op of operations) {
    if (!op || typeof op.method !== 'string' || !ALLOWED_METHODS.has(op.method)) {
      return NextResponse.json(
        { data: null, error: { message: 'Unsupported or disallowed query method' } },
        { status: 400 }
      );
    }

    let args = Array.isArray(op.args) ? [...op.args] : [];
    if (op.method === 'insert' || op.method === 'upsert') {
      isWriteMode = true;
      const stampUser = (row: unknown) =>
        row && typeof row === 'object' && !Array.isArray(row)
          ? { ...(row as Record<string, unknown>), user_id: userId }
          : row;
      if (Array.isArray(args[0])) {
        args[0] = args[0].map(stampUser);
      } else {
        args[0] = stampUser(args[0]);
      }
    } else if (op.method === 'update' || op.method === 'delete') {
      isWriteMode = true;
    }

    builder = builder[op.method](...args);
  }

  // Enforce per-user isolation on all queries and mutations (in addition to RLS)
  if (!isWriteMode || operations.some((op) => op.method === 'update' || op.method === 'delete')) {
    builder = builder.eq('user_id', userId);
  }

  const res = await builder;
  if (res?.error) {
    console.error('[aws-db] Query error:', res.error.message);
    return NextResponse.json(
      { data: null, error: { message: 'Database query failed' } },
      { status: 400 }
    );
  }

  return NextResponse.json(res);
}
