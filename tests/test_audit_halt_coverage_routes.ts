/**
 * Offline authentication and runner-dispatch coverage for both kill-switch routes.
 * Run: npx tsx tests/test_audit_halt_coverage_routes.ts
 * No environment files, credentials, or live HTTP calls are used.
 */
import assert from 'node:assert/strict';

const SESSION_USER = 'session-tenant';
const SERVICE_USER = 'allowlisted-service-tenant';
const SHARED_SECRET = 'offline-shared-secret';
const RUNNER_SECRET = 'offline-runner-secret';
let authenticatedUser: { id: string } | null = { id: SESSION_USER };
let authCalls = 0;
let riskOwners: string[] = [];
let runnerResponses: Response[] = [];
let runnerRequests: Array<{ url: string; init: RequestInit }> = [];
let rejectRunner = false;
let proxiedRequests: Array<{ url: string; init: RequestInit }> = [];
let subscriptionUpdates: any[] = [];
const paperStores: Record<string, any[]> = {
  live_positions: [], active_bots: [], deployments: [], paper_ledgers: [], user_risk_limits: [],
};

const supabaseServer = {
  auth: {
    async getUser() {
      authCalls++;
      return { data: { user: authenticatedUser }, error: null };
    },
  },
};
function routeTableQuery(table: string, operation: string, body?: any) {
  const filters: Record<string, any> = {};
  const finish = async (mutate = false): Promise<any> => {
    if (table === 'subscriptions') {
      subscriptionUpdates.push(body);
      return { data: [], error: null };
    }
    if (table === 'admin_audit_log') return { data: null, error: null };
    if (table === 'user_risk_limits') {
      if (operation === 'select') {
        riskOwners.push(filters.user_id);
        return { data: { blocked_symbols: [] }, error: null };
      }
      return { data: null, error: null };
    }
    const rows = (paperStores[table] || []).filter((row) => Object.entries(filters).every(([key, value]) => Array.isArray(value) ? value.includes(row[key]) : row[key] === value));
    if (operation === 'select') return { data: rows.map((row) => ({ id: row.id, bot_id: row.bot_id, open_positions: row.open_positions })), error: null };
    if (mutate) {
      for (const row of rows) Object.assign(row, body);
      return { data: rows.map((row) => ({ id: row.id, bot_id: row.bot_id })), error: null };
    }
    return { data: null, error: null };
  };
  const builder: any = {
    eq(column: string, value: any) { filters[column] = value; return builder; },
    in(column: string, value: any[]) { filters[column] = value; return builder; },
    select() { return operation === 'update' ? finish(true) : builder; },
    maybeSingle() { return finish(); },
    insert() { return finish(); },
    then(resolve: (value: any) => unknown, reject: (reason: any) => unknown) { return finish().then(resolve, reject); },
  };
  return builder;
}

const serviceClient = {
  from(table: string) {
    if (table === 'subscriptions') {
      return {
        update(body: any) {
          return {
            eq() {
              return {
                async eq() {
                  subscriptionUpdates.push(body);
                  return { data: [], error: null };
                },
              };
            },
          };
        },
      };
    }
    if (table === 'admin_audit_log') return { insert: async () => ({ data: null, error: null }) };
    if (table in paperStores || table === 'user_risk_limits') {
      return {
        select: () => routeTableQuery(table, 'select'),
        update: (body: any) => routeTableQuery(table, 'update', body),
        upsert: (body: any) => routeTableQuery(table, 'upsert', body),
      };
    }
    throw new Error(`Unexpected service table in route test: ${table}`);
  },
};

function inject(path: string, exports: any) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}
inject('../src/lib/supabase/server', { createClient: async () => supabaseServer });
inject('../src/lib/supabase/service', { createServiceClient: () => serviceClient });
inject('../src/lib/notification-dispatcher', { dispatchNotification: async () => undefined });
global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (url.includes('/internal/kill-switch')) {
    runnerRequests.push({ url, init: init || {} });
    if (rejectRunner) throw new Error('offline runner unreachable');
    return runnerResponses.shift() || Response.json({ success: true, remaining_positions: 0, remaining_workers: 0 });
  }
  if (url.includes('paper-api.alpaca.markets')) {
    const method = init?.method || 'GET';
    if (url.endsWith('/v2/orders?status=open&limit=500') && method === 'GET') return Response.json([]);
    if (url.endsWith('/v2/orders') && method === 'DELETE') return Response.json([]);
    if (url.endsWith('/v2/positions') && method === 'GET') return Response.json([]);
    if (url.endsWith('/v2/positions?cancel_orders=true') && method === 'DELETE') return Response.json([]);
  }
  proxiedRequests.push({ url, init: init || {} });
  return Response.json({ success: true, code: 'KILL_SWITCH_VERIFIED' });
}) as typeof fetch;
inject('../src/lib/credential-vault', {
  credentialVault: {
    async getAllAccounts() {
      return [{ broker_name: 'ALPACA', account_id: 'OFFLINE-ROUTE-ACCOUNT', is_active: true, broker_metadata: {} }];
    },
    async decryptCredentials() {
      return { api_key: 'offline-key', api_secret: 'offline-secret' };
    },
  },
});
inject('../src/lib/pretrade-safety-gate', { ALL_TRADING_HALTED: '*ALL_TRADING_HALTED*' });
inject('../src/lib/broker-credentials-store', { getBrokerDeveloperCredentials: () => ({ apiKey: 'offline' }) });

function reset() {
  for (const key of ['KILLSWITCH_SECRET', 'KILLSWITCH_SERVICE_USER_ID', 'BACKTEST_RUNNER_SECRET', 'BACKTEST_RUNNER_URL', 'GCP_BACKTEST_SERVICE_URL', 'NEXT_PUBLIC_APP_URL']) {
    delete process.env[key];
  }
  for (const [table, rows] of Object.entries(paperStores)) rows.splice(0, rows.length);
  paperStores.active_bots.push({ id: 'route-paper-bot', user_id: SESSION_USER, status: 'ACTIVE' });
  paperStores.paper_ledgers.push({ bot_id: 'route-paper-bot', open_positions: 0 });
  authenticatedUser = { id: SESSION_USER };
  authCalls = 0;
  riskOwners = [];
  runnerResponses = [];
  runnerRequests = [];
  rejectRunner = false;
  proxiedRequests = [];
  subscriptionUpdates = [];
}

function request(body: any = {}, headers: Record<string, string> = {}): Request {
  return new Request('https://offline.invalid/api/kill-switch', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
}

let routeLoads = 0;
async function loadPrimary(env: Record<string, string | undefined>) {
  Object.assign(process.env, env);
  const executorPath = require.resolve('../src/lib/broker-killswitch-executor');
  delete require.cache[executorPath];
  const path = require.resolve('../src/app/api/kill-switch/route');
  delete require.cache[path];
  return import(`../src/app/api/kill-switch/route?offline=${routeLoads++}`);
}

async function loadProxy() {
  delete process.env.KILLSWITCH_SECRET;
  const path = require.resolve('../src/app/api/broker/killswitch/route');
  delete require.cache[path];
  return import('../src/app/api/broker/killswitch/route');
}

async function run() {
  reset();
  let route: Awaited<ReturnType<typeof loadPrimary>> = await loadPrimary({});
  let response: Response = await route.POST(request({ user_id: 'attacker-supplied' }));
  assert.equal(response.status, 200);
  assert.equal(riskOwners[0], SESSION_USER, 'normal identity must come only from the session');
  assert.equal(runnerRequests.length, 0, 'an explicitly absent runner is skipped');

  reset();
  route = await loadPrimary({ KILLSWITCH_SECRET: SHARED_SECRET });
  response = await route.POST(request({ user_id: 'attacker-supplied' }, { Authorization: `Bearer ${SHARED_SECRET}` }));
  assert.equal(response.status, 403);
  assert.equal(riskOwners.length, 0, 'unmapped shared secret must never select a body tenant');

  reset();
  route = await loadPrimary({ KILLSWITCH_SECRET: SHARED_SECRET, KILLSWITCH_SERVICE_USER_ID: SERVICE_USER });
  response = await route.POST(request({ user_id: 'attacker-supplied' }, { 'X-KillSwitch-Auth': SHARED_SECRET }));
  assert.equal(response.status, 200);
  assert.equal(riskOwners[0], SERVICE_USER, 'direct auth must use only the server allowlist');

  reset();
  authenticatedUser = null;
  response = await route.POST(request({ user_id: SERVICE_USER }));
  assert.equal(response.status, 401);
  assert.equal(riskOwners.length, 0);
  console.log('PASS: primary route uses sessions, rejects unmapped service auth, and ignores body user_id');

  reset();
  route = await loadPrimary({});
  response = await route.POST(request({ broker_name: 'ALPACA' }));
  assert.equal(response.status, 200);
  assert.equal(runnerRequests.length, 0);
  assert.equal(subscriptionUpdates.length, 0);
  console.log('PASS: a named live broker does not dispatch runner paper or pause subscriptions');

  reset();
  route = await loadPrimary({ BACKTEST_RUNNER_URL: 'https://runner.offline.invalid', BACKTEST_RUNNER_SECRET: RUNNER_SECRET });
  runnerResponses = [Response.json({ success: false, error: 'offline runner unavailable' }, { status: 503 })];
  response = await route.POST(request());
  const payload: any = await response.json();
  assert.equal(response.status, 502);
  assert.equal(payload.success, false);
  assert.equal(payload.gcpDispatchStatus, 'GCP_INCOMPLETE');
  console.log('PASS: runner executor failure prevents route success');

  reset();
  const proxy: any = await loadProxy();
  global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    proxiedRequests.push({ url: String(input), init: init || {} });
    return Response.json({ success: true, code: 'KILL_SWITCH_VERIFIED' });
  }) as typeof fetch;
  response = await proxy.POST(request({ broker_name: 'ALL', user_id: 'attacker-supplied' }, {
    Cookie: 'offline-session=valid', Authorization: `Bearer ${SHARED_SECRET}`,
  }));
  assert.equal(response.status, 200);
  const forwardedHeaders = new Headers(proxiedRequests[0].init.headers);
  assert.equal(forwardedHeaders.get('Cookie'), 'offline-session=valid');
  assert.equal(forwardedHeaders.has('X-KillSwitch-Auth'), false);
  assert.equal(forwardedHeaders.has('Authorization'), false);
  assert.equal(JSON.parse(String(proxiedRequests[0].init.body)).user_id, SESSION_USER);
  assert.ok(!Object.values(forwardedHeaders).includes(SHARED_SECRET));

  reset();
  authenticatedUser = null;
  response = await proxy.POST(request({ user_id: SERVICE_USER }));
  assert.equal(response.status, 401);
  assert.equal(proxiedRequests.length, 0);
  console.log('PASS: browser proxy requires getUser, forwards cookies only, and never sends shared secrets');
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
