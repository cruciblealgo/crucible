/**
 * Crucible Institutional Tier & Azure Deep-Audit Gating Module
 *
 * Protects production resources by ensuring heavy event-driven tick simulations
 * (LEAN engine, 10,000-path Monte Carlo, tick-by-tick order-book replay)
 * run ONLY when dedicated Azure compute clusters are armed.
 *
 * Default on current production VM: FALSE (Zero added server load).
 */

export interface InstitutionalTierConfig {
  isAzureClusterEnabled: boolean;
  clusterEndpoint: string | null;
  maxMonteCarloPaths: number;
  features: string[];
}

export function isAzureAuditEnabled(): boolean {
  if (typeof process === 'undefined' || !process.env) return false;
  const enabled = process.env.NEXT_PUBLIC_ENABLE_AZURE_DEEP_AUDIT === 'true' || process.env.ENABLE_AZURE_DEEP_AUDIT === 'true';
  const endpoint = process.env.NEXT_PUBLIC_AZURE_DEEP_AUDIT_ENDPOINT || process.env.AZURE_DEEP_AUDIT_ENDPOINT;
  return Boolean(enabled && endpoint);
}

export function getInstitutionalTierConfig(): InstitutionalTierConfig {
  const isEnabled = isAzureAuditEnabled();
  const endpoint = process.env.NEXT_PUBLIC_AZURE_DEEP_AUDIT_ENDPOINT || process.env.AZURE_DEEP_AUDIT_ENDPOINT || null;

  return {
    isAzureClusterEnabled: isEnabled,
    clusterEndpoint: isEnabled ? endpoint : null,
    maxMonteCarloPaths: isEnabled ? 10000 : 1000,
    features: [
      'Level-2 Full Market Depth & Realistic Slippage Simulation',
      '10,000-Path Monte Carlo Black Swan Bootstrap',
      'Multi-Core Parameter Optimization Across Dedicated Compute',
      'Audit Artifact Hashing (not regulatory certification)',
      'Order Execution Analytics When Real Fill Telemetry Is Available'
    ]
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. DEFLATED SHARPE RATIO (DSR) & WALK-FORWARD VALIDATION ENGINE
// Based on Bailey & López de Prado (2014) "The Deflated Sharpe Ratio"
// ─────────────────────────────────────────────────────────────────────────────

export interface DeflatedSharpeAnalysis {
  inSampleSharpe: number;
  deflatedSharpeRatio: number | null; // Null when actual trial count is unavailable
  haircutSharpe: number | null;
  expectedMaxSharpe: number | null;
  probabilityOfOverfitting: number | null;
  numberOfTrialsTested: number; // K combinations tested
  skewness: number;
  kurtosis: number;
  sampleSizeBars: number;
  walkForwardEfficiencyPct: number; // WFE = (OOS Sharpe / IS Sharpe) * 100
  walkForwardWindows: {
    window: number;
    period: string;
    inSampleSharpe: number;
    outOfSampleSharpe: number;
    efficiencyPct: number;
    status: 'ROBUST' | 'STABLE' | 'DEGRADED' | 'UNAVAILABLE';
  }[];
}

// Standard Normal CDF approximation (Abramowitz and Stegun)
function normalCdf(x: number): number {
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;

  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.sqrt(2);
  const t = 1.0 / (1.0 + p * absX);
  const erf = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-absX * absX);

  return 0.5 * (1.0 + sign * erf);
}

// Standard Normal Quantile / Inverse CDF (Acklam approximation)
function normalInvCdf(p: number): number {
  if (p <= 0 || p >= 1) return 0;
  const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];

  const q = p < 0.5 ? p : 1 - p;
  let r: number;
  if (q > 0.02425) {
    const u = q - 0.5;
    const v = u * u;
    r = u * (((((a[0] * v + a[1]) * v + a[2]) * v + a[3]) * v + a[4]) * v + a[5]) /
      (((((b[0] * v + b[1]) * v + b[2]) * v + b[3]) * v + b[4]) * v + 1.0);
  } else {
    const v = Math.sqrt(-2 * Math.log(q));
    r = (((((c[0] * v + c[1]) * v + c[2]) * v + c[3]) * v + c[4]) * v + c[5]) /
      ((((d[0] * v + d[1]) * v + d[2]) * v + d[3]) * v + 1.0);
  }
  return p < 0.5 ? -r : r;
}

function unavailableDeflatedSharpe(inSampleSharpe: number, trials: number): DeflatedSharpeAnalysis {
  return {
    inSampleSharpe,
    deflatedSharpeRatio: null,
    haircutSharpe: null,
    expectedMaxSharpe: null,
    probabilityOfOverfitting: null,
    numberOfTrialsTested: trials,
    skewness: 0,
    kurtosis: 0,
    sampleSizeBars: 0,
    walkForwardEfficiencyPct: 0,
    walkForwardWindows: [],
  };
}

export function computeDeflatedSharpe(
  inSampleSharpe: number,
  trials?: number,
  sampleSizeBars?: number,
  equityCurve?: { time: string; value: number }[],
  trades?: { pnl: number; net_pnl_after_fees?: number }[],
): DeflatedSharpeAnalysis {
  // DSR requires the actual number of independent parameter trials and a
  // sufficient empirical return series. Neither is inferred from trade count.
  if (!trials || trials < 2 || !sampleSizeBars || !equityCurve || equityCurve.length < 25) {
    return unavailableDeflatedSharpe(inSampleSharpe, trials || 0);
  }

  const returns: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    const previous = equityCurve[i - 1].value;
    if (previous > 0) returns.push((equityCurve[i].value - previous) / previous);
  }
  if (returns.length < 10) return unavailableDeflatedSharpe(inSampleSharpe, trials);

  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / (returns.length - 1);
  const standardDeviation = Math.sqrt(variance);
  if (!Number.isFinite(standardDeviation) || standardDeviation <= 0) {
    return unavailableDeflatedSharpe(inSampleSharpe, trials);
  }
  const m3 = returns.reduce((a, b) => a + Math.pow(b - mean, 3), 0) / returns.length;
  const m4 = returns.reduce((a, b) => a + Math.pow(b - mean, 4), 0) / returns.length;
  const skewness = m3 / Math.pow(standardDeviation, 3);
  const kurtosis = m4 / Math.pow(standardDeviation, 4);
  const effectiveBars = returns.length;

  const stdSharpe = Math.sqrt(1 / trials);
  const gammaEuler = 0.5772156649;
  const z1 = normalInvCdf(1 - 1 / trials);
  const z2 = normalInvCdf(1 - 1 / (trials * Math.E));
  const expectedMaxSharpe = ((1 - gammaEuler) * z1 + gammaEuler * z2) * stdSharpe;
  const numerator = (inSampleSharpe - expectedMaxSharpe) * Math.sqrt(effectiveBars - 1);
  const denominatorSquared = 1 - skewness * inSampleSharpe + ((kurtosis - 1) / 4) * Math.pow(inSampleSharpe, 2);
  if (denominatorSquared <= 0) return unavailableDeflatedSharpe(inSampleSharpe, trials);
  const deflatedSharpeRatio = normalCdf(numerator / Math.sqrt(denominatorSquared));
  const haircutSharpe = inSampleSharpe * Math.pow(Math.max(deflatedSharpeRatio, 0), 0.65);
  const probabilityOfOverfitting = 1 - deflatedSharpeRatio;

  const chunkSize = Math.floor(equityCurve.length / 5);
  const windows: DeflatedSharpeAnalysis['walkForwardWindows'] = [];
  for (let index = 0; index < 5; index++) {
    const foldPoints = equityCurve.slice(index * chunkSize, index === 4 ? equityCurve.length : (index + 1) * chunkSize);
    const splitIndex = Math.floor(foldPoints.length * 0.7);
    const calculateSharpe = (points: { time: string; value: number }[]): number | null => {
      const foldReturns: number[] = [];
      for (let i = 1; i < points.length; i++) {
        if (points[i - 1].value > 0) foldReturns.push((points[i].value - points[i - 1].value) / points[i - 1].value);
      }
      if (foldReturns.length < 2) return null;
      const foldMean = foldReturns.reduce((a, b) => a + b, 0) / foldReturns.length;
      const foldVariance = foldReturns.reduce((a, b) => a + Math.pow(b - foldMean, 2), 0) / (foldReturns.length - 1);
      const foldStd = Math.sqrt(foldVariance);
      return foldStd > 0 ? foldMean / foldStd * Math.sqrt(252) : null;
    };
    const isSharpe = calculateSharpe(foldPoints.slice(0, splitIndex));
    const oosSharpe = calculateSharpe(foldPoints.slice(splitIndex));
    if (isSharpe === null || oosSharpe === null || isSharpe === 0) {
      windows.push({
        window: index + 1,
        period: `${foldPoints[0]?.time?.split('T')[0]} → ${foldPoints[foldPoints.length - 1]?.time?.split('T')[0]}`,
        inSampleSharpe: isSharpe || 0,
        outOfSampleSharpe: oosSharpe || 0,
        efficiencyPct: 0,
        status: 'UNAVAILABLE',
      });
      continue;
    }
    const efficiencyPct = oosSharpe / isSharpe * 100;
    windows.push({
      window: index + 1,
      period: `${foldPoints[0]?.time?.split('T')[0]} → ${foldPoints[foldPoints.length - 1]?.time?.split('T')[0]}`,
      inSampleSharpe: isSharpe,
      outOfSampleSharpe: oosSharpe,
      efficiencyPct,
      status: efficiencyPct >= 70 ? 'ROBUST' : efficiencyPct >= 50 ? 'STABLE' : 'DEGRADED',
    });
  }
  const validWindows = windows.filter(window => window.status !== 'UNAVAILABLE');

  return {
    inSampleSharpe,
    deflatedSharpeRatio,
    haircutSharpe,
    expectedMaxSharpe,
    probabilityOfOverfitting,
    numberOfTrialsTested: trials,
    skewness,
    kurtosis,
    sampleSizeBars: effectiveBars,
    walkForwardEfficiencyPct: validWindows.length ? validWindows.reduce((sum, window) => sum + window.efficiencyPct, 0) / validWindows.length : 0,
    walkForwardWindows: windows,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. TRANSACTION COST ANALYSIS (TCA) & IMPLEMENTATION SHORTFALL ENGINE
// ─────────────────────────────────────────────────────────────────────────────

export interface TCAAnalysis {
  arrivalPriceSlippageBps: number | null;
  totalImplementationShortfallInr: number | null;
  components: {
    marketImpactBps: number | null;
    delayCostBps: number | null;
    spreadCostBps: number | null;
    exchangeFeesBps: number | null;
  };
  vwapEfficiencyPct: number | null;
  twapEfficiencyPct: number | null;
  brokerAttribution: {
    broker: string;
    avgSlippageBps: number;
    touchFillRatePct: number | null;
    adverseSelectionPct: number | null;
    rating: 'A+' | 'A' | 'B' | 'C' | null;
  }[];
}

const UNAVAILABLE_TCA: TCAAnalysis = {
  arrivalPriceSlippageBps: null,
  totalImplementationShortfallInr: null,
  components: { marketImpactBps: null, delayCostBps: null, spreadCostBps: null, exchangeFeesBps: null },
  vwapEfficiencyPct: null,
  twapEfficiencyPct: null,
  brokerAttribution: [],
};

export function computeInstitutionalTCA(
  totalPnlInr: number,
  totalTrades = 0,
  tradeLog?: any[],
): TCAAnalysis {
  // Real TCA requires arrival and execution prices. Backtest trades without
  // those observations do not support slippage, broker attribution, or VWAP.
  if (!tradeLog?.length) return UNAVAILABLE_TCA;
  let turnover = 0;
  let shortfall = 0;
  const byBroker = new Map<string, { slippage: number; turnover: number; count: number }>();

  for (const trade of tradeLog) {
    const arrival = Number(trade.arrival_price ?? trade.arrivalPrice);
    const fill = Number(trade.fill_price ?? trade.fillPrice ?? trade.exit_price ?? trade.exitPrice);
    const quantity = Number(trade.quantity ?? trade.qty);
    if (!(arrival > 0) || !(fill > 0) || !(quantity > 0)) return UNAVAILABLE_TCA;
    const direction = String(trade.transaction_type ?? trade.side ?? 'BUY').toUpperCase() === 'SELL' ? -1 : 1;
    const tradeTurnover = arrival * quantity;
    const tradeShortfall = direction * (fill - arrival) * quantity;
    turnover += tradeTurnover;
    shortfall += tradeShortfall;
    const broker = String(trade.broker_name ?? trade.broker ?? 'Unspecified broker');
    const current = byBroker.get(broker) || { slippage: 0, turnover: 0, count: 0 };
    current.slippage += tradeShortfall;
    current.turnover += tradeTurnover;
    current.count += 1;
    byBroker.set(broker, current);
  }
  if (!(turnover > 0)) return UNAVAILABLE_TCA;

  return {
    arrivalPriceSlippageBps: shortfall / turnover * 10000,
    totalImplementationShortfallInr: shortfall,
    components: { marketImpactBps: null, delayCostBps: null, spreadCostBps: null, exchangeFeesBps: null },
    vwapEfficiencyPct: null,
    twapEfficiencyPct: null,
    brokerAttribution: Array.from(byBroker.entries()).map(([broker, values]) => ({
      broker,
      avgSlippageBps: values.slippage / values.turnover * 10000,
      touchFillRatePct: null,
      adverseSelectionPct: null,
      rating: null,
    })),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. PORTFOLIO-LEVEL GREEKS & DISGUISED CORRELATION ENGINE
// ─────────────────────────────────────────────────────────────────────────────

export interface PortfolioRiskAggregation {
  combinedGreeks: {
    netDelta: number | null;
    netGamma: number | null;
    netTheta: number | null;
    netVega: number | null;
  };
  factorCorrelationAlert: {
    hasWarning: boolean;
    severity: 'NONE' | 'MODERATE' | 'HIGH';
    correlatedStrategies: string[];
    correlationCoefficient: number | null;
    exposureMultiplier: number | null;
    recommendation: string;
  };
  positionBreakdown: {
    strategyName: string;
    underlying: string;
    lots: number | null;
    delta: number | null;
    thetaInr: number | null;
    correlationToBook: number | null;
  }[];
}

export function computePortfolioRiskAggregation(
  primarySymbol = 'BANKNIFTY',
  activePositions?: any[],
  savedStrategies?: any[],
  liveDeployments?: any[],
): PortfolioRiskAggregation {
  const positions = activePositions || liveDeployments || [];
  if (!positions.length) {
    return {
      combinedGreeks: { netDelta: null, netGamma: null, netTheta: null, netVega: null },
      factorCorrelationAlert: {
        hasWarning: false,
        severity: 'NONE',
        correlatedStrategies: [],
        correlationCoefficient: null,
        exposureMultiplier: null,
        recommendation: 'No positions with broker/model-supplied Greeks and return histories are available.',
      },
      positionBreakdown: [],
    };
  }

  const totals = { delta: 0, gamma: 0, theta: 0, vega: 0 };
  const breakdown: PortfolioRiskAggregation['positionBreakdown'] = [];
  for (const [index, position] of positions.entries()) {
    const numericTelemetry = (...values: unknown[]) => {
      const value = values.find(candidate => candidate !== null && candidate !== undefined && candidate !== '');
      return typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? Number(value) : Number.NaN;
    };
    const delta = numericTelemetry(position.delta, position.net_delta);
    const gamma = numericTelemetry(position.gamma, position.net_gamma);
    const theta = numericTelemetry(position.theta_inr, position.theta, position.net_theta);
    const vega = numericTelemetry(position.vega, position.net_vega);
    if (![delta, gamma, theta, vega].every(Number.isFinite)) {
      return {
        combinedGreeks: { netDelta: null, netGamma: null, netTheta: null, netVega: null },
        factorCorrelationAlert: {
          hasWarning: false,
          severity: 'NONE',
          correlatedStrategies: [],
          correlationCoefficient: null,
          exposureMultiplier: null,
          recommendation: 'Position Greeks are incomplete. No values were estimated from deployment direction or lot count.',
        },
        positionBreakdown: [],
      };
    }
    totals.delta += delta;
    totals.gamma += gamma;
    totals.theta += theta;
    totals.vega += vega;
    breakdown.push({
      strategyName: position.strategy_name || position.name || `Position ${index + 1}`,
      underlying: String(position.symbol || primarySymbol).replace('NSE:', ''),
      lots: position.lots ?? position.quantity ?? null,
      delta,
      thetaInr: theta,
      correlationToBook: position.correlation_to_book ?? null,
    });
  }

  const correlations = positions.map(position => Number(position.correlation_to_book ?? Number.NaN)).filter(Number.isFinite);
  const hasCorrelation = correlations.length === positions.length && correlations.length > 0;
  return {
    combinedGreeks: { netDelta: totals.delta, netGamma: totals.gamma, netTheta: totals.theta, netVega: totals.vega },
    factorCorrelationAlert: {
      hasWarning: hasCorrelation && correlations.some(value => Math.abs(value) >= 0.8),
      severity: hasCorrelation && correlations.some(value => Math.abs(value) >= 0.8) ? 'HIGH' : 'NONE',
      correlatedStrategies: hasCorrelation ? breakdown.map(position => position.strategyName) : [],
      correlationCoefficient: hasCorrelation ? Math.max(...correlations.map(Math.abs)) : null,
      exposureMultiplier: null,
      recommendation: hasCorrelation ? 'Correlation values are supplied by the position analytics source; no exposure multiplier or automatic sizing change was inferred.' : 'No observed position-return correlation series is available.',
    },
    positionBreakdown: breakdown,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. IV PERCENTILE & EXPECTED-MOVE STRIKE SELECTION COLLAR
// ─────────────────────────────────────────────────────────────────────────────

export interface ExpectedMoveCollar {
  underlying: string;
  spotPrice: number | null;
  currentIvPct: number | null;
  ivRank: number | null;
  ivPercentile: number | null;
  daysToExpiry: number | null;
  expectedMovePts: number | null;
  expectedMoveUpper: number | null;
  expectedMoveLower: number | null;
  twoSigmaUpper: number | null;
  twoSigmaLower: number | null;
  strikeAudit: {
    leg: string;
    strike: number;
    type: 'CE' | 'PE';
    distanceSigma: number;
    status: 'PROTECTED' | 'BREACH_WARNING';
  }[];
  collarGuardrailActive: boolean;
}

export function computeExpectedMoveCollar(
  symbol = 'BANKNIFTY',
  spotPrice?: number,
  currentIvPct?: number,
  daysToExpiry?: number,
): ExpectedMoveCollar {
  const unavailable: ExpectedMoveCollar = {
    underlying: symbol.replace('NSE:', '').toUpperCase(),
    spotPrice: null,
    currentIvPct: null,
    ivRank: null,
    ivPercentile: null,
    daysToExpiry: null,
    expectedMovePts: null,
    expectedMoveUpper: null,
    expectedMoveLower: null,
    twoSigmaUpper: null,
    twoSigmaLower: null,
    strikeAudit: [],
    collarGuardrailActive: false,
  };
  if (!(spotPrice && spotPrice > 0) || !(currentIvPct && currentIvPct > 0) || !(daysToExpiry && daysToExpiry > 0)) {
    return unavailable;
  }
  const expectedMovePts = spotPrice * (currentIvPct / 100) * Math.sqrt(daysToExpiry / 365);
  return {
    ...unavailable,
    spotPrice,
    currentIvPct,
    daysToExpiry,
    expectedMovePts,
    expectedMoveUpper: spotPrice + expectedMovePts,
    expectedMoveLower: spotPrice - expectedMovePts,
    twoSigmaUpper: spotPrice + 2 * expectedMovePts,
    twoSigmaLower: spotPrice - 2 * expectedMovePts,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. LIVE-VS-BACKTEST DRIFT MONITOR (STATISTICAL DIVERGENCE ENGINE)
// ─────────────────────────────────────────────────────────────────────────────

export interface LiveDriftMonitor {
  overallStatus: 'ALIGNED' | 'ELEVATED_DRIFT' | 'ALPHA_DECAY' | 'UNAVAILABLE';
  divergenceZScore: number | null;
  kolmogorovSmirnovPValue: number | null;
  metricsComparison: {
    metric: string;
    backtestExpected: string;
    liveObserved: string;
    divergenceSigma: number | null;
    status: 'NORMAL' | 'ELEVATED' | 'DEGRADED' | 'UNAVAILABLE';
  }[];
  alphaDecayThrottleArmed: boolean;
  throttleAction: string;
}

export function computeLiveDriftMonitor(
  backtestSharpe = 0,
  backtestWinRate = 0,
  backtestTrades?: any[],
  liveTrades?: any[],
): LiveDriftMonitor {
  const unavailable: LiveDriftMonitor = {
    overallStatus: 'UNAVAILABLE',
    divergenceZScore: null,
    kolmogorovSmirnovPValue: null,
    metricsComparison: [
      { metric: 'Sharpe Ratio', backtestExpected: backtestSharpe.toFixed(2), liveObserved: 'Unavailable', divergenceSigma: null, status: 'UNAVAILABLE' },
      { metric: 'Win Rate (%)', backtestExpected: `${backtestWinRate.toFixed(1)}%`, liveObserved: 'Unavailable', divergenceSigma: null, status: 'UNAVAILABLE' },
    ],
    alphaDecayThrottleArmed: false,
    throttleAction: 'No automatic throttle action was taken. Live drift requires observed live and backtest return series.',
  };
  if (!liveTrades || liveTrades.length < 5 || !backtestTrades || backtestTrades.length < 5) return unavailable;

  const livePnl = liveTrades.map(trade => Number(trade.pnl ?? trade.net_pnl)).filter(Number.isFinite);
  const backtestPnl = backtestTrades.map(trade => Number(trade.pnl ?? trade.net_pnl)).filter(Number.isFinite);
  if (livePnl.length !== liveTrades.length || backtestPnl.length !== backtestTrades.length) return unavailable;
  const liveMean = livePnl.reduce((sum, value) => sum + value, 0) / livePnl.length;
  const liveVariance = livePnl.reduce((sum, value) => sum + Math.pow(value - liveMean, 2), 0) / (livePnl.length - 1);
  const liveWinRate = livePnl.filter(value => value > 0).length / livePnl.length * 100;
  const liveSharpe = liveVariance > 0 ? liveMean / Math.sqrt(liveVariance) * Math.sqrt(252) : null;

  return {
    ...unavailable,
    metricsComparison: [
      {
        metric: 'Per-trade PnL mean / standard deviation',
        backtestExpected: 'Observed series supplied',
        liveObserved: `${liveMean.toFixed(2)} / ${Math.sqrt(liveVariance).toFixed(2)}`,
        divergenceSigma: null,
        status: 'UNAVAILABLE',
      },
      {
        metric: 'Win Rate (%)',
        backtestExpected: `${backtestWinRate.toFixed(1)}%`,
        liveObserved: `${liveWinRate.toFixed(1)}%`,
        divergenceSigma: null,
        status: 'UNAVAILABLE',
      },
      {
        metric: 'Trade-PnL Sharpe (not periodic returns)',
        backtestExpected: backtestSharpe.toFixed(2),
        liveObserved: liveSharpe === null ? 'Unavailable' : liveSharpe.toFixed(2),
        divergenceSigma: null,
        status: 'UNAVAILABLE',
      },
    ],
    throttleAction: 'Observed live trade summaries only. A validated two-sample drift test and automatic throttle are not configured.',
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. MULTI-BROKER CONSOLIDATED NET EXPOSURE AGGREGATION
// ─────────────────────────────────────────────────────────────────────────────

export interface MultiBrokerBookAggregation {
  totalGrossExposureInr: number | null;
  totalNetDeltaInr: number | null;
  totalMarginUtilizedInr: number | null;
  totalFreeMarginInr: number | null;
  brokerAccounts: {
    broker: string;
    accountId: string;
    marginUtilizedInr: number | null;
    freeMarginInr: number | null;
    netDelta: number | null;
    activeBots: number;
    status: 'STREAMING' | 'READY';
  }[];
  universalKillSwitchArmed: boolean;
}

export function computeMultiBrokerBook(
  totalPnl = 0,
  connectedBrokers?: any[],
  liveDeployments?: any[],
): MultiBrokerBookAggregation {
  const unavailable: MultiBrokerBookAggregation = {
    totalGrossExposureInr: null,
    totalNetDeltaInr: null,
    totalMarginUtilizedInr: null,
    totalFreeMarginInr: null,
    brokerAccounts: [],
    universalKillSwitchArmed: false,
  };
  if (!connectedBrokers?.length) return unavailable;

  let grossExposure = 0;
  let netDelta = 0;
  let marginUtilized = 0;
  let freeMargin = 0;
  const brokerAccounts: MultiBrokerBookAggregation['brokerAccounts'] = [];
  const numericTelemetry = (...values: unknown[]) => {
    const value = values.find(candidate => candidate !== null && candidate !== undefined && candidate !== '');
    return typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? Number(value) : Number.NaN;
  };
  for (const [index, broker] of connectedBrokers.entries()) {
    const used = numericTelemetry(broker.margin_utilized_inr, broker.marginUtilizedInr);
    const free = numericTelemetry(broker.free_margin_inr, broker.freeMarginInr);
    const gross = numericTelemetry(broker.gross_exposure_inr, broker.grossExposureInr);
    const delta = numericTelemetry(broker.net_delta_inr, broker.netDeltaInr);
    if (![used, free, gross, delta].every(Number.isFinite)) {
      // Account identity remains useful, but financial telemetry stays unknown.
      brokerAccounts.push({
        broker: broker.broker_name || broker.name || 'Broker Gateway',
        accountId: String(broker.account_id || broker.id || `Account ${index + 1}`),
        marginUtilizedInr: null,
        freeMarginInr: null,
        netDelta: null,
        activeBots: (liveDeployments || []).filter(deployment => deployment.broker_account_id === broker.id || deployment.broker === (broker.broker_name || broker.name)).length,
        status: 'READY',
      });
      continue;
    }
    marginUtilized += used;
    freeMargin += free;
    grossExposure += gross;
    netDelta += delta;
    brokerAccounts.push({
      broker: broker.broker_name || broker.name || 'Broker Gateway',
      accountId: String(broker.account_id || broker.id || `Account ${index + 1}`),
      marginUtilizedInr: used,
      freeMarginInr: free,
      netDelta: delta,
      activeBots: (liveDeployments || []).filter(deployment => deployment.broker_account_id === broker.id || deployment.broker === (broker.broker_name || broker.name)).length,
      status: broker.telemetry_status === 'STREAMING' ? 'STREAMING' : 'READY',
    });
  }

  const complete = brokerAccounts.every(account => account.marginUtilizedInr !== null && account.freeMarginInr !== null && account.netDelta !== null);
  return {
    ...unavailable,
    totalGrossExposureInr: complete ? grossExposure : null,
    totalNetDeltaInr: complete ? netDelta : null,
    totalMarginUtilizedInr: complete ? marginUtilized : null,
    totalFreeMarginInr: complete ? freeMargin : null,
    brokerAccounts,
  };
}
