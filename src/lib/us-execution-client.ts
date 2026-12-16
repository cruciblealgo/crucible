import { credentialVault, StoredBrokerAccount } from '@/lib/credential-vault';
import { brokerTokenManager } from '@/lib/broker-token-manager';
import { createClient } from '@/lib/supabase/server';
import { UsExecutionError, AlpacaExecutionError } from './execution/us-execution-error';

/** US brokers with an approved execution adapter. */
export type UsSupportedBrokerCode = 'ALPACA' | 'TRADIER' | 'SCHWAB' | 'IBKR' | 'PUBLIC';

export interface UsExecutionCredentials {
  apiKey?: string;
  apiSecret?: string;
  oauthToken?: string;
  /** OAuth bearer token used by brokers such as Charles Schwab. */
  accessToken?: string;
  /** Schwab's encrypted account hash. */
  accountHash?: string;
  isPaper: boolean;
  account: StoredBrokerAccount;
  /** Broker the credentials belong to. Defaults to ALPACA for legacy callers. */
  broker?: UsSupportedBrokerCode;
}

export { UsExecutionError, AlpacaExecutionError } from './execution/us-execution-error';

export function normalizeUsBrokerCode(broker: UsSupportedBrokerCode | string): UsSupportedBrokerCode {
  const normalized = String(broker || '').trim().toUpperCase();
  if (normalized === 'ALPACA' || normalized === 'TRADIER' || normalized === 'SCHWAB' || normalized === 'IBKR' || normalized === 'PUBLIC') return normalized;
  throw new UsExecutionError(`Unsupported US broker: ${broker}. No broker order was dispatched.`, 422);
}

/**
 * Retrieve a caller's broker credentials from the server-side encrypted vault.
 * No platform-level credentials are used for another user's account.
 */
export async function getUsExecutionCredentials(
  userId: string,
  broker: UsSupportedBrokerCode | string = 'ALPACA',
): Promise<UsExecutionCredentials> {
  const brokerCode = normalizeUsBrokerCode(broker);
  const account = await credentialVault.getAccount(userId, brokerCode);
  if (!account || !account.is_active) {
    throw new UsExecutionError(`Connect an active ${brokerCode} account before enabling US execution.`, 403);
  }

  if (brokerCode === 'SCHWAB') {
    // Schwab access tokens are valid for 30 minutes. The token manager
    // refreshes them (rotating the refresh token) when they are expired or
    // within two minutes of expiry, and persists the rotated credentials.
    const refresh = await brokerTokenManager.ensureFreshToken(userId, 'SCHWAB');
    if (!refresh.success) {
      throw new UsExecutionError(
        refresh.error || 'Schwab session has expired. Reconnect before placing orders.',
        403,
      );
    }
    const decrypted = await credentialVault.decryptCredentials(account);
    const accessToken = decrypted.access_token;
    const accountHash = String(account.broker_metadata?.account_hash || '');
    if (!accessToken || !accountHash) {
      throw new UsExecutionError('Schwab credentials are incomplete. Reconnect your account.', 403);
    }
    return {
      oauthToken: accessToken,
      accessToken,
      accountHash,
      isPaper: false,
      account,
      broker: brokerCode,
    };
  }

  if (await credentialVault.isTokenExpired(account)) {
    throw new UsExecutionError(`${brokerCode} session has expired. Reconnect before placing orders.`, 403);
  }

  const decrypted = await credentialVault.decryptCredentials(account);
  const apiKey = decrypted.api_key || decrypted.consumer_key;
  const apiSecret = decrypted.api_secret || decrypted.consumer_secret;
  const oauthToken = decrypted.access_token;

  if (brokerCode === 'TRADIER') {
    if (!oauthToken) {
      throw new UsExecutionError('Tradier credentials are incomplete. Reconnect your account.', 403);
    }
    return {
      apiKey,
      apiSecret,
      oauthToken,
      isPaper: account.broker_metadata?.is_paper === true,
      account,
      broker: brokerCode,
    };
  }

  if (brokerCode === 'IBKR') {
    if (!oauthToken) {
      throw new UsExecutionError('IBKR OAuth credentials are incomplete. Reconnect your account.', 403);
    }
    return {
      oauthToken,
      accessToken: oauthToken,
      isPaper: account.broker_metadata?.is_paper === true,
      account,
      broker: brokerCode,
    };
  }

  if (brokerCode === 'PUBLIC') {
    if (!apiSecret && !oauthToken) {
      throw new UsExecutionError('Public.com credentials are incomplete. Reconnect your account.', 403);
    }
    return {
      apiSecret,
      oauthToken,
      accessToken: oauthToken,
      accountHash: String(account.broker_metadata?.account_number || account.account_id || ''),
      isPaper: false,
      account,
      broker: brokerCode,
    };
  }

  if ((!apiKey || !apiSecret) && !oauthToken) {
    throw new UsExecutionError('Alpaca credentials are incomplete. Reconnect your account.', 403);
  }

  return {
    apiKey,
    apiSecret,
    oauthToken,
    isPaper: account.broker_metadata?.is_paper === true,
    account,
    broker: brokerCode,
  };
}

export function alpacaHeaders(credentials: UsExecutionCredentials): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (credentials.oauthToken) headers.Authorization = `Bearer ${credentials.oauthToken}`;
  else {
    headers['APCA-API-KEY-ID'] = credentials.apiKey!;
    headers['APCA-API-SECRET-KEY'] = credentials.apiSecret!;
  }
  return headers;
}

export function alpacaBaseUrl(credentials: UsExecutionCredentials): string {
  return credentials.isPaper ? 'https://paper-api.alpaca.markets' : 'https://api.alpaca.markets';
}

export async function alpacaRequest<T>(
  credentials: UsExecutionCredentials,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`${alpacaBaseUrl(credentials)}${path}`, {
    ...init,
    headers: { ...alpacaHeaders(credentials), ...(init?.headers || {}) },
    signal: init?.signal || AbortSignal.timeout(15000),
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new AlpacaExecutionError(data.message || `Alpaca request failed (${response.status})`, response.status);
  }
  return data as T;
}

/** Tradier REST base URL. Sandbox trades are routed to the paper environment. */
export function tradierBaseUrl(credentials: UsExecutionCredentials): string {
  return credentials.isPaper ? 'https://sandbox.tradier.com' : 'https://api.tradier.com';
}

export function tradierHeaders(credentials: UsExecutionCredentials): Record<string, string> {
  return {
    Accept: 'application/json',
    Authorization: `Bearer ${credentials.oauthToken}`,
  };
}

/**
 * Tradier REST helper.
 *
 * Tradier can answer with a plain-text body (for example a rate-limit notice),
 * so the response is parsed defensively instead of assuming JSON.
 */
export async function tradierRequest<T>(
  credentials: UsExecutionCredentials,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`${tradierBaseUrl(credentials)}${path}`, {
    ...init,
    headers: { ...tradierHeaders(credentials), ...(init?.headers || {}) },
    signal: init?.signal || AbortSignal.timeout(15000),
    cache: 'no-store',
  });

  const text = await response.text();
  let data: any = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!response.ok) {
    const message =
      (typeof data === 'object' && (data.message || data.error || data.errors)) ||
      `Tradier request failed (${response.status})`;
    const messageStr = String(message);
    const status =
      response.status === 400 && messageStr.toLowerCase().includes('quota violation')
        ? 429
        : response.status;
    throw new UsExecutionError(messageStr, status);
  }

  return data as T;
}

export interface UsAutomationSettings {
  enabled: boolean;
  isPaper: boolean;
  broker: UsSupportedBrokerCode;
}

/**
 * Automated execution is opt-in only, and live real-money execution requires
 * explicit reconfirmation of risk controls in addition to the initial toggle.
 */
export async function getUsAutomationSettings(
  userId: string,
  broker: UsSupportedBrokerCode | string = 'ALPACA',
): Promise<UsAutomationSettings> {
  const brokerCode = normalizeUsBrokerCode(broker);
  const credentials = await getUsExecutionCredentials(userId, brokerCode);
  const metadata = credentials.account.broker_metadata || {};
  return {
    enabled: metadata.auto_execution_enabled === true &&
      (credentials.isPaper || metadata.live_execution_confirmed === true),
    isPaper: credentials.isPaper,
    broker: brokerCode,
  };
}

export async function requireUsAutomation(
  userId: string,
  broker: UsSupportedBrokerCode | string = 'ALPACA',
): Promise<UsExecutionCredentials> {
  const brokerCode = normalizeUsBrokerCode(broker);
  const credentials = await getUsExecutionCredentials(userId, brokerCode);
  const settings = await getUsAutomationSettings(userId, brokerCode);
  if (!settings.enabled) {
    throw new UsExecutionError('Fully automated US execution is disabled. Enable it explicitly in broker settings.', 403);
  }
  const { assertTradingAllowed } = await import('@/lib/pretrade-safety-gate');
  await assertTradingAllowed(userId);
  return credentials;
}

export async function getAuthenticatedUserId(): Promise<string> {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (!user?.id) throw new UsExecutionError('Authentication required.', 401);
  return user.id;
}
