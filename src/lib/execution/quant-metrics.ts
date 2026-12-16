/**
 * src/lib/execution/quant-metrics.ts
 *
 * Shared deterministic quantitative risk, tail, swing-trading, and portfolio
 * analytics engine. All metrics are derived strictly from realized equity
 * curves, closed trades, and aligned benchmark returns.
 *
 * Returns `null` whenever a metric is mathematically undefined or lacks
 * sufficient sample observations — never fabricates or guesses defaults.
 */

export interface QuantMetricsEquityPoint {
  date: string;
  equity: number;
  benchmark?: number;
}

export interface QuantMetricsTradeItem {
  pnl: number;
  pnlPct?: number;
  returnPct?: number;
  grossPnl?: number;
  fees?: number;
  entryDate?: string;
  exitDate?: string;
  holdingBars?: number;
  holdingDays?: number;
}

export interface ExtendedQuantStats {
  sortino_ratio: number | null;
  calmar_ratio: number | null;
  omega_ratio: number | null;
  tail_ratio: number | null;
  gain_pain_ratio: number | null;
  cvar_95: number | null;
  var_95: number | null;
  max_dd_duration_trades: number | null;
  avg_trade_return_pct: number | null;
  skew: number | null;
  kurtosis: number | null;
}

export interface InvestorSwingMetrics {
  expectancy_usd: number | null;
  expectancy_pct: number | null;
  payoff_ratio: number | null;
  avg_win_pct: number | null;
  avg_loss_pct: number | null;
  exposure_pct: number | null;
  avg_holding_days: number | null;
  avg_holding_bars: number | null;
  avg_trade_duration: string | null;
  max_dd_duration_days: number | null;
  ulcer_index: number | null;
  benchmark_beta: number | null;
  benchmark_alpha_pct: number | null;
  information_ratio: number | null;
  tracking_error_pct: number | null;
  annualized_turnover_pct: number | null;
  total_fees_paid: number;
  gross_pnl: number;
}

export interface ComputedQuantBundle {
  quantstats_metrics: ExtendedQuantStats;
  investor_metrics: InvestorSwingMetrics;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sorted[base + 1] ?? sorted[base];
  return sorted[base] + rest * (next - sorted[base]);
}

function parseDateMs(raw?: string): number | null {
  if (!raw) return null;
  const ts = Date.parse(raw);
  return Number.isFinite(ts) ? ts : null;
}

export function formatAvgHoldingDuration(avgDays: number | null): string | null {
  if (avgDays === null || !Number.isFinite(avgDays) || avgDays < 0) return null;
  if (avgDays < 1) {
    const hours = Math.max(1, Math.round(avgDays * 24));
    return `${hours}h`;
  }
  if (avgDays < 10) {
    return `${roundTo(avgDays, 1)} days`;
  }
  return `${Math.round(avgDays)} days`;
}

export function computeExtendedQuantMetrics(input: {
  equityCurve: QuantMetricsEquityPoint[];
  trades: QuantMetricsTradeItem[];
  initialCapital: number;
  cagrPct: number;
  maxDrawdownPct: number;
  barsPerYear?: number;
  totalBars?: number;
  barsInPosition?: number;
  benchmarkReturns?: number[];
  annualizedTurnoverPct?: number | null;
}): ComputedQuantBundle {
  const {
    equityCurve,
    trades,
    initialCapital,
    cagrPct,
    maxDrawdownPct,
    barsPerYear = 252,
    totalBars = equityCurve.length,
    barsInPosition,
    benchmarkReturns,
    annualizedTurnoverPct = null,
  } = input;

  // 1. Periodic Returns from Equity Curve
  const periodicReturns: number[] = [];
  const alignedBenchReturns: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    const prevEq = equityCurve[i - 1]?.equity;
    const currEq = equityCurve[i]?.equity;
    if (Number.isFinite(prevEq) && Number.isFinite(currEq) && prevEq > 0) {
      const r = (currEq - prevEq) / prevEq;
      periodicReturns.push(r);

      const prevBench = equityCurve[i - 1]?.benchmark;
      const currBench = equityCurve[i]?.benchmark;
      if (
        benchmarkReturns &&
        Number.isFinite(benchmarkReturns[i - 1])
      ) {
        alignedBenchReturns.push(benchmarkReturns[i - 1]);
      } else if (
        Number.isFinite(prevBench) &&
        Number.isFinite(currBench) &&
        (prevBench as number) > 0
      ) {
        alignedBenchReturns.push(((currBench as number) - (prevBench as number)) / (prevBench as number));
      }
    }
  }

  const nRet = periodicReturns.length;
  const meanRet = nRet > 0 ? periodicReturns.reduce((a, b) => a + b, 0) / nRet : 0;

  // Sortino: downside deviation over ALL N periods (MAR = 0)
  const downsideSqSum = periodicReturns.reduce((acc, r) => acc + (r < 0 ? r * r : 0), 0);
  const downDev = nRet > 0 ? Math.sqrt(downsideSqSum / nRet) : 0;
  const sortino_ratio =
    nRet >= 2 && downDev > 1e-12 ? roundTo((meanRet / downDev) * Math.sqrt(barsPerYear), 2) : null;

  const absMaxDd = Math.abs(maxDrawdownPct);
  const calmar_ratio =
    absMaxDd > 1e-9 && Number.isFinite(cagrPct) ? roundTo(cagrPct / absMaxDd, 2) : null;

  // Omega Ratio & Gain/Pain (MAR = 0)
  const sumPos = periodicReturns.reduce((acc, r) => acc + (r > 0 ? r : 0), 0);
  const sumNegAbs = Math.abs(periodicReturns.reduce((acc, r) => acc + (r < 0 ? r : 0), 0));
  const omega_ratio = nRet >= 2 && sumNegAbs > 1e-12 ? roundTo(sumPos / sumNegAbs, 2) : null;

  // Monthly Gain/Pain if >= 2 months with losses, else periodic Gain/Pain
  const monthlyReturnsMap = new Map<string, { first: number; last: number }>();
  for (const pt of equityCurve) {
    const key = String(pt.date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(key) || !Number.isFinite(pt.equity) || pt.equity <= 0) continue;
    const existing = monthlyReturnsMap.get(key);
    if (!existing) {
      monthlyReturnsMap.set(key, { first: pt.equity, last: pt.equity });
    } else {
      existing.last = pt.equity;
    }
  }
  const monthKeys = Array.from(monthlyReturnsMap.keys()).sort();
  const monthlyRets: number[] = [];
  let prevMonthEnd: number | null = null;
  for (const k of monthKeys) {
    const b = monthlyReturnsMap.get(k)!;
    const base = prevMonthEnd ?? b.first;
    if (base > 0) monthlyRets.push((b.last - base) / base);
    prevMonthEnd = b.last;
  }
  const gpSource = monthlyRets.length >= 3 ? monthlyRets : periodicReturns;
  const gpPos = gpSource.reduce((acc, r) => acc + (r > 0 ? r : 0), 0);
  const gpNegAbs = Math.abs(gpSource.reduce((acc, r) => acc + (r < 0 ? r : 0), 0));
  const gain_pain_ratio = gpSource.length >= 2 && gpNegAbs > 1e-12 ? roundTo(gpPos / gpNegAbs, 2) : null;

  // Tail Ratio, VaR 95%, CVaR 95% (require >= 20 observations for meaningful 5% tails)
  let tail_ratio: number | null = null;
  let var_95: number | null = null;
  let cvar_95: number | null = null;
  if (nRet >= 20) {
    const sorted = [...periodicReturns].sort((a, b) => a - b);
    const p5 = quantile(sorted, 0.05);
    const p95 = quantile(sorted, 0.95);
    var_95 = roundTo(p5, 4);
    const tailSlice = sorted.filter((r) => r <= p5);
    if (tailSlice.length > 0) {
      cvar_95 = roundTo(tailSlice.reduce((a, b) => a + b, 0) / tailSlice.length, 4);
    }
    if (Math.abs(p5) > 1e-12) {
      tail_ratio = roundTo(Math.abs(p95) / Math.abs(p5), 2);
    }
  }

  // Sample Skewness & Excess Kurtosis (require >= 10 observations and non-zero variance)
  let skew: number | null = null;
  let kurtosis: number | null = null;
  if (nRet >= 10) {
    const variance = periodicReturns.reduce((acc, r) => acc + (r - meanRet) ** 2, 0) / (nRet - 1);
    const std = Math.sqrt(variance);
    if (std > 1e-12) {
      const m3 = periodicReturns.reduce((acc, r) => acc + ((r - meanRet) / std) ** 3, 0);
      const m4 = periodicReturns.reduce((acc, r) => acc + ((r - meanRet) / std) ** 4, 0);
      skew = roundTo((nRet / ((nRet - 1) * (nRet - 2))) * m3, 2);
      const term1 = ((nRet * (nRet + 1)) / ((nRet - 1) * (nRet - 2) * (nRet - 3))) * m4;
      const term2 = (3 * (nRet - 1) ** 2) / ((nRet - 2) * (nRet - 3));
      kurtosis = roundTo(term1 - term2, 2);
    }
  }

  // Drawdown Duration in Trades & Ulcer Index & Calendar Days Underwater
  let max_dd_duration_trades: number | null = null;
  if (trades.length > 0) {
    let cumTradeEq = initialCapital;
    let peakTradeEq = initialCapital;
    let currentUnderwaterTrades = 0;
    let maxUnderwaterTrades = 0;
    for (const t of trades) {
      cumTradeEq += Number(t.pnl ?? 0);
      if (cumTradeEq >= peakTradeEq) {
        peakTradeEq = cumTradeEq;
        currentUnderwaterTrades = 0;
      } else {
        currentUnderwaterTrades += 1;
        if (currentUnderwaterTrades > maxUnderwaterTrades) {
          maxUnderwaterTrades = currentUnderwaterTrades;
        }
      }
    }
    max_dd_duration_trades = maxUnderwaterTrades;
  }

  let ulcer_index: number | null = null;
  let max_dd_duration_days: number | null = null;
  if (equityCurve.length >= 2) {
    let peakEq = equityCurve[0].equity;
    let peakTs = parseDateMs(equityCurve[0].date);
    let ddSqSum = 0;
    let maxDaysUnderwater = 0;

    for (let i = 0; i < equityCurve.length; i++) {
      const eq = equityCurve[i].equity;
      const ts = parseDateMs(equityCurve[i].date);
      if (eq >= peakEq) {
        if (peakTs !== null && ts !== null && ts > peakTs) {
          const days = Math.round((ts - peakTs) / (1000 * 60 * 60 * 24));
          if (days > maxDaysUnderwater) maxDaysUnderwater = days;
        }
        peakEq = eq;
        peakTs = ts;
      } else {
        const ddPct = peakEq > 0 ? ((eq - peakEq) / peakEq) * 100 : 0;
        ddSqSum += ddPct * ddPct;
        if (peakTs !== null && ts !== null && ts > peakTs) {
          const days = Math.round((ts - peakTs) / (1000 * 60 * 60 * 24));
          if (days > maxDaysUnderwater) maxDaysUnderwater = days;
        }
      }
    }
    ulcer_index = roundTo(Math.sqrt(ddSqSum / equityCurve.length), 2);
    if (peakTs !== null) {
      max_dd_duration_days = maxDaysUnderwater;
    }
  }

  // Trade-level Swing / Investor Metrics
  const tradeReturnsPct = trades
    .map((t) => Number(t.returnPct ?? t.pnlPct ?? NaN))
    .filter((v) => Number.isFinite(v));
  const avg_trade_return_pct =
    tradeReturnsPct.length > 0
      ? roundTo(tradeReturnsPct.reduce((a, b) => a + b, 0) / tradeReturnsPct.length, 2)
      : null;

  const winningTrades = trades.filter((t) => Number(t.pnl ?? 0) > 0);
  const losingTrades = trades.filter((t) => Number(t.pnl ?? 0) < 0);

  const avgWinUsd =
    winningTrades.length > 0
      ? winningTrades.reduce((s, t) => s + Number(t.pnl || 0), 0) / winningTrades.length
      : 0;
  const avgLossUsd =
    losingTrades.length > 0
      ? Math.abs(losingTrades.reduce((s, t) => s + Number(t.pnl || 0), 0) / losingTrades.length)
      : 0;

  const winPcts = winningTrades
    .map((t) => Number(t.returnPct ?? t.pnlPct ?? NaN))
    .filter(Number.isFinite);
  const lossPcts = losingTrades
    .map((t) => Math.abs(Number(t.returnPct ?? t.pnlPct ?? NaN)))
    .filter(Number.isFinite);

  const avg_win_pct = winPcts.length > 0 ? roundTo(winPcts.reduce((a, b) => a + b, 0) / winPcts.length, 2) : null;
  const avg_loss_pct = lossPcts.length > 0 ? roundTo(lossPcts.reduce((a, b) => a + b, 0) / lossPcts.length, 2) : null;
  const payoff_ratio =
    avg_win_pct !== null && avg_loss_pct !== null && avg_loss_pct > 1e-9
      ? roundTo(avg_win_pct / avg_loss_pct, 2)
      : null;

  const winRateDec = trades.length > 0 ? winningTrades.length / trades.length : 0;
  const lossRateDec = trades.length > 0 ? losingTrades.length / trades.length : 0;

  const expectancy_usd =
    trades.length > 0 ? roundTo(winRateDec * avgWinUsd - lossRateDec * avgLossUsd, 2) : null;
  const expectancy_pct =
    trades.length > 0 && (winPcts.length > 0 || lossPcts.length > 0)
      ? roundTo(winRateDec * (avg_win_pct ?? 0) - lossRateDec * (avg_loss_pct ?? 0), 2)
      : null;

  // Exposure & Holding Period
  const exposure_pct =
    barsInPosition !== undefined && totalBars > 0
      ? roundTo(Math.min(100, Math.max(0, (barsInPosition / totalBars) * 100)), 1)
      : null;

  const holdingDaysList: number[] = [];
  const holdingBarsList: number[] = [];
  for (const t of trades) {
    if (typeof t.holdingDays === 'number' && Number.isFinite(t.holdingDays) && t.holdingDays >= 0) {
      holdingDaysList.push(t.holdingDays);
    } else {
      const startMs = parseDateMs(t.entryDate);
      const endMs = parseDateMs(t.exitDate);
      if (startMs !== null && endMs !== null && endMs >= startMs) {
        holdingDaysList.push((endMs - startMs) / (1000 * 60 * 60 * 24));
      }
    }
    if (typeof t.holdingBars === 'number' && Number.isFinite(t.holdingBars) && t.holdingBars >= 0) {
      holdingBarsList.push(t.holdingBars);
    }
  }
  const avg_holding_days =
    holdingDaysList.length > 0
      ? roundTo(holdingDaysList.reduce((a, b) => a + b, 0) / holdingDaysList.length, 1)
      : null;
  const avg_holding_bars =
    holdingBarsList.length > 0
      ? roundTo(holdingBarsList.reduce((a, b) => a + b, 0) / holdingBarsList.length, 1)
      : null;

  // Benchmark Beta, Alpha, Tracking Error, Information Ratio
  let benchmark_beta: number | null = null;
  let benchmark_alpha_pct: number | null = null;
  let information_ratio: number | null = null;
  let tracking_error_pct: number | null = null;

  if (alignedBenchReturns.length === periodicReturns.length && periodicReturns.length >= 10) {
    const n = periodicReturns.length;
    const meanBench = alignedBenchReturns.reduce((a, b) => a + b, 0) / n;
    let cov = 0;
    let varBench = 0;
    const activeReturns: number[] = [];

    for (let i = 0; i < n; i++) {
      const ds = periodicReturns[i] - meanRet;
      const db = alignedBenchReturns[i] - meanBench;
      cov += ds * db;
      varBench += db * db;
      activeReturns.push(periodicReturns[i] - alignedBenchReturns[i]);
    }
    if (varBench > 1e-12) {
      const beta = cov / varBench;
      benchmark_beta = roundTo(beta, 2);
      benchmark_alpha_pct = roundTo((meanRet - beta * meanBench) * barsPerYear * 100, 2);
    }
    const meanActive = activeReturns.reduce((a, b) => a + b, 0) / n;
    const activeVar = activeReturns.reduce((a, r) => a + (r - meanActive) ** 2, 0) / (n - 1);
    const activeStd = Math.sqrt(activeVar);
    if (activeStd > 1e-12) {
      tracking_error_pct = roundTo(activeStd * Math.sqrt(barsPerYear) * 100, 2);
      information_ratio = roundTo((meanActive / activeStd) * Math.sqrt(barsPerYear), 2);
    }
  }

  const total_fees_paid = roundTo(
    trades.reduce((acc, t) => acc + (Number.isFinite(Number(t.fees)) ? Number(t.fees) : 0), 0),
    2
  );
  const lastEquity = equityCurve[equityCurve.length - 1]?.equity ?? initialCapital;
  const netTotalPnl = lastEquity - initialCapital;
  const gross_pnl = roundTo(netTotalPnl + total_fees_paid, 2);

  return {
    quantstats_metrics: {
      sortino_ratio,
      calmar_ratio,
      omega_ratio,
      tail_ratio,
      gain_pain_ratio,
      cvar_95,
      var_95,
      max_dd_duration_trades,
      avg_trade_return_pct,
      skew,
      kurtosis,
    },
    investor_metrics: {
      expectancy_usd,
      expectancy_pct,
      payoff_ratio,
      avg_win_pct,
      avg_loss_pct,
      exposure_pct,
      avg_holding_days,
      avg_holding_bars,
      avg_trade_duration: formatAvgHoldingDuration(avg_holding_days),
      max_dd_duration_days,
      ulcer_index,
      benchmark_beta,
      benchmark_alpha_pct,
      information_ratio,
      tracking_error_pct,
      annualized_turnover_pct: annualizedTurnoverPct,
      total_fees_paid,
      gross_pnl,
    },
  };
}
