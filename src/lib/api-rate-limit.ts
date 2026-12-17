import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { secureLog } from '@/lib/secure-logger';

export interface RateLimitTier {
  name: string;
  maxRequests: number;
  windowMs: number;
  blockDurationMs: number;
}

export const RATE_LIMIT_TIERS: Record<string, RateLimitTier> = {
  critical: {
    name: 'Critical (Order Placement, Kill Switch)',
    maxRequests: 10,
    windowMs: 60 * 1000,
    blockDurationMs: 15 * 60 * 1000,
  },
  high: {
    name: 'High (Broker Connections, Strategy Deploy)',
    maxRequests: 30,
    windowMs: 60 * 1000,
    blockDurationMs: 10 * 60 * 1000,
  },
  standard: {
    name: 'Standard (AI Builder, Backtest)',
    maxRequests: 60,
    windowMs: 60 * 1000,
    blockDurationMs: 5 * 60 * 1000,
  },
  generous: {
    name: 'Generous (Dashboard, Logs, Read-only)',
    maxRequests: 120,
    windowMs: 60 * 1000,
    blockDurationMs: 2 * 60 * 1000,
  },
  webhook: {
    name: 'Webhook (External callbacks)',
    maxRequests: 200,
    windowMs: 60 * 1000,
    blockDurationMs: 1 * 60 * 1000,
  },
};

export const ENDPOINT_TIER_MAP: Record<string, keyof typeof RATE_LIMIT_TIERS> = {
  '/api/signals': 'critical',
  '/api/broker': 'high',
  '/api/broker/killswitch': 'critical',
  '/api/strategies/deploy': 'high',
  '/api/strategies/save': 'high',
  '/api/ai-builder': 'standard',
  '/api/ai-builder/execute': 'standard',
  '/api/ai-builder/recompute': 'standard',
  '/api/agentic-builder': 'standard',
  '/api/backtest': 'standard',
  '/api/guide-chat': 'standard',
  '/api/subscriptions': 'high',
  '/api/billing/create-order': 'high',
  '/api/billing/verify-payment': 'high',
  '/api/billing/cancel-subscription': 'high',
  '/api/billing/status': 'generous',
  '/api/dashboard/stats': 'generous',
  '/api/logs': 'generous',
  '/api/leads': 'generous',
  '/api/deployments': 'generous',
  '/api/deploy': 'high',
  '/api/deploy/paper': 'high',
  '/api/compliance/audit-hash': 'generous',
  '/api/auth/login': 'critical',
  '/api/auth/2fa': 'high',
  '/api/auth/sessions': 'high',
  '/api/auth/password': 'high',
  '/api/auth/callback': 'standard',
  '/api/cron/refresh-tokens': 'webhook',
  '/api/webhooks/razorpay': 'webhook',
  '/api/webhooks/test-alert': 'webhook',
  '/api/broker/test': 'high',
  '/api/deployment/heartbeat': 'webhook',
};

function getClientIdentifier(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  const ip = forwarded?.split(',')[0]?.trim() || 
             req.headers.get('x-real-ip') || 
             'unknown';
  const userAgent = req.headers.get('user-agent') || 'unknown';
  return `${ip}:${userAgent.slice(0, 50)}`;
}

async function checkRateLimit(
  identifier: string,
  tier: RateLimitTier,
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<{ allowed: boolean; remaining: number; resetAt: number; blocked: boolean }> {
  const now = Date.now();
  const windowStart = now - tier.windowMs;
  const key = `ratelimit:${identifier}:${tier.name}`;

  try {
    const { data: existing } = await supabase
      .from('rate_limit_tracker')
      .select('count, window_start, blocked_until')
      .eq('key', key)
      .single();

    if (existing) {
      if (existing.blocked_until && new Date(existing.blocked_until).getTime() > now) {
        return {
          allowed: false,
          remaining: 0,
          resetAt: new Date(existing.blocked_until).getTime(),
          blocked: true,
        };
      }

      let count = existing.count;
      let windowStartTime = new Date(existing.window_start).getTime();

      if (windowStartTime < windowStart) {
        count = 0;
        windowStartTime = now;
      }

      count++;

      if (count > tier.maxRequests) {
        const blockedUntil = new Date(now + tier.blockDurationMs).toISOString();
        await supabase
          .from('rate_limit_tracker')
          .update({ count, blocked_until: blockedUntil })
          .eq('key', key);
        
        secureLog.warn('Rate limit exceeded', { 
          identifier: identifier.slice(0, 20), 
          tier: tier.name, 
          count,
          blockedUntil 
        });

        return {
          allowed: false,
          remaining: 0,
          resetAt: now + tier.blockDurationMs,
          blocked: true,
        };
      }

      await supabase
        .from('rate_limit_tracker')
        .update({ count })
        .eq('key', key);

      return {
        allowed: true,
        remaining: tier.maxRequests - count,
        resetAt: windowStartTime + tier.windowMs,
        blocked: false,
      };
    } else {
      await supabase
        .from('rate_limit_tracker')
        .insert({
          key,
          count: 1,
          window_start: new Date(now).toISOString(),
          tier: tier.name,
        });

      return {
        allowed: true,
        remaining: tier.maxRequests - 1,
        resetAt: now + tier.windowMs,
        blocked: false,
      };
    }
  } catch (err: any) {
    if (err.code === 'PGRST116') {
      await supabase
        .from('rate_limit_tracker')
        .insert({
          key,
          count: 1,
          window_start: new Date(now).toISOString(),
          tier: tier.name,
        });
      return {
        allowed: true,
        remaining: tier.maxRequests - 1,
        resetAt: now + tier.windowMs,
        blocked: false,
      };
    }
    secureLog.error('Rate limit check failed', { error: err.message });
    return { allowed: true, remaining: tier.maxRequests, resetAt: now + tier.windowMs, blocked: false };
  }
}

export function createRateLimitHeaders(
  allowed: boolean,
  remaining: number,
  resetAt: number,
  limit: number
): Record<string, string> {
  const resetSeconds = Math.ceil((resetAt - Date.now()) / 1000);
  return {
    'X-RateLimit-Limit': String(limit),
    'X-RateLimit-Remaining': String(Math.max(0, remaining)),
    'X-RateLimit-Reset': String(Math.ceil(resetAt / 1000)),
    'Retry-After': allowed ? '' : String(Math.max(1, resetSeconds)),
  };
}

export async function withRateLimit(
  req: NextRequest,
  handler: (req: NextRequest) => Promise<NextResponse>,
  tierOverride?: keyof typeof RATE_LIMIT_TIERS
): Promise<NextResponse> {
  const { createServiceClient } = await import('@/lib/supabase/service');
  const supabase = createServiceClient();
  const identifier = getClientIdentifier(req);
  const path = req.nextUrl.pathname;
  const tierKey = tierOverride || ENDPOINT_TIER_MAP[path] || 'standard';
  const tier = RATE_LIMIT_TIERS[tierKey];

  const { allowed, remaining, resetAt, blocked } = await checkRateLimit(identifier, tier, supabase);
  const headers = createRateLimitHeaders(allowed, remaining, resetAt, tier.maxRequests);

  if (!allowed) {
    return NextResponse.json(
      { 
        error: 'Rate limit exceeded', 
        tier: tier.name,
        retryAfter: Math.ceil((resetAt - Date.now()) / 1000),
      },
      { status: 429, headers }
    );
  }

  const response = await handler(req);
  
  Object.entries(headers).forEach(([key, value]) => {
    if (value) response.headers.set(key, value);
  });

  return response;
}

export function getTierForPath(path: string): keyof typeof RATE_LIMIT_TIERS {
  for (const [pattern, tier] of Object.entries(ENDPOINT_TIER_MAP)) {
    if (path.startsWith(pattern)) return tier;
  }
  return 'standard';
}