/**
 * Authentic RIA Portfolio Risk & Benchmark Analytics
 * ===================================================
 * Pure deterministic math module computing institutional portfolio metrics
 * from date-aligned equity curves, benchmark prices, and asset return series.
 *
 * Fail-closed: whenever a denominator is zero or sample size is insufficient,
 * the metric returns `null` rather than fabricating a number.
 */

export interface RiaMetricsInput {
  dates: string[];
  portfolioEquityCurve: number[];
  benchmarkCloses: number[];
  benchmarkSymbol: string;
  riskFreeRateAnnualPct: number;
  weightsBySymbol: Record<string, number>; // percentages 0-100
  assetReturnsBySymbol: Record<string, number[]>; // aligned daily simple returns
}

export interface DrawdownPoint {
  date: string;
  drawdownPct: number; // <= 0
}

export interface CorrelationMatrix {
  symbols: string[];
  matrix: Array<Array<number | null>>;
}

export interface RiaPortfolioMetrics {
  benchmarkSymbol: string;
  riskFreeRateUsed: number;
  tradingDays: number;
  cagr: number | null;
  benchmarkCagr: number | null;
  annualizedVolatility: number | null;
  downsideDeviation: number | null;
  sharpe: number | null;
  sortino: number | null;
  calmar: number | null;
  maxDrawdown: number | null; // positive magnitude % (e.g. 14.2 means -14.2%)
  maxDrawdownDurationDays: number;
  recoveryDays: number | null;
  var95: number | null; // positive loss magnitude % (e.g. 1.85 means -1.85% daily VaR)
  cvar95: number | null; // positive loss magnitude % (Expected Shortfall)
  beta: number | null;
  alpha: number | null; // annualized Jensen's Alpha %
  rSquared: number | null;
  trackingError: number | null; // annualized %
  informationRatio: number | null;
  upCapture: number | null; // %
  downCapture: number | null; // %
  hhiEffectiveBets: number | null;
  top3ConcentrationPct: number;
  riskContributionBySymbol: Record<string, number | null>; // % summing to ~100
  correlationMatrix: CorrelationMatrix;
  benchmarkCurve: number[]; // normalized to initial portfolio capital
  drawdownSeries: DrawdownPoint[];
}

function round(val: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function sampleStdDev(arr: number[]): number | null {
  if (arr.length < 2) return null;
  const m = mean(arr);
  const variance = arr.reduce((acc, x) => acc + (x - m) ** 2, 0) / (arr.length - 1);
  if (!Number.isFinite(variance) || variance < 0) return null;
  return Math.sqrt(variance);
}

function pearsonCorrelation(a: number[], b: number[]): number | null {
  const n = Math.min(a.length, b.length);
  if (n < 3) return null;
  const ma = mean(a.slice(0, n));
  const mb = mean(b.slice(0, n));
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < n; i += 1) {
    const da = a[i] - ma;
    const db = b[i] - mb;
    cov += da * db;
    va += da * da;
    vb += db * db;
  }
  const denom = Math.sqrt(va * vb);
  if (!Number.isFinite(denom) || denom <= 1e-12) return null;
  const corr = cov / denom;
  return Math.max(-1, Math.min(1, corr));
}

export function computeConcentrationMetrics(weightsBySymbol: Record<string, number>): {
  hhiEffectiveBets: number | null;
  top3ConcentrationPct: number;
} {
  const weights = Object.values(weightsBySymbol).filter(
    (w) => typeof w === 'number' && Number.isFinite(w) && w > 0
  );
  const sum = weights.reduce((a, b) => a + b, 0);
  if (weights.length === 0 || sum <= 0) {
    return { hhiEffectiveBets: null, top3ConcentrationPct: 0 };
  }
  const normalized = weights.map((w) => w / sum);
  const hhi = normalized.reduce((acc, w) => acc + w * w, 0);
  const hhiEffectiveBets = hhi > 0 ? round(1 / hhi, 2) : null;
  const sortedDesc = [...weights].sort((a, b) => b - a);
  const top3ConcentrationPct = round(
    sortedDesc.slice(0, 3).reduce((a, b) => a + b, 0),
    1
  );
  return { hhiEffectiveBets, top3ConcentrationPct };
}

export function computeRiaPortfolioMetrics(input: RiaMetricsInput): RiaPortfolioMetrics {
  const {
    dates,
    portfolioEquityCurve,
    benchmarkCloses,
    benchmarkSymbol,
    riskFreeRateAnnualPct,
    weightsBySymbol,
    assetReturnsBySymbol,
  } = input;

  const n = Math.min(dates.length, portfolioEquityCurve.length, benchmarkCloses.length);
  const { hhiEffectiveBets, top3ConcentrationPct } =
    computeConcentrationMetrics(weightsBySymbol);

  const symbols = Object.keys(weightsBySymbol);
  const correlationMatrix: CorrelationMatrix = {
    symbols,
    matrix: symbols.map((symA) =>
      symbols.map((symB) => {
        if (symA === symB) return 1;
        const rA = assetReturnsBySymbol[symA] || [];
        const rB = assetReturnsBySymbol[symB] || [];
        const corr = pearsonCorrelation(rA, rB);
        return corr !== null ? round(corr, 2) : null;
      })
    ),
  };

  // Marginal Risk Contribution: RC_i = w_i * (Cov * w)_i / (w^T * Cov * w)
  const riskContributionBySymbol: Record<string, number | null> = {};
  const activeSymbols = symbols.filter(
    (s) => (weightsBySymbol[s] ?? 0) > 0 && (assetReturnsBySymbol[s]?.length ?? 0) >= 5
  );
  if (activeSymbols.length > 0) {
    const totalW = activeSymbols.reduce((acc, s) => acc + weightsBySymbol[s], 0);
    const wVec = activeSymbols.map((s) => weightsBySymbol[s] / Math.max(1e-12, totalW));
    const minLen = Math.min(...activeSymbols.map((s) => assetReturnsBySymbol[s].length));
    const means = activeSymbols.map((s) =>
      mean(assetReturnsBySymbol[s].slice(0, minLen))
    );
    const cov: number[][] = activeSymbols.map((_, i) =>
      activeSymbols.map((__, j) => {
        const ri = assetReturnsBySymbol[activeSymbols[i]];
        const rj = assetReturnsBySymbol[activeSymbols[j]];
        let sum = 0;
        for (let t = 0; t < minLen; t += 1) {
          sum += (ri[t] - means[i]) * (rj[t] - means[j]);
        }
        return sum / Math.max(1, minLen - 1);
      })
    );
    const marginal = cov.map((row) =>
      row.reduce((acc, c, j) => acc + c * wVec[j], 0)
    );
    const portVar = wVec.reduce((acc, wi, i) => acc + wi * marginal[i], 0);
    for (const sym of symbols) {
      const idx = activeSymbols.indexOf(sym);
      if (idx === -1 || portVar <= 1e-12) {
        riskContributionBySymbol[sym] = null;
      } else {
        riskContributionBySymbol[sym] = round(((wVec[idx] * marginal[idx]) / portVar) * 100, 1);
      }
    }
  } else {
    for (const sym of symbols) {
      riskContributionBySymbol[sym] = null;
    }
  }

  if (n < 2) {
    return {
      benchmarkSymbol,
      riskFreeRateUsed: riskFreeRateAnnualPct,
      tradingDays: n,
      cagr: null,
      benchmarkCagr: null,
      annualizedVolatility: null,
      downsideDeviation: null,
      sharpe: null,
      sortino: null,
      calmar: null,
      maxDrawdown: null,
      maxDrawdownDurationDays: 0,
      recoveryDays: null,
      var95: null,
      cvar95: null,
      beta: null,
      alpha: null,
      rSquared: null,
      trackingError: null,
      informationRatio: null,
      upCapture: null,
      downCapture: null,
      hhiEffectiveBets,
      top3ConcentrationPct,
      riskContributionBySymbol,
      correlationMatrix,
      benchmarkCurve: [],
      drawdownSeries: [],
    };
  }

  const initialCap = portfolioEquityCurve[0] > 0 ? portfolioEquityCurve[0] : 1;
  const benchStart = benchmarkCloses[0] > 0 ? benchmarkCloses[0] : 1;
  const benchmarkCurve = benchmarkCloses
    .slice(0, n)
    .map((c) => round((c / benchStart) * initialCap, 2));

  const portReturns: number[] = [];
  const benchReturns: number[] = [];
  for (let i = 1; i < n; i += 1) {
    const pPrev = portfolioEquityCurve[i - 1];
    const pCurr = portfolioEquityCurve[i];
    const bPrev = benchmarkCloses[i - 1];
    const bCurr = benchmarkCloses[i];
    if (pPrev > 0 && bPrev > 0) {
      portReturns.push((pCurr - pPrev) / pPrev);
      benchReturns.push((bCurr - bPrev) / bPrev);
    }
  }

  const years = (n - 1) / 252;
  const finalCap = portfolioEquityCurve[n - 1];
  const benchEnd = benchmarkCloses[n - 1];
  const cagrRaw =
    years > 0 && initialCap > 0 && finalCap > 0
      ? (Math.pow(finalCap / initialCap, 1 / years) - 1) * 100
      : null;
  const benchCagrRaw =
    years > 0 && benchStart > 0 && benchEnd > 0
      ? (Math.pow(benchEnd / benchStart, 1 / years) - 1) * 100
      : null;

  const dailyStd = sampleStdDev(portReturns);
  const annualizedVolRaw =
    dailyStd !== null ? dailyStd * Math.sqrt(252) * 100 : null;

  // Daily risk-free rate from annualized Rf %
  const rfDaily = Math.pow(1 + riskFreeRateAnnualPct / 100, 1 / 252) - 1;
  const downsideSq = portReturns.map((r) => {
    const diff = r - rfDaily;
    return diff < 0 ? diff * diff : 0;
  });
  const downsideMeanSq = downsideSq.length > 0 ? mean(downsideSq) : 0;
  const downsideDevRaw =
    downsideMeanSq > 0 ? Math.sqrt(downsideMeanSq) * Math.sqrt(252) * 100 : null;

  const sharpeRaw =
    cagrRaw !== null && annualizedVolRaw !== null && annualizedVolRaw > 1e-6
      ? (cagrRaw - riskFreeRateAnnualPct) / annualizedVolRaw
      : null;

  const sortinoRaw =
    cagrRaw !== null && downsideDevRaw !== null && downsideDevRaw > 1e-6
      ? (cagrRaw - riskFreeRateAnnualPct) / downsideDevRaw
      : null;

  // Drawdown, Max DD Duration, and Recovery Time
  let peak = portfolioEquityCurve[0];
  let peakIdx = 0;
  let maxDd = 0;
  let maxDdTroughIdx = 0;
  let maxDdPeakIdx = 0;
  let currentUnderwaterStart = 0;
  let maxDdDurationDays = 0;
  const drawdownSeries: DrawdownPoint[] = [];

  for (let i = 0; i < n; i += 1) {
    const val = portfolioEquityCurve[i];
    if (val >= peak) {
      peak = val;
      peakIdx = i;
      currentUnderwaterStart = i;
    }
    const ddPct = peak > 0 ? ((val - peak) / peak) * 100 : 0;
    drawdownSeries.push({ date: dates[i], drawdownPct: round(ddPct, 2) });

    const ddMag = Math.abs(ddPct);
    if (ddMag > maxDd) {
      maxDd = ddMag;
      maxDdTroughIdx = i;
      maxDdPeakIdx = peakIdx;
    }
    const underwaterDays = i - currentUnderwaterStart;
    if (underwaterDays > maxDdDurationDays) {
      maxDdDurationDays = underwaterDays;
    }
  }

  let recoveryDays: number | null = null;
  if (maxDd > 0) {
    const targetPeak = portfolioEquityCurve[maxDdPeakIdx];
    for (let i = maxDdTroughIdx + 1; i < n; i += 1) {
      if (portfolioEquityCurve[i] >= targetPeak) {
        recoveryDays = i - maxDdTroughIdx;
        break;
      }
    }
  } else {
    recoveryDays = 0;
  }

  const calmarRaw =
    cagrRaw !== null && maxDd > 1e-6 ? cagrRaw / maxDd : null;

  // Historical 95% Daily VaR & CVaR (Expected Shortfall)
  let var95: number | null = null;
  let cvar95: number | null = null;
  if (portReturns.length >= 20) {
    const sorted = [...portReturns].sort((a, b) => a - b);
    const cutoffIdx = Math.max(0, Math.floor(sorted.length * 0.05) - 1);
    const varThreshold = sorted[cutoffIdx];
    const tail = sorted.slice(0, cutoffIdx + 1);
    var95 = round(Math.max(0, -varThreshold * 100), 2);
    cvar95 = round(Math.max(0, -mean(tail) * 100), 2);
  }

  // Benchmark regression: Beta, Alpha, R², Tracking Error, Information Ratio
  let betaRaw: number | null = null;
  let alphaRaw: number | null = null;
  let rSquaredRaw: number | null = null;
  let trackingErrorRaw: number | null = null;
  let informationRatioRaw: number | null = null;
  let upCaptureRaw: number | null = null;
  let downCaptureRaw: number | null = null;

  if (portReturns.length >= 5 && benchReturns.length === portReturns.length) {
    const meanP = mean(portReturns);
    const meanB = mean(benchReturns);
    let covPB = 0;
    let varB = 0;
    for (let i = 0; i < portReturns.length; i += 1) {
      const dp = portReturns[i] - meanP;
      const db = benchReturns[i] - meanB;
      covPB += dp * db;
      varB += db * db;
    }

    if (varB > 1e-12) {
      betaRaw = covPB / varB;
      if (cagrRaw !== null && benchCagrRaw !== null) {
        alphaRaw =
          cagrRaw -
          riskFreeRateAnnualPct -
          betaRaw * (benchCagrRaw - riskFreeRateAnnualPct);
      }
    }

    const corr = pearsonCorrelation(portReturns, benchReturns);
    if (corr !== null) {
      rSquaredRaw = corr * corr;
    }

    const activeReturns = portReturns.map((r, i) => r - benchReturns[i]);
    const activeStd = sampleStdDev(activeReturns);
    if (activeStd !== null) {
      trackingErrorRaw = activeStd * Math.sqrt(252) * 100;
      if (
        trackingErrorRaw > 1e-6 &&
        cagrRaw !== null &&
        benchCagrRaw !== null
      ) {
        informationRatioRaw = (cagrRaw - benchCagrRaw) / trackingErrorRaw;
      }
    }

    // Up-Capture & Down-Capture (geometric compounded ratios on up/down benchmark days)
    let upPort = 1;
    let upBench = 1;
    let upCount = 0;
    let downPort = 1;
    let downBench = 1;
    let downCount = 0;

    for (let i = 0; i < benchReturns.length; i += 1) {
      if (benchReturns[i] > 0) {
        upPort *= 1 + portReturns[i];
        upBench *= 1 + benchReturns[i];
        upCount += 1;
      } else if (benchReturns[i] < 0) {
        downPort *= 1 + portReturns[i];
        downBench *= 1 + benchReturns[i];
        downCount += 1;
      }
    }

    if (upCount > 0 && Math.abs(upBench - 1) > 1e-9) {
      upCaptureRaw = ((upPort - 1) / (upBench - 1)) * 100;
    }
    if (downCount > 0 && Math.abs(downBench - 1) > 1e-9) {
      downCaptureRaw = ((downPort - 1) / (downBench - 1)) * 100;
    }
  }

  return {
    benchmarkSymbol,
    riskFreeRateUsed: round(riskFreeRateAnnualPct, 2),
    tradingDays: n,
    cagr: cagrRaw !== null ? round(cagrRaw, 2) : null,
    benchmarkCagr: benchCagrRaw !== null ? round(benchCagrRaw, 2) : null,
    annualizedVolatility: annualizedVolRaw !== null ? round(annualizedVolRaw, 2) : null,
    downsideDeviation: downsideDevRaw !== null ? round(downsideDevRaw, 2) : null,
    sharpe: sharpeRaw !== null ? round(sharpeRaw, 2) : null,
    sortino: sortinoRaw !== null ? round(sortinoRaw, 2) : null,
    calmar: calmarRaw !== null ? round(calmarRaw, 2) : null,
    maxDrawdown: round(maxDd, 2),
    maxDrawdownDurationDays: maxDdDurationDays,
    recoveryDays,
    var95,
    cvar95,
    beta: betaRaw !== null ? round(betaRaw, 2) : null,
    alpha: alphaRaw !== null ? round(alphaRaw, 2) : null,
    rSquared: rSquaredRaw !== null ? round(rSquaredRaw, 2) : null,
    trackingError: trackingErrorRaw !== null ? round(trackingErrorRaw, 2) : null,
    informationRatio: informationRatioRaw !== null ? round(informationRatioRaw, 2) : null,
    upCapture: upCaptureRaw !== null ? round(upCaptureRaw, 1) : null,
    downCapture: downCaptureRaw !== null ? round(downCaptureRaw, 1) : null,
    hhiEffectiveBets,
    top3ConcentrationPct,
    riskContributionBySymbol,
    correlationMatrix,
    benchmarkCurve,
    drawdownSeries,
  };
}
