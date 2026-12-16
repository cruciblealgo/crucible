import assert from 'node:assert/strict';

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}
const rows: any[] = [];
const updates: any[] = [];
const service = {
  from: () => ({
    select: () => {
      const query: any = {
        filters: {} as Record<string, string>,
        eq(field: string, value: string) { this.filters[field] = value; return this; },
        maybeSingle: async () => ({ data: rows.find(row => Object.entries(query.filters).every(([field, value]) => row[field] === value)) || null, error: null }),
      };
      return query;
    },
    insert: async (row: any) => {
      if (rows[0]) return { error: { code: '23505' } };
      rows[0] = row;
      return { error: null };
    },
    update: (values: any) => {
      const query: any = {
        filters: {} as Record<string, string>,
        eq(field: string, value: string) { this.filters[field] = value; return this; },
        select() { return this; },
        maybeSingle: async () => {
          assert.deepEqual(Object.keys(query.filters).sort(), ['client_order_id', 'status', 'user_id']);
          if (!rows[0] || Object.entries(query.filters).some(([field, value]) => rows[0][field] !== value)) return { data: null, error: null };
          rows[0] = { ...rows[0], ...values };
          updates.push(values);
          return { data: rows[0], error: null };
        },
      };
      return query;
    },
  }),
};
cacheModule('../src/lib/supabase/service.ts', { createServiceClient: () => service });
const paper = { broker: 'ALPACA', accountId: 'paper-account', accountNumber: 'PAPER-001', environment: 'PAPER', dataEntitlement: 'IEX', credentials: {} };
let activePaper: any = paper;
cacheModule('../src/lib/execution/broker-paper.ts', { requireVerifiedAlpacaPaper: async () => activePaper, requireTradablePaperAsset: async () => ({ instrument: { symbol: 'SPY' }, asset: { tradable: true } }) });
let brokerOrder = { id: 'broker-order-1', client_order_id: 'us-paper-test-001', status: 'accepted', symbol: 'SPY', side: 'buy', qty: '1', filled_qty: '0', filled_avg_price: null };
let submissions = 0;
let brokerLookups = 0;
cacheModule('../src/lib/us-execution-client.ts', {
  alpacaRequest: async (_credentials: unknown, path: string, init?: RequestInit) => {
    if (path === '/v2/orders') {
      submissions += 1;
      const body = JSON.parse(String(init?.body));
      assert.equal(body.qty, 1);
      assert.equal(body.symbol, 'SPY');
      assert.equal(body.client_order_id, 'us-paper-test-001');
      return brokerOrder;
    }
    if (path.startsWith('/v2/orders:by_client_order_id')) { brokerLookups += 1; return brokerOrder; }
    throw new Error(`Unexpected broker request ${path}`);
  },
});
const { submitUsPaperOrder, reconcileUsPaperOrder } = require('../src/lib/execution/us-paper-orders.ts');
const intent = { userId: 'owner-1', strategyId: 'strategy-1', strategyRevision: 1, irHash: `sha256:${'a'.repeat(64)}`, symbol: 'SPY', side: 'buy', qty: 1, clientOrderId: 'us-paper-test-001' };

void (async () => {
  const result = await submitUsPaperOrder(intent);
  assert.equal(result.evidence.order_id, 'broker-order-1');
  assert.equal(result.evidence.environment, 'PAPER');
  assert.equal(result.evidence.execution_kind, 'BROKER_SIMULATED_PAPER');
  assert.equal(result.evidence_kind, 'BROKER_SUBMISSION');
  assert.equal(submissions, 1);
  assert.equal(rows[0].strategy_revision, 1);
  assert.equal(rows[0].filled_qty, 0);
  assert.ok(rows[0].updated_at);
  const replay = await submitUsPaperOrder(intent);
  assert.equal(replay.replayed, true);
  assert.equal(replay.evidence_kind, 'STORED_SUBMISSION');
  assert.equal(submissions, 1, 'same intent must not duplicate a broker order');
  await assert.rejects(() => submitUsPaperOrder({ ...intent, qty: 2 }), (error: any) => error.code === 'IDEMPOTENCY_CONFLICT');
  assert.equal(submissions, 1);
  brokerOrder = { ...brokerOrder, status: 'partially_filled', filled_qty: '0.5', filled_avg_price: '600.10' };
  const reconciled = await reconcileUsPaperOrder('owner-1', intent.clientOrderId);
  assert.equal(reconciled.status, 'PARTIALLY_FILLED');
  assert.equal(reconciled.filled_qty, 0.5);
  assert.equal(reconciled.filled_avg_price, 600.1);
  assert.equal(rows[0].filled_avg_price, 600.1);
  assert.equal(reconciled.execution_kind, 'BROKER_SIMULATED_PAPER');
  await assert.rejects(() => reconcileUsPaperOrder('owner-1', 'not-owned-001'), (error: any) => error.code === 'ORDER_INTENT_NOT_FOUND');
  assert.equal(brokerLookups, 1, 'unowned client IDs must not be queried at the broker');
  activePaper = { ...paper, accountId: 'another-paper-account' };
  await assert.rejects(() => reconcileUsPaperOrder('owner-1', intent.clientOrderId), (error: any) => error.code === 'BROKER_ACCOUNT_MISMATCH');
  assert.equal(brokerLookups, 1, 'another account must not read this order');
  activePaper = paper;
  // Unique reservation conflict: recover the winner's stored evidence, never POST twice.
  rows[0].status = 'ACCEPTED';
  const conflictReplay = await submitUsPaperOrder(intent);
  assert.equal(conflictReplay.replayed, true);
  assert.equal(submissions, 1);
  await assert.rejects(() => submitUsPaperOrder({ ...intent, symbol: 'AAPL' }), (error: any) => error.code === 'SEMANTICS_UNSUPPORTED');
  await assert.rejects(() => submitUsPaperOrder({ ...intent, qty: 0.5 }), /whole-share/);
  await assert.rejects(() => submitUsPaperOrder({ ...intent, side: 'short' }), (error: any) => error.code === 'EXECUTION_PARAMETERS_INVALID');
  await assert.rejects(() => submitUsPaperOrder({ ...intent, irHash: 'bad-hash' }), (error: any) => error.code === 'REVISION_REFERENCE_INVALID');
  console.log('PASS: durable reservation replay/conflict, ownership/account checks, broker fill evidence, stale-write fencing, and no duplicate/simulated order.');
})().catch(error => { console.error(error); process.exitCode = 1; });
