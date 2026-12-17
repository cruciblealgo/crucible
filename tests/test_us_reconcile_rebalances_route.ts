import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

const submitted: any[] = [];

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

  in(_column: string, _values: unknown[]) {
    return this;
  }

  or(_filter: string) {
    return this;
  }

  lte(_column: string, _value: unknown) {
    return this;
  }

  limit(_count: number) {
    return this;
  }

  update(values: Record<string, unknown>) {
    this.service.updates.push({ table: this.table, values });
    if (this.table === 'us_paper_rebalance_legs') {
      for (const leg of this.service.rows('us_paper_rebalance_legs') as any[]) {
        if (values.status) leg.status = values.status;
        if (values.broker_order_id) leg.broker_order_id = values.broker_order_id;
      }
    }
    return this;
  }
  then(resolve: (value: { data: any; error: null }) => unknown) {
    return Promise.resolve({ data: this.service.rows(this.table), error: null }).then(resolve);
  }
}

class FakeService {
  readonly updates: Array<{ table: string; values: Record<string, unknown> }> = [];
  readonly rpcCalls: string[] = [];

  private readonly legRows = [
    {
      id: 'sell-leg-route',
      side: 'sell',
      symbol: 'MSFT',
      quantity: 2,
      status: 'FILLED',
      broker_order_id: 'sell-order-route',
      evidence: { decision_price_usd: 400 },
    },
    {
      id: 'buy-leg-route',
      side: 'buy',
      symbol: 'AAPL',
      quantity: 3,
      client_order_id: 'buy-client-route',
      status: 'RESERVED',
      broker_order_id: null,
      evidence: { decision_price_usd: 200 },
    },
  ];

  rows(table: string) {
    if (table === 'us_paper_rebalance_batches') {
      return [{
        id: 'batch-live-route',
        user_id: 'user-live-route',
        broker_account_id: 'live-account-route',
        environment: 'LIVE',
        broker: 'ALPACA',
        status: 'SELL_IN_FLIGHT',
      }];
    }
    if (table === 'us_paper_rebalance_legs') {
      return this.legRows;
    }
    return [];
  }

  from(table: string) {
    return new FakeQuery(this, table);
  }

  async rpc(name: string) {
    this.rpcCalls.push(name);
    return { data: true, error: null };
  }
}

const service = new FakeService();

cacheModule('../src/lib/supabase/service.ts', {
  createServiceClient: () => service,
});
cacheModule('../src/lib/cron-auth.ts', {
  requireCronSecret: async () => null,
});
cacheModule('../src/lib/portfolio/broker-basket-handoff.ts', {
  persistBrokerHandoff: async () => {
    throw new Error('India handoff is not expected in this US-only test');
  },
});
cacheModule('../src/lib/portfolio/system-guard.ts', {
  assertSystemNotHalted: async () => undefined,
  recordRebalanceAuditEvent: async () => ({}),
});
cacheModule('../src/lib/execution/us-async-rebalancer.ts', {
  assertUsLiveExecutionAllowed: async () => undefined,
});
cacheModule('../src/lib/execution/us-broker-verification.ts', {
  requireVerifiedUsBroker: async () => ({
    broker: 'ALPACA',
    accountId: 'live-account-route',
    accountNumber: 'live-number-route',
    environment: 'LIVE',
    dataEntitlement: 'IEX',
    credentials: { apiKey: 'key', apiSecret: 'secret', isPaper: false, account: {} },
  }),
});
cacheModule('../src/lib/execution/us-session-guard.ts', {
  checkUsMarketSession: () => ({ allowed: true }),
  calculateLimitCollar: ({ decisionPrice }: { decisionPrice: number }) => decisionPrice,
});
cacheModule('../src/lib/execution/us-broker-adapter.ts', {
  getUsBrokerAdapter: () => ({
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
      return { id: orderId, normalizedStatus: 'FILLED', normalizedSide: 'BUY', symbol: 'AAPL' };
    },
    async submitOrder(_credentials: unknown, request: any) {
      submitted.push(request);
      return { id: 'buy-order-route', normalizedStatus: 'FILLED', normalizedSide: 'BUY' };
    },
  }),
});

const { POST } = require('../src/app/api/cron/reconcile-rebalances/route.ts');

async function main() {
  const response = await POST(new NextRequest(
    'http://localhost/api/cron/reconcile-rebalances',
    { method: 'POST' },
  ));
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.reconciliation.us_reconciled_completed, 1);
  assert.equal(submitted.length, 1, 'the route must dispatch one Stage 2 BUY for the LIVE batch');
  assert.equal(submitted[0].symbol, 'AAPL');
  assert.equal(submitted[0].side, 'BUY');
  assert.equal(submitted[0].quantity, 3);
  assert.equal(submitted[0].clientOrderId, 'buy-client-route');

  console.log('PASS: reconcile-rebalances route dispatches Stage 2 BUY orders for a stored LIVE batch.');
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
