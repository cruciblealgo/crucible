import { createHash, randomUUID } from 'node:crypto';
import { getClientIp } from '@/lib/rate-limiter';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { normalizeTierKey, type UserTierKey } from '@/lib/tier-service';

export const GENERATION_ATTEMPT_HEADER = 'x-generation-attempt-id';
export const GUEST_STRATEGY_LIMIT = 3;
export const AUTHENTICATED_STRATEGIES_PER_MINUTE = 5;
export const GENERATION_ATTEMPT_LEASE_MS = 10 * 60 * 1000;

const ATTEMPT_ID = /^[A-Za-z0-9_-]{8,128}$/;
const JOURNEY_ID = /^[A-Za-z0-9_-]{1,200}$/;

export type GenerationAttemptStatus = 'reserved' | 'completed' | 'released';

export interface GenerationAttemptRecord {
  owner_key: string;
  user_id: string | null;
  guest_key: string | null;
  journey_id: string | null;
  attempt_id: string;
  prompt_hash: string;
  lease_id: string | null;
  status: GenerationAttemptStatus;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface GenerationAttempt {
  attemptId: string;
  ownerKey: string;
  userId: string | null;
  guestKey: string | null;
  journeyId: string | null;
  leaseId: string;
  /** Verified tier captured at begin; never taken from a request body. */
  tier?: UserTierKey;
}

export interface GenerationIdentity {
  userId: string | null;
  tier: UserTierKey;
}

export interface CompletedAttemptQuery {
  /** Optional scope for a single journey's read; user/guest caps use user_id/guest_key. */
  ownerKey?: string;
  userId?: string | null;
  guestKey?: string | null;
  since?: string;
  until?: string;
}

/**
 * Small persistence interface so lifecycle tests never need Supabase. Implementations
 * must make insert/lease transitions atomic; Supabase additionally serializes quota
 * completion per owner inside complete_generation_attempt.
 */
export interface GenerationAttemptStore {
  get(ownerKey: string, attemptId: string): Promise<GenerationAttemptRecord | null>;
  insert(record: GenerationAttemptRecord): Promise<'inserted' | 'conflict'>;
  reserveReleased(
    ownerKey: string,
    attemptId: string,
    leaseId: string,
    updatedAt: string
  ): Promise<'updated' | 'conflict'>;
  resumeStale(
    ownerKey: string,
    attemptId: string,
    leaseId: string,
    staleBefore: string,
    updatedAt: string
  ): Promise<'updated' | 'conflict'>;
  complete(
    ownerKey: string,
    attemptId: string,
    leaseId: string,
    completedAt: string,
    quotaLimit?: number,
    dayStart?: string,
    dayEnd?: string
  ): Promise<'updated' | 'conflict' | 'limit'>;
  release(
    ownerKey: string,
    attemptId: string,
    leaseId: string | null,
    updatedAt: string
  ): Promise<'updated' | 'conflict'>;
  countCompleted(query: CompletedAttemptQuery): Promise<number>;
}

export type GenerationAttemptFailureCode =
  | 'invalid_attempt'
  | 'attempt_in_progress'
  | 'attempt_replay'
  | 'guest_cap_reached'
  | 'minute_limit_reached'
  | 'daily_limit_reached'
  | 'quota_unavailable';

export interface BeginGenerationAttemptSuccess {
  ok: true;
  attemptId: string;
  attempt: GenerationAttempt;
}

export interface BeginGenerationAttemptFailure {
  ok: false;
  attemptId: string | null;
  status: number;
  code: GenerationAttemptFailureCode;
  error: string;
  tier?: UserTierKey;
  quota?: number;
}

export type BeginGenerationAttemptResult =
  | BeginGenerationAttemptSuccess
  | BeginGenerationAttemptFailure;

export interface GenerationAttemptServiceOptions {
  store: GenerationAttemptStore;
  resolveIdentity?: (request: Request) => Promise<GenerationIdentity>;
  now?: () => number;
}

export interface GenerationResponseOutcome {
  status: number;
  payload?: unknown;
}

export interface SettleGenerationAttemptResult {
  ok: boolean;
  charged: boolean;
  status?: number;
  code?: GenerationAttemptFailureCode;
  error?: string;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function dailyCap(tier: UserTierKey): number {
  if (tier === 'institutional') return 80;
  if (tier === 'pro') return 30;
  return 5;
}

function utcDayStart(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function getRequestGenerationAttemptId(request: Request): string | null {
  const value = request.headers.get(GENERATION_ATTEMPT_HEADER);
  return value && ATTEMPT_ID.test(value) ? value : null;
}

function requestJourneyId(request: Request): string | null | undefined {
  const value = request.headers.get('x-guest-journey-id');
  if (value === null) return null;
  return JOURNEY_ID.test(value) ? value : undefined;
}

function toAttempt(record: GenerationAttemptRecord): GenerationAttempt | null {
  if (!record.lease_id) return null;
  return {
    attemptId: record.attempt_id,
    ownerKey: record.owner_key,
    userId: record.user_id,
    guestKey: record.guest_key,
    journeyId: record.journey_id,
    leaseId: record.lease_id,
    tier: record.user_id ? 'starter' : undefined,
  };
}

function unavailable(attemptId: string | null): BeginGenerationAttemptFailure {
  return {
    ok: false,
    attemptId,
    status: 503,
    code: 'quota_unavailable',
    error: 'Strategy quota persistence is temporarily unavailable. Please retry shortly.',
  };
}

/** Resolve identity from Supabase Auth; request-body/user-metadata identity is never trusted. */
export async function resolveGenerationIdentity(request: Request): Promise<GenerationIdentity> {
  void request;
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) return { userId: null, tier: 'starter' };

  let tier: UserTierKey = 'starter';
  try {
    const { data: subscriptions } = await supabase
      .from('subscriptions')
      .select('status, strategy_id')
      .eq('user_id', user.id)
      .in('status', ['active', 'authenticated', 'subscribed']);

    for (const subscription of subscriptions || []) {
      const strategy = String(subscription.strategy_id || '').toLowerCase();
      if (strategy.includes('institutional')) {
        tier = 'institutional';
        break;
      }
      if (strategy.includes('pro')) tier = 'pro';
    }
  } catch {
    // A tier lookup failure must not increase the user's quota.
  }

  return { userId: user.id, tier: normalizeTierKey(tier) };
}

export class GenerationAttemptService {
  private readonly store: GenerationAttemptStore;
  private readonly resolveIdentity: (request: Request) => Promise<GenerationIdentity>;
  private readonly now: () => number;

  constructor(options: GenerationAttemptServiceOptions) {
    this.store = options.store;
    this.resolveIdentity = options.resolveIdentity || resolveGenerationIdentity;
    this.now = options.now || Date.now;
  }

  async begin(
    request: Request,
    input: { prompt: string; isQnaHint?: boolean }
  ): Promise<BeginGenerationAttemptResult> {
    // isQnaHint is deliberately not an authorization or quota-bypass signal. The
    // route calls begin only for an actual/undecided strategy generation attempt.
    void input.isQnaHint;

    const suppliedId = request.headers.get(GENERATION_ATTEMPT_HEADER);
    if (suppliedId !== null && !ATTEMPT_ID.test(suppliedId)) {
      return {
        ok: false,
        attemptId: null,
        status: 400,
        code: 'invalid_attempt',
        error: 'Invalid generation attempt identifier',
      };
    }

    const journeyHeader = requestJourneyId(request);
    if (journeyHeader === undefined) {
      return {
        ok: false,
        attemptId: suppliedId,
        status: 400,
        code: 'invalid_attempt',
        error: 'Invalid guest journey identifier',
      };
    }

    const attemptId = suppliedId || randomUUID();
    try {
      const identity = await this.resolveIdentity(request);
      const userId = identity.userId;
      const journeyId = journeyHeader || (userId ? null : 'legacy');
      const guestKey = userId ? null : sha256(getClientIp(request));
      const legacyOwnerKey = !userId ? `guest:${guestKey}:${sha256('legacy')}` : null;
      const ownerKey = userId
        ? `user:${userId}`
        : `guest:${guestKey}:${sha256(journeyId || 'legacy')}`;
      const promptHash = sha256(input.prompt.trim());
      const [existing, legacyExisting] = await Promise.all([
        this.store.get(ownerKey, attemptId),
        legacyOwnerKey && legacyOwnerKey !== ownerKey
          ? this.store.get(legacyOwnerKey, attemptId)
          : Promise.resolve(null),
      ]);

      const previous = existing || legacyExisting;
      if (previous) {
        if (previous.prompt_hash && previous.prompt_hash !== promptHash) {
          return {
            ok: false,
            attemptId,
            status: 409,
            code: 'attempt_replay',
            error: 'This generation attempt is already bound to a different prompt',
          };
        }
        if (previous.status === 'completed') {
          return {
            ok: false,
            attemptId,
            status: 409,
            code: 'attempt_replay',
            error: 'This generation attempt was already completed and cannot be replayed',
          };
        }
        if (
          previous.status === 'reserved' &&
          Date.parse(previous.updated_at) >= this.now() - GENERATION_ATTEMPT_LEASE_MS
        ) {
          return {
            ok: false,
            attemptId,
            status: 409,
            code: 'attempt_in_progress',
            error: 'This generation attempt is already in progress',
          };
        }
      }

      const now = this.now();
      if (userId) {
        const cap = dailyCap(identity.tier);
        const [minuteCount, dailyCount] = await Promise.all([
          this.store.countCompleted({
            userId,
            since: new Date(now - 60_000).toISOString(),
          }),
          this.store.countCompleted({
            userId,
            since: new Date(utcDayStart(now)).toISOString(),
            until: new Date(utcDayStart(now) + 24 * 60 * 60 * 1000).toISOString(),
          }),
        ]);

        if (!previous && minuteCount >= AUTHENTICATED_STRATEGIES_PER_MINUTE) {
          return {
            ok: false,
            attemptId,
            status: 429,
            code: 'minute_limit_reached',
            error: 'Successful strategy generations are limited to 5 per minute. Please wait before retrying.',
          };
        }
        if (!previous && dailyCount >= cap) {
          return {
            ok: false,
            attemptId,
            status: 429,
            code: 'daily_limit_reached',
            error: `Daily strategy generation quota reached (${dailyCount}/${cap}) for your ${identity.tier.toUpperCase()} plan. Quotas refresh at 00:00 UTC.`,
            tier: identity.tier,
            quota: cap,
          };
        }
      } else {
        const completed = await this.store.countCompleted({ guestKey });
        if (!previous && completed >= GUEST_STRATEGY_LIMIT) {
          return {
            ok: false,
            attemptId,
            status: 429,
            code: 'guest_cap_reached',
            error: 'Guest quota reached (3 free strategy generations). Create a free account to continue building.',
            quota: GUEST_STRATEGY_LIMIT,
          };
        }
      }

      const timestamp = new Date(now).toISOString();
      const leaseId = randomUUID();
      let acquired = false;
      const reservationOwner = previous?.owner_key || ownerKey;
      const reservationJourney = previous?.journey_id ?? journeyId;

      if (!previous) {
        acquired = (await this.store.insert({
          owner_key: reservationOwner,
          user_id: userId,
          guest_key: guestKey,
          journey_id: reservationJourney,
          attempt_id: attemptId,
          prompt_hash: promptHash,
          lease_id: leaseId,
          status: 'reserved',
          created_at: timestamp,
          updated_at: timestamp,
          completed_at: null,
        })) === 'inserted';
      } else if (previous.status === 'released') {
        acquired = (await this.store.reserveReleased(
          reservationOwner,
          attemptId,
          leaseId,
          timestamp
        )) === 'updated';
      } else {
        acquired = (await this.store.resumeStale(
          reservationOwner,
          attemptId,
          leaseId,
          new Date(now - GENERATION_ATTEMPT_LEASE_MS).toISOString(),
          timestamp
        )) === 'updated';
      }

      if (!acquired) {
        // A concurrent insert/transition won. Re-read so completed retries are
        // rejected as replays rather than accidentally entering the provider.
        const current = await this.store.get(reservationOwner, attemptId);
        if (current?.status === 'completed') {
          return {
            ok: false,
            attemptId,
            status: 409,
            code: 'attempt_replay',
            error: 'This generation attempt was already completed and cannot be replayed',
          };
        }
        return {
          ok: false,
          attemptId,
          status: 409,
          code: 'attempt_in_progress',
          error: 'This generation attempt is already in progress',
        };
      }

      const current = await this.store.get(reservationOwner, attemptId);
      const attempt = current?.lease_id === leaseId ? toAttempt(current) : null;
      if (!attempt) {
        return {
          ok: false,
          attemptId,
          status: 409,
          code: 'attempt_in_progress',
          error: 'This generation attempt lease could not be confirmed',
        };
      }
      attempt.tier = identity.tier;
      return { ok: true, attemptId, attempt };
    } catch {
      // Production uses the Supabase adapter. No quota failure may degrade to a
      // process-local allowance or an anonymous Supabase key.
      return unavailable(attemptId);
    }
  }

  async complete(attempt: GenerationAttempt): Promise<SettleGenerationAttemptResult> {
    try {
      const now = this.now();
      const completedAt = new Date(now).toISOString();
      const cap = attempt.userId ? dailyCap(attempt.tier || 'starter') : GUEST_STRATEGY_LIMIT;
      const result = await this.store.complete(
        attempt.ownerKey,
        attempt.attemptId,
        attempt.leaseId,
        completedAt,
        cap,
        new Date(utcDayStart(now)).toISOString(),
        new Date(utcDayStart(now) + 24 * 60 * 60 * 1000).toISOString()
      );
      if (result === 'limit') {
        await this.release(attempt);
        return {
          ok: false,
          charged: false,
          status: 429,
          code: attempt.userId ? 'daily_limit_reached' : 'guest_cap_reached',
          error: attempt.userId
            ? 'The daily strategy generation quota was reached while this request was running. Please retry after 00:00 UTC.'
            : 'The 3-generation guest quota was reached while this request was running. Create a free account to continue.',
        };
      }
      if (result !== 'updated') {
        return {
          ok: false,
          charged: false,
          status: 409,
          code: 'attempt_replay',
          error: 'The generation attempt is no longer owned by this request',
        };
      }
      return { ok: true, charged: true };
    } catch {
      return {
        ok: false,
        charged: false,
        status: 503,
        code: 'quota_unavailable',
        error: 'The strategy result could not be committed to durable quota storage',
      };
    }
  }

  async release(attempt: GenerationAttempt): Promise<SettleGenerationAttemptResult> {
    try {
      const result = await this.store.release(
        attempt.ownerKey,
        attempt.attemptId,
        attempt.leaseId,
        new Date(this.now()).toISOString()
      );
      if (result === 'updated') return { ok: true, charged: false };

      const current = await this.store.get(attempt.ownerKey, attempt.attemptId);
      if (current?.status === 'released') return { ok: true, charged: false };
      if (current?.status === 'completed') {
        return {
          ok: false,
          charged: true,
          status: 409,
          code: 'attempt_replay',
          error: 'A completed generation attempt cannot be released',
        };
      }
      return {
        ok: false,
        charged: false,
        status: 409,
        code: 'attempt_in_progress',
        error: 'The generation attempt lease has changed',
      };
    } catch {
      return {
        ok: false,
        charged: false,
        status: 503,
        code: 'quota_unavailable',
        error: 'The generation attempt could not be released',
      };
    }
  }

  async settle(
    attempt: GenerationAttempt,
    outcome: GenerationResponseOutcome
  ): Promise<SettleGenerationAttemptResult> {
    if (!isSuccessfulStrategyOutcome(outcome)) return this.release(attempt);

    const completed = await this.complete(attempt);
    if (completed.ok) return completed;

    // If the completion response was lost after the database committed, this
    // conditional release cannot overwrite completed. If it never committed, a
    // best-effort release makes the same attempt immediately retryable.
    await this.release(attempt);
    return completed;
  }

  /** Client outcomes may release/cancel only; clients cannot mark quota consumed. */
  async releaseById(
    request: Request,
    requestedAttemptId: string
  ): Promise<SettleGenerationAttemptResult & { attemptId: string | null }> {
    const headerAttemptId = request.headers.get(GENERATION_ATTEMPT_HEADER);
    const attemptId = headerAttemptId || requestedAttemptId;
    if (
      (headerAttemptId && headerAttemptId !== requestedAttemptId) ||
      !ATTEMPT_ID.test(attemptId)
    ) {
      return {
        ok: false,
        charged: false,
        attemptId: null,
        status: 400,
        code: 'invalid_attempt',
        error: 'Invalid generation attempt identifier',
      };
    }
    if (requestJourneyId(request) === undefined) {
      return {
        ok: false,
        charged: false,
        attemptId,
        status: 400,
        code: 'invalid_attempt',
        error: 'Invalid guest journey identifier',
      };
    }

    try {
      const identity = await this.resolveIdentity(request);
      const journeyId = requestJourneyId(request) || (identity.userId ? null : 'legacy');
      const guestKey = identity.userId ? null : sha256(getClientIp(request));
      const legacyOwnerKey = !identity.userId
        ? `guest:${guestKey}:${sha256('legacy')}`
        : null;
      const ownerKey = identity.userId
        ? `user:${identity.userId}`
        : `guest:${guestKey}:${sha256(journeyId || 'legacy')}`;
      const [existing, legacyExisting] = await Promise.all([
        this.store.get(ownerKey, attemptId),
        legacyOwnerKey && legacyOwnerKey !== ownerKey
          ? this.store.get(legacyOwnerKey, attemptId)
          : Promise.resolve(null),
      ]);
      const current = existing || legacyExisting;
      const currentOwnerKey = current?.owner_key || ownerKey;
      if (!current) {
        return {
          ok: false,
          charged: false,
          attemptId,
          status: 404,
          code: 'invalid_attempt',
          error: 'Generation attempt was not found for this owner',
        };
      }
      if (current.status === 'released') return { ok: true, charged: false, attemptId };
      if (current.status === 'completed') {
        return {
          ok: false,
          charged: true,
          attemptId,
          status: 409,
          code: 'attempt_replay',
          error: 'A completed generation attempt cannot be released',
        };
      }

      const released = await this.store.release(
        currentOwnerKey,
        attemptId,
        null,
        new Date(this.now()).toISOString()
      );
      if (released === 'updated') return { ok: true, charged: false, attemptId };
      return {
        ok: false,
        charged: false,
        attemptId,
        status: 409,
        code: 'attempt_in_progress',
        error: 'The generation attempt changed while it was being released',
      };
    } catch {
      return {
        ok: false,
        charged: false,
        attemptId,
        status: 503,
        code: 'quota_unavailable',
        error: 'The generation attempt could not be released',
      };
    }
  }
}

export function isSuccessfulStrategyOutcome(outcome: GenerationResponseOutcome): boolean {
  if (outcome.status < 200 || outcome.status >= 400) return false;
  if (!outcome.payload || typeof outcome.payload !== 'object' || Array.isArray(outcome.payload)) {
    return false;
  }
  const body = outcome.payload as Record<string, unknown>;
  if (body.success !== true || body.is_qna === true || body.needs_clarification === true) {
    return false;
  }
  return Boolean(body.synthesis_spec || body.synthesisSpec);
}

function errorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const value = error as { code?: unknown; message?: unknown };
  if (typeof value.code === 'string') return value.code;
  return typeof value.message === 'string' && value.message.includes('duplicate') ? '23505' : undefined;
}

/** Supabase REST adapter: insert + conditional updates, never a blind upsert. */
export class SupabaseGenerationAttemptStore implements GenerationAttemptStore {
  constructor(private readonly service: any) {}

  async get(ownerKey: string, attemptId: string): Promise<GenerationAttemptRecord | null> {
    const { data, error } = await this.service
      .from('generation_attempts')
      .select('*')
      .eq('owner_key', ownerKey)
      .eq('attempt_id', attemptId)
      .maybeSingle();
    if (error) throw error;
    return (data as GenerationAttemptRecord | null) || null;
  }

  async insert(record: GenerationAttemptRecord): Promise<'inserted' | 'conflict'> {
    const { data, error } = await this.service
      .from('generation_attempts')
      .upsert(record, {
        onConflict: 'owner_key,attempt_id',
        ignoreDuplicates: true,
      })
      .select('attempt_id')
      .maybeSingle();
    if (error) {
      if (errorCode(error) === '23505') return 'conflict';
      throw error;
    }
    return data?.attempt_id ? 'inserted' : 'conflict';
  }

  private async transition(
    ownerKey: string,
    attemptId: string,
    values: Record<string, unknown>,
    conditions: { status: GenerationAttemptStatus; leaseId?: string; staleBefore?: string }
  ): Promise<'updated' | 'conflict'> {
    let query = this.service
      .from('generation_attempts')
      .update(values)
      .eq('owner_key', ownerKey)
      .eq('attempt_id', attemptId)
      .eq('status', conditions.status);
    if (conditions.leaseId) query = query.eq('lease_id', conditions.leaseId);
    if (conditions.staleBefore) query = query.lt('updated_at', conditions.staleBefore);
    const { data, error } = await query.select('attempt_id').maybeSingle();
    if (error) throw error;
    return data?.attempt_id ? 'updated' : 'conflict';
  }

  reserveReleased(ownerKey: string, attemptId: string, leaseId: string, updatedAt: string) {
    return this.transition(
      ownerKey,
      attemptId,
      { status: 'reserved', lease_id: leaseId, updated_at: updatedAt, completed_at: null },
      { status: 'released' }
    );
  }

  resumeStale(
    ownerKey: string,
    attemptId: string,
    leaseId: string,
    staleBefore: string,
    updatedAt: string
  ) {
    return this.transition(
      ownerKey,
      attemptId,
      { status: 'reserved', lease_id: leaseId, updated_at: updatedAt },
      { status: 'reserved', staleBefore }
    );
  }

  async complete(
    ownerKey: string,
    attemptId: string,
    leaseId: string,
    completedAt: string,
    quotaLimit = GUEST_STRATEGY_LIMIT,
    dayStart?: string,
    dayEnd?: string
  ): Promise<'updated' | 'conflict' | 'limit'> {
    const { data, error } = await this.service.rpc('complete_generation_attempt', {
      p_owner_key: ownerKey,
      p_attempt_id: attemptId,
      p_lease_id: leaseId,
      p_completed_at: completedAt,
      p_quota_limit: quotaLimit,
      p_day_start: dayStart || new Date(0).toISOString(),
      p_day_end: dayEnd || new Date(8640000000000000).toISOString(),
      p_quota_lock_key: `quota:${ownerKey.startsWith('user:') ? ownerKey : ownerKey.split(':').slice(0, 2).join(':')}`,
    });
    if (error) throw error;
    return data === 'completed' || data === 'updated'
      ? 'updated'
      : data === 'limit'
        ? 'limit'
        : 'conflict';
  }

  release(ownerKey: string, attemptId: string, leaseId: string | null, updatedAt: string) {
    return this.transition(
      ownerKey,
      attemptId,
      { status: 'released', lease_id: null, updated_at: updatedAt, completed_at: null },
      { status: 'reserved', leaseId: leaseId || undefined }
    );
  }

  async countCompleted(query: CompletedAttemptQuery): Promise<number> {
    let request = this.service
      .from('generation_attempts')
      .select('attempt_id', { count: 'exact', head: true })
      .eq('status', 'completed');
    if (query.ownerKey) request = request.eq('owner_key', query.ownerKey);
    if (query.userId) request = request.eq('user_id', query.userId);
    if (query.guestKey) request = request.eq('guest_key', query.guestKey);
    if (query.since) request = request.gte('completed_at', query.since);
    if (query.until) request = request.lt('completed_at', query.until);
    const { count, error } = await request;
    if (error) throw error;
    return count || 0;
  }
}

/** Explicit non-production/test adapter. Production defaults never select this. */
export class MemoryGenerationAttemptStore implements GenerationAttemptStore {
  private readonly rows = new Map<string, GenerationAttemptRecord>();
  private key(ownerKey: string, attemptId: string) {
    return `${ownerKey}\n${attemptId}`;
  }
  private copy(row: GenerationAttemptRecord | undefined): GenerationAttemptRecord | null {
    return row ? { ...row } : null;
  }

  async get(ownerKey: string, attemptId: string) {
    return this.copy(this.rows.get(this.key(ownerKey, attemptId)));
  }
  async insert(record: GenerationAttemptRecord) {
    const key = this.key(record.owner_key, record.attempt_id);
    if (this.rows.has(key)) return 'conflict' as const;
    this.rows.set(key, { ...record });
    return 'inserted' as const;
  }
  private update(
    ownerKey: string,
    attemptId: string,
    expected: GenerationAttemptStatus,
    leaseId: string | undefined,
    staleBefore: string | undefined,
    values: Partial<GenerationAttemptRecord>
  ): 'updated' | 'conflict' {
    const key = this.key(ownerKey, attemptId);
    const row = this.rows.get(key);
    if (
      !row ||
      row.status !== expected ||
      (leaseId !== undefined && row.lease_id !== leaseId) ||
      (staleBefore !== undefined && row.updated_at >= staleBefore)
    ) {
      return 'conflict';
    }
    this.rows.set(key, { ...row, ...values });
    return 'updated';
  }
  async reserveReleased(ownerKey: string, attemptId: string, leaseId: string, updatedAt: string) {
    return this.update(ownerKey, attemptId, 'released', undefined, undefined, {
      status: 'reserved', lease_id: leaseId, updated_at: updatedAt, completed_at: null,
    });
  }
  async resumeStale(
    ownerKey: string,
    attemptId: string,
    leaseId: string,
    staleBefore: string,
    updatedAt: string
  ) {
    return this.update(ownerKey, attemptId, 'reserved', undefined, staleBefore, {
      status: 'reserved', lease_id: leaseId, updated_at: updatedAt,
    });
  }
  async complete(
    ownerKey: string,
    attemptId: string,
    leaseId: string,
    completedAt: string,
    quotaLimit?: number,
    dayStart?: string,
    dayEnd?: string
  ): Promise<'updated' | 'conflict' | 'limit'> {
    const key = this.key(ownerKey, attemptId);
    const row = this.rows.get(key);
    if (!row || row.status !== 'reserved' || row.lease_id !== leaseId) return 'conflict';
    if (quotaLimit !== undefined) {
      const ownerField = row.user_id ? 'user_id' : 'guest_key';
      const ownerValue = row[ownerField];
      const dailyCount = [...this.rows.values()].filter((candidate) => {
        if (candidate.owner_key === ownerKey && candidate.attempt_id === attemptId) return false;
        if (candidate.status !== 'completed' || !candidate.completed_at) return false;
        if (candidate[ownerField] !== ownerValue) return false;
        if (!row.user_id) return true;
        const completedAtMs = Date.parse(candidate.completed_at);
        const since = dayStart ? Date.parse(dayStart) : Date.parse(completedAt) - 60_000 + 1;
        const until = dayEnd ? Date.parse(dayEnd) : Date.parse(completedAt) + 1;
        return completedAtMs >= since && completedAtMs < until;
      }).length;
      if (dailyCount >= quotaLimit) return 'limit';
      if (row.user_id) {
        const minuteCount = [...this.rows.values()].filter((candidate) =>
          candidate.user_id === row.user_id &&
          candidate.status === 'completed' &&
          candidate.completed_at !== null &&
          Date.parse(candidate.completed_at) > Date.parse(completedAt) - 60_000 &&
          Date.parse(candidate.completed_at) <= Date.parse(completedAt)
        ).length;
        if (minuteCount >= AUTHENTICATED_STRATEGIES_PER_MINUTE) return 'limit';
      }
    }
    this.rows.set(key, {
      ...row,
      status: 'completed',
      lease_id: null,
      updated_at: completedAt,
      completed_at: completedAt,
    });
    return 'updated';
  }
  async release(ownerKey: string, attemptId: string, leaseId: string | null, updatedAt: string) {
    return this.update(ownerKey, attemptId, 'reserved', leaseId || undefined, undefined, {
      status: 'released', lease_id: null, updated_at: updatedAt, completed_at: null,
    });
  }
  async countCompleted(query: CompletedAttemptQuery) {
    const since = query.since ? Date.parse(query.since) : -Infinity;
    const until = query.until ? Date.parse(query.until) : Infinity;
    return [...this.rows.values()].filter((row) => {
      if (row.status !== 'completed' || !row.completed_at) return false;
      if (query.ownerKey && row.owner_key !== query.ownerKey) return false;
      if (query.userId && row.user_id !== query.userId) return false;
      if (query.guestKey && row.guest_key !== query.guestKey) return false;
      const completed = Date.parse(row.completed_at);
      return completed >= since && completed < until;
    }).length;
  }
}

const developmentStore = new MemoryGenerationAttemptStore();

function unavailableStore(): GenerationAttemptStore {
  const fail = async (): Promise<never> => {
    throw new Error('Durable quota storage is not configured');
  };
  return {
    get: fail,
    insert: fail,
    reserveReleased: fail,
    resumeStale: fail,
    complete: fail,
    release: fail,
    countCompleted: fail,
  };
}

function defaultStore(): GenerationAttemptStore {
  if (process.env.NODE_ENV !== 'production') return developmentStore;
  try {
    return new SupabaseGenerationAttemptStore(createServiceClient());
  } catch {
    return unavailableStore();
  }
}

function defaultService(): GenerationAttemptService {
  return new GenerationAttemptService({ store: defaultStore() });
}

export function beginGuestGenerationAttempt(
  request: Request,
  input: { prompt: string; isQnaHint?: boolean }
) {
  return defaultService().begin(request, input);
}

export function completeGenerationAttempt(attempt: GenerationAttempt) {
  return defaultService().complete(attempt);
}

export function releaseGenerationAttempt(attempt: GenerationAttempt) {
  return defaultService().release(attempt);
}

export function settleGenerationAttempt(
  attempt: GenerationAttempt,
  outcome: GenerationResponseOutcome
) {
  return defaultService().settle(attempt, outcome);
}

export function releaseGenerationAttemptById(request: Request, attemptId: string) {
  return defaultService().releaseById(request, attemptId);
}
