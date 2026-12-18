import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { encrypt, decrypt } from '@/lib/crypto';
import { isSelfHosted } from '@/lib/self-hosted';

const TOTP_ENC_PREFIX = 'enc:v1:';
const SENSITIVE_BROKERS = [
  'DHAN',
  'FYERS',
  'SHOONYA',
  'ANGELONE',
  'UPSTOX',
  'KOTAK',
  'KOTAK_NEO',
  'ZERODHA',
  'GROWW',
  'DELTA_EXCHANGE',
  'ALPACA',
  'IBKR',
];

export function encryptTotpSecret(secret: string): string {
  if (!process.env.ENCRYPTION_KEY && process.env.NODE_ENV !== 'production') {
    return secret;
  }
  const { encrypted, iv, authTag } = encrypt(secret);
  return `${TOTP_ENC_PREFIX}${iv}:${authTag}:${encrypted}`;
}

export function decryptTotpSecret(stored: string): string {
  if (!stored.startsWith(TOTP_ENC_PREFIX)) {
    return stored;
  }
  const rest = stored.slice(TOTP_ENC_PREFIX.length);
  const [iv, authTag, encrypted] = rest.split(':');
  if (!iv || !authTag || !encrypted) {
    throw new Error('Malformed encrypted TOTP secret envelope');
  }
  return decrypt(encrypted, iv, authTag);
}

export async function enforce2FAForBrokerAccess(userId: string): Promise<{ allowed: boolean; error?: string }> {
  if (isSelfHosted() && process.env.REQUIRE_2FA_FOR_BROKER !== 'true') {
    return { allowed: true };
  }
  try {
    const supabase = await createClient();
    
    const { data: profile, error } = await supabase
      .from('user_security_profiles')
      .select('totp_enabled, require_2fa_for_broker')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      return {
        allowed: false,
        error: 'Unable to verify 2FA status. Please try again or contact support.',
      };
    }

    const global2FARequired = process.env.REQUIRE_2FA_FOR_BROKER
      ? process.env.REQUIRE_2FA_FOR_BROKER === 'true'
      : process.env.NODE_ENV === 'production';

    // No security profile means the user hasn't configured 2FA.
    // If 2FA is required for broker access at the system level and no profile exists,
    // we block broker access until configured.
    if (!profile) {
      if (global2FARequired) {
        return {
          allowed: false,
          error: 'Two-factor authentication (2FA) is required by system policy before connecting broker accounts. Please enable 2FA in Settings > Security.',
        };
      }
      return { allowed: true };
    }

    if ((global2FARequired || profile.require_2fa_for_broker) && !profile.totp_enabled) {
      return { 
        allowed: false, 
        error: 'Two-factor authentication (2FA) is required before connecting broker accounts. Please enable 2FA in Settings > Security.' 
      };
    }

    return { allowed: true };
  } catch {
    // On error, fail closed rather than silently bypassing security
    return { 
      allowed: false, 
      error: 'Unable to verify 2FA status. Please try again or contact support.' 
    };
  }
}

export async function verify2FAToken(userId: string, token: string, backupCode?: string): Promise<{ valid: boolean; usedBackupCode?: boolean }> {
  const supabase = await createClient();
  
  const { data: profile, error } = await supabase
    .from('user_security_profiles')
    .select('totp_secret, totp_enabled, backup_codes, backup_codes_used')
    .eq('user_id', userId)
    .single();

  if (error || !profile?.totp_enabled || !profile.totp_secret) {
    return { valid: false };
  }

  if (token) {
    try {
      const { verifyTOTP } = await import('@/lib/totp');
      const plainSecret = decryptTotpSecret(profile.totp_secret);
      if (verifyTOTP(plainSecret, token)) {
        return { valid: true };
      }
    } catch {
      // Fall through to backup code verification if TOTP decryption fails
    }
  }

  if (backupCode) {
    const { verifyBackupCode } = await import('@/lib/totp');
    const result = verifyBackupCode(
      profile.backup_codes || [],
      profile.backup_codes_used || [],
      backupCode
    );

    if (result.valid) {
      const updatedUsedCodes = [...(profile.backup_codes_used || []), profile.backup_codes[result.codeIndex]];
      const service = createServiceClient();
      await service
        .from('user_security_profiles')
        .update({ backup_codes_used: updatedUsedCodes })
        .eq('user_id', userId);
      
      return { valid: true, usedBackupCode: true };
    }
  }

  return { valid: false };
}

export async function checkBrokerConnectionRequires2FA(brokerName: string, userId?: string): Promise<boolean> {
  if (!userId) return false;
  try {
    const supabase = await createClient();
    const { data: profile, error } = await supabase
      .from('user_security_profiles')
      .select('totp_enabled, require_2fa_for_broker')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      return SENSITIVE_BROKERS.includes(brokerName.toUpperCase());
    }
    if (!profile?.totp_enabled || !profile?.require_2fa_for_broker) {
      return false;
    }
    return SENSITIVE_BROKERS.includes(brokerName.toUpperCase());
  } catch {
    // On error, default to requiring 2FA for sensitive brokers
    return SENSITIVE_BROKERS.includes(brokerName.toUpperCase());
  }
}