import assert from 'node:assert/strict';

/**
 * Stage 2 reconciliation gates.
 *
 * The cron reconciler re-validates account state, risk, budget, and price
 * evidence before it places a Stage 2 buy order. A stale or unavailable
 * decision quote, a blocked account, or insufficient settled buying power must
 * fail closed into recovery instead of submitting an order.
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
  constructor(
    private readonly service: FakeService,
    private readonly table: string,
  ) {}

  select(_columns: string) {
    return this;
  }

  eq(_column: string, _value: unknown) {
    return this;
  }

  update(values: Record<string, unknown>) {
    this.service.updates.push({ table: this.table, values });
    if (this.table === 'us_paper_rebalance_legs') {
      for (const leg of this.service.legs) {
        if (values.status) leg.status = values.status;
        if (values.broker_order_id) leg.broker_order_id = values.broker_order_id;
      }
    }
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

  constructor(readonly legs: any[]) {}

  from(table: string) {
    return new FakeQuery(this, table);
  }

  async rpc(name: string) {
    this.rpcCalls.push(name);
    return { data: true, error: null };
  }
}

function baseLegs() {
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
    id: 'batch-gates-1',
    user_id: 'user-gates-1',
    broker_account_id: 'live-account-1',
    environment: 'LIVE',
    broker: 'SCHWAB',
    status: 'SELL_IN_FLIGHT',
  };
}

async function run(options: {
  account?: Record<string, unknown>;
  quote?: Record<string, unknown> | null;
}) {
  const service = new FakeService(baseLegs());
  const submitted: any[] = [];

  const outcome = await reconcileUsInFlightBatch(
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
          return options.account ?? {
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
        async getDecisionQuote() {
          if (options.quote === null) throw new Error('STALE_DECISION_QUOTE');
          return options.quote ?? {
            symbol: 'AAPL',
            bid: 199,
            ask: 200,
            timestamp: '2026-11-29T15:00:00.000Z',
            feed: 'sip',
          };
        },
        async getOrderById(_credentials: unknown, orderId: string) {
          return { id: orderId, normalizedStatus: 'FILLED', normalizedSide: 'BUY', symbol: 'AAPL' };
        },
        async submitOrder(_credentials: unknown, request: any) {
          submitted.push(request);
          return { id: 'buy-order-1', normalizedStatus: 'FILLED', normalizedSide: 'BUY' };
        },
      }),
      assertNotHalted: async () => undefined,
      checkSession: () => ({ allowed: true }),
      recordAudit: async () => ({}),
    },
  );

  return { outcome, service, submitted };
}

void (async () => {
  // ── A stale or unavailable fresh quote fails closed ───────────────────────
  {
    const { outcome, service, submitted } = await run({ quote: null });
    assert.equal(outcome, 'RECOVERY_REQUIRED');
    assert.equal(submitted.length, 0, 'no order may be submitted without fresh quote evidence');
    assert.equal(
      service.updates.some(update => update.table === 'us_paper_rebalance_batches' && update.values.status === 'RECONCILIATION_REQUIRED'),
      true,
    );
  }

  // ── Insufficient settled buying power fails closed ───────────────────────
  {
    const { outcome, submitted } = await run({
      account: {
        equity: 100000,
        cash: 100,
        buyingPower: 100,
        nonMarginableBuyingPower: 100,
        daytradeCount: 0,
        patternDayTrader: false,
        tradingBlocked: false,
        multiplier: 1,
        accountType: 'cash',
      },
    });
    assert.equal(outcome, 'RECOVERY_REQUIRED');
    assert.equal(submitted.length, 0, 'no order may be submitted without settled buying power');
  }

  // ── A trading-blocked account fails closed ───────────────────────────────
  {
    const { outcome, submitted } = await run({
      account: {
        equity: 100000,
        cash: 50000,
        buyingPower: 50000,
        nonMarginableBuyingPower: 50000,
        daytradeCount: 0,
        patternDayTrader: false,
        tradingBlocked: true,
        multiplier: 1,
        accountType: 'cash',
      },
    });
    assert.equal(outcome, 'RECOVERY_REQUIRED');
    assert.equal(submitted.length, 0, 'no order may be submitted on a blocked account');
  }

  // ── A pattern day trader below the equity minimum fails closed ───────────
  {
    const { outcome, submitted } = await run({
      account: {
        equity: 10000,
        cash: 50000,
        buyingPower: 50000,
        nonMarginableBuyingPower: 50000,
        daytradeCount: 3,
        patternDayTrader: true,
        tradingBlocked: false,
        multiplier: 1,
        accountType: 'margin',
      },
    });
    assert.equal(outcome, 'RECOVERY_REQUIRED');
    assert.equal(submitted.length, 0, 'the PDT guard must block a Stage 2 buy');
  }

  // ── A healthy account submits the Stage 2 buy at the fresh quote ─────────
  {
    const { outcome, submitted } = await run({
      quote: {
        symbol: 'AAPL',
        bid: 249,
        ask: 250,
        timestamp: '2026-11-29T15:00:00.000Z',
        feed: 'sip',
      },
    });
    assert.equal(outcome, 'COMPLETED');
    assert.equal(submitted.length, 1);
    assert.equal(submitted[0].symbol, 'AAPL');
    assert.equal(submitted[0].side, 'BUY');
    assert.equal(submitted[0].quantity, 3);
    assert.equal(submitted[0].limitPrice, 250, 'the limit collar must use the fresh quote');
  }

  console.log('PASS: Stage 2 reconciliation re-validates account state, PDT risk, settled buying power, and fresh quote evidence before submitting buys.');
})().catch(error => { console.error(error); process.exitCode = 1; });
