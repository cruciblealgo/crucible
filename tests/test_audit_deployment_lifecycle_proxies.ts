/** Offline deployment proxy tests. Run: npx tsx tests/test_audit_deployment_lifecycle_proxies.ts */
import assert from 'node:assert/strict';

let authenticatedUserId: string | null = 'verified-owner';
let runnerResponse: Response | null = null;
let runnerLookupResponse: Response | null = null;
const runnerRequests: Array<{ url: string; init?: RequestInit }> = [];
const dbRecords: Record<string, any[]> = { active_bots: [], deployments: [] };

const authClient = {
  from(table: string) { return serviceClient.from(table); },
  auth: { async getUser() {
    return { data: { user: authenticatedUserId ? { id: authenticatedUserId } : null }, error: null };
  } },
};

function selected(table: string, filters: Record<string, any>) {
  return (dbRecords[table] || []).filter((row) => Object.entries(filters).every(([key, value]) => row[key] === value));
}

function query(table: string, operation: 'select' | 'update' | 'delete', body?: any) {
  const filters: Record<string, any> = {};
  const builder: any = {
    eq(column: string, value: any) { filters[column] = value; return builder; },
    order() {
      return Promise.resolve({ data: selected(table, filters).map((row) => ({ ...row })), error: null });
    },
    select() {
      const rows = selected(table, filters);
      if (operation === 'update') {
        const ids = new Set(rows.map((row) => row.id));
        for (const record of dbRecords[table]) if (ids.has(record.id)) Object.assign(record, body);
      }
      if (operation === 'delete') {
        const ids = new Set(rows.map((row) => row.id));
        dbRecords[table] = dbRecords[table].filter((record) => !ids.has(record.id));
      }
      return Promise.resolve({ data: rows.map((row) => ({ id: row.id })), count: rows.length, error: null });
    },
    then(resolve: (value: any) => unknown, reject: (reason: any) => unknown) {
      return Promise.resolve({ data: selected(table, filters).map((row) => ({ ...row })), error: null }).then(resolve, reject);
    },
  };
  return builder;
}

const serviceClient = { from(table: string) {
  return {
    select() { return query(table, 'select'); },
    update(body: any) { return query(table, 'update', body); },
    delete() { return query(table, 'delete'); },
  };
} };

const serverPath = require.resolve('../src/lib/supabase/server.ts');
const servicePath = require.resolve('../src/lib/supabase/service.ts');
require.cache[serverPath] = { id: serverPath, filename: serverPath, loaded: true, exports: { createClient: async () => authClient } } as any;
require.cache[servicePath] = { id: servicePath, filename: servicePath, loaded: true, exports: { createServiceClient: () => serviceClient } } as any;

global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  runnerRequests.push({ url: String(input), init });
  if (String(input).includes('/deploy/paper/') && runnerLookupResponse) return runnerLookupResponse;
  return runnerResponse || (String(input).includes('/deployments')
    ? new Response(JSON.stringify({ success: true, deployments: [] }), { status: 200 })
    : new Response(JSON.stringify({ detail: 'not found' }), { status: 404 }));
}) as typeof fetch;

function request(method: string, body: any) {
  return new Request('http://local/api/deployments', { method, body: JSON.stringify(body) });
}

function runnerHeaders(request: { init?: RequestInit }) {
  return request.init?.headers as Record<string, string>;
}

async function run() {
  process.env.GCP_BACKTEST_SERVICE_URL = 'http://runner.invalid';
  delete process.env.BACKTEST_RUNNER_SECRET;
  dbRecords.active_bots = [{ id: 'missing-state', user_id: 'verified-owner', status: null, live_pnl: null }];
  dbRecords.deployments = [];
  const deployments = await import('../src/app/api/deployments/route');
  const stats = await import('../src/app/api/dashboard/stats/route');

  // Missing credentials still serve scoped DB state without any runner request.
  runnerRequests.length = 0;
  const dbOnly = await deployments.GET();
  const dbPayload = await dbOnly.json();
  assert.equal(dbOnly.status, 200);
  assert.equal(runnerRequests.length, 0);
  assert.equal(dbPayload.deployments[0].status, 'UNKNOWN');
  assert.equal(dbPayload.deployments[0].open_positions, null);
  assert.equal(dbPayload.deployments[0].live_pnl, null);

  dbRecords.active_bots = [{ id: 'numeric-zero', user_id: 'verified-owner', status: 'QUEUED', open_positions: 0, live_pnl: 0 }];
  const numericZero = await (await deployments.GET()).json();
  assert.equal(numericZero.deployments[0].open_positions, 0);
  assert.equal(numericZero.deployments[0].live_pnl, 0);

  runnerRequests.length = 0;
  const statsResponse = await stats.GET();
  assert.equal(statsResponse.status, 200);
  assert.equal(runnerRequests.length, 0);

  // No runner request is made without the secret; an ordinary DB-only row can
  // still be stopped by its authenticated owner.
  runnerRequests.length = 0;
  const dbOnlyStop = await deployments.PATCH(request('PATCH', { deployment_id: 'numeric-zero', action: 'STOP' }));
  assert.notEqual(dbOnlyStop.status, 200);
  assert.equal(runnerRequests.length, 0);
  assert.equal(dbRecords.active_bots[0].status, 'QUEUED');

  dbRecords.active_bots = [{ id: 'runner-missing-secret', user_id: 'verified-owner', status: 'ACTIVE', gcp_dispatched: true }];
  runnerRequests.length = 0;
  const runnerWithoutSecret = await deployments.PATCH(request('PATCH', { deployment_id: 'runner-missing-secret', action: 'STOP' }));
  assert.notEqual(runnerWithoutSecret.status, 200);
  assert.equal(runnerRequests.length, 0);
  assert.equal(dbRecords.active_bots[0].status, 'ACTIVE');
  dbRecords.active_bots = [{ id: 'numeric-zero', user_id: 'verified-owner', status: 'QUEUED', open_positions: 0, live_pnl: 0 }];

  authenticatedUserId = null;
  assert.equal((await deployments.PATCH(request('PATCH', { deployment_id: 'numeric-zero', action: 'STOP' }))).status, 401);
  assert.equal((await deployments.DELETE(new Request('http://local/api/deployments?id=numeric-zero', { method: 'DELETE' }))).status, 401);
  authenticatedUserId = 'verified-owner';

  process.env.BACKTEST_RUNNER_SECRET = 'audit-lifecycle-secret';
  dbRecords.active_bots = [{ id: 'active', user_id: 'verified-owner', status: 'ACTIVE', open_positions: 0, live_pnl: 0, runner_backed: true, state_revision: 0 }];
  dbRecords.deployments = [];
  runnerRequests.length = 0;
  const list = await deployments.GET();
  assert.equal(list.status, 200);
  assert.equal(runnerRequests.length, 1);
  assert.equal(runnerHeaders(runnerRequests[0])['X-Service-Auth'], 'audit-lifecycle-secret');
  assert.equal(runnerHeaders(runnerRequests[0])['X-User-ID'], 'verified-owner');

  runnerRequests.length = 0;
  const statsWithSecret = await stats.GET();
  assert.equal(statsWithSecret.status, 200);
  const statsRequest = runnerRequests.find((entry) => entry.url.includes('/deployments'));
  assert.ok(statsRequest);
  assert.equal(runnerHeaders(statsRequest)['X-Service-Auth'], 'audit-lifecycle-secret');
  assert.equal(runnerHeaders(statsRequest)['X-User-ID'], 'verified-owner');

  // A failed stop cannot mutate the DB or claim success.
  runnerResponse = new Response(JSON.stringify({ detail: 'stop rejected' }), { status: 503 });
  const failedStop = await deployments.PATCH(request('PATCH', { deployment_id: 'active', action: 'STOP' }));
  assert.notEqual(failedStop.status, 200);
  assert.equal(dbRecords.active_bots[0].status, 'ACTIVE');

  // A runner that stays active is never reported as stopped or deleted.
  runnerLookupResponse = new Response(JSON.stringify({
    success: true, deployment: { id: 'active', user_id: 'verified-owner', status: 'ACTIVE', python_code: 'do-not-return' },
  }), { status: 200 });
  runnerResponse = new Response(JSON.stringify({
    success: true, status: 'ACTIVE', deployment: { id: 'active', user_id: 'verified-owner', status: 'ACTIVE' },
  }), { status: 200 });
  const lyingStop = await deployments.PATCH(request('PATCH', { deployment_id: 'active', action: 'STOP' }));
  assert.notEqual(lyingStop.status, 200);
  assert.equal(dbRecords.active_bots[0].status, 'ACTIVE');

  // An owner-authenticated stop is reconciled before both success and DB state.
  runnerLookupResponse = new Response(JSON.stringify({
    success: true, deployment: { id: 'active', user_id: 'verified-owner', status: 'ACTIVE', python_code: 'do-not-return' },
  }), { status: 200 });
  runnerResponse = new Response(JSON.stringify({
    success: true, status: 'STOPPED', deployment: { id: 'active', user_id: 'verified-owner', status: 'STOPPED' },
  }), { status: 200 });
  const stopped = await deployments.PATCH(request('PATCH', { deployment_id: 'active', action: 'STOP' }));
  const stoppedPayload = await stopped.json();
  assert.equal(stopped.status, 200);
  assert.equal(stoppedPayload.status, 'STOPPED');
  assert.equal(dbRecords.active_bots[0].status, 'STOPPED');
  const stopCall = runnerRequests.findLast((entry) => entry.url.includes('/deploy/stop/'));
  assert.ok(stopCall);
  assert.equal(runnerHeaders(stopCall)['X-Service-Auth'], 'audit-lifecycle-secret');
  assert.equal(runnerHeaders(stopCall)['X-User-ID'], 'verified-owner');

  dbRecords.active_bots = [{ id: 'active', user_id: 'verified-owner', status: 'ACTIVE', runner_backed: true, state_revision: 0 }];
  runnerLookupResponse = new Response(JSON.stringify({
    success: true, deployment: { id: 'active', user_id: 'verified-owner', status: 'ACTIVE', python_code: 'do-not-return' },
  }), { status: 200 });
  runnerResponse = new Response(JSON.stringify({ detail: 'unavailable' }), { status: 502 });
  const failedDelete = await deployments.DELETE(new Request('http://local/api/deployments?id=active', { method: 'DELETE' }));
  assert.notEqual(failedDelete.status, 200);
  assert.equal(dbRecords.active_bots.length, 1);

  runnerLookupResponse = new Response(JSON.stringify({
    success: true, deployment: { id: 'active', user_id: 'verified-owner', status: 'ACTIVE', python_code: 'do-not-return' },
  }), { status: 200 });
  runnerResponse = new Response(JSON.stringify({
    success: true, status: 'STOPPED', deployment: { id: 'active', user_id: 'verified-owner', status: 'STOPPED' },
  }), { status: 200 });
  const deleted = await deployments.DELETE(new Request('http://local/api/deployments?id=active', { method: 'DELETE' }));
  assert.equal(deleted.status, 200);
  assert.equal(dbRecords.active_bots.length, 0);

  assert.equal((await deployments.PATCH(request('PATCH', { deployment_id: 'x', action: 'EXECUTE_CODE' }))).status, 400);

  dbRecords.active_bots = [{ id: 'db-only', user_id: 'verified-owner', status: 'ACTIVE', state_revision: 0 }];
  dbRecords.deployments = [];
  runnerResponse = null;
  runnerLookupResponse = null;
  runnerRequests.length = 0;
  const verifiedDbOnly = await deployments.PATCH(request('PATCH', { deployment_id: 'db-only', action: 'STOP' }));
  assert.equal(verifiedDbOnly.status, 200);
  assert.equal(dbRecords.active_bots[0].status, 'STOPPED');
  assert.ok(runnerRequests.every((entry) => runnerHeaders(entry)['X-Service-Auth'] === 'audit-lifecycle-secret'));
  dbRecords.active_bots = [{ id: 'extend', user_id: 'verified-owner', status: 'HIBERNATED', state_revision: 0 }];
  runnerLookupResponse = new Response(JSON.stringify({
    success: true, deployment: { id: 'extend', user_id: 'verified-owner', status: 'HIBERNATED' },
  }), { status: 200 });
  runnerResponse = new Response(JSON.stringify({
    success: true, status: 'ACTIVE', deployment: { id: 'extend', user_id: 'verified-owner', status: 'ACTIVE' },
  }), { status: 200 });
  const extended = await deployments.PATCH(request('PATCH', { deployment_id: 'extend', action: 'EXTEND_PAPER' }));
  assert.equal(extended.status, 200);
  assert.equal(dbRecords.active_bots[0].status, 'ACTIVE');
  const extendCall = runnerRequests.findLast((entry) => entry.url.includes('/deploy/status/extend'));
  assert.ok(extendCall);
  assert.equal(JSON.parse(String(extendCall.init?.body)).status, 'ACTIVE');
  assert.equal(runnerHeaders(extendCall)['X-User-ID'], 'verified-owner');
  assert.equal((await deployments.PATCH(request('PATCH', { deployment_id: 'extend', status: 'RUNNING' }))).status, 400);
  console.log('PASS: deployment lifecycle owner headers, truthful stop/delete, and missing state handling');
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
