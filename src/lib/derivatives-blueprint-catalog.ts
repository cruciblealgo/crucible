/**
 * Curated US & India Options and Index Futures Blueprints for Strategy Studio.
 *
 * Strictly market-segregated:
 * - US templates reflect the highest-volume Cboe 0DTE/weekly/monthly index & ETF options
 *   (SPX, SPY, QQQ) and CME Micro E-mini equity index futures (MES, MNQ).
 * - India templates reflect the most traded NSE NFO & BSE BFO structures respecting
 *   2026 SEBI expiry rules (NIFTY Tuesday weekly lot 65, SENSEX Thursday weekly lot 20,
 *   BANKNIFTY monthly-only lot 30) and NSE index futures (NIFTY, BANKNIFTY).
 *
 * Excludes MCX commodities, Crypto derivatives, and unsupported CALENDAR structures.
 */

import type { StrategyArchetypeMetadata } from './strategy-zoo';

export interface DerivativesBlueprintItem extends StrategyArchetypeMetadata {
  instrumentKind: 'options' | 'futures';
  specLabel: string;
  plainEnglish: string;
  structure:
    | 'IRON_CONDOR'
    | 'IRON_BUTTERFLY'
    | 'STRANGLE'
    | 'STRADDLE'
    | 'BULL_PUT_SPREAD'
    | 'BEAR_CALL_SPREAD'
    | 'FUTURES';
}

export const US_DERIVATIVES_BLUEPRINTS: DerivativesBlueprintItem[] = [
  {
    strategy_id: 'US_OPT_SPX_0DTE_IRON_CONDOR',
    name: 'SPX 0DTE Iron Condor',
    market: 'us_equities',
    style: 'options',
    mechanism: 'Cboe 0DTE cash-settled European index iron condor with defined-risk wings and 15:45 ET exit.',
    direction: 'neutral',
    valid: true,
    file: 'derivatives/us_spx_0dte_iron_condor.json',
    instrumentKind: 'options',
    structure: 'IRON_CONDOR',
    specLabel: '5m • 0DTE SPX',
    plainEnglish: 'Sells 0DTE OTM SPX call and put credit spreads with protective wings; targets 50% decay with zero overnight risk.',
    resolved_strategy: {
      meta: { name: 'SPX 0DTE Iron Condor', category: 'options_income', structure: 'IRON_CONDOR' },
      market: { exchange: 'US_OPTIONS', symbols: ['SPX'], asset_class: 'OPTIONS', dte_mode: '0DTE' },
      timeframe: { candle_interval: '5m' },
      execution: {
        legs: [
          { leg_type: 'OPTION', option_type: 'PE', action: 'BUY', strike_mode: 'ATM_OFFSET', offset_steps: -4, lots: 1 },
          { leg_type: 'OPTION', option_type: 'PE', action: 'SELL', strike_mode: 'ATM_OFFSET', offset_steps: -2, lots: 1 },
          { leg_type: 'OPTION', option_type: 'CE', action: 'SELL', strike_mode: 'ATM_OFFSET', offset_steps: 2, lots: 1 },
          { leg_type: 'OPTION', option_type: 'CE', action: 'BUY', strike_mode: 'ATM_OFFSET', offset_steps: 4, lots: 1 },
        ],
      },
      risk: { combined_target_profit_pct: 50, combined_stop_loss_pct: 100, square_off_et: '15:45' },
    },
  },
  {
    strategy_id: 'US_OPT_SPY_0DTE_BULL_PUT_SPREAD',
    name: 'SPY 0DTE Bull Put Credit Spread',
    market: 'us_equities',
    style: 'options',
    mechanism: 'Defined-risk 0DTE SPY put credit spread sized for retail accounts (1/10th SPX notional).',
    direction: 'long',
    valid: true,
    file: 'derivatives/us_spy_0dte_bull_put_spread.json',
    instrumentKind: 'options',
    structure: 'BULL_PUT_SPREAD',
    specLabel: '5m • 0DTE SPY',
    plainEnglish: 'Sells an intraday OTM SPY put and buys a protective lower put to harvest same-day theta in flat-to-bullish sessions.',
    resolved_strategy: {
      meta: { name: 'SPY 0DTE Bull Put Credit Spread', category: 'options_spread', structure: 'BULL_PUT_SPREAD' },
      market: { exchange: 'US_OPTIONS', symbols: ['SPY'], asset_class: 'OPTIONS', dte_mode: '0DTE' },
      timeframe: { candle_interval: '5m' },
      execution: {
        legs: [
          { leg_type: 'OPTION', option_type: 'PE', action: 'BUY', strike_mode: 'ATM_OFFSET', offset_steps: -4, lots: 1 },
          { leg_type: 'OPTION', option_type: 'PE', action: 'SELL', strike_mode: 'ATM_OFFSET', offset_steps: -2, lots: 1 },
        ],
      },
      risk: { combined_target_profit_pct: 50, combined_stop_loss_pct: 100, square_off_et: '15:45' },
    },
  },
  {
    strategy_id: 'US_OPT_SPX_0DTE_IRON_BUTTERFLY',
    name: 'SPX 0DTE Iron Butterfly (Pin Trade)',
    market: 'us_equities',
    style: 'options',
    mechanism: 'ATM 0DTE short straddle hedged with fixed-width protective wings for positive-GEX pin regimes.',
    direction: 'neutral',
    valid: true,
    file: 'derivatives/us_spx_0dte_iron_butterfly.json',
    instrumentKind: 'options',
    structure: 'IRON_BUTTERFLY',
    specLabel: '5m • 0DTE pin',
    plainEnglish: 'Sells ATM SPX call and put with defined-risk wings; captures rapid intraday decay and squares off at 15:45 ET.',
    resolved_strategy: {
      meta: { name: 'SPX 0DTE Iron Butterfly (Pin Trade)', category: 'options_income', structure: 'IRON_BUTTERFLY' },
      market: { exchange: 'US_OPTIONS', symbols: ['SPX'], asset_class: 'OPTIONS', dte_mode: '0DTE' },
      timeframe: { candle_interval: '5m' },
      execution: {
        legs: [
          { leg_type: 'OPTION', option_type: 'PE', action: 'BUY', strike_mode: 'ATM_OFFSET', offset_steps: -3, lots: 1 },
          { leg_type: 'OPTION', option_type: 'PE', action: 'SELL', strike_mode: 'ATM', lots: 1 },
          { leg_type: 'OPTION', option_type: 'CE', action: 'SELL', strike_mode: 'ATM', lots: 1 },
          { leg_type: 'OPTION', option_type: 'CE', action: 'BUY', strike_mode: 'ATM_OFFSET', offset_steps: 3, lots: 1 },
        ],
      },
      risk: { combined_target_profit_pct: 40, combined_stop_loss_pct: 60, square_off_et: '15:45' },
    },
  },
  {
    strategy_id: 'US_OPT_QQQ_WEEKLY_16D_STRANGLE',
    name: 'QQQ Weekly 16-Delta Short Strangle',
    market: 'us_equities',
    style: 'options',
    mechanism: 'Systematic 16-delta OTM short strangle on Nasdaq-100 ETF with automated net-delta roll management.',
    direction: 'neutral',
    valid: true,
    file: 'derivatives/us_qqq_weekly_16d_strangle.json',
    instrumentKind: 'options',
    structure: 'STRANGLE',
    specLabel: '15m • weekly neutral',
    plainEnglish: 'Sells 16-delta QQQ call and put wings and rolls the untested side if net delta breaches threshold.',
    resolved_strategy: {
      meta: { name: 'QQQ Weekly 16-Delta Short Strangle', category: 'options_income', structure: 'STRANGLE' },
      market: { exchange: 'US_OPTIONS', symbols: ['QQQ'], asset_class: 'OPTIONS', dte_mode: 'WEEKLY' },
      timeframe: { candle_interval: '15m' },
      execution: {
        legs: [
          { leg_type: 'OPTION', option_type: 'PE', action: 'SELL', strike_mode: 'DELTA_TARGET', delta_target: 0.16, lots: 1 },
          { leg_type: 'OPTION', option_type: 'CE', action: 'SELL', strike_mode: 'DELTA_TARGET', delta_target: 0.16, lots: 1 },
        ],
      },
      risk: { combined_target_profit_pct: 50, combined_stop_loss_pct: 100, max_net_delta: 25, square_off_et: '15:45' },
    },
  },
  {
    strategy_id: 'US_OPT_SPY_MONTHLY_BULL_PUT_SPREAD',
    name: 'SPY Monthly Bull Put Credit Spread',
    market: 'us_equities',
    style: 'options',
    mechanism: 'Classic US 30-45 DTE monthly defined-risk put credit spread managed at 50% max profit.',
    direction: 'long',
    valid: true,
    file: 'derivatives/us_spy_monthly_bull_put_spread.json',
    instrumentKind: 'options',
    structure: 'BULL_PUT_SPREAD',
    specLabel: '1d • monthly swing',
    plainEnglish: 'Sells a monthly OTM SPY put and buys a lower protective put to harvest theta across swing cycles.',
    resolved_strategy: {
      meta: { name: 'SPY Monthly Bull Put Credit Spread', category: 'options_spread', structure: 'BULL_PUT_SPREAD' },
      market: { exchange: 'US_OPTIONS', symbols: ['SPY'], asset_class: 'OPTIONS', dte_mode: 'MONTHLY' },
      timeframe: { candle_interval: '1d' },
      execution: {
        legs: [
          { leg_type: 'OPTION', option_type: 'PE', action: 'BUY', strike_mode: 'ATM_OFFSET', offset_steps: -4, lots: 1 },
          { leg_type: 'OPTION', option_type: 'PE', action: 'SELL', strike_mode: 'ATM_OFFSET', offset_steps: -2, lots: 1 },
        ],
      },
      risk: { combined_target_profit_pct: 50, combined_stop_loss_pct: 100 },
    },
  },
  {
    strategy_id: 'US_OPT_QQQ_WEEKLY_BEAR_CALL_SPREAD',
    name: 'QQQ Weekly Bear Call Credit Spread',
    market: 'us_equities',
    style: 'options',
    mechanism: 'Defined-risk bearish call credit spread capping upside above Nasdaq-100 resistance.',
    direction: 'short',
    valid: true,
    file: 'derivatives/us_qqq_weekly_bear_call_spread.json',
    instrumentKind: 'options',
    structure: 'BEAR_CALL_SPREAD',
    specLabel: '1d • weekly swing',
    plainEnglish: 'Sells a weekly OTM QQQ call and buys a higher protective call to profit when price stays below resistance.',
    resolved_strategy: {
      meta: { name: 'QQQ Weekly Bear Call Credit Spread', category: 'options_spread', structure: 'BEAR_CALL_SPREAD' },
      market: { exchange: 'US_OPTIONS', symbols: ['QQQ'], asset_class: 'OPTIONS', dte_mode: 'WEEKLY' },
      timeframe: { candle_interval: '1d' },
      execution: {
        legs: [
          { leg_type: 'OPTION', option_type: 'CE', action: 'BUY', strike_mode: 'ATM_OFFSET', offset_steps: 4, lots: 1 },
          { leg_type: 'OPTION', option_type: 'CE', action: 'SELL', strike_mode: 'ATM_OFFSET', offset_steps: 2, lots: 1 },
        ],
      },
      risk: { combined_target_profit_pct: 50, combined_stop_loss_pct: 100 },
    },
  },
  {
    strategy_id: 'US_FUT_MES_15M_VWAP_BREAKOUT',
    name: 'Micro E-mini S&P 500 (MES) VWAP Breakout',
    market: 'us_equities',
    style: 'intraday',
    mechanism: 'CME Micro E-mini S&P 500 (MES) intraday VWAP + EMA momentum breakout with session guard.',
    direction: 'both',
    valid: true,
    file: 'derivatives/us_mes_15m_vwap_breakout.json',
    instrumentKind: 'futures',
    structure: 'FUTURES',
    specLabel: '15m • CME MES',
    plainEnglish: 'Trades CME Micro S&P 500 (MES) when price breaks above session VWAP with EMA(9/21) alignment and fixed risk.',
    resolved_strategy: {
      meta: { name: 'Micro E-mini S&P 500 (MES) VWAP Breakout', archetype: 'EQUITY_INTRADAY_VWAP' },
      market: { exchange: 'CME', symbols: ['MES'], asset_class: 'FUTURES' },
      timeframe: { candle_interval: '15m', mandatory_square_off: '15:55' },
      entry_conditions: [
        {
          direction: 'LONG',
          logic: 'AND',
          conditions: [
            { indicator: 'PRICE', operator: 'GREATER_THAN', compare_to: { indicator: 'VWAP' } },
            { indicator: 'EMA', params: { period: 9 }, operator: 'GREATER_THAN', compare_to: { indicator: 'EMA', params: { period: 21 } } },
          ],
        },
      ],
      exit_conditions: [
        {
          direction: 'LONG',
          logic: 'OR',
          conditions: [
            { indicator: 'PRICE', operator: 'LESS_THAN', compare_to: { indicator: 'VWAP' } },
            { indicator: 'EMA', params: { period: 9 }, operator: 'LESS_THAN', compare_to: { indicator: 'EMA', params: { period: 21 } } },
          ],
        },
      ],
      execution_legs: [{ leg_id: 'L1', instrument_type: 'FUTURES', action: 'BUY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 1 }],
      risk_management: {
        stop_loss: { mode: 'PERCENTAGE', value: 0.6 },
        target_profit: { mode: 'PERCENTAGE', value: 1.5 },
        position_sizing: 'FIXED_QTY',
        position_size_value: 1,
      },
    },
  },
  {
    strategy_id: 'US_FUT_MNQ_15M_MOMENTUM',
    name: 'Micro E-mini Nasdaq-100 (MNQ) Momentum Futures',
    market: 'us_equities',
    style: 'intraday',
    mechanism: 'High-liquidity CME Micro Nasdaq-100 (MNQ) Supertrend + RSI intraday momentum continuation.',
    direction: 'both',
    valid: true,
    file: 'derivatives/us_mnq_15m_momentum_futures.json',
    instrumentKind: 'futures',
    structure: 'FUTURES',
    specLabel: '15m • CME MNQ',
    plainEnglish: 'Rides CME Micro Nasdaq-100 (MNQ) intraday momentum above Supertrend and RSI 55 with tight stop-loss control.',
    resolved_strategy: {
      meta: { name: 'Micro E-mini Nasdaq-100 (MNQ) Momentum Futures', archetype: 'EQUITY_INTRADAY_SUPERTREND' },
      market: { exchange: 'CME', symbols: ['MNQ'], asset_class: 'FUTURES' },
      timeframe: { candle_interval: '15m', mandatory_square_off: '15:55' },
      entry_conditions: [
        {
          direction: 'LONG',
          logic: 'AND',
          conditions: [
            { indicator: 'PRICE', operator: 'GREATER_THAN', compare_to: { indicator: 'SUPERTREND', params: { period: 10, multiplier: 2.5 } } },
            { indicator: 'RSI', params: { period: 14 }, operator: 'GREATER_THAN', compare_to: 55 },
          ],
        },
      ],
      exit_conditions: [
        {
          direction: 'LONG',
          logic: 'OR',
          conditions: [
            { indicator: 'PRICE', operator: 'LESS_THAN', compare_to: { indicator: 'SUPERTREND', params: { period: 10, multiplier: 2.5 } } },
            { indicator: 'RSI', params: { period: 14 }, operator: 'LESS_THAN', compare_to: 45 },
          ],
        },
      ],
      execution_legs: [{ leg_id: 'L1', instrument_type: 'FUTURES', action: 'BUY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 1 }],
      risk_management: {
        stop_loss: { mode: 'PERCENTAGE', value: 0.8 },
        target_profit: { mode: 'PERCENTAGE', value: 2.0 },
        position_sizing: 'FIXED_QTY',
        position_size_value: 1,
      },
    },
  },
];

export const INDIA_DERIVATIVES_BLUEPRINTS: DerivativesBlueprintItem[] = [
  {
    strategy_id: 'IN_OPT_NIFTY_0920_STRADDLE',
    name: 'NIFTY 9:20 AM Short Straddle',
    market: 'india_equity_fo',
    style: 'options',
    mechanism: 'India flagship intraday ATM short straddle on NIFTY (lot 65, Tuesday weekly) with combined MTM stop.',
    direction: 'neutral',
    valid: true,
    file: 'derivatives/in_nifty_0920_straddle.json',
    instrumentKind: 'options',
    structure: 'STRADDLE',
    specLabel: '5m • NSE intraday',
    plainEnglish: 'Sells ATM NIFTY Call and Put after the 9:20 IST opening settle; enforces combined stop-loss and 15:10 IST square-off.',
    resolved_strategy: {
      meta: { name: 'NIFTY 9:20 AM Short Straddle', category: 'options_income', structure: 'STRADDLE' },
      market: { exchange: 'NFO', symbols: ['NIFTY'], asset_class: 'OPTIONS', dte_mode: 'WEEKLY' },
      timeframe: { candle_interval: '5m' },
      execution: {
        legs: [
          { leg_type: 'OPTION', option_type: 'CE', action: 'SELL', strike_mode: 'ATM', lots: 1 },
          { leg_type: 'OPTION', option_type: 'PE', action: 'SELL', strike_mode: 'ATM', lots: 1 },
        ],
      },
      risk: { combined_target_profit_pct: 40, combined_stop_loss_pct: 35, square_off_ist: '15:10' },
    },
  },
  {
    strategy_id: 'IN_OPT_NIFTY_IRON_FLY',
    name: 'NIFTY Weekly Iron Fly (Margin-Hedged)',
    market: 'india_equity_fo',
    style: 'options',
    mechanism: 'Hedge-first NIFTY ATM short straddle with OTM wings for SPAN margin relief and auto-unwind rollback.',
    direction: 'neutral',
    valid: true,
    file: 'derivatives/in_nifty_iron_fly.json',
    instrumentKind: 'options',
    structure: 'IRON_BUTTERFLY',
    specLabel: '5m • Tue weekly',
    plainEnglish: 'Buys OTM protective wings before selling ATM NIFTY CE & PE; enforces 15:10 IST square-off and 2026 STT.',
    resolved_strategy: {
      meta: { name: 'NIFTY Weekly Iron Fly (Margin-Hedged)', category: 'options_income', structure: 'IRON_BUTTERFLY' },
      market: { exchange: 'NFO', symbols: ['NIFTY'], asset_class: 'OPTIONS', dte_mode: 'WEEKLY' },
      timeframe: { candle_interval: '5m' },
      execution: {
        legs: [
          { leg_type: 'OPTION', option_type: 'PE', action: 'BUY', strike_mode: 'ATM_OFFSET', offset_steps: -4, lots: 1 },
          { leg_type: 'OPTION', option_type: 'PE', action: 'SELL', strike_mode: 'ATM', lots: 1 },
          { leg_type: 'OPTION', option_type: 'CE', action: 'SELL', strike_mode: 'ATM', lots: 1 },
          { leg_type: 'OPTION', option_type: 'CE', action: 'BUY', strike_mode: 'ATM_OFFSET', offset_steps: 4, lots: 1 },
        ],
      },
      risk: { combined_target_profit_pct: 45, combined_stop_loss_pct: 60, square_off_ist: '15:10' },
    },
  },
  {
    strategy_id: 'IN_OPT_NIFTY_WEEKLY_IRON_CONDOR',
    name: 'NIFTY Tuesday Weekly Iron Condor',
    market: 'india_equity_fo',
    style: 'options',
    mechanism: '4-leg defined-risk OTM credit structure on NIFTY Tuesday weekly expiry (lot 65, freeze-sliced).',
    direction: 'neutral',
    valid: true,
    file: 'derivatives/in_nifty_weekly_iron_condor.json',
    instrumentKind: 'options',
    structure: 'IRON_CONDOR',
    specLabel: '15m • Tue weekly',
    plainEnglish: 'Buys OTM wings before selling short NIFTY strikes for SPAN margin relief, capped risk, and weekly theta.',
    resolved_strategy: {
      meta: { name: 'NIFTY Tuesday Weekly Iron Condor', category: 'options_income', structure: 'IRON_CONDOR' },
      market: { exchange: 'NFO', symbols: ['NIFTY'], asset_class: 'OPTIONS', dte_mode: 'WEEKLY' },
      timeframe: { candle_interval: '15m' },
      execution: {
        legs: [
          { leg_type: 'OPTION', option_type: 'PE', action: 'BUY', strike_mode: 'ATM_OFFSET', offset_steps: -5, lots: 1 },
          { leg_type: 'OPTION', option_type: 'PE', action: 'SELL', strike_mode: 'ATM_OFFSET', offset_steps: -2, lots: 1 },
          { leg_type: 'OPTION', option_type: 'CE', action: 'SELL', strike_mode: 'ATM_OFFSET', offset_steps: 2, lots: 1 },
          { leg_type: 'OPTION', option_type: 'CE', action: 'BUY', strike_mode: 'ATM_OFFSET', offset_steps: 5, lots: 1 },
        ],
      },
      risk: { combined_target_profit_pct: 50, combined_stop_loss_pct: 100, square_off_ist: '15:10' },
    },
  },
  {
    strategy_id: 'IN_OPT_SENSEX_THURSDAY_IRON_CONDOR',
    name: 'SENSEX Thursday Expiry Iron Condor',
    market: 'india_equity_fo',
    style: 'options',
    mechanism: 'BSE BFO flagship weekly expiry iron condor on SENSEX (Thursday expiry, lot 20) with hedge-first execution.',
    direction: 'neutral',
    valid: true,
    file: 'derivatives/in_sensex_thursday_iron_condor.json',
    instrumentKind: 'options',
    structure: 'IRON_CONDOR',
    specLabel: '5m • BSE Thu weekly',
    plainEnglish: 'Captures BSE SENSEX Thursday weekly decay with defined-risk OTM wings and mandatory 15:10 IST square-off.',
    resolved_strategy: {
      meta: { name: 'SENSEX Thursday Expiry Iron Condor', category: 'options_income', structure: 'IRON_CONDOR' },
      market: { exchange: 'BFO', symbols: ['SENSEX'], asset_class: 'OPTIONS', dte_mode: 'WEEKLY' },
      timeframe: { candle_interval: '5m' },
      execution: {
        legs: [
          { leg_type: 'OPTION', option_type: 'PE', action: 'BUY', strike_mode: 'ATM_OFFSET', offset_steps: -5, lots: 1 },
          { leg_type: 'OPTION', option_type: 'PE', action: 'SELL', strike_mode: 'ATM_OFFSET', offset_steps: -2, lots: 1 },
          { leg_type: 'OPTION', option_type: 'CE', action: 'SELL', strike_mode: 'ATM_OFFSET', offset_steps: 2, lots: 1 },
          { leg_type: 'OPTION', option_type: 'CE', action: 'BUY', strike_mode: 'ATM_OFFSET', offset_steps: 5, lots: 1 },
        ],
      },
      risk: { combined_target_profit_pct: 50, combined_stop_loss_pct: 80, square_off_ist: '15:10' },
    },
  },
  {
    strategy_id: 'IN_OPT_NIFTY_DELTA_STRANGLE',
    name: 'NIFTY Delta-Adjusted Short Strangle',
    market: 'india_equity_fo',
    style: 'options',
    mechanism: 'Delta-targeted OTM NIFTY short strangle with automated untested-leg roll on net-delta breach.',
    direction: 'neutral',
    valid: true,
    file: 'derivatives/in_nifty_delta_strangle.json',
    instrumentKind: 'options',
    structure: 'STRANGLE',
    specLabel: '5m • delta-neutral',
    plainEnglish: 'Sells 16-delta OTM NIFTY CE & PE and dynamically rolls the untested wing if net delta breaches threshold.',
    resolved_strategy: {
      meta: { name: 'NIFTY Delta-Adjusted Short Strangle', category: 'options_income', structure: 'STRANGLE' },
      market: { exchange: 'NFO', symbols: ['NIFTY'], asset_class: 'OPTIONS', dte_mode: 'WEEKLY' },
      timeframe: { candle_interval: '5m' },
      execution: {
        legs: [
          { leg_type: 'OPTION', option_type: 'PE', action: 'SELL', strike_mode: 'DELTA_TARGET', delta_target: 0.16, lots: 1 },
          { leg_type: 'OPTION', option_type: 'CE', action: 'SELL', strike_mode: 'DELTA_TARGET', delta_target: 0.16, lots: 1 },
        ],
      },
      risk: { combined_target_profit_pct: 50, combined_stop_loss_pct: 80, max_net_delta: 25, square_off_ist: '15:10' },
    },
  },
  {
    strategy_id: 'IN_OPT_BANKNIFTY_MONTHLY_BULL_PUT',
    name: 'BANKNIFTY Monthly Bull Put Spread',
    market: 'india_equity_fo',
    style: 'options',
    mechanism: 'Defined-risk bullish credit spread on BANKNIFTY respecting SEBI monthly-only expiry rules (lot 30).',
    direction: 'long',
    valid: true,
    file: 'derivatives/in_banknifty_monthly_bull_put.json',
    instrumentKind: 'options',
    structure: 'BULL_PUT_SPREAD',
    specLabel: '1d • monthly NFO',
    plainEnglish: 'Sells a monthly OTM BANKNIFTY Put and buys a protective lower Put with hedge-first broker routing.',
    resolved_strategy: {
      meta: { name: 'BANKNIFTY Monthly Bull Put Spread', category: 'options_spread', structure: 'BULL_PUT_SPREAD' },
      market: { exchange: 'NFO', symbols: ['BANKNIFTY'], asset_class: 'OPTIONS', dte_mode: 'MONTHLY' },
      timeframe: { candle_interval: '1d' },
      execution: {
        legs: [
          { leg_type: 'OPTION', option_type: 'PE', action: 'BUY', strike_mode: 'ATM_OFFSET', offset_steps: -4, lots: 1 },
          { leg_type: 'OPTION', option_type: 'PE', action: 'SELL', strike_mode: 'ATM_OFFSET', offset_steps: -2, lots: 1 },
        ],
      },
      risk: { combined_target_profit_pct: 50, combined_stop_loss_pct: 100 },
    },
  },
  {
    strategy_id: 'IN_FUT_NIFTY_15M_VWAP_ORB',
    name: 'NIFTY Futures 15m VWAP Breakout',
    market: 'india_equity_fo',
    style: 'intraday',
    mechanism: 'Directional NSE NFO NIFTY Futures intraday VWAP + EMA(9/21) breakout with 15:15 IST exit.',
    direction: 'both',
    valid: true,
    file: 'derivatives/in_nifty_15m_vwap_orb_futures.json',
    instrumentKind: 'futures',
    structure: 'FUTURES',
    specLabel: '15m • NFO NIFTY',
    plainEnglish: 'Enters NIFTY futures on 15-minute VWAP + EMA trend alignment with fixed stop-loss and 15:15 IST exit.',
    resolved_strategy: {
      meta: { name: 'NIFTY Futures 15m VWAP Breakout', archetype: 'EQUITY_INTRADAY_VWAP' },
      market: { exchange: 'NFO', symbols: ['NIFTY'], asset_class: 'FUTURES' },
      timeframe: { candle_interval: '15m', mandatory_square_off: '15:15' },
      entry_conditions: [
        {
          direction: 'LONG',
          logic: 'AND',
          conditions: [
            { indicator: 'PRICE', operator: 'GREATER_THAN', compare_to: { indicator: 'VWAP' } },
            { indicator: 'EMA', params: { period: 9 }, operator: 'GREATER_THAN', compare_to: { indicator: 'EMA', params: { period: 21 } } },
          ],
        },
      ],
      exit_conditions: [
        {
          direction: 'LONG',
          logic: 'OR',
          conditions: [
            { indicator: 'PRICE', operator: 'LESS_THAN', compare_to: { indicator: 'VWAP' } },
            { indicator: 'EMA', params: { period: 9 }, operator: 'LESS_THAN', compare_to: { indicator: 'EMA', params: { period: 21 } } },
          ],
        },
      ],
      execution_legs: [{ leg_id: 'L1', instrument_type: 'FUTURES', action: 'BUY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 1 }],
      risk_management: {
        stop_loss: { mode: 'PERCENTAGE', value: 0.75 },
        target_profit: { mode: 'PERCENTAGE', value: 1.5 },
        position_sizing: 'FIXED_QTY',
        position_size_value: 1,
      },
    },
  },
  {
    strategy_id: 'IN_FUT_BANKNIFTY_15M_SUPERTREND',
    name: 'BANKNIFTY Futures Supertrend Momentum',
    market: 'india_equity_fo',
    style: 'intraday',
    mechanism: 'High-beta NSE NFO BANKNIFTY Futures Supertrend + RSI breakout with tight risk cap.',
    direction: 'both',
    valid: true,
    file: 'derivatives/in_banknifty_15m_supertrend_futures.json',
    instrumentKind: 'futures',
    structure: 'FUTURES',
    specLabel: '15m • NFO BANKNIFTY',
    plainEnglish: 'Captures BANKNIFTY futures intraday directional swings above Supertrend and RSI 55 with 15:15 IST square-off.',
    resolved_strategy: {
      meta: { name: 'BANKNIFTY Futures Supertrend Momentum', archetype: 'EQUITY_INTRADAY_SUPERTREND' },
      market: { exchange: 'NFO', symbols: ['BANKNIFTY'], asset_class: 'FUTURES' },
      timeframe: { candle_interval: '15m', mandatory_square_off: '15:15' },
      entry_conditions: [
        {
          direction: 'LONG',
          logic: 'AND',
          conditions: [
            { indicator: 'PRICE', operator: 'GREATER_THAN', compare_to: { indicator: 'SUPERTREND', params: { period: 10, multiplier: 2.5 } } },
            { indicator: 'RSI', params: { period: 14 }, operator: 'GREATER_THAN', compare_to: 55 },
          ],
        },
      ],
      exit_conditions: [
        {
          direction: 'LONG',
          logic: 'OR',
          conditions: [
            { indicator: 'PRICE', operator: 'LESS_THAN', compare_to: { indicator: 'SUPERTREND', params: { period: 10, multiplier: 2.5 } } },
            { indicator: 'RSI', params: { period: 14 }, operator: 'LESS_THAN', compare_to: 45 },
          ],
        },
      ],
      execution_legs: [{ leg_id: 'L1', instrument_type: 'FUTURES', action: 'BUY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 1 }],
      risk_management: {
        stop_loss: { mode: 'PERCENTAGE', value: 0.85 },
        target_profit: { mode: 'PERCENTAGE', value: 1.75 },
        position_sizing: 'FIXED_QTY',
        position_size_value: 1,
      },
    },
  },
];

export function getDerivativesBlueprints(marketScope: 'india' | 'us'): DerivativesBlueprintItem[] {
  return marketScope === 'us' ? US_DERIVATIVES_BLUEPRINTS : INDIA_DERIVATIVES_BLUEPRINTS;
}
