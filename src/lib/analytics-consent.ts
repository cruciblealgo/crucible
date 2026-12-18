import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';

export const SIGNUP_CONSENT_COOKIE = 'crucible_signup_consent';
export interface SignupConsentReceipt { nonce: string; timestamp: string; ageConfirmed: true; termsAccepted: true; }

export function createSignupConsentToken(options: AnalyticsConsentOptions = {}): { value: string; receipt: SignupConsentReceipt } {
  const receipt: SignupConsentReceipt = {
    nonce: randomUUID(), timestamp: new Date(options.now?.() ?? Date.now()).toISOString(),
    ageConfirmed: true, termsAccepted: true,
  };
  const payload = Buffer.from(JSON.stringify({ v: 1, ...receipt }), 'utf8').toString('base64url');
  const secret = signingSecret(options);
  if (!secret && production(options)) throw new Error('Signup consent signing is not configured');
  return { value: `${payload}.${signature(payload, secret || 'local-analytics-consent-development')}`, receipt };
}

export function verifySignupConsentToken(value: string | null | undefined, options: AnalyticsConsentOptions = {}): SignupConsentReceipt | null {
  if (!value || value.length > 4096) return null;
  const secret = signingSecret(options);
  if (!secret && production(options)) return null;
  try {
    const separator = value.lastIndexOf('.');
    if (separator <= 0) return null;
    const payload = value.slice(0, separator);
    const supplied = Buffer.from(value.slice(separator + 1), 'base64url');
    const expected = Buffer.from(signature(payload, secret || 'local-analytics-consent-development'), 'base64url');
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (parsed?.v !== 1 || parsed.ageConfirmed !== true || parsed.termsAccepted !== true || typeof parsed.nonce !== 'string' || typeof parsed.timestamp !== 'string') return null;
    if (!/^[A-Za-z0-9-]{16,100}$/.test(parsed.nonce) || !Number.isFinite(Date.parse(parsed.timestamp))) return null;
    const age = (options.now?.() ?? Date.now()) - Date.parse(parsed.timestamp);
    if (age < 0 || age > 60 * 60 * 1000) return null;
    return { nonce: parsed.nonce, timestamp: parsed.timestamp, ageConfirmed: true, termsAccepted: true };
  } catch { return null; }
}

export const ANALYTICS_CONSENT_COOKIE = 'crucible_analytics_consent';
export const ANALYTICS_CONSENT_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

export type AnalyticsConsentChoice = 'all' | 'essential';

export interface AnalyticsConsentOptions {
  secret?: string | null;
  production?: boolean;
  now?: () => number;
}

function signingSecret(options: AnalyticsConsentOptions): string | null {
  const secret = options.secret !== undefined
    ? options.secret
    : process.env.ANALYTICS_CONSENT_SIGNING_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  return typeof secret === 'string' && secret.trim() ? secret.trim() : null;
}

function production(options: AnalyticsConsentOptions): boolean {
  return options.production ?? process.env.NODE_ENV === 'production';
}

function signature(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

/** Signed preference only: it contains no user, session, journey or IP identifier. */
export function createAnalyticsConsentCookie(
  choice: AnalyticsConsentChoice,
  options: AnalyticsConsentOptions = {}
): string {
  const secret = signingSecret(options);
  if (!secret && production(options)) {
    throw new Error('Analytics consent signing is not configured');
  }
  const now = options.now?.() ?? Date.now();
  const payload = JSON.stringify({ v: 1, choice, iat: Math.floor(now / 1000) });
  const encoded = Buffer.from(payload, 'utf8').toString('base64url');
  // A nonproduction development signature keeps local verification deterministic;
  // production never uses a blank/static secret.
  return `${encoded}.${signature(encoded, secret || 'local-analytics-consent-development')}`;
}

export function verifyAnalyticsConsentValue(
  value: string | null | undefined,
  options: AnalyticsConsentOptions = {}
): AnalyticsConsentChoice | null {
  if (!value || value.length > 2048) return null;
  const secret = signingSecret(options);
  if (!secret && production(options)) return null;

  try {
    const separator = value.lastIndexOf('.');
    if (separator <= 0) return null;
    const encoded = value.slice(0, separator);
    const supplied = Buffer.from(value.slice(separator + 1), 'base64url');
    const expected = Buffer.from(
      signature(encoded, secret || 'local-analytics-consent-development'),
      'base64url'
    );
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;

    const parsed: unknown = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const consent = parsed as Record<string, unknown>;
    if (consent.v !== 1 || (consent.choice !== 'all' && consent.choice !== 'essential')) return null;
    if (typeof consent.iat !== 'number' || !Number.isFinite(consent.iat)) return null;

    const nowSeconds = Math.floor((options.now?.() ?? Date.now()) / 1000);
    if (consent.iat > nowSeconds + 300) return null;
    if (consent.iat + ANALYTICS_CONSENT_MAX_AGE_SECONDS < nowSeconds) return null;
    return consent.choice;
  } catch {
    return null;
  }
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    const raw = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return null;
    }
  }
  return null;
}

/** Raw x-analytics-consent headers are intentionally ignored. */
export function hasAnalyticsConsent(
  request: Request,
  options: AnalyticsConsentOptions = {}
): boolean {
  return verifyAnalyticsConsentValue(
    readCookie(request, ANALYTICS_CONSENT_COOKIE),
    options
  ) === 'all';
}
