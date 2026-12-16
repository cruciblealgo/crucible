/**
 * Offline developer-credential regression tests.
 * Run: npx tsx tests/test_audit_developer_credentials.ts
 * No environment files, real credentials, network, or live services.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const submittedSecret = 'offline-submitted-secret-must-not-be-read';
let requestBodyReads = 0;
let authChecks = 0;
const request = {
  url: 'http://local/api/broker/developer-config?broker=UPSTOX',
  async json() {
    requestBodyReads += 1;
    return { broker: 'UPSTOX', apiKey: submittedSecret, apiSecret: submittedSecret };
  },
};

const supabasePath = require.resolve('../src/lib/supabase/server');
require.cache[supabasePath] = {
  id: supabasePath, filename: supabasePath, loaded: true,
  exports: {
    createClient: async () => ({
      auth: {
        async getUser() {
          authChecks += 1;
          return { data: { user: { email: 'contact@cruciblealgo.com' } }, error: null };
        },
      },
    }),
  },
} as any;

// Load modules before installing the filesystem guard so loader I/O is not tested.
const storeSource = fs.readFileSync('src/lib/broker-credentials-store.ts', 'utf8');
const store = require('../src/lib/broker-credentials-store') as typeof import('../src/lib/broker-credentials-store');
const route = require('../src/app/api/broker/developer-config/route') as typeof import('../src/app/api/broker/developer-config/route');

const fileOperations: string[] = [];
const fsModule = fs as any;
const originalExistsSync = fsModule.existsSync;
fsModule.existsSync = (target: fs.PathLike) => {
  if (String(target).includes('broker-developer-keys.json')) {
    fileOperations.push('existsSync');
    throw new Error('Offline legacy credential file access blocked');
  }
  return originalExistsSync(target);
};
fsModule.readFileSync = () => {
  fileOperations.push('readFileSync');
  throw new Error('Offline filesystem reads by credential code are blocked');
};
for (const operation of [
  'writeFileSync', 'mkdirSync', 'appendFileSync', 'openSync', 'unlinkSync', 'rmSync', 'renameSync',
]) {
  fsModule[operation] = () => {
    fileOperations.push(operation);
    throw new Error(`Offline filesystem access blocked: ${operation}`);
  };
}
fsModule.promises = new Proxy({}, {
  get(_target, property: string) {
    return async () => {
      fileOperations.push(`promises.${property}`);
      throw new Error(`Offline filesystem access blocked: promises.${property}`);
    };
  },
});

async function run() {
  assert.equal(store.getBrokerDeveloperCredentials('UPSTOX'), null);
  process.env.UPSTOX_CLIENT_ID = 'offline-environment-key';
  process.env.UPSTOX_CLIENT_SECRET = 'offline-environment-secret';
  assert.deepEqual(store.getBrokerDeveloperCredentials('upstox'), {
    apiKey: 'offline-environment-key',
    apiSecret: 'offline-environment-secret',
  });
  process.env.SHOONYA_VENDOR_CODE = 'OFFLINE_VENDOR';
  process.env.SHOONYA_API_KEY = 'offline-shoonya-key';
  process.env.SHOONYA_IMEI = 'offline-shoonya-imei';
  assert.deepEqual(store.getBrokerDeveloperCredentials('SHOONYA'), {
    apiKey: 'offline-shoonya-key', vendorCode: 'OFFLINE_VENDOR', imei: 'offline-shoonya-imei',
  });
  process.env.ZERODHA_API_KEY = 'crucible_placeholder';
  assert.equal(store.getBrokerDeveloperCredentials('ZERODHA'), null);
  console.log('PASS: environment-only lookup preserves credential API shapes');

  const configuredResponse = await route.GET(request as any);
  const configuredPayload = await configuredResponse.json();
  assert.equal(configuredResponse.status, 200);
  assert.equal(configuredPayload.configured, true);
  assert.equal(configuredPayload.source, 'environment');
  const serializedConfigured = JSON.stringify(configuredPayload);
  assert.equal(serializedConfigured.includes('offline-environment-key'), false);
  assert.equal(serializedConfigured.includes('offline-environment-secret'), false);
  assert.equal('apiKey' in configuredPayload, false);

  delete process.env.UPSTOX_CLIENT_ID;
  const missingResponse = await route.GET(request as any);
  const missingPayload = await missingResponse.json();
  assert.equal(missingResponse.status, 200);
  assert.equal(missingPayload.configured, false);
  assert.equal(JSON.stringify(missingPayload).includes(submittedSecret), false);
  assert.equal(missingPayload.success, undefined);
  console.log('PASS: GET exposes only non-secret environment presence');

  for (const handler of [route.POST, route.DELETE]) {
    const response = await handler(request as any);
    const payload = await response.json();
    assert.equal(response.status, 501);
    assert.equal(payload.success, false);
    assert.match(payload.error, /environment-only.*Browser updates are disabled/i);
    assert.equal(JSON.stringify(payload).includes(submittedSecret), false);
  }
  assert.equal(requestBodyReads, 0);
  assert.equal(authChecks, 2, 'disabled mutations must not depend on auth success');
  assert.deepEqual(fileOperations, [], 'credential code must never touch the filesystem');
  assert.equal(process.env.UPSTOX_CLIENT_ID, undefined);

  assert.doesNotMatch(storeSource, /readFileSync|writeFileSync|broker-developer-keys\.json/);
  assert.doesNotMatch(storeSource, /(?:delete\s+process\.env|process\.env\.[A-Z_]+\s*=)/);
  console.log('PASS: mutations fail explicitly without body reads, file writes, or env changes');
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
