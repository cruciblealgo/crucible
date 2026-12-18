/**
 * Offline credential-vault security regression tests.
 * Run: npx tsx tests/test_audit_credentials.ts
 * No environment files, credentials, network, or live database/KMS calls.
 */
import assert from 'node:assert/strict';

const DATA_KEY = Buffer.alloc(32, 7);
type Provider = 'aws' | 'gcp' | 'local';
type Row = Record<string, any>;

let sessionUserId = '';
let generatedProvider: Provider = 'aws';
let generatedKeyId = 'offline-key-1';
let generatedKeyCounter = 0;
const decryptMetadata: Array<{ provider: Provider; keyId: string }> = [];
const writes: Array<{ table: string; operation: string; payload: Row }> = [];
const rows: Record<string, Row[]> = {
  broker_accounts: [],
  broker_credentials: [],
  user_broker_keys: [],
};
const writeErrors: Record<string, Error | null> = {};
const updateErrors: Record<string, Error | null> = {};
const updateReturnsNoRows: Record<string, boolean> = {};

function reset(options: {
  userId: string;
  provider?: Provider;
  keyId?: string;
  writeErrors?: Record<string, Error | null>;
  updateErrors?: Record<string, Error | null>;
  updateReturnsNoRows?: Record<string, boolean>;
}) {
  sessionUserId = options.userId;
  generatedProvider = options.provider || 'aws';
  generatedKeyId = options.keyId || 'offline-key-1';
  generatedKeyCounter = 0;
  decryptMetadata.length = 0;
  writes.length = 0;
  for (const table of Object.keys(rows)) {
    rows[table] = [];
    delete writeErrors[table];
    delete updateErrors[table];
    delete updateReturnsNoRows[table];
  }
  Object.assign(writeErrors, options.writeErrors || {});
  Object.assign(updateErrors, options.updateErrors || {});
  Object.assign(updateReturnsNoRows, options.updateReturnsNoRows || {});
}

function matches(row: Row, filters: Row): boolean {
  return Object.entries(filters).every(([column, value]) => row[column] === value);
}

function schemaError(table: string): Error & { code: string } {
  return Object.assign(new Error(`offline ${table} schema unavailable`), { code: '42P01' });
}

function tableQuery(table: string, operation: 'select' | 'upsert' | 'update' | 'delete', payload?: Row) {
  const filters: Row = {};
  const execute = async (): Promise<{ data: any; error: any }> => {
    if (operation === 'select') {
      if (writeErrors[table]?.message.includes('schema unavailable')) {
        return { data: null, error: writeErrors[table] };
      }
      const selected = rows[table].filter(row => matches(row, filters));
      return { data: selected, error: null };
    }

    if (operation === 'delete') {
      const deleted = rows[table].filter(row => matches(row, filters));
      rows[table] = rows[table].filter(row => !matches(row, filters));
      return { data: deleted, error: null };
    }

    if (operation === 'upsert') {
      writes.push({ table, operation, payload: payload || {} });
      if (writeErrors[table]) return { data: null, error: writeErrors[table] };
      const conflictColumns = table === 'user_broker_keys' ? ['user_id'] : ['user_id', 'broker_name'];
      const existing = rows[table].find(row => conflictColumns.every(column => row[column] === payload?.[column]));
      const stored = {
        ...(existing || {}),
        ...(payload || {}),
        id: existing?.id || `${table}-id-${rows[table].length + 1}`,
        created_at: existing?.created_at || '2026-01-01T00:00:00.000Z',
        updated_at: payload?.updated_at || '2026-01-01T00:00:00.000Z',
      };
      if (existing) Object.assign(existing, stored);
      else rows[table].push(stored);
      return { data: [stored], error: null };
    }

    writes.push({ table, operation, payload: payload || {} });
    if (updateErrors[table]) return { data: null, error: updateErrors[table] };
    if (updateReturnsNoRows[table]) return { data: [], error: null };
    const changed = rows[table].filter(row => matches(row, filters));
    for (const row of changed) Object.assign(row, payload);
    return { data: changed, error: null };
  };

  const builder: any = {
    eq(column: string, value: unknown) { filters[column] = value; return builder; },
    order() { return builder; },
    limit() { return builder; },
    lt() { return builder; },
    lte() { return builder; },
    select() { return builder; },
    async single() {
      const result = await execute();
      return { data: Array.isArray(result.data) ? result.data[0] || null : result.data, error: result.error };
    },
    async maybeSingle() {
      const result = await execute();
      return { data: Array.isArray(result.data) ? result.data[0] || null : result.data, error: result.error };
    },
    then(resolve: (value: any) => unknown, reject: (reason: any) => unknown) {
      return execute().then(resolve, reject);
    },
  };
  return builder;
}

const serviceClient = {
  from(table: string) {
    if (!(table in rows)) throw new Error(`Unexpected offline table: ${table}`);
    return {
      select: () => tableQuery(table, 'select'),
      upsert: (payload: Row) => tableQuery(table, 'upsert', payload),
      update: (payload: Row) => tableQuery(table, 'update', payload),
      delete: () => tableQuery(table, 'delete'),
    };
  },
};

const serverClient = {
  auth: {
    async getUser() {
      return { data: { user: sessionUserId ? { id: sessionUserId } : null }, error: null };
    },
  },
};

const servicePath = require.resolve('../src/lib/supabase/service');
require.cache[servicePath] = {
  id: servicePath, filename: servicePath, loaded: true,
  exports: { createServiceClient: () => serviceClient },
} as any;
const serverPath = require.resolve('../src/lib/supabase/server');
require.cache[serverPath] = {
  id: serverPath, filename: serverPath, loaded: true,
  exports: { createClient: async () => serverClient },
} as any;
const kmsPath = require.resolve('../src/lib/kms');
require.cache[kmsPath] = {
  id: kmsPath, filename: kmsPath, loaded: true,
  exports: {
    getKMSProvider() {
      return generatedProvider;
    },
    async generateEncryptedDataKey() {
      generatedKeyCounter++;
      return {
        encryptedKey: `offline-wrapped-key-${generatedKeyCounter}`,
        provider: generatedProvider,
        keyId: generatedKeyId,
      };
    },
    async decryptDataKey(envelope: { provider: Provider; keyId: string }) {
      decryptMetadata.push({ provider: envelope.provider, keyId: envelope.keyId });
      return DATA_KEY;
    },
  },
} as any;
const developerCredentialsPath = require.resolve('../src/lib/broker-credentials-store');
require.cache[developerCredentialsPath] = {
  id: developerCredentialsPath, filename: developerCredentialsPath, loaded: true,
  exports: { getBrokerDeveloperCredentials: () => null },
} as any;

const input = (accountId = 'offline-account') => ({
  broker_name: 'UPSTOX',
  account_id: accountId,
  access_token: 'offline-sensitive-access-token-that-is-long-enough',
  refresh_token: 'offline-sensitive-refresh-token',
  api_key: 'offline-api-key',
});

async function run() {
  const { credentialVault, StoredBrokerAccount } = await import('../src/lib/credential-vault');
  const { encryptCredentials } = await import('../src/lib/credential-crypto');

  // A caller-selected owner cannot bypass session identity verification.
  reset({ userId: '11111111-1111-1111-1111-111111111111' });
  await assert.rejects(
    credentialVault.storeCredentials({ ...input(), user_id: '22222222-2222-2222-2222-222222222222' }),
    /does not match the active user session/i
  );
  assert.equal(writes.length, 0);
  console.log('PASS: credential owner is bound to the authenticated session');

  // Resolved/erroring writes on every table must not become memory-only success.
  reset({
    userId: '33333333-3333-3333-3333-333333333333',
    writeErrors: {
      broker_accounts: new Error('offline primary write rejected'),
      broker_credentials: new Error('offline credential write rejected'),
      user_broker_keys: new Error('offline blob write rejected'),
    },
  });
  await assert.rejects(credentialVault.storeCredentials(input()), /no durable encrypted database write/i);
  assert.deepEqual(await credentialVault.getAllAccounts(sessionUserId), []);
  for (const write of writes) {
    assert.equal(JSON.stringify(write.payload).includes('offline-sensitive-access-token'), false);
    assert.equal(JSON.stringify(write.payload).includes('offline-sensitive-refresh-token'), false);
  }
  console.log('PASS: all failed durable writes fail closed without plaintext or memory success');

  // A previously confirmed cache entry cannot survive a failed reconnect and
  // make the new credentials appear durable.
  reset({ userId: '33333333-3333-3333-3333-333333333333' });
  await credentialVault.storeCredentials(input('prior-cached-account'));
  for (const table of Object.keys(rows)) {
    rows[table] = [];
    writeErrors[table] = new Error(`offline ${table} unavailable during reconnect`);
  }
  await assert.rejects(credentialVault.storeCredentials(input('replacement-account')), /no durable encrypted database write/i);
  assert.deepEqual(await credentialVault.getAllAccounts(sessionUserId), []);
  for (const table of Object.keys(rows)) delete writeErrors[table];
  console.log('PASS: failed reconnect clears prior cached account success');

  // broker_credentials fallback preserves the complete envelope and exact KMS identity.
  reset({
    userId: '44444444-4444-4444-4444-444444444444',
    provider: 'aws',
    keyId: 'arn:offline:key/actual-key-id',
    writeErrors: { broker_accounts: schemaError('broker_accounts') },
  });
  const credentialFallback = await credentialVault.storeCredentials(input('credential-fallback-account'));
  assert.equal(credentialFallback.kms_provider, 'aws');
  assert.equal(credentialFallback.kms_key_id, 'arn:offline:key/actual-key-id');
  assert.ok(credentialFallback.encrypted_secret && credentialFallback.iv && credentialFallback.auth_tag);
  assert.equal(credentialFallback.encrypted_data_key, 'offline-wrapped-key-1');
  const decryptedFallback = await credentialVault.decryptCredentials(credentialFallback);
  assert.equal(decryptedFallback.access_token, input().access_token);
  assert.deepEqual(decryptMetadata.at(-1), { provider: 'aws', keyId: 'arn:offline:key/actual-key-id' });
  const allCredentialFallback = await credentialVault.getAllAccounts(sessionUserId);
  assert.equal(allCredentialFallback.length, 1);
  assert.equal(allCredentialFallback[0].encrypted_data_key, credentialFallback.encrypted_data_key);
  assert.equal(allCredentialFallback[0].kms_key_id, credentialFallback.kms_key_id);
  assert.equal(allCredentialFallback[0].auth_tag, credentialFallback.auth_tag);
  console.log('PASS: broker_credentials fallback round-trips the full envelope and actual KMS metadata');

  // JSON blob fallback also preserves encrypted fields and KMS metadata in reads.
  reset({
    userId: '55555555-5555-5555-5555-555555555555',
    provider: 'gcp',
    keyId: 'offline-gcp-crypto-key',
    writeErrors: {
      broker_accounts: schemaError('broker_accounts'),
      broker_credentials: schemaError('broker_credentials'),
    },
  });
  const blobFallback = await credentialVault.storeCredentials(input('blob-fallback-account'));
  assert.equal(blobFallback.kms_provider, 'gcp');
  assert.equal(blobFallback.kms_key_id, 'offline-gcp-crypto-key');
  const allBlobFallback = await credentialVault.getAllAccounts(sessionUserId);
  assert.equal(allBlobFallback.length, 1);
  assert.equal(allBlobFallback[0].encrypted_secret, blobFallback.encrypted_secret);
  assert.equal(allBlobFallback[0].encrypted_data_key, blobFallback.encrypted_data_key);
  assert.equal(allBlobFallback[0].kms_provider, 'gcp');
  assert.equal((await credentialVault.decryptCredentials(allBlobFallback[0])).access_token, input().access_token);
  assert.equal(JSON.stringify(rows.user_broker_keys).includes(input().access_token!), false);
  console.log('PASS: user_broker_keys fallback retains the encrypted envelope without plaintext');

  // Missing fields and plaintext legacy rows never turn account_id into a token.
  const missingEnvelope = {
    ...blobFallback,
    account_id: 'must-never-be-an-access-token',
    encrypted_secret: '',
    encrypted_data_key: '',
    kms_provider: null,
    kms_key_id: null,
  } as StoredBrokerAccount;
  await assert.rejects(credentialVault.decryptCredentials(missingEnvelope), /envelope is incomplete/i);
  await assert.rejects(
    credentialVault.decryptCredentials({
      ...blobFallback,
      broker_metadata: { legacy_plaintext_access_token: true },
    }),
    /legacy plaintext.*disabled.*reconnect/i
  );
  const { getActiveBrokerCredentials } = await import('../src/lib/broker-data-bridge');
  const originalGetAll = credentialVault.getAllAccounts;
  credentialVault.getAllAccounts = async () => [{
    ...missingEnvelope,
    broker_metadata: { legacy_plaintext_access_token: true },
  }];
  try {
    const legacyExecutionCredentials = await getActiveBrokerCredentials(sessionUserId);
    assert.equal(legacyExecutionCredentials?.isValid, false);
    assert.equal(legacyExecutionCredentials?.accessToken, '');
    assert.notEqual(legacyExecutionCredentials?.accessToken, missingEnvelope.account_id);
    assert.match(legacyExecutionCredentials?.invalidReason || '', /reconnect/i);
  } finally {
    credentialVault.getAllAccounts = originalGetAll;
  }
  assert.equal(await credentialVault.getAnyActiveAccount(), null);
  console.log('PASS: no account-ID token, plaintext execution, or cross-user account fallback');

  // Existing encrypted rows without explicit metadata used the historical local KMS.
  generatedProvider = 'local';
  generatedKeyId = 'local-master-key';
  const legacyEncrypted = await encryptCredentials(
    { access_token: input().access_token },
    { encryptedKey: 'legacy-local-wrapped-key', provider: 'local', keyId: 'local-master-key' }
  );
  const legacyAccount = (credentialVault as any).mapToStoredAccount({
    id: 'legacy-encrypted-row', user_id: sessionUserId, broker_name: 'UPSTOX', account_id: 'legacy-account',
    encrypted_secret: legacyEncrypted.encrypted, iv: legacyEncrypted.iv, auth_tag: legacyEncrypted.authTag,
    encrypted_data_key: 'legacy-local-wrapped-key', is_active: true,
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
  });
  assert.equal((await credentialVault.decryptCredentials(legacyAccount)).access_token, input().access_token);
  assert.deepEqual(decryptMetadata.at(-1), { provider: 'local', keyId: 'local-master-key' });
  await assert.rejects(
    credentialVault.decryptCredentials({ ...legacyAccount, kms_provider: 'aws', kms_key_id: 'offline-different-provider' }),
    /KMS provider mismatch.*aws.*local/i
  );
  await assert.rejects(
    credentialVault.decryptCredentials({ ...legacyAccount, kms_provider: null, kms_key_id: 'partial-metadata-key' }),
    /KMS metadata is incomplete/i
  );
  console.log('PASS: legacy local envelopes work; mismatched/partial KMS identities fail closed');

  // A real DB error during refresh propagates and does not mutate cached credentials.
  reset({ userId: '66666666-6666-6666-6666-666666666666', provider: 'local', keyId: 'local-master-key' });
  const refreshAccount = await credentialVault.storeCredentials({
    ...input('refresh-account'),
    broker_metadata: {
      access_token: 'metadata-must-never-store-plaintext',
      nested: { apiSecret: 'nested-secret-must-not-be-written', safe: true },
      safe_field: 'retained',
    },
  });
  assert.equal(refreshAccount.broker_metadata.access_token, undefined);
  assert.equal((refreshAccount.broker_metadata.nested as Row).apiSecret, undefined);
  assert.equal(refreshAccount.broker_metadata.safe_field, 'retained');
  assert.equal(JSON.stringify(rows.broker_accounts).includes('metadata-must-never-store-plaintext'), false);
  assert.equal(JSON.stringify(rows.broker_accounts).includes('nested-secret-must-not-be-written'), false);
  const originalEnvelope = {
    encrypted_secret: refreshAccount.encrypted_secret,
    iv: refreshAccount.iv,
    auth_tag: refreshAccount.auth_tag,
    encrypted_data_key: refreshAccount.encrypted_data_key,
  };
  updateErrors.broker_accounts = new Error('offline refresh update rejected');
  await assert.rejects(
    credentialVault.updateAccessToken(sessionUserId, 'UPSTOX', 'offline-new-access-token-that-is-long-enough', new Date('2027-01-01T00:00:00Z')),
    /failed to persist refreshed broker token.*update rejected/i
  );
  const afterFailedRefresh = (await credentialVault.getAccount(sessionUserId, 'UPSTOX'))!;
  assert.deepEqual({
    encrypted_secret: afterFailedRefresh.encrypted_secret,
    iv: afterFailedRefresh.iv,
    auth_tag: afterFailedRefresh.auth_tag,
    encrypted_data_key: afterFailedRefresh.encrypted_data_key,
  }, originalEnvelope);
  assert.equal((await credentialVault.decryptCredentials(afterFailedRefresh)).access_token, input().access_token);
  delete updateErrors.broker_accounts;

  // Error-free but zero-row updates are also failures, not refresh success.
  updateReturnsNoRows.broker_accounts = true;
  updateReturnsNoRows.broker_credentials = true;
  await assert.rejects(
    credentialVault.updateAccessToken(sessionUserId, 'UPSTOX', 'offline-new-access-token-that-is-long-enough', new Date('2027-01-01T00:00:00Z')),
    /no durable.*row.*updated/i
  );
  delete updateReturnsNoRows.broker_accounts;
  delete updateReturnsNoRows.broker_credentials;
  console.log('PASS: refresh DB errors and zero-row updates propagate without cache success');

  // A confirmed refresh writes and caches every new envelope/KMS field.
  await credentialVault.updateAccessToken(
    sessionUserId,
    'UPSTOX',
    'offline-new-access-token-that-is-long-enough',
    new Date('2027-01-01T00:00:00Z'),
    'offline-new-refresh-token'
  );
  const afterRefresh = (await credentialVault.getAccount(sessionUserId, 'UPSTOX'))!;
  assert.equal(afterRefresh.iv === originalEnvelope.iv, false);
  assert.equal(afterRefresh.auth_tag === originalEnvelope.auth_tag, false);
  assert.equal(afterRefresh.encrypted_data_key, 'offline-wrapped-key-4');
  assert.equal(afterRefresh.kms_provider, 'local');
  assert.equal(afterRefresh.kms_key_id, 'local-master-key');
  assert.equal(afterRefresh.token_expiry, '2027-01-01T00:00:00.000Z');
  const refreshedCredentials = await credentialVault.decryptCredentials(afterRefresh);
  assert.equal(refreshedCredentials.access_token, 'offline-new-access-token-that-is-long-enough');
  assert.equal(refreshedCredentials.refresh_token, 'offline-new-refresh-token');
  assert.equal(refreshedCredentials.api_key, input().api_key);
  console.log('PASS: confirmed refresh synchronizes the complete encrypted envelope and retains other credentials');

  // broker_credentials refresh uses the real legacy schema plus only the new
  // encrypted/KMS columns; token_expiry and updated_at must not invalidate it.
  reset({
    userId: '77777777-7777-7777-7777-777777777777',
    provider: 'aws',
    keyId: 'offline-refresh-fallback-key',
    writeErrors: { broker_accounts: schemaError('broker_accounts') },
  });
  const refreshFallback = await credentialVault.storeCredentials(input('refresh-fallback-account'));
  const fallbackExpiry = new Date('2027-02-01T00:00:00Z');
  await credentialVault.updateAccessToken(
    sessionUserId, 'UPSTOX', 'offline-fallback-refreshed-token', fallbackExpiry
  );
  const fallbackRefreshWrite = writes.findLast(
    write => write.table === 'broker_credentials' && write.operation === 'update'
  )!;
  assert.ok(fallbackRefreshWrite);
  assert.equal(fallbackRefreshWrite.payload.token_expiry, undefined);
  assert.equal(fallbackRefreshWrite.payload.updated_at, undefined);
  assert.equal(fallbackRefreshWrite.payload.kms_provider, 'aws');
  assert.equal(fallbackRefreshWrite.payload.kms_key_id, 'offline-refresh-fallback-key');
  const fallbackAfterRefresh = (await credentialVault.getAccount(sessionUserId, 'UPSTOX'))!;
  assert.equal(fallbackAfterRefresh.token_expiry, refreshFallback.token_expiry);
  assert.notEqual(fallbackAfterRefresh.encrypted_data_key, refreshFallback.encrypted_data_key);
  assert.ok(fallbackAfterRefresh.encrypted_data_key);
  assert.equal((await credentialVault.decryptCredentials(fallbackAfterRefresh)).access_token, 'offline-fallback-refreshed-token');

  // A refresh error in the fallback table must propagate rather than trying a
  // cross-store update or reporting success from the in-memory envelope.
  reset({
    userId: '88888888-8888-8888-8888-888888888888',
    writeErrors: { broker_accounts: schemaError('broker_accounts') },
  });
  await credentialVault.storeCredentials(input('refresh-failure-fallback-account'));
  updateErrors.broker_credentials = new Error('offline fallback refresh rejected');
  await assert.rejects(
    credentialVault.updateAccessToken(sessionUserId, 'UPSTOX', 'offline-rejected-refreshed-token', new Date('2027-03-01T00:00:00Z')),
    /failed to persist refreshed broker token.*fallback refresh rejected/i
  );
  delete updateErrors.broker_credentials;
  console.log('PASS: schema-compatible fallback refresh and fallback error propagation');

  // JSON fallback rows retain a refreshed expiry inside their encrypted-entry
  // envelope (expiry is scheduling metadata, not a plaintext credential).
  reset({
    userId: '99999999-9999-9999-9999-999999999999',
    writeErrors: {
      broker_accounts: schemaError('broker_accounts'),
      broker_credentials: schemaError('broker_credentials'),
    },
  });
  await credentialVault.storeCredentials(input('blob-refresh-account'));
  const blobExpiry = new Date('2027-04-01T00:00:00Z');
  await credentialVault.updateAccessToken(sessionUserId, 'UPSTOX', 'offline-blob-refreshed-token', blobExpiry);
  const blobAfterRefresh = (await credentialVault.getAccount(sessionUserId, 'UPSTOX'))!;
  assert.equal(blobAfterRefresh.token_expiry, blobExpiry.toISOString());
  assert.equal((await credentialVault.decryptCredentials(blobAfterRefresh)).access_token, 'offline-blob-refreshed-token');
  assert.equal(JSON.parse(rows.user_broker_keys[0].access_token).UPSTOX.token_expiry, blobExpiry.toISOString());
  console.log('PASS: JSON fallback refresh persists expiry and complete encrypted fields');

  // Deactivation may remove plaintext credentials but must never rewrite a
  // remaining plaintext entry into a new JSON value.
  rows.user_broker_keys = [{
    id: 'legacy-json-row', user_id: sessionUserId, broker_name: 'UPSTOX', client_id: 'legacy-client',
    access_token: JSON.stringify({
      UPSTOX: { client_id: 'legacy-client', access_token: 'legacy-plaintext-secret', connected_at: '2026-01-01' },
      DHAN: { client_id: 'other-legacy-client', access_token: 'other-plaintext-secret', connected_at: '2026-01-01' },
    }),
  }];
  writes.length = 0;
  const legacyBlobBeforeDeactivate = rows.user_broker_keys[0].access_token;
  await credentialVault.deactivateAccount(sessionUserId, 'UPSTOX');
  assert.equal(writes.some(write => write.table === 'user_broker_keys'), false);
  if (rows.user_broker_keys.length > 0) {
    assert.equal(rows.user_broker_keys[0].access_token, legacyBlobBeforeDeactivate);
    assert.equal(rows.user_broker_keys[0].access_token.includes('other-plaintext-secret'), true);
  }
  console.log('PASS: plaintext JSON entries are never rewritten during deactivation');

  console.log('All offline credential security tests passed.');
}

void run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
