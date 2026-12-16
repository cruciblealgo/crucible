import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { withRateLimit } from '@/lib/api-rate-limit';

export const dynamic = 'force-dynamic';

function normalizePhoneNumber(raw: string): string {
  const input = String(raw || '').trim();
  const digits = input.replace(/\D/g, '');
  if (!/^\d{10,15}$/.test(digits)) return '';
  return /^91\d{10}$/.test(digits) ? `+${digits}` : `+${digits}`;
}

/**
 * OTP delivery and verification both use Supabase as the sole authority.
 * There are deliberately no fixed test codes or fabricated identities/sessions.
 */
export async function POST(req: NextRequest) {
  return withRateLimit(req, handleOtp, 'critical');
}

async function handleOtp(req: NextRequest): Promise<NextResponse> {
  try {
    const body = await req.json();
    const action = body?.action;
    const normalizedPhone = normalizePhoneNumber(body?.phone);
    if (!normalizedPhone) return NextResponse.json({ error: 'Enter a valid phone number with country code.' }, { status: 400 });
    if (!['send', 'verify'].includes(action)) {
      return NextResponse.json({ error: 'Action must be "send" or "verify".' }, { status: 400 });
    }

    const supabase = await createClient();

    if (action === 'send') {
      const { error } = await supabase.auth.signInWithOtp({
        phone: normalizedPhone,
        options: { channel: 'sms' },
      });
      if (error) {
        return NextResponse.json({ error: 'Unable to send a verification code. Try again shortly.' }, { status: 502 });
      }
      return NextResponse.json({ success: true, phone: normalizedPhone });
    }

    const otp = typeof body.otp === 'string' ? body.otp : '';
    if (!/^\d{6}$/.test(otp)) {
      return NextResponse.json({ error: 'Enter the 6-digit verification code.' }, { status: 400 });
    }

    const { data, error } = await supabase.auth.verifyOtp({ phone: normalizedPhone, token: otp, type: 'sms' });
    if (error || !data.user || !data.session) {
      return NextResponse.json({ error: 'The verification code is invalid or has expired. Request a new code.' }, { status: 401 });
    }

    return NextResponse.json({ success: true, user: data.user, session: data.session, phone: normalizedPhone });
  } catch {
    return NextResponse.json({ error: 'Unable to process the OTP request. Please try again.' }, { status: 500 });
  }
}
