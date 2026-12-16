/** Offline desk proxy tests. Run: npx tsx tests/test_audit_desk_security_proxies.ts */
import assert from 'node:assert/strict';

let userId: string | null = null;
let memberships: Record<string, string> = { 'owned-org': 'OWNER' };
let reviews: Record<string, string> = { 'review-1': 'owned-org' };
const remoteRequests: Array<{ url: string; init?: RequestInit }> = [];

function lookup(table: string) {
  const filters: Record<string, string> = {};
  const builder: any = {
    eq(column: string, value: string) { filters[column] = value; return builder; },
    maybeSingle() {
      if (table === 'organization_members') {
        const role = memberships[filters.org_id];
        return Promise.resolve({ data: role && filters.user_id === userId ? { org_id: filters.org_id, role } : null, error: null });
      }
      const orgId = reviews[filters.id];
      return Promise.resolve({ data: orgId ? { org_id: orgId } : null, error: null });
    },
  };
  return builder;
}

const authClient = { auth: { async getUser() {
  return { data: { user: userId ? { id: userId } : null }, error: null };
} } };
const serverPath = require.resolve('../src/lib/supabase/server');
const servicePath = require.resolve('../src/lib/supabase/service');
require.cache[serverPath] = { id: serverPath, filename: serverPath, loaded: true, exports: { createClient: async () => authClient } } as any;
require.cache[servicePath] = { id: servicePath, filename: servicePath, loaded: true, exports: { createServiceClient: () => ({
  from(table: string) { return { select: () => lookup(table) }; },
}) } } as any;

const proxyPath = require.resolve('../src/lib/backendProxy');
require.cache[proxyPath] = { id: proxyPath, filename: proxyPath, loaded: true, exports: {
  fetchBackend: async (url: string, init?: RequestInit) => {
    remoteRequests.push({ url, init });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  },
} } as any;
global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  remoteRequests.push({ url: String(input), init });
  return new Response(JSON.stringify({ ok: true }), { status: 200 });
}) as typeof fetch;

function request(path: string, method = 'GET', body: Record<string, unknown> = {}) {
  return new Request(`http://local${path}`, method === 'GET' ? {} : { method, body: JSON.stringify(body) });
}

function headers(init?: RequestInit) {
  return init?.headers as Record<string, string>;
}

async function run() {
  process.env.BACKTEST_RUNNER_SECRET = 'audit-proxy-secret';
  const team = await import('../src/app/api/team/route');
  const factors = await import('../src/app/api/factors/route');
  const marketplace = await import('../src/app/api/marketplace/route');

  for (const handler of [team.GET, factors.GET, marketplace.POST]) {
    userId = null;
    assert.equal((await handler(request('/api'))).status, 401);
  }
  userId = 'verified-user';

  remoteRequests.length = 0;
  assert.equal((await team.GET(request('/api/team?endpoint=org&user_id=victim'))).status, 200);
  assert.equal(headers(remoteRequests[0].init)['X-Service-Auth'], 'audit-proxy-secret');
  assert.equal(headers(remoteRequests[0].init)['X-User-ID'], userId);
  assert.equal(remoteRequests[0].url.includes('user_id=victim'), false);

  remoteRequests.length = 0;
  assert.equal((await team.GET(request('/api/team?endpoint=members&org_id=other-org'))).status, 403);
  assert.equal(remoteRequests.length, 0);

  remoteRequests.length = 0;
  assert.equal((await team.PATCH(request('/api/team?endpoint=members/member-1/role', 'PATCH', {
    org_id: 'owned-org', role: 'TRADER',
  }))).status, 200);
  assert.equal(headers(remoteRequests[0].init)['X-Service-Auth'], 'audit-proxy-secret');
  assert.equal(JSON.parse(String(remoteRequests[0].init?.body)).org_id, 'owned-org');

  remoteRequests.length = 0;
  assert.equal((await team.POST(request('/api/team?endpoint=reviews/review-1/approve', 'POST', {
    reviewer_id: 'victim',
  }))).status, 200);
  const reviewBody = JSON.parse(String(remoteRequests[0].init?.body));
  assert.equal(reviewBody.reviewer_id, userId);
  assert.equal(reviewBody.org_id, 'owned-org');

  remoteRequests.length = 0;
  assert.equal((await factors.GET(request('/api/factors?endpoint=regime-pnl/strategy-1&user_id=victim'))).status, 200);
  assert.equal(headers(remoteRequests[0].init)['X-Service-Auth'], 'audit-proxy-secret');
  assert.equal(remoteRequests[0].url.includes('user_id=victim'), false);
  assert.equal(remoteRequests[0].url.includes('user_id=verified-user'), true);

  remoteRequests.length = 0;
  assert.equal((await factors.POST(request('/api/factors?endpoint=decompose', 'POST', {
    strategy_id: 'strategy-1', user_id: 'victim',
  }))).status, 200);
  assert.equal(JSON.parse(String(remoteRequests[0].init?.body)).user_id, userId);
  assert.equal(headers(remoteRequests[0].init)['X-Service-Auth'], 'audit-proxy-secret');

  remoteRequests.length = 0;
  assert.equal((await factors.GET(request('/api/factors?endpoint=../../internal'))).status, 400);
  assert.equal(remoteRequests.length, 0);

  remoteRequests.length = 0;
  userId = null;
  assert.equal((await marketplace.GET(request('/api/marketplace?endpoint=listings'))).status, 200);
  assert.equal(headers(remoteRequests[0].init)['X-Service-Auth'], undefined);
  assert.equal((await marketplace.GET(request('/api/marketplace?endpoint=subscriptions&user_id=victim'))).status, 401);
  assert.equal(remoteRequests.length, 1);

  userId = 'verified-user';
  remoteRequests.length = 0;
  assert.equal((await marketplace.POST(request('/api/marketplace?endpoint=publish', 'POST', {
    publisher_id: 'victim', strategy_id: 'strategy-1', strategy_name: 'Persisted strategy',
    verification_status: 'VERIFIED', verification_hash: 'attacker-evidence',
  }))).status, 200);
  const publishBody = JSON.parse(String(remoteRequests[0].init?.body));
  assert.equal(publishBody.publisher_id, userId);
  assert.equal('verification_status' in publishBody, false);
  assert.equal('verification_hash' in publishBody, false);
  assert.equal(headers(remoteRequests[0].init)['X-Service-Auth'], 'audit-proxy-secret');

  remoteRequests.length = 0;
  assert.equal((await marketplace.POST(request('/api/marketplace?endpoint=subscribe', 'POST', {
    subscriber_id: 'victim', listing_id: 'listing-1',
  }))).status, 200);
  assert.equal(JSON.parse(String(remoteRequests[0].init?.body)).subscriber_id, userId);

  memberships = {};
  remoteRequests.length = 0;
  assert.equal((await team.POST(request('/api/team?endpoint=org', 'POST', {
    name: 'Desk', slug: 'desk', owner_id: 'victim',
  }))).status, 200);
  assert.equal(JSON.parse(String(remoteRequests[0].init?.body)).owner_id, userId);

  console.log('PASS: desk proxy authentication, allowlists, identity injection, RBAC, and verification stripping');
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
