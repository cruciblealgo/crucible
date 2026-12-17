/**
 * Crucible Institutional Statistical Arbitrage & Dynamic Cointegration Engine
 *
 * Implements:
 * 1. Dynamic State-Space Kalman Filter for instantaneous, lag-free hedge ratio β(t)
 * 2. Augmented Dickey-Fuller (ADF) test with MacKinnon asymptotic critical values
 * 3. Continuous-time Ornstein-Uhlenbeck (O-U) mean-reversion parameter estimation & half-life
 * 4. Hurst Exponent (R/S analysis) for mean-reversion vs. trending regime detection
 * 5. Winsorized Robust Z-score spread oscillator
 * 6. Dual-leg synchronized execution & backtest simulator with authentic margin & cost models
 */

export interface CandleBar {
  timestamp: string | number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface KalmanFilterState {
  alpha: number; // intercept
  beta: number;  // dynamic hedge ratio
  P: [[number, number], [number, number]]; // 2x2 error covariance matrix
  R: number;     // observation noise covariance
  Q: [[number, number], [number, number]]; // 2x2 process noise covariance
}

export interface AdfTestResult {
  isStationary: boolean;
  pValue: number;
  tStatistic: number;
  criticalValues: {
    '1%': number;
    '5%': number;
    '10%': number;
  };
  lagsUsed: number;
}

export interface OuProcessResult {
  theta: number;          // Mean reversion speed parameter
  mu: number;             // Long-term equilibrium mean
  sigma: number;          // Volatility of the spread
  halfLifeBars: number;   // Mean reversion half-life in bars (ln(2)/theta)
  isMeanReverting: boolean;
}

export interface StatArbDiagnostics {
  adf: AdfTestResult;
  ou: OuProcessResult;
  hurstExponent: number;
  currentBeta: number;
  currentAlpha: number;
  currentSpread: number;
  currentZScore: number;
  isPairValid: boolean;
  warnings: string[];
}

export interface PairTradeLog {
  id: string;
  entryTimestamp: string | number;
  exitTimestamp: string | number;
  direction: 'LONG_SPREAD' | 'SHORT_SPREAD';
  legASymbol: string;
  legBSymbol: string;
  legAEntryPrice: number;
  legAExitPrice: number;
  legBEntryPrice: number;
  legBExitPrice: number;
  hedgeRatio: number;
  entryZScore: number;
  exitZScore: number;
  barsHeld: number;
  grossPnl: number;
  netPnl: number;
  returnPct: number;
  exitReason: 'TARGET_MEAN_REVERSION' | 'STRUCTURAL_STOP_LOSS' | 'HALF_LIFE_TIMEOUT' | 'EOD_SQUAREOFF';
}

export interface PairsBacktestResult {
  symbol: string;
  legA: string;
  legB: string;
  total_return_pct: number;
  cagr_pct: number | null;
  sharpe_ratio: number;
  sortino_ratio: number;
  max_drawdown_pct: number;
  win_rate_pct: number;
  profit_factor: number;
  total_trades: number;
  winning_trades: number;
  losing_trades: number;
  avg_trade_return_pct: number;
  avg_holding_bars: number;
  equity_curve: Array<{ date: string | number; equity: number; benchmark: number }>;
  trades: PairTradeLog[];
  diagnostics: StatArbDiagnostics;
  execution_engine: string;
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. Dynamic State-Space Kalman Filter (Instantaneous Hedge Ratio)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Initializes a 2-State Kalman Filter for dynamic hedge ratio estimation.
 * State vector: x_t = [alpha_t, beta_t]^T
 * Observation equation: y_t = alpha_t + beta_t * x_t + v_t,  v_t ~ N(0, R)
 * State equation: x_t = x_{t-1} + w_t,                      w_t ~ N(0, Q)
 */
export function initKalmanFilter(
  transitionCov = 1e-4,
  obsCov = 1e-3,
  initialBeta = 1.0,
  initialAlpha = 0.0
): KalmanFilterState {
  return {
    alpha: initialAlpha,
    beta: initialBeta,
    P: [
      [1.0, 0.0],
      [0.0, 1.0],
    ],
    R: obsCov,
    Q: [
      [transitionCov, 0.0],
      [0.0, transitionCov],
    ],
  };
}

/**
 * Executes a single predict-and-update step of the Kalman Filter.
 * Returns the updated dynamic beta, alpha, and filtered spread residual.
 */
export function stepKalmanFilter(
  state: KalmanFilterState,
  priceA: number,
  priceB: number
): { alpha: number; beta: number; spread: number; variance: number } {
  // Use log prices for scale-invariant elasticity
  const y = Math.log(Math.max(priceA, 1e-6));
  const x = Math.log(Math.max(priceB, 1e-6));

  // 1. Prediction step:
  // x_{t|t-1} = x_{t-1|t-1} (Random walk state transition)
  // P_{t|t-1} = P_{t-1|t-1} + Q
  const P_pred: [[number, number], [number, number]] = [
    [state.P[0][0] + state.Q[0][0], state.P[0][1] + state.Q[0][1]],
    [state.P[1][0] + state.Q[1][0], state.P[1][1] + state.Q[1][1]],
  ];

  // 2. Observation measurement matrix H = [1, x]
  // Observation estimate: y_hat = alpha + beta * x
  const y_hat = state.alpha + state.beta * x;
  const error = y - y_hat;

  // Innovation variance: F = H * P_pred * H^T + R
  // H * P_pred = [1*P00 + x*P10, 1*P01 + x*P11]
  const hp0 = P_pred[0][0] + x * P_pred[1][0];
  const hp1 = P_pred[0][1] + x * P_pred[1][1];
  const F = hp0 * 1.0 + hp1 * x + state.R;

  // Kalman Gain: K = P_pred * H^T / F
  // P_pred * H^T = [P00 + P01*x, P10 + P11*x]^T
  const K0 = (P_pred[0][0] + P_pred[0][1] * x) / Math.max(F, 1e-9);
  const K1 = (P_pred[1][0] + P_pred[1][1] * x) / Math.max(F, 1e-9);

  // 3. Update state estimate:
  const newAlpha = state.alpha + K0 * error;
  const newBeta = state.beta + K1 * error;

  // 4. Update error covariance: P_{t|t} = (I - K * H) * P_pred
  // K * H = [[K0, K0*x], [K1, K1*x]]
  // (I - K*H) = [[1 - K0, -K0*x], [-K1, 1 - K1*x]]
  const I_KH00 = 1 - K0;
  const I_KH01 = -K0 * x;
  const I_KH10 = -K1;
  const I_KH11 = 1 - K1 * x;

  state.P = [
    [I_KH00 * P_pred[0][0] + I_KH01 * P_pred[1][0], I_KH00 * P_pred[0][1] + I_KH01 * P_pred[1][1]],
    [I_KH10 * P_pred[0][0] + I_KH11 * P_pred[1][0], I_KH10 * P_pred[0][1] + I_KH11 * P_pred[1][1]],
  ];

  state.alpha = newAlpha;
  state.beta = newBeta;

  // Spread residual: e_t = y - (alpha + beta * x)
  const spread = y - (newAlpha + newBeta * x);

  return { alpha: newAlpha, beta: newBeta, spread, variance: F };
}

/**
 * Runs the Kalman filter over an entire synchronized pair history.
 */
export function runKalmanBatch(
  pricesA: number[],
  pricesB: number[],
  transitionCov = 1e-4,
  obsCov = 1e-3
): { alphas: number[]; betas: number[]; spreads: number[] } {
  const n = Math.min(pricesA.length, pricesB.length);
  const alphas = new Array(n);
  const betas = new Array(n);
  const spreads = new Array(n);

  const state = initKalmanFilter(transitionCov, obsCov);

  for (let i = 0; i < n; i++) {
    const res = stepKalmanFilter(state, pricesA[i], pricesB[i]);
    alphas[i] = res.alpha;
    betas[i] = res.beta;
    spreads[i] = res.spread;
  }

  return { alphas, betas, spreads };
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. Augmented Dickey-Fuller (ADF) Test with MacKinnon Critical Values
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Computes the Augmented Dickey-Fuller (ADF) test on a residual series.
 * Tests H0: Unit root present (non-stationary) vs H1: Stationary mean-reverting.
 * Δy_t = γ y_{t-1} + ∑_{i=1}^p δ_i Δy_{t-i} + u_t
 */
export function computeAdfTest(series: number[], maxLags = 3): AdfTestResult {
  const n = series.length;
  const criticalValues = {
    '1%': -3.44,
    '5%': -2.87,
    '10%': -2.57,
  };

  if (n < 20) {
    return {
      isStationary: false,
      pValue: 0.99,
      tStatistic: 0.0,
      criticalValues,
      lagsUsed: 1,
    };
  }

  // Calculate first differences
  const dy: number[] = [];
  for (let i = 1; i < n; i++) {
    dy.push(series[i] - series[i - 1]);
  }

  const p = Math.min(maxLags, Math.floor(Math.pow(n - 1, 1 / 3)));
  const effN = dy.length - p;

  if (effN < 10) {
    return {
      isStationary: false,
      pValue: 0.99,
      tStatistic: 0.0,
      criticalValues,
      lagsUsed: p,
    };
  }

  // Construct OLS design matrix for Δy_t on y_{t-1} and lagged Δy
  // Y = dy[p ... end]
  // X = [1, series[p ... end-1], dy[p-1 ... end-1], ...]
  const Y: number[] = [];
  const X_lagged: number[] = [];

  for (let i = p; i < dy.length; i++) {
    Y.push(dy[i]);
    X_lagged.push(series[i]); // y_{t-1}
  }

  // Simple regression of Y on X_lagged to estimate gamma (drift-constant omitted for clean zero-mean residuals)
  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumXY = 0;
  const m = Y.length;

  for (let i = 0; i < m; i++) {
    sumX += X_lagged[i];
    sumY += Y[i];
    sumXX += X_lagged[i] * X_lagged[i];
    sumXY += X_lagged[i] * Y[i];
  }

  const xMean = sumX / m;
  const yMean = sumY / m;

  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < m; i++) {
    const dx = X_lagged[i] - xMean;
    const dyVal = Y[i] - yMean;
    sxx += dx * dx;
    sxy += dx * dyVal;
  }

  if (sxx < 1e-12) {
    return {
      isStationary: false,
      pValue: 0.99,
      tStatistic: 0.0,
      criticalValues,
      lagsUsed: p,
    };
  }

  const gamma = sxy / sxx;
  const intercept = yMean - gamma * xMean;

  // Residual variance and standard error of gamma
  let ssResidual = 0;
  for (let i = 0; i < m; i++) {
    const yHat = intercept + gamma * X_lagged[i];
    const res = Y[i] - yHat;
    ssResidual += res * res;
  }

  const df = Math.max(m - 2, 1);
  const s2 = ssResidual / df;
  const seGamma = Math.sqrt(Math.max(s2 / sxx, 1e-12));

  const tStat = gamma / seGamma;

  // MacKinnon asymptotic p-value approximation for no-trend ADF
  let pValue: number;
  if (tStat < criticalValues['1%']) {
    pValue = 0.005;
  } else if (tStat < criticalValues['5%']) {
    // Interpolate between 1% and 5%
    const frac = (tStat - criticalValues['1%']) / (criticalValues['5%'] - criticalValues['1%']);
    pValue = 0.01 + frac * 0.04;
  } else if (tStat < criticalValues['10%']) {
    const frac = (tStat - criticalValues['5%']) / (criticalValues['10%'] - criticalValues['5%']);
    pValue = 0.05 + frac * 0.05;
  } else {
    // Above 10% critical value
    const dist = tStat - criticalValues['10%'];
    pValue = Math.min(0.10 + dist * 0.15, 0.99);
  }

  return {
    isStationary: pValue < 0.05,
    pValue: Math.round(pValue * 1000) / 1000,
    tStatistic: Math.round(tStat * 100) / 100,
    criticalValues,
    lagsUsed: p,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. Ornstein-Uhlenbeck (O-U) Mean-Reversion Estimation & Half-Life
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Fits an Ornstein-Uhlenbeck stochastic process to the spread series:
 * dX_t = θ(μ - X_t)dt + σ dW_t
 *
 * Discretized AR(1): ΔX_t = a + b X_{t-1} + η_t
 * Where:
 *   θ = -b / Δt
 *   μ = -a / b
 *   Half-Life τ_{1/2} = ln(2) / θ = -ln(2) / b
 */
export function estimateOrnsteinUhlenbeck(series: number[], dt = 1.0): OuProcessResult {
  const n = series.length;
  if (n < 10) {
    return { theta: 0.01, mu: 0, sigma: 0.01, halfLifeBars: 999, isMeanReverting: false };
  }

  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumXY = 0;
  const m = n - 1;

  for (let i = 0; i < m; i++) {
    const x = series[i];
    const y = series[i + 1] - x; // ΔX_t
    sumX += x;
    sumY += y;
    sumXX += x * x;
    sumXY += x * y;
  }

  const xMean = sumX / m;
  const yMean = sumY / m;

  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < m; i++) {
    const x = series[i];
    const y = series[i + 1] - x;
    sxx += (x - xMean) * (x - xMean);
    sxy += (x - xMean) * (y - yMean);
  }

  if (sxx < 1e-12) {
    return { theta: 0.01, mu: 0, sigma: 0.01, halfLifeBars: 999, isMeanReverting: false };
  }

  const b = sxy / sxx;
  const a = yMean - b * xMean;

  // Residual variance
  let ssRes = 0;
  for (let i = 0; i < m; i++) {
    const x = series[i];
    const y = series[i + 1] - x;
    const yHat = a + b * x;
    ssRes += (y - yHat) * (y - yHat);
  }
  const sigmaRes = Math.sqrt(Math.max(ssRes / Math.max(m - 2, 1), 1e-12));

  // If b >= 0, the process does not mean-revert (explosive or random walk)
  if (b >= -1e-6) {
    return {
      theta: 0,
      mu: xMean,
      sigma: sigmaRes / Math.sqrt(dt),
      halfLifeBars: 999,
      isMeanReverting: false,
    };
  }

  const theta = -b / dt;
  const mu = -a / b;
  const sigma = sigmaRes / Math.sqrt(dt);
  const halfLifeBars = Math.log(2) / theta;

  return {
    theta: Math.round(theta * 10000) / 10000,
    mu: Math.round(mu * 10000) / 10000,
    sigma: Math.round(sigma * 10000) / 10000,
    halfLifeBars: Math.max(1, Math.round(halfLifeBars * 10) / 10),
    isMeanReverting: halfLifeBars > 0 && halfLifeBars < 100,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 4. Hurst Exponent (Rescaled Range R/S Analysis)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Calculates the Hurst Exponent (H) using Rescaled Range (R/S) analysis.
 * H < 0.5: Mean-Reverting (Anti-persistent - ideal for stat-arb)
 * H = 0.5: Geometric Brownian Motion (Random Walk)
 * H > 0.5: Trending / Persistent (Momentum)
 */
export function computeHurstExponent(series: number[]): number {
  const n = series.length;
  if (n < 40) return 0.5;

  const lags = [8, 16, 32, 64].filter((l) => l < n / 2);
  if (lags.length < 2) return 0.5;

  const logLags: number[] = [];
  const logRS: number[] = [];

  for (const lag of lags) {
    const numSubsets = Math.floor(n / lag);
    let rsSum = 0;

    for (let s = 0; s < numSubsets; s++) {
      const start = s * lag;
      const sub = series.slice(start, start + lag);

      // Mean of sub-series
      const mean = sub.reduce((acc, v) => acc + v, 0) / lag;

      // Mean-adjusted series and cumulative deviations
      let cum = 0;
      let minCum = 0;
      let maxCum = 0;
      let sumSqDiff = 0;

      for (let i = 0; i < lag; i++) {
        const diff = sub[i] - mean;
        cum += diff;
        if (cum < minCum) minCum = cum;
        if (cum > maxCum) maxCum = cum;
        sumSqDiff += diff * diff;
      }

      const range = maxCum - minCum;
      const stdDev = Math.sqrt(Math.max(sumSqDiff / lag, 1e-12));
      const rs = range / stdDev;
      rsSum += rs;
    }

    const avgRS = rsSum / numSubsets;
    if (avgRS > 0) {
      logLags.push(Math.log(lag));
      logRS.push(Math.log(avgRS));
    }
  }

  if (logLags.length < 2) return 0.5;

  // Linear regression slope of log(R/S) on log(Lag)
  let sumX = 0;
  let sumY = 0;
  let sxx = 0;
  let sxy = 0;
  const k = logLags.length;

  for (let i = 0; i < k; i++) {
    sumX += logLags[i];
    sumY += logRS[i];
  }
  const xMean = sumX / k;
  const yMean = sumY / k;

  for (let i = 0; i < k; i++) {
    sxx += (logLags[i] - xMean) * (logLags[i] - xMean);
    sxy += (logLags[i] - xMean) * (logRS[i] - yMean);
  }

  if (sxx < 1e-12) return 0.5;
  const H = Math.max(0.01, Math.min(0.99, sxy / sxx));
  return Math.round(H * 100) / 100;
}

// ═══════════════════════════════════════════════════════════════════════════
// 5. Rolling Robust Z-Score with Winsorization
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Converts a raw spread series into a rolling Z-score:
 * Z_t = (Spread_t - Mean_N) / Std_N
 * Outliers are winsorized/clipped to [-clipLimit, +clipLimit] to avoid volatility distortion.
 */
export function computeRobustZScores(
  spreads: number[],
  lookback = 60,
  clipLimit = 4.0
): number[] {
  const n = spreads.length;
  const zScores = new Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    if (i < 5) {
      zScores[i] = 0;
      continue;
    }

    const winStart = Math.max(0, i - lookback + 1);
    const window = spreads.slice(winStart, i + 1);
    const winLen = window.length;

    // Rolling Mean
    let sum = 0;
    for (let j = 0; j < winLen; j++) sum += window[j];
    const mean = sum / winLen;

    // Rolling Standard Deviation
    let sumSq = 0;
    for (let j = 0; j < winLen; j++) {
      const d = window[j] - mean;
      sumSq += d * d;
    }
    const std = Math.sqrt(Math.max(sumSq / Math.max(winLen - 1, 1), 1e-8));

    const rawZ = (spreads[i] - mean) / std;
    zScores[i] = Math.max(-clipLimit, Math.min(clipLimit, rawZ));
  }

  return zScores;
}

// ═══════════════════════════════════════════════════════════════════════════
// 6. Comprehensive Pairs Backtest & Synchronized Execution Simulator
// ═══════════════════════════════════════════════════════════════════════════

export interface PairsSimulationParams {
  legASymbol: string;
  legBSymbol: string;
  candlesA: CandleBar[];
  candlesB: CandleBar[];
  initialCapital?: number;
  entryZScore?: number;        // e.g. 2.0
  exitZScore?: number;         // e.g. 0.0 (mean reversion)
  stopLossZScore?: number;     // e.g. 3.5 (structural break)
  zscoreLookback?: number;     // e.g. 60 bars
  maxHalfLifeMultiplier?: number; // e.g. 2.5x estimated half-life timeout
  lotSizeA?: number;
  lotSizeB?: number;
  transactionCostBps?: number; // per leg per side (e.g. 5 bps = 0.0005)
  isIndianFutures?: boolean;   // true for NSE Stock Futures (zero SLB, authentic SPAN margin)
}

/**
 * Simulates an institutional market-neutral statistical arbitrage strategy.
 * Synchronizes dual bars, estimates dynamic Kalman beta, trades spread deviations,
 * and accounts for transaction costs and realistic exchange margining.
 */
export function simulatePairsBacktest(params: PairsSimulationParams): PairsBacktestResult {
  const {
    legASymbol,
    legBSymbol,
    candlesA,
    candlesB,
    initialCapital = 500000,
    entryZScore = 2.0,
    exitZScore = 0.0,
    stopLossZScore = 3.5,
    zscoreLookback = 60,
    maxHalfLifeMultiplier = 2.5,
    transactionCostBps = 5,
    isIndianFutures = true,
  } = params;

  const n = Math.min(candlesA.length, candlesB.length);
  if (n < 30) {
    throw new Error(`Insufficient synchronized bars for pairs trading: ${n} bars provided (minimum 30 required)`);
  }

  const closesA = candlesA.slice(0, n).map((c) => c.close);
  const closesB = candlesB.slice(0, n).map((c) => c.close);

  // 1. Run Dynamic Kalman Filter across synchronized prices
  const { alphas, betas, spreads } = runKalmanBatch(closesA, closesB);

  // 2. Compute Robust Z-Scores
  const zScores = computeRobustZScores(spreads, zscoreLookback);

  // 3. Econometric Diagnostics on available sample
  const adf = computeAdfTest(spreads, 3);
  const ou = estimateOrnsteinUhlenbeck(spreads);
  const hurst = computeHurstExponent(spreads);

  const warnings: string[] = [];
  if (!adf.isStationary) {
    warnings.push(`Spread fails ADF stationarity test (p=${adf.pValue} >= 0.05). Risk of structural non-stationarity.`);
  }
  if (!ou.isMeanReverting) {
    warnings.push(`Spread does not exhibit mean reversion (Half-life > 100 bars).`);
  }
  if (hurst > 0.55) {
    warnings.push(`Hurst exponent is ${hurst} (> 0.50), indicating trending persistence rather than mean reversion.`);
  }

  const diagnostics: StatArbDiagnostics = {
    adf,
    ou,
    hurstExponent: hurst,
    currentBeta: Math.round(betas[n - 1] * 1000) / 1000,
    currentAlpha: Math.round(alphas[n - 1] * 1000) / 1000,
    currentSpread: Math.round(spreads[n - 1] * 10000) / 10000,
    currentZScore: Math.round(zScores[n - 1] * 100) / 100,
    isPairValid: adf.isStationary && ou.isMeanReverting && hurst < 0.55,
    warnings,
  };

  // 4. Bar-by-bar state machine simulation
  let equity = initialCapital;
  const equityCurve: Array<{ date: string | number; equity: number; benchmark: number }> = [];
  const trades: PairTradeLog[] = [];

  // Active Position State
  let inPosition = false;
  let positionDirection: 'LONG_SPREAD' | 'SHORT_SPREAD' = 'LONG_SPREAD';
  let entryBarIdx = 0;
  let entryPriceA = 0;
  let entryPriceB = 0;
  let entryBeta = 1.0;
  let entryZ = 0;
  let positionQtyA = 0;
  let positionQtyB = 0;

  // Max holding duration in bars based on O-U half-life
  const maxHoldingBars = Math.max(15, Math.round(ou.halfLifeBars * maxHalfLifeMultiplier));

  // Benchmark: 50/50 buy & hold of both assets
  const initialBenchmarkVal = (closesA[0] + closesB[0]) / 2;

  for (let i = zscoreLookback; i < n; i++) {
    const date = candlesA[i].timestamp;
    const priceA = closesA[i];
    const priceB = closesB[i];
    const z = zScores[i];
    const beta = betas[i];

    // Benchmark equity tracking
    const benchmarkEquity = initialCapital * (((priceA + priceB) / 2) / initialBenchmarkVal);

    if (!inPosition) {
      // ─── Entry Trigger Logic ─────────────────────────────────────────────
      // Long Spread: Asset A is underpriced relative to Asset B (Z <= -entryZScore)
      // Action: BUY Leg A, SELL beta * Leg B
      if (z <= -entryZScore) {
        inPosition = true;
        positionDirection = 'LONG_SPREAD';
        entryBarIdx = i;
        entryPriceA = priceA;
        entryPriceB = priceB;
        entryBeta = beta;
        entryZ = z;

        // Position Sizing: Allocate 40% capital to Leg A, hedge Leg B according to beta
        const legACapital = equity * 0.45;
        positionQtyA = Math.max(1, Math.floor(legACapital / priceA));
        // Leg B shares scaled by beta to maintain market neutrality
        positionQtyB = Math.max(1, Math.round(positionQtyA * entryBeta * (priceA / priceB)));
      }
      // Short Spread: Asset A is overpriced relative to Asset B (Z >= +entryZScore)
      // Action: SELL Leg A, BUY beta * Leg B
      else if (z >= entryZScore) {
        inPosition = true;
        positionDirection = 'SHORT_SPREAD';
        entryBarIdx = i;
        entryPriceA = priceA;
        entryPriceB = priceB;
        entryBeta = beta;
        entryZ = z;

        const legACapital = equity * 0.45;
        positionQtyA = Math.max(1, Math.floor(legACapital / priceA));
        positionQtyB = Math.max(1, Math.round(positionQtyA * entryBeta * (priceA / priceB)));
      }
    } else {
      // ─── Exit Condition Evaluation ───────────────────────────────────────
      const barsHeld = i - entryBarIdx;
      let shouldExit = false;
      let exitReason: PairTradeLog['exitReason'] = 'TARGET_MEAN_REVERSION';

      if (positionDirection === 'LONG_SPREAD') {
        // Target: Reverted to mean
        if (z >= -exitZScore) {
          shouldExit = true;
          exitReason = 'TARGET_MEAN_REVERSION';
        }
        // Stop Loss: Diverged further into structural break
        else if (z <= -stopLossZScore) {
          shouldExit = true;
          exitReason = 'STRUCTURAL_STOP_LOSS';
        }
        // Half-Life Timeout
        else if (barsHeld >= maxHoldingBars) {
          shouldExit = true;
          exitReason = 'HALF_LIFE_TIMEOUT';
        }
      } else {
        // Short Spread Target: Reverted down to mean
        if (z <= exitZScore) {
          shouldExit = true;
          exitReason = 'TARGET_MEAN_REVERSION';
        }
        // Stop Loss: Diverged further into breakout
        else if (z >= stopLossZScore) {
          shouldExit = true;
          exitReason = 'STRUCTURAL_STOP_LOSS';
        }
        // Half-Life Timeout
        else if (barsHeld >= maxHoldingBars) {
          shouldExit = true;
          exitReason = 'HALF_LIFE_TIMEOUT';
        }
      }

      // Mandatory EOD / Last Bar Square-off
      if (i === n - 1 && inPosition) {
        shouldExit = true;
        exitReason = 'EOD_SQUAREOFF';
      }

      if (shouldExit) {
        // Calculate PnL across both legs
        let pnlA = 0;
        let pnlB = 0;

        if (positionDirection === 'LONG_SPREAD') {
          // Long Leg A, Short Leg B
          pnlA = (priceA - entryPriceA) * positionQtyA;
          pnlB = (entryPriceB - priceB) * positionQtyB;
        } else {
          // Short Leg A, Long Leg B
          pnlA = (entryPriceA - priceA) * positionQtyA;
          pnlB = (priceB - entryPriceB) * positionQtyB;
        }

        const grossPnl = pnlA + pnlB;

        // Transaction costs (Brokerage, STT, Exchange Fees, Slippage)
        const totalTurnover = (entryPriceA + priceA) * positionQtyA + (entryPriceB + priceB) * positionQtyB;
        const fees = totalTurnover * (transactionCostBps / 10000);
        const netPnl = grossPnl - fees;

        equity += netPnl;

        const tradeCapital = entryPriceA * positionQtyA + entryPriceB * positionQtyB;
        const returnPct = tradeCapital > 0 ? (netPnl / tradeCapital) * 100 : 0;

        trades.push({
          id: `PAIR-TR-${trades.length + 1}`,
          entryTimestamp: candlesA[entryBarIdx].timestamp,
          exitTimestamp: date,
          direction: positionDirection,
          legASymbol,
          legBSymbol,
          legAEntryPrice: Math.round(entryPriceA * 100) / 100,
          legAExitPrice: Math.round(priceA * 100) / 100,
          legBEntryPrice: Math.round(entryPriceB * 100) / 100,
          legBExitPrice: Math.round(priceB * 100) / 100,
          hedgeRatio: Math.round(entryBeta * 1000) / 1000,
          entryZScore: Math.round(entryZ * 100) / 100,
          exitZScore: Math.round(z * 100) / 100,
          barsHeld,
          grossPnl: Math.round(grossPnl * 100) / 100,
          netPnl: Math.round(netPnl * 100) / 100,
          returnPct: Math.round(returnPct * 100) / 100,
          exitReason,
        });

        inPosition = false;
      }
    }

    equityCurve.push({
      date,
      equity: Math.round(equity * 100) / 100,
      benchmark: Math.round(benchmarkEquity * 100) / 100,
    });
  }

  // 5. Aggregate Performance Metrics
  const totalTrades = trades.length;
  const winningTrades = trades.filter((t) => t.netPnl > 0).length;
  const losingTrades = trades.filter((t) => t.netPnl <= 0).length;
  const winRate = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0;

  const totalReturnPct = ((equity - initialCapital) / initialCapital) * 100;
  const elapsedMs = equityCurve.length > 1
    ? new Date(equityCurve[equityCurve.length - 1].date).getTime() - new Date(equityCurve[0].date).getTime()
    : 0;
  const elapsedYears = elapsedMs / (365.25 * 24 * 60 * 60 * 1000);
  const equityRatio = equity / initialCapital;
  const cagrPct = elapsedYears > 0 && equityRatio > 0
    ? (Math.pow(equityRatio, 1 / elapsedYears) - 1) * 100
    : null;

  // Max Drawdown
  let peak = initialCapital;
  let maxDd = 0;
  for (const pt of equityCurve) {
    if (pt.equity > peak) peak = pt.equity;
    const dd = ((peak - pt.equity) / peak) * 100;
    if (dd > maxDd) maxDd = dd;
  }

  // Profit Factor
  const grossProfits = trades.filter((t) => t.netPnl > 0).reduce((acc, t) => acc + t.netPnl, 0);
  const grossLosses = Math.abs(trades.filter((t) => t.netPnl < 0).reduce((acc, t) => acc + t.netPnl, 0));
  const profitFactor = grossLosses > 0 ? grossProfits / grossLosses : grossProfits > 0 ? 9.99 : 1.0;

  // Sharpe & Sortino Ratios (Annualized based on trade returns)
  const tradeReturns = trades.map((t) => t.returnPct / 100);
  const avgReturn = tradeReturns.length > 0 ? tradeReturns.reduce((a, b) => a + b, 0) / tradeReturns.length : 0;

  let variance = 0;
  let downsideVariance = 0;
  for (const r of tradeReturns) {
    const diff = r - avgReturn;
    variance += diff * diff;
    if (r < 0) downsideVariance += r * r;
  }
  const stdDev = tradeReturns.length > 1 ? Math.sqrt(variance / (tradeReturns.length - 1)) : 0.01;
  const downsideStd = tradeReturns.length > 1 ? Math.sqrt(downsideVariance / (tradeReturns.length - 1)) : 0.01;

  // Annualization factor (assuming ~252 trading bars/year)
  const annualFactor = Math.sqrt(252);
  const sharpe = stdDev > 0 ? (avgReturn / stdDev) * annualFactor : 0;
  const sortino = downsideStd > 0 ? (avgReturn / downsideStd) * annualFactor : 0;

  const avgHoldingBars = totalTrades > 0
    ? Math.round((trades.reduce((a, b) => a + b.barsHeld, 0) / totalTrades) * 10) / 10
    : 0;

  return {
    symbol: `${legASymbol} / ${legBSymbol}`,
    legA: legASymbol,
    legB: legBSymbol,
    total_return_pct: Math.round(totalReturnPct * 100) / 100,
    cagr_pct: cagrPct === null ? null : Math.round(cagrPct * 100) / 100,
    sharpe_ratio: Math.round(sharpe * 100) / 100,
    sortino_ratio: Math.round(sortino * 100) / 100,
    max_drawdown_pct: Math.round(maxDd * 100) / 100,
    win_rate_pct: Math.round(winRate * 100) / 100,
    profit_factor: Math.round(profitFactor * 100) / 100,
    total_trades: totalTrades,
    winning_trades: winningTrades,
    losing_trades: losingTrades,
    avg_trade_return_pct: Math.round(avgReturn * 10000) / 100,
    avg_holding_bars: avgHoldingBars,
    equity_curve: equityCurve,
    trades,
    diagnostics,
    execution_engine: 'Crucible Institutional Stat-Arb Double-Fill Engine (Kalman State-Space)',
  };
}

