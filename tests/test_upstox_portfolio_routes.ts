import assert from 'node:assert/strict';
import { normalizeUpstoxPortfolio, upstoxPortfolioEvidenceHash } from '../src/lib/portfolio/upstox-evidence';

function mock(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}
const owner = '11111111-1111-1111-1111-111111111111';
const other = '22222222-2222-2222-2222-222222222222';
let sessionUser: string | null = null;
let storedRow: Record<string, any> | null = null;
const queries: Array<Record<string, unknown>> = [];
const serviceCalls: Array<{ name: string; args: Record<string, any> }> = [];
const brokerCalls: Array<Record<string, any>> = [];
const validReceipts = Object.fromEntries(['profile', 'holdings', 'positions', 'orders', 'funds', 'quotes'].map(key => [key, { started_at: '2026-11-19T06:00:00.000Z', received_at: '2026-11-19T06:00:01.000Z' }]));
const raw = {
  profile: { status: 'success', data: { user_id: 'UCC123', broker: 'UPSTOX', is_active: true } },
  holdings: { status: 'success', data: [] }, positions: { status: 'success', data: [] }, orders: { status: 'success', data: [] },
  funds: { status: 'success', data: { available_to_trade: { total: 100, cash_available_to_trade: { total: 80 }, pledge_available_to_trade: { total: 20 } }, unavailable_to_trade: {} } },
  quotes: { status: 'success', data: {} },
};
const normalized = normalizeUpstoxPortfolio(raw, validReceipts);
const evidenceHash = upstoxPortfolioEvidenceHash(raw, validReceipts);
const serverClient = {
  auth: { getUser: async () => ({ data: { user: sessionUser ? { id: sessionUser } : null }, error: null }) },
  from(table: string) {
    const filters: Record<string, unknown> = {};
    const builder: any = {
      select() { return builder; },
      eq(column: string, value: unknown) { filters[column] = value; return builder; },
      order() { return builder; }, limit() { return builder; },
      async maybeSingle() {
        queries.push({ table, filters });
        if (table !== 'india_portfolio_snapshots') throw new Error('Unexpected table');
        const valid = storedRow && Object.entries(filters).every(([key, value]) => storedRow?.[key] === value);
        return { data: valid ? storedRow : null, error: null };
      },
    };
    return builder;
  },
};
mock('../src/lib/supabase/server.ts', { createClient: async () => serverClient });
mock('../src/lib/supabase/service.ts', { createServiceClient: () => ({
  from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'snapshot-1', user_id: owner, raw_evidence: raw }, error: null }) }) }) }) }),
  rpc: async (name: string, args: Record<string, any>) => {
    serviceCalls.push({ name, args });
    if (name === 'india_portfolio_snapshot_commit') {
      if (args.p_user_id !== owner) return { data: null, error: new Error('ownership rejected') };
      storedRow = { id: 'snapshot-1', user_id: args.p_user_id, broker_account_id: args.p_broker_account_id, evidence_hash: args.p_evidence_hash, received_at: args.p_received_at, normalized: args.p_normalized, raw_evidence: args.p_raw_evidence, created_at: args.p_received_at };
      return { data: storedRow, error: null };
    }
    return { data: null, error: new Error('Unexpected RPC') };
  },
}) });
mock('../src/lib/portfolio/upstox-readonly.ts', {
  sameOriginMutation: (req: Request) => req.headers.get('origin') === new URL(req.url).origin,
  UpstoxReadonlyError: class extends Error { constructor(readonly code: string, message: string, readonly status = 502) { super(message); } },
  readOwnedUpstoxPortfolio: async (userId: string) => {
    brokerCalls.push({ userId });
    if (userId !== owner) throw new Error('cross-user broker access');
    return { accountId: 'UCC123', raw, evidenceHash, normalized, receipts: validReceipts };
  },
});
const route = require('../src/app/api/portfolio/upstox/route.ts');
const request = new Request('http://localhost/api/portfolio/upstox', { method: 'POST', headers: { Origin: 'http://localhost' } });
void (async () => {
  let response = await route.POST(request);
  assert.equal(response.status, 401);
  assert.equal(brokerCalls.length, 0);
  assert.equal(serviceCalls.length, 0);
  sessionUser = owner;
  response = await route.POST(request);
  assert.equal(response.status, 201);
  assert.equal(brokerCalls[0].userId, owner);
  assert.equal(serviceCalls[0].args.p_user_id, owner);
  assert.equal(serviceCalls[0].args.p_raw_evidence.profile.status, 'success');
  assert.equal(serviceCalls[0].args.p_evidence_hash, evidenceHash);
  const createdBody = await response.json();
  assert.equal(createdBody.execution_enabled, false);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  response = await route.GET();
  assert.equal(response.status, 200);
  const own = await response.json();
  assert.equal(own.snapshot.snapshot_id, 'snapshot-1');
  assert.equal(own.snapshot.raw_evidence, undefined);
  assert.equal(own.snapshot.evidence_hash, evidenceHash);
  storedRow!.normalized.holdings = [{ fabricated: true }];
  response = await route.GET();
  assert.equal(response.status, 503, 'Normalized evidence inconsistent with raw cannot be displayed');
  storedRow!.normalized.holdings = [];
  sessionUser = other;
  response = await route.GET();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).snapshot, null);
  assert.equal(queries.filter(query => query.filters.user_id === other).length, 1);
  const foreignOrigin = new Request('http://localhost/api/portfolio/upstox', { method: 'POST', headers: { Origin: 'https://attacker.invalid' } });
  response = await route.POST(foreignOrigin);
  assert.equal(response.status, 403);
  assert.equal(brokerCalls.length, 1);
  console.log('Upstox route, integrity, CSRF and tenant-isolation tests: 21 passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
