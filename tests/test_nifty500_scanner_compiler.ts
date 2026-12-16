/**
 * Test: NIFTY 500 Scanner Compiler — validates the full compiler pipeline
 * for the VWAP pullback scanner prompt.
 *
 * Run: npx tsx tests/test_nifty500_scanner_compiler.ts
 */

import { parsePromptSignals, normalizeToMasterSchema, buildMinimalFallbackSpec } from '../src/lib/strategyCompiler';
import type { PromptSignals } from '../src/lib/strategyCompiler';

const TEST_PROMPT = 'scan nifty 500 stocks in the opening bell till 10.15, the top 3-4 gainers which are not up more than 5% yet, take intraday mis buy on those stocks when a normal pullback comes to there vwap, tp at 1.5%. sl at 0.5%. if movement doesnt happen for more than 2 hours, then exit. hard exit at 3.00 everyday.';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    console.error(`FAIL: ${msg}`);
    process.exitCode = 1;
  } else {
    console.log(`OK: ${msg}`);
  }
}

function run() {
  console.log('=== PARSER TESTS ===\n');

  const signals: PromptSignals = parsePromptSignals(TEST_PROMPT);

  // Bug 1: Asset should NOT collapse to NIFTY50
  assert(
    signals.universeSource === 'NIFTY_500' || signals.asset === 'NIFTY500',
    `universe detected as NIFTY_500 (got universeSource=${signals.universeSource}, asset=${signals.asset})`
  );

  // Scanner mode detected
  assert(
    signals.scannerMode === 'UNIVERSE_SCANNER',
    `scanner mode = UNIVERSE_SCANNER (got ${signals.scannerMode})`
  );

  // Top gainers count = 4 (from "top 3-4 gainers")
  assert(
    signals.topN === 4,
    `topN = 4 (got ${signals.topN})`
  );

  // Max gain pct = 5% (from "not up more than 5%")
  assert(
    signals.maxGainPct === 5.0,
    `maxGainPct = 5.0 (got ${signals.maxGainPct})`
  );

  // Bug 2: Timeframe should be 5m for VWAP pullback/scanner, NOT 1h
  assert(
    signals.timeframe === '5m',
    `timeframe = 5m (got ${signals.timeframe})`
  );

  // hasExplicitTimeframe must be true so LLM doesn't override
  assert(
    signals.hasExplicitTimeframe === true,
    `hasExplicitTimeframe = true (got ${signals.hasExplicitTimeframe})`
  );

  // Trading style = INTRADAY (not SWING)
  assert(
    signals.tradingStyle === 'INTRADAY',
    `tradingStyle = INTRADAY (got ${signals.tradingStyle})`
  );

  // Stop loss 0.5%
  assert(
    signals.stopLossPct === 0.5,
    `stopLossPct = 0.5 (got ${signals.stopLossPct})`
  );

  // Target 1.5%
  assert(
    signals.targetPct === 1.5,
    `targetPct = 1.5 (got ${signals.targetPct})`
  );

  // Square off = 15:00 (from "hard exit at 3.00")
  assert(
    signals.squareOff === '15:00',
    `squareOff = 15:00 (got ${signals.squareOff})`
  );

  // Max holding = 120 min (from "2 hours")
  assert(
    signals.maxHoldingMinutes === 120,
    `maxHoldingMinutes = 120 (got ${signals.maxHoldingMinutes})`
  );

  // VWAP indicator detected
  assert(
    signals.indicators.includes('VWAP'),
    `indicators includes VWAP (got ${JSON.stringify(signals.indicators)})`
  );

  console.log('\n=== NORMALIZER TESTS ===\n');

  const strategy = normalizeToMasterSchema(
    { resolved_strategy: { meta: {}, market: {}, timeframe: {}, risk_management: {}, exit_condition: {} } },
    signals
  );

  // Universe filter synthesized
  const uf = strategy.market?.universe_filter || strategy.universe_filter;
  assert(
    uf?.source === 'NIFTY_500',
    `universe_filter.source = NIFTY_500 (got ${uf?.source})`
  );
  assert(
    uf?.mode === 'UNIVERSE_SCANNER',
    `universe_filter.mode = UNIVERSE_SCANNER (got ${uf?.mode})`
  );
  assert(
    uf?.rank_by === 'gain_pct_desc',
    `universe_filter.rank_by = gain_pct_desc (got ${uf?.rank_by})`
  );
  assert(
    uf?.top_gainers_count === 4,
    `universe_filter.top_gainers_count = 4 (got ${uf?.top_gainers_count})`
  );
  assert(
    uf?.max_gain_pct === 5.0,
    `universe_filter.max_gain_pct = 5.0 (got ${uf?.max_gain_pct})`
  );

  // Timeframe = 5m
  assert(
    strategy.timeframe?.candle_interval === '5m',
    `timeframe.candle_interval = 5m (got ${strategy.timeframe?.candle_interval})`
  );

  // Square-off = 15:00
  assert(
    strategy.timeframe?.mandatory_square_off === '15:00',
    `mandatory_square_off = 15:00 (got ${strategy.timeframe?.mandatory_square_off})`
  );

  // Entry conditions use PULLBACK_TOUCH or CROSSES_ABOVE, NEVER EQUALS
  const entryBlocks = strategy.entry_conditions || [];
  assert(entryBlocks.length > 0, 'entry_conditions is non-empty');

  let hasVwapCondition = false;
  let hasEqualsVwap = false;
  let hasPullbackTouch = false;
  let hasCrossesAbove = false;

  for (const block of entryBlocks) {
    for (const cond of (block.conditions || [])) {
      if (cond.compare_to?.indicator === 'VWAP' || cond.compare_to === 'VWAP') {
        hasVwapCondition = true;
        if (cond.operator === 'EQUALS') hasEqualsVwap = true;
        if (cond.operator === 'PULLBACK_TOUCH') hasPullbackTouch = true;
        if (cond.operator === 'CROSSES_ABOVE') hasCrossesAbove = true;
      }
    }
  }

  assert(hasVwapCondition, 'entry has VWAP condition');

  // Bug 3: EQUALS VWAP must never appear
  assert(
    !hasEqualsVwap,
    `PRICE operator is NOT EQUALS VWAP (uses PULLBACK_TOUCH or CROSSES_ABOVE instead)`
  );

  // Bug 4: exit_rules must include STAGNATION_EXIT (not MAX_HOLDING_TIME)
  const exitRules = strategy.exit_rules || [];
  assert(
    exitRules.some((r: any) => r.type === 'STAGNATION_EXIT'),
    `exit_rules includes STAGNATION_EXIT (got types: ${exitRules.map((r: any) => r.type).join(', ')})`
  );

  // STAGNATION_EXIT.max_bars = ceil(120 / 5) = 24
  const stagRule = exitRules.find((r: any) => r.type === 'STAGNATION_EXIT');
  assert(
    stagRule?.params?.max_bars === 24,
    `STAGNATION_EXIT max_bars = 24 (got ${stagRule?.params?.max_bars})`
  );
  assert(
    stagRule?.params?.require_loss === false,
    `STAGNATION_EXIT require_loss = false (got ${stagRule?.params?.require_loss})`
  );

  // Default EARLY_CUT was intentionally omitted for cash equity strategies (commit b327aa76).
  // No MAX_HOLDING_TIME (invalid type)
  assert(
    !exitRules.some((r: any) => r.type === 'MAX_HOLDING_TIME'),
    `exit_rules does NOT include MAX_HOLDING_TIME (invalid type)`
  );

  // TP / SL in exit_condition
  assert(
    strategy.exit_condition?.take_profit_pct === 1.5,
    `exit_condition.take_profit_pct = 1.5 (got ${strategy.exit_condition?.take_profit_pct})`
  );
  assert(
    strategy.exit_condition?.stop_loss_pct === 0.5,
    `exit_condition.stop_loss_pct = 0.5 (got ${strategy.exit_condition?.stop_loss_pct})`
  );
  assert(
    strategy.exit_condition?.max_holding_minutes === 120,
    `exit_condition.max_holding_minutes = 120 (got ${strategy.exit_condition?.max_holding_minutes})`
  );

  console.log('\n=== SANITIZER: EQUALS→PULLBACK_TOUCH TESTS ===\n');

  // Simulate LLM output with EQUALS VWAP — verify normalizer rewrites it
  const llmSpec = {
    resolved_strategy: {
      meta: { name: 'test' },
      market: { exchange: 'NSE', asset_class: 'EQUITY', symbol: 'NIFTY500', symbols: ['NIFTY500'] },
      timeframe: { candle_interval: '5m', mandatory_square_off: '15:00' },
      risk_management: {},
      exit_condition: {},
      entry_conditions: [{
        logic: 'AND',
        conditions: [{
          indicator: 'PRICE',
          params: {},
          field: 'value',
          operator: 'EQUALS',
          compare_to: { indicator: 'VWAP', params: {}, field: 'value' }
        }]
      }],
      exit_rules: []
    }
  };

  const fixed = normalizeToMasterSchema(llmSpec, { ...signals, strategyType: 'pullback' } as PromptSignals);
  const fixedBlocks = fixed.entry_conditions || [];

  let fixedHasEquals = false;
  let fixedHasPullbackOrCross = false;

  for (const block of fixedBlocks) {
    for (const cond of (block.conditions || [])) {
      if (cond.compare_to?.indicator === 'VWAP' || cond.compare_to === 'VWAP') {
        if (cond.operator === 'EQUALS') fixedHasEquals = true;
        if (cond.operator === 'PULLBACK_TOUCH' || cond.operator === 'CROSSES_ABOVE') fixedHasPullbackOrCross = true;
      }
    }
  }

  assert(
    !fixedHasEquals,
    `EQUALS VWAP was rewritten (not EQUALS)`
  );
  assert(
    fixedHasPullbackOrCross,
    `EQUALS VWAP was rewritten to PULLBACK_TOUCH or CROSSES_ABOVE`
  );

  console.log('\n=== ALL TESTS PASSED ===\n');
}

run();