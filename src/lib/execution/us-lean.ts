import type { z } from 'zod';
import type { StrategyMasterSchema } from '@/schemas/masterSchema';
import { loadUsInstrument } from '@/lib/market-data/us-registry-store';
import { usAdapterRegistration } from './us-adapter-registry';
import type { ExecutionIssue } from './preflight';

export const US_LEAN_BACKTEST_ENGINE = 'US_LEAN_RESEARCH' as const;
export const US_ALPACA_PAPER_ENGINE = 'US_ALPACA_PAPER' as const;
export type UsExecutionEngine = typeof US_LEAN_BACKTEST_ENGINE | typeof US_ALPACA_PAPER_ENGINE;
export type UsSemanticDecision = { status: 'CANDIDATE' | 'SEMANTICS_UNSUPPORTED'; issues: ExecutionIssue[] };
type StrategyIR = z.infer<typeof StrategyMasterSchema>;

/** Semantic candidate only. Server data/worker/account certification is a separate gate. */
export function usLeanCandidate(strategy: StrategyIR, resolvedInstrument?: import('@/lib/market-data/us-instruments').UsInstrument | null): UsSemanticDecision {
  const issues: UsSemanticDecision['issues'] = [];
  const issue = (path: string, message: string) => issues.push({ path, code: 'SEMANTICS_UNSUPPORTED', message });
  const instrument = resolvedInstrument === undefined ? loadUsInstrument(strategy.market.symbols[0]) : resolvedInstrument;
  if (!instrument) issue('/market/symbols/0', 'Only instruments in the immutable provider-synced US registry are candidates; run the approved registry sync and supply verified data.');
  if (instrument && !usAdapterRegistration(instrument.symbol)) issue('/market/symbols/0', 'This research candidate is not enabled by the private controlled-adapter registry. It requires an independently verified adapter/replay bundle.');
  if (instrument && strategy.market.exchange !== instrument.listingVenue) issue('/market/exchange', `The canonical listing venue must be ${instrument.listingVenue}; LEAN Market.USA is a separate engine mapping.`);
  if (strategy.market.symbols.length !== 1) issue('/market/symbols', 'The initial US milestone supports one instrument, not a portfolio.');
  if (strategy.market.asset_class !== 'EQUITY') issue('/market/asset_class', 'US options, futures, and derivatives are scheduled for Phase 2. The Crucible V1 production release strictly supports US common stocks and eligible unleveraged ETFs (long and short).');
  if (strategy.timeframe.candle_interval !== '1d') issue('/timeframe/candle_interval', 'The initial US LEAN milestone supports daily bars only.');
  if (strategy.timeframe.mandatory_square_off !== null) issue('/timeframe/mandatory_square_off', 'Daily positional execution cannot inherit Indian intraday square-off semantics.');
  if (strategy.regime_filters.length > 0 || strategy.exit_conditions.length > 0 || strategy.exit_rules.length > 0) issue('/conditions', 'The controlled US fixture does not support regime/exit condition rules yet.');
  if (strategy.regime_adaptive) issue('/regime_adaptive', 'Regime-adaptive execution is not supported.');
  if (strategy.execution_legs.length !== 1) issue('/execution_legs', 'Exactly one long cash-equity leg is required.');
  const leg = strategy.execution_legs[0];
  if (leg && (leg.instrument_type !== 'EQUITY' || (leg.action !== 'BUY' && leg.action !== 'SELL') || leg.order_type !== 'MARKET' || leg.lot_multiplier !== 1)) issue('/execution_legs/0', 'Only whole-share, long or short (BUY/SELL), MARKET cash-equity legs are supported.');
  if (leg?.strike_selection || leg?.strike || leg?.strike_price || leg?.expiry || leg?.expiry_preference) issue('/execution_legs/0', 'Derivative contract fields are forbidden in the US equity fixture.');
  if (strategy.entry_conditions.length !== 1 || strategy.entry_conditions[0]?.logic !== 'AND' || strategy.entry_conditions[0]?.conditions.length !== 1) issue('/entry_conditions', 'One AND EMA crossover condition is required for the initial controlled fixture.');
  const condition = strategy.entry_conditions[0]?.conditions[0];
  const compare = condition?.compare_to;
  if (!condition || condition.indicator !== 'EMA' || condition.params.period !== 9 || condition.field !== 'value' || condition.operator !== 'CROSSES_ABOVE' || typeof compare !== 'object' || compare === null || compare.indicator !== 'EMA' || compare.params.period !== 21 || compare.field !== 'value') {
    issue('/entry_conditions/0/conditions/0', 'The first certified semantic fixture is EMA(9) CROSSES_ABOVE EMA(21).');
  }
  const risk = strategy.risk_management;
  if (risk.stop_loss?.mode !== 'PERCENTAGE' || risk.target_profit?.mode !== 'PERCENTAGE') issue('/risk_management', 'Only explicit percentage stop/target rules are supported initially.');
  if (risk.position_sizing !== 'RISK_PERCENTAGE' || risk.position_size_value !== 1) issue('/risk_management/position_sizing', 'The controlled fixture requires 1% risk-based sizing with a full-notional cap.');
  if (risk.max_trades_per_day !== 1) issue('/risk_management/max_trades_per_day', 'The controlled fixture allows one entry per session.');
  if (risk.trailing_sl != null || risk.breakeven_lock_threshold_pct != null || risk.max_daily_loss != null) issue('/risk_management', 'Trailing, breakeven, and additional daily-loss behavior is not implemented by the controlled fixture.');
  const unsupported = ['pairs_config', 'config_type', 'market_segment', 'in_session_microstructure', 'us_session_microstructure', 'portfolio_assets', 'rebalance_cadence', 'macro_trigger', 'spread_structure', 'wing_relief_sequencing', 'drift_tolerance_pct', 'trend_shield_enabled', 're_entry_rules', 'strike_recenter_threshold_pct', 'straddle_width_pct', 'initial_adjustment_trigger', 'adjustment_strategy', 'dte_mode', 'confirmation_timeframe', 'entry_timeframe', 'vcp_contraction_count', 'oi_change_threshold_pct', 'price_oi_correlation', 'buildup_type', 'orb_period_minutes', 'breakout_confirmation', 'volume_multiplier_threshold', 'atr_trailing_multiplier'];
  for (const field of unsupported) if ((strategy as Record<string, unknown>)[field] !== undefined) issue(`/${field}`, 'This field requires a separate US engine and lifecycle contract.');
  return { status: issues.length ? 'SEMANTICS_UNSUPPORTED' : 'CANDIDATE', issues };
}
