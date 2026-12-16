import type { Time } from 'lightweight-charts';

export interface CandleItem {
  time: number | string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface IndicatorPoint {
  time: Time;
  value: number;
}

export interface BollingerBandsPoints {
  upper: IndicatorPoint[];
  middle: IndicatorPoint[];
  lower: IndicatorPoint[];
}

export interface MACDPoints {
  macd: IndicatorPoint[];
  signal: IndicatorPoint[];
  histogram: IndicatorPoint[];
}

export interface SupertrendPoint {
  time: Time;
  value: number;
  direction: 1 | -1; // 1 = bullish, -1 = bearish
}

/**
 * Exponential Moving Average (EMA)
 */
export function calculateEMA(candles: CandleItem[], period: number): IndicatorPoint[] {
  if (!candles || candles.length < period) return [];
  const k = 2 / (period + 1);
  const result: IndicatorPoint[] = [];

  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += candles[i].close;
  }
  let ema = sum / period;

  result.push({
    time: candles[period - 1].time as Time,
    value: Number(ema.toFixed(2)),
  });

  for (let i = period; i < candles.length; i++) {
    ema = candles[i].close * k + ema * (1 - k);
    result.push({
      time: candles[i].time as Time,
      value: Number(ema.toFixed(2)),
    });
  }
  return result;
}

/**
 * Simple Moving Average (SMA)
 */
export function calculateSMA(candles: CandleItem[], period: number): IndicatorPoint[] {
  if (!candles || candles.length < period) return [];
  const result: IndicatorPoint[] = [];
  let sum = 0;

  for (let i = 0; i < candles.length; i++) {
    sum += candles[i].close;
    if (i >= period) {
      sum -= candles[i - period].close;
    }
    if (i >= period - 1) {
      result.push({
        time: candles[i].time as Time,
        value: Number((sum / period).toFixed(2)),
      });
    }
  }
  return result;
}

/**
 * Volume Weighted Average Price (VWAP)
 * Daily anchor calculation resetting on new calendar dates
 */
export function calculateVWAP(candles: CandleItem[]): IndicatorPoint[] {
  if (!candles || candles.length === 0) return [];
  const result: IndicatorPoint[] = [];
  let cumulativePv = 0;
  let cumulativeVol = 0;
  let currentDay = '';

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const timestamp = typeof c.time === 'number' ? c.time * 1000 : new Date(c.time).getTime();
    const dayStr = new Date(timestamp).toISOString().split('T')[0];

    // Reset on intraday session / day rollover
    if (dayStr !== currentDay) {
      currentDay = dayStr;
      cumulativePv = 0;
      cumulativeVol = 0;
    }

    const typicalPrice = (c.high + c.low + c.close) / 3;
    const vol = c.volume > 0 ? c.volume : 1;

    cumulativePv += typicalPrice * vol;
    cumulativeVol += vol;

    const vwap = cumulativePv / cumulativeVol;
    result.push({
      time: c.time as Time,
      value: Number(vwap.toFixed(2)),
    });
  }

  return result;
}

/**
 * Relative Strength Index (RSI)
 */
export function calculateRSI(candles: CandleItem[], period: number = 14): IndicatorPoint[] {
  if (!candles || candles.length <= period) return [];
  const result: IndicatorPoint[] = [];

  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  let rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
  let rsi = 100 - 100 / (1 + rs);

  result.push({
    time: candles[period].time as Time,
    value: Number(rsi.toFixed(2)),
  });

  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    const gain = diff >= 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    rsi = 100 - 100 / (1 + rs);

    result.push({
      time: candles[i].time as Time,
      value: Number(rsi.toFixed(2)),
    });
  }

  return result;
}

/**
 * Bollinger Bands (Period: 20, StdDev: 2)
 */
export function calculateBollingerBands(
  candles: CandleItem[],
  period: number = 20,
  stdDevMultiplier: number = 2
): BollingerBandsPoints {
  const upper: IndicatorPoint[] = [];
  const middle: IndicatorPoint[] = [];
  const lower: IndicatorPoint[] = [];

  if (!candles || candles.length < period) {
    return { upper, middle, lower };
  }

  for (let i = period - 1; i < candles.length; i++) {
    const slice = candles.slice(i - period + 1, i + 1);
    const mean = slice.reduce((acc, c) => acc + c.close, 0) / period;
    const variance = slice.reduce((acc, c) => acc + Math.pow(c.close - mean, 2), 0) / period;
    const stdDev = Math.sqrt(variance);

    const time = candles[i].time as Time;
    middle.push({ time, value: Number(mean.toFixed(2)) });
    upper.push({ time, value: Number((mean + stdDevMultiplier * stdDev).toFixed(2)) });
    lower.push({ time, value: Number((mean - stdDevMultiplier * stdDev).toFixed(2)) });
  }

  return { upper, middle, lower };
}

/**
 * Supertrend (ATR Period: 10, Multiplier: 3)
 */
export function calculateSupertrend(
  candles: CandleItem[],
  period: number = 10,
  multiplier: number = 3
): SupertrendPoint[] {
  if (!candles || candles.length < period) return [];
  const result: SupertrendPoint[] = [];

  // 1. Calculate ATR
  const tr: number[] = [candles[0].high - candles[0].low];
  for (let i = 1; i < candles.length; i++) {
    const hl = candles[i].high - candles[i].low;
    const hc = Math.abs(candles[i].high - candles[i - 1].close);
    const lc = Math.abs(candles[i].low - candles[i - 1].close);
    tr.push(Math.max(hl, hc, lc));
  }

  let atr = tr.slice(0, period).reduce((a, b) => a + b, 0) / period;
  const atrs: number[] = [];
  for (let i = 0; i < period - 1; i++) atrs.push(0);
  atrs.push(atr);

  for (let i = period; i < candles.length; i++) {
    atr = (atr * (period - 1) + tr[i]) / period;
    atrs.push(atr);
  }

  // 2. Bands & Direction
  let trend = 1; // 1 = Bullish, -1 = Bearish
  let prevUpper = (candles[period - 1].high + candles[period - 1].low) / 2 + multiplier * atrs[period - 1];
  let prevLower = (candles[period - 1].high + candles[period - 1].low) / 2 - multiplier * atrs[period - 1];

  for (let i = period - 1; i < candles.length; i++) {
    const c = candles[i];
    const median = (c.high + c.low) / 2;
    let basicUpper = median + multiplier * atrs[i];
    let basicLower = median - multiplier * atrs[i];

    let finalUpper = basicUpper < prevUpper || (candles[i - 1]?.close || 0) > prevUpper ? basicUpper : prevUpper;
    let finalLower = basicLower > prevLower || (candles[i - 1]?.close || 0) < prevLower ? basicLower : prevLower;

    if (trend === 1) {
      if (c.close < finalLower) {
        trend = -1;
      }
    } else {
      if (c.close > finalUpper) {
        trend = 1;
      }
    }

    const val = trend === 1 ? finalLower : finalUpper;
    result.push({
      time: c.time as Time,
      value: Number(val.toFixed(2)),
      direction: trend as 1 | -1,
    });

    prevUpper = finalUpper;
    prevLower = finalLower;
  }

  return result;
}
