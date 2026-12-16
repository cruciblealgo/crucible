/**
 * Broker Data Bridge
 *
 * Retrieves active broker credentials from the vault for use in market data
 * API calls and live strategy execution. Works with ALL connected brokers.
 *
 * This is the single entry point for any module that needs broker API access:
 * - Market Intelligence (real-time quotes, option chain, OI)
 * - Live Strategy Deployment (order placement, position tracking)
 * - Portfolio Sync (holdings, P&L)
 */

import { credentialVault, StoredBrokerAccount } from './credential-vault';
import { getBrokerDeveloperCredentials } from './broker-credentials-store';
import { createClient } from '@/lib/supabase/server';

export interface BrokerApiCredentials {
  brokerName: string;
  accessToken: string;
  apiKey: string;
  clientCode: string;
  feedToken?: string;
  refreshToken?: string;
  /** Whether the credentials appear valid (non-empty token, valid format) */
  isValid: boolean;
  /** Reason if credentials are invalid */
  invalidReason?: string;
}

/**
 * Get the current authenticated user ID, or null if unauthenticated.
 */
async function resolveUserId(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    return user?.id || null;
  } catch {
    return null;
  }
}

/**
 * Retrieves active broker credentials ready for API calls.
 * Prioritizes Angel One if available, then falls back to any connected broker.
 *
 * Returns null if no broker is connected at all or user is unauthenticated.
 * Returns credentials with isValid=false if connected but token is invalid/expired.
 */
export async function getActiveBrokerCredentials(explicitUserId?: string | null): Promise<BrokerApiCredentials | null> {
  const userId = explicitUserId || (await resolveUserId());

  if (userId) {
    const accounts = await credentialVault.getAllAccounts(userId);
    const activeAccounts = accounts.filter(a => a.is_active);
    if (activeAccounts.length > 0) {
      // Prioritize the user's most recently connected or updated active broker account
      activeAccounts.sort((a, b) => {
        const timeA = new Date(a.updated_at || a.created_at || (a.broker_metadata?.connected_at as string) || 0).getTime();
        const timeB = new Date(b.updated_at || b.created_at || (b.broker_metadata?.connected_at as string) || 0).getTime();
        return timeB - timeA;
      });

      // Find the first active account with valid credentials
      for (const acc of activeAccounts) {
        const creds = await extractCredentials(acc);
        if (creds.isValid) return creds;
      }

      // Fallback to the most recent active account
      return extractCredentials(activeAccounts[0]);
    }
  }

  // Strict multi-tenant security: Never fallback to arbitrary accounts across tenants
  return null;
}

/**
 * Get credentials for a specific broker by name.
 */
export async function getBrokerCredentials(brokerName: string): Promise<BrokerApiCredentials | null> {
  const userId = await resolveUserId();
  if (!userId) return null;
  const account = await credentialVault.getAccount(userId, brokerName);

  if (!account || !account.is_active) return null;

  return extractCredentials(account);
}

/**
 * Get all connected brokers with their credentials.
 */
export async function getAllBrokerCredentials(): Promise<BrokerApiCredentials[]> {
  const userId = await resolveUserId();
  if (!userId) return [];
  const accounts = await credentialVault.getAllAccounts(userId);

  const results: BrokerApiCredentials[] = [];
  for (const account of accounts) {
    if (account.is_active) {
      results.push(await extractCredentials(account));
    }
  }
  return results;
}

/**
 * Parse a JWT token to extract payload fields.
 * Works with standard 3-part JWT tokens (header.payload.signature).
 */
function parseJwtPayload(token: string): Record<string, any> | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf8'));
    return payload;
  } catch {
    return null;
  }
}

/**
 * Extract API-ready credentials from a stored account.
 * Handles multiple credential sources:
 * 1. Encrypted credentials in the confirmed vault envelope
 * 2. Legacy plaintext is rejected and requires broker reconnection
 * 3. API key from developer config, env vars, OR embedded in JWT payload
 * 4. Feed tokens from broker_metadata
 */
async function extractCredentials(account: StoredBrokerAccount): Promise<BrokerApiCredentials> {
  const brokerName = account.broker_name.toUpperCase();

  // Get the developer API key from the credentials store (env vars / config file)
  const devCreds = getBrokerDeveloperCredentials(brokerName);

  let accessToken = '';
  let feedToken = '';
  let refreshToken = '';
  let apiKey = devCreds?.apiKey || '';
  let clientCode = account.account_id || '';

  // Source 1: Decrypt only complete encrypted envelopes. A legacy plaintext
  // account is quarantined below and can never become an execution credential.
  const isLegacyPlaintext = Boolean(account.broker_metadata?.legacy_plaintext_access_token);
  let decryptionError = '';
  if (!isLegacyPlaintext) {
    try {
      const decrypted = await credentialVault.decryptCredentials(account);
      accessToken = decrypted.access_token || '';
      refreshToken = decrypted.refresh_token || '';
      if (decrypted.api_key) {
        apiKey = decrypted.api_key;
      }
      if (decrypted.client_code || decrypted.client_id) {
        clientCode = (decrypted.client_code as string) || (decrypted.client_id as string) || clientCode;
      }
    } catch (err) {
      decryptionError = err instanceof Error ? err.message : String(err);
      console.warn(`[BrokerBridge] Decryption failed for ${brokerName}:`, err);
    }
  }

  // Backup for clientCode from broker_metadata if not yet populated
  if (!clientCode && account.broker_metadata?.client_id) {
    clientCode = String(account.broker_metadata.client_id);
  }
  if (!clientCode && account.broker_metadata?.client_code) {
    clientCode = String(account.broker_metadata.client_code);
  }

  // Source 2: Legacy plaintext is intentionally not read. Reconnect is required
  // to encrypt and durably store a fresh credential before any execution.

  // Source 3: Feed token from broker_metadata (Angel One specific)
  if (account.broker_metadata?.feed_token) {
    feedToken = account.broker_metadata.feed_token as string;
  }

  // Source 4: Extract API key and client code from JWT payload
  // Angel One SmartAPI embeds "API-KEY" and "username" in the JWT
  // JWT-extracted key ALWAYS takes priority over developer config (which may be test values)
  if (accessToken && brokerName === 'ANGELONE') {
    const payload = parseJwtPayload(accessToken);
    if (payload) {
      // The API key is embedded in the JWT as "API-KEY" — always use it
      if (payload['API-KEY']) {
        const jwtApiKey = payload['API-KEY'];
        if (apiKey && apiKey !== jwtApiKey) {
          // API key override from JWT - silent in production
        }
        apiKey = jwtApiKey;
      }
      // The client code is embedded as "username"
      if ((!clientCode || clientCode.startsWith('ANG_')) && payload.username) {
        clientCode = payload.username;
      }
    }
  }

  // Validate the credentials. Decryption/legacy failures always fail closed.
  const validation = isLegacyPlaintext || decryptionError
    ? { valid: false, reason: 'Broker credentials must be securely encrypted. Please reconnect your broker.' }
    : validateCredentials(brokerName, accessToken, apiKey);

  return {
    brokerName,
    accessToken,
    apiKey,
    clientCode,
    feedToken,
    refreshToken,
    isValid: validation.valid,
    invalidReason: validation.reason,
  };
}

/**
 * Validate broker credentials before making API calls.
 */
function validateCredentials(
  brokerName: string,
  accessToken: string,
  apiKey: string
): { valid: boolean; reason?: string } {
  const isApiKeyBroker = [
    'DELTA_EXCHANGE',
    'DELTA',
    'BINANCE',
    'BYBIT',
    'COINDCX',
    'KOTAK',
    'KOTAK_NEO',
    'ZERODHA'
  ].includes(brokerName);

  if (!accessToken && !isApiKeyBroker) {
    return { valid: false, reason: 'No access token found. Please reconnect your broker.' };
  }

  if (isApiKeyBroker && !apiKey && !accessToken) {
    return { valid: false, reason: 'No API credentials found. Please reconnect your broker.' };
  }

  // Check for test/placeholder tokens
  if (accessToken && (accessToken.includes('test') || accessToken.includes('placeholder') || accessToken.includes('dummy'))) {
    return { valid: false, reason: 'Test credentials detected. Please connect with real broker credentials.' };
  }

  // Broker-specific validation
  switch (brokerName) {
    case 'ANGELONE':
      // Angel One JWT tokens are typically 200+ characters
      if (accessToken.length < 50) {
        return { valid: false, reason: 'Angel One session token appears invalid (too short). Please reconnect.' };
      }
      // API key is required but can come from JWT
      if (!apiKey) {
        return { valid: false, reason: 'Angel One API key not found. Please reconnect your broker.' };
      }
      break;

    case 'UPSTOX':
      if (accessToken.length < 20) {
        return { valid: false, reason: 'Upstox access token appears invalid. Please reconnect.' };
      }
      break;

    case 'FYERS':
      if (accessToken.length < 20) {
        return { valid: false, reason: 'Fyers access token appears invalid. Please reconnect.' };
      }
      break;

    case 'ZERODHA':
      if (!apiKey && (!accessToken || accessToken.length < 20)) {
        return { valid: false, reason: 'Zerodha API key or access token required. Please reconnect.' };
      }
      break;

    case 'KOTAK_NEO':
    case 'KOTAK':
      if (!apiKey) {
        return { valid: false, reason: 'Kotak Neo Consumer Key required. Please reconnect.' };
      }
      break;
  }

  return { valid: true };
}

/**
 * Check if any broker is currently connected with valid credentials.
 */
export async function hasActiveBroker(): Promise<boolean> {
  const creds = await getActiveBrokerCredentials();
  return creds !== null && creds.isValid;
}

/**
 * Check if any broker is connected (even if credentials are invalid/expired).
 */
export async function hasConnectedBroker(): Promise<boolean> {
  const userId = await resolveUserId();
  if (!userId) return false;
  const accounts = await credentialVault.getAllAccounts(userId);
  return accounts.some(a => a.is_active);
}
