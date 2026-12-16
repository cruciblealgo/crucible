import assert from 'node:assert/strict';
import { conditionalPortfolioStrategySchema, INDIA_CONDITIONAL_PORTFOLIO_IR_VERSION } from '../src/lib/universe/conditional-portfolio-strategy';
import { evaluateMacroConditionDirect } from '../src/lib/universe/conditional-portfolio-evaluator';
import { computeMacroTransformValue, type MacroObservation } from '../src/lib/macro/macro-feed';
import { pearsonCorrelation, olsBeta, computePortfolioMacroSensitivity } from '../src/lib/macro/macro-sensitivity';

async function main() {
  // 1. Schema validation for macro_indicator in CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1
  const validIR = conditionalPortfolioStrategySchema.parse({
    schema_version: INDIA_CONDITIONAL_PORTFOLIO_IR_VERSION,
    portfolio_id: '11111111-1111-4111-8111-111111111111',
    strategy_id: '22222222-2222-4222-8222-222222222222',
    strategy_revision: 1,
    base_currency: 'INR',
    root: {
      type: 'if',
      id: 'macro-crude-check',
      condition: {
        type: 'macro_indicator',
        series_id: 'DCOILBRENTEU',
        transform: 'CHANGE_PCT_20D',
        operator: 'GTE',
        threshold: '10',
      },
      then: {
        type: 'allocation',
        id: 'defensive-branch',
        assets: [{ listing_id: '33333333-3333-4333-8333-333333333333', target_weight: '1' }],
      },
      else: {
        type: 'allocation',
        id: 'growth-branch',
        assets: [{ listing_id: '44444444-4444-4444-8444-444444444444', target_weight: '1' }],
      },
    },
    rebalance: {
      cadence: 'QUARTERLY',
      drift_tolerance_weight: '0.05',
      minimum_trade_value: '2000',
      cash_reserve_weight: '0',
    },
    execution: {
      evidence: 'DAILY_RAW_OHLC',
      fill_policy: 'NEXT_SESSION_CONSERVATIVE_LIMIT',
      limit_buffer_weight: '0.01',
      max_participation_weight: '0.1',
      max_order_notional: null,
      short_selling: false,
      leverage: false,
      fractional_orders: false,
    },
    data_policy: {
      adjustment: 'RAW_WITH_VERSIONED_CORPORATE_ACTIONS',
      missing_data: 'FAIL_CLOSED',
      point_in_time_listings: true,
      corporate_actions_required: true,
    },
  });
  assert.equal(validIR.root.type, 'if');

  // 2. Zero-lookahead vintage filtering on macro observations
  const obs: MacroObservation[] = [
    { date: '2025-01-01', value: 75, published_at: '2025-01-01T21:00:00Z', source: 'YAHOO_FINANCE' },
    { date: '2025-01-02', value: 78, published_at: '2025-01-02T21:00:00Z', source: 'YAHOO_FINANCE' },
    { date: '2025-01-03', value: 95, published_at: '2025-01-03T21:00:00Z', source: 'YAHOO_FINANCE' },
  ];
  const beforeSpike = evaluateMacroConditionDirect(
    { type: 'macro_indicator', series_id: 'DCOILBRENTEU', transform: 'LEVEL', operator: 'GTE', threshold: '90' },
    obs,
    '2025-01-02T22:00:00Z',
  );
  assert.equal(beforeSpike.result, false, 'Must not see future 2025-01-03 observation');
  assert.equal(beforeSpike.value, '78');

  const afterSpike = evaluateMacroConditionDirect(
    { type: 'macro_indicator', series_id: 'DCOILBRENTEU', transform: 'LEVEL', operator: 'GTE', threshold: '90' },
    obs,
    '2025-01-03T22:00:00Z',
  );
  assert.equal(afterSpike.result, true);
  assert.equal(afterSpike.value, '95');

  // 3. Transform & regression math
  const series21 = Array.from({ length: 21 }, (_, i) => ({
    date: `2025-01-${String(i + 1).padStart(2, '0')}`,
    value: i === 20 ? 115 : 100,
    published_at: `2025-01-${String(i + 1).padStart(2, '0')}T21:00:00Z`,
    source: 'YAHOO_FINANCE' as const,
  }));
  assert.equal(computeMacroTransformValue(series21, 'CHANGE_PCT_20D'), 15);
  assert.equal(pearsonCorrelation([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [2, 4, 6, 8, 10, 12, 14, 16, 18, 20]), 1);
  assert.equal(olsBeta([2, 4, 6, 8, 10, 12, 14, 16, 18, 20], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 2);

  // 4. Live real-data macro sensitivity check on US ETFs (SPY + GLD)
  const report = await computePortfolioMacroSensitivity({
    assets: [
      { sym: 'SPY', weightPct: 70 },
      { sym: 'GLD', weightPct: 30 },
    ],
    isUS: true,
    lookback: '3y',
  });
  assert.ok(report.aligned_trading_days > 100, 'Expected real aligned trading days');
  assert.ok(report.factors.length >= 3, 'Expected real macro factors');
  console.log('PASS: Macro monitoring schema, zero-lookahead evaluation, math, and live sensitivity check:', {
    aligned_days: report.aligned_trading_days,
    factors: report.factors.map((f) => `${f.series_id}: corr=${f.portfolio_correlation}, shocks=${f.shock_episodes_count}`),
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
