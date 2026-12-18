import assert from 'node:assert/strict';

/**
 * Charles Schwab OAuth refresh-token rotation.
 *
 * These tests exercise the real token manager against a stubbed HTTP layer and
 * a stubbed encrypted vault so the refresh contract is verified end to end:
 * a rotated access token, a rotated refresh token, and the 7-day refresh
 * expiry are all persisted back into the vault.
 */

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

// ── Stubbed credential vault ────────────────────────────────────────────────
const vaultUpdates: Array<{
  userId: string;
  brokerName: string;
  accessToken: string;
  expiry: Date;
  refreshToken?: string;
  options?: { refreshTokenExpiry?: Date };
}> = [];
const refreshSuccesses: string[] = [];
const refreshFailures: string[] = [];

let storedAccount: any = {
  user_id: 'user-schwab-1',
  broker_name: 'SCHWAB',
  is_active: true,
  token_expiry: new Date(Date.now() - 60_000).toISOString(),
  broker_metadata: {
    account_hash: 'encrypted-account-hash',
    account_number: '****1234',
    refresh_token_expires_at: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
  },
};

const vaultStub = {
  getAccount: async () => storedAccount,
  getAccountsNeedingRefresh: async () => [storedAccount],
  decryptCredentials: async () => ({
    access_token: 'old-access-token',
    refresh_token: 'old-refresh-token',
    client_id: 'client-123',
    client_secret: 'secret-456',
  }),
  updateAccessToken: async (
    userId: string,
    brokerName: string,
    accessToken: string,
    expiry: Date,
    refreshToken?: string,
    options?: { refreshTokenExpiry?: Date },
  ) => {
    vaultUpdates.push({ userId, brokerName, accessToken, expiry, refreshToken, options });
    return true;
  },
  recordRefreshSuccess: async (_userId: string, brokerName: string) => {
    refreshSuccesses.push(brokerName);
  },
  recordRefreshFailure: async (_userId: string, brokerName: string) => {
    refreshFailures.push(brokerName);
  },
};

cacheModule('../src/lib/credential-vault.ts', {
  credentialVault: vaultStub,
});
cacheModule('../src/lib/secure-logger.ts', {
  secureLog: { info: () => undefined, warn: () => undefined, error: () => undefined },
});

// ── Stubbed fetch ───────────────────────────────────────────────────────────
const originalFetch = globalThis.fetch;
type FetchCall = { url: string; init?: RequestInit };
const fetchCalls: FetchCall[] = [];
let nextResponse: () => Response = () => new Response('{}', { status: 500 });

globalThis.fetch = (async (url: any, init?: RequestInit) => {
  fetchCalls.push({ url: String(url), init });
  return nextResponse();
}) as any;

const { brokerTokenManager } = require('../src/lib/broker-token-manager.ts');

function reset() {
  vaultUpdates.length = 0;
  refreshSuccesses.length = 0;
  refreshFailures.length = 0;
  fetchCalls.length = 0;
  storedAccount = {
    user_id: 'user-schwab-1',
    broker_name: 'SCHWAB',
    is_active: true,
    token_expiry: new Date(Date.now() - 60_000).toISOString(),
    broker_metadata: {
      account_hash: 'encrypted-account-hash',
      account_number: '****1234',
      refresh_token_expires_at: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
    },
  };
}

void (async () => {
  try {
    // ── Rotating refresh persists the new access + refresh token ────────────
    reset();
    nextResponse = () => new Response(JSON.stringify({
      access_token: 'new-access-token',
      refresh_token: 'rotated-refresh-token',
      expires_in: 1800,
      refresh_token_expires_in: 604800,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });

    const refreshed = await brokerTokenManager.refreshToken('user-schwab-1', 'SCHWAB');
    assert.equal(refreshed.success, true, 'a successful Schwab refresh must report success');
    assert.equal(refreshed.accessToken, 'new-access-token');
    assert.equal(refreshed.refreshToken, 'rotated-refresh-token');

    assert.equal(fetchCalls.length, 1);
    const call = fetchCalls[0];
    assert.equal(call.url, 'https://api.schwabapi.com/v1/oauth/token');
    assert.equal((call.init as any).method, 'POST');

    const headers = (call.init as any).headers as Record<string, string>;
    assert.equal(headers.Authorization, `Basic ${Buffer.from('client-123:secret-456').toString('base64')}`);
    const body = new URLSearchParams(String((call.init as any).body));
    assert.equal(body.get('grant_type'), 'refresh_token');
    assert.equal(body.get('refresh_token'), 'old-refresh-token');

    assert.equal(vaultUpdates.length, 1, 'the rotated token must be persisted back into the vault');
    const persisted = vaultUpdates[0];
    assert.equal(persisted.userId, 'user-schwab-1');
    assert.equal(persisted.brokerName, 'SCHWAB');
    assert.equal(persisted.accessToken, 'new-access-token');
    assert.equal(persisted.refreshToken, 'rotated-refresh-token');
    assert.ok(persisted.options?.refreshTokenExpiry instanceof Date);
    const refreshExpiry = persisted.options!.refreshTokenExpiry!;
    const refreshTtlDays = (refreshExpiry.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    assert.ok(refreshTtlDays > 6.9 && refreshTtlDays <= 7, `refresh token expiry must be 7 days, got ${refreshTtlDays}`);
    assert.ok(persisted.expiry.getTime() > Date.now() + 29 * 60 * 1000, 'access token expiry must be 30 minutes');
    assert.ok(persisted.expiry.getTime() <= Date.now() + 31 * 60 * 1000, 'access token expiry must be 30 minutes');
    assert.deepEqual(refreshSuccesses, ['SCHWAB']);

    // ── A still-valid token is not refreshed ───────────────────────────────
    reset();
    storedAccount.token_expiry = new Date(Date.now() + 20 * 60 * 1000).toISOString();
    const fresh = await brokerTokenManager.ensureFreshToken('user-schwab-1', 'SCHWAB');
    assert.equal(fresh.success, true);
    assert.equal(fetchCalls.length, 0, 'a token with more than two minutes left must not be refreshed');
    assert.equal(vaultUpdates.length, 0);

    // ── A token inside the two-minute window is refreshed ──────────────────
    reset();
    storedAccount.token_expiry = new Date(Date.now() + 60 * 1000).toISOString();
    nextResponse = () => new Response(JSON.stringify({
      access_token: 'window-access-token',
      refresh_token: 'window-refresh-token',
      expires_in: 1800,
      refresh_token_expires_in: 604800,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    const windowRefresh = await brokerTokenManager.ensureFreshToken('user-schwab-1', 'SCHWAB');
    assert.equal(windowRefresh.success, true);
    assert.equal(fetchCalls.length, 1, 'a token inside the two-minute window must be refreshed');
    assert.equal(vaultUpdates[0].accessToken, 'window-access-token');
    assert.equal(vaultUpdates[0].refreshToken, 'window-refresh-token');

    // ── An expired refresh token fails closed without a network call ───────
    reset();
    storedAccount.broker_metadata.refresh_token_expires_at = new Date(Date.now() - 1000).toISOString();
    const expiredRefresh = await brokerTokenManager.refreshToken('user-schwab-1', 'SCHWAB');
    assert.equal(expiredRefresh.success, false);
    assert.match(String(expiredRefresh.error), /refresh token expired/i);
    assert.equal(fetchCalls.length, 0, 'an expired refresh token must not hit Schwab');
    assert.equal(vaultUpdates.length, 0);
    assert.deepEqual(refreshFailures, ['SCHWAB']);

    // ── A rejected refresh fails closed and is recorded ────────────────────
    reset();
    nextResponse = () => new Response(JSON.stringify({
      error: 'invalid_grant',
      error_description: 'refresh token is invalid',
    }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    const rejected = await brokerTokenManager.refreshToken('user-schwab-1', 'SCHWAB');
    assert.equal(rejected.success, false);
    assert.match(String(rejected.error), /refresh token is invalid/i);
    assert.equal(vaultUpdates.length, 0, 'a rejected refresh must not overwrite the stored token');
    assert.deepEqual(refreshFailures, ['SCHWAB']);

    console.log('PASS: Schwab refresh-token rotation persists the rotated access/refresh token and the 7-day refresh expiry.');
  } finally {
    globalThis.fetch = originalFetch;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
