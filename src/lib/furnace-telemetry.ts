/**
 * src/lib/furnace-telemetry.ts — Furnace-1 SLA Hit-Rate Telemetry
 * Crucible Technologies Pvt Ltd — CONFIDENTIAL
 *
 * Tracks Tier 0 (Furnace-1 local/vLLM) vs Tier 1 (DeepSeek/Bedrock cloud) 
 * usage ratios, latency distributions, and compilation success rates.
 * 
 * Used for SLA monitoring: target is 80%+ Tier 0 hit rate with P95 < 10s.
 */
import fs from 'fs';
import path from 'path';

// ── Types ──

export interface TelemetryEvent {
  timestamp: string;          // ISO 8601
  source: 'Furnace-1 (Tier 0)' | 'DeepSeek V4 (Tier 1)' | 'Bedrock (Tier 1)';
  source_raw: string;         // raw source string from compile response
  status: 'SUCCESS' | 'REFUSE' | 'CLARIFY' | 'ERROR';
  latency_ms: number;
  tokens_generated: number;
  market_regime?: string;
  is_authenticated: boolean;
  is_refinement: boolean;
}

export interface TelemetryAggregate {
  period: { from: string; to: string };
  total_compilations: number;
  tier0_count: number;
  tier0_hit_rate: number;     // 0-1
  tier1_count: number;
  tier1_hit_rate: number;
  success_count: number;
  success_rate: number;
  latency_p50: number;
  latency_p95: number;
  latency_p99: number;
  latency_mean: number;
  avg_tokens: number;
  refusal_count: number;
  clarify_count: number;
  error_count: number;
}

// ── Constants ──

const TELEMETRY_DIR = path.join(process.cwd(), '.furnace-telemetry');
const EVENTS_FILE = path.join(TELEMETRY_DIR, 'events.jsonl');
const MAX_EVENTS = 100_000; // rotate at 100K events
const AGGREGATE_WINDOW_MS = 24 * 60 * 60 * 1000; // 24h rolling

// Map raw source strings to tier labels
function classifyTier(sourceRaw: string): 'Furnace-1 (Tier 0)' | 'DeepSeek V4 (Tier 1)' | 'Bedrock (Tier 1)' {
  const s = sourceRaw.toLowerCase();
  if (s.includes('vllm') || s.includes('local_python') || s.includes('furnace-1')) {
    return 'Furnace-1 (Tier 0)';
  }
  if (s.includes('deepseek') || s.includes('azure')) {
    return 'DeepSeek V4 (Tier 1)';
  }
  if (s.includes('bedrock')) {
    return 'Bedrock (Tier 1)';
  }
  // Default: unknown sources map to Tier 1 (cloud)
  return 'DeepSeek V4 (Tier 1)';
}

// ── File I/O ──

function ensureDir(): void {
  if (!fs.existsSync(TELEMETRY_DIR)) {
    fs.mkdirSync(TELEMETRY_DIR, { recursive: true });
  }
}

function readEvents(): TelemetryEvent[] {
  ensureDir();
  if (!fs.existsSync(EVENTS_FILE)) return [];
  const raw = fs.readFileSync(EVENTS_FILE, 'utf-8');
  return raw
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));
}

function appendEvent(event: TelemetryEvent): void {
  ensureDir();
  const events = readEvents();
  
  // Rotate if over max
  if (events.length >= MAX_EVENTS) {
    const archiveFile = path.join(TELEMETRY_DIR, `events.${Date.now()}.jsonl`);
    fs.writeFileSync(archiveFile, events.map(e => JSON.stringify(e)).join('\n') + '\n');
    fs.writeFileSync(EVENTS_FILE, ''); // clear for fresh events
  }
  
  fs.appendFileSync(EVENTS_FILE, JSON.stringify(event) + '\n');
}

// ── Public API ──

/**
 * Record a compilation event for SLA telemetry.
 * Called from the /api/furnace/compile route after each compilation.
 */
export function recordCompileTelemetry(params: {
  source_raw: string;
  status: string;
  latency_ms: number;
  tokens_generated: number;
  market_regime?: string;
  is_authenticated: boolean;
  is_refinement: boolean;
}): void {
  const event: TelemetryEvent = {
    timestamp: new Date().toISOString(),
    source: classifyTier(params.source_raw),
    source_raw: params.source_raw,
    status: params.status as TelemetryEvent['status'],
    latency_ms: params.latency_ms,
    tokens_generated: params.tokens_generated,
    market_regime: params.market_regime || 'UNKNOWN',
    is_authenticated: params.is_authenticated,
    is_refinement: params.is_refinement,
  };
  
  // Async append — don't block the response
  setImmediate(() => {
    try {
      appendEvent(event);
    } catch {
      // Silently ignore write errors — telemetry is best-effort
    }
  });
}

/**
 * Compute SLA aggregates for the specified rolling window.
 */
export function getSlaAggregates(
  windowMs: number = AGGREGATE_WINDOW_MS
): TelemetryAggregate {
  const events = readEvents();
  const now = Date.now();
  const cutoff = now - windowMs;
  
  const windowed = events.filter(e => {
    const ts = new Date(e.timestamp).getTime();
    return ts >= cutoff && ts <= now;
  });

  if (windowed.length === 0) {
    return {
      period: { from: new Date(cutoff).toISOString(), to: new Date(now).toISOString() },
      total_compilations: 0,
      tier0_count: 0,
      tier0_hit_rate: 0,
      tier1_count: 0,
      tier1_hit_rate: 0,
      success_count: 0,
      success_rate: 0,
      latency_p50: 0,
      latency_p95: 0,
      latency_p99: 0,
      latency_mean: 0,
      avg_tokens: 0,
      refusal_count: 0,
      clarify_count: 0,
      error_count: 0,
    };
  }

  const tier0 = windowed.filter(e => e.source === 'Furnace-1 (Tier 0)').length;
  const tier1 = windowed.length - tier0;
  const successes = windowed.filter(e => e.status === 'SUCCESS').length;
  const latencies = windowed.map(e => e.latency_ms).sort((a, b) => a - b);
  const totalTokens = windowed.reduce((sum, e) => sum + e.tokens_generated, 0);

  return {
    period: {
      from: new Date(cutoff).toISOString(),
      to: new Date(now).toISOString(),
    },
    total_compilations: windowed.length,
    tier0_count: tier0,
    tier0_hit_rate: tier0 / windowed.length,
    tier1_count: tier1,
    tier1_hit_rate: tier1 / windowed.length,
    success_count: successes,
    success_rate: successes / windowed.length,
    latency_p50: latencies[Math.floor(latencies.length * 0.5)],
    latency_p95: latencies[Math.floor(latencies.length * 0.95)],
    latency_p99: latencies[Math.floor(latencies.length * 0.99)],
    latency_mean: latencies.reduce((s, l) => s + l, 0) / latencies.length,
    avg_tokens: totalTokens / windowed.length,
    refusal_count: windowed.filter(e => e.status === 'REFUSE').length,
    clarify_count: windowed.filter(e => e.status === 'CLARIFY').length,
    error_count: windowed.filter(e => e.status === 'ERROR').length,
  };
}

/**
 * Get recent telemetry events (for debugging/admin UI).
 */
export function getRecentEvents(limit: number = 100): TelemetryEvent[] {
  const events = readEvents();
  return events.slice(-limit);
}

/**
 * Get total event count (for monitoring dashboard).
 */
export function getEventCount(): number {
  return readEvents().length;
}