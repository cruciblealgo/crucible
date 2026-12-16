import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { getCanonicalOrigin } from '@/lib/canonical-url';
import { safeInternalPath } from '@/lib/auth-navigation';
import { provisionAuthenticatedUser } from '@/lib/auth-provisioning';
import { recordFunnelEvent } from '@/lib/funnel';
import { SIGNUP_CONSENT_COOKIE, readCookie, verifySignupConsentToken } from '@/lib/analytics-consent';

export const dynamic = 'force-dynamic';

function cookieValue(cookieHeader: string, name: string): string | null {
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function eventId(suffix: string): string {
  return `auth-callback:${crypto.randomUUID()}:${suffix}`;
}

function metadataString(
  metadata: unknown,
  key: 'crucible_journey_id' | 'journey_id'
): string | null {
  if (!metadata || typeof metadata !== 'object') return null;
  const value = (metadata as Record<string, unknown>)[key];
  return typeof value === 'string' && value.length > 0 && value.length <= 200
    ? value
    : null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const type = searchParams.get('type');
  const origin = getCanonicalOrigin(request);
  const cookieHeader = request.headers.get('cookie') || '';
  const next = safeInternalPath(
    searchParams.get('next') || cookieValue(cookieHeader, 'crucible_auth_redirect')
  );
  const journeyId = metadataString(
    cookieValue(cookieHeader, 'crucible_auth_metadata'),
    'journey_id'
  );

  const redirect = (path: string) =>
    NextResponse.redirect(new URL(safeInternalPath(path), origin));

  const failed = async (reason: string, userMessage?: string) => {
    const result = await recordFunnelEvent({
      id: eventId('failed'),
      eventName: 'auth_callback_failed',
      journeyId,
      properties: { reason, flow: 'callback' },
    });
    if (!result.recorded) console.error('[Auth Callback] Failed to record callback failure');

    const login = new URL('/login', origin);
    login.searchParams.set('error', userMessage || 'Could not authenticate session');
    login.searchParams.set('next', next);
    return NextResponse.redirect(login);
  };

  if (!code) return failed('missing_code');

  let supabase;
  let sessionData;
  let exchangeError;
  try {
    supabase = await createClient();
    const exchanged = await supabase.auth.exchangeCodeForSession(code, `${origin}/api/auth/callback`);
    sessionData = exchanged.data;
    exchangeError = exchanged.error;
  } catch {
    exchangeError = new Error('Code exchange failed');
  }

  if (exchangeError || !sessionData?.user) {
    return failed(
      exchangeError ? 'exchange_failed' : 'missing_user',
      exchangeError?.message
    );
  }

  const user = sessionData.user;
  const userJourneyId =
    metadataString(user.user_metadata, 'crucible_journey_id') || journeyId;

  const referral = cookieValue(cookieHeader, 'crucible_referral_code');
  if (
    referral &&
    referral.length <= 200 &&
    !/[\u0000-\u001f\u007f\\]/.test(referral) &&
    !user.user_metadata?.referral_code
  ) {
    try {
      const { error } = await supabase.auth.updateUser({
        data: { referral_code: referral },
      });
      if (error) console.error('[Auth Callback] Referral attribution failed');
    } catch {
      console.error('[Auth Callback] Referral attribution failed');
    }
  }

  const success = await recordFunnelEvent({
    id: eventId('succeeded'),
    eventName: 'auth_callback_succeeded',
    journeyId: userJourneyId,
    userId: user.id,
    properties: {
      flow: 'callback',
      recovery: type === 'recovery',
    },
  });
  if (!success.recorded) {
    console.error('[Auth Callback] Failed to record callback success', { userId: user.id });
  }

  try {
    await provisionAuthenticatedUser(user, {
      flow: 'callback',
      journeyId: userJourneyId,
    });
  } catch {
    console.error('[Auth Callback] Authenticated user provisioning failed', {
      userId: user.id,
    });
    const login = new URL('/login', origin);
    login.searchParams.set('error', 'Account setup incomplete. Please try again.');
    login.searchParams.set('next', next);
    return NextResponse.redirect(login);
  }

  const consent = verifySignupConsentToken(readCookie(request, SIGNUP_CONSENT_COOKIE));
  if (consent) {
    const { data, error } = await createServiceClient().from('signup_consent_receipts').upsert({
      user_id: user.id, nonce: consent.nonce, consented_at: consent.timestamp,
      age_confirmed: true, terms_accepted: true, terms_version: 'terms-2026-11-16',
      provider: user.app_metadata?.provider || 'unknown',
    }, { onConflict: 'user_id,nonce', ignoreDuplicates: true }).select('nonce').maybeSingle();
    if (error) {
      // Never claim a persisted consent receipt. Auth must still continue so the
      // user can save their guest work; the signed token can be retried later.
      console.error('[Auth Callback] Signup consent receipt persistence failed', { userId: user.id });
    }
    void data;
  }

  const response = redirect(type === 'recovery' ? '/reset-password' : next);
  response.cookies.set(SIGNUP_CONSENT_COOKIE, '', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 0 });
  return response;
}
