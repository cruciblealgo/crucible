import {
  emptyUpstoxQuotes,
  normalizeUpstoxPortfolio,
  upstoxPortfolioEvidenceHash,
  upstoxQuoteTokens,
  type UpstoxRawPortfolioEvidence,
  type UpstoxEvidenceReceipts,
} from './upstox-evidence';

const UPSTOX_ORIGIN = 'https://api.upstox.com';
const REQUEST_TIMEOUT_MS = 10_000;

export class UpstoxReadonlyError extends Error {
  constructor(readonly code: string, message: string, readonly status = 502) { super(message); }
}

export function sameOriginMutation(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(req.url).origin; } catch { return false; }
}

interface ProvisionedUpstoxAccount {
  account_id: string;
  credential_env: string;
  expires_at: string;
}

/** Server-administered closed-pilot mapping. Tokens themselves live in separate
 * secret variables; users never submit or relabel bearer tokens in the browser. */
function provisionedAccount(userId: string): ProvisionedUpstoxAccount {
  if (process.env.UPSTOX_ANALYTICS_PROVISIONING !== 'CONTROLLED_PILOT') {
    throw new UpstoxReadonlyError('UPSTOX_NOT_PROVISIONED', 'Read-only Upstox sync is not enabled for this deployment.', 404);
  }
  let bindings: Record<string, ProvisionedUpstoxAccount>;
  try { bindings = JSON.parse(process.env.UPSTOX_ANALYTICS_BINDINGS_JSON || '{}'); } catch {
    throw new UpstoxReadonlyError('UPSTOX_CONFIGURATION_INVALID', 'The controlled Upstox account mapping is invalid.', 503);
  }
  const binding = bindings[userId];
  if (!binding || typeof binding.account_id !== 'string' || !binding.account_id || !/^[A-Z][A-Z0-9_]{7,80}$/.test(binding.credential_env || '') || !Number.isFinite(Date.parse(binding.expires_at))) {
    throw new UpstoxReadonlyError('UPSTOX_NOT_PROVISIONED', 'This account is not provisioned for the controlled read-only Upstox pilot.', 404);
  }
  if (Date.parse(binding.expires_at) - Date.now() < 5 * 60 * 1000) {
    throw new UpstoxReadonlyError('UPSTOX_RECONNECT_REQUIRED', 'The provisioned Analytics Token is expired or near expiry.', 409);
  }
  const accessToken = process.env[binding.credential_env];
  if (!accessToken || accessToken.length < 16 || accessToken.length > 4096) {
    throw new UpstoxReadonlyError('UPSTOX_CONFIGURATION_INVALID', 'The provisioned read-only broker credential is unavailable.', 503);
  }
  return binding;
}

export function ownedUpstoxConnection(userId: string) {
  try {
    const binding = provisionedAccount(userId);
    return { connected: true, account_id: binding.account_id, token_expiry: binding.expires_at, provisioning: 'CONTROLLED_PILOT_SERVER_SECRET' };
  } catch (error) {
    return { connected: false, account_id: null, token_expiry: null, provisioning: (error as any)?.code || 'UPSTOX_NOT_PROVISIONED' };
  }
}

async function requestUpstox<T>(accessToken: string, path: string, headers: Record<string, string> = {}): Promise<{ body: T; startedAt: string; receivedAt: string }> {
  if (!path.startsWith('/') || path.includes('..')) throw new Error('Invalid Upstox read path.');
  const startedAt = new Date().toISOString();
  let response: Response;
  try {
    response = await fetch(`${UPSTOX_ORIGIN}${path}`, {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: `Bearer ${accessToken}`, ...headers },
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new UpstoxReadonlyError('UPSTOX_UNAVAILABLE', 'Upstox could not be reached within the evidence timeout. No portfolio snapshot was created.', 503);
  }
  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > 6_000_000) throw new UpstoxReadonlyError('UPSTOX_EVIDENCE_TOO_LARGE', 'Upstox returned an unexpectedly large response. No snapshot was created.', 502);
  const text = await response.text();
  if (text.length > 6_000_000) throw new UpstoxReadonlyError('UPSTOX_EVIDENCE_TOO_LARGE', 'Upstox returned an unexpectedly large response. No snapshot was created.', 502);
  let body: any;
  try { body = JSON.parse(text); } catch {
    throw new UpstoxReadonlyError('UPSTOX_EVIDENCE_INVALID', 'Upstox returned a non-JSON response. No snapshot was created.', 502);
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new UpstoxReadonlyError('UPSTOX_RECONNECT_REQUIRED', 'Upstox rejected the provisioned Analytics Token or static-IP binding. No trading token is substituted.', 409);
    if (response.status === 423) throw new UpstoxReadonlyError('UPSTOX_FUNDS_MAINTENANCE', 'Upstox funds evidence is in its documented maintenance window. No partial snapshot was created.', 503);
    if (response.status === 429) throw new UpstoxReadonlyError('UPSTOX_RATE_LIMITED', 'Upstox rate-limited the read. No partial snapshot was created; retry later without increasing request frequency.', 429);
    throw new UpstoxReadonlyError('UPSTOX_READ_FAILED', `Upstox ${path.split('?')[0]} returned HTTP ${response.status}. No partial snapshot was created.`, 502);
  }
  if (body?.status !== 'success' && !Array.isArray(body)) throw new UpstoxReadonlyError('UPSTOX_EVIDENCE_INVALID', `Upstox ${path.split('?')[0]} did not return successful evidence.`, 502);
  return { body: body as T, startedAt, receivedAt: new Date().toISOString() };
}

export async function readUpstoxPortfolio(accessToken: string, expectedAccountId?: string) {
  if (!accessToken || accessToken.length < 16) throw new UpstoxReadonlyError('UPSTOX_RECONNECT_REQUIRED', 'A decrypted Upstox Analytics Token is unavailable.', 409);
  const profileResult = await requestUpstox<any>(accessToken, '/v2/user/profile');
  const accountId = String(profileResult.body?.data?.user_id || '');
  if (!accountId || profileResult.body?.data?.broker !== 'UPSTOX' || profileResult.body?.data?.is_active !== true) {
    throw new UpstoxReadonlyError('UPSTOX_ACCOUNT_INVALID', 'Upstox did not verify an active account. No placeholder identity was used.');
  }
  if (expectedAccountId && accountId !== expectedAccountId) {
    throw new UpstoxReadonlyError('UPSTOX_ACCOUNT_MISMATCH', 'The token now belongs to a different Upstox account. No snapshot was created.', 409);
  }
  const [holdings, positions, orders, funds] = await Promise.all([
    requestUpstox<any>(accessToken, '/v2/portfolio/long-term-holdings'),
    requestUpstox<any>(accessToken, '/v2/portfolio/short-term-positions'),
    requestUpstox<any>(accessToken, '/v2/order/retrieve-all'),
    requestUpstox<any>(accessToken, '/v3/user/get-funds-and-margin', { 'Api-Version': '3.0' }),
  ]);
  const tokens = upstoxQuoteTokens(holdings.body);
  const quotes = tokens.length === 0
    ? { body: emptyUpstoxQuotes(), startedAt: null, receivedAt: null }
    : await requestUpstox<any>(accessToken, `/v2/market-quote/quotes?instrument_key=${encodeURIComponent(tokens.join(','))}`);
  const raw: UpstoxRawPortfolioEvidence = { profile: profileResult.body, holdings: holdings.body, positions: positions.body, orders: orders.body, funds: funds.body, quotes: quotes.body };
  const receipts: UpstoxEvidenceReceipts = {
    profile: { started_at: profileResult.startedAt, received_at: profileResult.receivedAt },
    holdings: { started_at: holdings.startedAt, received_at: holdings.receivedAt },
    positions: { started_at: positions.startedAt, received_at: positions.receivedAt },
    orders: { started_at: orders.startedAt, received_at: orders.receivedAt },
    funds: { started_at: funds.startedAt, received_at: funds.receivedAt },
    quotes: quotes.startedAt && quotes.receivedAt ? { started_at: quotes.startedAt, received_at: quotes.receivedAt } : null,
  };
  return { accountId, normalized: normalizeUpstoxPortfolio(raw, receipts), raw, receipts, evidenceHash: upstoxPortfolioEvidenceHash(raw, receipts) };
}

export async function readOwnedUpstoxPortfolio(userId: string) {
  const binding = provisionedAccount(userId);
  return readUpstoxPortfolio(process.env[binding.credential_env] || '', binding.account_id);
}
