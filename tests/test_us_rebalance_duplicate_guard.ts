import assert from 'node:assert/strict';

/**
 * Duplicate-order guard for the US async rebalance engine and reconciler.
 *
 * Every leg records the moment a submission was attempted. A leg that was
 * attempted but never produced a broker order id has an unknown broker
 * outcome: it is never submitted again. A leg that was never attempted (a
 * crashed engine) is submitted exactly once, and only by the worker that won
 * the atomic attempt.
 */

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

class FakeQuery {
  private readonly filters: Record<string, unknown> = {};
  private pendingUpdate: Record<string, unknown> | null = null;

  constructor(
    private readonly service: FakeService,
    private readonly table: string,
  ) {}

  select(_columns: string) {
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters[column] = value;
    return this;
  }

  private rows(): any[] {
    if (this.table === 'us_paper_rebalance_legs') return this.service.legs;
    if (this.table === 'us_paper_rebalance_batches') return [this.service.batch];
    return [];
  }

  private matchingRows(): any[] {
    return this.rows().filter(row =>
      Object.entries(this.filters).every(([column, value]) => (row as any)[column] === value),
    );
  }

  update(values: Record<string, unknown>) {
    this.pendingUpdate = values;
    return this;
  }

  then(resolve: (value: { data: any; error: null }) => unknown) {
    if (this.pendingUpdate) {
      for (const row of this.matchingRows()) {
        Object.assign(row, this.pendingUpdate);
      }
      this.pendingUpdate = null;
    }
    return Promise.resolve({ data: this.matchingRows(), error: null }).then(resolve);
  }
}

class FakeService {
  readonly batchUpdates: Array<Record<string, unknown>> = [];
  readonly rpcCalls: string[] = [];

  constructor(
    readonly legs: any[],
    readonly batch: Record<string, any>,
  ) {}

  from(table: string) {
    return new FakeQuery(this, table);
  }

  async rpc(name: string, args: any) {
    this.rpcCalls.push(name);
    if (name === 'us_paper_rebalance_reserve') {
      return { data: this.batch, error: null };
    }
    if (name === 'us_paper_rebalance_claim' || name === 'us_paper_rebalance_claim_owner' || name === 'us_paper_rebalance_release_claim') {
      return { data: true, error: null };
    }
    if (name === 'us_paper_rebalance_mark_submission') {
      const leg = this.legs.find(candidate => candidate.id === args?.p_leg_id);
      if (!leg || leg.broker_order_id || leg.submission_started_at) {
        return { data: false, error: null };
      }
      leg.submission_started_at = args?.p_now || new Date().toISOString();
      return { data: true, error: null };
    }
    return { data: null, error: null };
  }

  recordBatchUpdate(values: Record<string, unknown>) {
    this.batchUpdates.push(values);
  }
}

// ── Engine harness ──────────────────────────────────────────────────────────
const engineAudits: any[] = [];

cacheModule('../src/lib/supabase/service.ts', {
  createServiceClient: () => engineService,
});
cacheModule('../src/lib/portfolio/system-guard.ts', {
  assertSystemNotHalted: async () => undefined,
  assertCorporateActionDriftSanity: () => undefined,
  recordRebalanceAuditEvent: async (input: any) => { engineAudits.push(input); },
});
cacheModule('../src/lib/execution/us-session-guard.ts', {
  checkUsMarketSession: () => ({ allowed: true }),
  calculateLimitCollar: ({ decisionPrice }: { decisionPrice: number }) => decisionPrice,
});

const engineLegs = [
  {
    id: 'sell-leg',
    batch_id: 'batch-ambiguous',
    side: 'sell',
    symbol: 'MSFT',
    quantity: 2,
    status: 'SUBMITTING',
    broker_order_id: null as string | null,
    submission_started_at: '2026-11-29T14:59:00.000Z' as string | null,
    client_order_id: 'sell-client-id',
    evidence: { decision_price_usd: 400 },
  },
];

const engineService = new FakeService(engineLegs, {
  id: 'batch-ambiguous',
  user_id: 'user-ambiguous',
  broker_account_id: 'account-hash-1',
  broker: 'SCHWAB',
  environment: 'LIVE',
  status: 'SUBMITTING',
});

const { executeUsAsyncRebalance } = require('../src/lib/execution/us-async-rebalancer.ts');

// ── Reconciler harness ───────────────────────────────────────────────────────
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

function reconcilerLegs(overrides: { sell: Record<string, unknown>; buy: Record<string, unknown> }) {
  return [
    {
      id: 'sell-leg',
      batch_id: 'batch-crashed',
      side: 'sell',
      symbol: 'MSFT',
      quantity: 2,
      status: 'SUBMITTING',
      broker_order_id: null,
      submission_started_at: null,
      client_order_id: 'sell-client-id',
      evidence: { decision_price_usd: 400 },
      ...overrides.sell,
    },
    {
      id: 'buy-leg',
      batch_id: 'batch-crashed',
      side: 'buy',
      symbol: 'AAPL',
      quantity: 3,
      status: 'SUBMITTING',
      broker_order_id: null,
      submission_started_at: null,
      client_order_id: 'buy-client-id',
      evidence: { decision_price_usd: 200 },
      ...overrides.buy,
    },
  ];
}

function reconcilerBatch() {
  return {
    id: 'batch-crashed',
    user_id: 'user-crashed',
    broker_account_id: 'account-hash-1',
    broker: 'SCHWAB',
    environment: 'LIVE',
    status: 'SUBMITTING',
  };
}

async function runReconciler(legs: any[]) {
  const service = new FakeService(legs, reconcilerBatch());
  const submitted: any[] = [];

  const outcome = await reconcileUsInFlightBatch(reconcilerBatch(), {
    serviceClient: service,
    now: new Date('2026-11-29T15:00:00.000Z'),
    assertLiveAllowed: async () => undefined,
    requireBroker: async () => ({
      broker: 'SCHWAB',
      accountId: 'account-hash-1',
      accountNumber: '****1234',
      environment: 'LIVE',
      dataEntitlement: 'SIP',
      credentials: { accessToken: 'access-token-1', accountHash: 'account-hash-1', isPaper: false, account: {} },
    }),
    getAdapter: () => ({
      broker: 'SCHWAB',
      async getAccountState() {
        return {
          equity: 100000,
          cash: 50000,
          buyingPower: 50000,
          nonMarginableBuyingPower: 50000,
          daytradeCount: 0,
          patternDayTrader: false,
          tradingBlocked: false,
          multiplier: 1,
          accountType: 'cash',
        };
      },
      async getDecisionQuote(_credentials: unknown, symbol: string) {
        return {
          symbol,
          bid: 199,
          ask: 200,
          timestamp: '2026-11-29T15:00:00.000Z',
          feed: 'sip',
        };
      },
      async getOrderById(_credentials: unknown, orderId: string) {
        return { id: orderId, normalizedStatus: 'FILLED', normalizedSide: 'SELL', symbol: 'MSFT' };
      },
      async submitOrder(_credentials: unknown, intent: any) {
        submitted.push(intent);
        return {
          id: `order-${submitted.length}`,
          normalizedStatus: 'FILLED',
          normalizedSide: intent.side,
          symbol: intent.symbol,
        };
      },
    }),
    assertNotHalted: async () => undefined,
    checkSession: () => ({ allowed: true }),
    recordAudit: async () => ({}),
  });

  return { outcome, service, submitted };
}

void (async () => {
  // ── The engine never resubmits a leg with an unknown broker outcome ──────
  {
    engineService.rpcCalls.length = 0;
    engineLegs[0].submission_started_at = '2026-11-29T14:59:00.000Z';
    engineLegs[0].broker_order_id = null;
    engineLegs[0].status = 'SUBMITTING';

    const submitted: any[] = [];
    const result = await executeUsAsyncRebalance(
      {
        userId: 'user-ambiguous',
        planId: 'plan-ambiguous',
        planHash: `sha256:${'d'.repeat(64)}`,
        stateVersion: 1,
        mode: 'LIVE',
        broker: 'SCHWAB',
      },
      {
        assertLiveAllowed: async () => undefined,
        requireBroker: async () => ({
          broker: 'SCHWAB',
          accountId: 'account-hash-1',
          accountNumber: '****1234',
          environment: 'LIVE',
          dataEntitlement: 'SIP',
          credentials: { accessToken: 'access-token-1', accountHash: 'account-hash-1', isPaper: false, account: {} },
        }),
        getAdapter: () => ({
          broker: 'SCHWAB',
          async getAccountState() {
            return {
              equity: 100000,
              cash: 50000,
              buyingPower: 50000,
              nonMarginableBuyingPower: 50000,
              daytradeCount: 0,
              patternDayTrader: false,
              tradingBlocked: false,
              multiplier: 1,
              accountType: 'cash',
            };
          },
          async submitOrder(_credentials: unknown, intent: any) {
            submitted.push(intent);
            return { id: 'order-x', normalizedStatus: 'FILLED', normalizedSide: intent.side };
          },
        }),
        assertNotHalted: async () => undefined,
        checkSession: () => ({ allowed: true }),
        recordAudit: async () => undefined,
      },
    );

    assert.equal(result.status, 'NEEDS_RECOVERY');
    assert.equal(submitted.length, 0, 'an ambiguous leg must never be submitted again');
    assert.equal(
      engineService.rpcCalls.includes('us_paper_rebalance_mark_submission'),
      false,
      'an ambiguous leg must not even be marked for submission',
    );
  }

  // ── The reconciler submits a never-attempted sell exactly once ───────────
  {
    const { outcome, submitted } = await runReconciler(
      reconcilerLegs({ sell: {}, buy: {} }),
    );
    assert.equal(outcome, 'COMPLETED', 'a crashed engine leaves a batch the reconciler can finish');
    assert.equal(submitted.length, 2, 'the sell and the buy are each submitted once');
    assert.equal(submitted[0].side, 'SELL');
    assert.equal(submitted[1].side, 'BUY');
  }

  // ── The reconciler never resubmits an ambiguous sell ─────────────────────
  {
    const { outcome, submitted } = await runReconciler(
      reconcilerLegs({
        sell: { submission_started_at: '2026-11-29T14:59:00.000Z' },
        buy: {},
      }),
    );
    assert.equal(outcome, 'RECOVERY_REQUIRED');
    assert.equal(submitted.length, 0, 'an ambiguous sell must not be resubmitted');
  }

  console.log('PASS: ambiguous legs are never resubmitted and never-attempted legs are submitted exactly once.');
})().catch(error => { console.error(error); process.exitCode = 1; });
