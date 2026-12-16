import assert from 'node:assert/strict';

/**
 * Reconciliation claim lease.
 *
 * Overlapping cron workers must never submit the same Stage 2 order twice.
 * The reconciler therefore claims the batch before it touches the broker: a
 * lost race skips the batch, and a failed claim fails closed.
 */

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

cacheModule('../src/lib/execution/us-async-rebalancer.ts', {
  assertUsLiveExecutionAllowed: async () => undefined,
});
cacheModule('../src/lib/portfolio/system-guard.ts', {
  assertSystemNotHalted: async () => undefined,
  recordRebalanceAuditEvent: async () => ({}),
});
cacheModule('../src/lib/execution/us-session-guard.ts', {
  checkUsMarketSession: () => ({ allowed: true }),
  calculateLimitCollar: ({ decisionPrice }: { decisionPrice: number }) => decisionPrice,
});

const { reconcileUsInFlightBatch } = require('../src/lib/execution/us-rebalance-reconciler.ts');

class FakeQuery {
  constructor(private readonly service: FakeService, private readonly table: string) {}

  select(_columns: string) {
    return this;
  }

  eq(_column: string, _value: unknown) {
    return this;
  }

  update(values: Record<string, unknown>) {
    this.service.updates.push({ table: this.table, values });
    return this;
  }

  then(resolve: (value: { data: any; error: null }) => unknown) {
    const data = this.table === 'us_paper_rebalance_legs' ? this.service.legs : null;
    return Promise.resolve({ data, error: null }).then(resolve);
  }
}

class FakeService {
  readonly updates: Array<{ table: string; values: Record<string, unknown> }> = [];
  readonly rpcCalls: string[] = [];

  constructor(
    readonly legs: any[],
    private readonly claimResult: { data: boolean | null; error: { message: string } | null },
  ) {}

  from(table: string) {
    return new FakeQuery(this, table);
  }

  async rpc(name: string) {
    this.rpcCalls.push(name);
    if (name === 'us_paper_rebalance_claim') return this.claimResult;
    return { data: true, error: null };
  }
}

function legs() {
  return [
    {
      id: 'sell-leg',
      side: 'sell',
      symbol: 'MSFT',
      quantity: 2,
      status: 'FILLED',
      broker_order_id: 'sell-order',
      evidence: { decision_price_usd: 400 },
    },
    {
      id: 'buy-leg',
      side: 'buy',
      symbol: 'AAPL',
      quantity: 3,
      status: 'RESERVED',
      broker_order_id: null,
      client_order_id: 'buy-client-id',
      evidence: { decision_price_usd: 200 },
    },
  ];
}

function batch() {
  return {
    id: 'batch-claim-1',
    user_id: 'user-claim-1',
    broker_account_id: 'live-account-1',
    environment: 'LIVE',
    broker: 'SCHWAB',
    status: 'SELL_IN_FLIGHT',
  };
}

async function run(claimResult: { data: boolean | null; error: { message: string } | null }) {
  const service = new FakeService(legs(), claimResult);
  const brokerCalls: string[] = [];

  const promise = reconcileUsInFlightBatch(
    batch(),
    {
      serviceClient: service,
      now: new Date('2026-11-29T15:00:00.000Z'),
      assertLiveAllowed: async () => undefined,
      requireBroker: async () => ({
        broker: 'SCHWAB',
        accountId: 'live-account-1',
        accountNumber: '****1234',
        environment: 'LIVE',
        dataEntitlement: 'SIP',
        credentials: { accessToken: 'access-token-1', accountHash: 'live-account-1', isPaper: false, account: {} },
      }),
      getAdapter: () => ({
        broker: 'SCHWAB',
        async getAccountState() {
          brokerCalls.push('getAccountState');
          throw new Error('the broker must not be contacted without a claim');
        },
        async getDecisionQuote() {
          brokerCalls.push('getDecisionQuote');
          throw new Error('the broker must not be contacted without a claim');
        },
        async getOrderById() {
          brokerCalls.push('getOrderById');
          throw new Error('the broker must not be contacted without a claim');
        },
        async submitOrder() {
          brokerCalls.push('submitOrder');
          throw new Error('the broker must not be contacted without a claim');
        },
      }),
      assertNotHalted: async () => undefined,
      checkSession: () => ({ allowed: true }),
      recordAudit: async () => ({}),
    },
  );

  return { promise, service, brokerCalls };
}

void (async () => {
  // ── A lost claim race skips the batch without touching the broker ─────────
  {
    const { promise, service, brokerCalls } = await run({ data: false, error: null });
    assert.equal(await promise, 'SKIPPED');
    assert.deepEqual(brokerCalls, [], 'a batch that is not claimed must never reach the broker');
    assert.deepEqual(service.rpcCalls, ['us_paper_rebalance_claim']);
    assert.equal(service.updates.length, 0, 'a skipped batch must not be mutated');
  }

  // ── A failed claim fails closed ───────────────────────────────────────────
  {
    const { promise, service, brokerCalls } = await run({ data: null, error: { message: 'relation missing' } });
    await assert.rejects(
      () => promise,
      (error: any) => /US_BATCH_CLAIM_FAILED/.test(String(error?.message || '')),
    );
    assert.deepEqual(brokerCalls, [], 'a failed claim must never reach the broker');
    assert.deepEqual(service.rpcCalls, ['us_paper_rebalance_claim']);
  }

  console.log('PASS: reconciliation claims the batch with a lease and fails closed when the claim is lost or unavailable.');
})().catch(error => { console.error(error); process.exitCode = 1; });
