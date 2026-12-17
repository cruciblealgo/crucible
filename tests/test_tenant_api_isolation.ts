/**
 * Offline tenant-boundary tests. Run: npx tsx tests/test_tenant_api_isolation.ts
 * No environment files or external services are used.
 */
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

type Handler = (request: Request) => Promise<Response>;
let authenticatedUserId: string | null = null;
let expectedAuthCalls = 0;
const recordedCalls: Array<{ table: string; operation: string; filters: Record<string, unknown>; body?: any }> = [];
const selectCalls: Array<{ table: string; filters: Record<string, unknown> }> = [];
const remoteRequests: Array<{ url: string; init?: RequestInit }> = [];

function rowsQuery(table = 'unknown') {
  const filters: Record<string, unknown> = {};
  const builder: any = {
    eq(column: string, value: unknown) { filters[column] = value; return builder; },
    order() {
      selectCalls.push({ table, filters });
      return Promise.resolve({ data: [], error: null });
    },
  };
  return builder;
}

const client = {
  from() { return { select: () => rowsQuery() }; },
  auth: {
    async getUser() {
      expectedAuthCalls += 1;
      return { data: { user: authenticatedUserId ? { id: authenticatedUserId, email: 'test@example.invalid' } : null }, error: null };
    },
  },
};

function query(table: string, operation: string, body?: any) {
  const filters: Record<string, unknown> = {};
  const builder: any = {
    eq(column: string, value: unknown) { filters[column] = value; return builder; },
    order() { return Promise.resolve({ data: [], error: null }); },
    select() { return builder; },
    then(resolve: (value: any) => unknown, reject: (reason: any) => unknown) {
      return Promise.resolve({ data: [], error: null, count: 0 }).then(resolve, reject);
    },
  };
  recordedCalls.push({ table, operation, filters, body });
  return builder;
}

function serviceClient() {
  return {
    from(table: string) {
      return {
        select: () => rowsQuery(table),
        update(body: any) { return query(table, 'update', body); },
        delete() { return query(table, 'delete'); },
      };
    },
  };
}

// Route dependency mocks are installed before importing handlers.
const supabaseServerPath = require.resolve('../src/lib/supabase/server');
const supabaseServicePath = require.resolve('../src/lib/supabase/service');
require.cache[supabaseServerPath] = { id: supabaseServerPath, filename: supabaseServerPath, loaded: true, exports: { createClient: async () => client } } as any;
require.cache[supabaseServicePath] = { id: supabaseServicePath, filename: supabaseServicePath, loaded: true, exports: { createServiceClient: serviceClient } } as any;
const backendProxyPath = require.resolve('../src/lib/backendProxy');
require.cache[backendProxyPath] = { id: backendProxyPath, filename: backendProxyPath, loaded: true, exports: {
  fetchBackend: async (url: string, init?: RequestInit) => {
    remoteRequests.push({ url, init });
    if (url.includes('/deploy/paper/')) {
      return new Response(JSON.stringify({ detail: 'Not found' }), { status: 404 });
    }
    return new Response(JSON.stringify({ portfolios: [], fills: [] }), { status: 200 });
  },
} } as any;

global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url.endsWith('/deployments')) {
    return new Response(JSON.stringify({ deployments: [
      { id: 'mine', user_id: authenticatedUserId, python_code: 'do-not-return' },
      { id: 'other', user_id: 'different-tenant', python_code: 'also-secret' },
    ] }), { status: 200 });
  }
  remoteRequests.push({ url, init });
  if (url.includes('/deploy/paper/')) {
    return new Response(JSON.stringify({ detail: 'Not found' }), { status: 404 });
  }
  return new Response(JSON.stringify({ portfolios: [], fills: [] }), { status: 200 });
}) as typeof fetch;

async function run() {
  process.env.GCP_BACKTEST_SERVICE_URL = 'http://runner.invalid';
  process.env.BACKTEST_RUNNER_SECRET = 'offline-test-secret';
  const deployments = await import('../src/app/api/deployments/route');
  authenticatedUserId = null;
  assert.equal((await deployments.GET()).status, 401);
  assert.equal((await deployments.PATCH(new Request('http://local/api/deployments', { method: 'PATCH', body: JSON.stringify({ deployment_id: 'victim', action: 'STOP' }) }))).status, 401);
  assert.equal((await deployments.DELETE(new Request('http://local/api/deployments?id=victim'))).status, 401);

  authenticatedUserId = 'verified-tenant';
  const listResponse = await deployments.GET();
  const listPayload = await listResponse.json();
  assert.equal(listResponse.status, 200);
  assert.deepEqual(listPayload.deployments.map((item: any) => item.id), ['mine']);
  assert.equal(JSON.stringify(listPayload).includes('python_code'), false);
  assert.equal(JSON.stringify(listPayload).includes('do-not-return'), false);

  const invalidAction = await deployments.PATCH(new Request('http://local/api/deployments', {
    method: 'PATCH', body: JSON.stringify({ deployment_id: 'mine', action: 'DELETE_EVERYTHING' }),
  }));
  assert.equal(invalidAction.status, 400);
  assert.equal(recordedCalls.some((call) => call.operation === 'delete'), false);

  const stopped = await deployments.PATCH(new Request('http://local/api/deployments', {
    method: 'PATCH', body: JSON.stringify({ deployment_id: 'mine', action: 'STOP' }),
  }));
  // Empty mutation representations are treated as not found, never false success.
  assert.equal(stopped.status, 404);
  for (const call of recordedCalls.filter((entry) => ['update', 'delete'].includes(entry.operation))) {
    assert.equal(call.filters.user_id, authenticatedUserId);
  }

  const stats = await import('../src/app/api/dashboard/stats/route');
  authenticatedUserId = null;
  assert.equal((await stats.GET()).status, 401);
  authenticatedUserId = 'verified-tenant';
  const statsResponse = await stats.GET();
  assert.equal(statsResponse.status, 200);
  assert.equal(JSON.stringify(await statsResponse.json()).includes('python_code'), false);
  for (const call of selectCalls.filter((entry) => entry.table === 'active_bots')) {
    assert.equal(call.filters.user_id, authenticatedUserId);
  }

  const deploy = await import('../src/app/api/deploy/route');
  const paper = await import('../src/app/api/deploy/paper/route');
  authenticatedUserId = null;
  for (const handler of [deploy.POST, paper.POST]) {
    const response = await handler(new Request('http://local/deploy', {
      method: 'POST', body: JSON.stringify({ mode: 'PAPER', capital: 1000, user_id: 'victim', guest_id: 'victim' }),
    }));
    assert.equal(response.status, 401);
  }

  const allocator = await import('../src/app/api/allocator/route');
  const tca = await import('../src/app/api/tca/route');
  const team = await import('../src/app/api/team/route');
  for (const handler of [allocator.GET, allocator.POST, tca.GET, tca.POST, team.GET, team.POST] as Handler[]) {
    authenticatedUserId = null;
    assert.equal((await handler(new Request('http://local/api', { method: 'POST', body: '{}' }))).status, 401);
  }

  authenticatedUserId = 'verified-tenant';
  remoteRequests.length = 0;
  await allocator.GET(new Request('http://local/api/allocator?endpoint=portfolios&user_id=attacker'));
  await allocator.POST(new Request('http://local/api/allocator?endpoint=portfolios', {
    method: 'POST', body: JSON.stringify({ user_id: 'attacker', name: 'Mine' }),
  }));
  await tca.GET(new Request('http://local/api/tca?endpoint=fills&user_id=attacker'));
  await tca.POST(new Request('http://local/api/tca?endpoint=fills/ingest', {
    method: 'POST', body: JSON.stringify({ user_id: 'attacker', fill_price: 100 }),
  }));
  const seed = await tca.POST(new Request('http://local/api/tca?endpoint=seed', { method: 'POST', body: '{}' }));
  assert.equal(seed.status, 403);
  for (const request of remoteRequests.filter((entry) => entry.url.includes('/allocator/') || entry.url.includes('/tca/'))) {
    assert.equal(request.init?.headers && (request.init.headers as Record<string, string>)['X-User-ID'], authenticatedUserId);
    assert.equal(request.url.includes('user_id=attacker'), false);
    if (request.init?.body) assert.equal(JSON.parse(String(request.init.body)).user_id, authenticatedUserId);
  }

  assert.ok(expectedAuthCalls >= 15);
  assert.ok(createClient);
  console.log('PASS: tenant API authentication, owner filters, identity injection, and code redaction');
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
