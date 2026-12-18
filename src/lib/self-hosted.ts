/**
 * Centralized Self-Hosted Community Edition runtime flag & defaults.
 *
 * When `SELF_HOSTED=true` (or unset in OSS builds), Crucible runs 100% locally
 * with zero dependency on AWS Cognito, Stripe/Razorpay billing, AWS RDS,
 * outbound marketing emails, or hosted cruciblealgo.com endpoints.
 *
 * Setting `SELF_HOSTED=false` (and `NEXT_PUBLIC_SELF_HOSTED=false` for client
 * components) cleanly restores the full multi-tenant hosted SaaS mode.
 */

export const LOCAL_USER_ID = '00000000-0000-0000-0000-000000000001';
export const LOCAL_USER_EMAIL = 'local@crucible.localhost';

export const LOCAL_USER = {
  id: LOCAL_USER_ID,
  email: LOCAL_USER_EMAIL,
  app_metadata: { provider: 'local', providers: ['local'] },
  user_metadata: {
    full_name: 'Crucible Local User',
    name: 'Crucible Local User',
    tier: 'institutional',
  },
  aud: 'authenticated',
  role: 'authenticated',
  created_at: '2026-01-01T00:00:00.000Z',
} as const;

export const LOCAL_SESSION = {
  access_token: 'crucible-self-hosted-local-token',
  refresh_token: 'crucible-self-hosted-local-refresh',
  expires_in: 86400 * 365,
  token_type: 'bearer',
  user: LOCAL_USER,
} as const;

export function isSelfHosted(): boolean {
  const serverFlag = process.env.SELF_HOSTED?.trim().toLowerCase();
  if (serverFlag === 'false' || serverFlag === '0' || serverFlag === 'no') {
    return false;
  }
  if (serverFlag === 'true' || serverFlag === '1' || serverFlag === 'yes') {
    return true;
  }

  const publicFlag = process.env.NEXT_PUBLIC_SELF_HOSTED?.trim().toLowerCase();
  if (publicFlag === 'false' || publicFlag === '0' || publicFlag === 'no') {
    return false;
  }
  if (publicFlag === 'true' || publicFlag === '1' || publicFlag === 'yes') {
    return true;
  }

  // If running on the hosted cruciblealgo.com / Cognito environment without an explicit
  // SELF_HOSTED override, fail safe to multi-tenant hosted mode so auth & RDS stay active.
  if (
    process.env.COGNITO_USER_POOL_ID?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.includes('cruciblealgo.com')
  ) {
    return false;
  }

  // Default to true in OSS builds when unset
  return true;
}

export function isPaperTradingDefault(): boolean {
  const raw = process.env.PAPER_TRADING?.trim().toLowerCase();
  if (raw === 'false' || raw === '0' || raw === 'no') {
    return false;
  }
  return true;
}

export function isSelfHostedEmailsEnabled(): boolean {
  if (!isSelfHosted()) return true;
  return process.env.ENABLE_SELF_HOSTED_EMAILS?.trim().toLowerCase() === 'true';
}

export function getAppOrigin(fallbackOrigin?: string): string {
  const configured =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.CRUCIBLE_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (fallbackOrigin && fallbackOrigin.trim()) {
    return fallbackOrigin.trim().replace(/\/+$/, '');
  }
  return isSelfHosted() ? 'http://localhost:3000' : 'https://www.cruciblealgo.com';
}
