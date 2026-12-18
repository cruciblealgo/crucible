import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { SIGNUP_CONSENT_COOKIE, createSignupConsentToken, readCookie, verifySignupConsentToken } from '@/lib/analytics-consent';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const supplied = typeof body.timestamp === 'string' ? body.timestamp : null;
    if (supplied && (!Number.isFinite(Date.parse(supplied)) || Date.now() - Date.parse(supplied) > 60_000)) {
      return NextResponse.json({ error: 'Invalid consent timestamp' }, { status: 400 });
    }
    const { value, receipt } = createSignupConsentToken();
    const response = NextResponse.json({ accepted: true });
    response.cookies.set(SIGNUP_CONSENT_COOKIE, value, {
      httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
      path: '/', maxAge: 3600,
    });
    void receipt;
    return response;
  } catch {
    return NextResponse.json({ error: 'Consent could not be prepared' }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ recorded: false, error: 'Unauthorized' }, { status: 401 });
    const rawCookie = readCookie(request, SIGNUP_CONSENT_COOKIE);
    if (!rawCookie) {
      return NextResponse.json({ recorded: false, reason: 'no_pending_consent' }, { status: 200 });
    }
    const receipt = verifySignupConsentToken(rawCookie);
    if (!receipt) return NextResponse.json({ recorded: false, error: 'Valid signup consent required' }, { status: 403 });
    const service = createServiceClient();
    const { data, error: insertError } = await service.from('signup_consent_receipts').upsert({
      user_id: user.id, nonce: receipt.nonce, consented_at: receipt.timestamp,
      age_confirmed: true, terms_accepted: true, terms_version: 'terms-2026-11-16',
      provider: user.app_metadata?.provider || 'unknown',
    }, { onConflict: 'user_id,nonce', ignoreDuplicates: true }).select('nonce').maybeSingle();
    if (insertError) return NextResponse.json({ recorded: false }, { status: 503 });
    const response = NextResponse.json({ recorded: true, inserted: Boolean(data?.nonce) });
    response.cookies.set(SIGNUP_CONSENT_COOKIE, '', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 0 });
    return response;
  } catch {
    return NextResponse.json({ recorded: false, error: 'Consent could not be recorded' }, { status: 503 });
  }
}
