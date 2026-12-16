import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit, recordLoginAttempt, getClientInfo, createRateLimitHeaders } from '@/lib/auth-rate-limit';
import { verify2FAToken } from '@/lib/auth-2fa-guard';
import { secureLog } from '@/lib/secure-logger';
import crypto from 'crypto';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { ip, userAgent } = getClientInfo(req);
    const body = await req.json();
    const { email, password, totpToken, backupCode } = body;

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password required' }, { status: 400 });
    }

    const rateLimit = await checkRateLimit(email, 'login', ip);
    const headers = createRateLimitHeaders(rateLimit.allowed, rateLimit.retryAfter, 5);

    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many failed attempts. Account temporarily locked.', retryAfter: rateLimit.retryAfter },
        { status: 429, headers }
      );
    }

    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });

    if (signInError) {
      await recordLoginAttempt(email, ip, userAgent, false, 'invalid_credentials');
      return NextResponse.json(
        { error: 'Invalid email or password' },
        { status: 401, headers }
      );
    }

    if (!signInData.user) {
      await recordLoginAttempt(email, ip, userAgent, false, 'invalid_credentials');
      return NextResponse.json(
        { error: 'Invalid email or password' },
        { status: 401, headers }
      );
    }

    const { data: profile } = await supabase
      .from('user_security_profiles')
      .select('totp_enabled, totp_secret, backup_codes, backup_codes_used')
      .eq('user_id', signInData.user.id)
      .single();

    if (profile?.totp_enabled) {
      if (!totpToken && !backupCode) {
        // Clear only the current unverified session until 2FA is verified
        await supabase.auth.signOut({ scope: 'local' });
        return NextResponse.json(
          { error: '2FA required', requires2FA: true },
          { status: 200, headers }
        );
      }

      const { valid, usedBackupCode } = await verify2FAToken(
        signInData.user.id,
        totpToken || '',
        backupCode || ''
      );

      if (!valid) {
        await supabase.auth.signOut({ scope: 'local' });
        await recordLoginAttempt(email, ip, userAgent, false, '2fa_failed', true, signInData.user.id);
        return NextResponse.json(
          { error: 'Invalid 2FA token or backup code' },
          { status: 401, headers }
        );
      }

      if (usedBackupCode) {
        secureLog.info('2FA backup code used', { userId: signInData.user.id });
      }
    }

    await recordLoginAttempt(email, ip, userAgent, true, undefined, profile?.totp_enabled || false, signInData.user.id);

    const session = signInData.session;
    if (session) {
      const accessTokenHash = crypto.createHash('sha256').update(session.access_token).digest('hex').slice(0, 32);
      const refreshTokenHash = crypto.createHash('sha256').update(session.refresh_token || '').digest('hex');
      
      await supabase.rpc('create_user_session', {
        p_user_id: signInData.user.id,
        p_session_id: accessTokenHash,
        p_refresh_token_hash: refreshTokenHash,
        p_device_name: 'Unknown',
        p_device_type: 'unknown',
        p_browser: 'unknown',
        p_os: 'unknown',
        p_ip_address: ip,
        p_user_agent: userAgent,
        p_expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      });
    }

    secureLog.info('User login successful', { userId: signInData.user.id, has2FA: !!profile?.totp_enabled });

    return NextResponse.json(
      {
        success: true,
        user: {
          id: signInData.user.id,
          email: signInData.user.email,
        },
        session: {
          access_token: session?.access_token,
          refresh_token: session?.refresh_token,
          expires_at: session?.expires_at,
        },
        requires2FA: false,
      },
      { headers }
    );
  } catch (err: any) {
    secureLog.error('Login error', { error: err.message });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}