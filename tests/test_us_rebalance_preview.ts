import assert from 'node:assert/strict';
import { parseUsPortfolioContract } from '../src/lib/execution/us-portfolio-contract';

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

// The preview is broker-neutral: it resolves the verified account and the
// adapter through the reviewed registry, so both are stubbed here.
const quotes: Record<string, { bp: number; ap: number; t: string }> = {
  SPY: { bp: 500, ap: 501, t: '2020-01-01T00:00:00Z' },
  AGG: { bp: 100, ap: 101, t: '2020-01-01T00:00:00Z' },
};

const verified = {
  broker: 'ALPACA',
  accountId: 'paper-1',
  accountNumber: 'paper-1',
  environment: 'PAPER',
  dataEntitlement: 'IEX',
  credentials: { apiKey: 'user-key', apiSecret: 'user-secret', isPaper: true },
};

cacheModule('../src/lib/execution/us-broker-verification.ts', {
  requireVerifiedUsBroker: async () => verified,
});

cacheModule('../src/lib/execution/us-broker-adapter.ts', {
  getUsBrokerAdapter: () => ({
    broker: 'ALPACA',
    supportsFractionalNotional: true,
    async getAccountState() {
      return {
        equity: 100000, cash: 100000, buyingPower: 100000, nonMarginableBuyingPower: 100000,
        daytradeCount: 0, patternDayTrader: false, tradingBlocked: false, multiplier: 1, accountType: 'cash',
      };
    },
    async getPositions() { return []; },
    async getOpenOrders() { return []; },
    async getDecisionQuote(_credentials: unknown, symbol: string) {
      const quote = quotes[symbol];
      return { symbol, bid: quote.bp, ask: quote.ap, timestamp: quote.t, feed: 'sip' as const };
    },
  }),
});

cacheModule('../src/lib/us-execution-client.ts', {
  alpacaRequest: async (_credentials: unknown, path: string) => {
    if (path.startsWith('/v2/assets/')) {
      const symbol = path.split('/').pop();
      return { symbol, status: 'active', tradable: true, asset_class: 'us_equity', exchange: 'NYSE_ARCA' };
    }
    throw new Error(`Unexpected broker call ${path}`);
  },
});

const { buildUsPaperRebalancePreview } = require('../src/lib/execution/us-paper-rebalance.ts');
const contract = parseUsPortfolioContract({
  schema_version: '1.0.0', portfolio_id: '00000000-0000-4000-8000-000000000001', strategy_id: '00000000-0000-4000-8000-000000000002', strategy_revision: 1,
  strategy_ir_hash: `sha256:${'a'.repeat(64)}`, currency: 'USD', assets: [{ instrument_id: 'US:SPY', target_weight: 0.6 }, { instrument_id: 'US:AGG', target_weight: 0.4 }],
  rebalance: { cadence: 'MONTHLY', drift_threshold_pct: 5, order_type: 'MARKET', time_in_force: 'DAY', fill_policy: 'NEXT_SESSION_OPEN', execution_approval: 'EXPLICIT_PLAN_APPROVAL' },
  sizing: { quantity: 'WHOLE_SHARES', cash_reserve_pct: 0, minimum_trade_usd: 100, short_selling: false, leverage: false, fractional_orders: false },
  data_policy: { adjustment: 'raw', missing_data: 'FAIL_CLOSED', corporate_actions_required: true, delistings_required: true, point_in_time_universe: false },
});

void (async () => {
  try {
    await assert.rejects(
      () => buildUsPaperRebalancePreview(contract, 'owner-1', 'sip', new Date(Date.now() + 60000).toISOString()),
      (error: any) => error.code === 'STALE_DECISION_QUOTE',
    );

    const fresh = new Date().toISOString();
    quotes.SPY = { bp: 500, ap: 501, t: fresh };
    quotes.AGG = { bp: 100, ap: 101, t: fresh };
    const plan = await buildUsPaperRebalancePreview(contract, 'owner-1', 'sip', new Date(Date.now() + 60000).toISOString());
    const { rebalancePlanHash } = require('../src/lib/execution/us-paper-rebalance.ts');
    assert.equal(rebalancePlanHash(plan), plan.plan_hash);
    assert.equal(plan.legs.length, 2);
    assert.equal(plan.broker, 'ALPACA');
    assert.equal(plan.environment, 'PAPER');
    console.log('PASS: decision-quote freshness, complete-symbol evidence, and persisted-plan self-hash verification.');
  } finally {
    // The module cache keeps the stubbed modules alive for the whole file.
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
