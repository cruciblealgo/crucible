/**
 * Crucible Technologies — Supabase Connection Pooler & Transient Failure Shield
 * ==============================================================================
 * 
 * Provides connection pooling resilience for Serverless Next.js and backend workers:
 * 1. Differentiates PgBouncer Transaction Pooler (Port 6543) vs Direct PostgreSQL (Port 5432)
 * 2. Automatic exponential backoff retry for transient connection slot exhaustion
 * 3. Connection pool telemetry and health probes
 */

import { createServiceClient } from './supabase/service';

export interface PoolerConfig {
  mode: 'PGBOUNCER_TRANSACTION' | 'DIRECT_POSTGRES' | 'SUPABASE_REST_GATEWAY';
  port: number;
  host: string;
  isPoolerOptimized: boolean;
  recommendation?: string;
}

export interface PoolHealthTelemetry {
  status: 'HEALTHY' | 'DEGRADED' | 'DOWN';
  roundTripMs: number;
  testedTable: string;
  rowCount: number;
  poolerMode: string;
  error?: string;
  timestamp: string;
}

// Known transient PostgreSQL errors that warrant immediate retry
const TRANSIENT_PG_ERRORS = [
  'remaining connection slots are reserved',
  'terminating connection due to administrator command',
  'connection terminated unexpectedly',
  'server closed the connection unexpectedly',
  'timeout',
  'econnreset',
  'etimedout',
  '57p01',
  '08006',
  '08001',
  'connection pool exhausted',
];

/**
 * Inspects database environment variables to verify PgBouncer transaction pooling configuration.
 */
export function getSupabaseConnectionConfig(): PoolerConfig {
  const dbUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || '';

  if (dbUrl) {
    try {
      const parsed = new URL(dbUrl);
      const port = parseInt(parsed.port || '5432', 10);
      const host = parsed.hostname;

      if (port === 6543 || host.includes('pooler.supabase.com')) {
        return {
          mode: 'PGBOUNCER_TRANSACTION',
          port: 6543,
          host,
          isPoolerOptimized: true,
          recommendation: 'Optimized for high-concurrency serverless execution (Port 6543).',
        };
      }

      return {
        mode: 'DIRECT_POSTGRES',
        port,
        host,
        isPoolerOptimized: false,
        recommendation: 'Warning: Direct port 5432 in serverless can exhaust Postgres connections. Switch to port 6543 PgBouncer.',
      };
    } catch {
      // Unparseable URL, fall through
    }
  }

  // Supabase JS REST Gateway automatically manages HTTP keepalive and connection pooling
  return {
    mode: 'SUPABASE_REST_GATEWAY',
    port: 443,
    host: 'supabase.co',
    isPoolerOptimized: true,
    recommendation: 'Supabase PostgREST Data API active with built-in connection pooling.',
  };
}

/**
 * Executes a Supabase database operation with automatic exponential backoff retry
 * upon transient connection drops or pool saturation.
 */
export async function executePooledQuery<T>(
  operation: () => Promise<T>,
  options: {
    maxRetries?: number;
    baseDelayMs?: number;
    operationLabel?: string;
  } = {}
): Promise<T> {
  const { maxRetries = 3, baseDelayMs = 200, operationLabel = 'PooledQuery' } = options;

  let lastError: any = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (err: any) {
      lastError = err;
      const errMsg = (err?.message || String(err)).toLowerCase();

      const isTransient = TRANSIENT_PG_ERRORS.some((pattern) => errMsg.includes(pattern));

      if (!isTransient || attempt === maxRetries) {
        throw err;
      }

      const delay = baseDelayMs * Math.pow(2, attempt) + Math.random() * 100;
      console.warn(
        `[PoolerRetry] Transient DB failure in ${operationLabel} (attempt ${attempt + 1}/${maxRetries + 1}): "${err.message}". Retrying in ${Math.round(delay)}ms...`
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  throw lastError;
}

/**
 * Probes the live Supabase connection pool latency and operational health.
 */
export async function probeDatabasePoolHealth(): Promise<PoolHealthTelemetry> {
  const config = getSupabaseConnectionConfig();
  const startTime = Date.now();

  try {
    const supabase = createServiceClient();
    const { data, error } = await executePooledQuery(
      async () => supabase.from('user_broker_sessions').select('id', { count: 'exact', head: true }),
      { maxRetries: 2, operationLabel: 'PoolHealthProbe' }
    );

    const roundTripMs = Date.now() - startTime;

    if (error) {
      return {
        status: 'DEGRADED',
        roundTripMs,
        testedTable: 'user_broker_sessions',
        rowCount: 0,
        poolerMode: config.mode,
        error: error.message,
        timestamp: new Date().toISOString(),
      };
    }

    return {
      status: roundTripMs < 500 ? 'HEALTHY' : 'DEGRADED',
      roundTripMs,
      testedTable: 'user_broker_sessions',
      rowCount: data?.length || 0,
      poolerMode: config.mode,
      timestamp: new Date().toISOString(),
    };
  } catch (err: any) {
    return {
      status: 'DOWN',
      roundTripMs: Date.now() - startTime,
      testedTable: 'user_broker_sessions',
      rowCount: 0,
      poolerMode: config.mode,
      error: err.message || String(err),
      timestamp: new Date().toISOString(),
    };
  }
}

