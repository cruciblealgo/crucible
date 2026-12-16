import { calculateMarketFees } from './fee-calculator';
import { computeExtendedQuantMetrics } from './quant-metrics';

/**
 * Authentic Daily Cash-Equity Backtest Fallback
 *
 * Used when the EC2 backtest runner returns <= 1 bar for `1d` / `1w`
 * daily-candle strategies. Fetches real historical daily OHLCV candles from
 * Yahoo Finance (with warmup bars for indicators) and simulates entries,
 * stop-loss, and target-profit bar-by-bar.
 */

export interface DailyCandle {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const INDEX_TICKER_MAP: Record<string, string> = {
  NIFTY50: '^NSEI',
  NIFTY: '^NSEI',
  SENSEX: '^BSESN',
  INDIAVIX: '^INDIAVIX',
};

function resolveYahooSymbol(rawSymbol: string, exchange?: string): string {
  const clean = String(rawSymbol || 'RELIANCE').trim().toUpperCase().replace(/^NSE:|^BSE:/, '');
  if (INDEX_TICKER_MAP[clean]) return INDEX_TICKER_MAP[clean];
  if (clean.endsWith('.NS') || clean.endsWith('.BO') || clean.startsWith('^')) return clean;
  const ex = String(exchange || '').toUpperCase();
  if (ex === 'NASDAQ' || ex === 'NYSE' || ex === 'ARCA' || ex === 'US') return clean;
  if (ex === 'BSE') return `${clean}.BO`;
  return `${clean}.NS`;
}

function periodToDays(period: string): number {
  const p = String(period || '3mo').toLowerCase();
  if (p === '1mo') return 30;
  if (p === '3mo') return 92;
  if (p === '6mo') return 183;
  if (p === '1y') return 365;
  if (p === '2y') return 730;
  if (p === '3y') return 1095;
  if (p === '5y') return 1825;
  return 92;
}

function fetchRangeForPeriod(period: string): string {
  const p = String(period || '3mo').toLowerCase();
  if (p === '1mo' || p === '3mo' || p === '6mo') return '1y';
  if (p === '1y') return '2y';
  return '5y';
}

export async function fetchYahooDailyCandles(
  symbol: string,
  exchange: string | undefined,
  period: string,
  interval = '1d'
): Promise<DailyCandle[]> {
  const ticker = resolveYahooSymbol(symbol, exchange);
  const range = fetchRangeForPeriod(period);
  const yahooInterval = interval === '1w' ? '1wk' : '1d';
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=${yahooInterval}&range=${range}`;

  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CrucibleQuant/1.0)' },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];

  const json = await res.json().catch(() => null);
  const result = json?.chart?.result?.[0];
  const timestamps: number[] = Array.isArray(result?.timestamp) ? result.timestamp : [];
  const quote = result?.indicators?.quote?.[0];
  if (!timestamps.length || !quote) return [];

  const candles: DailyCandle[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const close = Number(quote.close?.[i]);
    const open = Number(quote.open?.[i] ?? close);
    const high = Number(quote.high?.[i] ?? close);
    const low = Number(quote.low?.[i] ?? close);
    const volume = Number(quote.volume?.[i] ?? 0);
    if (!Number.isFinite(close) || close <= 0) continue;
    candles.push({
      date: new Date(timestamps[i] * 1000).toISOString().slice(0, 10),
      open: Number.isFinite(open) ? open : close,
      high: Number.isFinite(high) ? high : close,
      low: Number.isFinite(low) ? low : close,
      close,
      volume: Number.isFinite(volume) ? volume : 0,
    });
  }
  return candles;
}

function computeSMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function computeEMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let ema = sum / period;
  out[period - 1] = ema;
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function computeRSI(values: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum -= diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

function seriesForSpec(
  spec: any,
  closes: number[]
): Array<number | null> {
  if (typeof spec === 'number') return closes.map(() => spec);
  if (typeof spec === 'string' && !Number.isNaN(Number(spec))) {
    const num = Number(spec);
    return closes.map(() => num);
  }
  const indicator = String(spec?.indicator || spec?.type || 'PRICE').toUpperCase();
  const period = Number(spec?.params?.period ?? spec?.period ?? 14);
  if (indicator === 'EMA') return computeEMA(closes, period);
  if (indicator === 'SMA' || indicator === 'MA') return computeSMA(closes, period);
  if (indicator === 'RSI') return computeRSI(closes, period);
  return closes;
}

function evaluateCondition(cond: any, idx: number, closes: number[]): boolean {
  if (!cond || idx < 1) return false;
  const left = seriesForSpec(cond, closes);
  const rightSpec = cond.compare_to ?? cond.right ?? cond.value ?? 0;
  const right =
    typeof rightSpec === 'object' && rightSpec !== null
      ? seriesForSpec(rightSpec, closes)
      : seriesForSpec(
          cond.compare_to_indicator
            ? { indicator: cond.compare_to_indicator, params: cond.compare_to_params || {} }
            : rightSpec,
          closes
        );

  const lCurr = left[idx];
  const rCurr = right[idx];
  const lPrev = left[idx - 1];
  const rPrev = right[idx - 1];
  if (lCurr == null || rCurr == null) return false;

  const op = String(cond.operator || 'GREATER_THAN').toUpperCase();
  if (op === 'CROSSES_ABOVE' || op === 'CROSS_ABOVE') {
    return lPrev != null && rPrev != null && lPrev <= rPrev && lCurr > rCurr;
  }
  if (op === 'CROSSES_BELOW' || op === 'CROSS_BELOW') {
    return lPrev != null && rPrev != null && lPrev >= rPrev && lCurr < rCurr;
  }
  if (op === 'GREATER_THAN' || op === 'GT' || op === '>') return lCurr > rCurr;
  if (op === 'GREATER_THAN_OR_EQUAL' || op === 'GTE' || op === '>=') return lCurr >= rCurr;
  if (op === 'LESS_THAN' || op === 'LT' || op === '<') return lCurr < rCurr;
  if (op === 'LESS_THAN_OR_EQUAL' || op === 'LTE' || op === '<=') return lCurr <= rCurr;
  if (op === 'EQUALS' || op === 'EQ' || op === '==') return Math.abs(lCurr - rCurr) < 1e-6;
  return lCurr > rCurr;
}

function evaluateEntry(strategyIR: any, idx: number, closes: number[]): boolean {
  const groups = Array.isArray(strategyIR?.entry_conditions) ? strategyIR.entry_conditions : [];
  if (groups.length === 0) return false;
  return groups.some((group: any) => {
    const conds = Array.isArray(group?.conditions) ? group.conditions : [group];
    const logic = String(group?.logic || group?.operator || 'AND').toUpperCase();
    if (logic === 'OR') return conds.some((c: any) => evaluateCondition(c, idx, closes));
    return conds.every((c: any) => evaluateCondition(c, idx, closes));
  });
}

export async function runDailyEquityBacktest(options: {
  strategyIR: any;
  period: string;
  capital: number;
}) {
  const { strategyIR, period, capital } = options;
  const symbol = String(strategyIR?.market?.symbols?.[0] || strategyIR?.symbol || 'RELIANCE');
  const exchange = String(strategyIR?.market?.exchange || 'NSE');
  const interval = String(strategyIR?.timeframe?.candle_interval || '1d');

  const candles = await fetchYahooDailyCandles(symbol, exchange, period, interval);
  if (candles.length < 5) {
    return null;
  }

  const closes = candles.map((c) => c.close);
  const cutoffDate = new Date(Date.now() - periodToDays(period) * 86400_000).toISOString().slice(0, 10);
  let startIdx = candles.findIndex((c) => c.date >= cutoffDate);
  if (startIdx < 1) startIdx = Math.min(25, Math.floor(candles.length / 3));

  const slPct = Number(strategyIR?.risk_management?.stop_loss?.value ?? strategyIR?.risk_management?.stop_loss_pct ?? 3) / 100;
  const tpPct = Number(strategyIR?.risk_management?.target_profit?.value ?? strategyIR?.risk_management?.take_profit_pct ?? 7) / 100;

  const exUpper = exchange.toUpperCase();
  const isUS = ['NASDAQ', 'NYSE', 'NYSE_ARCA', 'NYSE_AMERICAN', 'BATS', 'US_EQUITY', 'US'].includes(exUpper);
  const barsPerYear = interval === '1w' ? 52 : 252;

  let cash = capital;
  let position: { entryDate: string; entryPrice: number; qty: number; entryBarIdx: number } | null = null;
  const trades: any[] = [];
  const equityCurve: Array<{ date: string; equity: number; drawdown_pct: number }> = [];
  const drawdownCurve: Array<{ date: string; drawdown_pct: number }> = [];
  let barsInPosition = 0;

  let peak = capital;
  for (let i = startIdx; i < candles.length; i++) {
    const bar = candles[i];

    if (position) {
      const stopPrice = slPct > 0 ? position.entryPrice * (1 - slPct) : 0;
      const targetPrice = tpPct > 0 ? position.entryPrice * (1 + tpPct) : Infinity;

      let exitPrice: number | null = null;
      let exitReason = '';
      if (slPct > 0 && bar.low <= stopPrice) {
        exitPrice = Math.min(bar.open, stopPrice);
        exitReason = 'STOP_LOSS';
      } else if (tpPct > 0 && bar.high >= targetPrice) {
        exitPrice = Math.max(bar.open, targetPrice);
        exitReason = 'TARGET_PROFIT';
      }

      if (exitPrice !== null) {
        const entryNotional = position.entryPrice * position.qty;
        const exitNotional = exitPrice * position.qty;
        const grossPnl = (exitPrice - position.entryPrice) * position.qty;
        const feeCalc = await calculateMarketFees({
          market: isUS ? 'US' : 'INDIA',
          grossSellNotional: exitNotional,
          grossBuyNotional: entryNotional,
          totalSellShares: position.qty,
          tradeDate: new Date(bar.date),
        });
        const fees = feeCalc.total_fee_deducted;
        const netPnl = grossPnl - fees;
        const pnlPct = entryNotional > 0 ? (netPnl / entryNotional) * 100 : 0;
        cash += exitNotional - fees;
        const entryMs = Date.parse(position.entryDate);
        const exitMs = Date.parse(bar.date);
        const holdingDays =
          Number.isFinite(entryMs) && Number.isFinite(exitMs) && exitMs >= entryMs
            ? Math.max(0, Number(((exitMs - entryMs) / 86400_000).toFixed(1)))
            : i - position.entryBarIdx;
        trades.push({
          entry_date: position.entryDate,
          exit_date: bar.date,
          date: bar.date,
          side: 'BUY',
          symbol,
          quantity: position.qty,
          entry_price: Number(position.entryPrice.toFixed(2)),
          exit_price: Number(exitPrice.toFixed(2)),
          gross_pnl: Number(grossPnl.toFixed(2)),
          cost_fees: Number(fees.toFixed(2)),
          fees: Number(fees.toFixed(2)),
          pnl: Number(netPnl.toFixed(2)),
          pnl_pct: Number(pnlPct.toFixed(2)),
          holding_bars: Math.max(1, i - position.entryBarIdx),
          holding_days: holdingDays,
          exit_reason: exitReason,
        });
        position = null;
      }
    }

    if (!position && evaluateEntry(strategyIR, i, closes)) {
      const qty = Math.max(1, Math.floor((cash * 0.95) / bar.close));
      const cost = qty * bar.close;
      if (qty > 0 && cost <= cash) {
        cash -= cost;
        position = { entryDate: bar.date, entryPrice: bar.close, qty, entryBarIdx: i };
      }
    }

    if (position) barsInPosition += 1;

    const equity = cash + (position ? position.qty * bar.close : 0);
    if (equity > peak) peak = equity;
    const ddPct = peak > 0 ? ((equity - peak) / peak) * 100 : 0;
    equityCurve.push({ date: bar.date, equity: Number(equity.toFixed(2)), drawdown_pct: Number(ddPct.toFixed(2)) });
    drawdownCurve.push({ date: bar.date, drawdown_pct: Number(ddPct.toFixed(2)) });
  }

  // Close open position at final bar for tearsheet accounting
  if (position && candles.length > 0) {
    const lastBar = candles[candles.length - 1];
    const entryNotional = position.entryPrice * position.qty;
    const exitNotional = lastBar.close * position.qty;
    const grossPnl = (lastBar.close - position.entryPrice) * position.qty;
    const feeCalc = await calculateMarketFees({
      market: isUS ? 'US' : 'INDIA',
      grossSellNotional: exitNotional,
      grossBuyNotional: entryNotional,
      totalSellShares: position.qty,
      tradeDate: new Date(lastBar.date),
    });
    const fees = feeCalc.total_fee_deducted;
    const netPnl = grossPnl - fees;
    const pnlPct = entryNotional > 0 ? (netPnl / entryNotional) * 100 : 0;
    const entryMs = Date.parse(position.entryDate);
    const exitMs = Date.parse(lastBar.date);
    const holdingDays =
      Number.isFinite(entryMs) && Number.isFinite(exitMs) && exitMs >= entryMs
        ? Math.max(0, Number(((exitMs - entryMs) / 86400_000).toFixed(1)))
        : candles.length - 1 - position.entryBarIdx;
    trades.push({
      entry_date: position.entryDate,
      exit_date: lastBar.date,
      date: lastBar.date,
      side: 'BUY',
      symbol,
      quantity: position.qty,
      entry_price: Number(position.entryPrice.toFixed(2)),
      exit_price: Number(lastBar.close.toFixed(2)),
      gross_pnl: Number(grossPnl.toFixed(2)),
      cost_fees: Number(fees.toFixed(2)),
      fees: Number(fees.toFixed(2)),
      pnl: Number(netPnl.toFixed(2)),
      pnl_pct: Number(pnlPct.toFixed(2)),
      holding_bars: Math.max(1, candles.length - 1 - position.entryBarIdx),
      holding_days: holdingDays,
      exit_reason: 'MARK_TO_MARKET',
    });
  }

  const finalEquity = equityCurve.length > 0 ? equityCurve[equityCurve.length - 1].equity : capital;
  const totalReturnPct = Number((((finalEquity - capital) / capital) * 100).toFixed(2));
  const years = Math.max(0.1, equityCurve.length / barsPerYear);
  const cagrPct = Number(((Math.pow(Math.max(0.01, finalEquity / capital), 1 / years) - 1) * 100).toFixed(2));
  const maxDrawdownPct = Number(
    Math.min(0, ...drawdownCurve.map((d) => d.drawdown_pct)).toFixed(2)
  );
  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl <= 0);
  const winRatePct = trades.length > 0 ? Number(((wins.length / trades.length) * 100).toFixed(2)) : 0;
  const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const profitFactor = grossLoss > 0 ? Number((grossWin / grossLoss).toFixed(2)) : 0;

  const dailyReturns: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    const prev = equityCurve[i - 1].equity;
    if (prev > 0) dailyReturns.push((equityCurve[i].equity - prev) / prev);
  }
  const meanRet = dailyReturns.length ? dailyReturns.reduce((a, b) => a + b, 0) / dailyReturns.length : 0;
  const variance =
    dailyReturns.length > 1
      ? dailyReturns.reduce((s, r) => s + (r - meanRet) ** 2, 0) / (dailyReturns.length - 1)
      : 0;
  const stdDev = Math.sqrt(variance);
  const sharpe = stdDev > 0 ? Number(((meanRet / stdDev) * Math.sqrt(barsPerYear)).toFixed(2)) : 0;

  const quantBundle = computeExtendedQuantMetrics({
    equityCurve: equityCurve.map((pt) => ({ date: pt.date, equity: pt.equity })),
    trades: trades.map((t) => ({
      pnl: t.pnl,
      pnlPct: t.pnl_pct,
      returnPct: t.pnl_pct,
      grossPnl: t.gross_pnl,
      fees: t.fees,
      entryDate: t.entry_date,
      exitDate: t.exit_date,
      holdingBars: t.holding_bars,
      holdingDays: t.holding_days,
    })),
    initialCapital: capital,
    cagrPct,
    maxDrawdownPct,
    barsPerYear,
    totalBars: equityCurve.length,
    barsInPosition,
  });

  return {
    success: true,
    engine: 'CRUCIBLE_DAILY_CASH_ENGINE',
    data_source: 'YAHOO_FINANCE_DAILY_OHLCV',
    strategyName: strategyIR?.meta?.name || `${symbol} Daily Strategy`,
    strategy_name: strategyIR?.meta?.name || `${symbol} Daily Strategy`,
    symbol,
    asset: symbol,
    timeframe: interval,
    metrics: {
      totalReturn: totalReturnPct,
      total_return_pct: totalReturnPct,
      cagr: cagrPct,
      annualized_return: cagrPct,
      sharpeRatio: sharpe,
      sharpe_ratio: sharpe,
      sortinoRatio: quantBundle.quantstats_metrics.sortino_ratio ?? 0,
      sortino_ratio: quantBundle.quantstats_metrics.sortino_ratio ?? 0,
      calmarRatio: quantBundle.quantstats_metrics.calmar_ratio ?? 0,
      calmar_ratio: quantBundle.quantstats_metrics.calmar_ratio ?? 0,
      maxDrawdown: Math.abs(maxDrawdownPct),
      max_drawdown_pct: Math.abs(maxDrawdownPct),
      winRate: winRatePct,
      win_rate_pct: winRatePct,
      profitFactor,
      profit_factor: profitFactor,
      totalTrades: trades.length,
      total_trades: trades.length,
      initialCapital: capital,
      finalEquity,
      avg_trade_return_pct: quantBundle.quantstats_metrics.avg_trade_return_pct,
      ...quantBundle.investor_metrics,
    },
    quantstats_metrics: quantBundle.quantstats_metrics,
    investor_metrics: quantBundle.investor_metrics,
    equityCurve,
    equity_curve: equityCurve,
    drawdownCurve,
    drawdown_profile: drawdownCurve,
    trades,
    trade_logs: trades,
    candles: candles.slice(startIdx),
  };
}
