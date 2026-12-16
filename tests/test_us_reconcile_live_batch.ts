import assert from 'node:assert/strict';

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
    private readonly selectedRows?: any[],
  ) {}

  select(_columns: string) {
    return this;
  }

  eq(_column: string, _value: unknown) {
    return this;
  }

  update(values: Record<string, unknown>) {
    this.service.updates.push({ table: this.table, values });
    // Mirror the mutation so a follow-up read observes the persisted state.
    if (this.table === 'us_paper_rebalance_legs') {
      for (const leg of this.service.legs) {
        if (values.status) leg.status = values.status;
        if (values.broker_order_id) leg.broker_order_id = values.broker_order_id;
      }
    }
    return this;
  }

  then(resolve: (value: { data: any; error: null }) => unknown) {
    return Promise.resolve({ data: this.selectedRows || null, error: null }).then(resolve);
  }
}

class FakeService {
  readonly updates: Array<{ table: string; values: Record<string, unknown> }> = [];
  readonly rpcCalls: string[] = [];

  constructor(readonly legs: any[]) {}

  from(table: string) {
    return new FakeQuery(this, table, table === 'us_paper_rebalance_legs' ? this.legs : undefined);
  }

  async rpc(name: string) {
    this.rpcCalls.push(name);
    return { data: true, error: null };
  }
}

async function main() {
  const legs = [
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
      client_order_id: 'buy-client-id',
      status: 'RESERVED',
      broker_order_id: null,
      evidence: { decision_price_usd: 200 },
    },
  ];
  const service = new FakeService(legs);
  const submitted: any[] = [];
  let liveGateCalled = false;

  const outcome = await reconcileUsInFlightBatch(
    {
      id: 'batch-live-1',
      user_id: 'user-live-1',
      broker_account_id: 'live-account-1',
      environment: 'LIVE',
      broker: 'ALPACA',
      status: 'SELL_IN_FLIGHT',
    },
    {
      serviceClient: service,
      now: new Date('2026-11-29T15:00:00.000Z'),
      assertLiveAllowed: async () => {
        liveGateCalled = true;
      },
      requireBroker: async () => ({
        broker: 'ALPACA',
        accountId: 'live-account-1',
        accountNumber: 'live-number-1',
        environment: 'LIVE',
        dataEntitlement: 'IEX',
        credentials: { apiKey: 'key', apiSecret: 'secret', isPaper: false, account: {} },
      }),
      getAdapter: () => ({
        broker: 'ALPACA',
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
            timestamp: new Date('2026-11-29T15:00:00.000Z').toISOString(),
            feed: 'sip' as const,
          };
        },
        async getOrderById(_credentials: unknown, orderId: string) {
          return {
            id: orderId,
            normalizedStatus: 'FILLED',
            normalizedSide: 'BUY',
            symbol: 'AAPL',
          };
        },
        async submitOrder(_credentials: unknown, request: any) {
          submitted.push(request);
          return { id: 'buy-order-live-1', normalizedStatus: 'FILLED', normalizedSide: 'BUY' };
        },
      }),
      assertNotHalted: async () => undefined,
      checkSession: () => ({ allowed: true }),
      recordAudit: async () => ({}),
    },
  );

  assert.equal(outcome, 'COMPLETED');
  assert.equal(liveGateCalled, true, 'LIVE reconciliation must re-run the live execution gate');
  assert.equal(submitted.length, 1, 'Stage 2 must dispatch exactly one pending BUY');
  assert.equal(submitted[0].symbol, 'AAPL');
  assert.equal(submitted[0].side, 'BUY');
  assert.equal(submitted[0].quantity, 3);
  assert.equal(submitted[0].type, 'LIMIT');
  assert.equal(submitted[0].timeInForce, 'DAY');
  assert.equal(submitted[0].clientOrderId, 'buy-client-id');
  assert.equal(
    service.updates.some(update => update.table === 'us_paper_rebalance_batches' && update.values.status === 'COMPLETED'),
    true,
  );

  console.log('PASS: reconcile-rebalances dispatches Stage 2 BUY orders for a stored LIVE batch.');
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
