export interface RequiredFieldMeta {
  path: string;
  label: string;
  nodeNum: number;
  question: string;
  chips: Array<{ label: string; value: string }>;
}

export const REQUIRED_FIELDS: RequiredFieldMeta[] = [
  {
    path: 'market.symbols',
    label: 'Underlying Symbol',
    nodeNum: 1,
    question: 'Which underlying instrument should this strategy trade? (e.g. NIFTY50, BANKNIFTY, RELIANCE)',
    chips: [
      { label: 'NIFTY50', value: 'NIFTY50' },
      { label: 'BANKNIFTY', value: 'BANKNIFTY' },
      { label: 'SENSEX', value: 'SENSEX' },
    ],
  },
  {
    path: 'timeframe.candle_interval',
    label: 'Candle Interval',
    nodeNum: 2,
    question: 'What candle timeframe should this strategy use? (e.g. 5m, 15m, 1h)',
    chips: [
      { label: '5m', value: '5m' },
      { label: '15m', value: '15m' },
      { label: '1h', value: '1h' },
    ],
  },
  {
    path: 'entry_condition',
    label: 'Entry Condition / Signal',
    nodeNum: 4,
    question: 'What signal or condition triggers a trade entry? (e.g. EMA crossover, Supertrend, RSI)',
    chips: [
      { label: 'EMA Crossover', value: 'EMA crossover' },
      { label: 'Supertrend', value: 'Supertrend' },
      { label: 'RSI < 30', value: 'RSI below 30' },
    ],
  },
];

export const REQUIRED_FIELD_BY_PATH: Record<string, RequiredFieldMeta> =
  Object.fromEntries(REQUIRED_FIELDS.map((f) => [f.path, f]));

import { resolveStockFromPrompt } from '@/lib/stockDictionary';

export function detectExplicitFields(
  promptText: string,
  parsedSignals: {
    asset?: string;
    timeframe?: string;
    stopLossPct: number | null;
    targetPct: number | null;
    stopLossPoints?: number | null;
    targetPoints?: number | null;
    indicators: string[];
    strategyType?: string;
    isOptions?: boolean;
    isFutures?: boolean;
  }
): Set<string> {
  const explicit = new Set<string>();
  const promptLower = (promptText || '').toLowerCase();

  // market.symbols — explicit if prompt mentions any known NSE/BSE ticker, index or resolved asset
  const stockResolution = resolveStockFromPrompt(promptLower);
  if (
    stockResolution.exact ||
    stockResolution.candidates.length > 0 ||
    (parsedSignals.asset && parsedSignals.asset !== 'NIFTY50') ||
    /\b(nifty|banknifty|sensex|finnifty|midcap|usdinr)\b/i.test(promptLower)
  ) {
    explicit.add('market.symbols');
  }

  // timeframe.candle_interval — explicit if prompt contains a timeframe keyword
  const TF_PATTERNS = [
    /\b1\s*m(in)?\b/, /\b3\s*m(in)?\b/, /\b5\s*m(in)?\b/, /\b10\s*m(in)?\b/,
    /\b15\s*m(in)?\b/, /\b30\s*m(in)?\b/, /\b1\s*h(our)?\b/, /\b2\s*h\b/, /\b4\s*h\b/,
    /\bintraday\b/, /\bdaily\b/, /\bweekly\b/, /\bminute\b/, /\bhourly\b/,
  ];
  if (TF_PATTERNS.some((re) => re.test(promptLower))) {
    explicit.add('timeframe.candle_interval');
  }

  // entry_condition — explicit if indicators or a recognizable strategy type was extracted
  const hasIndicatorsInPrompt = /\b(super\s*trend|supertrend|volume|rsi|macd|ema|sma|vwap|bollinger|atr|adx|cpr|stochastic)\b/i.test(promptLower);
  const hasEntryAction = /\b(buy|sell|long|short|cross|enter|when|signal)\b/i.test(promptLower);
  if (
    parsedSignals.indicators.length > 0 ||
    (parsedSignals.strategyType && parsedSignals.strategyType !== 'custom') ||
    (hasIndicatorsInPrompt && hasEntryAction)
  ) {
    explicit.add('entry_condition');
  }

  // risk_management.stop_loss — explicit if user specified % or points, or prompt stated stop loss
  const hasSLPrompt =
    /(?:stop\s*loss|\bsl\b|stoploss)\s*(?:of|at|=|is|to|:)?\s*(\d+(?:\.\d+)?)/i.test(promptLower) ||
    /(\d+(?:\.\d+)?)\s*(?:%|pts?|points?|ponits?|pnts?)\s*(?:stop\s*loss|\bsl\b|stoploss)/i.test(promptLower);
  if (
    parsedSignals.stopLossPct !== null ||
    (parsedSignals.stopLossPoints !== undefined && parsedSignals.stopLossPoints !== null) ||
    hasSLPrompt
  ) {
    explicit.add('risk_management.stop_loss');
  }

  // risk_management.target_profit — explicit if user specified % or points, or prompt stated target/tp/decay
  const hasTPPrompt =
    /(?:target|take\s*profit|\btp\b|decay|exit\s*at)\s*(?:of|at|=|is|to|:)?\s*(?:\+)?(\d+(?:\.\d+)?)/i.test(promptLower) ||
    /(?:\+)?(\d+(?:\.\d+)?)\s*(?:%|pts?|points?|ponits?|pnts?)\s*(?:target|take\s*profit|\btp\b|decay)/i.test(promptLower);
  if (
    parsedSignals.targetPct !== null ||
    (parsedSignals.targetPoints !== undefined && parsedSignals.targetPoints !== null) ||
    hasTPPrompt
  ) {
    explicit.add('risk_management.target_profit');
  }

  return explicit;
}

export function getUnsetRequiredFields(
  promptText: string,
  parsedSignals: Parameters<typeof detectExplicitFields>[1]
): RequiredFieldMeta[] {
  const explicit = detectExplicitFields(promptText, parsedSignals);
  return REQUIRED_FIELDS.filter((f) => !explicit.has(f.path));
}

/**
 * Validates a strategy object directly to see which required parameters
 * have not yet been provided by the user.
 */
export function getUnsetFieldsFromStrategy(strategy: any): string[] {
  if (!strategy) return REQUIRED_FIELDS.map((f) => f.path);

  // Systematic portfolio rebalancing strategies are defined by asset weights, cadence & drift
  if (
    strategy.config_type === 'PORTFOLIO_REBALANCE' ||
    Array.isArray(strategy.portfolio_assets) ||
    strategy.asset_class === 'etfs' ||
    strategy.market_segment === 'etfs' ||
    strategy.strategy_archetype === 'FACTOR_ROTATION' ||
    strategy.strategy_archetype === 'ALL_WEATHER' ||
    strategy.strategy_archetype === 'DUAL_MOMENTUM' ||
    strategy.engine_archetype === 'PORTFOLIO_REBALANCE' ||
    strategy.archetype === 'PORTFOLIO_REBALANCE'
  ) {
    return [];
  }

  const unset: string[] = [];

  const market = strategy.market || {};
  const hasSymbol =
    (market.symbols && market.symbols.length > 0 && market.symbols[0]) ||
    market.symbol ||
    strategy.symbol ||
    strategy.asset ||
    strategy.target_asset ||
    strategy.underlying;
  if (!hasSymbol) unset.push('market.symbols');

  const tf = strategy.timeframe;
  const hasTf =
    typeof tf === 'string'
      ? !!tf
      : tf?.candle_interval ||
        tf?.base_timeframe ||
        strategy.timeframeDisplay ||
        strategy.candle_interval ||
        strategy.interval ||
        strategy.timeframe_interval;
  if (!hasTf) unset.push('timeframe.candle_interval');

  const entry = strategy.entry_condition || {};
  const hasEntry =
    (entry.indicators && entry.indicators.length > 0) ||
    (strategy.entry_conditions && strategy.entry_conditions.length > 0) ||
    (strategy.signal_trigger_ast &&
      (strategy.signal_trigger_ast.trigger_mode ||
        strategy.signal_trigger_ast.long_or_bullish_conditions)) ||
    entry.type === 'SCHEDULED_TIME' ||
    strategy.timeframe?.entry_time ||
    strategy.entry_time ||
    strategy.execution_rules?.entry_time ||
    (strategy.entry_rules && strategy.entry_rules.length > 0) ||
    (strategy.entryRules && strategy.entryRules.length > 0) ||
    (strategy.rules?.entry && strategy.rules.entry.length > 0) ||
    (strategy.indicators && strategy.indicators.length > 0) ||
    strategy.strategy_id ||
    strategy.blueprint_id ||
    strategy.isOptions ||
    strategy.options_config ||
    strategy.optionsConfig ||
    (strategy.legs && strategy.legs.length > 0) ||
    (strategy.option_legs && strategy.option_legs.length > 0) ||
    (Array.isArray(strategy.execution?.legs) && strategy.execution.legs.length > 0) ||
    ['OPTIONS', 'FUTURES'].includes(String(market.asset_class || strategy.asset_class || '').toUpperCase()) ||
    Boolean(strategy.meta?.structure) ||
    (typeof strategy.description === 'string' && strategy.description.length > 5) ||
    (typeof strategy.plain_english_summary === 'string' &&
      strategy.plain_english_summary.length > 5) ||
    (typeof strategy.mechanism === 'string' && strategy.mechanism.length > 5);
  if (!hasEntry) unset.push('entry_condition');

  // Regulatory Compliance: Stop Loss and Target Profit are user-discretionary risk parameters.
  // Under SEBI/FINRA rules, an algo SaaS platform must NOT mandate or prepopulate financial price targets.
  // Strategies without explicit SL/TP exit via non-discretionary indicator reversal or session square-off.

  return unset;
}

