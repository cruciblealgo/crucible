import { createServiceClient } from '@/lib/supabase/service';

export const FUNNEL_EVENT_NAMES = [
  'guest_journey_started',
  'guest_prompt_succeeded',
  'guest_backtest_succeeded',
  'signup_cta_clicked',
  'auth_method_selected',
  'signup_attempted',
  'signup_response_received',
  'email_verification_required',
  'auth_callback_succeeded',
  'auth_callback_failed',
  'registered_account_confirmed',
  'guest_strategy_linked',
  'auth_provision_failed',
] as const;

export const EARLY_FUNNEL_EVENT_NAMES = [
  'guest_journey_started',
  'guest_prompt_succeeded',
  'guest_backtest_succeeded',
  'signup_cta_clicked',
  'auth_method_selected',
  'signup_attempted',
  'signup_response_received',
  'email_verification_required',
] as const;

export type FunnelEventName = (typeof FUNNEL_EVENT_NAMES)[number];
export type EarlyFunnelEventName = (typeof EARLY_FUNNEL_EVENT_NAMES)[number];

export interface FunnelEventInput {
  id: string;
  eventName: string;
  journeyId?: string | null;
  /** Trusted server authentication only; never copy this from a request body. */
  userId?: string | null;
  properties?: unknown;
}

const EVENT_NAMES = new Set<string>(FUNNEL_EVENT_NAMES);
const EARLY_EVENT_NAMES = new Set<string>(EARLY_FUNNEL_EVENT_NAMES);
const FORBIDDEN_PROPERTY =
  /^(?:.*mail.*|.*password.*|.*passwd.*|.*token.*|.*cookie.*|.*secret.*|.*credential.*|.*authorization.*|.*verifier.*|.*challenge.*|.*session.*|.*jwt.*|.*apikey.*|.*api_key.*|.*privatekey.*|.*private_key.*|.*phonenumber.*|.*phone_number.*|.*userid.*|.*user_id.*)$/i;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const EMAIL_VALUE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const JWT_VALUE = /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/;
const MAX_PROPERTIES_BYTES = 4096;

export function isFunnelEventName(value: unknown): value is FunnelEventName {
  return typeof value === 'string' && EVENT_NAMES.has(value);
}

export function isEarlyFunnelEventName(
  value: unknown
): value is EarlyFunnelEventName {
  return typeof value === 'string' && EARLY_EVENT_NAMES.has(value);
}

function sanitizeValue(value: unknown, depth: number): unknown {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') {
    if (
      value.length > 512 ||
      CONTROL_CHARACTERS.test(value) ||
      EMAIL_VALUE.test(value) ||
      JWT_VALUE.test(value)
    ) {
      return undefined;
    }
    return value;
  }
  if (depth >= 3 || !value || typeof value !== 'object') return undefined;

  if (Array.isArray(value)) {
    return value
      .slice(0, 32)
      .map((item) => sanitizeValue(item, depth + 1))
      .filter((item) => item !== undefined);
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value).slice(0, 32)) {
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (
      !key ||
      key.length > 64 ||
      CONTROL_CHARACTERS.test(key) ||
      FORBIDDEN_PROPERTY.test(normalizedKey)
    ) {
      continue;
    }
    const clean = sanitizeValue(item, depth + 1);
    if (clean !== undefined) sanitized[key] = clean;
  }
  return sanitized;
}

/** Keep only small, non-sensitive, JSON-safe event metadata. */
export function sanitizeFunnelProperties(input: unknown): Record<string, unknown> {
  const clean = sanitizeValue(input ?? {}, 0);
  if (!clean || Array.isArray(clean) || typeof clean !== 'object') return {};

  const serialized = JSON.stringify(clean);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_PROPERTIES_BYTES) return {};
  return clean as Record<string, unknown>;
}

function validIdentifier(value: unknown, maxLength: number): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= maxLength &&
    !CONTROL_CHARACTERS.test(value)
  );
}

/**
 * Persist a server-anchored event. IDs are idempotency keys: retries cannot
 * create a second conversion. Unknown event names are rejected before any DB
 * operation and failures are returned rather than reported as success.
 */
export async function recordFunnelEventWithClient(
  service: any,
  input: FunnelEventInput
): Promise<{ recorded: boolean; inserted?: boolean; error?: string }> {
  if (
    !validIdentifier(input.id, 200) ||
    !isFunnelEventName(input.eventName) ||
    (input.journeyId != null && !validIdentifier(input.journeyId, 200)) ||
    (input.userId != null && !validIdentifier(input.userId, 200))
  ) {
    return { recorded: false, error: 'Invalid funnel event or identifier' };
  }

  try {
    const { data, error } = await service.from('auth_funnel_events').upsert(
      {
        id: input.id,
        event_name: input.eventName,
        journey_id: input.journeyId || null,
        user_id: input.userId || null,
        properties: sanitizeFunnelProperties(input.properties),
      },
      { onConflict: 'id', ignoreDuplicates: true }
    )
      .select('id')
      .maybeSingle();

    if (error) return { recorded: false, error: error.message };
    return { recorded: true, inserted: Boolean(data?.id) };
  } catch (error) {
    return {
      recorded: false,
      error: error instanceof Error ? error.message : 'Funnel persistence failed',
    };
  }
}

export async function recordFunnelEvent(
  input: FunnelEventInput
): Promise<{ recorded: boolean; inserted?: boolean; error?: string }> {
  try {
    return await recordFunnelEventWithClient(createServiceClient(), input);
  } catch (error) {
    return {
      recorded: false,
      error: error instanceof Error ? error.message : 'Funnel persistence failed',
    };
  }
}
