/**
 * Offline Intel proxy authentication/identity tests.
 * Run: npx tsx tests/test_audit_execution_security_intel_proxy.ts
 */
import assert from 'node:assert/strict';

const USER_ID = 'verified-intel-owner';
const SECRET = 'offline-intel-proxy-secret';
let authenticatedUser: { id: string } | null = { id: USER_ID };
let authCalls = 0;

const serverPath = require.resolve('../src/lib/supabase/server');
require.cache[serverPath] = {
  id: serverPath,
  filename: serverPath,
  loaded: true,
  exports: {
    async createClient() {
      authCalls++;
      return { auth: { async getUser() { return { data: { user: authenticatedUser }, error: null }; } } };
    },
  },
} as any;

const requests: Array<{ url: string; init?: RequestInit }> = [];
global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  assert.ok(url.startsWith('https://offline-runner.invalid/api/v1/intel/'), `unexpected URL: ${url}`);
  requests.push({ url, init });
  return new Response(JSON.stringify({ success: true, alerts: [] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}) as typeof fetch;

async function run() {
  process.env.BACKTEST_RUNNER_URL = 'https://offline-runner.invalid';
  process.env.BACKTEST_RUNNER_SECRET = SECRET;
  const route = await import('../src/app/api/intel/route');

  const read = await route.GET(new Request('https://app.invalid/api/intel?endpoint=alerts&user_id=attacker-selected-user&limit=10'));
  assert.equal(read.status, 200);
  const readRequest = requests.at(-1)!;
  const readUrl = new URL(readRequest.url);
  assert.equal(readUrl.searchParams.has('user_id'), false, 'spoofed user_id must not reach runner');
  assert.equal(readUrl.searchParams.get('limit'), '10');
  assert.equal(new Headers(readRequest.init?.headers).get('X-Service-Auth'), SECRET);
  assert.equal(new Headers(readRequest.init?.headers).get('X-User-ID'), USER_ID);

  const patched = await route.PATCH(new Request('https://app.invalid/api/intel?endpoint=alerts/alert-123/read'));
  assert.equal(patched.status, 200);
  const patchRequest = requests.at(-1)!;
  assert.equal(patchRequest.init?.method, 'PATCH');
  assert.equal(patchRequest.url, 'https://offline-runner.invalid/api/v1/intel/alerts/alert-123/read');
  assert.equal(new Headers(patchRequest.init?.headers).get('X-Service-Auth'), SECRET);
  assert.equal(new Headers(patchRequest.init?.headers).get('X-User-ID'), USER_ID);
  assert.equal(patchRequest.init?.body, undefined);

  const authCallsBeforePublic = authCalls;
  const publicResponse = await route.GET(new Request('https://app.invalid/api/intel?endpoint=snapshot&symbol=NIFTY'));
  assert.equal(publicResponse.status, 200);
  assert.equal(authCalls, authCallsBeforePublic, 'public market route should not require a session');
  const publicRequest = requests.at(-1)!;
  assert.equal(new Headers(publicRequest.init?.headers).has('X-Service-Auth'), false);
  assert.equal(new Headers(publicRequest.init?.headers).has('X-User-ID'), false);

  const countBeforeDenied = requests.length;
  authenticatedUser = null;
  const deniedRead = await route.GET(new Request('https://app.invalid/api/intel?endpoint=alerts'));
  assert.equal(deniedRead.status, 401);
  const deniedPatch = await route.PATCH(new Request('https://app.invalid/api/intel?endpoint=alerts/alert-123/read'));
  assert.equal(deniedPatch.status, 401);
  assert.equal(requests.length, countBeforeDenied, 'unauthenticated alerts must not call the runner');

  authenticatedUser = { id: USER_ID };
  delete process.env.BACKTEST_RUNNER_SECRET;
  const unavailable = await route.GET(new Request('https://app.invalid/api/intel?endpoint=alerts'));
  assert.equal(unavailable.status, 502);
  assert.equal(requests.length, countBeforeDenied, 'missing secret must not call the runner');

  console.log('PASS: Intel proxy owner injection, spoof stripping, alert authentication, public snapshot, and fail-closed secret handling');
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
