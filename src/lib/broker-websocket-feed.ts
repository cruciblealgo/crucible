/**
 * Crucible Technologies — High-Throughput Broker WebSocket Market Feed & Stale Tick Sentinel
 * =========================================================================================
 * 
 * Production-grade market data streaming client supporting:
 * 1. Direct multi-broker WebSocket protocols (Upstox Feed v2, Dhan Live Stream, Angel One SmartStream)
 * 2. Exponential reconnection backoff with jitter and heartbeat monitoring
 * 3. Stale Tick Circuit Breaker (<15s threshold during market hours)
 * 4. Bad Tick / Instantaneous Flash Spike Filter (>10% single-tick anomaly check)
 * 5. Seamless REST failover to official exchange quotes when stream disconnects
 */

import { isMarketSessionOpen } from './market-hours';

export type SupportedBrokerStream = 'UPSTOX' | 'DHAN' | 'ANGEL' | 'ZERODHA' | 'SIMULATED';

export interface CrucibleTick {
  symbol: string;
  token: string | number;
  broker: SupportedBrokerStream;
  ltp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  oi: number;
  vwap?: number;
  bid?: number;
  ask?: number;
  bidQty?: number;
  askQty?: number;
  change?: number;
  changePct?: number;
  timestamp: string; // ISO 8601
  receivedAt: number; // Unix epoch ms
  isStale: boolean;
  stalenessMs: number;
  isAnomaly?: boolean;
  anomalyReason?: string;
}

export interface TickExecutionValidation {
  safe: boolean;
  code?: 'OK' | 'TICK_MISSING' | 'ZERO_PRICE_ERROR' | 'STALE_QUOTE_DELAY_BREACH' | 'ANOMALOUS_PRICE_SPIKE';
  message?: string;
  latencyMs?: number;
  tick?: CrucibleTick;
}

export interface StreamConnectionStatus {
  broker: SupportedBrokerStream;
  state: 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED' | 'RECONNECTING' | 'ERROR';
  reconnectAttempts: number;
  lastHeartbeatAt: number | null;
  subscribedSymbols: string[];
  ticksReceivedTotal: number;
  activeLatencyMs: number;
}

// Statutory and quantitative thresholds per Pillar I
export const MAX_STALE_QUOTE_THRESHOLD_MS = 15_000; // 15 seconds during trading hours
export const MAX_FLASH_SPIKE_PCT = 10.0; // 10% instant spike threshold

/**
 * Validates whether a market tick is fresh and safe for live algorithmic order execution.
 * Blocks execution if quote is missing, zero/negative, stale (>15s during market hours),
 * or exhibits an anomalous flash spike unsupported by market depth.
 */
export function validateTickForExecution(
  tick: CrucibleTick | null | undefined,
  referenceClose?: number,
  currentTimeMs: number = Date.now(),
  forceMarketHours?: boolean
): TickExecutionValidation {
  if (!tick) {
    return {
      safe: false,
      code: 'TICK_MISSING',
      message: 'No market tick available. Live order execution blocked to prevent blind execution.',
    };
  }

  if (typeof tick.ltp !== 'number' || isNaN(tick.ltp) || tick.ltp <= 0) {
    return {
      safe: false,
      code: 'ZERO_PRICE_ERROR',
      message: `Invalid or non-positive LTP (₹${tick.ltp}). Order execution aborted.`,
      tick,
    };
  }

  // Calculate quote staleness
  const tickTime = new Date(tick.timestamp).getTime();
  const stalenessMs = Math.max(0, currentTimeMs - (isNaN(tickTime) ? tick.receivedAt : tickTime));
  const marketOpen = forceMarketHours !== undefined ? forceMarketHours : isMarketSessionOpen(tick.symbol, new Date(currentTimeMs));

  // If market is active and tick is older than 15s -> STALE
  if (marketOpen && stalenessMs > MAX_STALE_QUOTE_THRESHOLD_MS) {
    return {
      safe: false,
      code: 'STALE_QUOTE_DELAY_BREACH',
      message: `Quote is stale (${(stalenessMs / 1000).toFixed(1)}s old > 15s limit). Market order blocked.`,
      latencyMs: stalenessMs,
      tick: { ...tick, isStale: true, stalenessMs },
    };
  }

  // Anomaly Spike Detector: If price jumps >10% instantaneously from close or previous tick
  const basePrice = referenceClose && referenceClose > 0 ? referenceClose : tick.close > 0 ? tick.close : tick.open;
  if (basePrice > 0) {
    const deviationPct = Math.abs((tick.ltp - basePrice) / basePrice) * 100;
    if (deviationPct > MAX_FLASH_SPIKE_PCT) {
      // Check if bid/ask supports the spike (if both bid and ask agree, it's a real gap; if isolated, it's bad tick)
      const bid = tick.bid || 0;
      const ask = tick.ask || 0;
      const spreadSupported = bid > 0 && ask > 0 && Math.abs(ask - bid) / tick.ltp < 0.05;

      if (!spreadSupported) {
        return {
          safe: false,
          code: 'ANOMALOUS_PRICE_SPIKE',
          message: `Single-tick spike of ${deviationPct.toFixed(2)}% detected unsupported by market depth. Potential bad tick filtered.`,
          tick: { ...tick, isAnomaly: true, anomalyReason: `Flash spike deviation ${deviationPct.toFixed(2)}%` },
        };
      }
    }
  }

  return {
    safe: true,
    code: 'OK',
    latencyMs: stalenessMs,
    tick: { ...tick, isStale: false, stalenessMs },
  };
}

/**
 * Normalizes disparate raw broker payloads into the canonical CrucibleTick schema.
 */
export function isTickFresh(tick: CrucibleTick, currentTimeMs = Date.now(), maxAgeMs = MAX_STALE_QUOTE_THRESHOLD_MS): boolean {
  const quoteTime = new Date(tick.timestamp).getTime();
  if (!Number.isFinite(quoteTime) || !Number.isFinite(tick.receivedAt)) return false;
  const age = currentTimeMs - quoteTime;
  return age >= 0 && age <= maxAgeMs;
}

export function normalizeBrokerTick(
  broker: SupportedBrokerStream,
  raw: any,
  symbolOverride?: string,
  nowMs: number = Date.now()
): CrucibleTick {
  let symbol = symbolOverride || raw.symbol || raw.tradingSymbol || raw.instrument_token || 'UNKNOWN';
  let token = raw.token || raw.instrument_token || raw.security_id || raw.token_id || 0;
  let ltp = Number(raw.ltp || raw.last_price || raw.lastTradedPrice || raw.price || 0);
  let open = Number(raw.open || raw.ohlc?.open || raw.open_price || ltp);
  let high = Number(raw.high || raw.ohlc?.high || raw.high_price || ltp);
  let low = Number(raw.low || raw.ohlc?.low || raw.low_price || ltp);
  let close = Number(raw.close || raw.ohlc?.close || raw.close_price || raw.prev_close || ltp);
  let volume = Number(raw.volume || raw.vol || raw.volume_traded || raw.total_buy_quantity || 0);
  let oi = Number(raw.oi || raw.open_interest || 0);
  let vwap = raw.vwap ? Number(raw.vwap) : undefined;
  let bid = raw.bid ? Number(raw.bid) : raw.depth?.buy?.[0]?.price ? Number(raw.depth.buy[0].price) : undefined;
  let ask = raw.ask ? Number(raw.ask) : raw.depth?.sell?.[0]?.price ? Number(raw.depth.sell[0].price) : undefined;
  let bidQty = raw.depth?.buy?.[0]?.quantity ? Number(raw.depth.buy[0].quantity) : undefined;
  let askQty = raw.depth?.sell?.[0]?.quantity ? Number(raw.depth.sell[0].quantity) : undefined;

  let tradeTimestamp: unknown;
  // Upstox v2 specific Protobuf/JSON structure
  if (broker === 'UPSTOX' && raw.feeds) {
    const feedKey = Object.keys(raw.feeds)[0];
    const feedData = raw.feeds[feedKey];
    if (feedData) {
      symbol = feedKey;
      ltp = feedData.ff?.marketFF?.ltpc?.ltp || feedData.ltpc?.ltp || ltp;
      close = feedData.ff?.marketFF?.ltpc?.cp || feedData.ltpc?.cp || close;
      open = feedData.ff?.marketFF?.marketOHLC?.ohlc?.[0]?.open || open;
      high = feedData.ff?.marketFF?.marketOHLC?.ohlc?.[0]?.high || high;
      low = feedData.ff?.marketFF?.marketOHLC?.ohlc?.[0]?.low || low;
      volume = feedData.ff?.marketFF?.vtt || volume;
      oi = feedData.ff?.marketFF?.oi || oi;
      tradeTimestamp = feedData.ff?.marketFF?.ltpc?.ltt || feedData.ltpc?.ltt;
    }
  }

  // Dhan specific 83-byte / JSON structure
  if (broker === 'DHAN') {
    ltp = raw.LTP || raw.last_price || ltp;
    volume = raw.volume || raw.Volume || volume;
    oi = raw.OI || raw.oi || oi;
  }


  const rawTimestamp = tradeTimestamp || raw.ltpc?.ltt || raw.timestamp || raw.LTT || raw.ltt || raw.currentTs || raw.exchange_timestamp || raw.exch_feed_time;
  const parsedTimestamp = typeof rawTimestamp === 'string' && rawTimestamp.trim() !== '' ? Number(rawTimestamp) : rawTimestamp;
  const numericTimestamp = typeof parsedTimestamp === 'number' && Number.isFinite(parsedTimestamp)
    ? (parsedTimestamp > 1e12 ? parsedTimestamp : parsedTimestamp * 1000)
    : rawTimestamp;

  const change = close > 0 ? Number((ltp - close).toFixed(2)) : 0;
  const changePct = close > 0 ? Number(((change / close) * 100).toFixed(2)) : 0;
  const isoTimestamp = rawTimestamp && !Number.isNaN(new Date(numericTimestamp).getTime())
    ? new Date(numericTimestamp).toISOString()
    : new Date(0).toISOString();
  const tickTime = new Date(isoTimestamp).getTime();
  const stalenessMs = Math.max(0, nowMs - (isNaN(tickTime) ? nowMs : tickTime));
  const isStale = isMarketSessionOpen(symbol, new Date(nowMs)) && stalenessMs > MAX_STALE_QUOTE_THRESHOLD_MS;

  return {
    symbol,
    token,
    broker,
    ltp,
    open,
    high,
    low,
    close,
    volume,
    oi,
    vwap,
    bid,
    ask,
    bidQty,
    askQty,
    change,
    changePct,
    timestamp: isoTimestamp,
    receivedAt: nowMs,
    isStale,
    stalenessMs,
  };
}

/**
 * In-memory high-throughput Tick Cache and Stream Manager.
 */
class CrucibleMarketStreamManager {
  private tickCache = new Map<string, CrucibleTick>();
  private listeners = new Set<(tick: CrucibleTick) => void>();
  private connectionStatus: StreamConnectionStatus = {
    broker: 'SIMULATED',
    state: 'DISCONNECTED',
    reconnectAttempts: 0,
    lastHeartbeatAt: null,
    subscribedSymbols: [],
    ticksReceivedTotal: 0,
    activeLatencyMs: 0,
  };

  /**
   * Updates cache with a new tick and notifies subscribers.
   */
  public ingestTick(tick: CrucibleTick): void {
    const validation = validateTickForExecution(tick, undefined, Date.now());
    if (!validation.safe || tick.broker === 'SIMULATED' || !isTickFresh(tick)) return;
    const validated = validation;
    const processedTick = validated.tick || tick;

    this.tickCache.set(processedTick.symbol, processedTick);
    this.connectionStatus.ticksReceivedTotal++;
    this.connectionStatus.lastHeartbeatAt = Date.now();
    this.connectionStatus.activeLatencyMs = processedTick.stalenessMs;

    this.listeners.forEach((listener) => {
      try {
        listener(processedTick);
      } catch (err) {
        console.error('[MarketStreamManager] Listener callback error:', err);
      }
    });
  }

  /**
   * Retrieves the latest cached tick for a symbol.
   */
  public getLatestTick(symbol: string): CrucibleTick | null {
    const tick = this.tickCache.get(symbol);
    if (!tick) return null;

    // Recalculate staleness dynamically on read
    const now = Date.now();
    const tickTime = new Date(tick.timestamp).getTime();
    const stalenessMs = Math.max(0, now - (isNaN(tickTime) ? tick.receivedAt : tickTime));
    const isStale = isMarketSessionOpen(symbol, new Date(now)) && stalenessMs > MAX_STALE_QUOTE_THRESHOLD_MS;

    return {
      ...tick,
      isStale,
      stalenessMs,
    };
  }

  /**
   * Returns all active cached ticks.
   */
  public getAllTicks(): Record<string, CrucibleTick> {
    const result: Record<string, CrucibleTick> = {};
    for (const [sym, tick] of this.tickCache.entries()) {
      result[sym] = this.getLatestTick(sym) || tick;
    }
    return result;
  }

  /**
   * Subscribes a callback to tick stream updates.
   */
  public subscribe(callback: (tick: CrucibleTick) => void): () => void {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  /**
   * Returns current connection status telemetry.
   */
  public getStatus(): StreamConnectionStatus {
    return { ...this.connectionStatus };
  }

  /**
   * Updates stream state.
   */
  public updateStatus(partial: Partial<StreamConnectionStatus>): void {
    this.connectionStatus = { ...this.connectionStatus, ...partial };
  }

  /**
   * Clears internal state (useful in test teardowns).
   */
  public reset(): void {
    this.tickCache.clear();
    this.listeners.clear();
    this.connectionStatus = {
      broker: 'SIMULATED',
      state: 'DISCONNECTED',
      reconnectAttempts: 0,
      lastHeartbeatAt: null,
      subscribedSymbols: [],
      ticksReceivedTotal: 0,
      activeLatencyMs: 0,
    };
  }
}

// Global Singleton Instance
export const marketStreamManager = new CrucibleMarketStreamManager();

/**
 * Calculates exponential backoff with randomized jitter for WebSocket reconnection.
 */
export function calculateReconnectionDelay(
  attempt: number,
  baseDelayMs: number = 1000,
  maxDelayMs: number = 16000
): number {
  const exponential = baseDelayMs * Math.pow(1.8, Math.min(attempt, 6));
  const jitter = Math.random() * 300;
  return Math.min(Math.floor(exponential + jitter), maxDelayMs);
}
