import { NextResponse } from 'next/server';

interface RateLimitRecord {
  timestamps: number[];
  lastCleanup: number;
}

interface RateLimitConfig {
  limit: number;      // Maximum allowed requests in the window
  windowMs: number;   // Sliding window duration in milliseconds
  identifier?: string;// Custom ID (e.g. userId or custom key). If omitted, client IP is used.
}

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;       // Unix timestamp (seconds) when the window resets
  retryAfter: number;  // Seconds until the user can retry
}

// In-memory store for tracking request timestamps per identifier
const store = new Map<string, RateLimitRecord>();

// Periodic garbage collection: clean stale entries every 5 minutes
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
let lastGlobalCleanup = Date.now();

function purgeStaleEntries() {
  const now = Date.now();
  if (now - lastGlobalCleanup < CLEANUP_INTERVAL_MS) return;

  lastGlobalCleanup = now;
  for (const [key, record] of store.entries()) {
    // Remove records whose newest timestamp is older than 10 minutes
    const newest = record.timestamps[record.timestamps.length - 1] || 0;
    if (now - newest > 10 * 60 * 1000) {
      store.delete(key);
    }
  }
}

/**
 * Extract client IP address from trusted proxy headers without trusting
 * client-prepended X-Forwarded-For entries.
 */
export function getClientIp(req: Request): string {
  // 1. AWS CloudFront edge-set viewer address (format: "IP:port" or "[IPv6]:port")
  const cfViewerAddress = req.headers.get('cloudfront-viewer-address');
  if (cfViewerAddress) {
    const trimmed = cfViewerAddress.trim();
    if (trimmed.startsWith('[')) {
      const endBracket = trimmed.indexOf(']');
      if (endBracket > 1) return trimmed.slice(1, endBracket);
    }
    const lastColon = trimmed.lastIndexOf(':');
    // Strip :port for IPv4 (single colon)
    if (lastColon > 0 && trimmed.indexOf(':') === lastColon) {
      return trimmed.slice(0, lastColon);
    }
    return trimmed;
  }

  // 2. Cloudflare edge-set client IP
  const cfIp = req.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim();

  // 3. Rightmost hop in X-Forwarded-For (appended by the trusted reverse proxy,
  //    unlike the leftmost entry which clients can freely spoof)
  const forwardedFor = req.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const hops = forwardedFor
      .split(',')
      .map((ip) => ip.trim())
      .filter(Boolean);
    if (hops.length > 0) {
      return hops[hops.length - 1];
    }
  }

  const realIp = req.headers.get('x-real-ip');
  if (realIp) return realIp.trim();

  return '127.0.0.1';
}

/**
 * Sliding window rate limit checker (Zero external dependencies, memory-safe)
 */
export function rateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  purgeStaleEntries();

  const now = Date.now();
  const windowStart = now - windowMs;

  let record = store.get(key);
  if (!record) {
    record = { timestamps: [], lastCleanup: now };
    store.set(key, record);
  }

  // Filter out timestamps outside the active sliding window
  record.timestamps = record.timestamps.filter((ts) => ts > windowStart);

  const currentCount = record.timestamps.length;
  const remaining = Math.max(0, limit - currentCount - 1);
  const oldestTimestamp = record.timestamps[0] || now;
  const resetTimestamp = Math.ceil((oldestTimestamp + windowMs) / 1000);
  const retryAfter = Math.max(1, Math.ceil((oldestTimestamp + windowMs - now) / 1000));

  if (currentCount >= limit) {
    return {
      success: false,
      limit,
      remaining: 0,
      reset: resetTimestamp,
      retryAfter,
    };
  }

  // Record this valid request
  record.timestamps.push(now);

  return {
    success: true,
    limit,
    remaining,
    reset: resetTimestamp,
    retryAfter: 0,
  };
}

/**
 * High-level helper for Next.js Route Handlers
 * Returns rate limit result and a pre-built HTTP 429 response if limit is exceeded.
 */
export function checkRateLimit(
  req: Request,
  config: RateLimitConfig
): {
  success: boolean;
  result: RateLimitResult;
  errorResponse?: NextResponse;
} {
  const ip = getClientIp(req);
  const identifierKey = config.identifier
    ? `user:${config.identifier}`
    : `ip:${ip}`;

  const result = rateLimit(identifierKey, config.limit, config.windowMs);

  if (!result.success) {
    const errorResponse = NextResponse.json(
      {
        error: 'Too Many Requests',
        message: `Rate limit exceeded. Free tier allows ${config.limit} requests per ${Math.round(config.windowMs / 1000)}s. Please wait ${result.retryAfter}s before retrying.`,
        retryAfter: result.retryAfter,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(result.retryAfter),
          'X-RateLimit-Limit': String(result.limit),
          'X-RateLimit-Remaining': String(result.remaining),
          'X-RateLimit-Reset': String(result.reset),
        },
      }
    );

    return {
      success: false,
      result,
      errorResponse,
    };
  }

  return {
    success: true,
    result,
  };
}

/**
 * Recommended Presets for Free-Tier Protection
 */
export const RATE_LIMIT_PRESETS = {
  // Free Gemini/Groq Strategy synthesis: 10 requests per minute per IP/User
  AI_BUILDER: { limit: 10, windowMs: 60 * 1000 },
  // Free Gemini Platform Guide Chat: 15 requests per minute per IP
  GUIDE_CHAT: { limit: 15, windowMs: 60 * 1000 },
  // Auth & Login protection: 5 attempts per minute per IP
  AUTH: { limit: 5, windowMs: 60 * 1000 },
  // General Data / Backtest queries: 30 requests per minute
  GENERAL_API: { limit: 30, windowMs: 60 * 1000 },
} as const;
