import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';

export interface RateLimitConfig {
  maxAttempts: number;
  windowMs: number;
  lockoutMs: number;
}

export const AUTH_RATE_LIMITS: Record<string, RateLimitConfig> = {
  login: { maxAttempts: 5, windowMs: 15 * 60 * 1000, lockoutMs: 30 * 60 * 1000 },
  register: { maxAttempts: 3, windowMs: 60 * 60 * 1000, lockoutMs: 60 * 60 * 1000 },
  'forgot-password': { maxAttempts: 3, windowMs: 60 * 60 * 1000, lockoutMs: 60 * 60 * 1000 },
  'reset-password': { maxAttempts: 5, windowMs: 15 * 60 * 1000, lockoutMs: 30 * 60 * 1000 },
  '2fa-verify': { maxAttempts: 5, windowMs: 15 * 60 * 1000, lockoutMs: 30 * 60 * 1000 },
  '2fa-setup': { maxAttempts: 10, windowMs: 60 * 60 * 1000, lockoutMs: 60 * 60 * 1000 },
};

export async function checkRateLimit(
  identifier: string,
  action: keyof typeof AUTH_RATE_LIMITS,
  ipAddress: string
): Promise<{ allowed: boolean; retryAfter?: number; lockedUntil?: Date }> {
  const config = AUTH_RATE_LIMITS[action];
  const supabase = await createClient();
  const now = new Date();
  const windowStart = new Date(now.getTime() - config.windowMs);

  const { data: attempts } = await supabase
    .from('login_attempts')
    .select('created_at, success, ip_address')
    .or(`email.eq.${identifier},ip_address.eq.${ipAddress}`)
    .gte('created_at', windowStart.toISOString())
    .order('created_at', { ascending: false });

  const recentAttempts = attempts || [];
  const failedAttempts = recentAttempts.filter((a: any) => !a.success);
  const recentFailures = failedAttempts.length;

  const { data: profile } = await supabase
    .from('user_security_profiles')
    .select('locked_until, failed_login_attempts')
    .eq('user_id', identifier)
    .single();

  if (profile?.locked_until && new Date(profile.locked_until) > now) {
    return { 
      allowed: false, 
      retryAfter: Math.ceil((new Date(profile.locked_until).getTime() - now.getTime()) / 1000),
      lockedUntil: new Date(profile.locked_until),
    };
  }

  if (recentFailures >= config.maxAttempts) {
    const lockoutUntil = new Date(now.getTime() + config.lockoutMs);
    
    const service = createServiceClient();
    await service
      .from('user_security_profiles')
      .update({
        locked_until: lockoutUntil.toISOString(),
        failed_login_attempts: recentFailures,
      })
      .eq('user_id', identifier);

    return { 
      allowed: false, 
      retryAfter: Math.ceil(config.lockoutMs / 1000),
      lockedUntil: lockoutUntil,
    };
  }

  return { allowed: true };
}

export async function recordLoginAttempt(
  email: string,
  ipAddress: string,
  userAgent: string,
  success: boolean,
  failureReason?: string,
  totpRequired = false,
  userId?: string
): Promise<void> {
  const supabase = await createClient();
  
  await supabase.from('login_attempts').insert({
    user_id: userId || null,
    email,
    ip_address: ipAddress,
    user_agent: userAgent,
    success,
    failure_reason: failureReason,
    totp_required: totpRequired,
  });

  if (!success) {
    await supabase.rpc('increment_failed_logins', { user_id: userId || email });
  } else {
    await supabase
      .from('user_security_profiles')
      .update({
        failed_login_attempts: 0,
        locked_until: null,
        last_login_at: new Date().toISOString(),
        last_login_ip: ipAddress,
        last_login_user_agent: userAgent,
      })
      .eq('user_id', userId || email);
  }
}

export function getClientInfo(req: Request): { ip: string; userAgent: string } {
  const forwarded = req.headers.get('x-forwarded-for');
  const ip = forwarded?.split(',')[0]?.trim() ||
             req.headers.get('x-real-ip') ||
             'unknown';
  const userAgent = req.headers.get('user-agent') || 'unknown';
  return { ip, userAgent };
}

export function createRateLimitHeaders(
  allowed: boolean,
  retryAfter?: number,
  limit?: number,
  remaining?: number
): Record<string, string> {
  const h: Record<string, string> = {
    'X-RateLimit-Limit': String(limit || 0),
    'X-RateLimit-Remaining': String(Math.max(0, (remaining ?? limit ?? 0) - (allowed ? 1 : 0))),
  };
  
  if (!allowed && retryAfter) {
    h['Retry-After'] = String(retryAfter);
    h['X-RateLimit-Reset'] = String(Math.ceil(Date.now() / 1000 + retryAfter));
  }
  
  return h;
}