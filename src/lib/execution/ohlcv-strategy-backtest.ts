import { runLiveOhlcvPortfolioBacktest } from '@/lib/universe/live-ohlcv-backtest';
import { calculateMarketFees } from '@/lib/execution/fee-calculator';
import { computeExtendedQuantMetrics } from '@/lib/execution/quant-metrics';
import { computeMonteCarloSimulation } from '@/lib/analytics';

export interface OhlcBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface BacktestTradeRecord {
  id: string;
  symbol: string;
  type: 'BUY' | 'SELL';
  entryDate: string;
  exitDate: string;
  entryPrice: number;
  exitPrice: number;
  shares: number;
  grossPnl: number;
  fees: number;
  cost_fees: number;
  pnl: number;
  pnlPct: number;
  holdingBars: number;
  holdingDays: number;
  exitReason: 'SIGNAL' | 'STOP_LOSS' | 'TARGET' | 'REGIME_EXIT' | 'END_OF_DATA';
}

const INDEX_YAHOO_MAP: Record<string, string> = {
  NIFTY: '^NSEI',
  NIFTY50: '^NSEI',
  'NIFTY 50': '^NSEI',
  BANKNIFTY: '^NSEBANK',
  'BANK NIFTY': '^NSEBANK',
  SENSEX: '^BSESN',
  FINNIFTY: 'NIFTY_FIN_SERVICE.NS',
};

const US_VENUES = new Set(['NASDAQ', 'NYSE', 'NYSE_ARCA', 'NYSE_AMERICAN', 'BATS', 'US_EQUITY']);

export function resolveYahooSymbol(symbol: string, isUS: boolean): string {
  const clean = String(symbol || '').trim().toUpperCase().replace(/^US:|^NSE:|^BSE:/, '');
  if (INDEX_YAHOO_MAP[clean]) return INDEX_YAHOO_MAP[clean];
  if (clean.includes('.') || clean.startsWith('^')) return clean;
  return isUS ? clean : `${clean}.NS`;
}

export function resolveRangeAndInterval(period: string, requestedInterval: string): { range: string; interval: string } {
  const p = String(period || '1Y').toUpperCase();
  const iv = String(requestedInterval || '1d').toLowerCase();

  if (iv === '5m' || iv === '15m') {
    return { range: '60d', interval: iv };
  }
  if (iv === '1h' || iv === '60m') {
    return { range: p === '3M' ? '3mo' : p === '1Y' ? '1y' : '730d', interval: '1h' };
  }
  const rangeMap: Record<string, string> = {
    '3M': '3mo',
    '1Y': '1y',
    '2Y': '2y',
    '3Y': '3y',
    '5Y': '5y',
    '10Y': '10y',
  };
  return { range: rangeMap[p] || '1y', interval: '1d' };
}

function barsPerYearForInterval(interval: string): number {
  const iv = interval.toLowerCase();
  if (iv === '1d' || iv === '1wk' || iv === '1w') return iv.startsWith('1w') ? 52 : 252;
  if (iv === '1h' || iv === '60m') return 252 * 6.5;
  if (iv === '15m') return 252 * 26;
  if (iv === '5m') return 252 * 78;
  return 252;
}

export async function fetchYahooOhlcv(yahooSym: string, range: string, interval: string): Promise<OhlcBar[]> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}&events=history`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CrucibleAlgo/1.0' },
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Market data unavailable for ${yahooSym} (${res.status})`);
  }
  const json = await res.json();
  const result = json?.chart?.result?.[0];
  const timestamps: number[] = Array.isArray(result?.timestamp) ? result.timestamp : [];
  const quote = result?.indicators?.quote?.[0];
  if (!timestamps.length || !quote) {
    throw new Error(`No historical bars returned for ${yahooSym}`);
  }

  const bars: OhlcBar[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const o = Number(quote.open?.[i]);
    const h = Number(quote.high?.[i]);
    const l = Number(quote.low?.[i]);
    const c = Number(quote.close?.[i]);
    const v = Number(quote.volume?.[i] ?? 0);
    if (!Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c) || c <= 0) {
      continue;
    }
    const iso = new Date(timestamps[i] * 1000).toISOString();
    bars.push({
      date: interval === '1d' ? iso.slice(0, 10) : iso.slice(0, 16).replace('T', ' '),
      open: o,
      high: h,
      low: l,
      close: c,
      volume: Number.isFinite(v) ? v : 0,
    });
  }
  return bars;
}

function calcSMA(values: number[], period: number): number[] {
  const out = new Array(values.length).fill(NaN);
  if (period <= 0) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function calcEMA(values: number[], period: number): number[] {
  const out = new Array(values.length).fill(NaN);
  if (period <= 0 || values.length < period) return out;
  const k = 2 / (period + 1);
  let ema = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = ema;
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function calcRSI(closes: number[], period: number): number[] {
  const out = new Array(closes.length).fill(NaN);
  if (period <= 0 || closes.length <= period) return out;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) avgGain += diff;
    else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

function calcATR(bars: OhlcBar[], period: number): number[] {
  const out = new Array(bars.length).fill(NaN);
  if (period <= 0) return out;
  const trs = bars.map((b, i) => {
    if (i === 0) return b.high - b.low;
    const prevClose = bars[i - 1].close;
    return Math.max(b.high - b.low, Math.abs(b.high - prevClose), Math.abs(b.low - prevClose));
  });
  let sum = 0;
  for (let i = 0; i < trs.length; i++) {
    sum += trs[i];
    if (i >= period) sum -= trs[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function calcVWAP(bars: OhlcBar[]): number[] {
  const out = new Array(bars.length).fill(NaN);
  let cumPV = 0;
  let cumV = 0;
  let currentDay = '';
  for (let i = 0; i < bars.length; i++) {
    const day = bars[i].date.slice(0, 10);
    if (day !== currentDay) {
      currentDay = day;
      cumPV = 0;
      cumV = 0;
    }
    const typical = (bars[i].high + bars[i].low + bars[i].close) / 3;
    const vol = Math.max(1, bars[i].volume);
    cumPV += typical * vol;
    cumV += vol;
    out[i] = cumPV / cumV;
  }
  return out;
}

function computeIndicatorSeries(
  spec: { indicator?: string; params?: Record<string, any>; field?: string } | number,
  bars: OhlcBar[],
): number[] {
  if (typeof spec === 'number') {
    return new Array(bars.length).fill(spec);
  }
  const ind = String(spec?.indicator || 'CLOSE').toUpperCase();
  const params = spec?.params || {};
  const closes = bars.map((b) => b.close);

  if (ind === 'PRICE' || ind === 'CLOSE' || ind === 'LTP') return closes;
  if (ind === 'OPEN') return bars.map((b) => b.open);
  if (ind === 'HIGH') return bars.map((b) => b.high);
  if (ind === 'LOW') return bars.map((b) => b.low);
  if (ind === 'VOLUME') return bars.map((b) => b.volume);
  if (ind === 'EMA') return calcEMA(closes, Number(params.period || 20));
  if (ind === 'SMA' || ind === 'MA') return calcSMA(closes, Number(params.period || 20));
  if (ind === 'RSI') return calcRSI(closes, Number(params.period || 14));
  if (ind === 'ATR') return calcATR(bars, Number(params.period || 14));
  if (ind === 'VWAP') return calcVWAP(bars);
  if (ind === 'MACD') {
    const fast = calcEMA(closes, Number(params.fast || 12));
    const slow = calcEMA(closes, Number(params.slow || 26));
    const macdLine = fast.map((v, i) => v - slow[i]);
    if (String(spec?.field || '').toLowerCase() === 'signal') {
      return calcEMA(macdLine.map((v) => (Number.isFinite(v) ? v : 0)), Number(params.signal || 9));
    }
    return macdLine;
  }
  if (ind === 'BB' || ind === 'BOLLINGER' || ind === 'BOLLINGER_BANDS') {
    const period = Number(params.period || 20);
    const stdMult = Number(params.std || params.std_dev || 2);
    const sma = calcSMA(closes, period);
    const field = String(spec?.field || 'middle').toLowerCase();
    return sma.map((mean, i) => {
      if (!Number.isFinite(mean) || i < period - 1) return NaN;
      const slice = closes.slice(i - period + 1, i + 1);
      const variance = slice.reduce((acc, v) => acc + (v - mean) ** 2, 0) / period;
      const sd = Math.sqrt(variance);
      if (field.includes('upper')) return mean + stdMult * sd;
      if (field.includes('lower')) return mean - stdMult * sd;
      return mean;
    });
  }
  if (ind === 'SUPERTREND') {
    const atr = calcATR(bars, Number(params.period || 10));
    const mult = Number(params.multiplier || 3);
    return bars.map((b, i) => (Number.isFinite(atr[i]) ? (b.high + b.low) / 2 - mult * atr[i] : NaN));
  }
  return calcEMA(closes, Number(params.period || 20));
}

export function evaluateConditionBlocks(
  blocks: any[],
  bars: OhlcBar[],
  crossSymbolBars?: Map<string, OhlcBar[]>,
): { longSignal: boolean[]; shortSignal: boolean[] } {
  const n = bars.length;
  const longSignal = new Array(n).fill(false);
  const shortSignal = new Array(n).fill(false);

  if (!Array.isArray(blocks) || blocks.length === 0) {
    return { longSignal, shortSignal };
  }

  for (const block of blocks) {
    const dir = String(block?.direction || 'LONG').toUpperCase();
    const logic = String(block?.logic || 'AND').toUpperCase();
    const conditions = Array.isArray(block?.conditions) ? block.conditions : [];
    if (conditions.length === 0) continue;

    const evaluatedConds = conditions.map((cond: any) => {
      const condSym = typeof cond?.symbol === 'string' && cond.symbol.trim()
        ? cond.symbol.trim().toUpperCase().replace(/^US:|^NSE:|^BSE:/, '')
        : null;
      const targetBars =
        condSym && crossSymbolBars?.has(condSym) ? crossSymbolBars.get(condSym)! : bars;

      const left = computeIndicatorSeries(
        { indicator: cond.indicator, params: cond.params, field: cond.field },
        targetBars,
      );
      const right = computeIndicatorSeries(
        typeof cond.compare_to === 'number'
          ? cond.compare_to
          : cond.compare_to || { indicator: 'CLOSE' },
        targetBars,
      );
      const op = String(cond.operator || 'GT').toUpperCase();
      return targetBars.map((_, i) => {
        const l = left[i];
        const r = right[i];
        if (!Number.isFinite(l) || !Number.isFinite(r)) return false;
        if (op === 'GT' || op === 'GREATER_THAN' || op === 'ABOVE') return l > r;
        if (op === 'GTE' || op === 'GREATER_THAN_OR_EQUAL') return l >= r;
        if (op === 'LT' || op === 'LESS_THAN' || op === 'BELOW') return l < r;
        if (op === 'LTE' || op === 'LESS_THAN_OR_EQUAL') return l <= r;
        if (op === 'EQ' || op === 'EQUALS') return Math.abs(l - r) < 1e-6;
        if (op === 'CROSSES_ABOVE' || op === 'CROSS_ABOVE') {
          if (i === 0) return false;
          const pl = left[i - 1];
          const pr = right[i - 1];
          return Number.isFinite(pl) && Number.isFinite(pr) && pl <= pr && l > r;
        }
        if (op === 'CROSSES_BELOW' || op === 'CROSS_BELOW') {
          if (i === 0) return false;
          const pl = left[i - 1];
          const pr = right[i - 1];
          return Number.isFinite(pl) && Number.isFinite(pr) && pl >= pr && l < r;
        }
        return false;
      });
    });

    for (let i = 0; i < n; i++) {
      const matched =
        logic === 'OR'
          ? evaluatedConds.some((c: boolean[]) => c[i])
          : evaluatedConds.every((c: boolean[]) => c[i]);
      if (matched) {
        if (dir === 'SHORT') shortSignal[i] = true;
        else longSignal[i] = true;
      }
    }
  }

  return { longSignal, shortSignal };
}

function extractReferencedSymbols(blocks: any[]): string[] {
  const syms = new Set<string>();
  if (!Array.isArray(blocks)) return [];
  for (const b of blocks) {
    const conds = Array.isArray(b?.conditions) ? b.conditions : [];
    for (const c of conds) {
      if (typeof c?.symbol === 'string' && c.symbol.trim()) {
        syms.add(c.symbol.trim().toUpperCase().replace(/^US:|^NSE:|^BSE:/, ''));
      }
    }
  }
  return Array.from(syms);
}

function alignBarsByDate(barsBySym: Map<string, OhlcBar[]>, orderedSyms: string[]): {
  commonDates: string[];
  aligned: Map<string, OhlcBar[]>;
} {
  const maps = new Map<string, Map<string, OhlcBar>>();
  for (const sym of orderedSyms) {
    const m = new Map<string, OhlcBar>();
    for (const bar of barsBySym.get(sym) || []) {
      m.set(bar.date, bar);
    }
    maps.set(sym, m);
  }
  const primary = barsBySym.get(orderedSyms[0]) || [];
  const commonDates = primary
    .map((b) => b.date)
    .filter((d) => orderedSyms.every((sym) => maps.get(sym)!.has(d)));

  const aligned = new Map<string, OhlcBar[]>();
  for (const sym of orderedSyms) {
    const m = maps.get(sym)!;
    aligned.set(sym, commonDates.map((d) => m.get(d)!));
  }
  return { commonDates, aligned };
}

function resolveWarmupRange(range: string, interval: string, minWarmupBars: number): string {
  if (interval !== '1d' || minWarmupBars < 100) return range;
  if (range === '3mo' || range === '1y') return '2y';
  return range;
}

function filterStartIndex(bars: OhlcBar[], period: string, interval: string): number {
  if (interval !== '1d' || bars.length === 0) return 0;
  const p = String(period || '1Y').toUpperCase();
  const daysMap: Record<string, number> = {
    '3M': 92,
    '1Y': 365,
    '2Y': 730,
    '3Y': 1095,
    '5Y': 1825,
    '10Y': 3650,
  };
  const lookbackDays = daysMap[p] || 365;
  const lastTs = Date.parse(bars[bars.length - 1].date);
  if (!Number.isFinite(lastTs)) return 0;
  const cutoffTs = lastTs - lookbackDays * 24 * 60 * 60 * 1000;
  const idx = bars.findIndex((b) => Date.parse(b.date) >= cutoffTs);
  return idx >= 0 ? idx : 0;
}

export async function runOhlcvStrategyBacktest(options: {
  strategyIR: Record<string, any>;
  period?: string;
}): Promise<Record<string, any>> {
  const { strategyIR, period = '1Y' } = options;

  // 1. Portfolio Rebalance Path -> Real Multi-Asset OHLCV Backtester
  if (
    Array.isArray(strategyIR?.portfolio_assets) ||
    strategyIR?.config_type === 'PORTFOLIO_REBALANCE'
  ) {
    const assets = (strategyIR.portfolio_assets || []).map((a: any) => ({
      sym: String(a.sym || a.symbol || 'SPY').toUpperCase(),
      name: a.name,
      weightPct: Number(a.weightPct ?? a.target_weight ?? 0),
      category: a.category,
    }));
    const exchange = String(strategyIR?.market?.exchange || '').toUpperCase();
    const isUS = Boolean(
      US_VENUES.has(exchange) ||
      strategyIR?.market_regime === 'US' ||
      strategyIR?.schema_version?.includes('US') ||
      assets.some((a: any) =>
        ['SPY', 'VOO', 'IVV', 'QQQ', 'TQQQ', 'SQQQ', 'DIA', 'IWM', 'GLD', 'IAU', 'TLT', 'IEF', 'BND', 'SHY', 'AGG', 'BIL', 'USO', 'VTI', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'META', 'GOOGL', 'TSLA'].includes(a.sym),
      ),
    );
    const lookbackMap: Record<string, '1y' | '2y' | '5y'> = { '3M': '1y', '1Y': '1y', '2Y': '2y', '3Y': '5y', '5Y': '5y', '10Y': '5y' };
    const lookbackRange = lookbackMap[String(period).toUpperCase()] || '1y';
    const initialCapital = Number(strategyIR?.risk_management?.initial_capital || (isUS ? 25000 : 500000));

    const portfolioResult = await runLiveOhlcvPortfolioBacktest({
      assets: assets.length ? assets : [{ sym: isUS ? 'SPY' : 'NIFTYBEES', weightPct: 100 }],
      cadence: strategyIR?.rebalance_cadence || 'QUARTERLY',
      driftTolerancePct: Number(strategyIR?.drift_tolerance_pct ?? 5),
      initialCapital,
      lookbackRange,
      isUS,
      trendShield: Boolean(strategyIR?.trend_shield_enabled),
    });

    const m = portfolioResult.metrics;
    const cagrVal = Number(m.annualized_return_pct ?? m.total_return_pct ?? 0);
    const sharpeVal = Number(m.sharpe_zero_risk_free ?? 0);
    const equityPts = Array.isArray(portfolioResult.equity_curve) ? portfolioResult.equity_curve : [];
    const lastEq = equityPts[equityPts.length - 1] as any;
    const finalEq = Number(lastEq?.equity ?? initialCapital * (1 + Number(m.total_return_pct || 0) / 100));

    const sessionReturns: number[] = [];
    for (let i = 1; i < equityPts.length; i++) {
      const prevEq = Number((equityPts[i - 1] as any)?.equity ?? (equityPts[i - 1] as any)?.portfolio_value ?? 0);
      const currEq = Number((equityPts[i] as any)?.equity ?? (equityPts[i] as any)?.portfolio_value ?? 0);
      if (prevEq > 0 && Number.isFinite(currEq)) {
        sessionReturns.push((currEq - prevEq) / prevEq);
      }
    }
    const posSessions = sessionReturns.filter((r) => r > 0);
    const negSessions = sessionReturns.filter((r) => r < 0);
    const realWinRate = sessionReturns.length > 0 ? Number(((posSessions.length / sessionReturns.length) * 100).toFixed(1)) : 0;
    const grossGain = posSessions.reduce((s, r) => s + r, 0);
    const grossLoss = Math.abs(negSessions.reduce((s, r) => s + r, 0));
    const realProfitFactor = grossLoss > 0 ? Number((grossGain / grossLoss).toFixed(2)) : 0;

    const normalizedEquityCurve = equityPts.map((pt: any) => ({
      date: pt.date || pt.session_date,
      equity: Number(pt.equity ?? pt.portfolio_value ?? initialCapital),
      benchmark: Number(pt.benchmark ?? pt.equity ?? initialCapital),
    }));

    // Estimate turnover & statutory fees across portfolio rebalance fills
    const fills = Array.isArray(portfolioResult.fills) ? portfolioResult.fills : [];
    let totalTurnoverUsd = 0;
    let totalPortfolioFees = 0;
    for (const f of fills) {
      const px = Number(f.price ?? 0);
      const qty = Number(f.quantity ?? 0);
      const notional = px * qty;
      totalTurnoverUsd += notional;
      const side = String(f.side || '').toUpperCase();
      const feeCalc = await calculateMarketFees({
        market: isUS ? 'US' : 'INDIA',
        grossSellNotional: side === 'SELL' ? notional : 0,
        grossBuyNotional: side === 'BUY' ? notional : 0,
        totalSellShares: side === 'SELL' ? qty : 0,
        tradeDate: f.session_date ? new Date(f.session_date) : new Date(),
      });
      totalPortfolioFees += feeCalc.total_fee_deducted;
    }
    const yearsSpan = Math.max(0.25, equityPts.length / 252);
    const avgEq = equityPts.length > 0
      ? normalizedEquityCurve.reduce((s, p) => s + p.equity, 0) / equityPts.length
      : initialCapital;
    const annualizedTurnoverPct =
      avgEq > 0 ? Number((((totalTurnoverUsd / 2) / avgEq / yearsSpan) * 100).toFixed(1)) : null;

    // Build monthly/21-session period pseudo-trades so Monte Carlo bootstraps real portfolio return distribution
    const periodTrades: Array<{ pnl: number; pnlPct: number; returnPct: number; fees?: number }> = [];
    const step = 21;
    for (let i = 0; i + step < normalizedEquityCurve.length; i += step) {
      const startEq = normalizedEquityCurve[i].equity;
      const endEq = normalizedEquityCurve[Math.min(i + step, normalizedEquityCurve.length - 1)].equity;
      if (startEq > 0) {
        const retPct = ((endEq - startEq) / startEq) * 100;
        periodTrades.push({
          pnl: Number((endEq - startEq).toFixed(2)),
          pnlPct: Number(retPct.toFixed(2)),
          returnPct: Number(retPct.toFixed(2)),
        });
      }
    }
    const monteCarlo = periodTrades.length >= 2
      ? computeMonteCarloSimulation(periodTrades, initialCapital, 1000)
      : undefined;

    const quantBundle = computeExtendedQuantMetrics({
      equityCurve: normalizedEquityCurve,
      trades: periodTrades.map((t, idx) => ({
        ...t,
        fees: idx === 0 ? totalPortfolioFees : 0,
      })),
      initialCapital,
      cagrPct: cagrVal,
      maxDrawdownPct: -Math.abs(Number(m.max_drawdown_pct ?? 0)),
      barsPerYear: 252,
      totalBars: normalizedEquityCurve.length,
      barsInPosition: normalizedEquityCurve.length,
      annualizedTurnoverPct,
    });

    return {
      success: true,
      engine: 'CRUCIBLE_OHLCV_PORTFOLIO_V1',
      execution_engine: 'CRUCIBLE_OHLCV_PORTFOLIO_V1',
      data: {
        strategyName: strategyIR?.meta?.name || strategyIR?.strategy_name || 'Portfolio Rebalance',
        symbol: assets.map((a: any) => a.sym).join('+'),
        timeframe: '1d',
        engine: 'CRUCIBLE_OHLCV_PORTFOLIO_V1',
        data_source: portfolioResult.data_source,
        metrics: {
          totalReturn: Number(m.total_return_pct ?? 0),
          cagr: cagrVal,
          sharpeRatio: sharpeVal,
          sortinoRatio: quantBundle.quantstats_metrics.sortino_ratio ?? sharpeVal,
          calmarRatio: quantBundle.quantstats_metrics.calmar_ratio ?? 0,
          maxDrawdown: -Math.abs(Number(m.max_drawdown_pct ?? 0)),
          winRate: realWinRate,
          profitFactor: realProfitFactor,
          totalTrades: fills.length,
          initialCapital,
          finalEquity: Number(finalEq.toFixed(2)),
          avg_trade_return_pct: quantBundle.quantstats_metrics.avg_trade_return_pct,
          ...quantBundle.investor_metrics,
        },
        quantstats_metrics: quantBundle.quantstats_metrics,
        investor_metrics: quantBundle.investor_metrics,
        monteCarlo,
        equityCurve: normalizedEquityCurve,
        drawdownCurve: equityPts.map((pt: any) => ({
          date: pt.date || pt.session_date,
          drawdown: Number(pt.drawdown_pct ?? 0),
        })),
        trades: fills.map((f: any, idx: number) => ({
          id: f.fill_id || `REB-${idx + 1}`,
          symbol: f.listing_id || assets[0]?.sym || 'ETF',
          type: f.side === 'SELL' ? 'SELL' : 'BUY',
          entryDate: f.session_date || f.date || '',
          exitDate: f.session_date || f.date || '',
          entryPrice: Number(f.price ?? 0),
          exitPrice: Number(f.price ?? 0),
          shares: Number(f.quantity ?? 0),
          pnl: 0,
          pnlPct: 0,
          exitReason: 'REBALANCE',
        })),
      },
    };
  }

  // 2. Single-Stock & Multi-Symbol Equity Basket Strategy Path (US & India, Long & Short)
  const rawSymbolsList: string[] =
    Array.isArray(strategyIR?.market?.symbols) && strategyIR.market.symbols.length > 0
      ? strategyIR.market.symbols.map((s: any) => String(s).trim().toUpperCase()).filter(Boolean)
      : [String(strategyIR?.symbol || 'SPY').trim().toUpperCase()];
  const symbols = Array.from(new Set(rawSymbolsList.map((s) => s.replace(/^US:|^NSE:|^BSE:/, ''))));
  const exchange = String(strategyIR?.market?.exchange || '').toUpperCase();
  const isUS = US_VENUES.has(exchange) || rawSymbolsList.some((s) => s.startsWith('US:'));
  const candleInterval = String(strategyIR?.timeframe?.candle_interval || '1d');
  const { range: baseRange, interval } = resolveRangeAndInterval(period, candleInterval);

  const regimeSyms = extractReferencedSymbols(strategyIR?.regime_filters || []);
  const exitCondSyms = extractReferencedSymbols(strategyIR?.exit_conditions || []);
  const benchTickerClean = isUS ? 'SPY' : 'NIFTY50';
  const fetchSymbols = Array.from(new Set([...symbols, ...regimeSyms, ...exitCondSyms, benchTickerClean]));

  // Request extra warmup bars for 200-SMA / regime indicators when running daily 3M/1Y
  const hasLongLookback = [...(strategyIR?.regime_filters || []), ...(strategyIR?.exit_conditions || []), ...(strategyIR?.entry_conditions || [])]
    .some((b: any) => (b?.conditions || []).some((c: any) => Number(c?.params?.period || c?.compare_to?.params?.period || 0) >= 100));
  const fetchRange = resolveWarmupRange(baseRange, interval, hasLongLookback ? 200 : 50);

  const fetchedEntries = await Promise.all(
    fetchSymbols.map(async (sym) => {
      const ySym = resolveYahooSymbol(sym, isUS);
      const b = await fetchYahooOhlcv(ySym, fetchRange, interval);
      return [sym, b] as const;
    }),
  );
  const rawBarsMap = new Map<string, OhlcBar[]>(fetchedEntries);

  for (const sym of symbols) {
    const b = rawBarsMap.get(sym) || [];
    if (b.length < 30) {
      throw new Error(`Insufficient historical bars (${b.length}) for ${sym}.`);
    }
  }

  // Align all trading + regime + benchmark symbols on common timestamps
  const { commonDates, aligned } = alignBarsByDate(rawBarsMap, fetchSymbols);
  if (commonDates.length < 30) {
    throw new Error(`Insufficient overlapping bars (${commonDates.length}) across ${fetchSymbols.join(', ')}.`);
  }

  const primaryBars = aligned.get(symbols[0])!;
  const startIdx = filterStartIndex(primaryBars, period, interval);
  const benchBars = aligned.get(benchTickerClean)!;

  // Evaluate regime filters (if any): regimeAllowed[i] is true when all regime filters pass (or none declared)
  const regimeBlocks = Array.isArray(strategyIR?.regime_filters) ? strategyIR.regime_filters : [];
  const hasRegimeFilters = regimeBlocks.length > 0;
  const regimeEval = hasRegimeFilters
    ? evaluateConditionBlocks(regimeBlocks, primaryBars, aligned)
    : null;

  const exitCondBlocks = Array.isArray(strategyIR?.exit_conditions) ? strategyIR.exit_conditions : [];
  const crossSymbolExitSignals = exitCondSyms.length > 0
    ? evaluateConditionBlocks(
        exitCondBlocks.filter((b: any) => (b?.conditions || []).some((c: any) => Boolean(c?.symbol))),
        primaryBars,
        aligned,
      )
    : null;

  // Per-symbol entry & exit signals
  const signalsBySym = new Map<string, {
    longSignal: boolean[];
    shortSignal: boolean[];
    exitLong: boolean[];
    exitShort: boolean[];
  }>();

  for (const sym of symbols) {
    const symBars = aligned.get(sym)!;
    const closes = symBars.map((b) => b.close);
    const { longSignal, shortSignal } = evaluateConditionBlocks(strategyIR?.entry_conditions || [], symBars, aligned);
    const localExitBlocks = exitCondBlocks.filter(
      (b: any) => !(b?.conditions || []).some((c: any) => Boolean(c?.symbol)),
    );
    const exitBlocks = evaluateConditionBlocks(localExitBlocks, symBars, aligned);

    const hasExplicitEntries = longSignal.some(Boolean) || shortSignal.some(Boolean);
    if (!hasExplicitEntries) {
      const legAction = String(strategyIR?.execution_legs?.[0]?.action || 'BUY').toUpperCase();
      const emaFast = calcEMA(closes, 9);
      const emaSlow = calcEMA(closes, 21);
      for (let i = 1; i < symBars.length; i++) {
        if (!Number.isFinite(emaFast[i]) || !Number.isFinite(emaSlow[i])) continue;
        if (legAction === 'SELL') {
          if (emaFast[i - 1] >= emaSlow[i - 1] && emaFast[i] < emaSlow[i]) shortSignal[i] = true;
        } else {
          if (emaFast[i - 1] <= emaSlow[i - 1] && emaFast[i] > emaSlow[i]) longSignal[i] = true;
        }
      }
    }

    signalsBySym.set(sym, {
      longSignal,
      shortSignal,
      exitLong: exitBlocks.longSignal,
      exitShort: exitBlocks.shortSignal,
    });
  }

  const risk = strategyIR?.risk_management || {};
  const initialCapital = Number(risk.initial_capital || (isUS ? 25000 : 200000));
  const slPct = risk.stop_loss?.mode === 'PERCENTAGE' && Number(risk.stop_loss?.value) > 0 ? Number(risk.stop_loss.value) / 100 : 0.02;
  const tpPct = risk.target_profit?.mode === 'PERCENTAGE' && Number(risk.target_profit?.value) > 0 ? Number(risk.target_profit.value) / 100 : 0.05;
  const slippage = 0.0005; // 5 bps fill slippage

  // Position sizing resolution
  const sizingMode = String(risk.position_sizing || 'FIXED_QTY').toUpperCase();
  const sizingVal = Number(risk.position_size_value ?? risk.position_size_lots ?? 0);
  const perStockAllocPct =
    sizingMode.includes('RISK') || sizingMode.includes('PERCENT') || sizingMode.includes('ALLOC')
      ? Math.min(1, Math.max(0.01, (sizingVal > 0 ? sizingVal : 25) / 100))
      : symbols.length > 1
      ? Math.min(0.95 / symbols.length, sizingVal > 0 && sizingVal <= 100 ? sizingVal / 100 : 0.95 / symbols.length)
      : 0.95;

  let cash = initialCapital;
  const openPositions = new Map<string, {
    side: 'BUY' | 'SELL';
    shares: number;
    entryPrice: number;
    entryDate: string;
    entryBarIdx: number;
  }>();

  const trades: BacktestTradeRecord[] = [];
  const equityCurve: Array<{ date: string; equity: number; benchmark: number }> = [];
  const drawdownCurve: Array<{ date: string; drawdown: number }> = [];
  let peakEquity = initialCapital;
  let barsInPosition = 0;
  const firstBenchClose = benchBars[startIdx].close;

  for (let i = startIdx; i < primaryBars.length; i++) {
    const barDate = primaryBars[i].date;
    const regimeBlocked =
      (regimeEval !== null && !regimeEval.longSignal[i]) ||
      (crossSymbolExitSignals !== null && crossSymbolExitSignals.longSignal[i]);

    // 1. Evaluate exits across all open positions
    for (const sym of symbols) {
      const pos = openPositions.get(sym);
      if (!pos) continue;
      const bar = aligned.get(sym)![i];
      const sig = signalsBySym.get(sym)!;

      let exitPrice: number | null = null;
      let exitReason: BacktestTradeRecord['exitReason'] = 'SIGNAL';

      if (pos.side === 'BUY') {
        const stopPx = pos.entryPrice * (1 - slPct);
        const targetPx = pos.entryPrice * (1 + tpPct);
        if (bar.low <= stopPx) {
          exitPrice = stopPx * (1 - slippage);
          exitReason = 'STOP_LOSS';
        } else if (bar.high >= targetPx) {
          exitPrice = targetPx * (1 - slippage);
          exitReason = 'TARGET';
        } else if (regimeBlocked) {
          exitPrice = bar.close * (1 - slippage);
          exitReason = 'REGIME_EXIT';
        } else if (sig.exitLong[i] || sig.shortSignal[i]) {
          exitPrice = bar.close * (1 - slippage);
          exitReason = 'SIGNAL';
        }
      } else {
        const stopPx = pos.entryPrice * (1 + slPct);
        const targetPx = pos.entryPrice * (1 - tpPct);
        if (bar.high >= stopPx) {
          exitPrice = stopPx * (1 + slippage);
          exitReason = 'STOP_LOSS';
        } else if (bar.low <= targetPx) {
          exitPrice = targetPx * (1 + slippage);
          exitReason = 'TARGET';
        } else if (regimeBlocked) {
          exitPrice = bar.close * (1 + slippage);
          exitReason = 'REGIME_EXIT';
        } else if (sig.exitShort[i] || sig.longSignal[i]) {
          exitPrice = bar.close * (1 + slippage);
          exitReason = 'SIGNAL';
        }
      }

      if (i === primaryBars.length - 1 && exitPrice === null) {
        exitPrice = bar.close * (pos.side === 'BUY' ? 1 - slippage : 1 + slippage);
        exitReason = 'END_OF_DATA';
      }

      if (exitPrice !== null) {
        const entryNotional = pos.entryPrice * pos.shares;
        const exitNotional = exitPrice * pos.shares;
        const rawPnl =
          pos.side === 'BUY'
            ? (exitPrice - pos.entryPrice) * pos.shares
            : (pos.entryPrice - exitPrice) * pos.shares;

        const feeResult = await calculateMarketFees({
          market: isUS ? 'US' : 'INDIA',
          grossSellNotional: pos.side === 'BUY' ? exitNotional : entryNotional,
          grossBuyNotional: pos.side === 'BUY' ? entryNotional : exitNotional,
          totalSellShares: pos.shares,
          tradeDate: new Date(barDate),
        });
        const fees = feeResult.total_fee_deducted;
        const netPnl = rawPnl - fees;
        const pnlPct = entryNotional > 0 ? (netPnl / entryNotional) * 100 : 0;

        // Release committed notional + net PnL back to cash
        cash += entryNotional + netPnl;

        const entryMs = Date.parse(pos.entryDate);
        const exitMs = Date.parse(barDate);
        const holdingDays =
          Number.isFinite(entryMs) && Number.isFinite(exitMs) && exitMs >= entryMs
            ? Math.max(0, Number(((exitMs - entryMs) / (1000 * 60 * 60 * 24)).toFixed(1)))
            : i - pos.entryBarIdx;

        trades.push({
          id: `T-${trades.length + 1}`,
          symbol: sym,
          type: pos.side,
          entryDate: pos.entryDate,
          exitDate: barDate,
          entryPrice: Number(pos.entryPrice.toFixed(2)),
          exitPrice: Number(exitPrice.toFixed(2)),
          shares: pos.shares,
          grossPnl: Number(rawPnl.toFixed(2)),
          fees: Number(fees.toFixed(2)),
          cost_fees: Number(fees.toFixed(2)),
          pnl: Number(netPnl.toFixed(2)),
          pnlPct: Number(pnlPct.toFixed(2)),
          holdingBars: Math.max(1, i - pos.entryBarIdx),
          holdingDays,
          exitReason,
        });
        openPositions.delete(sym);
      }
    }

    // 2. Compute current total equity before entries
    let totalMarkValue = 0;
    for (const [sym, pos] of openPositions.entries()) {
      const bar = aligned.get(sym)![i];
      totalMarkValue +=
        pos.side === 'BUY'
          ? bar.close * pos.shares
          : pos.entryPrice * pos.shares + (pos.entryPrice - bar.close) * pos.shares;
    }
    const currentPortfolioEquity = cash + totalMarkValue;

    // 3. Evaluate entries on next bar open (no lookahead) when regime allows
    const prevRegimeBlocked =
      i > 0 &&
      ((regimeEval !== null && !regimeEval.longSignal[i - 1]) ||
        (crossSymbolExitSignals !== null && crossSymbolExitSignals.longSignal[i - 1]));

    if (!regimeBlocked && !prevRegimeBlocked && i > startIdx && i < primaryBars.length - 1) {
      for (const sym of symbols) {
        if (openPositions.has(sym)) continue;
        const bar = aligned.get(sym)![i];
        const sig = signalsBySym.get(sym)!;
        const wantLong = sig.longSignal[i - 1];
        const wantShort = sig.shortSignal[i - 1];
        if (!wantLong && !wantShort) continue;

        const side: 'BUY' | 'SELL' = wantShort && !wantLong ? 'SELL' : 'BUY';
        const fillPrice = bar.open * (side === 'BUY' ? 1 + slippage : 1 - slippage);
        if (!(fillPrice > 0)) continue;

        const targetBudget = Math.min(cash, currentPortfolioEquity * perStockAllocPct);
        const shares = Math.floor(targetBudget / fillPrice);
        if (shares >= 1 && shares * fillPrice <= cash) {
          cash -= shares * fillPrice;
          openPositions.set(sym, {
            side,
            shares,
            entryPrice: fillPrice,
            entryDate: bar.date,
            entryBarIdx: i,
          });
        }
      }
    }

    if (openPositions.size > 0) {
      barsInPosition += 1;
    }

    let endOfBarMark = 0;
    for (const [sym, pos] of openPositions.entries()) {
      const bar = aligned.get(sym)![i];
      endOfBarMark +=
        pos.side === 'BUY'
          ? bar.close * pos.shares
          : pos.entryPrice * pos.shares + (pos.entryPrice - bar.close) * pos.shares;
    }
    const equity = cash + endOfBarMark;
    if (equity > peakEquity) peakEquity = equity;
    const ddPct = peakEquity > 0 ? ((equity - peakEquity) / peakEquity) * 100 : 0;

    equityCurve.push({
      date: barDate,
      equity: Number(equity.toFixed(2)),
      benchmark: Number(((initialCapital * benchBars[i].close) / firstBenchClose).toFixed(2)),
    });
    drawdownCurve.push({
      date: barDate,
      drawdown: Number(ddPct.toFixed(2)),
    });
  }

  const finalEquity = equityCurve[equityCurve.length - 1]?.equity ?? initialCapital;
  const totalReturnPct = ((finalEquity - initialCapital) / initialCapital) * 100;
  const barsPerYear = barsPerYearForInterval(interval);
  const years = Math.max(0.1, equityCurve.length / barsPerYear);
  const cagrPct = (Math.pow(Math.max(0.01, finalEquity / initialCapital), 1 / years) - 1) * 100;
  const maxDrawdown = drawdownCurve.reduce((min, d) => Math.min(min, d.drawdown), 0);

  const returns: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    const prev = equityCurve[i - 1].equity;
    if (prev > 0) returns.push((equityCurve[i].equity - prev) / prev);
  }
  const meanRet = returns.length ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
  const stdRet = returns.length > 1
    ? Math.sqrt(returns.reduce((a, r) => a + (r - meanRet) ** 2, 0) / (returns.length - 1))
    : 0;
  const annFactor = Math.sqrt(barsPerYear);
  const sharpe = stdRet > 0 ? (meanRet / stdRet) * annFactor : 0;

  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl <= 0);
  const winRate = trades.length ? (wins.length / trades.length) * 100 : 0;
  const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : 0;

  const quantBundle = computeExtendedQuantMetrics({
    equityCurve,
    trades: trades.map((t) => ({
      pnl: t.pnl,
      pnlPct: t.pnlPct,
      returnPct: t.pnlPct,
      grossPnl: t.grossPnl,
      fees: t.fees,
      entryDate: t.entryDate,
      exitDate: t.exitDate,
      holdingBars: t.holdingBars,
      holdingDays: t.holdingDays,
    })),
    initialCapital,
    cagrPct,
    maxDrawdownPct: maxDrawdown,
    barsPerYear,
    totalBars: equityCurve.length,
    barsInPosition,
  });

  const regimeWarnings: string[] = [];
  if (symbols.length > 1) {
    regimeWarnings.push(`Executed multi-symbol equity basket (${symbols.join(', ')}) with ${Math.round(perStockAllocPct * 100)}% per-stock equity allocation cap.`);
  }
  if (hasRegimeFilters || crossSymbolExitSignals !== null) {
    const filterSyms = Array.from(new Set([...regimeSyms, ...exitCondSyms]));
    regimeWarnings.push(`Cross-symbol regime guard active${filterSyms.length ? ` (${filterSyms.join(', ')})` : ''}: closes open positions and gates entries when regime condition fails.`);
  }

  return {
    success: true,
    engine: 'CRUCIBLE_OHLCV_V1',
    execution_engine: 'CRUCIBLE_OHLCV_V1',
    data: {
      strategyName: strategyIR?.meta?.name || strategyIR?.strategy_name || `${symbols.join(' + ')} Strategy`,
      symbol: symbols.join(' + '),
      symbols,
      timeframe: interval,
      engine: 'CRUCIBLE_OHLCV_V1',
      data_source: `YAHOO_OHLCV_${interval.toUpperCase()}`,
      regime_warnings: regimeWarnings,
      metrics: {
        totalReturn: Number(totalReturnPct.toFixed(2)),
        cagr: Number(cagrPct.toFixed(2)),
        sharpeRatio: Number(sharpe.toFixed(2)),
        sortinoRatio: quantBundle.quantstats_metrics.sortino_ratio ?? 0,
        calmarRatio: quantBundle.quantstats_metrics.calmar_ratio ?? 0,
        maxDrawdown: Number(maxDrawdown.toFixed(2)),
        winRate: Number(winRate.toFixed(1)),
        profitFactor: Number(profitFactor.toFixed(2)),
        totalTrades: trades.length,
        initialCapital,
        finalEquity: Number(finalEquity.toFixed(2)),
        avg_trade_return_pct: quantBundle.quantstats_metrics.avg_trade_return_pct,
        ...quantBundle.investor_metrics,
      },
      quantstats_metrics: quantBundle.quantstats_metrics,
      investor_metrics: quantBundle.investor_metrics,
      equityCurve,
      drawdownCurve,
      trades,
    },
  };
}
