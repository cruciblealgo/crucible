/**
 * Universal Strategy Blueprint Registry
 *
 * Deterministic, pre-certified JSON skeleton definitions for all trading archetypes across:
 * - Indian Markets (NSE/NFO/BSE/MCX)
 * - US Markets (NYSE/NASDAQ/CBOE)
 * - Crypto (Binance/Bybit/Delta Exchange)
 *
 * Hallucination-resistant architecture: LLMs perform slot extraction into shared skeletons.
 * The local engine rejects any structure it cannot price faithfully.
 */

import { isUsMarketSymbol } from '../market-hours';
import { getUsInstrument } from '../us-market-instruments';

const usOptionExchange = (symbol?: string) => !/^(?:NSE|BSE|NFO|BFO):/i.test(String(symbol || '')) && isUsMarketSymbol(String(symbol || '')) ? 'CBOE' : 'NFO';
const slotIsUs = (slots: Record<string, any>) => !/^(?:NSE|BSE|NFO|BFO):/i.test(String(slots.symbol || '')) && isUsMarketSymbol(String(slots.symbol || ''));
const usMarketDefaults = (symbol?: string) => ({
  exchange: getUsInstrument(String(symbol || ''))?.venue || 'NASDAQ',
});

export interface BlueprintLeg {
  leg_id: string;
  instrument_type: 'CE' | 'PE' | 'FUTURES' | 'EQUITY' | 'SPOT' | 'PERPETUAL';
  action: 'BUY' | 'SELL';
  strike_selection?: {
    mode: 'ATM' | 'OTM' | 'ITM' | 'DELTA_TARGET' | 'FIXED_OFFSET';
    offset_points?: number;
    offset_pct?: number;
    delta_target?: number;
  };
  lot_multiplier?: number;
  margin_priority?: number;
  leg_risk_mechanics?: {
    sl_type?: string;
    sl_value?: number;
    tp_type?: string;
    tp_value?: number;
  };
}

export interface StrategyBlueprint {
  id: string;
  name: string;
  category:
    | 'OPTIONS_SELLING'
    | 'OPTIONS_BUYING'
    | 'EQUITY_SCANNER'
    | 'FUTURES_TREND'
    | 'ARBITRAGE'
    | 'US_MARKET'
    | 'INDICATOR_BASED'
    | 'CRYPTO';
  markets: string[];
  archetype: string;
  description: string;
  executionHandler:
    | 'STRADDLE_STRANGLE'
    | 'CREDIT_SPREAD'
    | 'DEBIT_SPREAD'
    | 'OPTION_BUYING'
    | 'UNIVERSE_SCANNER'
    | 'ORB'
    | 'VWAP_PULLBACK'
    | 'SUPERTREND'
    | 'RSI'
    | 'EMA_CROSSOVER'
    | 'MACD'
    | 'BOLLINGER'
    | 'ADX'
    | 'DONCHIAN'
    | 'PAIRS_ARB'
    | 'FUNDING_RATE_ARB'
    | 'FIBONACCI_PULLBACK';
  requiredSlots: string[];
  defaultSlots: Record<string, any>;
  legs?: BlueprintLeg[];
  generateSpec: (slots: Record<string, any>) => any;
}

export const BLUEPRINT_REGISTRY: Record<string, StrategyBlueprint> = {
  // ═══════════════════════════════════════════════════════════════════════════════
  // 1. OPTIONS SELLING ARCHETYPES
  // ═══════════════════════════════════════════════════════════════════════════════

  OPTIONS_SHORT_STRADDLE: {
    id: 'OPTIONS_SHORT_STRADDLE',
    name: 'Intraday ATM Short Straddle',
    category: 'OPTIONS_SELLING',
    markets: ['NFO', 'BFO', 'CBOE'],
    archetype: 'INDEX_OPTIONS_STRADDLE',
    description: 'Sells ATM CE and PE simultaneously at a scheduled entry time, collecting maximum theta decay with automated stop-loss and mandatory square-off.',
    executionHandler: 'STRADDLE_STRANGLE',
    requiredSlots: ['symbol', 'entry_time', 'target_profit_pct', 'square_off_time'],
    defaultSlots: {
      symbol: 'NIFTY50',
      entry_time: '10:00',
      square_off_time: '15:15',
      target_profit_pct: 50,
      stop_loss_pct: 25,
      position_size_lots: 1,
      candle_interval: '15m',
    },
    legs: [
      {
        leg_id: 'L1',
        instrument_type: 'CE',
        action: 'SELL',
        strike_selection: { mode: 'ATM' },
        lot_multiplier: 1,
        margin_priority: 2,
      },
      {
        leg_id: 'L2',
        instrument_type: 'PE',
        action: 'SELL',
        strike_selection: { mode: 'ATM' },
        lot_multiplier: 1,
        margin_priority: 2,
      },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} ${slots.entry_time || '10:00'} ATM Straddle`,
        archetype: 'INDEX_OPTIONS_STRADDLE',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `${slots.symbol || 'NIFTY50'} ATM short straddle entered at ${slots.entry_time || '10:00'} IST${slots.target_profit_pct != null ? `, targeting ${slots.target_profit_pct}% premium decay` : ', with no premium-decay target specified'} and ${slots.square_off_time || (usOptionExchange(slots.symbol) === 'CBOE' ? '15:55' : '15:15')} square-off.`,
      },
      market: {
        exchange: usOptionExchange(slots.symbol),
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        entry_time: slots.entry_time || undefined,
        square_off_time: slots.square_off_time || (usOptionExchange(slots.symbol) === 'CBOE' ? '15:55' : '15:15'),
        mandatory_square_off: slots.square_off_time || (usOptionExchange(slots.symbol) === 'CBOE' ? '15:55' : '15:15'),
        ...(usOptionExchange(slots.symbol) === 'CBOE' && slots.dte_target != null ? { dte_target: slots.dte_target } : {}),
      },
      entry_condition: {
        type: slots.entry_time ? 'SCHEDULED_TIME' : 'INDICATOR_TRIGGER',
        time: slots.entry_time || undefined,
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || (usOptionExchange(slots.symbol) === 'CBOE' ? '15:55' : '15:15'),
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
        position_sizing: 'FIXED_QTY',
        max_daily_loss: { mode: 'RUPEES', value: 10000 },
        max_trades_per_day: 1,
      },
      execution_legs: [
        {
          leg_id: 'L1',
          instrument_type: 'CE',
          action: 'SELL',
          strike_selection: { mode: 'ATM' },
          lot_multiplier: 1,
          margin_priority: 2,
          leg_risk_mechanics: { sl_type: 'PREMIUM_PCT', sl_value: slots.stop_loss_pct ?? undefined, tp_type: 'PREMIUM_PCT', tp_value: slots.target_profit_pct ?? undefined },
        },
        {
          leg_id: 'L2',
          instrument_type: 'PE',
          action: 'SELL',
          strike_selection: { mode: 'ATM' },
          lot_multiplier: 1,
          margin_priority: 2,
          leg_risk_mechanics: { sl_type: 'PREMIUM_PCT', sl_value: slots.stop_loss_pct ?? undefined, tp_type: 'PREMIUM_PCT', tp_value: slots.target_profit_pct ?? undefined },
        },
      ],
    }),
  },

  OPTIONS_SHORT_STRANGLE: {
    id: 'OPTIONS_SHORT_STRANGLE',
    name: 'Intraday OTM Short Strangle',
    category: 'OPTIONS_SELLING',
    markets: ['NFO', 'BFO', 'CBOE'],
    archetype: 'INDEX_OPTIONS_STRANGLE',
    description: 'Sells OTM CE and OTM PE outside the expected move to create a wide delta-neutral profit zone.',
    executionHandler: 'STRADDLE_STRANGLE',
    requiredSlots: ['symbol', 'entry_time', 'target_profit_pct', 'square_off_time'],
    defaultSlots: {
      symbol: 'NIFTY50',
      entry_time: '09:30',
      otm_offset_points: 200,
      square_off_time: '15:15',
      target_profit_pct: 60,
      stop_loss_pct: 35,
      position_size_lots: 1,
      candle_interval: '15m',
    },
    legs: [
      {
        leg_id: 'L1',
        instrument_type: 'CE',
        action: 'SELL',
        strike_selection: { mode: 'OTM', offset_points: 200 },
        lot_multiplier: 1,
        margin_priority: 2,
      },
      {
        leg_id: 'L2',
        instrument_type: 'PE',
        action: 'SELL',
        strike_selection: { mode: 'OTM', offset_points: 200 },
        lot_multiplier: 1,
        margin_priority: 2,
      },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} OTM Short Strangle`,
        archetype: 'INDEX_OPTIONS_STRANGLE',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `${slots.symbol || 'NIFTY50'} short strangle with ${slots.otm_offset_points || 200} pts OTM wings at ${slots.entry_time || '09:30'}, targeting ${slots.target_profit_pct || 60}% decay.`,
      },
      market: {
        exchange: usOptionExchange(slots.symbol),
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        entry_time: slots.entry_time || undefined,
        square_off_time: slots.square_off_time || '15:15',
        mandatory_square_off: slots.square_off_time || '15:15',
        ...(slotIsUs(slots) && slots.dte_target != null ? { dte_target: slots.dte_target } : {}),
      },
      entry_condition: {
        type: 'SCHEDULED_TIME',
        time: slots.entry_time || undefined,
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
        max_trades_per_day: 1,
      },
      execution_legs: [
        {
          leg_id: 'L1',
          instrument_type: 'CE',
          action: 'SELL',
          strike_selection: { mode: 'OTM', offset_points: slots.otm_offset_points || 200 },
          lot_multiplier: 1,
          margin_priority: 2,
        },
        {
          leg_id: 'L2',
          instrument_type: 'PE',
          action: 'SELL',
          strike_selection: { mode: 'OTM', offset_points: slots.otm_offset_points || 200 },
          lot_multiplier: 1,
          margin_priority: 2,
        },
      ],
    }),
  },

  OPTIONS_BULL_PUT_CREDIT: {
    id: 'OPTIONS_BULL_PUT_CREDIT',
    name: 'Bull Put Credit Spread',
    category: 'OPTIONS_SELLING',
    markets: ['NFO', 'BFO', 'CBOE'],
    archetype: 'INDEX_OPTIONS_BULL_PUT',
    description: 'Defined-risk bullish strategy: sells an OTM Put and buys a lower OTM Put to cap maximum loss while capturing premium decay.',
    executionHandler: 'CREDIT_SPREAD',
    requiredSlots: ['symbol', 'target_profit_pct', 'square_off_time'],
    defaultSlots: {
      symbol: 'NIFTY50',
      entry_time: '09:45',
      short_strike_offset: 100,
      wing_width: 100,
      target_profit_pct: 60,
      stop_loss_pct: 100,
      position_size_lots: 1,
      square_off_time: '15:15',
      candle_interval: '15m',
    },
    legs: [
      {
        leg_id: 'L1',
        instrument_type: 'PE',
        action: 'BUY',
        strike_selection: { mode: 'OTM', offset_points: 200 },
        lot_multiplier: 1,
        margin_priority: 1, // Buy wing first for margin benefit
      },
      {
        leg_id: 'L2',
        instrument_type: 'PE',
        action: 'SELL',
        strike_selection: { mode: 'OTM', offset_points: 100 },
        lot_multiplier: 1,
        margin_priority: 2,
      },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Bull Put Credit Spread`,
        archetype: 'INDEX_OPTIONS_BULL_PUT',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Bull Put credit spread selling -${slots.short_strike_offset || 100} PE and buying -${(slots.short_strike_offset || 100) + (slots.wing_width || 100)} PE protection wing.`,
      },
      market: {
        exchange: usOptionExchange(slots.symbol),
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        entry_time: slots.entry_time || undefined,
        square_off_time: slots.square_off_time || '15:15',
        mandatory_square_off: slots.square_off_time || '15:15',
        ...(slotIsUs(slots) && slots.dte_target != null ? { dte_target: slots.dte_target } : {}),
      },
      entry_condition: {
        type: slots.entry_time ? 'SCHEDULED_TIME' : 'INDICATOR_TRIGGER',
        time: slots.entry_time || undefined,
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
        max_trades_per_day: 1,
      },
      execution_legs: [
        {
          leg_id: 'L1',
          instrument_type: 'PE',
          action: 'BUY',
          strike_selection: { mode: 'OTM', offset_points: (slots.short_strike_offset || 100) + (slots.wing_width || 100) },
          lot_multiplier: 1,
          margin_priority: 1,
        },
        {
          leg_id: 'L2',
          instrument_type: 'PE',
          action: 'SELL',
          strike_selection: { mode: 'OTM', offset_points: slots.short_strike_offset || 100 },
          lot_multiplier: 1,
          margin_priority: 2,
        },
      ],
    }),
  },

  OPTIONS_BEAR_CALL_CREDIT: {
    id: 'OPTIONS_BEAR_CALL_CREDIT',
    name: 'Bear Call Credit Spread',
    category: 'OPTIONS_SELLING',
    markets: ['NFO', 'BFO', 'CBOE'],
    archetype: 'INDEX_OPTIONS_BEAR_CALL',
    description: 'Defined-risk bearish strategy: sells an OTM Call and buys a higher OTM Call wing to cap risk against sharp upward rallies.',
    executionHandler: 'CREDIT_SPREAD',
    requiredSlots: ['symbol', 'target_profit_pct', 'square_off_time'],
    defaultSlots: {
      symbol: 'NIFTY50',
      entry_time: '09:45',
      short_strike_offset: 100,
      wing_width: 100,
      target_profit_pct: 60,
      stop_loss_pct: 100,
      position_size_lots: 1,
      square_off_time: '15:15',
      candle_interval: '15m',
    },
    legs: [
      {
        leg_id: 'L1',
        instrument_type: 'CE',
        action: 'BUY',
        strike_selection: { mode: 'OTM', offset_points: 200 },
        lot_multiplier: 1,
        margin_priority: 1,
      },
      {
        leg_id: 'L2',
        instrument_type: 'CE',
        action: 'SELL',
        strike_selection: { mode: 'OTM', offset_points: 100 },
        lot_multiplier: 1,
        margin_priority: 2,
      },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Bear Call Credit Spread`,
        archetype: 'INDEX_OPTIONS_BEAR_CALL',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Bear Call credit spread selling +${slots.short_strike_offset || 100} CE and buying +${(slots.short_strike_offset || 100) + (slots.wing_width || 100)} CE protection wing.`,
      },
      market: {
        exchange: usOptionExchange(slots.symbol),
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        entry_time: slots.entry_time || undefined,
        square_off_time: slots.square_off_time || '15:15',
        mandatory_square_off: slots.square_off_time || '15:15',
        ...(slotIsUs(slots) && slots.dte_target != null ? { dte_target: slots.dte_target } : {}),
      },
      entry_condition: {
        type: slots.entry_time ? 'SCHEDULED_TIME' : 'INDICATOR_TRIGGER',
        time: slots.entry_time || undefined,
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
        max_trades_per_day: 1,
      },
      execution_legs: [
        {
          leg_id: 'L1',
          instrument_type: 'CE',
          action: 'BUY',
          strike_selection: { mode: 'OTM', offset_points: (slots.short_strike_offset || 100) + (slots.wing_width || 100) },
          lot_multiplier: 1,
          margin_priority: 1,
        },
        {
          leg_id: 'L2',
          instrument_type: 'CE',
          action: 'SELL',
          strike_selection: { mode: 'OTM', offset_points: slots.short_strike_offset || 100 },
          lot_multiplier: 1,
          margin_priority: 2,
        },
      ],
    }),
  },

  OPTIONS_IRON_CONDOR: {
    id: 'OPTIONS_IRON_CONDOR',
    name: 'Iron Condor (4-Leg Defined Risk)',
    category: 'OPTIONS_SELLING',
    markets: ['NFO', 'BFO', 'CBOE'],
    archetype: 'INDEX_OPTIONS_IRON_CONDOR',
    description: 'Four-leg market-neutral strategy: simultaneous Bull Put credit spread and Bear Call credit spread creating a capped-risk, high-probability profit corridor.',
    executionHandler: 'CREDIT_SPREAD',
    requiredSlots: ['symbol', 'target_profit_pct', 'square_off_time'],
    defaultSlots: {
      symbol: 'NIFTY50',
      entry_time: '09:30',
      short_put_offset: 150,
      put_wing_width: 100,
      short_call_offset: 150,
      call_wing_width: 100,
      target_profit_pct: 50,
      stop_loss_pct: 75,
      position_size_lots: 1,
      square_off_time: '15:15',
      candle_interval: '15m',
    },
    legs: [
      { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: 250 }, margin_priority: 1 },
      { leg_id: 'L2', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: 250 }, margin_priority: 1 },
      { leg_id: 'L3', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 150 }, margin_priority: 2 },
      { leg_id: 'L4', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 150 }, margin_priority: 2 },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Iron Condor`,
        archetype: 'INDEX_OPTIONS_IRON_CONDOR',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `4-Leg Iron Condor on ${slots.symbol || 'NIFTY50'} with short strikes at ±${slots.short_call_offset || 150} pts and ${slots.call_wing_width || 100} pts wings.`,
      },
      market: {
        exchange: usOptionExchange(slots.symbol),
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        entry_time: slots.entry_time || undefined,
        square_off_time: slots.square_off_time || '15:15',
        mandatory_square_off: slots.square_off_time || '15:15',
        ...(slotIsUs(slots) && slots.dte_target != null ? { dte_target: slots.dte_target } : {}),
      },
      entry_condition: {
        type: 'SCHEDULED_TIME',
        time: slots.entry_time || undefined,
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
        max_trades_per_day: 1,
      },
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: (slots.short_put_offset || 150) + (slots.put_wing_width || 100) }, margin_priority: 1 },
        { leg_id: 'L2', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: (slots.short_call_offset || 150) + (slots.call_wing_width || 100) }, margin_priority: 1 },
        { leg_id: 'L3', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: slots.short_put_offset || 150 }, margin_priority: 2 },
        { leg_id: 'L4', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: slots.short_call_offset || 150 }, margin_priority: 2 },
      ],
    }),
  },

  OPTIONS_IRON_FLY: {
    id: 'OPTIONS_IRON_FLY',
    name: 'Iron Butterfly (ATM Short Straddle + OTM Wings)',
    category: 'OPTIONS_SELLING',
    markets: ['NFO', 'BFO', 'CBOE'],
    archetype: 'INDEX_OPTIONS_IRON_FLY',
    description: 'Sells ATM CE and ATM PE, and buys equidistant OTM wings to cap tail risk while maximizing peak decay at the center pin.',
    executionHandler: 'CREDIT_SPREAD',
    requiredSlots: ['symbol', 'target_profit_pct', 'square_off_time'],
    defaultSlots: {
      symbol: 'NIFTY50',
      entry_time: '10:00',
      wing_width: 300,
      target_profit_pct: 45,
      stop_loss_pct: 50,
      position_size_lots: 1,
      square_off_time: '15:15',
      candle_interval: '15m',
    },
    legs: [
      { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: 300 }, margin_priority: 1 },
      { leg_id: 'L2', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: 300 }, margin_priority: 1 },
      { leg_id: 'L3', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'ATM' }, margin_priority: 2 },
      { leg_id: 'L4', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'ATM' }, margin_priority: 2 },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Iron Butterfly`,
        archetype: 'INDEX_OPTIONS_IRON_FLY',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Iron Butterfly selling ATM CE+PE and buying ${slots.wing_width || 300} pts OTM wings for defined risk.`,
      },
      market: {
        exchange: usOptionExchange(slots.symbol),
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        entry_time: slots.entry_time || undefined,
        square_off_time: slots.square_off_time || '15:15',
        mandatory_square_off: slots.square_off_time || '15:15',
        ...(slotIsUs(slots) && slots.dte_target != null ? { dte_target: slots.dte_target } : {}),
      },
      entry_condition: { type: slots.entry_time ? 'SCHEDULED_TIME' : 'INDICATOR_TRIGGER', time: slots.entry_time || undefined },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
        max_trades_per_day: 1,
      },
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: slots.wing_width || 300 }, margin_priority: 1 },
        { leg_id: 'L2', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: slots.wing_width || 300 }, margin_priority: 1 },
        { leg_id: 'L3', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'ATM' }, margin_priority: 2 },
        { leg_id: 'L4', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'ATM' }, margin_priority: 2 },
      ],
    }),
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // 2. OPTIONS BUYING ARCHETYPES
  // ═══════════════════════════════════════════════════════════════════════════════

  OPTIONS_BULL_CALL_DEBIT: {
    id: 'OPTIONS_BULL_CALL_DEBIT',
    name: 'Bull Call Debit Spread',
    category: 'OPTIONS_BUYING',
    markets: ['NFO', 'BFO', 'CBOE'],
    archetype: 'INDEX_OPTIONS_BULL_CALL',
    description: 'Buys ATM Call and sells higher OTM Call to fund the debit, reducing theta decay and breakeven cost for bullish directional swings.',
    executionHandler: 'DEBIT_SPREAD',
    requiredSlots: ['symbol', 'target_profit_pct', 'stop_loss_pct'],
    defaultSlots: {
      symbol: 'NIFTY50',
      spread_width: 150,
      target_profit_pct: 65,
      stop_loss_pct: 35,
      position_size_lots: 1,
      candle_interval: '15m',
      square_off_time: '15:15',
    },
    legs: [
      { leg_id: 'L1', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'ATM' }, margin_priority: 1 },
      { leg_id: 'L2', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 150 }, margin_priority: 2 },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Bull Call Debit Spread`,
        archetype: 'INDEX_OPTIONS_BULL_CALL',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Bull Call Debit spread buying ATM CE and selling +${slots.spread_width || 150} OTM CE.`,
      },
      market: {
        exchange: usOptionExchange(slots.symbol),
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['EMA', 'VWAP'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'ATM' }, margin_priority: 1 },
        { leg_id: 'L2', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: slots.spread_width || 150 }, margin_priority: 2 },
      ],
    }),
  },

  OPTIONS_BEAR_PUT_DEBIT: {
    id: 'OPTIONS_BEAR_PUT_DEBIT',
    name: 'Bear Put Debit Spread',
    category: 'OPTIONS_BUYING',
    markets: ['NFO', 'BFO', 'CBOE'],
    archetype: 'INDEX_OPTIONS_BEAR_PUT',
    description: 'Buys ATM Put and sells lower OTM Put to finance the premium, capping max risk while profiting from sharp down moves.',
    executionHandler: 'DEBIT_SPREAD',
    requiredSlots: ['symbol', 'target_profit_pct', 'stop_loss_pct'],
    defaultSlots: {
      symbol: 'NIFTY50',
      spread_width: 150,
      target_profit_pct: 65,
      stop_loss_pct: 35,
      position_size_lots: 1,
      candle_interval: '15m',
      square_off_time: '15:15',
    },
    legs: [
      { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'ATM' }, margin_priority: 1 },
      { leg_id: 'L2', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 150 }, margin_priority: 2 },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Bear Put Debit Spread`,
        archetype: 'INDEX_OPTIONS_BEAR_PUT',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Bear Put Debit spread buying ATM PE and selling -${slots.spread_width || 150} OTM PE.`,
      },
      market: {
        exchange: usOptionExchange(slots.symbol),
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['EMA', 'VWAP'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'ATM' }, margin_priority: 1 },
        { leg_id: 'L2', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: slots.spread_width || 150 }, margin_priority: 2 },
      ],
    }),
  },

  OPTIONS_DIRECTIONAL_MOMENTUM: {
    id: 'OPTIONS_DIRECTIONAL_MOMENTUM',
    name: 'Options Directional Momentum Scalp',
    category: 'OPTIONS_BUYING',
    markets: ['NFO', 'BFO', 'CBOE'],
    archetype: 'INDEX_OPTIONS_SPREAD',
    description: 'Buys single-leg ATM/Slight OTM Options on high-conviction breakout triggers with tight stop-loss and quick multi-R profit harvesting.',
    executionHandler: 'OPTION_BUYING',
    requiredSlots: ['symbol', 'target_profit_pct', 'stop_loss_pct'],
    defaultSlots: {
      symbol: 'NIFTY50',
      strike_mode: 'ATM',
      position_size_lots: 1,
      candle_interval: '5m',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => {
      const isPe = String(slots.instrument_type || '').toUpperCase() === 'PE';
      const instType = isPe ? 'PE' : 'CE';
      const action = String(slots.action || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
      const dir = action === 'SELL' ? (isPe ? 'BULLISH' : 'BEARISH') : (isPe ? 'BEARISH' : 'BULLISH');
      const hasExplicitInds = Array.isArray(slots.indicators) && slots.indicators.length > 0;
      const indList = hasExplicitInds ? slots.indicators : ['EMA_9', 'EMA_21', 'SUPERTREND'];
      const indDesc = hasExplicitInds
        ? ` using ${slots.indicators.join(' + ')}`
        : ' using 9/21 EMA crossover with Supertrend trend confirmation';
      const slPts = slots.stop_loss_points != null ? Number(slots.stop_loss_points) : undefined;
      const tpPts = slots.target_profit_points != null ? Number(slots.target_profit_points) : undefined;
      const slPct = slots.stop_loss_pct != null ? Number(slots.stop_loss_pct) : undefined;
      const tpPct = slots.target_profit_pct != null ? Number(slots.target_profit_pct) : undefined;

      return {
        meta: {
          name: `${slots.symbol || 'NIFTY50'} ${instType} Momentum Scalp`,
          archetype: 'INDEX_OPTIONS_SPREAD',
          version: '1.0.0',
          author: 'Crucible Blueprint Engine',
          description: `Option buying momentum scalp trading ${instType} on ${slots.symbol || 'NIFTY50'}${indDesc}${slPts ? ` with SL: ${slPts} pts` : slPct ? ` with SL: ${slPct}%` : ''}${tpPts ? `, TP: ${tpPts} pts` : tpPct ? `, TP: ${tpPct}%` : ''}.`,
          direction: dir,
        },
        direction: dir,
        allowed_sides: [instType],
        market: {
          exchange: usOptionExchange(slots.symbol),
          asset_class: 'INDEX_OPTIONS',
          symbols: [slots.symbol || 'NIFTY50'],
          symbol: slots.symbol || 'NIFTY50',
        },
        timeframe: {
          candle_interval: slots.candle_interval || '5m',
          base_timeframe: slots.candle_interval || '5m',
          square_off_time: slots.square_off_time || (usOptionExchange(slots.symbol) === 'CBOE' ? '15:55' : '15:15'),
          ...(usOptionExchange(slots.symbol) === 'CBOE' && slots.dte_target != null ? { dte_target: slots.dte_target } : {}),
        },
        entry_condition: {
          type: 'INDICATOR_TRIGGER',
          indicators: indList,
          rules: hasExplicitInds
            ? slots.indicators.map((i: string) => `${i} confirms momentum entry`)
            : ['9 EMA crosses above 21 EMA for Bullish CE entry', 'Price sustains above Supertrend support'],
        },
        exit_condition: {
          take_profit_pct: tpPct,
          stop_loss_pct: slPct,
          take_profit_points: tpPts,
          stop_loss_points: slPts,
          square_off_time: slots.square_off_time || (usOptionExchange(slots.symbol) === 'CBOE' ? '15:55' : '15:15'),
        },
        risk_management: {
          stop_loss_pct: slPct,
          take_profit_pct: tpPct,
          stop_loss_points: slPts,
          take_profit_points: tpPts,
          stop_loss: slPts ? { mode: 'POINTS', value: slPts } : slPct != null ? { mode: 'PERCENTAGE', value: slPct } : null,
          target_profit: tpPts ? { mode: 'POINTS', value: tpPts } : tpPct != null ? { mode: 'PERCENTAGE', value: tpPct } : null,
          position_size_lots: slots.position_size_lots || 1,
        },
        execution_legs: [
          {
            leg_id: 'L1',
            instrument_type: instType,
            action,
            strike_selection: { mode: slots.strike_mode || 'ATM' },
            lot_multiplier: 1,
          },
        ],
      };
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // 3. CASH EQUITY MULTI-STOCK SCANNERS
  // ═══════════════════════════════════════════════════════════════════════════════

  SCANNER_TOP_GAINERS_VWAP_PULLBACK: {
    id: 'SCANNER_TOP_GAINERS_VWAP_PULLBACK',
    name: 'Top Gainers Intraday VWAP Pullback Scanner',
    category: 'EQUITY_SCANNER',
    markets: ['NSE', 'BSE', 'NYSE', 'NASDAQ'],
    archetype: 'EQUITY_INTRADAY_SCANNER',
    description: 'Scans the constituent stock universe at market open, selects the top momentum gainers, and executes long entries when price tests intraday VWAP support.',
    executionHandler: 'UNIVERSE_SCANNER',
    requiredSlots: ['universe', 'top_n', 'stop_loss_pct', 'target_profit_pct'],
    defaultSlots: {
      universe: 'NIFTY_500',
      top_n: 5,
      scan_window_start: '09:15',
      scan_window_end: '09:45',
      rank_by: 'gain_pct_desc',
      stop_loss_pct: 1.0,
      target_profit_pct: 2.5,
      candle_interval: '5m',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `Universe Top ${slots.top_n || 5} VWAP Pullback Scanner`,
        archetype: 'EQUITY_INTRADAY_SCANNER',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Scans ${slots.universe || 'NIFTY_500'} universe for top ${slots.top_n || 5} momentum gainers and enters long on VWAP test.`,
      },
      market: {
        exchange: slots.universe?.includes('US') ? 'NASDAQ' : 'NSE',
        asset_class: 'EQUITY',
        symbols: [slots.universe || 'NIFTY500'],
        universe_filter: {
          source: slots.universe || 'NIFTY_500',
          mode: 'UNIVERSE_SCANNER',
          top_gainers_count: slots.top_n || 5,
          scan_window_start: slots.scan_window_start || '09:15',
          scan_window_end: slots.scan_window_end || '09:45',
          rank_by: 'gain_pct_desc',
        },
      },
      timeframe: {
        candle_interval: slots.candle_interval || '5m',
        base_timeframe: slots.candle_interval || '5m',
        square_off_time: slots.square_off_time || '15:15',
        mandatory_square_off: slots.square_off_time || '15:15',
        ...(slotIsUs(slots) && slots.dte_target != null ? { dte_target: slots.dte_target } : {}),
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['VWAP'],
        conditions: [
          { indicator: 'PRICE', operator: 'PULLBACK_TOUCH', compare_to: { indicator: 'VWAP' } },
        ],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_sizing: 'RISK_PERCENTAGE',
        risk_per_trade_pct: 1.0,
        max_trades_per_day: 5,
      },
    }),
  },

  SCANNER_MULTI_STOCK_ORB: {
    id: 'SCANNER_MULTI_STOCK_ORB',
    name: 'Multi-Stock Opening Range Breakout (ORB)',
    category: 'EQUITY_SCANNER',
    markets: ['NSE', 'BSE', 'NYSE', 'NASDAQ'],
    archetype: 'EQUITY_INTRADAY_ORB',
    description: 'Calculates the high and low of the initial opening range (15m/30m) across liquid stocks and buys the breakout above the high or shorts below the low.',
    executionHandler: 'ORB',
    requiredSlots: ['symbol', 'orb_period_minutes', 'stop_loss_pct', 'target_profit_pct'],
    defaultSlots: {
      symbol: 'NIFTY50',
      orb_period_minutes: 15,
      stop_loss_pct: 1.2,
      target_profit_pct: 2.8,
      candle_interval: '15m',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} ${slots.orb_period_minutes || 15}m ORB Breakout`,
        archetype: 'EQUITY_INTRADAY_ORB',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Opening Range Breakout tracking first ${slots.orb_period_minutes || 15} minutes high/low on ${slots.symbol || 'NIFTY50'}.`,
      },
      market: {
        exchange: slotIsUs(slots) ? 'NYSE' : 'NSE',
        asset_class: 'EQUITY',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        entry_time: '09:30',
        square_off_time: slots.square_off_time || '15:15',
        mandatory_square_off: slots.square_off_time || '15:15',
        ...(slotIsUs(slots) && slots.dte_target != null ? { dte_target: slots.dte_target } : {}),
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['ORB'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        max_trades_per_day: 2,
      },
    }),
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // 4. FUTURES & TREND ARCHETYPES
  // ═══════════════════════════════════════════════════════════════════════════════

  FUTURES_SUPERTREND_EMA: {
    id: 'FUTURES_SUPERTREND_EMA',
    name: 'Supertrend + EMA Dual Trend Continuation',
    category: 'FUTURES_TREND',
    markets: ['NSE', 'NFO'],
    archetype: 'EQUITY_INTRADAY_SUPERTREND',
    description: 'Systematic trend-following system combining ATR-based Supertrend volatility trailing with 21/50 EMA dynamic support.',
    executionHandler: 'SUPERTREND',
    requiredSlots: ['symbol', 'supertrend_period', 'supertrend_multiplier', 'stop_loss_pct'],
    defaultSlots: {
      symbol: 'NIFTY50',
      supertrend_period: 10,
      supertrend_multiplier: 3.0,
      ema_period: 21,
      stop_loss_pct: 1.5,
      target_profit_pct: 3.5,
      candle_interval: '15m',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Supertrend (10, 3.0) + EMA Trend`,
        archetype: 'EQUITY_INTRADAY_SUPERTREND',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Supertrend (${slots.supertrend_period || 10}, ${slots.supertrend_multiplier || 3.0}) trend follower on ${slots.symbol || 'NIFTY50'}.`,
      },
      market: {
        exchange: 'NFO',
        asset_class: 'FUTURES',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        square_off_time: slots.square_off_time || '15:15',
        mandatory_square_off: slots.square_off_time || '15:15',
        ...(slotIsUs(slots) && slots.dte_target != null ? { dte_target: slots.dte_target } : {}),
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['SUPERTREND', 'EMA'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
      },
    }),
  },

  FUTURES_OI_BUILDUP: {
    id: 'FUTURES_OI_BUILDUP',
    name: 'Futures Open Interest (OI) Long Buildup Scanner',
    category: 'FUTURES_TREND',
    markets: ['NFO', 'BINANCE'],
    archetype: 'FUTURES_OI_LONG_BUILDUP',
    description: 'Detects genuine institutional accumulation by identifying simultaneous positive price change and positive Open Interest expansion.',
    executionHandler: 'DONCHIAN',
    requiredSlots: ['symbol', 'oi_change_min_pct', 'stop_loss_pct', 'target_profit_pct'],
    defaultSlots: {
      symbol: 'NIFTY50',
      oi_change_min_pct: 5.0,
      price_change_min_pct: 0.5,
      stop_loss_pct: 1.5,
      target_profit_pct: 3.5,
      candle_interval: '15m',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Futures OI Long Buildup`,
        archetype: 'FUTURES_OI_LONG_BUILDUP',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Institutional accumulation system tracking Price UP + OI UP > +${slots.oi_change_min_pct || 5}% on ${slots.symbol || 'NIFTY50'}.`,
      },
      market: {
        exchange: 'NFO',
        asset_class: 'FUTURES',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['OI_CHANGE', 'VOLUME'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
      },
    }),
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // 5. TECHNICAL INDICATOR ARCHETYPES (MACD, BOLLINGER, ADX, RSI, EMA)
  // ═══════════════════════════════════════════════════════════════════════════════

  INDICATOR_MACD_CROSSOVER: {
    id: 'INDICATOR_MACD_CROSSOVER',
    name: 'MACD Momentum Crossover',
    category: 'INDICATOR_BASED',
    markets: ['NSE', 'NFO', 'NYSE', 'NASDAQ', 'BINANCE'],
    archetype: 'EQUITY_INTRADAY_MACD',
    description: 'Generates directional signals when the fast MACD line crosses above or below the signal line, filtered by zero-line baseline orientation.',
    executionHandler: 'MACD',
    requiredSlots: ['symbol', 'fast_period', 'slow_period', 'signal_period', 'stop_loss_pct'],
    defaultSlots: {
      symbol: 'NIFTY50',
      fast_period: 12,
      slow_period: 26,
      signal_period: 9,
      stop_loss_pct: 1.5,
      target_profit_pct: 3.0,
      candle_interval: '15m',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} MACD (${slots.fast_period || 12}, ${slots.slow_period || 26}, ${slots.signal_period || 9}) Crossover`,
        archetype: 'EQUITY_INTRADAY_MACD',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `MACD Line crossing Signal line on ${slots.symbol || 'NIFTY50'}.`,
      },
      market: {
        exchange: slotIsUs(slots) ? usMarketDefaults(slots.symbol).exchange : 'NSE',
        asset_class: 'EQUITY',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['MACD'],
        conditions: [
          { indicator: 'MACD', operator: 'CROSSES_ABOVE', compare_to: { indicator: 'MACD', field: 'signal' } },
        ],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
      },
    }),
  },

  INDICATOR_BOLLINGER_SQUEEZE: {
    id: 'INDICATOR_BOLLINGER_SQUEEZE',
    name: 'Bollinger Band Squeeze & Volatility Breakout',
    category: 'INDICATOR_BASED',
    markets: ['NSE', 'NFO', 'NYSE', 'NASDAQ', 'BINANCE'],
    archetype: 'EQUITY_INTRADAY_BOLLINGER',
    description: 'Detects periods of low volatility compression (bandwidth contraction) followed by sharp expansion breakouts above the upper band.',
    executionHandler: 'BOLLINGER',
    requiredSlots: ['symbol', 'period', 'multiplier', 'stop_loss_pct'],
    defaultSlots: {
      symbol: 'NIFTY50',
      period: 20,
      multiplier: 2.0,
      stop_loss_pct: 1.5,
      target_profit_pct: 3.5,
      candle_interval: '15m',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Bollinger Bands (20, 2.0) Squeeze Breakout`,
        archetype: 'EQUITY_INTRADAY_BOLLINGER',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Bollinger Band volatility breakout when close crosses upper/lower band on ${slots.symbol || 'NIFTY50'}.`,
      },
      market: {
        exchange: slotIsUs(slots) ? usMarketDefaults(slots.symbol).exchange : 'NSE',
        asset_class: 'EQUITY',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['BOLLINGER'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
      },
    }),
  },

  INDICATOR_ADX_TREND: {
    id: 'INDICATOR_ADX_TREND',
    name: 'ADX Trend Strength & DMI Directional Filter',
    category: 'INDICATOR_BASED',
    markets: ['NSE', 'NFO', 'NYSE', 'NASDAQ', 'BINANCE'],
    archetype: 'EQUITY_INTRADAY_ADX',
    description: 'Identifies strong non-ranging directional trends when ADX > 25 combined with +DI crossing above -DI.',
    executionHandler: 'ADX',
    requiredSlots: ['symbol', 'adx_threshold', 'stop_loss_pct', 'target_profit_pct'],
    defaultSlots: {
      symbol: 'NIFTY50',
      period: 14,
      adx_threshold: 25,
      stop_loss_pct: 1.5,
      target_profit_pct: 3.5,
      candle_interval: '15m',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} ADX (14) Trend Crossover`,
        archetype: 'EQUITY_INTRADAY_ADX',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `ADX Trend filter entering when ADX > ${slots.adx_threshold || 25} and +DI > -DI on ${slots.symbol || 'NIFTY50'}.`,
      },
      market: {
        exchange: slotIsUs(slots) ? usMarketDefaults(slots.symbol).exchange : 'NSE',
        asset_class: 'EQUITY',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['ADX'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
      },
    }),
  },

  INDICATOR_RSI_MOMENTUM: {
    id: 'INDICATOR_RSI_MOMENTUM',
    name: 'RSI Momentum & Mean Reversion',
    category: 'INDICATOR_BASED',
    markets: ['NSE', 'BSE', 'NYSE', 'NASDAQ', 'BINANCE'],
    archetype: 'EQUITY_INTRADAY_RSI',
    description: 'Captures mean reversion bounces from oversold territory (< 30) or trend continuation breaks (> 60).',
    executionHandler: 'RSI',
    requiredSlots: ['symbol', 'rsi_period', 'stop_loss_pct', 'target_profit_pct'],
    defaultSlots: {
      symbol: 'NIFTY50',
      rsi_period: 14,
      lower_threshold: 30,
      upper_threshold: 70,
      stop_loss_pct: 1.5,
      target_profit_pct: 3.0,
      candle_interval: '15m',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} RSI (${slots.rsi_period ?? 14}) Strategy`,
        archetype: 'EQUITY_INTRADAY_RSI',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `RSI momentum strategy entering on threshold crosses on ${slots.symbol || 'NIFTY50'}.`,
      },
      market: {
        exchange: slotIsUs(slots) ? usMarketDefaults(slots.symbol).exchange : 'NSE',
        asset_class: 'EQUITY',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['RSI'],
      },
      entry_conditions: [{
        logic: 'AND',
        conditions: [
          { indicator: 'RSI', params: { period: slots.rsi_period ?? 14 }, operator: 'CROSSES_ABOVE', compare_to: slots.lower_threshold ?? 30 },
        ],
      }],
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
      },
    }),
  },

  INDICATOR_EMA_CROSSOVER: {
    id: 'INDICATOR_EMA_CROSSOVER',
    name: 'Dual EMA Golden / Death Cross',
    category: 'INDICATOR_BASED',
    markets: ['NSE', 'BSE', 'NYSE', 'NASDAQ', 'BINANCE'],
    archetype: 'EQUITY_INTRADAY_EMA_CROSSOVER',
    description: 'Classic trend transition system: buys when fast EMA crosses above slow EMA and sells on reverse crossover.',
    executionHandler: 'EMA_CROSSOVER',
    requiredSlots: ['symbol', 'fast_period', 'slow_period', 'stop_loss_pct'],
    defaultSlots: {
      symbol: 'NIFTY50',
      fast_period: 9,
      slow_period: 21,
      stop_loss_pct: 1.5,
      target_profit_pct: 3.5,
      candle_interval: '15m',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} EMA (${slots.fast_period || 9}/${slots.slow_period || 21}) Crossover`,
        archetype: 'EQUITY_INTRADAY_EMA_CROSSOVER',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Fast EMA (${slots.fast_period || 9}) crossing Slow EMA (${slots.slow_period || 21}) on ${slots.symbol || 'NIFTY50'}.`,
      },
      market: {
        exchange: slotIsUs(slots) ? usMarketDefaults(slots.symbol).exchange : 'NSE',
        asset_class: 'EQUITY',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        square_off_time: slotIsUs(slots) && !slots.square_off_time ? '15:55' : slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['EMA'],
      },
      entry_conditions: [{
        logic: 'AND',
        conditions: [{
          indicator: 'EMA',
          params: { period: slots.fast_period || 9 },
          field: 'value',
          operator: 'CROSSES_ABOVE',
          compare_to: { indicator: 'EMA', params: { period: slots.slow_period || 21 }, field: 'value' },
        }],
      }],
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
      },
    }),
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // 6. US MARKETS SPECIFIC ARCHETYPES
  // ═══════════════════════════════════════════════════════════════════════════════

  US_0DTE_SPX_IRON_FLY: {
    id: 'US_0DTE_SPX_IRON_FLY',
    name: '0DTE SPX Intraday Iron Butterfly',
    category: 'US_MARKET',
    markets: ['CBOE'],
    archetype: 'US_0DTE_SPX_IRON_FLY',
    description: 'WallStreetBets & institutional staple: enters 0DTE SPX/SPY ATM straddle with 25-pt wing protection at 10:00 AM EST to harvest intraday terminal theta decay.',
    executionHandler: 'CREDIT_SPREAD',
    requiredSlots: ['target_profit_pct', 'stop_loss_pct'],
    defaultSlots: {
      symbol: 'SPY',
      entry_time: '10:00',
      wing_width_points: 5,
      target_profit_pct: 50,
      stop_loss_pct: 75,
      square_off_time: '15:55',
      candle_interval: '5m',
    },
    legs: [
      { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: 5 }, margin_priority: 1 },
      { leg_id: 'L2', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: 5 }, margin_priority: 1 },
      { leg_id: 'L3', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'ATM' }, margin_priority: 2 },
      { leg_id: 'L4', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'ATM' }, margin_priority: 2 },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: '0DTE SPY/SPX Iron Butterfly',
        archetype: 'US_0DTE_SPX_IRON_FLY',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `0DTE SPY/SPX ATM Iron Butterfly entered at ${slots.entry_time || '10:00'} EST, targeting ${slots.target_profit_pct || 50}% decay.`,
      },
      market: {
        exchange: 'CBOE',
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'SPY'],
        symbol: slots.symbol || 'SPY',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '5m',
        base_timeframe: slots.candle_interval || '5m',
        entry_time: slots.entry_time || undefined,
        square_off_time: slots.square_off_time || '15:55',
        mandatory_square_off: slots.square_off_time || '15:55',
        dte_target: slots.dte_target ?? 0,
      },
      entry_condition: { type: slots.entry_time ? 'SCHEDULED_TIME' : 'INDICATOR_TRIGGER', time: slots.entry_time || undefined },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:55',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
      },
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: slots.wing_width_points || 5 }, lot_multiplier: 1, margin_priority: 1 },
        { leg_id: 'L2', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: slots.wing_width_points || 5 }, lot_multiplier: 1, margin_priority: 1 },
        { leg_id: 'L3', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'ATM' }, lot_multiplier: 1, margin_priority: 2 },
        { leg_id: 'L4', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'ATM' }, lot_multiplier: 1, margin_priority: 2 },
      ],
    }),
  },

  US_OVERNIGHT_EDGE: {
    id: 'US_OVERNIGHT_EDGE',
    name: 'US Equities Overnight Edge (Close-to-Open)',
    category: 'US_MARKET',
    markets: ['NYSE', 'NASDAQ'],
    archetype: 'US_OVERNIGHT_EDGE',
    description: 'Exploits the well-documented academic market anomaly where nearly all long-term equity returns occur overnight between 16:00 EST and 09:30 EST.',
    executionHandler: 'DONCHIAN',
    requiredSlots: ['symbol', 'stop_loss_pct'],
    defaultSlots: {
      symbol: 'SPY',
      entry_time: '15:50',
      exit_time: '09:35',
      stop_loss_pct: 1.0,
      target_profit_pct: 2.0,
      candle_interval: '15m',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'SPY'} Overnight Return Anomaly`,
        archetype: 'US_OVERNIGHT_EDGE',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Overnight edge entering at 15:50 EST and squaring off at 09:35 EST on ${slots.symbol || 'SPY'}.`,
      },
      market: {
        exchange: 'NYSE',
        asset_class: 'EQUITY',
        symbols: [slots.symbol || 'SPY'],
        symbol: slots.symbol || 'SPY',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        entry_time: slots.entry_time || undefined,
        square_off_time: slots.exit_time || '09:35',
      },
      entry_condition: { type: slots.entry_time ? 'SCHEDULED_TIME' : 'INDICATOR_TRIGGER', time: slots.entry_time || undefined },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.exit_time || '09:35',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
      },
    }),
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // 7. ARBITRAGE ARCHETYPES
  // ═══════════════════════════════════════════════════════════════════════════════

  ARB_STATISTICAL_PAIRS: {
    id: 'ARB_STATISTICAL_PAIRS',
    name: 'Statistical Arbitrage Pairs Trading',
    category: 'ARBITRAGE',
    markets: ['NSE', 'NYSE', 'BINANCE'],
    archetype: 'STATISTICAL_PAIRS_TRADING',
    description: 'Trades cointegrated pairs (e.g. HDFCBANK / ICICIBANK or SPY / QQQ): goes long the underperformer and short the outperformer on 2-sigma spread divergence.',
    executionHandler: 'PAIRS_ARB',
    requiredSlots: ['leg_a', 'leg_b', 'entry_zscore', 'exit_zscore'],
    defaultSlots: {
      leg_a: 'HDFCBANK',
      leg_b: 'ICICIBANK',
      entry_zscore: 2.0,
      exit_zscore: 0.5,
      stop_loss_zscore: 3.5,
      candle_interval: '15m',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `Pairs Trading: ${slots.leg_a || 'HDFCBANK'} vs ${slots.leg_b || 'ICICIBANK'}`,
        archetype: 'STATISTICAL_PAIRS_TRADING',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Statistical pairs trading mean-reversion at ${slots.entry_zscore || 2.0} sigma spread.`,
      },
      market: {
        exchange: 'NSE',
        asset_class: 'EQUITY',
        symbols: [slots.leg_a || 'HDFCBANK', slots.leg_b || 'ICICIBANK'],
        symbol: slots.leg_a || 'HDFCBANK',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['PRICE'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: slots.stop_loss_pct != null ? { mode: 'PERCENTAGE', value: slots.stop_loss_pct } : null,
        target_profit: slots.target_profit_pct != null ? { mode: 'PERCENTAGE', value: slots.target_profit_pct } : null,
      },
    }),
  },


  // ═══════════════════════════════════════════════════════════════════════════════
  // 7. INSTITUTIONAL DERIVATIVES & SYSTEMATIC ALPHA SUITE
  // ═══════════════════════════════════════════════════════════════════════════════

  OPTIONS_COVERED_CALL: {
    id: 'OPTIONS_COVERED_CALL',
    name: 'Covered Call (Stock / ETF Yield Engine)',
    category: 'OPTIONS_SELLING',
    markets: ['NFO', 'BFO', 'CBOE', 'NSE'],
    archetype: 'INDEX_OPTIONS_COVERED_CALL',
    description: 'Holds long cash shares or index ETF and sells monthly out-of-the-money Call options to generate regular rental yield while cushioning downside.',
    executionHandler: 'CREDIT_SPREAD',
    requiredSlots: ['symbol', 'target_profit_pct', 'short_call_offset'],
    defaultSlots: {
      symbol: 'NIFTY50',
      entry_time: '09:30',
      short_call_offset: 200,
      target_profit_pct: 75,
      stop_loss_pct: 100,
      candle_interval: '15m',
      square_off_time: '15:15',
    },
    legs: [
      { leg_id: 'L1', instrument_type: 'EQUITY', action: 'BUY', strike_selection: { mode: 'ATM' }, lot_multiplier: 1, margin_priority: 1 },
      { leg_id: 'L2', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 200 }, lot_multiplier: 1, margin_priority: 2 },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Covered Call Yield Engine`,
        archetype: 'INDEX_OPTIONS_COVERED_CALL',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Covered call selling +${slots.short_call_offset || 200} OTM CE against long ${slots.symbol || 'NIFTY50'} position.`,
        direction: 'BULLISH',
      },
      direction: 'BULLISH',
      allowed_sides: ['CE'],
      market: {
        exchange: usOptionExchange(slots.symbol),
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '1d',
        base_timeframe: slots.candle_interval || '1d',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['EMA', 'VWAP'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'EQUITY', action: 'BUY', strike_selection: { mode: 'ATM' }, lot_multiplier: 1, margin_priority: 1 },
        { leg_id: 'L2', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: slots.short_call_offset || 200 }, lot_multiplier: 1, margin_priority: 2 },
      ],
    }),
  },

  OPTIONS_CASH_SECURED_PUT: {
    id: 'OPTIONS_CASH_SECURED_PUT',
    name: 'Cash-Secured Put (Income & Accumulation)',
    category: 'OPTIONS_SELLING',
    markets: ['NFO', 'BFO', 'CBOE'],
    archetype: 'INDEX_OPTIONS_CASH_SECURED_PUT',
    description: 'Sells out-of-the-money Put options backed by cash reserves to collect high theta decay or acquire quality shares at an attractive discount.',
    executionHandler: 'CREDIT_SPREAD',
    requiredSlots: ['symbol', 'target_profit_pct'],
    defaultSlots: {
      symbol: 'NIFTY50',
      entry_time: '09:30',
      short_put_offset: 200,
      target_profit_pct: 80,
      stop_loss_pct: 100,
      candle_interval: '15m',
      square_off_time: '15:15',
    },
    legs: [
      { leg_id: 'L1', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 200 }, lot_multiplier: 1, margin_priority: 1 },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Cash-Secured Put`,
        archetype: 'INDEX_OPTIONS_CASH_SECURED_PUT',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Cash-secured Put selling -${slots.short_put_offset || 200} OTM PE to collect premium or acquire at discount.`,
        direction: 'BULLISH',
      },
      direction: 'BULLISH',
      allowed_sides: ['PE'],
      market: {
        exchange: usOptionExchange(slots.symbol),
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '1d',
        base_timeframe: slots.candle_interval || '1d',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['RSI', 'VWAP'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: slots.short_put_offset || 200 }, lot_multiplier: 1, margin_priority: 1 },
      ],
    }),
  },

  OPTIONS_CALENDAR_SPREAD: {
    id: 'OPTIONS_CALENDAR_SPREAD',
    name: 'Double Calendar Spread (Theta / Vega Play)',
    category: 'OPTIONS_SELLING',
    markets: ['NFO', 'BFO', 'CBOE'],
    archetype: 'INDEX_OPTIONS_CALENDAR_SPREAD',
    description: 'Sells front-week near-expiry options and buys next-week or monthly options at the same strike to harvest differential time decay with controlled vega risk.',
    executionHandler: 'STRADDLE_STRANGLE',
    requiredSlots: ['symbol', 'target_profit_pct'],
    defaultSlots: {
      symbol: 'NIFTY50',
      entry_time: '10:00',
      target_profit_pct: 40,
      stop_loss_pct: 30,
      position_size_lots: 1,
      candle_interval: '15m',
      square_off_time: '15:15',
    },
    legs: [
      { leg_id: 'L1', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'ATM' }, lot_multiplier: 1, margin_priority: 2 },
      { leg_id: 'L2', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'ATM' }, lot_multiplier: 1, margin_priority: 1 },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Calendar Spread`,
        archetype: 'INDEX_OPTIONS_CALENDAR_SPREAD',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Calendar time-decay spread on ${slots.symbol || 'NIFTY50'} exploiting faster front-week theta erosion. Local backtesting is unavailable because legs use different expiries.`,
      },
      market: {
        exchange: usOptionExchange(slots.symbol),
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        entry_time: slots.entry_time || undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'SCHEDULED_TIME',
        time: slots.entry_time || undefined,
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'ATM' }, expiry: 'FRONT_WEEK', expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 1, margin_priority: 2 },
        { leg_id: 'L2', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'ATM' }, expiry: 'NEXT_WEEK', expiry_preference: 'NEXT_WEEKLY', lot_multiplier: 1, margin_priority: 1 },
      ],
    }),
  },

  OPTIONS_LONG_STRADDLE: {
    id: 'OPTIONS_LONG_STRADDLE',
    name: 'Long Straddle (Earnings & Event Volatility)',
    category: 'OPTIONS_BUYING',
    markets: ['NFO', 'BFO', 'CBOE'],
    archetype: 'INDEX_OPTIONS_LONG_STRADDLE',
    description: 'Simultaneously buys ATM Call and ATM Put before major earnings, budget, or volatility breakout events to profit from violent directional moves in either direction.',
    executionHandler: 'STRADDLE_STRANGLE',
    requiredSlots: ['symbol', 'target_profit_pct', 'stop_loss_pct'],
    defaultSlots: {
      symbol: 'NIFTY50',
      entry_time: '09:30',
      target_profit_pct: 100,
      stop_loss_pct: 40,
      position_size_lots: 1,
      candle_interval: '5m',
      square_off_time: '15:15',
    },
    legs: [
      { leg_id: 'L1', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'ATM' }, lot_multiplier: 1, margin_priority: 1 },
      { leg_id: 'L2', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'ATM' }, lot_multiplier: 1, margin_priority: 1 },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Long Straddle`,
        archetype: 'INDEX_OPTIONS_LONG_STRADDLE',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Long Straddle buying ATM CE + ATM PE on ${slots.symbol || 'NIFTY50'} targeting high-volatility expansion.`,
      },
      allowed_sides: ['CE', 'PE'],
      market: {
        exchange: usOptionExchange(slots.symbol),
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '5m',
        base_timeframe: slots.candle_interval || '5m',
        entry_time: slots.entry_time || undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: slots.entry_time ? 'SCHEDULED_TIME' : 'INDICATOR_TRIGGER',
        time: slots.entry_time || undefined,
        indicators: slots.indicators || [],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'ATM' }, lot_multiplier: 1, margin_priority: 1 },
        { leg_id: 'L2', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'ATM' }, lot_multiplier: 1, margin_priority: 1 },
      ],
    }),
  },

  OPTIONS_LONG_STRANGLE: {
    id: 'OPTIONS_LONG_STRANGLE',
    name: 'Expiry Day 13:30 Gamma Blast Strangle',
    category: 'OPTIONS_BUYING',
    markets: ['NFO', 'BFO', 'CBOE'],
    archetype: 'INDEX_OPTIONS_LONG_STRANGLE',
    description: 'Buys low-premium out-of-the-money Call and Put at 13:30 on expiry afternoon to catch massive 2x-5x gamma explosive expansions during short-covering rallies.',
    executionHandler: 'STRADDLE_STRANGLE',
    requiredSlots: ['symbol', 'target_profit_pct', 'stop_loss_pct'],
    defaultSlots: {
      symbol: 'NIFTY50',
      entry_time: '13:30',
      otm_offset_points: 100,
      target_profit_pct: 150,
      stop_loss_pct: 40,
      position_size_lots: 1,
      candle_interval: '1m',
      square_off_time: '15:20',
    },
    legs: [
      { leg_id: 'L1', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: 100 }, lot_multiplier: 1, margin_priority: 1 },
      { leg_id: 'L2', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: 100 }, lot_multiplier: 1, margin_priority: 1 },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Expiry Gamma Blast`,
        archetype: 'INDEX_OPTIONS_LONG_STRANGLE',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Expiry day 13:30 gamma blast buying cheap OTM wings for convex 2x-5x upside.`,
      },
      allowed_sides: ['CE', 'PE'],
      market: {
        exchange: usOptionExchange(slots.symbol),
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '1m',
        base_timeframe: slots.candle_interval || '1m',
        entry_time: slots.entry_time || undefined,
        square_off_time: slots.square_off_time || '15:20',
      },
      entry_condition: {
        type: slots.entry_time ? 'SCHEDULED_TIME' : 'INDICATOR_TRIGGER',
        time: slots.entry_time || undefined,
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:20',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: slots.otm_offset_points || 100 }, lot_multiplier: 1, margin_priority: 1 },
        { leg_id: 'L2', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: slots.otm_offset_points || 100 }, lot_multiplier: 1, margin_priority: 1 },
      ],
    }),
  },

  OPTIONS_PROTECTIVE_COLLAR: {
    id: 'OPTIONS_PROTECTIVE_COLLAR',
    name: 'Protective Collar (Capped Risk Floor)',
    category: 'OPTIONS_BUYING',
    markets: ['NFO', 'BFO', 'CBOE', 'NSE'],
    archetype: 'INDEX_OPTIONS_PROTECTIVE_COLLAR',
    description: 'Long equity or index holding paired with a long Put floor for crash protection, funded by selling an out-of-the-money Call.',
    executionHandler: 'CREDIT_SPREAD',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'NIFTY50',
      put_offset: 200,
      call_offset: 200,
      target_profit_pct: 50,
      stop_loss_pct: 20,
      position_size_lots: 1,
      candle_interval: '1d',
      square_off_time: '15:15',
    },
    legs: [
      { leg_id: 'L1', instrument_type: 'EQUITY', action: 'BUY', strike_selection: { mode: 'ATM' }, lot_multiplier: 1, margin_priority: 1 },
      { leg_id: 'L2', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: 200 }, lot_multiplier: 1, margin_priority: 2 },
      { leg_id: 'L3', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 200 }, lot_multiplier: 1, margin_priority: 3 },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Protective Collar`,
        archetype: 'INDEX_OPTIONS_PROTECTIVE_COLLAR',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Protective collar locking in a downside floor with a long Put, paid for by selling an OTM Call.`,
      },
      market: {
        exchange: usOptionExchange(slots.symbol),
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '1d',
        base_timeframe: slots.candle_interval || '1d',
        square_off_time: slotIsUs(slots) && !slots.square_off_time ? '15:55' : slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['EMA'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'EQUITY', action: 'BUY', lot_multiplier: 1, margin_priority: 1 },
        { leg_id: 'L2', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: slots.put_offset || 200 }, lot_multiplier: 1, margin_priority: 2 },
        { leg_id: 'L3', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: slots.call_offset || 200 }, lot_multiplier: 1, margin_priority: 3 },
      ],
    }),
  },

  OPTIONS_PROTECTIVE_PUT: {
    id: 'OPTIONS_PROTECTIVE_PUT',
    name: 'Protective Put Portfolio Crash Hedge',
    category: 'OPTIONS_BUYING',
    markets: ['NFO', 'BFO', 'CBOE'],
    archetype: 'INDEX_OPTIONS_PROTECTIVE_PUT',
    description: 'Buys out-of-the-money Put options to establish an ironclad downside floor for stock or ETF holdings during market drawdowns.',
    executionHandler: 'OPTION_BUYING',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'NIFTY50',
      short_put_offset: 200,
      target_profit_pct: 100,
      stop_loss_pct: 50,
      position_size_lots: 1,
      candle_interval: '1d',
      square_off_time: '15:15',
    },
    legs: [
      { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: 200 }, lot_multiplier: 1, margin_priority: 1 },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Protective Put Hedge`,
        archetype: 'INDEX_OPTIONS_PROTECTIVE_PUT',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Protective Put crash hedge on ${slots.symbol || 'NIFTY50'}.`,
        direction: 'BEARISH',
      },
      direction: 'BEARISH',
      allowed_sides: ['PE'],
      market: {
        exchange: usOptionExchange(slots.symbol),
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '1d',
        base_timeframe: slots.candle_interval || '1d',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['EMA', 'SUPERTREND'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: slots.short_put_offset || 200 }, lot_multiplier: 1, margin_priority: 1 },
      ],
    }),
  },

  FUTURES_BASIS_CARRY: {
    id: 'FUTURES_BASIS_CARRY',
    name: 'Cash & Carry Basis Arbitrage',
    category: 'ARBITRAGE',
    markets: ['NSE', 'NFO', 'CME'],
    archetype: 'FUTURES_BASIS_CARRY',
    description: 'Buys cash shares and simultaneously shorts corresponding futures to capture risk-free basis carry yield until expiry settlement.',
    executionHandler: 'PAIRS_ARB',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'NIFTY50',
      target_profit_pct: 8.0,
      stop_loss_pct: 2.0,
      candle_interval: '1d',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Cash-Futures Basis Carry`,
        archetype: 'FUTURES_BASIS_CARRY',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Delta-neutral cash-and-carry basis arbitrage harvesting futures premium over cash equity.`,
      },
      market: {
        exchange: 'NFO',
        asset_class: 'EQUITY_FUTURES',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '1d',
        base_timeframe: slots.candle_interval || '1d',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['BASIS_SPREAD'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
    }),
  },

  FUTURES_PORTFOLIO_HEDGE: {
    id: 'FUTURES_PORTFOLIO_HEDGE',
    name: 'Portfolio Beta Hedge (Index Futures Short)',
    category: 'FUTURES_TREND',
    markets: ['NFO', 'CME'],
    archetype: 'FUTURES_PORTFOLIO_HEDGE',
    description: 'Shorts beta-weighted index futures when the index drops below key moving averages to eliminate equity portfolio drawdowns.',
    executionHandler: 'SUPERTREND',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'NIFTY50',
      target_profit_pct: 8.0,
      stop_loss_pct: 2.5,
      candle_interval: '15m',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Futures Beta Hedge`,
        archetype: 'FUTURES_PORTFOLIO_HEDGE',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Beta-weighted index futures short hedge to insulate equity portfolios against market crashes.`,
        direction: 'BEARISH',
      },
      direction: 'BEARISH',
      market: {
        exchange: getUsInstrument(String(slots.symbol || ''))?.venue || 'NFO',
        asset_class: 'INDEX_FUTURES',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        square_off_time: slotIsUs(slots) && !slots.square_off_time ? '15:55' : slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['EMA', 'SUPERTREND'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
    }),
  },

  FUTURES_CALENDAR_ROLL: {
    id: 'FUTURES_CALENDAR_ROLL',
    name: 'Futures Calendar Roll Spread',
    category: 'FUTURES_TREND',
    markets: ['NFO'],
    archetype: 'FUTURES_CALENDAR_ROLL',
    description: 'Long front-month contract and short next-month contract to capture roll yield and term structure contango/backwardation.',
    executionHandler: 'SUPERTREND',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'NIFTY50',
      target_profit_pct: 5.0,
      stop_loss_pct: 2.0,
      candle_interval: '1d',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Futures Calendar Roll`,
        archetype: 'FUTURES_CALENDAR_ROLL',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Intracommodity / index calendar roll spread monetizing futures term structure.`,
      },
      market: {
        exchange: 'NFO',
        asset_class: 'INDEX_FUTURES',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '1d',
        base_timeframe: slots.candle_interval || '1d',
        square_off_time: slotIsUs(slots) && !slots.square_off_time ? '15:55' : slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['EMA'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
    }),
  },

  FUTURES_COVERED_COMBO: {
    id: 'FUTURES_COVERED_COMBO',
    name: 'Covered Futures (Long Future + Short Call)',
    category: 'FUTURES_TREND',
    markets: ['NFO', 'CBOE'],
    archetype: 'FUTURES_COVERED_COMBO',
    description: 'Combines long index futures with selling weekly out-of-the-money Calls to generate consistent income with defined upside.',
    executionHandler: 'CREDIT_SPREAD',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'NIFTY50',
      short_call_offset: 200,
      target_profit_pct: 60,
      stop_loss_pct: 35,
      position_size_lots: 1,
      candle_interval: '15m',
      square_off_time: '15:15',
    },
    legs: [
      { leg_id: 'L1', instrument_type: 'FUTURES', action: 'BUY', strike_selection: { mode: 'ATM' }, lot_multiplier: 1, margin_priority: 1 },
      { leg_id: 'L2', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 200 }, lot_multiplier: 1, margin_priority: 2 },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'NIFTY50'} Covered Futures Combo`,
        archetype: 'FUTURES_COVERED_COMBO',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Long future paired with short OTM Call for systematic income. Local backtesting of this mixed futures/option structure is unavailable.`,
        direction: 'BULLISH',
      },
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'FUTURES', action: 'BUY', lot_multiplier: 1, margin_priority: 1 },
        { leg_id: 'L2', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: slots.short_call_offset || 200 }, lot_multiplier: 1, margin_priority: 2 },
      ],
      direction: 'BULLISH',
      allowed_sides: ['CE'],
      market: {
        exchange: 'NFO',
        asset_class: 'INDEX_FUTURES',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '15m',
        base_timeframe: slots.candle_interval || '15m',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['EMA', 'VWAP'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
    }),
  },

  EQUITY_VCP_BREAKOUT: {
    id: 'EQUITY_VCP_BREAKOUT',
    name: 'Volatility Contraction Pattern (VCP) Breakout',
    category: 'EQUITY_SCANNER',
    markets: ['NSE', 'BSE', 'NYSE', 'NASDAQ'],
    archetype: 'EQUITY_VCP_BREAKOUT',
    description: 'Scans for stocks consolidating with progressively narrower price contractions and dry volume, buying the stage-2 pivot breakout.',
    executionHandler: 'UNIVERSE_SCANNER',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'RELIANCE',
      target_profit_pct: 15.0,
      stop_loss_pct: 4.0,
      candle_interval: '1d',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'RELIANCE'} Minervini VCP Breakout`,
        archetype: 'EQUITY_VCP_BREAKOUT',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Stage-2 Volatility Contraction Pattern pivot breakout on ${slots.symbol || 'RELIANCE'}.`,
        direction: 'BULLISH',
      },
      direction: 'BULLISH',
      market: {
        exchange: 'NSE',
        asset_class: 'EQUITY_CASH',
        symbols: [slots.symbol || 'RELIANCE'],
        symbol: slots.symbol || 'RELIANCE',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '1d',
        base_timeframe: slots.candle_interval || '1d',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['BOLLINGER', 'EMA', 'VWAP'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
    }),
  },

  EQUITY_52W_HIGH_BREAKOUT: {
    id: 'EQUITY_52W_HIGH_BREAKOUT',
    name: '52-Week High Relative Strength Breakout',
    category: 'EQUITY_SCANNER',
    markets: ['NSE', 'NYSE', 'NASDAQ'],
    archetype: 'EQUITY_52W_HIGH_BREAKOUT',
    description: 'Buys stocks printing new 52-week highs with top-decile Mansfield relative strength vs benchmark index.',
    executionHandler: 'UNIVERSE_SCANNER',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'TCS',
      target_profit_pct: 20.0,
      stop_loss_pct: 5.0,
      candle_interval: '1d',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'TCS'} 52-Week High Breakout`,
        archetype: 'EQUITY_52W_HIGH_BREAKOUT',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `New 52-week high breakout with top-tier relative strength vs Nifty index.`,
        direction: 'BULLISH',
      },
      direction: 'BULLISH',
      market: {
        exchange: 'NSE',
        asset_class: 'EQUITY_CASH',
        symbols: [slots.symbol || 'TCS'],
        symbol: slots.symbol || 'TCS',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '1d',
        base_timeframe: slots.candle_interval || '1d',
        square_off_time: slotIsUs(slots) && !slots.square_off_time ? '15:55' : slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['EMA'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
    }),
  },

  EQUITY_OPEN_HIGH_LOW: {
    id: 'EQUITY_OPEN_HIGH_LOW',
    name: 'Open High Low (OHL) Intraday Momentum',
    category: 'EQUITY_SCANNER',
    markets: ['NSE', 'NYSE'],
    archetype: 'EQUITY_OPEN_HIGH_LOW',
    description: 'Enters long when Open = Low on the 9:15 candle with sector confirmation, or short when Open = High.',
    executionHandler: 'ORB',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'TATAMOTORS',
      target_profit_pct: 3.0,
      stop_loss_pct: 1.0,
      candle_interval: '5m',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'TATAMOTORS'} OHL Intraday Momentum`,
        archetype: 'EQUITY_OPEN_HIGH_LOW',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Open = Low long and Open = High short intraday momentum strategy.`,
      },
      market: {
        exchange: 'NSE',
        asset_class: 'EQUITY_CASH',
        symbols: [slots.symbol || 'TATAMOTORS'],
        symbol: slots.symbol || 'TATAMOTORS',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '5m',
        base_timeframe: slots.candle_interval || '5m',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['VWAP'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
    }),
  },

  EQUITY_VWAP_MEAN_REVERSION: {
    id: 'EQUITY_VWAP_MEAN_REVERSION',
    name: 'VWAP 2-SD Mean Reversion Fader',
    category: 'EQUITY_SCANNER',
    markets: ['NSE', 'NYSE', 'NASDAQ'],
    archetype: 'EQUITY_VWAP_MEAN_REVERSION',
    description: 'Fades extreme 2-standard-deviation intraday stretches away from VWAP, taking profit as price reverts back to equilibrium.',
    executionHandler: 'VWAP_PULLBACK',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'INFY',
      target_profit_pct: 2.0,
      stop_loss_pct: 1.0,
      candle_interval: '5m',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'INFY'} VWAP 2-SD Mean Reversion`,
        archetype: 'EQUITY_VWAP_MEAN_REVERSION',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Fades overextended moves away from VWAP back to fair value.`,
      },
      market: {
        exchange: 'NSE',
        asset_class: 'EQUITY_CASH',
        symbols: [slots.symbol || 'INFY'],
        symbol: slots.symbol || 'INFY',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '5m',
        base_timeframe: slots.candle_interval || '5m',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['VWAP', 'BOLLINGER'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:15',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
    }),
  },

  EQUITY_RSI2_PULLBACK: {
    id: 'EQUITY_RSI2_PULLBACK',
    name: 'Connors RSI(2) Dip Buyer',
    category: 'INDICATOR_BASED',
    markets: ['NSE', 'NYSE', 'NASDAQ'],
    archetype: 'EQUITY_RSI2_PULLBACK',
    description: 'Buys short-term oversold pullbacks (RSI(2) < 10) in stocks trading strictly above their 200-day moving average.',
    executionHandler: 'RSI',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'HDFCBANK',
      target_profit_pct: 4.0,
      stop_loss_pct: 2.0,
      candle_interval: '1d',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'HDFCBANK'} Connors RSI(2) Dip Buyer`,
        archetype: 'EQUITY_RSI2_PULLBACK',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Buys steep short-term pullbacks (RSI(2) < 10) in secular stage-2 uptrends.`,
        direction: 'BULLISH',
      },
      direction: 'BULLISH',
      market: {
        exchange: 'NSE',
        asset_class: 'EQUITY_CASH',
        symbols: [slots.symbol || 'HDFCBANK'],
        symbol: slots.symbol || 'HDFCBANK',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '1d',
        base_timeframe: slots.candle_interval || '1d',
        square_off_time: slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['RSI', 'EMA'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
    }),
  },

  ETF_SECTOR_ROTATION: {
    id: 'ETF_SECTOR_ROTATION',
    name: 'Systematic Sector Rotation & Dual Momentum',
    category: 'EQUITY_SCANNER',
    markets: ['NSE', 'BSE', 'NYSE', 'NASDAQ'],
    archetype: 'ETF_SECTOR_ROTATION',
    description: 'Monthly rebalance into the top 3 performing sector ETFs with positive absolute and relative momentum.',
    executionHandler: 'UNIVERSE_SCANNER',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'NIFTY50',
      target_profit_pct: 15.0,
      stop_loss_pct: 5.0,
      candle_interval: '1d',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: 'Systematic Sector Dual Momentum Rotation',
        archetype: 'ETF_SECTOR_ROTATION',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Rotates capital into leading sectors based on 3-month and 6-month momentum metrics.`,
        direction: 'BULLISH',
      },
      direction: 'BULLISH',
      market: {
        exchange: 'NSE',
        asset_class: 'ETF_ROTATION',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '1d',
        base_timeframe: slots.candle_interval || '1d',
        square_off_time: slotIsUs(slots) && !slots.square_off_time ? '15:55' : slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['EMA'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
    }),
  },

  ETF_ALL_WEATHER_PARITY: {
    id: 'ETF_ALL_WEATHER_PARITY',
    name: 'All-Weather Risk Parity Systematic Allocation',
    category: 'EQUITY_SCANNER',
    markets: ['NSE', 'NYSE'],
    archetype: 'ETF_ALL_WEATHER_PARITY',
    description: 'Risk-balanced asset allocation across Equities, Long-Term Bonds, Gold, and Commodities to weather any macroeconomic regime.',
    executionHandler: 'UNIVERSE_SCANNER',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'NIFTY50',
      target_profit_pct: 12.0,
      stop_loss_pct: 4.0,
      candle_interval: '1d',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => ({
      meta: {
        name: 'All-Weather Risk Parity Portfolio',
        archetype: 'ETF_ALL_WEATHER_PARITY',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Ray Dalio style risk-parity balanced allocation across uncorrelated asset classes.`,
        direction: 'BULLISH',
      },
      direction: 'BULLISH',
      market: {
        exchange: 'NSE',
        asset_class: 'ETF_ROTATION',
        symbols: [slots.symbol || 'NIFTY50'],
        symbol: slots.symbol || 'NIFTY50',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '1d',
        base_timeframe: slots.candle_interval || '1d',
        square_off_time: slotIsUs(slots) && !slots.square_off_time ? '15:55' : slots.square_off_time || '15:15',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['EMA'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
    }),
  },

  US_0DTE_IRON_CONDOR: {
    id: 'US_0DTE_IRON_CONDOR',
    name: 'US SPX/SPY 0DTE Iron Condor',
    category: 'US_MARKET',
    markets: ['CBOE'],
    archetype: 'US_0DTE_IRON_CONDOR',
    description: 'Sells same-day expiration 0DTE Call and Put spreads on SPX/SPY at 10:00 EST with 20-delta short strikes to harvest rapid intra-day theta.',
    executionHandler: 'CREDIT_SPREAD',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'SPY',
      entry_time: '10:00',
      wing_width: 5,
      target_profit_pct: 50,
      stop_loss_pct: 75,
      position_size_lots: 1,
      candle_interval: '5m',
      square_off_time: '15:55',
    },
    legs: [
      { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: 10 }, margin_priority: 1 },
      { leg_id: 'L2', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: 10 }, margin_priority: 1 },
      { leg_id: 'L3', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 5 }, margin_priority: 2 },
      { leg_id: 'L4', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 5 }, margin_priority: 2 },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'SPY'} 0DTE Iron Condor`,
        archetype: 'US_0DTE_IRON_CONDOR',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `0DTE systematic Iron Condor harvesting accelerated afternoon time decay on ${slots.symbol || 'SPY'}.`,
      },
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: (slots.short_put_offset || 5) + (slots.wing_width || 5) }, lot_multiplier: 1, margin_priority: 1 },
        { leg_id: 'L2', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: (slots.short_call_offset || 5) + (slots.wing_width || 5) }, lot_multiplier: 1, margin_priority: 1 },
        { leg_id: 'L3', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: slots.short_put_offset || 5 }, lot_multiplier: 1, margin_priority: 2 },
        { leg_id: 'L4', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: slots.short_call_offset || 5 }, lot_multiplier: 1, margin_priority: 2 },
      ],
      market: {
        exchange: 'CBOE',
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'SPY'],
        symbol: slots.symbol || 'SPY',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '5m',
        base_timeframe: slots.candle_interval || '5m',
        entry_time: slots.entry_time || undefined,
        square_off_time: slots.square_off_time || '15:55',
        dte_target: slots.dte_target ?? 0,
      },
      entry_condition: {
        type: slots.entry_time ? 'SCHEDULED_TIME' : 'INDICATOR_TRIGGER',
        time: slots.entry_time || undefined,
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        square_off_time: slots.square_off_time || '15:55',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
    }),
  },

  US_IRON_CONDOR: {
    id: 'US_IRON_CONDOR',
    name: 'US Equity/Index Iron Condor (Weekly/Monthly)',
    category: 'US_MARKET',
    markets: ['CBOE', 'NYSE', 'NASDAQ'],
    archetype: 'US_IRON_CONDOR',
    description: 'Systematic 4-leg defined-risk Iron Condor for US indices and equities (SPY, QQQ, IWM, AAPL) utilizing weekly or monthly expirations (30-45 DTE) to harvest volatility risk premium.',
    executionHandler: 'CREDIT_SPREAD',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'SPY',
      entry_time: '10:00',
      short_put_offset: 10,
      put_wing_width: 5,
      short_call_offset: 10,
      call_wing_width: 5,
      target_profit_pct: 50,
      stop_loss_pct: 100,
      position_size_lots: 1,
      candle_interval: '1d',
      square_off_time: '15:55',
      dte_target: 30,
    },
    legs: [
      { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: 15 }, margin_priority: 1 },
      { leg_id: 'L2', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: 15 }, margin_priority: 1 },
      { leg_id: 'L3', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 10 }, margin_priority: 2 },
      { leg_id: 'L4', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 10 }, margin_priority: 2 },
    ],
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'SPY'} Weekly/Monthly Iron Condor`,
        archetype: 'US_IRON_CONDOR',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Systematic multi-week Iron Condor credit spread on ${slots.symbol || 'SPY'} with defined wings and 15:55 EST session management.`,
      },
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: (slots.short_put_offset || 10) + (slots.put_wing_width || 5) }, lot_multiplier: 1, margin_priority: 1 },
        { leg_id: 'L2', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: (slots.short_call_offset || 10) + (slots.call_wing_width || 5) }, lot_multiplier: 1, margin_priority: 1 },
        { leg_id: 'L3', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: slots.short_put_offset || 10 }, lot_multiplier: 1, margin_priority: 2 },
        { leg_id: 'L4', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: slots.short_call_offset || 10 }, lot_multiplier: 1, margin_priority: 2 },
      ],
      market: {
        exchange: 'CBOE',
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'SPY'],
        symbol: slots.symbol || 'SPY',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '1d',
        base_timeframe: slots.candle_interval || '1d',
        entry_time: slots.entry_time || undefined,
        square_off_time: slots.square_off_time || '15:55',
        dte_target: slots.dte_target ?? 30,
      },
      entry_condition: {
        type: slots.entry_time ? 'SCHEDULED_TIME' : 'INDICATOR_TRIGGER',
        time: slots.entry_time || undefined,
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? 50,
        stop_loss_pct: slots.stop_loss_pct ?? 100,
        square_off_time: slots.square_off_time || '15:55',
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? 100,
        take_profit_pct: slots.target_profit_pct ?? 50,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? 100 },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? 50 },
        position_size_lots: slots.position_size_lots || 1,
      },
    }),
  },

  US_WHEEL_STRATEGY: {
    id: 'US_WHEEL_STRATEGY',
    name: 'The Systematic Options Wheel (CSP to Covered Call)',
    category: 'US_MARKET',
    markets: ['CBOE', 'NYSE', 'NASDAQ'],
    archetype: 'US_WHEEL_STRATEGY',
    description: 'Sells cash-secured Puts on high-quality US blue-chips; if assigned, sells 30-Delta Covered Calls until shares are called away.',
    executionHandler: 'CREDIT_SPREAD',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'AAPL',
      target_profit_pct: 75,
      stop_loss_pct: 100,
      candle_interval: '1d',
      square_off_time: '15:55',
    },
    generateSpec: (slots) => ({
      meta: {
        name: `${slots.symbol || 'AAPL'} Options Wheel Engine`,
        archetype: 'US_WHEEL_STRATEGY',
        version: '1.0.0',
        author: 'Crucible Blueprint Engine',
        description: `Systematic Wheel strategy rotating cash-secured Puts into covered Calls on ${slots.symbol || 'AAPL'}.`,
        direction: 'BULLISH',
      },
      direction: 'BULLISH',
      market: {
        exchange: 'CBOE',
        asset_class: 'INDEX_OPTIONS',
        symbols: [slots.symbol || 'AAPL'],
        symbol: slots.symbol || 'AAPL',
      },
      timeframe: {
        candle_interval: slots.candle_interval || '1d',
        base_timeframe: slots.candle_interval || '1d',
        square_off_time: slots.square_off_time || '15:55',
      },
      entry_condition: {
        type: 'INDICATOR_TRIGGER',
        indicators: ['EMA', 'RSI'],
      },
      exit_condition: {
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
      },
      risk_management: {
        stop_loss_pct: slots.stop_loss_pct ?? undefined,
        take_profit_pct: slots.target_profit_pct ?? undefined,
        stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
        target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
        position_size_lots: slots.position_size_lots || 1,
      },
    }),
  },

  PRICE_ACTION_FIBONACCI_PULLBACK: {
    id: 'PRICE_ACTION_FIBONACCI_PULLBACK',
    name: 'Fibonacci Retracement & Pullback System',
    category: 'INDICATOR_BASED',
    markets: ['NSE', 'BSE', 'NYSE', 'NASDAQ'],
    archetype: 'CUSTOM',
    description: 'Systematic Fibonacci retracement pullback targeting key ratio levels (38.2%, 50%, 61.8%) aligned with underlying trend confirmation.',
    executionHandler: 'FIBONACCI_PULLBACK',
    requiredSlots: ['symbol'],
    defaultSlots: {
      symbol: 'NIFTY50',
      fib_level: 61.8,
      candle_interval: '5m',
      square_off_time: '15:15',
    },
    generateSpec: (slots) => {
      const sym = slots.symbol || 'NIFTY50';
      const isUs = sym.startsWith('US:') || ['SPY', 'QQQ', 'AAPL', 'NVDA', 'TSLA'].includes(sym.toUpperCase());
      const isIndex = ['NIFTY50', 'NIFTY', 'BANKNIFTY', 'FINNIFTY', 'SENSEX', 'BANKEX', 'MIDCPNIFTY'].includes(sym.toUpperCase());
      const isShort = slots.direction === 'SELL' || slots.direction === 'SHORT' || /short|sell|bearish/i.test(String(slots.direction || ''));
      const dirAction = isShort ? 'SELL' : 'BUY';
      const assetClass = isIndex ? 'FUTURES' : (isUs ? 'EQUITY' : 'EQUITY');
      const exchange = isUs ? 'NASDAQ' : (isIndex ? (sym === 'SENSEX' || sym === 'BANKEX' ? 'BFO' : 'NFO') : 'NSE');
      const fibRatio = slots.fib_level || 61.8;
      const interval = slots.candle_interval || '5m';
      const namedEma = Number(slots.trend_ema);
      const hasTrendEma = Number.isFinite(namedEma) && namedEma > 0;
      const indicators = hasTrendEma ? ['FIBONACCI', 'EMA'] : ['FIBONACCI'];
      const conditions: any[] = [
        {
          indicator: 'PRICE',
          params: {},
          field: 'value',
          operator: 'PULLBACK_TOUCH',
          compare_to: { indicator: 'FIBONACCI', params: { ratio: fibRatio }, field: 'value' },
        },
      ];
      if (hasTrendEma) {
        conditions.unshift({
          indicator: 'PRICE',
          params: {},
          field: 'value',
          operator: dirAction === 'SELL' ? 'LESS_THAN' : 'GREATER_THAN',
          compare_to: { indicator: 'EMA', params: { period: namedEma }, field: 'value' },
        });
      }

      return {
        meta: {
          name: `${sym} ${fibRatio}% Fibonacci Pullback Strategy`,
          archetype: 'CUSTOM',
          version: '1.0.0',
          author: 'Crucible Blueprint Engine',
          description: `Systematic Fibonacci retracement pullback on ${sym} (${interval}). Enters ${dirAction === 'SELL' ? 'SHORT' : 'LONG'} when price pulls back to the ${fibRatio}% ratio.`,
          direction: dirAction === 'SELL' ? 'BEARISH' : 'BULLISH',
        },
        direction: dirAction === 'SELL' ? 'BEARISH' : 'BULLISH',
        market: {
          exchange,
          asset_class: assetClass,
          symbols: [sym],
          symbol: sym,
        },
        timeframe: {
          candle_interval: interval,
          base_timeframe: interval,
          square_off_time: slots.square_off_time || (isUs ? '15:55' : '15:15'),
        },
        indicators: indicators.map((name) => (
          name === 'FIBONACCI'
            ? { id: 'fib', name: 'FIBONACCI', params: { ratio: fibRatio } }
            : { id: `ema_${namedEma}`, name: 'EMA', params: { period: namedEma } }
        )),
        entry_condition: {
          type: 'INDICATOR_TRIGGER',
          indicators,
          rules: [
            `Identify most recent swing high and swing low anchors`,
            `Calculate ${fibRatio}% Fibonacci retracement level`,
            ...(hasTrendEma ? [`Confirm trend with ${namedEma}-period EMA`] : []),
            `Enter ${dirAction === 'SELL' ? 'SHORT' : 'LONG'} when price reaches ${fibRatio}% retracement`,
          ],
        },
        entry_conditions: [{ logic: 'AND', conditions }],
        exit_condition: {
          stop_loss_pct: slots.stop_loss_pct ?? undefined,
          take_profit_pct: slots.target_profit_pct ?? undefined,
          square_off_time: slots.square_off_time || (isUs ? '15:55' : '15:15'),
          rules: [
            `Stop Loss: Placed ${dirAction === 'SELL' ? 'above recent swing high' : 'below recent swing low'}`,
            `Target: next Fibonacci extension (78.6% / 100%)`,
            `Intraday square-off at ${slots.square_off_time || (isUs ? '15:55' : '15:15')}`,
          ],
        },
        execution_legs: [
          {
            leg_id: 'L1',
            instrument_type: assetClass === 'FUTURES' ? 'FUTURES' : 'EQUITY',
            action: dirAction,
            order_type: 'MARKET',
            lot_multiplier: slots.lots || 1,
            margin_sequence_priority: 1,
          },
        ],
        risk_management: {
          stop_loss_pct: slots.stop_loss_pct ?? undefined,
          take_profit_pct: slots.target_profit_pct ?? undefined,
          stop_loss: { mode: 'PERCENTAGE', value: slots.stop_loss_pct ?? undefined },
          target_profit: { mode: 'PERCENTAGE', value: slots.target_profit_pct ?? undefined },
          position_size_lots: slots.lots || 1,
        },
      };
    },
  },
};

/**
 * Returns all registered blueprint IDs
 */
export function getAllBlueprintIds(): string[] {
  return Object.keys(BLUEPRINT_REGISTRY);
}

/**
 * Retrieve blueprint by ID
 */
export function getBlueprintById(id: string): StrategyBlueprint | null {
  return BLUEPRINT_REGISTRY[id] || null;
}

