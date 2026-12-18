/**
 * Crucible Master Strategy Schema — Zod
 *
 * Universal envelope for all Indian market strategy archetypes.
 * Mirrors the Pydantic v2 schema in services/backtest-runner/schemas/master_schema.py
 *
 * Indian Market Rules Encoded:
 *   - Margin sequencing: BUY legs Priority 1, SELL legs Priority 2 (wing-relief)
 *   - SEBI single weekly: Only NIFTY (NSE) and SENSEX (BSE) have weekly expiries
 *   - Current lot sizes: NIFTY=65, BANKNIFTY=30, FINNIFTY=65, SENSEX=20
 */

import { z } from "zod";

// ═══════════════════════════════════════════════════════════════════════════════
// Constants
// ═══════════════════════════════════════════════════════════════════════════════

export const DEFAULT_LOT_SIZES: Record<string, number> = {
  NIFTY: 65,
  NIFTY50: 65,
  BANKNIFTY: 30,
  FINNIFTY: 65,
  MIDCPNIFTY: 120,
  SENSEX: 20,
  BANKEX: 30,
  // NSE Equities standard F&O lot sizes
  RELIANCE: 250,
  HDFCBANK: 550,
  ICICIBANK: 700,
  TCS: 175,
  INFY: 400,
  SBIN: 750,
  TATAMOTORS: 575,
  BAJFINANCE: 125,
  // Crypto default unit sizes (1.0 = 1 full coin / contract)
  BTCUSDT: 1,
  ETHUSDT: 1,
  SOLUSDT: 1,
  // US Equities & ETFs (1 share cash equity)
  SPY: 1,
  QQQ: 1,
  IWM: 1,
  DIA: 1,
  NVDA: 1,
  AAPL: 1,
  MSFT: 1,
  AMZN: 1,
  META: 1,
  TSLA: 1,
  GOOGL: 1,
  GLD: 1,
  USO: 1,
  UNG: 1,
  TLT: 1,
  // US single-name equities (fallback via DEFAULT_LOT_SIZES[s] || 1)
  COIN: 1,
  AMD: 1,
  NFLX: 1,
  INTC: 1,
  BABA: 1,
  DIS: 1,
  JPM: 1,
  V: 1,
  CRM: 1,
  ADBE: 1,
};

/** SEBI mandate: only these symbols have weekly index option expiries */
export const WEEKLY_EXPIRY_SYMBOLS = new Set(["NIFTY", "NIFTY50", "SENSEX"]);

/** Symbols restricted to monthly expiries only */
export const MONTHLY_ONLY_SYMBOLS = new Set(["BANKNIFTY", "FINNIFTY", "MIDCPNIFTY"]);

/**
 * Point-in-Time (PIT) Index Derivative Lot Size Schedule (2020–2026).
 * Encodes exchange statutory lot cutoffs so multi-year backtests match historical contract sizes.
 */
export interface HistoricalLotRule {
  effectiveUntil: string; // ISO date 'YYYY-MM-DD' (inclusive)
  lotSize: number;
}

export const HISTORICAL_INDEX_LOT_SCHEDULE: Record<string, HistoricalLotRule[]> = {
  NIFTY: [
    { effectiveUntil: '2021-06-30', lotSize: 75 },  // Inception to June 2021
    { effectiveUntil: '2024-04-25', lotSize: 50 },  // July 2021 to April 2024
    { effectiveUntil: '2024-11-19', lotSize: 25 },  // April 2024 to Nov 19, 2024
    { effectiveUntil: '2025-06-30', lotSize: 75 },  // Nov 20, 2024 to mid-2025
    { effectiveUntil: '9999-12-31', lotSize: 65 },  // 2025/2026 standardized lot size
  ],
  BANKNIFTY: [
    { effectiveUntil: '2023-06-30', lotSize: 25 },  // Up to June 2023
    { effectiveUntil: '2024-11-19', lotSize: 15 },  // July 2023 to Nov 19, 2024
    { effectiveUntil: '9999-12-31', lotSize: 30 },  // Nov 20, 2024 onwards
  ],
  FINNIFTY: [
    { effectiveUntil: '2023-06-30', lotSize: 40 },  // Inception to June 2023
    { effectiveUntil: '2024-11-19', lotSize: 25 },  // July 2023 to Nov 19, 2024
    { effectiveUntil: '9999-12-31', lotSize: 65 },  // Nov 20, 2024 onwards
  ],
  MIDCPNIFTY: [
    { effectiveUntil: '2023-06-30', lotSize: 75 },  // Up to June 2023
    { effectiveUntil: '2024-11-19', lotSize: 50 },  // July 2023 to Nov 19, 2024
    { effectiveUntil: '9999-12-31', lotSize: 120 }, // Nov 20, 2024 onwards
  ],
  SENSEX: [
    { effectiveUntil: '2024-11-19', lotSize: 10 },  // May 2023 to Nov 19, 2024
    { effectiveUntil: '9999-12-31', lotSize: 20 },  // Nov 20, 2024 onwards
  ],
  BANKEX: [
    { effectiveUntil: '2024-11-19', lotSize: 15 },  // Up to Nov 19, 2024
    { effectiveUntil: '9999-12-31', lotSize: 30 },  // Nov 20, 2024 onwards
  ],
};

/**
 * Point-in-Time (PIT) Lot Size Resolver.
 * Resolves the exact statutory lot size active on trade_date to prevent multi-year backtest skew.
 */
export function getHistoricalLotSize(rawSymbol: string, tradeDate?: string | Date | null): number {
  if (!rawSymbol) return 1;
  const s = String(rawSymbol).toUpperCase().replace(/^(NSE|BSE|NFO|BFO):/, '').trim();
  const baseSym = s.replace(/50$/, '');

  const CANDIDATES = ['BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY', 'BANKEX', 'SENSEX', 'NIFTY'];
  const scheduleKey = CANDIDATES.find((k) => baseSym === k || baseSym.startsWith(k) || baseSym.includes(k));

  if (scheduleKey) {
    if (!tradeDate) {
      return DEFAULT_LOT_SIZES[scheduleKey] || 65;
    }
    const dStr = typeof tradeDate === 'string'
      ? tradeDate.slice(0, 10)
      : tradeDate.toISOString().slice(0, 10);

    const rules = HISTORICAL_INDEX_LOT_SCHEDULE[scheduleKey];
    for (const rule of rules) {
      if (dStr <= rule.effectiveUntil) {
        return rule.lotSize;
      }
    }
    return DEFAULT_LOT_SIZES[scheduleKey] || 65;
  }

  return DEFAULT_LOT_SIZES[s] || 1;
}

/** Canonical Indian Spot Index Symbols (Non-Tradable directly in Cash Equity) */
export const INDEX_SYMBOLS = new Set([
  "NIFTY", "NIFTY50", "BANKNIFTY", "FINNIFTY", "MIDCPNIFTY", "SENSEX", "BANKEX", "NIFTYNXT50"
]);

export function isIndexSymbol(rawSymbol: string): boolean {
  if (!rawSymbol) return false;
  const s = String(rawSymbol).toUpperCase().replace(/^(NSE|BSE|NFO|BFO):/, "").trim();
  return INDEX_SYMBOLS.has(s) || /^(NIFTY|BANKNIFTY|FINNIFTY|MIDCPNIFTY|SENSEX|BANKEX)(50)?$/i.test(s);
}

export function isCommoditySymbol(_rawSymbol: string): boolean {
  // Crucible strictly trades Equities, Indices, US Markets, and Global Assets (no MCX Commodities)
  return false;
}

export function isCryptoSymbol(rawSymbol: string): boolean {
  if (!rawSymbol) return false;
  const s = String(rawSymbol).toUpperCase().replace(/^(BINANCE|DELTA|BYBIT|COINDCX):/, "").trim();
  return ["BTC", "ETH", "SOL", "BNB", "XRP", "DOGE", "ADA"].some(k => s.includes(k)) || s.includes("/USDT") || s.includes("USDT");
}

// ═══════════════════════════════════════════════════════════════════════════════
// Enums
// ═══════════════════════════════════════════════════════════════════════════════

export const ExchangeEnum = z.enum(["NSE", "BSE", "NFO", "BFO", "NASDAQ", "NYSE_ARCA", "NYSE", "NYSE_AMERICAN", "BATS", "CME", "OPRA"]);
export const AssetClassEnum = z.enum(["EQUITY", "INDEX_OPTIONS", "EQUITY_OPTIONS", "FUTURES", "INDEX_FUTURES"]);
export const CandleIntervalEnum = z.enum(["1m", "3m", "5m", "15m", "30m", "1h", "1d", "1w"]);
export const IndicatorEnum = z.enum([
  "RSI", "EMA", "SMA", "VWAP", "ADX", "MACD", "SUPERTREND",
  "ATR", "OI_CHANGE", "VOLUME", "CVD", "BOLLINGER", "PRICE", "PCR", "FIBONACCI",
]);
export const OperatorEnum = z.enum([
  "CROSSES_ABOVE", "CROSSES_BELOW", "GREATER_THAN", "LESS_THAN",
  "EQUALS", "BETWEEN", "ABOVE_BY_PCT", "BELOW_BY_PCT", "PULLBACK_TOUCH",
]);
export const InstrumentTypeEnum = z.enum(["EQUITY", "FUTURES", "CE", "PE"]);
export const ActionEnum = z.enum(["BUY", "SELL"]);
export const StrikeModeEnum = z.enum([
  "ATM", "OTM", "ITM", "DELTA_TARGET", "SPOT_DISTANCE_PCT", "FIXED_OFFSET",
]);
export const ExpiryPreferenceEnum = z.enum([
  "CURRENT_WEEKLY", "NEXT_WEEKLY", "CURRENT_MONTHLY", "NEXT_MONTHLY",
]);
export const OrderTypeEnum = z.enum(["MARKET", "LIMIT", "SL", "SL-M"]);
export const ValueModeEnum = z.enum([
  "PERCENTAGE", "POINTS", "RUPEES", "SL_MULTIPLIER", "ATR_MULTIPLE",
]);
export const PositionSizingEnum = z.enum(["FIXED_QTY", "RISK_PERCENTAGE", "KELLY_FRACTION"]);
export const UniverseSourceEnum = z.enum(["NIFTY_50", "NIFTY_200", "NIFTY_500", "FNO", "CUSTOM"]);
export const StrategyArchetypeEnum = z.enum([
  "INDEX_OPTIONS_IRON_CONDOR", "INDEX_OPTIONS_IRON_FLY",
  "INDEX_OPTIONS_BULL_PUT", "INDEX_OPTIONS_BEAR_CALL",
  "INDEX_OPTIONS_BULL_CALL", "INDEX_OPTIONS_BEAR_PUT",
  "INDEX_OPTIONS_JADE_LIZARD", "INDEX_OPTIONS_RATIO_SPREAD",
  "INDEX_OPTIONS_STRADDLE", "INDEX_OPTIONS_STRANGLE",
  "OPTIONS_STRADDLE_STRANGLE", "INDEX_OPTIONS_SPREAD", "INDEX_OPTIONS_DIRECTIONAL",
  "INDEX_OPTIONS_CALENDAR_SPREAD",
  "EQUITY_INTRADAY_SCANNER", "FUTURES_OI_BUILDUP",
  "EQUITY_INTRADAY_ORB", "EQUITY_INTRADAY_SUPERTREND",
  "EQUITY_INTRADAY_VWAP", "EQUITY_INTRADAY_EMA_CROSSOVER",
  "EQUITY_INTRADAY_RSI", "EQUITY_INTRADAY_MACD",
  "FUTURES_OI_LONG_BUILDUP", "FUTURES_OI_SHORT_COVERING",
  "FUTURES_OI_SHORT_BUILDUP", "FUTURES_OI_LONG_UNWINDING",
  "EQUITY_SWING_MTF", "EQUITY_SWING_VCP", "EQUITY_SWING_ATR_TRAIL",
  "CUSTOM",
]);


// ═══════════════════════════════════════════════════════════════════════════════
// Sub-Schemas
// ═══════════════════════════════════════════════════════════════════════════════

export const StrategyMetaSchema = z.object({
  name: z.string().min(1).max(120),
  version: z.string().regex(/^\d+\.\d+\.\d+$/).default("1.0.0"),
  author: z.string().default("anonymous"),
  description: z.string().default(""),
  tags: z.array(z.string()).default([]),
  archetype: StrategyArchetypeEnum.default("CUSTOM"),
});

export const UniverseFilterSchema = z.object({
  source: UniverseSourceEnum,
  mode: z.enum(["UNIVERSE_SCANNER", "STATIC"]).default("STATIC").optional(),
  scan_window_start: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  scan_window_end: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  rank_by: z.string().optional(),
  max_gain_pct: z.number().positive().optional(),
  volume_surge_min: z.number().nonnegative().optional(),
  top_gainers_count: z.number().int().min(1).optional(),
  top_losers_count: z.number().int().min(1).optional(),
});

export const MarketConfigSchema = z.object({
  exchange: ExchangeEnum,
  asset_class: AssetClassEnum,
  symbols: z.array(z.string()).min(1),
  universe_filter: UniverseFilterSchema.optional().nullable(),
});

export const EntryWindowSchema = z.object({
  start_time: z.string().regex(/^\d{2}:\d{2}$/),
  end_time: z.string().regex(/^\d{2}:\d{2}$/),
});

export const TimeframeConfigSchema = z.object({
  candle_interval: CandleIntervalEnum,
  entry_window: EntryWindowSchema.optional(),
  mandatory_square_off: z.string().regex(/^\d{2}:\d{2}$/).nullable().default(null),
  entry_time: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  square_off_time: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  base_timeframe: CandleIntervalEnum.optional(),
  dte_target: z.number().int().nonnegative().optional(),
  dte_days: z.number().nonnegative().optional(),
  expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

// ─── Condition System ─────────────────────────────────────────────────────────

export const IndicatorReferenceSchema = z.object({
  indicator: IndicatorEnum,
  params: z.record(z.string(), z.any()).default({}),
  field: z.string().default("value"),
});

export const ConditionSchema = z.object({
  symbol: z.string().optional(),
  indicator: IndicatorEnum,
  params: z.record(z.string(), z.any()).default({}),
  field: z.string().default("value"),
  operator: OperatorEnum,
  compare_to: z.union([z.number(), z.string(), IndicatorReferenceSchema]),
});

export const ConditionBlockSchema = z.object({
  logic: z.enum(["AND", "OR"]).default("AND"),
  direction: z.enum(["LONG", "SHORT"]).optional(),
  conditions: z.array(ConditionSchema).min(1),
});

// ─── Execution Leg ────────────────────────────────────────────────────────────

export const StrikeSelectionSchema = z.object({
  mode: StrikeModeEnum,
  delta_target: z.number().min(0).max(1).optional(),
  offset_points: z.number().optional(),
  offset_pct: z.number().optional(),
});

/**
 * Single order leg within a multi-leg strategy.
 *
 * MARGIN SEQUENCING (Indian Broker Rule):
 *   BUY legs must be Priority 1 (dispatched first).
 *   SELL legs must be Priority 2 (dispatched after wings are filled).
 *   This reduces margin from ~₹1,25,000 to ~₹35,000–₹45,000 per lot.
 */
export const ExecutionLegSchema = z.object({
  leg_id: z.string().regex(/^L\d+$/),
  instrument_type: InstrumentTypeEnum,
  action: ActionEnum,
  strike_selection: StrikeSelectionSchema.optional(),
  expiry_preference: ExpiryPreferenceEnum.optional(),
  expiry: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), ExpiryPreferenceEnum]).optional(),
  dte_days: z.number().nonnegative().optional(),
  days_to_expiry: z.number().nonnegative().optional(),
  strike: z.number().positive().optional(),
  strike_price: z.number().positive().optional(),
  leg_risk_mechanics: z.record(z.string(), z.any()).optional(),
  lot_multiplier: z.number().int().min(1).default(1),
  lot_size_override: z.number().int().min(1).optional(),
  order_type: OrderTypeEnum.default("MARKET"),
  margin_sequence_priority: z.number().int().min(1).default(1),
});

// ─── Risk Management ─────────────────────────────────────────────────────────

export const TargetStopConfigSchema = z.object({
  mode: ValueModeEnum,
  value: z.number().positive(),
});

export const TrailingSLConfigSchema = z.object({
  mode: ValueModeEnum,
  value: z.number().positive(),
  activation_profit: z.number().nonnegative().optional(),
});

export const DailyLossLimitSchema = z.object({
  mode: z.enum(["PERCENTAGE", "RUPEES"]),
  value: z.number().positive(),
});

export const RiskManagementSchema = z.object({
  target_profit: TargetStopConfigSchema.optional().nullable(),
  stop_loss: TargetStopConfigSchema.optional().nullable(),
  trailing_sl: TrailingSLConfigSchema.optional().nullable(),
  breakeven_lock_threshold_pct: z.number().min(0).max(100).optional(),
  max_daily_loss: DailyLossLimitSchema.optional().nullable(),
  max_trades_per_day: z.number().int().min(1).optional(),
  position_sizing: PositionSizingEnum.default("FIXED_QTY"),
  position_size_value: z.number().positive().default(1.0),
});

export const SupervisorLimitsSchema = z.object({
  max_strategy_drawdown_pct: z.number().positive().max(100).default(15.0),
  auto_kill_switch_drawdown_pct: z.number().positive().max(100).default(25.0),
  max_open_positions: z.number().int().min(1).default(3),
  cooldown_after_sl_minutes: z.number().int().nonnegative().default(5),
});

// ─── Exit Rules (discriminated union) ────────────────────────────────────────

export const ExitRuleTypeEnum = z.enum([
  "BREAKEVEN_LOCK",
  "EARLY_CUT",
  "TIME_DECAY_EXIT",
  "STAGNATION_EXIT",
  "TRAILING_PROFIT_LOCK",
]);

const _exitConditions = z.array(ConditionBlockSchema).default([]);

export const BreakevenLockParamsSchema = z.object({
  trigger_pct: z.number().positive().default(50),
  lock_to: z.enum(["ENTRY", "PEAK"]).default("ENTRY"),
});

export const EarlyCutParamsSchema = z.object({
  min_bars_held: z.number().int().min(1).default(3),
  max_loss_pct: z.number().positive().default(0.5),
});

export const TimeDecayExitParamsSchema = z.object({
  max_bars: z.number().int().min(1).default(20),
  require_loss: z.boolean().default(true),
});

export const StagnationExitParamsSchema = z.object({
  max_bars: z.number().int().min(1).default(20),
  require_loss: z.boolean().default(false),
});

export const TrailingProfitLockParamsSchema = z.object({
  trail_from_pct: z.number().positive().default(1.5),
  lock_pct: z.number().positive().default(0.5),
});

export const ExitRuleSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("BREAKEVEN_LOCK"), params: BreakevenLockParamsSchema.default({ trigger_pct: 50, lock_to: "ENTRY" }), conditions: _exitConditions }),
  z.object({ type: z.literal("EARLY_CUT"), params: EarlyCutParamsSchema.default({ min_bars_held: 3, max_loss_pct: 0.5 }), conditions: _exitConditions }),
  z.object({ type: z.literal("TIME_DECAY_EXIT"), params: TimeDecayExitParamsSchema.default({ max_bars: 20, require_loss: true }), conditions: _exitConditions }),
  z.object({ type: z.literal("STAGNATION_EXIT"), params: StagnationExitParamsSchema.default({ max_bars: 24, require_loss: false }), conditions: _exitConditions }),
  z.object({ type: z.literal("TRAILING_PROFIT_LOCK"), params: TrailingProfitLockParamsSchema.default({ trail_from_pct: 1.5, lock_pct: 0.5 }), conditions: _exitConditions }),
]);

// ═══════════════════════════════════════════════════════════════════════════════
// Master Schema
// ═══════════════════════════════════════════════════════════════════════════════


export const PairConfigSchema = z.object({
  leg_a_symbol: z.string().optional(),
  leg_b_symbol: z.string().optional(),
  hedge_ratio_mode: z.enum(["DYNAMIC_KALMAN", "ROLLING_OLS", "FIXED_RATIO"]).optional(),
  kalman_transition_cov: z.number().optional(),
  kalman_observation_cov: z.number().optional(),
  zscore_lookback: z.number().int().min(10).max(250).optional(),
  entry_zscore: z.number().positive().optional(),
  exit_zscore: z.number().min(0).optional(),
  stop_loss_zscore: z.number().positive().optional(),
  max_half_life_bars: z.number().int().optional(),
  execution_instrument: z.enum(["STOCK_FUTURES", "CASH_EQUITY", "ETF_BASIS"]).optional(),
});

export type PairConfig = z.infer<typeof PairConfigSchema>;

export const StrategyMasterSchema = z
  .object({
    meta: StrategyMetaSchema,
    market: MarketConfigSchema,
    timeframe: TimeframeConfigSchema,
    regime_filters: z.array(ConditionBlockSchema).default([]),
    entry_conditions: z.array(ConditionBlockSchema).default([]),
    exit_conditions: z.array(ConditionBlockSchema).default([]),
    exit_rules: z.array(ExitRuleSchema).default([]),
    execution_legs: z.array(ExecutionLegSchema).default([]),
    risk_management: RiskManagementSchema,
    supervisor_limits: SupervisorLimitsSchema.default({
      max_strategy_drawdown_pct: 15.0,
      auto_kill_switch_drawdown_pct: 25.0,
      max_open_positions: 3,
      cooldown_after_sl_minutes: 5,
    }),

    regime_adaptive: z.boolean().default(false),
    semantic_status: z.enum(["SUPPORTED", "SEMANTICS_UNSUPPORTED"]).optional(),
    // Catalog source identity is retained for draft inspection/certification.
    blueprint_id: z.string().min(1).optional(),
    legacy_blueprint: z.record(z.string(), z.any()).optional(),
    // ── Archetype-specific extension fields (optional) ──────────────────
    // Statistical arbitrage / pairs trading extensions
    pairs_config: PairConfigSchema.optional(),
    // Options spread extensions
    spread_structure: z.record(z.string(), z.any()).optional(),
    wing_relief_sequencing: z.boolean().optional(),
    re_entry_rules: z.record(z.string(), z.any()).optional(),
    strike_recenter_threshold_pct: z.number().optional(),

    // Straddle/strangle extensions
    straddle_width_pct: z.number().optional(),
    initial_adjustment_trigger: z.number().optional(),
    adjustment_strategy: z
      .enum(["ROLL_UNTESTED_SIDE", "ADD_HEDGE", "DO_NOTHING"])
      .optional(),
    dte_mode: z.enum(["0DTE", "1DTE", "WEEKLY", "MONTHLY"]).optional(),

    // Equity intraday extensions
    orb_period_minutes: z.number().int().min(1).optional(),
    breakout_confirmation: z.enum(["CLOSE_ABOVE", "HIGH_ABOVE"]).optional(),
    volume_multiplier_threshold: z.number().optional(),
    scanner_universe: UniverseFilterSchema.optional(),

    // Futures OI extensions
    oi_change_threshold_pct: z.number().optional(),
    price_oi_correlation: z.enum(["POSITIVE", "NEGATIVE"]).optional(),
    buildup_type: z
      .enum(["LONG_BUILDUP", "SHORT_COVERING", "SHORT_BUILDUP", "LONG_UNWINDING"])
      .optional(),

    // Equity swing/MTF extensions
    confirmation_timeframe: CandleIntervalEnum.optional(),
    entry_timeframe: CandleIntervalEnum.optional(),
    vcp_contraction_count: z.number().int().min(1).optional(),
    atr_trailing_multiplier: z.number().positive().optional(),

    // Systematic Portfolio Rebalancing extensions
    config_type: z.string().optional(),
    market_segment: z.string().optional(),
    portfolio_assets: z.array(z.any()).optional(),
    rebalance_cadence: z.string().optional(),
    drift_tolerance_pct: z.number().optional(),
    trend_shield_enabled: z.boolean().optional(),
    macro_trigger: z.record(z.string(), z.any()).optional(),
    in_session_microstructure: z.record(z.string(), z.any()).optional(),
    us_session_microstructure: z.record(z.string(), z.any()).optional(),
  })
  .superRefine((data, ctx) => {
    // ── SEBI Weekly Expiry Enforcement ──────────────────────────────────
    for (const leg of data.execution_legs) {
      if (
        leg.expiry_preference === "CURRENT_WEEKLY" ||
        leg.expiry_preference === "NEXT_WEEKLY"
      ) {
        for (const symbol of data.market.symbols) {
          if (MONTHLY_ONLY_SYMBOLS.has(symbol.toUpperCase())) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `SEBI mandate: ${symbol} does not have weekly expiries. Use CURRENT_MONTHLY or NEXT_MONTHLY.`,
              path: ["execution_legs"],
            });
          }
        }
      }
    }

    // ── Margin Sequencing Validation ────────────────────────────────────
    const buyPriorities = data.execution_legs
      .filter((l) => l.action === "BUY")
      .map((l) => l.margin_sequence_priority);
    const sellPriorities = data.execution_legs
      .filter((l) => l.action === "SELL")
      .map((l) => l.margin_sequence_priority);

    if (buyPriorities.length > 0 && sellPriorities.length > 0) {
      const minSell = Math.min(...sellPriorities);
      const minBuy = Math.min(...buyPriorities);
      if (minSell < minBuy) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Margin sequencing violation: SELL legs must not have lower priority " +
            "than BUY legs. BUY legs must be dispatched first for Indian broker " +
            "margin relief (₹1.25L → ₹35-45K per lot).",
          path: ["execution_legs"],
        });
      }
    }
  });

// ═══════════════════════════════════════════════════════════════════════════════
// Type Exports
// ═══════════════════════════════════════════════════════════════════════════════

export type StrategyMeta = z.infer<typeof StrategyMetaSchema>;
export type MarketConfig = z.infer<typeof MarketConfigSchema>;
export type TimeframeConfig = z.infer<typeof TimeframeConfigSchema>;
export type ConditionBlock = z.infer<typeof ConditionBlockSchema>;
export type Condition = z.infer<typeof ConditionSchema>;
export type ExecutionLeg = z.infer<typeof ExecutionLegSchema>;
export type ExitRule = z.infer<typeof ExitRuleSchema>;
export type ExitRuleType = z.infer<typeof ExitRuleTypeEnum>;
export type BreakevenLockParams = z.infer<typeof BreakevenLockParamsSchema>;
export type EarlyCutParams = z.infer<typeof EarlyCutParamsSchema>;
export type TimeDecayExitParams = z.infer<typeof TimeDecayExitParamsSchema>;
export type TrailingProfitLockParams = z.infer<typeof TrailingProfitLockParamsSchema>;
export type RiskManagement = z.infer<typeof RiskManagementSchema>;
export type SupervisorLimits = z.infer<typeof SupervisorLimitsSchema>;
export type StrategyMaster = z.infer<typeof StrategyMasterSchema>;
