import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { generateTOTPSecret, generateBackupCodes, generateQRCodeDataURL } from '@/lib/totp';
import { encryptTotpSecret, decryptTotpSecret } from '@/lib/auth-2fa-guard';
import { secureLog } from '@/lib/secure-logger';
import crypto from 'crypto';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: profile, error } = await supabase
      .from('user_security_profiles')
      .select('totp_enabled, totp_verified_at, backup_codes_used')
      .eq('user_id', user.id)
      .single();

    if (error && error.code !== 'PGRST116') {
      secureLog.error('Failed to fetch 2FA status', { userId: user.id, error: error.message });
      return NextResponse.json({ error: 'Failed to fetch 2FA status' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      enabled: profile?.totp_enabled || false,
      verifiedAt: profile?.totp_verified_at || null,
      backupCodesRemaining: profile ? 10 - (profile.backup_codes_used?.length || 0) : 10,
    });
  } catch (err: any) {
    secureLog.error('2FA status error', { error: err.message });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { action } = body;

    if (action === 'setup') {
      return handleSetup(supabase, user);
    } else if (action === 'verify') {
      const { token } = body;
      return handleVerify(supabase, user, token);
    } else if (action === 'disable') {
      const { password } = body;
      return handleDisable(supabase, user, password);
    } else if (action === 'regenerate-backup-codes') {
      return handleRegenerateBackupCodes(supabase, user);
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    secureLog.error('2FA action error', { error: err.message });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

async function handleSetup(supabase: any, user: any) {
  const { data: profile } = await supabase
    .from('user_security_profiles')
    .select('totp_enabled')
    .eq('user_id', user.id)
    .single();

  if (profile?.totp_enabled) {
    return NextResponse.json({ error: '2FA already enabled. Disable first to reconfigure.' }, { status: 400 });
  }

  const secret = generateTOTPSecret();
  const backupCodes = generateBackupCodes(10);
  const hashedBackupCodes = backupCodes.map(code => crypto.createHash('sha256').update(code).digest('hex'));

  const qrCodeUrl = `otpauth://totp/Crucible:${encodeURIComponent(user.email || 'user')}?secret=${secret}&issuer=Crucible&algorithm=SHA1&digits=6&period=30`;
  const qrCodeDataURL = await generateQRCodeDataURL(qrCodeUrl);

  const service = createServiceClient();
  const encryptedSecret = encryptTotpSecret(secret);
  const { error } = await service
    .from('user_security_profiles')
    .upsert({
      user_id: user.id,
      totp_secret: encryptedSecret,
      totp_enabled: false,
      backup_codes: hashedBackupCodes,
      backup_codes_used: [],
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' });

  if (error) {
    secureLog.error('Failed to save 2FA setup', { userId: user.id, error: error.message });
    return NextResponse.json({ error: 'Failed to initialize 2FA setup' }, { status: 500 });
  }

  secureLog.info('2FA setup initiated', { userId: user.id });

  return NextResponse.json({
    success: true,
    secret,
    qrCode: qrCodeDataURL,
    backupCodes, // Only returned once - user must save them
  });
}

async function handleVerify(supabase: any, user: any, token: string) {
  if (!token || token.length !== 6) {
    return NextResponse.json({ error: 'Invalid token format' }, { status: 400 });
  }

  const { data: profile, error } = await supabase
    .from('user_security_profiles')
    .select('totp_secret, totp_enabled')
    .eq('user_id', user.id)
    .single();

  if (error || !profile?.totp_secret) {
    return NextResponse.json({ error: '2FA not set up. Run setup first.' }, { status: 400 });
  }

  if (profile.totp_enabled) {
    return NextResponse.json({ error: '2FA already enabled' }, { status: 400 });
  }

  const { verifyTOTP } = await import('@/lib/totp');
  const plainSecret = decryptTotpSecret(profile.totp_secret);
  const valid = verifyTOTP(plainSecret, token);

  if (!valid) {
    await logLoginAttempt(supabase, user.id, user.email, false, '2fa_failed');
    return NextResponse.json({ error: 'Invalid 2FA token' }, { status: 401 });
  }

  const service = createServiceClient();
  const { error: updateError } = await service
    .from('user_security_profiles')
    .update({
      totp_enabled: true,
      totp_verified_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', user.id);

  if (updateError) {
    secureLog.error('Failed to enable 2FA', { userId: user.id, error: updateError.message });
    return NextResponse.json({ error: 'Failed to enable 2FA' }, { status: 500 });
  }

  secureLog.info('2FA enabled successfully', { userId: user.id });

  return NextResponse.json({
    success: true,
    message: 'Two-factor authentication enabled successfully',
  });
}

async function handleDisable(supabase: any, user: any, password: string) {
  if (!password) {
    return NextResponse.json({ error: 'Password required to disable 2FA' }, { status: 400 });
  }

  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: user.email!,
    password,
  });

  if (verifyError) {
    await logLoginAttempt(supabase, user.id, user.email, false, 'invalid_credentials');
    return NextResponse.json({ error: 'Invalid password' }, { status: 401 });
  }

  const service = createServiceClient();
  const { error } = await service
    .from('user_security_profiles')
    .update({
      totp_enabled: false,
      totp_secret: null,
      totp_verified_at: null,
      backup_codes: [],
      backup_codes_used: [],
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', user.id);

  if (error) {
    secureLog.error('Failed to disable 2FA', { userId: user.id, error: error.message });
    return NextResponse.json({ error: 'Failed to disable 2FA' }, { status: 500 });
  }

  secureLog.info('2FA disabled', { userId: user.id });

  return NextResponse.json({
    success: true,
    message: 'Two-factor authentication disabled',
  });
}

async function handleRegenerateBackupCodes(supabase: any, user: any) {
  const { data: profile } = await supabase
    .from('user_security_profiles')
    .select('totp_enabled')
    .eq('user_id', user.id)
    .single();

  if (!profile?.totp_enabled) {
    return NextResponse.json({ error: '2FA not enabled' }, { status: 400 });
  }

  const backupCodes = generateBackupCodes(10);
  const hashedBackupCodes = backupCodes.map(code => crypto.createHash('sha256').update(code).digest('hex'));

  const service = createServiceClient();
  const { error } = await service
    .from('user_security_profiles')
    .update({
      backup_codes: hashedBackupCodes,
      backup_codes_used: [],
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', user.id);

  if (error) {
    secureLog.error('Failed to regenerate backup codes', { userId: user.id, error: error.message });
    return NextResponse.json({ error: 'Failed to regenerate backup codes' }, { status: 500 });
  }

  secureLog.info('Backup codes regenerated', { userId: user.id });

  return NextResponse.json({
    success: true,
    backupCodes,
  });
}

async function logLoginAttempt(supabase: any, userId: string, email: string, success: boolean, failureReason?: string) {
  await supabase.from('login_attempts').insert({
    user_id: userId,
    email,
    ip_address: 'unknown',
    success,
    failure_reason: failureReason,
    totp_required: !success && failureReason === '2fa_failed',
  });
}