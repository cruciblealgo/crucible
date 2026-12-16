/**
 * Institutional Analytics & Quantitative Risk Module
 *
 * Implements 1,000-path Bootstrap Monte Carlo Simulation and Market Regime Matrix
 * directly from authentic historical trade execution logs.
 *
 * IMPORTANT: This module NEVER fabricates data. If insufficient trade data is
 * provided, it returns zeros / empty arrays — not hardcoded fake values.
 */

export interface TradePnLItem {
  id?: string | number;
  pnl?: number;
  returnPct?: number;
  pnl_pct?: number;
  entryDate?: string;
  entry_date?: string;
  entry_time?: string;
  exitDate?: string;
  exit_date?: string;
  type?: string;
  side?: string;
  // Position sizing for return inference
  qty?: number;
  entryPrice?: number;
  exitPrice?: number;
  [key: string]: any;
}

export interface MonteCarloConePoint {
  tradeIndex: number;
  p5: number;        // 5th percentile: Pessimistic Tail (Red line)
  p25?: number;
  median: number;    // 50th percentile: Median Path (Blue line)
  p75?: number;
  p95: number;       // 95th percentile: Optimistic Tail (Green line)
  pessimisticTail?: number;
  medianPath?: number;
  optimisticTail?: number;
  [key: string]: number | undefined;
}

export interface MonteCarloResult {
  riskOfRuin: number;
  p5MaxDrawdown: number;
  p50MaxDrawdown: number;
  p95MaxDrawdown: number;
  p5_return_pct?: number;
  median_return_pct?: number;
  p95_return_pct?: number;
  labels: {
    p5: string;
    median: string;
    p95: string;
  };
  simulationCones: MonteCarloConePoint[];
  samplePathKeys: string[];
}

export interface RegimeMetricItem {
  regime: string;
  tradeCount: number;
  netPnl: number;
  winRate: number;
  sharpe?: number;
}


/** Canonicalize nested trade data so object key order cannot change the seed. */
function canonicalMonteCarloValue(value: unknown, ancestors = new Set<object>()): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (!value || typeof value !== 'object') return undefined;
  if (ancestors.has(value)) throw new TypeError('Monte Carlo inputs must not contain cycles');

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => canonicalMonteCarloValue(item, ancestors) ?? null);
    }
    const canonical: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const item = canonicalMonteCarloValue((value as Record<string, unknown>)[key], ancestors);
      if (item !== undefined) canonical[key] = item;
    }
    return canonical;
  } finally {
    ancestors.delete(value);
  }
}

/** Stable FNV-1a hash plus a local PRNG: no process-global random state. */
function createMonteCarloRandom(seedInput: unknown): () => number {
  const canonical = JSON.stringify(canonicalMonteCarloValue(seedInput));
  let hash = 2166136261;
  for (let i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  let state = hash >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 1,000-path Bootstrap Monte Carlo Simulation directly from trade PnLs.
 * Returns high-resolution discrete trade paths with multi-trajectory fan lines.
 */
export function computeMonteCarloSimulation(
  trades: TradePnLItem[],
  initialCapital: number = 100000.0,
  numSims: number = 1000,
  options?: {
    costPerTrade?: number;        // Absolute INR cost per trade (round-trip)
    costRate?: number;            // Percentage cost per trade (e.g., 0.001 = 0.1%)
    slippageBps?: number;         // Slippage in basis points per trade
  }
): MonteCarloResult {
  if (!Number.isFinite(initialCapital) || initialCapital <= 0) {
    throw new RangeError('initialCapital must be positive and finite');
  }
  if (!Number.isSafeInteger(numSims) || numSims <= 0) {
    throw new RangeError('numSims must be a positive safe integer');
  }
  // If fewer than 2 closed trades, return empty state — do NOT fabricate numbers
  if (!trades || trades.length < 2) {
    return {
      riskOfRuin: 0.0,
      p5MaxDrawdown: 0.0,
      p50MaxDrawdown: 0.0,
      p95MaxDrawdown: 0.0,
      p5_return_pct: 0.0,
      median_return_pct: 0.0,
      p95_return_pct: 0.0,
      labels: {
        p5: 'Pessimistic Tail (5th %ile)',
        median: 'Median Path (50th %ile)',
        p95: 'Optimistic Tail (95th %ile)',
      },
      simulationCones: [],
      samplePathKeys: [],
    };
  }

  const nTrades = trades.length;
  const simPaths: number[][] = [];
  const maxDds: number[] = [];
  const finalReturns: number[] = [];

  const costPerTrade = options?.costPerTrade ?? 0;
  const costRate = options?.costRate ?? 0;
  const slippageBps = options?.slippageBps ?? 0;
  for (const [name, value] of Object.entries({ costPerTrade, costRate, slippageBps })) {
    if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`);
  }
  const slippageRate = slippageBps / 10000;
  const random = createMonteCarloRandom({
    trades,
    initialCapital,
    numSims,
    costPerTrade,
    costRate,
    slippageBps,
  });

  // Extract percentage returns from trades if available, otherwise infer from P&L
  const returns: number[] = trades.map((t) => {
    const retPct = Number(t.returnPct ?? t.pnl_pct ?? 0);
    if (retPct !== 0) return retPct / 100; // Convert percentage to decimal
    const pnl = Number(t.pnl ?? 0);
    // If no percentage is provided, infer from raw PnL
    // Priority: use position sizing if available, else use initialCapital as fallback
    if (pnl !== 0) {
      const qty = Number(t.qty ?? 0);
      const entryPrice = Number(t.entryPrice ?? t.price ?? 0);
      const positionValue = qty > 0 && entryPrice > 0 ? qty * entryPrice : initialCapital;
      if (positionValue > 0) return pnl / positionValue;
    }
    return 0;
  });

  // If all returns are 0 (no returnPct/pnl_pct), we cannot run meaningful bootstrap
  const hasValidReturns = returns.some(r => r !== 0);
  if (!hasValidReturns) {
    return {
      riskOfRuin: 0.0,
      p5MaxDrawdown: 0.0,
      p50MaxDrawdown: 0.0,
      p95MaxDrawdown: 0.0,
      p5_return_pct: 0.0,
      median_return_pct: 0.0,
      p95_return_pct: 0.0,
      labels: {
        p5: 'Pessimistic Tail (5th %ile)',
        median: 'Median Path (50th %ile)',
        p95: 'Optimistic Tail (95th %ile)',
      },
      simulationCones: [],
      samplePathKeys: [],
    };
  }

  for (let s = 0; s < numSims; s++) {
    let currentCap = initialCapital;
    let peakCap = initialCapital;
    let maxDd = 0;
    const path: number[] = [initialCapital];

    for (let i = 0; i < nTrades; i++) {
      const randIdx = Math.floor(random() * nTrades);
      const ret = returns[randIdx];
      // Apply trade return
      currentCap *= (1 + ret);
      // Apply per-trade costs (absolute + rate-based + slippage)
      const tradeValue = currentCap; // approximate position value
      const tradeCost = costPerTrade + tradeValue * costRate + tradeValue * slippageRate;
      currentCap -= tradeCost;
      peakCap = Math.max(peakCap, currentCap);
      const dd = peakCap > 0 ? ((currentCap - peakCap) / peakCap) * 100 : 0;
      maxDd = Math.min(maxDd, dd);
      path.push(currentCap);
    }

    simPaths.push(path);
    maxDds.push(maxDd);
    finalReturns.push(((currentCap - initialCapital) / initialCapital) * 100);
  }

  // Probability of Ruin (Capital drops > 30% of INITIAL capital at any step)
  let ruinCount = 0;
  for (const p of simPaths) {
    if (Math.min(...p) <= initialCapital * 0.70) {
      ruinCount++;
    }
  }
  const riskOfRuin = Number(((ruinCount / numSims) * 100).toFixed(2));

  // Select 30 representative simulation paths across the spectrum for the realistic background fan
  const numSamplePaths = 30;
  const samplePathKeys: string[] = Array.from({ length: numSamplePaths }, (_, i) => `sim_${i}`);

  // Sort simPaths by final return to pick distributed percentiles
  const sortedPathIndices = simPaths
    .map((p, idx) => ({ idx, finalReturn: p[p.length - 1] }))
    .sort((a, b) => a.finalReturn - b.finalReturn)
    .map((item) => item.idx);

  const samplePathIndices: number[] = [];
  for (let s = 0; s < numSamplePaths; s++) {
    const rank = Math.floor((s / (numSamplePaths - 1)) * (numSims - 1));
    samplePathIndices.push(sortedPathIndices[rank]);
  }

  // Compute High-Resolution Cones across all trades (0 to nTrades)
  const targetSteps = Math.min(nTrades, 100);
  const step = Math.max(1, Math.floor(nTrades / targetSteps));
  const cones: MonteCarloConePoint[] = [];

  // Point 0 (Origin anchor at Trade #0)
  const originPoint: MonteCarloConePoint = {
    tradeIndex: 0,
    p5: initialCapital,
    median: initialCapital,
    p95: initialCapital,
    pessimisticTail: initialCapital,
    medianPath: initialCapital,
    optimisticTail: initialCapital,
  };
  samplePathKeys.forEach((key) => {
    originPoint[key] = initialCapital;
  });
  cones.push(originPoint);

  for (let idx = 1; idx <= nTrades; idx += step) {
    const stepValues = simPaths.map((p) => p[idx]).sort((a, b) => a - b);
    const p5Val = stepValues[Math.floor(numSims * 0.05)] ?? initialCapital;
    const medianVal = stepValues[Math.floor(numSims * 0.50)] ?? initialCapital;
    const p95Val = stepValues[Math.floor(numSims * 0.95)] ?? initialCapital;

    const pt: MonteCarloConePoint = {
      tradeIndex: idx,
      p5: Math.round(p5Val),
      median: Math.round(medianVal),
      p95: Math.round(p95Val),
      pessimisticTail: Math.round(p5Val),
      medianPath: Math.round(medianVal),
      optimisticTail: Math.round(p95Val),
    };

    samplePathIndices.forEach((simIdx, s) => {
      pt[`sim_${s}`] = Math.round(simPaths[simIdx][idx] ?? initialCapital);
    });

    cones.push(pt);
  }

  // Ensure the exact final trade is always present
  if (cones[cones.length - 1].tradeIndex !== nTrades) {
    const stepValues = simPaths.map((p) => p[nTrades]).sort((a, b) => a - b);
    const p5Val = stepValues[Math.floor(numSims * 0.05)] ?? initialCapital;
    const medianVal = stepValues[Math.floor(numSims * 0.50)] ?? initialCapital;
    const p95Val = stepValues[Math.floor(numSims * 0.95)] ?? initialCapital;

    const pt: MonteCarloConePoint = {
      tradeIndex: nTrades,
      p5: Math.round(p5Val),
      median: Math.round(medianVal),
      p95: Math.round(p95Val),
      pessimisticTail: Math.round(p5Val),
      medianPath: Math.round(medianVal),
      optimisticTail: Math.round(p95Val),
    };

    samplePathIndices.forEach((simIdx, s) => {
      pt[`sim_${s}`] = Math.round(simPaths[simIdx][nTrades] ?? initialCapital);
    });

    cones.push(pt);
  }

  // Sort max drawdowns (they are negative, so p5 is most negative = worst)
  maxDds.sort((a, b) => a - b);
  finalReturns.sort((a, b) => a - b);

  return {
    riskOfRuin,
    // Drawdowns are stored as negative percentages (loss magnitudes)
    // P95 drawdown = 95th percentile = worst 5% = most negative = maxDds[0.05 * numSims]
    // P50 drawdown = median = maxDds[0.50 * numSims]
    // P5 drawdown = 5th percentile = best 5% = least negative = maxDds[0.95 * numSims]
    p5MaxDrawdown: Number((maxDds[Math.floor(numSims * 0.95)] || 0).toFixed(2)),
    p50MaxDrawdown: Number((maxDds[Math.floor(numSims * 0.50)] || 0).toFixed(2)),
    p95MaxDrawdown: Number((maxDds[Math.floor(numSims * 0.05)] || 0).toFixed(2)),
    p5_return_pct: Number((finalReturns[Math.floor(numSims * 0.05)] || 0).toFixed(2)),
    median_return_pct: Number((finalReturns[Math.floor(numSims * 0.50)] || 0).toFixed(2)),
    p95_return_pct: Number((finalReturns[Math.floor(numSims * 0.95)] || 0).toFixed(2)),
    labels: {
      p5: 'Pessimistic Tail (5th %ile)',
      median: 'Median Path (50th %ile)',
      p95: 'Optimistic Tail (95th %ile)',
    },
    simulationCones: cones,
    samplePathKeys,
  };
}

/**
 * Market Regime Breakdown from Trade Logs.
 *
 * Classifies trades into regimes based on their per-trade return characteristics,
 * not round-robin fake assignment. Returns empty array when no trades provided.
 */
export function computeRegimeAnalysis(trades: TradePnLItem[]): RegimeMetricItem[] {
  if (!trades || trades.length === 0) {
    return [];
  }

  const regimes: Record<string, { trades: number; pnl: number; wins: number; returns: number[] }> = {
    BULL_TREND: { trades: 0, pnl: 0, wins: 0, returns: [] },
    SIDEWAYS_CHOP: { trades: 0, pnl: 0, wins: 0, returns: [] },
    BEAR_TREND: { trades: 0, pnl: 0, wins: 0, returns: [] },
  };

const allReturns = trades.map(t => Number(t.returnPct || t.pnl_pct || 0));
  const avgRet = allReturns.length > 0 ? allReturns.reduce((a, b) => a + b, 0) / allReturns.length : 0;
  const stdRet = allReturns.length > 1
    ? Math.sqrt(allReturns.reduce((s, r) => s + (r - avgRet) ** 2, 0) / (allReturns.length - 1))
    : 0.3;
  const bullThreshold = avgRet + stdRet * 0.5;
  const bearThreshold = avgRet - stdRet * 0.5;

  trades.forEach((t) => {
    const pnl = Number(t.pnl || 0);
    const retPct = Number(t.returnPct || t.pnl_pct || 0);

    let key: string;
    if (retPct > bullThreshold) {
      key = 'BULL_TREND';
    } else if (retPct < bearThreshold) {
      key = 'BEAR_TREND';
    } else {
      key = 'SIDEWAYS_CHOP';
    }

    regimes[key].trades++;
    regimes[key].pnl += pnl;
    regimes[key].returns.push(retPct);
    if (pnl > 0) regimes[key].wins++;
  });

  return Object.entries(regimes)
    .filter(([_, data]) => data.trades > 0)
    .map(([regime, data]) => {
      const meanRet = data.returns.length > 0 ? data.returns.reduce((a, b) => a + b, 0) / data.returns.length : 0;
      const stdRet = data.returns.length > 1
        ? Math.sqrt(data.returns.reduce((sum, r) => sum + (r - meanRet) ** 2, 0) / (data.returns.length - 1))
        : 0;
      const sharpe = stdRet > 0.001 ? Number((meanRet / stdRet).toFixed(2)) : 0;

      return {
        regime,
        tradeCount: data.trades,
        netPnl: Number(data.pnl.toFixed(2)),
        winRate: Number(((data.wins / data.trades) * 100).toFixed(1)),
        sharpe: Math.max(-5.0, Math.min(sharpe, 5.0)), // Sanity clamp
      };
    });
}

/* ─────────────────────────────────────────────────────────────────────────────
 * POSTHOG TELEMETRY, SESSION REPLAY & USER ANALYTICS
 * ───────────────────────────────────────────────────────────────────────────── */

import posthog from 'posthog-js';

export const POSTHOG_KEY =
  process.env.NEXT_PUBLIC_POSTHOG_KEY ||
  process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN ||
  'phc_AyoHjEeXYhyzoQZ29j3FyurKF7DJsfA4wZ6pZFUmYs9p';
export const POSTHOG_HOST =
  process.env.NEXT_PUBLIC_POSTHOG_HOST || '/ingest';

function isPostHogReady(): boolean {
  return typeof window !== 'undefined' && Boolean(posthog.__loaded);
}

/**
 * Capture generic custom telemetry event
 */
export function trackEvent(eventName: string, properties?: Record<string, any>): void {
  if (!isPostHogReady()) return;
  try {
    posthog.capture(eventName, {
      ...properties,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('[PostHog] capture error:', err);
  }
}

/**
 * Capture explicit UI click event
 */
export function trackClick(elementName: string, properties?: Record<string, any>): void {
  trackEvent('ui_click', {
    element: elementName,
    ...properties,
  });
}

/**
 * Track strategy prompt compilation / submission in Furnace Studio
 */
export function trackStrategyPrompt(
  prompt: string,
  market?: string,
  metadata?: Record<string, any>
): void {
  trackEvent('strategy_prompt_submitted', {
    prompt_length: prompt.length,
    market: market || 'EQUITY',
    has_indicators: /RSI|EMA|SMA|MACD|VWAP|Supertrend/i.test(prompt),
    has_options: /strangle|straddle|iron condor|call|put|delta/i.test(prompt),
    prompt_preview: prompt.slice(0, 120),
    ...metadata,
  });
}

/**
 * Track backtest execution
 */
export function trackBacktestExecution(
  strategyName: string,
  symbol: string,
  timeframe: string,
  mode?: string
): void {
  trackEvent('backtest_executed', {
    strategy_name: strategyName,
    symbol,
    timeframe,
    mode: mode || 'PAPER',
  });
}

/**
 * Track broker gateway operations
 */
export function trackBrokerAction(
  action: 'connect' | 'reconnect' | 'disconnect' | 'sync' | 'fail',
  broker: string,
  extra?: Record<string, any>
): void {
  trackEvent('broker_gateway_action', {
    broker_name: broker.toUpperCase(),
    action,
    ...extra,
  });
}

/**
 * Track live / paper bot deployment
 */
export function trackBotDeployment(
  strategyName: string,
  mode: 'LIVE' | 'PAPER',
  broker: string,
  capital?: number
): void {
  trackEvent('bot_deployed', {
    strategy_name: strategyName,
    execution_mode: mode,
    broker_name: broker.toUpperCase(),
    capital: capital || 0,
  });
}

/**
 * Track emergency kill switch
 */
export function trackKillSwitch(source: string): void {
  trackEvent('kill_switch_triggered', {
    source,
    level: 'CRITICAL',
  });
}

/**
 * Identify user with full traits for PostHog person profiles & session replay linking
 */
export function identifyUser(userId: string, traits?: Record<string, any>): void {
  if (!isPostHogReady()) return;
  try {
    posthog.identify(userId, traits);
  } catch (err) {
    console.warn('[PostHog] identify error:', err);
  }
}

/**
 * Update user person properties (e.g. tier, capital, broker)
 */
export function setUserProperties(properties: Record<string, any>): void {
  if (!isPostHogReady()) return;
  try {
    posthog.people.set(properties);
  } catch (err) {
    console.warn('[PostHog] setUserProperties error:', err);
  }
}

/**
 * Reset PostHog user identity on logout
 */
export function resetUser(): void {
  if (!isPostHogReady()) return;
  try {
    posthog.reset();
  } catch (err) {
    console.warn('[PostHog] reset error:', err);
  }
}

/**
 * Force-start session recording (replays)
 */
export function ensureSessionRecording(): void {
  if (!isPostHogReady()) return;
  try {
    posthog.startSessionRecording();
  } catch {}
}

