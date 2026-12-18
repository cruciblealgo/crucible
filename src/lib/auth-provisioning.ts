import { createServiceClient } from '@/lib/supabase/service';
import { recordFunnelEvent, recordFunnelEventWithClient } from '@/lib/funnel';
import { sendWelcomeEmailToUser } from '@/lib/send-welcome-email';

export interface ProvisionableUser {
  id: string;
  email?: string;
  created_at?: string;
  last_sign_in_at?: string;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
}

export interface ProvisioningOptions {
  flow?: 'callback' | 'immediate_session';
  journeyId?: string | null;
  /** Test/integration injection; production uses the existing welcome sender. */
  sendWelcomeEmail?: (user: {
    id: string;
    email: string;
    user_metadata?: Record<string, unknown>;
  }) => Promise<boolean>;
  /** Used only to keep failure telemetry injectable in dependency-only tests. */
  recordEvent?: typeof recordFunnelEvent;
}

export interface ProvisioningResult {
  provisioned: true;
  userId: string;
  isNewRegistration: boolean;
  newRegistration: boolean;
  registrationRecorded: boolean;
  welcomeEmailSent: boolean;
  /** True only when the delivery table contains a committed sent_at receipt. */
  welcomeEmailRecorded?: boolean;
}

const NEW_SIGN_IN_WINDOW_MS = 15 * 60 * 1000;

function timestamp(value: unknown): number | null {
  if (typeof value !== 'string' || !value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Newness comes only from trusted Supabase Auth timestamps, never form data. */
export function isNewlyCreatedUser(
  user: Pick<ProvisionableUser, 'created_at' | 'last_sign_in_at'>,
  now = Date.now()
): boolean {
  const createdAt = timestamp(user.created_at);
  const lastSignInAt = timestamp(user.last_sign_in_at);
  if (createdAt === null || lastSignInAt === null) return false;

  // No request-body flag or wall-clock grace period can turn an old account
  // into a registration: creation and first sign-in must be near each other.
  return Math.abs(lastSignInAt - createdAt) <= NEW_SIGN_IN_WINDOW_MS;
}

function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string') return message.slice(0, 500);
  }
  return error instanceof Error ? error.message.slice(0, 500) : 'Provisioning failed';
}

function isDuplicateError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const value = error as { code?: unknown; message?: unknown };
  return value.code === '23505' || (typeof value.message === 'string' && value.message.includes('duplicate'));
}

async function existingWelcomeReceipt(service: any, userId: string): Promise<boolean> {
  const { data, error } = await service
    .from('auth_welcome_deliveries')
    .select('sent_at')
    .eq('user_id', userId)
    .not('sent_at', 'is', null)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data?.sent_at);
}

/**
 * Claim before sending. A duplicate claim is never permitted to send. Failed
 * sends delete only an unsent claim, making a later provision call retryable.
 */
async function deliverWelcomeOnce(
  service: any,
  user: ProvisionableUser,
  sender: NonNullable<ProvisioningOptions['sendWelcomeEmail']>
): Promise<{ sent: boolean; recorded: boolean }> {
  if (!user.email) return { sent: false, recorded: false };

  if (await existingWelcomeReceipt(service, user.id)) return { sent: false, recorded: true };

  const { data: claim, error: claimError } = await service
    .from('auth_welcome_deliveries')
    .upsert(
      { user_id: user.id, sent_at: null, message_id: null },
      { onConflict: 'user_id', ignoreDuplicates: true }
    )
    .select('user_id')
    .maybeSingle();
  if (claimError) {
    if (!isDuplicateError(claimError)) throw claimError;
    return { sent: false, recorded: await existingWelcomeReceipt(service, user.id) };
  }
  if (!claim?.user_id) return { sent: false, recorded: await existingWelcomeReceipt(service, user.id) };

  let sent = false;
  try {
    sent = (await sender({
      id: user.id,
      email: user.email,
      user_metadata: user.user_metadata,
    })) === true;
  } catch {
    sent = false;
  }

  if (!sent) {
    const { error: deleteError } = await service
      .from('auth_welcome_deliveries')
      .delete()
      .eq('user_id', user.id)
      .is('sent_at', null);
    if (deleteError) {
      console.error('[Auth Provisioning] Failed to release unsent welcome claim');
    }
    return { sent: false, recorded: false };
  }

  const { data: receipt, error: receiptError } = await service
    .from('auth_welcome_deliveries')
    .update({ sent_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .is('sent_at', null)
    .select('sent_at')
    .maybeSingle();
  if (receiptError || !receipt?.sent_at) {
    // Never claim a durable delivery receipt if the update failed. Keep this
    // claim after a successful provider send: deleting it could send a duplicate
    // on retry. An operator can reconcile the provider message and set sent_at.
    if (receiptError) console.error('[Auth Provisioning] Failed to record welcome delivery');
    return { sent: false, recorded: false };
  }

  return { sent: true, recorded: true };
}

/** Dependency-injected implementation; tests supply an entirely fake service. */
export async function provisionAuthenticatedUserWithClient(
  user: ProvisionableUser,
  service: any,
  options: ProvisioningOptions = {}
): Promise<ProvisioningResult> {
  if (!user || typeof user.id !== 'string' || !user.id) {
    throw new Error('A verified authenticated user is required for provisioning');
  }

  const flow = options.flow || 'immediate_session';
  const isNewRegistration = isNewlyCreatedUser(user);
  const provider = typeof user.app_metadata?.provider === 'string'
    ? user.app_metadata.provider
    : 'unknown';
  const recordEvent = options.recordEvent || ((input: Parameters<typeof recordFunnelEvent>[0]) =>
    recordFunnelEventWithClient(service, input));

  try {
    for (const table of [
      'user_notification_prefs',
      'user_security_profiles',
      'user_risk_limits',
    ] as const) {
      const { error } = await service
        .from(table)
        .upsert({ user_id: user.id }, { onConflict: 'user_id' });
      if (error) throw new Error(`Failed to provision ${table}: ${errorMessage(error)}`);
    }

    let registrationRecorded = false;
    if (isNewRegistration) {
      const result = await recordEvent({
        id: `registered:${user.id}`,
        eventName: 'registered_account_confirmed',
        journeyId: options.journeyId || null,
        userId: user.id,
        properties: { provider, flow, accountCreatedAt: user.created_at },
      });
      // Existing ID means the event is durably present; inserted is merely the
      // distinction between a first write and an idempotent retry.
      registrationRecorded = result.recorded;
      if (!result.recorded) {
        console.error('[Auth Provisioning] Registration metric could not be recorded');
      }
    }

    const sender = options.sendWelcomeEmail || sendWelcomeEmailToUser;
    const welcome = isNewRegistration && user.email
      ? await deliverWelcomeOnce(service, user, sender)
      : { sent: false, recorded: false };

    return {
      provisioned: true,
      userId: user.id,
      isNewRegistration,
      newRegistration: isNewRegistration,
      registrationRecorded,
      welcomeEmailSent: welcome.sent,
      welcomeEmailRecorded: welcome.recorded,
    };
  } catch (error) {
    const message = errorMessage(error);
    console.error('[Auth Provisioning] Failed', { userId: user.id, error: message });
    const failure = await recordEvent({
      id: `provision-failed:${user.id}:${crypto.randomUUID()}`,
      eventName: 'auth_provision_failed',
      journeyId: options.journeyId || null,
      userId: user.id,
      properties: { provider, flow },
    });
    if (!failure.recorded) console.error('[Auth Provisioning] Failed to record provisioning failure');
    throw new Error(message);
  }
}

/** Initialize account defaults for immediate-session and callback flows. */
export async function provisionAuthenticatedUser(
  user: ProvisionableUser,
  options: ProvisioningOptions = {}
): Promise<ProvisioningResult> {
  return provisionAuthenticatedUserWithClient(user, createServiceClient(), options);
}

export const isNewRegistration = isNewlyCreatedUser;
