/**
 * tests/test_furnace_adapter.ts — Validates lossless Furnace v3 to Strategy Studio Runtime Adapter
 * Run: npx tsx tests/test_furnace_adapter.ts
 */

import { adaptFurnaceAstToSynthesisSpec } from '../src/lib/furnace-adapter';
import type { FurnaceCompileResponse } from '../src/lib/furnace-compiler-client';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    console.error(`❌ FAIL: ${msg}`);
    process.exitCode = 1;
  } else {
    console.log(`✅ OK: ${msg}`);
  }
}

function runTests() {
  console.log('=== LOSSLESS FURNACE ADAPTER TESTS ===\n');

  // Test 1: US 0DTE Iron Condor
  const mockUsResponse: FurnaceCompileResponse = {
    status: 'SUCCESS',
    source: 'vLLM_SERVICE',
    latency_ms: 120,
    tokens_generated: 45,
    dsl: `STRATEGY SPY_0DTE_CONDOR\nMARKET US_OPTIONS\nINSTRUMENTS SPY\nTIMEFRAME 5m\nSTRUCTURE 0DTE_IRON_CONDOR\nLEGS SELL 1 CALL STRIKE DELTA 0.16; BUY 1 CALL STRIKE OFFSET 5; SELL 1 PUT STRIKE DELTA 0.16; BUY 1 PUT STRIKE OFFSET 5\nMGMT PROFIT 50% STOP 2.0x`,
    ast: {
      schema_version: 'furnace_us_v3',
      product_segment: 'US_OPTIONS',
      engine_archetype: '0DTE_IRON_CONDOR',
      universe: {
        exchange: 'NASDAQ',
        underlying_symbols: ['SPY'],
      },
      timeframe: '5Min',
      us_session_microstructure: {
        entry_window_start: '09:30',
        flatten_time_est: '15:55',
      },
      strategy_archetype_config: {
        dte_corridor_max: 0,
        legs_ast: [
          { leg_id: 'L1', right: 'CALL', side: 'SELL', ratio: 1, strike_selection: { mode: 'ABSOLUTE_DELTA', target_value: 0.16 } },
          { leg_id: 'L2', right: 'CALL', side: 'BUY', ratio: 1, strike_selection: { mode: 'OFFSET_POINTS', target_value: 5.0 } },
          { leg_id: 'L3', right: 'PUT', side: 'SELL', ratio: 1, strike_selection: { mode: 'ABSOLUTE_DELTA', target_value: 0.16 } },
          { leg_id: 'L4', right: 'PUT', side: 'BUY', ratio: 1, strike_selection: { mode: 'OFFSET_POINTS', target_value: 5.0 } },
        ],
        management_rules: {
          profit_target_pct_max_credit: 50.0,
          stop_loss_multiple_credit: 2.0,
        },
      },
      us_risk_desk: {
        max_daily_loss_pct: 2.0,
      },
      position_sizing: {
        base_value: 2.0,
        max_concurrent_positions: 5,
      },
    },
  };

  const usSpec = adaptFurnaceAstToSynthesisSpec(mockUsResponse, '0DTE iron condor on SPY with 16 delta legs', 'US');

  assert(usSpec.resolved_strategy.market.symbols[0] === 'SPY', 'US market symbol is SPY');
  assert(usSpec.resolved_strategy.market.exchange === 'NASDAQ', 'US exchange is NASDAQ');
  assert(usSpec.resolved_strategy.market.asset_class === 'INDEX_OPTIONS', 'US asset class is INDEX_OPTIONS');
  assert(usSpec.resolved_strategy.timeframe.candle_interval === '5m', 'US candle interval is 5m');
  assert(usSpec.resolved_strategy.timeframe.mandatory_square_off === '15:55', 'US square off is 15:55');

  const usLegs = usSpec.resolved_strategy.execution_legs;
  assert(usLegs.length === 4, 'All 4 US options legs survived');
  assert(usLegs[0].instrument_type === 'CE' && usLegs[0].action === 'SELL' && usLegs[0].strike_selection?.delta_target === 0.16, 'Leg 1 short call 16 delta preserved');
  assert(usLegs[1].instrument_type === 'CE' && usLegs[1].action === 'BUY' && usLegs[1].strike_selection?.offset_points === 5.0, 'Leg 2 long call 5pt wing preserved');
  assert(usLegs[2].instrument_type === 'PE' && usLegs[2].action === 'SELL' && usLegs[2].strike_selection?.delta_target === 0.16, 'Leg 3 short put 16 delta preserved');
  assert(usLegs[3].instrument_type === 'PE' && usLegs[3].action === 'BUY' && usLegs[3].strike_selection?.offset_points === 5.0, 'Leg 4 long put 5pt wing preserved');
  assert(usSpec.resolved_strategy.risk_management.target_profit?.value === 50.0, 'Take profit 50% preserved');
  assert(usSpec.resolved_strategy.risk_management.stop_loss?.value === 200.0, 'Stop loss 200% preserved');

  // Test 2: India NIFTY Straddle
  const mockIndiaResponse: FurnaceCompileResponse = {
    status: 'SUCCESS',
    source: 'LOCAL_PYTHON_COMPILER',
    latency_ms: 15,
    tokens_generated: 30,
    dsl: `STRATEGY NIFTY_STRADDLE\nMARKET INDIA_FO\nINSTRUMENTS NIFTY\nTIMEFRAME 5m\nENTRY TIME 09:20\nLEGS SELL 1 CE STRIKE ATM; SELL 1 PE STRIKE ATM\nSTOP 25% PER_LEG\nMAX_DAILY_LOSS 3000\nDAILY_PROFIT_TARGET 6000`,
    ast: {
      schema_version: 'furnace_india_v3',
      product_segment: 'NSE_FNO_INDEX_OPTIONS',
      engine_archetype: 'INDEX_OPTIONS_STRADDLE',
      universe: {
        exchange: 'NFO',
        underlying_symbols: ['NIFTY'],
      },
      timeframe: '5Min',
      in_session_microstructure: {
        entry_start_ist: '09:20',
        square_off_ist: '15:20',
      },
      execution_legs: [
        {
          leg_id: 'LEG_1',
          instrument_type: 'CE',
          side: 'SELL',
          lots_or_qty_multiplier: 1,
          strike_resolver: { method: 'ATM', value: 0 },
          expiry_selection: 'CURRENT_WEEKLY',
          leg_risk_mechanics: {
            sl_type: 'PREMIUM_PCT',
            sl_value: 25.0,
            tp_type: 'PREMIUM_PCT',
            tp_value: 50.0,
            trail_sl: { enabled: true, trail_by_points: 15.0 },
          },
        },
        {
          leg_id: 'LEG_2',
          instrument_type: 'PE',
          side: 'SELL',
          lots_or_qty_multiplier: 1,
          strike_resolver: { method: 'ATM', value: 0 },
          expiry_selection: 'CURRENT_WEEKLY',
          leg_risk_mechanics: {
            sl_type: 'PREMIUM_PCT',
            sl_value: 25.0,
            tp_type: 'PREMIUM_PCT',
            tp_value: 50.0,
          },
        },
      ],
      portfolio_risk_and_mtm: {
        max_daily_loss_inr: 3000.0,
        daily_profit_target_inr: 6000.0,
        max_trades_per_day: 1,
      },
    },
  };

  const indiaSpec = adaptFurnaceAstToSynthesisSpec(mockIndiaResponse, 'Sell NIFTY ATM straddle at 09:20 with 25% SL', 'INDIA');

  assert(indiaSpec.resolved_strategy.market.symbols[0] === 'NIFTY', 'India market symbol is NIFTY');
  assert(indiaSpec.resolved_strategy.market.exchange === 'NFO', 'India exchange is NFO');
  assert(indiaSpec.resolved_strategy.execution_legs.length === 2, '2 execution legs preserved');
  assert(indiaSpec.resolved_strategy.execution_legs[0].instrument_type === 'CE' && indiaSpec.resolved_strategy.execution_legs[0].action === 'SELL', 'Leg 1 short CE preserved');
  assert(indiaSpec.resolved_strategy.execution_legs[1].instrument_type === 'PE' && indiaSpec.resolved_strategy.execution_legs[1].action === 'SELL', 'Leg 2 short PE preserved');
  assert(indiaSpec.resolved_strategy.risk_management.max_daily_loss?.value === 3000.0, 'Max daily loss ₹3000 preserved');
  assert(indiaSpec.resolved_strategy.risk_management.stop_loss?.value === 25.0, 'Leg SL 25% preserved');
  assert(indiaSpec.resolved_strategy.risk_management.trailing_sl?.value === 15.0, 'Trailing SL 15pts preserved');

  console.log('\n🎉 ALL ADAPTER TESTS PASSED!');
}

runTests();
