import assert from 'node:assert/strict';

/**
 * Broker-neutral US async rebalance engine.
 *
 * A LIVE Schwab batch must resolve Schwab credentials, submit through the
 * `UsBrokerExecutionAdapter` contract with explicit broker-neutral order
 * intents, and never be reported as completed before the broker confirms the
 * fills. The batch's persisted broker and mode must also be enforced.
 */

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

// ── Fake Supabase service client ────────────────────────────────────────────
const rpcCalls: Array<{ name: string; args: any }> = [];
const batchUpdates: Array<Record<string, unknown>> = [];
const legUpdates: Array<Record<string, unknown>> = [];
const audits: any[] = [];

const sellLeg = {
  id: 'sell-leg',
  side: 'sell',
  symbol: 'MSFT',
  quantity: 2,
  status: 'RESERVED',
  broker_order_id: null as string | null,
  submission_started_at: null as string | null,
  client_order_id: 'sell-client-id',
  evidence: { decision_price_usd: 400 },
};
const buyLeg = {
  id: 'buy-leg',
  side: 'buy',
  symbol: 'AAPL',
  quantity: 3,
  status: 'RESERVED',
  broker_order_id: null as string | null,
  submission_started_at: null as string | null,
  client_order_id: 'buy-client-id',
  evidence: { decision_price_usd: 200 },
};
const legs = [sellLeg, buyLeg];

class FakeQuery {
  private readonly filters: Record<string, unknown> = {};
  private pendingUpdate: Record<string, unknown> | null = null;

  constructor(private readonly table: string) {}

  select(_columns: string) {
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters[column] = value;
    return this;
  }

  private matchingRows(): any[] {
    if (this.table !== 'us_paper_rebalance_legs') return [];
    return legs.filter(leg =>
      Object.entries(this.filters).every(([column, value]) =>
        column === 'batch_id' ? true : (leg as any)[column] === value,
      ),
    );
  }

  update(values: Record<string, unknown>) {
    if (this.table === 'us_paper_rebalance_batches') {
      batchUpdates.push(values);
    } else {
      legUpdates.push(values);
      this.pendingUpdate = values;
    }
    return this;
  }

  then(resolve: (value: { data: any; error: null }) => unknown) {
    if (this.pendingUpdate) {
      for (const leg of this.matchingRows()) {
        if (this.pendingUpdate.status) leg.status = this.pendingUpdate.status;
        if (this.pendingUpdate.broker_order_id) leg.broker_order_id = this.pendingUpdate.broker_order_id;
        if (this.pendingUpdate.error_message) (leg as any).error_message = this.pendingUpdate.error_message;
      }
      this.pendingUpdate = null;
    }
    return Promise.resolve({ data: this.matchingRows(), error: null }).then(resolve);
  }
}

const serviceClient = {
  rpc: async (name: string, args: any) => {
    rpcCalls.push({ name, args });
    if (name === 'us_paper_rebalance_reserve') {
      return {
        data: {
          id: 'batch-schwab-1',
          user_id: 'user-schwab-1',
          broker_account_id: 'encrypted-hash-abc',
          broker: 'SCHWAB',
          environment: 'LIVE',
          state_version: 3,
        },
        error: null,
      };
    }
    if (name === 'us_paper_rebalance_claim_owner') {
      return { data: true, error: null };
    }
    if (name === 'us_paper_rebalance_release_claim') {
      return { data: true, error: null };
    }
    if (name === 'us_paper_rebalance_mark_submission') {
      const leg = legs.find(candidate => candidate.id === args?.p_leg_id);
      if (!leg || leg.broker_order_id || leg.submission_started_at) {
        return { data: false, error: null };
      }
      leg.submission_started_at = args?.p_now || new Date().toISOString();
      return { data: true, error: null };
    }
    return { data: null, error: null };
  },
  from: (table: string) => new FakeQuery(table),
};

cacheModule('../src/lib/supabase/service.ts', {
  createServiceClient: () => serviceClient,
});
cacheModule('../src/lib/portfolio/system-guard.ts', {
  assertSystemNotHalted: async () => undefined,
  assertCorporateActionDriftSanity: () => undefined,
  recordRebalanceAuditEvent: async (input: any) => { audits.push(input); },
});
cacheModule('../src/lib/execution/us-session-guard.ts', {
  checkUsMarketSession: () => ({ allowed: true }),
  calculateLimitCollar: ({ decisionPrice }: { decisionPrice: number }) => decisionPrice,
});

const { executeUsAsyncRebalance, UsRebalanceExecutionError } = require('../src/lib/execution/us-async-rebalancer.ts');

function reset() {
  rpcCalls.length = 0;
  batchUpdates.length = 0;
  legUpdates.length = 0;
  audits.length = 0;
  legs[0].status = 'RESERVED';
  legs[0].broker_order_id = null;
  legs[0].submission_started_at = null;
  legs[1].status = 'RESERVED';
  legs[1].broker_order_id = null;
  legs[1].submission_started_at = null;
}

function schwabHarness(options: { normalizedStatus?: string; buyStatus?: string } = {}) {
  const submitted: any[] = [];
  const orderStatusById: Record<string, string> = {};
  const adapter = {
    broker: 'SCHWAB',
    supportsFractionalNotional: false,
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
      const status = intent.side === 'BUY'
        ? (options.buyStatus || options.normalizedStatus || 'FILLED')
        : (options.normalizedStatus || 'FILLED');
      orderStatusById[`schwab-order-${submitted.length}`] = status;
      return {
        id: `schwab-order-${submitted.length}`,
        normalizedStatus: status,
        normalizedSide: intent.side,
        symbol: intent.symbol,
      };
    },
    async getOrderById(_credentials: unknown, orderId: string) {
      return { id: orderId, normalizedStatus: orderStatusById[orderId] || options.normalizedStatus || 'FILLED' };
    },
  };
  return { submitted, adapter };
}
void (async () => {
  // ── A LIVE Schwab batch submits through the neutral adapter contract ────
  reset();
  const harness = schwabHarness({ normalizedStatus: 'FILLED' });
  const result = await executeUsAsyncRebalance(
    {
      userId: 'user-schwab-1',
      planId: 'plan-schwab-1',
      planHash: `sha256:${'a'.repeat(64)}`,
      stateVersion: 2,
      mode: 'LIVE',
      broker: 'SCHWAB',
    },
    {
      assertLiveAllowed: async () => undefined,
      requireBroker: async (_userId: string, broker: string, mode: string) => {
        assert.equal(broker, 'SCHWAB');
        assert.equal(mode, 'LIVE');
        return {
          broker: 'SCHWAB',
          accountId: 'encrypted-hash-abc',
          accountNumber: '****1234',
          environment: 'LIVE',
          dataEntitlement: 'SIP',
          credentials: { accessToken: 'access-token-1', accountHash: 'encrypted-hash-abc', isPaper: false, account: {} },
        };
      },
      getAdapter: () => harness.adapter,
      assertNotHalted: async () => undefined,
      checkSession: () => ({ allowed: true }),
      recordAudit: async (input: any) => { audits.push(input); },
    },
  );

  assert.equal(result.status, 'COMPLETED');

  // The reservation RPC is bound to the persisted broker and execution mode.
  assert.equal(rpcCalls[0].name, 'us_paper_rebalance_reserve');
  assert.equal(rpcCalls[0].args.p_broker, 'SCHWAB');
  assert.equal(rpcCalls[0].args.p_execution_mode, 'LIVE');

  // The engine claims the batch before it touches the broker and releases the
  // claim when it is done, so the cron reconciler can never work on the same
  // batch at the same time.
  assert.equal(
    rpcCalls.some(call => call.name === 'us_paper_rebalance_claim_owner'),
    true,
    'the engine must claim the batch before it submits an order',
  );
  assert.equal(
    rpcCalls.some(call => call.name === 'us_paper_rebalance_release_claim'),
    true,
    'the engine must release the claim when it is done',
  );
  const claimIndex = rpcCalls.findIndex(call => call.name === 'us_paper_rebalance_claim_owner');
  const firstSubmissionIndex = rpcCalls.findIndex(call => call.name === 'us_paper_rebalance_mark_submission');
  assert.equal(
    claimIndex < firstSubmissionIndex,
    true,
    'the claim must be taken before any submission is attempted',
  );

  // Orders are submitted with explicit broker-neutral intents.
  assert.equal(harness.submitted.length, 2);
  const sellIntent = harness.submitted.find(intent => intent.side === 'SELL');
  const buyIntent = harness.submitted.find(intent => intent.side === 'BUY');
  assert.equal(sellIntent.symbol, 'MSFT');
  assert.equal(sellIntent.quantity, 2);
  assert.equal(sellIntent.type, 'LIMIT');
  assert.equal(sellIntent.timeInForce, 'DAY');
  assert.equal(sellIntent.clientOrderId, 'sell-client-id');
  assert.equal(buyIntent.symbol, 'AAPL');
  assert.equal(buyIntent.quantity, 3);
  assert.equal(buyIntent.type, 'LIMIT');
  assert.equal(buyIntent.timeInForce, 'DAY');

  // ── An unconfirmed buy is reported as in flight, never as completed ─────
  reset();
  const pending = schwabHarness({ normalizedStatus: 'FILLED', buyStatus: 'ACCEPTED' });
  const pendingResult = await executeUsAsyncRebalance(
    {
      userId: 'user-schwab-1',
      planId: 'plan-schwab-2',
      planHash: `sha256:${'b'.repeat(64)}`,
      stateVersion: 2,
      mode: 'LIVE',
      broker: 'SCHWAB',
    },
    {
      assertLiveAllowed: async () => undefined,
      requireBroker: async () => ({
        broker: 'SCHWAB',
        accountId: 'encrypted-hash-abc',
        accountNumber: '****1234',
        environment: 'LIVE',
        dataEntitlement: 'SIP',
        credentials: { accessToken: 'access-token-1', accountHash: 'encrypted-hash-abc', isPaper: false, account: {} },
      }),
      getAdapter: () => pending.adapter,
      assertNotHalted: async () => undefined,
      checkSession: () => ({ allowed: true }),
      recordAudit: async (input: any) => { audits.push(input); },
    },
  );
  assert.equal(pendingResult.status, 'BUY_IN_FLIGHT');
  assert.equal(pendingResult.asyncHandoff, true);
  assert.equal(
    batchUpdates.some(update => update.status === 'COMPLETED'),
    false,
    'a batch with an unconfirmed buy must never be marked COMPLETED',
  );
  assert.equal(batchUpdates.some(update => update.status === 'BUY_IN_FLIGHT'), true);

  // ── A batch owned by another broker is refused ──────────────────────────
  reset();
  await assert.rejects(
    () => executeUsAsyncRebalance(
      {
        userId: 'user-schwab-1',
        planId: 'plan-schwab-3',
        planHash: `sha256:${'c'.repeat(64)}`,
        stateVersion: 2,
        mode: 'LIVE',
        broker: 'SCHWAB',
      },
      {
        assertLiveAllowed: async () => undefined,
        requireBroker: async () => ({
          broker: 'SCHWAB',
          accountId: 'a-different-account-hash',
          accountNumber: '****9999',
          environment: 'LIVE',
          dataEntitlement: 'SIP',
          credentials: { accessToken: 'access-token-1', accountHash: 'a-different-account-hash', isPaper: false, account: {} },
        }),
        getAdapter: () => ({
          broker: 'SCHWAB',
          async getAccountState() {
            return {
              equity: 100000, cash: 50000, buyingPower: 50000, daytradeCount: 0,
              patternDayTrader: false, tradingBlocked: false, multiplier: 1, accountType: 'cash',
            };
          },
        }),
        assertNotHalted: async () => undefined,
        checkSession: () => ({ allowed: true }),
        recordAudit: async () => undefined,
      },
    ),
    (error: any) => error instanceof UsRebalanceExecutionError && error.code === 'BROKER_ACCOUNT_MISMATCH',
  );

  console.log('PASS: broker-neutral US engine routes Schwab LIVE batches through the adapter contract and never completes before a fill.');
})().catch(error => { console.error(error); process.exitCode = 1; });
