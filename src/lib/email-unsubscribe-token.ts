import crypto from 'crypto';

export type UnsubscribeScope = 'updates' | 'promotional' | 'all';

interface UnsubscribePayload {
  email: string;
  scope: UnsubscribeScope;
  exp: number;
}

function getSigningSecret(): string {
  const raw =
    process.env.EMAIL_UNSUBSCRIBE_SECRET ||
    process.env.CRON_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    '';
  const cleaned = raw.replace(/^["']|["']$/g, '').trim();
  if (cleaned.length >= 16) {
    return cleaned;
  }
  // Deterministic fallback only for local/unit-test environments without secrets
  return 'crucible-local-unsubscribe-signing-key';
}

export function createUnsubscribeToken(
  email: string,
  scope: UnsubscribeScope = 'all',
  ttlSeconds = 60 * 60 * 24 * 90 // 90 days
): string {
  const payload: UnsubscribePayload = {
    email: email.trim().toLowerCase(),
    scope,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyUnsubscribeToken(token: string): UnsubscribePayload | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return null;
  }
  const [encoded, providedSig] = token.split('.', 2);
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as UnsubscribePayload;
    if (!parsed?.email || typeof parsed.email !== 'string') return null;
    if (!['updates', 'promotional', 'all'].includes(parsed.scope)) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      email: parsed.email.trim().toLowerCase(),
      scope: parsed.scope,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function buildUnsubscribeUrl(
  email: string,
  mailType: 'TRANSACTIONAL' | 'UPDATES' | 'PROMOTIONAL'
): string {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.CRUCIBLE_APP_URL || 'https://www.cruciblealgo.com').replace(/\/+$/, '');
  const scope: UnsubscribeScope =
    mailType === 'PROMOTIONAL' ? 'promotional' : mailType === 'UPDATES' ? 'updates' : 'all';
  const token = createUnsubscribeToken(email, scope);
  return `${baseUrl}/api/email/unsubscribe?token=${encodeURIComponent(token)}`;
}
