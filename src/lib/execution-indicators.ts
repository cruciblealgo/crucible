/**
 * Point-in-time technical indicators for the local OHLCV execution engine.
 * Indicator periods and thresholds are read from canonical entry conditions;
 * defaults are used only for legacy conditions which omit those parameters.
 */

export interface ExecutionIndicatorCandle {
  timestamp: number;
  date: string;
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface IndicatorEvaluation {
  canonical: boolean;
  long: boolean;
  short: boolean;
}

type NumericSeries = Array<number | null>;
export interface ExecutionConditionRef {
  indicator?: string;
  params?: Record<string, unknown>;
  field?: string;
  value?: unknown;
  threshold?: unknown;
  period?: unknown;
  compare_to?: unknown;
}
type ConditionRef = ExecutionConditionRef;

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function parameter(ref: ConditionRef | undefined, names: string[], fallback: number): number {
  for (const name of names) {
    const value = finiteNumber(ref?.params?.[name] ?? (ref as any)?.[name]);
    if (value !== null) return value;
  }
  return fallback;
}

function positiveInteger(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 1) {
    throw Object.assign(new Error(`Invalid ${label}: expected a positive integer.`), { status: 422, statusCode: 422 });
  }
  return value;
}

function positiveNumber(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw Object.assign(new Error(`Invalid ${label}: expected a finite positive number.`), { status: 422, statusCode: 422 });
  }
  return value;
}

function normalizeIndicator(value: unknown): string {
  return String(value || '').trim().toUpperCase().replace(/[ -]+/g, '_');
}

function emaSeries(closes: number[], period: number): NumericSeries {
  const output: NumericSeries = Array(closes.length).fill(null);
  if (closes.length < period) return output;
  let previous = closes.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  output[period - 1] = previous;
  const alpha = 2 / (period + 1);
  for (let i = period; i < closes.length; i++) {
    previous = closes[i] * alpha + previous * (1 - alpha);
    output[i] = previous;
  }
  return output;
}

function rsiSeries(closes: number[], period: number): NumericSeries {
  const output: NumericSeries = Array(closes.length).fill(null);
  if (closes.length <= period) return output;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const change = closes[i] - closes[i - 1];
    gains += Math.max(0, change);
    losses += Math.max(0, -change);
  }
  let averageGain = gains / period;
  let averageLoss = losses / period;
  const calculate = () => averageLoss === 0 ? (averageGain === 0 ? 50 : 100) : 100 - 100 / (1 + averageGain / averageLoss);
  output[period] = calculate();
  for (let i = period + 1; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    averageGain = (averageGain * (period - 1) + Math.max(0, change)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(0, -change)) / period;
    output[i] = calculate();
  }
  return output;
}

function atrSeries(candles: ExecutionIndicatorCandle[], period: number): NumericSeries {
  const output: NumericSeries = Array(candles.length).fill(null);
  if (candles.length < period) return output;
  const trueRanges = candles.map((candle, i) => i === 0
    ? candle.high - candle.low
    : Math.max(
        candle.high - candle.low,
        Math.abs(candle.high - candles[i - 1].close),
        Math.abs(candle.low - candles[i - 1].close),
      ));
  let previous = trueRanges.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  output[period - 1] = previous;
  for (let i = period; i < candles.length; i++) {
    previous = (previous * (period - 1) + trueRanges[i]) / period;
    output[i] = previous;
  }
  return output;
}

function supertrendSeries(candles: ExecutionIndicatorCandle[], period: number, multiplier: number): { value: NumericSeries; direction: NumericSeries } {
  const atr = atrSeries(candles, period);
  const value: NumericSeries = Array(candles.length).fill(null);
  const direction: NumericSeries = Array(candles.length).fill(null);
  let previousUpper: number | null = null;
  let previousLower: number | null = null;
  let previousDirection = -1;
  for (let i = period - 1; i < candles.length; i++) {
    const currentAtr = atr[i];
    if (currentAtr === null) continue;
    const midpoint = (candles[i].high + candles[i].low) / 2;
    const basicUpper = midpoint + multiplier * currentAtr;
    const basicLower = midpoint - multiplier * currentAtr;
    const upper: number = previousUpper === null || basicUpper < previousUpper || candles[i - 1].close > previousUpper ? basicUpper : previousUpper;
    const lower: number = previousLower === null || basicLower > previousLower || candles[i - 1].close < previousLower ? basicLower : previousLower;
    const currentDirection = i === period - 1
      ? (candles[i].close > upper ? 1 : -1)
      : previousDirection === 1
        ? (candles[i].close < lower ? -1 : 1)
        : (candles[i].close > upper ? 1 : -1);
    value[i] = currentDirection === 1 ? lower : upper;
    direction[i] = currentDirection;
    previousUpper = upper;
    previousLower = lower;
    previousDirection = currentDirection;
  }
  return { value, direction };
}

function macdSeries(closes: number[], fast: number, slow: number, signal: number): { line: NumericSeries; signal: NumericSeries; histogram: NumericSeries } {
  const fastLine = emaSeries(closes, fast);
  const slowLine = emaSeries(closes, slow);
  const rawLine: NumericSeries = closes.map((_, i) => fastLine[i] === null || slowLine[i] === null ? null : fastLine[i]! - slowLine[i]!);
  const signalLine: NumericSeries = Array(closes.length).fill(null);
  const first = slow - 1;
  const signalSeedEnd = first + signal - 1;
  if (signalSeedEnd < closes.length) {
    let sum = 0;
    for (let i = first; i <= signalSeedEnd; i++) sum += rawLine[i]!;
    let previous = sum / signal;
    signalLine[signalSeedEnd] = previous;
    const alpha = 2 / (signal + 1);
    for (let i = signalSeedEnd + 1; i < closes.length; i++) {
      previous = rawLine[i]! * alpha + previous * (1 - alpha);
      signalLine[i] = previous;
    }
  }
  return {
    line: rawLine,
    signal: signalLine,
    histogram: rawLine.map((value, i) => value === null || signalLine[i] === null ? null : value - signalLine[i]!),
  };
}

function bollingerSeries(closes: number[], period: number, multiplier: number): { upper: NumericSeries; middle: NumericSeries; lower: NumericSeries; bandwidth: NumericSeries } {
  const upper: NumericSeries = Array(closes.length).fill(null);
  const middle: NumericSeries = Array(closes.length).fill(null);
  const lower: NumericSeries = Array(closes.length).fill(null);
  const bandwidth: NumericSeries = Array(closes.length).fill(null);
  let sum = 0;
  let sumSquares = 0;
  for (let i = 0; i < closes.length; i++) {
    sum += closes[i];
    sumSquares += closes[i] * closes[i];
    if (i >= period) {
      sum -= closes[i - period];
      sumSquares -= closes[i - period] * closes[i - period];
    }
    if (i < period - 1) continue;
    const mean = sum / period;
    const variance = Math.max(0, sumSquares / period - mean * mean);
    const deviation = Math.sqrt(variance);
    const high = mean + multiplier * deviation;
    const low = mean - multiplier * deviation;
    upper[i] = high;
    middle[i] = mean;
    lower[i] = low;
    bandwidth[i] = mean !== 0 ? (high - low) / Math.abs(mean) : 0;
  }
  return { upper, middle, lower, bandwidth };
}

function conditionGroups(spec: any): any[] {
  const candidates = Array.isArray(spec?.entry_conditions) && spec.entry_conditions.length > 0
    ? spec.entry_conditions
    : Array.isArray(spec?.entry_condition?.conditions)
      ? [{ logic: 'AND', conditions: spec.entry_condition.conditions }]
      : [];
  return candidates.filter((group: any) => Array.isArray(group?.conditions) && group.conditions.length > 0);
}

function collectRefs(value: unknown, output: ConditionRef[] = []): ConditionRef[] {
  if (!value || typeof value !== 'object') return output;
  if (Array.isArray(value)) {
    value.forEach(item => collectRefs(item, output));
    return output;
  }
  const object = value as ConditionRef;
  if (object.indicator) output.push(object);
  if (object.compare_to && typeof object.compare_to === 'object') collectRefs(object.compare_to, output);
  if (Array.isArray((object as any).conditions)) collectRefs((object as any).conditions, output);
  return output;
}

function numericOperand(value: unknown): number | null {
  if (value && typeof value === 'object') {
    const object = value as any;
    if (object.indicator) return null;
    return finiteNumber(object.value ?? object.threshold ?? object.number);
  }
  return finiteNumber(value);
}

export function createExecutionIndicators(candles: ExecutionIndicatorCandle[], spec: any) {
  const closes = candles.map(candle => candle.close);
  const hasTechnicalDeclarations = [
    ...(Array.isArray(spec?.entry_condition?.indicators) ? spec.entry_condition.indicators : []),
    ...(Array.isArray(spec?.indicators) ? spec.indicators : []),
  ].length > 0;
  const allGroups = conditionGroups(spec);
  const allRefs = collectRefs(allGroups);
  const hasActualTechnicalCondition = allRefs.some(ref => !['PRICE', 'CLOSE', 'OHLC', 'SPOT'].includes(normalizeIndicator(ref.indicator)));
  const scheduledPlaceholderOnly = spec?.entry_condition?.type === 'SCHEDULED_TIME' && allRefs.every(ref => ['PRICE', 'CLOSE', 'OHLC', 'SPOT'].includes(normalizeIndicator(ref.indicator)));
  const technicalOnly = hasTechnicalDeclarations || (hasActualTechnicalCondition && !scheduledPlaceholderOnly) || (!!spec?.entry_conditions?.length && spec.entry_condition?.type !== 'SCHEDULED_TIME');
  const groups = technicalOnly ? allGroups : [];
  const canonical = technicalOnly && groups.length > 0;
  const refs = collectRefs(groups);
  const declaredIndicators = [
    ...(Array.isArray(spec?.entry_condition?.indicators) ? spec.entry_condition.indicators : []),
    ...(Array.isArray(spec?.indicators) ? spec.indicators : []),
  ].map(item => normalizeIndicator(typeof item === 'string' ? item : item?.name || item?.indicator || item?.id));
  const names = new Set([...refs.map(ref => normalizeIndicator(ref.indicator)), ...declaredIndicators]);
  const uses = (indicator: string) => names.has(indicator) || (indicator === 'BOLLINGER' && (names.has('BB') || names.has('BOLLINGER_BANDS')));
  const seriesCache = new Map<string, NumericSeries>();

  const vwap: NumericSeries = [];
  let vwapDate = '';
  let cumulativePriceVolume = 0;
  let cumulativeVolume = 0;
  for (const candle of candles) {
    if (candle.date !== vwapDate) {
      vwapDate = candle.date;
      cumulativePriceVolume = 0;
      cumulativeVolume = 0;
    }
    const typical = (candle.high + candle.low + candle.close) / 3;
    const volume = Number.isFinite(candle.volume) && candle.volume > 0 ? candle.volume : 0;
    cumulativePriceVolume += typical * volume;
    cumulativeVolume += volume;
    vwap.push(cumulativeVolume > 0 ? cumulativePriceVolume / cumulativeVolume : typical);
  }

  function withIndicatorParams(ref: ConditionRef): ConditionRef {
    const periodParams = spec?.indicator_params?.[normalizeIndicator(ref.indicator)] || {};
    return { ...ref, params: { ...periodParams, ...(ref.params || {}) } };
  }
  const configuredRefs = refs.map(withIndicatorParams);
  function configuredPeriods(indicator: string, defaults: number[]): number[] {
    const matched = configuredRefs.filter(ref => normalizeIndicator(ref.indicator) === indicator);
    if (matched.length === 0) return defaults;
    return matched.map((ref, index) => positiveInteger(parameter(ref, ['period', 'length', index === 0 ? 'fast_period' : 'slow_period'], defaults[Math.min(index, defaults.length - 1)]), `${indicator} period`));
  }

  const emaPeriods = configuredPeriods('EMA', [9, 21]);
  const fastEmaPeriod = Math.min(...emaPeriods);
  const slowEmaPeriod = Math.max(...emaPeriods, fastEmaPeriod);
  const rsiRef = configuredRefs.find(ref => normalizeIndicator(ref.indicator) === 'RSI');
  const rsiPeriod = positiveInteger(parameter(rsiRef, ['period', 'length', 'rsi_period'], 14), 'RSI period');
  const stRef = configuredRefs.find(ref => normalizeIndicator(ref.indicator) === 'SUPERTREND');
  const stPeriod = positiveInteger(parameter(stRef, ['period', 'atr_period', 'supertrend_period'], 10), 'Supertrend period');
  const stMultiplier = positiveNumber(parameter(stRef, ['multiplier', 'factor', 'supertrend_multiplier'], 3), 'Supertrend multiplier');
  const macdRef = configuredRefs.find(ref => normalizeIndicator(ref.indicator) === 'MACD');
  const macdFast = positiveInteger(parameter(macdRef, ['fast', 'fast_period'], 12), 'MACD fast period');
  const macdSlow = positiveInteger(parameter(macdRef, ['slow', 'slow_period'], 26), 'MACD slow period');
  const macdSignal = positiveInteger(parameter(macdRef, ['signal', 'signal_period'], 9), 'MACD signal period');
  if (macdFast >= macdSlow) throw Object.assign(new Error('Invalid MACD periods: fast period must be less than slow period.'), { status: 422, statusCode: 422 });
  const bbRef = configuredRefs.find(ref => ['BOLLINGER', 'BOLLINGER_BANDS', 'BB'].includes(normalizeIndicator(ref.indicator)));
  const bbPeriod = positiveInteger(parameter(bbRef, ['period', 'length'], 20), 'Bollinger period');
  const bbMultiplier = positiveNumber(parameter(bbRef, ['multiplier', 'stddev', 'std_dev', 'deviations'], 2), 'Bollinger multiplier');

  function getSeries(ref: ConditionRef): NumericSeries {
    ref = withIndicatorParams(ref);
    const indicator = normalizeIndicator(ref.indicator);
    const field = String(ref.field || 'value').toLowerCase();
    let key = '';
    let series: NumericSeries;
    if (indicator === 'EMA') {
      const period = positiveInteger(parameter(ref, ['period', 'length'], 9), 'EMA period');
      key = `EMA:${period}`;
      series = seriesCache.get(key) || emaSeries(closes, period);
    } else if (indicator === 'RSI') {
      const period = positiveInteger(parameter(ref, ['period', 'length', 'rsi_period'], 14), 'RSI period');
      key = `RSI:${period}`;
      series = seriesCache.get(key) || rsiSeries(closes, period);
    } else if (indicator === 'SUPERTREND') {
      const period = positiveInteger(parameter(ref, ['period', 'atr_period'], 10), 'Supertrend period');
      const multiplier = positiveNumber(parameter(ref, ['multiplier', 'factor'], 3), 'Supertrend multiplier');
      const fullKey = `ST:${period}:${multiplier}`;
      const full = (seriesCache.get(fullKey) as any) || supertrendSeries(candles, period, multiplier);
      series = field.includes('direction') || field.includes('trend') ? full.direction : full.value;
      key = `${fullKey}:${series === full.direction ? 'direction' : 'value'}`;
      seriesCache.set(fullKey, full as any);
      seriesCache.set(key, series);
      return series;
    } else if (indicator === 'MACD') {
      const fast = positiveInteger(parameter(ref, ['fast', 'fast_period'], 12), 'MACD fast period');
      const slow = positiveInteger(parameter(ref, ['slow', 'slow_period'], 26), 'MACD slow period');
      const signal = positiveInteger(parameter(ref, ['signal', 'signal_period'], 9), 'MACD signal period');
      if (fast >= slow) throw Object.assign(new Error('Invalid MACD periods: fast period must be less than slow period.'), { status: 422, statusCode: 422 });
      const fullKey = `MACD:${fast}:${slow}:${signal}`;
      const full = (seriesCache.get(fullKey) as any) || macdSeries(closes, fast, slow, signal);
      series = field.includes('signal') ? full.signal : field.includes('hist') ? full.histogram : full.line;
      key = `${fullKey}:${field}`;
      seriesCache.set(fullKey, full as any);
      seriesCache.set(key, series);
      return series;
    } else if (['BOLLINGER', 'BOLLINGER_BANDS', 'BB'].includes(indicator)) {
      const period = positiveInteger(parameter(ref, ['period', 'length'], 20), 'Bollinger period');
      const multiplier = positiveNumber(parameter(ref, ['multiplier', 'stddev', 'std_dev', 'deviations'], 2), 'Bollinger multiplier');
      const fullKey = `BB:${period}:${multiplier}`;
      const full = (seriesCache.get(fullKey) as any) || bollingerSeries(closes, period, multiplier);
      series = field.includes('upper') ? full.upper : field.includes('lower') ? full.lower : field.includes('bandwidth') || field === 'width' ? full.bandwidth : full.middle;
      key = `${fullKey}:${field}`;
      seriesCache.set(fullKey, full as any);
      seriesCache.set(key, series);
      return series;
    } else if (indicator === 'VWAP') {
      return vwap;
    } else if (['PRICE', 'CLOSE', 'OHLC', 'SPOT'].includes(indicator)) {
      key = `PRICE:${field}`;
      series = candles.map(candle => field === 'open' ? candle.open : field === 'high' ? candle.high : field === 'low' ? candle.low : candle.close);
    } else {
      throw Object.assign(new Error(`Unsupported canonical indicator "${ref.indicator}" in local backtest.`), { status: 422, statusCode: 422 });
    }
    seriesCache.set(key, series);
    return series;
  }

  function value(ref: ConditionRef | undefined, index: number): number | null {
    if (!ref || index < 0) return null;
    const series = getSeries(ref);
    const result = series[index];
    return result === null || result === undefined || !Number.isFinite(result) ? null : result;
  }

  function compare(operator: string, left: number | null, right: number | null, previousLeft: number | null, previousRight: number | null): boolean {
    if (left === null || right === null) return false;
    switch (operator) {
      case 'CROSSES_ABOVE':
      case 'CROSS_ABOVE':
      case 'CROSSOVER':
        return previousLeft !== null && previousRight !== null && left > right && previousLeft <= previousRight;
      case 'CROSSES_BELOW':
      case 'CROSS_BELOW':
      case 'CROSSUNDER':
        return previousLeft !== null && previousRight !== null && left < right && previousLeft >= previousRight;
      case 'GREATER_THAN':
      case 'GT':
      case '>':
        return left > right;
      case 'GREATER_THAN_OR_EQUAL':
      case 'GTE':
      case '>=':
        return left >= right;
      case 'LESS_THAN':
      case 'LT':
      case '<':
        return left < right;
      case 'LESS_THAN_OR_EQUAL':
      case 'LTE':
      case '<=':
        return left <= right;
      case 'EQUALS':
      case 'EQ':
      case '==':
        return left === right;
      default:
        throw Object.assign(new Error(`Unsupported entry-condition operator "${operator}" in local backtest.`), { status: 422, statusCode: 422 });
    }
  }

  function evaluateCondition(condition: any, index: number): boolean {
    if (condition?.conditions) return evaluateGroup(condition, index);
    const leftRef: ConditionRef = condition || {};
    const left = value(leftRef, index);
    const previousLeft = value(leftRef, index - 1);
    let right: number | null;
    let previousRight: number | null;
    if (condition?.compare_to && typeof condition.compare_to === 'object' && condition.compare_to.indicator) {
      right = value(condition.compare_to, index);
      previousRight = value(condition.compare_to, index - 1);
    } else {
      const operator = String(condition?.operator || condition?.comparison || 'GREATER_THAN').toUpperCase();
      const directionalThreshold = ['LESS_THAN', 'LT', '<', 'LESS_THAN_OR_EQUAL', 'LTE', '<=', 'CROSSES_BELOW', 'CROSS_BELOW'].includes(operator)
        ? condition?.params?.lower_threshold ?? condition?.params?.oversold
        : condition?.params?.upper_threshold ?? condition?.params?.overbought;
      right = numericOperand(condition?.compare_to ?? condition?.threshold ?? condition?.value ?? condition?.params?.threshold ?? directionalThreshold);
      previousRight = right;
    }
    return compare(String(condition?.operator || condition?.comparison || 'GREATER_THAN').toUpperCase(), left, right, previousLeft, previousRight);
  }

  function evaluateGroup(group: any, index: number): boolean {
    const conditions = Array.isArray(group?.conditions) ? group.conditions : [];
    if (conditions.length === 0) return false;
    const logic = String(group.logic || group.operator || 'AND').toUpperCase();
    return logic === 'OR'
      ? conditions.some((condition: any) => evaluateCondition(condition, index))
      : conditions.every((condition: any) => evaluateCondition(condition, index));
  }

  function hasShortCondition(value: unknown): boolean {
    if (!value || typeof value !== 'object') return false;
    if (Array.isArray(value)) return value.some(hasShortCondition);
    const operator = String((value as any).operator || '').toUpperCase();
    if (['CROSSES_BELOW', 'CROSS_BELOW', 'CROSSUNDER', 'LESS_THAN', 'LT', '<', 'LESS_THAN_OR_EQUAL', 'LTE', '<='].includes(operator)) return true;
    return hasShortCondition((value as any).conditions);
  }

  function legacyDirection(group: any): 'LONG' | 'SHORT' | null {
    const conditions = Array.isArray(group?.conditions) ? group.conditions : [];
    const crossings = conditions.filter((condition: any) => /CROSS/.test(String(condition?.operator || '').toUpperCase()));
    if (crossings.length > 0) return crossings.every((condition: any) => /BELOW|CROSSUNDER/.test(String(condition.operator).toUpperCase())) ? 'SHORT' : crossings.every((condition: any) => /ABOVE|CROSSOVER/.test(String(condition.operator).toUpperCase())) ? 'LONG' : null;
    if (conditions.length === 1) return hasShortCondition(conditions[0]) ? 'SHORT' : 'LONG';
    return null;
  }
  function groupDirection(group: any): 'LONG' | 'SHORT' | null {
    const declared = String(group?.direction || '').toUpperCase();
    return declared === 'LONG' || declared === 'SHORT' ? declared : legacyDirection(group);
  }
  let requiredHistory = 2;
  for (const ref of configuredRefs) {
    const indicator = normalizeIndicator(ref.indicator);
    if (indicator === 'EMA') requiredHistory = Math.max(requiredHistory, positiveInteger(parameter(ref, ['period', 'length'], 9), 'EMA period') + 1);
    if (indicator === 'RSI') requiredHistory = Math.max(requiredHistory, positiveInteger(parameter(ref, ['period', 'length'], 14), 'RSI period') + 2);
    if (indicator === 'SUPERTREND') requiredHistory = Math.max(requiredHistory, positiveInteger(parameter(ref, ['period', 'atr_period'], 10), 'Supertrend period') + 1);
    if (indicator === 'MACD') {
      const slow = positiveInteger(parameter(ref, ['slow', 'slow_period'], 26), 'MACD slow period');
      const signal = positiveInteger(parameter(ref, ['signal', 'signal_period'], 9), 'MACD signal period');
      requiredHistory = Math.max(requiredHistory, slow + signal);
    }
    if (['BOLLINGER', 'BOLLINGER_BANDS', 'BB'].includes(indicator)) requiredHistory = Math.max(requiredHistory, positiveInteger(parameter(ref, ['period', 'length'], 20), 'Bollinger period') + 1);
  }
  if (!canonical) {
    if (uses('EMA')) requiredHistory = Math.max(requiredHistory, slowEmaPeriod + 1);
    if (uses('RSI')) requiredHistory = Math.max(requiredHistory, rsiPeriod + 2);
    if (uses('SUPERTREND')) requiredHistory = Math.max(requiredHistory, stPeriod + 1);
    if (uses('MACD')) requiredHistory = Math.max(requiredHistory, macdSlow + macdSignal);
    if (uses('BOLLINGER')) requiredHistory = Math.max(requiredHistory, bbPeriod + 1);
  }

  const rsiComparisons = configuredRefs.filter(ref => normalizeIndicator(ref.indicator) === 'RSI');
  const upperComparison = rsiComparisons.find(ref => !/LESS_THAN|LT|CROSSES_BELOW|CROSS_BELOW/.test(String((ref as any).operator || '').toUpperCase()));
  const lowerComparison = rsiComparisons.find(ref => /LESS_THAN|LT|CROSSES_BELOW|CROSS_BELOW/.test(String((ref as any).operator || '').toUpperCase()));
  const rsiUpper = rsiRef ? numericOperand(upperComparison?.compare_to ?? upperComparison?.threshold) ?? parameter(rsiRef, ['upper_threshold', 'overbought', 'threshold'], 50) : 50;
  const rsiLower = rsiRef ? numericOperand(lowerComparison?.compare_to ?? lowerComparison?.threshold) ?? parameter(rsiRef, ['lower_threshold', 'oversold'], rsiUpper) : 50;

  return {
    canonical,
    uses,
    requiredHistory,
    vwap,
    fastEmaPeriod,
    slowEmaPeriod,
    rsiPeriod,
    rsiUpper,
    rsiLower,
    stPeriod,
    stMultiplier,
    macdFast,
    macdSlow,
    macdSignal,
    bbPeriod,
    bbMultiplier,
    value,
    evaluate(index: number): IndicatorEvaluation {
      if (!canonical) return { canonical: false, long: false, short: false };
      const long = groups.some(group => groupDirection(group) === 'LONG' && evaluateGroup(group, index));
      const short = groups.some(group => groupDirection(group) === 'SHORT' && evaluateGroup(group, index));
      return { canonical: true, long, short };
    },
  };
}

export type ExecutionIndicators = ReturnType<typeof createExecutionIndicators>;
