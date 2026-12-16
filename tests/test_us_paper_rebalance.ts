import assert from 'node:assert/strict';
import { parseUsPortfolioContract } from '../src/lib/execution/us-portfolio-contract';
import { canonicalBrokerSnapshot, planUsRebalance, rebalancePlanHash } from '../src/lib/execution/us-paper-rebalance';
import { calculateMarketFees } from '../src/lib/execution/fee-calculator';
import { calculateLimitCollar, assertQuoteFreshness, checkUsMarketSession } from '../src/lib/execution/us-session-guard';

const contract = parseUsPortfolioContract({
  schema_version: '1.0.0', portfolio_id: '00000000-0000-4000-8000-000000000001',
  strategy_id: '00000000-0000-4000-8000-000000000002', strategy_revision: 1,
  strategy_ir_hash: `sha256:${'a'.repeat(64)}`, currency: 'USD',
  assets: [{ instrument_id: 'US:SPY', target_weight: 0.6 }, { instrument_id: 'US:AGG', target_weight: 0.4 }],
  rebalance: { cadence: 'MONTHLY', drift_threshold_pct: 5, order_type: 'MARKET', time_in_force: 'DAY', fill_policy: 'NEXT_SESSION_OPEN', execution_approval: 'EXPLICIT_PLAN_APPROVAL' },
  sizing: { quantity: 'WHOLE_SHARES', cash_reserve_pct: 0, minimum_trade_usd: 100, short_selling: false, leverage: false, fractional_orders: false },
  data_policy: { adjustment: 'raw', missing_data: 'FAIL_CLOSED', corporate_actions_required: true, delistings_required: true, point_in_time_universe: false },
});
const paper: any = { broker: 'ALPACA', accountId: 'paper-account', accountNumber: 'paper-account', environment: 'PAPER' };
const accountState = {
  equity: 1000, cash: 500, buyingPower: 500, nonMarginableBuyingPower: 500,
  daytradeCount: 0, patternDayTrader: false, tradingBlocked: false, multiplier: 1, accountType: 'cash',
};
const account = canonicalBrokerSnapshot(paper, accountState, [
  { symbol: 'SPY', quantity: 1, marketValue: 500, averageEntryPrice: 500, side: 'long' },
], []);
assert.equal(account.positions[0].quantity, 1);
assert.equal(account.account_id, 'paper-account');
// Fractional and short positions are rejected: Schwab and Alpaca are both
// whole-share only for this strategy.
assert.throws(
  () => canonicalBrokerSnapshot(paper, accountState, [
    { symbol: 'SPY', quantity: 1.5, marketValue: 750, averageEntryPrice: 500, side: 'long' },
  ], []),
  /fractional/,
);
assert.throws(
  () => canonicalBrokerSnapshot(paper, accountState, [
    { symbol: 'SPY', quantity: 1, marketValue: 500, averageEntryPrice: 500, side: 'short' },
  ], []),
  /unsupported short/,
);
const quotes = [{ symbol: 'AGG', bid: 100, ask: 101, timestamp: '2026-11-19T14:30:00Z', feed: 'sip' as const }, { symbol: 'SPY', bid: 500, ask: 501, timestamp: '2026-11-19T14:30:00Z', feed: 'sip' as const }];

const fundedAccount = { ...account, cash_usd: 1000, non_marginable_buying_power_usd: 1000 };
const plan = planUsRebalance({ contract, account: fundedAccount, quotes, planId: 'plan-fixture' });
assert.equal(plan.execution_stage, 'CASH_FUNDED_BUYS');
assert.deepEqual(plan.legs.map(leg => [leg.symbol, leg.side, leg.quantity]), [['AGG', 'buy', 3]]);
assert.equal(plan.legs[0].decision_price_usd, 101);
assert.match(rebalancePlanHash(plan), /^sha256:/);
assert.equal(rebalancePlanHash(plan), rebalancePlanHash(structuredClone(plan)));
assert.throws(() => planUsRebalance({ contract, account: { ...account, open_orders: [{ id: '1', client_order_id: 'x', symbol: 'SPY', side: 'buy', qty: 1, status: 'open' }] }, quotes, planId: 'plan-blocked' }), /open orders/);
assert.throws(() => planUsRebalance({ contract, account: { ...account, cash_usd: 0, non_marginable_buying_power_usd: 0, positions: [] }, quotes, planId: 'plan-zero-cash' }), /No orders are safe/);
const saleAccount = { ...account, cash_usd: 0, non_marginable_buying_power_usd: 0, positions: [{ symbol: 'SPY', quantity: 2, side: 'long' as const, asset_class: 'us_equity' as const }] };
const salePlan = planUsRebalance({ contract, account: saleAccount, quotes, planId: 'plan-sell' });
assert.equal(salePlan.execution_stage, 'SELLS_ONLY_THEN_REPREVIEW');
assert.deepEqual(salePlan.legs.map(leg => [leg.symbol, leg.side, leg.quantity]), [['SPY', 'sell', 1]]);
assert.equal(salePlan.sell_proceeds_are_estimated, false);
assert.equal(salePlan.atomic_execution, false);

// ── SPRINT 3 VERIFICATIONS ──

// 1. Test Marketable LIMIT Collars
const sellCollar = calculateLimitCollar({ side: 'sell', decisionPrice: 500.00, collarPct: 0.35 });
assert.equal(sellCollar, 498.25); // 500 * (1 - 0.0035)

const buyCollar = calculateLimitCollar({ side: 'buy', decisionPrice: 100.00, collarPct: 0.35 });
assert.equal(buyCollar, 100.35); // 100 * (1 + 0.0035)

// 2. Test Quote Staleness Guard
const freshQuoteTime = new Date().toISOString();
assert.doesNotThrow(() => assertQuoteFreshness(freshQuoteTime, 60));

const staleQuoteTime = new Date(Date.now() - 65_000).toISOString();
assert.throws(() => assertQuoteFreshness(staleQuoteTime, 60), /STALE_DECISION_QUOTE/);

// 3. Test Dynamic Regulatory Fee Calculations (SEC Section 31 + FINRA TAF)
async function testFees() {
  // Test late 2026 (Nov 2026): FINRA holiday ($0) + SEC Sec 31 ($20.60/M)
  const nov2026Fees = await calculateMarketFees({
    market: 'US',
    grossSellNotional: 100_000,
    grossBuyNotional: 0,
    totalSellShares: 200,
    tradeDate: new Date('2026-11-23T15:00:00Z'),
  });
  assert.equal(nov2026Fees.total_fee_deducted, 2.06); // 100,000 * 20.60 / 1e6
  assert.equal(nov2026Fees.breakdown.find(f => f.fee_code === 'FINRA_TAF')?.amount, 0);

  // Test 2027: Resumption of FINRA TAF ($0.000195/share)
  const jan2027Fees = await calculateMarketFees({
    market: 'US',
    grossSellNotional: 100_000,
    grossBuyNotional: 0,
    totalSellShares: 10_000,
    tradeDate: new Date('2027-01-15T15:00:00Z'),
  });
  // SEC: 2.06, TAF: 10000 * 0.000195 = 1.95 -> Total: 4.01
  assert.equal(jan2027Fees.total_fee_deducted, 4.01);
}

testFees().then(() => {
  console.log('PASS: broker-derived whole-share preview, open-order/position/cash gates, separate sell stage, marketable LIMIT collars, quote staleness guards, and date-effective SEC/FINRA fees.');
}).catch(err => {
  console.error('Sprint 3 US test failed:', err);
  process.exit(1);
});
