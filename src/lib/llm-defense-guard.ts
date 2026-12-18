/**
 * Crucible LLM Defense Guard — 4 Defensive Rings
 * ===============================================
 * Protects LLM quotas (Gemini, Groq, Bedrock, OpenRouter) against automated scrapers,
 * viral unauthenticated traffic spikes, and runaway concurrency:
 *
 * 1. Cloudflare Turnstile — Blocks automated bots and scrapers before reaching the API.
 * 2. Generation Attempt Ledger — guests get 3 completed strategy generations.
 *    Q&A, clarification, cancellation and failed attempts do not consume quota.
 * 3. Semantic Strategy Cache — Archetype hash-matching against pre-compiled strategy library
 *    returning institutional specs in ~15ms with 0 LLM calls.
 * 4. Concurrency Queue — Max 20 concurrent LLM executions with graceful FIFO queueing.
 */

import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getClientIp } from '@/lib/rate-limiter';
import { matchStrategyArchetype } from '@/lib/strategy-zoo';
import { buildSynthesisSpecResponse, CompileStrategyOptions } from '@/lib/strategyCompiler';
import { type SynthesisSpec } from '@/schemas';
import { createClient } from '@/lib/supabase/server';
import { normalizeTierKey, UserTierKey } from '@/lib/tier-service';

// ═══════════════════════════════════════════════════════════════════════════════
// Ring 1: Cloudflare Turnstile Verification
// ═══════════════════════════════════════════════════════════════════════════════

export async function verifyTurnstile(
  req: Request,
  providedToken?: string | null
): Promise<{ success: boolean; error?: string }> {
  const secretKey = process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY;

  // If Turnstile secret key is not configured, permit bypass safely (prevents production outage when Turnstile is optional/unconfigured)
  if (!secretKey || secretKey.trim() === '') {
    return { success: true };
  }

  const token =
    providedToken ||
    req.headers.get('x-turnstile-token') ||
    req.headers.get('cf-turnstile-response');

  // Allow Cloudflare testing tokens ONLY in non-production environments
  if (process.env.NODE_ENV !== 'production') {
    if (token === 'CF_TEST_BYPASS' || token === '1x0000000000000000000000000000000AA') {
      return { success: true };
    }
  }

  if (!token) {
    return {
      success: false,
      error: 'Bot verification token missing. Please complete Cloudflare Turnstile verification.',
    };
  }

  try {
    const clientIp = getClientIp(req);
    const formData = new URLSearchParams();
    formData.append('secret', secretKey.trim());
    formData.append('response', token.trim());
    if (clientIp) {
      formData.append('remoteip', clientIp);
    }

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: formData,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      console.warn(`[Turnstile] Cloudflare endpoint returned status ${res.status}`);
      return { success: false, error: 'Verification service unreachable.' };
    }

    const outcome = await res.json();
    if (outcome.success) {
      return { success: true };
    }

    console.warn('[Turnstile] Bot verification failed:', outcome['error-codes']);
    return {
      success: false,
      error: 'Security challenge failed. Automated bot traffic is restricted.',
    };
  } catch (err: any) {
    console.error('[Turnstile] Verification error:', err.message);
    // In production, fail closed on network errors
    if (process.env.NODE_ENV === 'production') {
      return {
        success: false,
        error: 'Verification service temporarily unavailable. Please try again.',
      };
    }
    return { success: true };
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Ring 2: Legacy Guest Cap Tracker (3-Shot)
// ═══════════════════════════════════════════════════════════════════════════════
//
// ⚠️  SERVERLESS COLD-START LIMITATION
// ────────────────────────────────────
// guestTracker and userRateTracker are in-memory Map objects. On Vercel
// serverless functions, these reset to empty on every cold start (new
// container spin-up). This means:
//
//   - A determined attacker sending requests faster than the container
//     stays warm can bypass the rate limit by hitting fresh containers.
//   - The guest cap is effectively per-container, not global.
//
// PRODUCTION HARDENING REQUIRED (not fixable without infra change):
//   - Replace with @upstash/ratelimit + @upstash/redis for persistent
//     rate limiting across all Vercel containers.
//   - Approximate effort: ~4 hours for a complete migration.
//
// Until Redis is deployed, this provides *best-effort* protection against
// casual abuse but is NOT a hard security boundary against a determined
// adversary. DO NOT rely on this for per-request billing or quota enforcement.
// AI Builder itself uses the durable generation_attempts ledger instead.
// ═══════════════════════════════════════════════════════════════════════════════

interface GuestRecord {
  generations: number;
  firstSeen: number;
  lastSeen: number;
}

const guestTracker = new Map<string, GuestRecord>();

const guestCleanupTimer = setInterval(() => {
  const now = Date.now();
  const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
  for (const [key, record] of guestTracker.entries()) {
    if (now - record.lastSeen > TWENTY_FOUR_HOURS) {
      guestTracker.delete(key);
    }
  }
}, 10 * 60 * 1000);
if (typeof guestCleanupTimer.unref === 'function') {
  guestCleanupTimer.unref();
}

interface UserRateRecord {
  timestamps: number[];
  dailyCount: number;
  currentDay: string;
}

const userRateTracker = new Map<string, UserRateRecord>();

export async function checkGuestCap(req: Request): Promise<{
  allowed: boolean;
  isGuest: boolean;
  userId?: string;
  errorResponse?: NextResponse;
}> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      // Not authenticated - guest cap applies
      const ip = getClientIp(req) || 'unknown';

      // Allow unlimited local development and testing on loopback
      if (process.env.NODE_ENV !== 'production' && (ip.includes('127.0.0.1') || ip.includes('::1') || ip.includes('localhost') || ip === 'unknown')) {
        return { allowed: true, isGuest: true };
      }

      const now = Date.now();
      const guest = guestTracker.get(ip) || { generations: 0, firstSeen: now, lastSeen: now };

      guest.lastSeen = now;

      if (guest.generations >= 3) {
        guestTracker.set(ip, guest);
        return {
          allowed: false,
          isGuest: true,
          errorResponse: NextResponse.json(
            {
              error: 'Guest quota reached (3 free strategy generations). Create a free account to save your work and continue building.',
              guestCapReached: true,
            },
            { status: 429 }
          ),
        };
      }

      guest.generations += 1;
      guestTracker.set(ip, guest);
      return { allowed: true, isGuest: true };
    }

    // Authenticated user — rate limit check
    const now = Date.now();
    let rateRecord = userRateTracker.get(user.id);

    if (!rateRecord || rateRecord.currentDay !== new Date().toISOString().split('T')[0]) {
      rateRecord = { timestamps: [], dailyCount: 0, currentDay: new Date().toISOString().split('T')[0] };
    }

    rateRecord.timestamps = rateRecord.timestamps.filter((ts) => now - ts < 60_000);

    if (rateRecord.timestamps.length >= 5) {
      return {
        allowed: false,
        isGuest: false,
        userId: user.id,
        errorResponse: NextResponse.json(
          {
            error: 'Rate limit exceeded: Automated strategy generation is capped at 5 requests per minute to prevent curve-fitting abuse and protect compute capacity. Please wait 60 seconds.',
            cooldown_seconds: 60,
          },
          { status: 429 }
        ),
      };
    }

    // Enforce Server-Side Daily Tier Quotas — use verified tier from subscriptions table
    // NOT user_metadata.tier (which is user-writable and untrusted)
    let userTier: UserTierKey = 'starter';
    try {
      const { data: subRows } = await supabase
        .from('subscriptions')
        .select('status, strategy_id')
        .eq('user_id', user.id)
        .eq('status', 'active');

      if (subRows && subRows.length > 0) {
        for (const s of subRows) {
          const strat = (s.strategy_id || '').toLowerCase();
          if (strat.includes('institutional')) {
            userTier = 'institutional';
            break;
          }
          if (strat.includes('pro')) {
            userTier = 'pro';
            // Keep checking — institutional wins
          }
        }
      }
    } catch {
      // Fallback to starter if DB check fails
    }

    const dailyCap = userTier === 'institutional' ? 80 : userTier === 'pro' ? 30 : 5;

    if (rateRecord.dailyCount >= dailyCap) {
      return {
        allowed: false,
        isGuest: false,
        userId: user.id,
        errorResponse: NextResponse.json(
          {
            error: `Daily strategy generation quota reached (${rateRecord.dailyCount}/${dailyCap} prompts) for your ${userTier.toUpperCase()} plan. Quotas refresh daily at 00:00 UTC. Upgrade to a higher tier for increased capacity.`,
            dailyLimitReached: true,
            tier: userTier,
            quota: dailyCap,
          },
          { status: 429 }
        ),
      };
    }

    rateRecord.timestamps.push(now);
    rateRecord.dailyCount += 1;

    return { allowed: true, isGuest: false, userId: user.id };
  } catch {
    // Session check error -> treat as guest (conservative)
  }

  // Fallback: legacy anonymous cap (AI Builder uses the durable attempt ledger)
  const ip = getClientIp(req) || 'unknown';
  if (process.env.NODE_ENV !== 'production' && (ip.includes('127.0.0.1') || ip.includes('::1') || ip.includes('localhost') || ip === 'unknown')) {
    return { allowed: true, isGuest: true };
  }
  const now = Date.now();
  const guest = guestTracker.get(ip) || { generations: 0, firstSeen: now, lastSeen: now };
  guest.lastSeen = now;

  if (guest.generations >= 3) {
    guestTracker.set(ip, guest);
    return {
      allowed: false,
      isGuest: true,
      errorResponse: NextResponse.json(
        { error: 'Guest quota reached (3 free strategy generations). Create a free account to save your work and continue building.', guestCapReached: true },
        { status: 429 }
      ),
    };
  }

  guest.generations += 1;
  guestTracker.set(ip, guest);
  return { allowed: true, isGuest: true };
}

// ═══════════════════════════════════════════════════════════════════════════════
// Ring 3: Semantic Strategy Archetype Cache (129 Pre-Compiled Strategies)
// ═══════════════════════════════════════════════════════════════════════════════

const STRATEGY_JSON_CACHE = new Map<string, any>();

/**
 * Searches user's natural language prompt against the 129 institutional strategy archetypes.
 * If a strong archetype match is found, immediately returns the pre-validated strategy spec
 * in ~15ms without burning LLM API quotas.
 */
export async function matchSemanticStrategyCache(
  prompt: string,
  options: CompileStrategyOptions & { previousStrategy?: any }
): Promise<SynthesisSpec | null> {
  // Skip archetype cache for conversational refinements — user is modifying active session
  if (options.previousStrategy) {
    return null;
  }

  const match = matchStrategyArchetype(prompt);
  if (!match || !match.file) {
    return null;
  }

  try {
    let rawSpec = STRATEGY_JSON_CACHE.get(match.file);
    if (!rawSpec) {
      const filePath = path.join(process.cwd(), 'docs', 'schemas', 'strategies', match.file);
      if (!fs.existsSync(filePath)) {
        return null;
      }
      const rawContent = await fs.promises.readFile(filePath, 'utf-8');
      rawSpec = JSON.parse(rawContent);
      STRATEGY_JSON_CACHE.set(match.file, rawSpec);
    }

    if (!rawSpec) {
      return null;
    }

    // Build synthesized spec response customized with user's asset / timeframe
    const spec = buildSynthesisSpecResponse(rawSpec, options);

    // Attach metadata showing cache provenance
    (spec as any)._meta = {
      provider: 'semantic_archetype_cache',
      archetype_id: match.strategy_id,
      archetype_name: match.name,
      market: match.market,
      style: match.style,
      latency_ms: 15,
      cached: true,
    };

    return spec;
  } catch (err: any) {
    console.warn('[Semantic Cache Notice] Error resolving archetype file:', err.message);
    return null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Ring 4: Concurrency Queue & Throttling (Max 20 Concurrent LLM Executions)
// ═══════════════════════════════════════════════════════════════════════════════

const MAX_CONCURRENT_LLM_REQUESTS = 20;
let activeLLMRequests = 0;

interface QueueItem {
  resolve: () => void;
  reject: (err: any) => void;
  timer: NodeJS.Timeout;
}

const waitQueue: QueueItem[] = [];

/**
 * Executes an async LLM task within the concurrency limit.
 * If capacity is exhausted, queues incoming requests FIFO up to timeoutMs.
 */
export async function runWithLLMConcurrencyLimit<T>(
  task: () => Promise<T>,
  timeoutMs = 30000
): Promise<T> {
  if (activeLLMRequests < MAX_CONCURRENT_LLM_REQUESTS) {
    activeLLMRequests++;
    try {
      return await task();
    } finally {
      activeLLMRequests--;
      drainQueue();
    }
  }

  // Enqueue waiting request
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      const idx = waitQueue.findIndex((item) => item.resolve === resolve);
      if (idx !== -1) {
        waitQueue.splice(idx, 1);
      }
      reject(
        new Error(
          'Crucible AI capacity is currently serving peak volume. Please retry in a few seconds.'
        )
      );
    }, timeoutMs);

    waitQueue.push({ resolve, reject, timer });
  });

  activeLLMRequests++;
  try {
    return await task();
  } finally {
    activeLLMRequests--;
    drainQueue();
  }
}

function drainQueue() {
  if (waitQueue.length > 0 && activeLLMRequests < MAX_CONCURRENT_LLM_REQUESTS) {
    const next = waitQueue.shift();
    if (next) {
      clearTimeout(next.timer);
      next.resolve();
    }
  }
}

export function getLLMQueueStatus() {
  return {
    active: activeLLMRequests,
    queued: waitQueue.length,
    maxCapacity: MAX_CONCURRENT_LLM_REQUESTS,
  };
}