import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { encryptCredentials, decryptCredentials, EncryptedPayload, BrokerCredentials } from './credential-crypto';
export type { BrokerCredentials } from './credential-crypto';
import { EncryptedDataKey, generateEncryptedDataKey, KMSProvider } from './kms';

function extractJwtExpiry(token?: string | null): string | null {
  if (!token || typeof token !== 'string') return null;
  try {
    const parts = token.split('.');
    if (parts.length === 3) {
      const payloadBase64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const payloadJson = Buffer.from(payloadBase64, 'base64').toString('utf8');
      const payload = JSON.parse(payloadJson);
      if (typeof payload.exp === 'number') {
        return new Date(payload.exp * 1000).toISOString();
      }
    }
  } catch {}
  return null;
}

function resolveAccountExpiry(
  explicitExpiry: string | null | undefined,
  accessToken: string | null | undefined,
  brokerName: string,
  connectedAt: string | null | undefined
): string | null {
  if (explicitExpiry) return explicitExpiry;
  const jwtExp = extractJwtExpiry(accessToken);
  if (jwtExp) return jwtExp;

  const bUpper = (brokerName || '').toUpperCase();
  const isIndian = [
    'DHAN', 'ANGELONE', 'ANGEL_ONE', 'UPSTOX', 'ZERODHA',
    'KOTAK_NEO', 'KOTAK', 'FYERS', 'SHOONYA', 'GROWW', 'ICICI_DIRECT',
  ].includes(bUpper);

  if (isIndian && connectedAt) {
    const connTime = new Date(connectedAt).getTime();
    if (!isNaN(connTime)) {
      return new Date(connTime + 24 * 60 * 60 * 1000).toISOString();
    }
  }
  return null;
}

export interface StoredBrokerAccount {
  id: string;
  user_id: string;
  broker_name: string;
  account_id: string;
  encrypted_secret: string;
  iv: string;
  auth_tag: string;
  encrypted_data_key: string;
  kms_provider: KMSProvider | null;
  kms_key_id: string | null;
  token_expiry: string | null;
  is_active: boolean;
  broker_metadata: Record<string, unknown>;
  refresh_failure_count: number;
  last_refresh_attempt: string | null;
  created_at: string;
  updated_at: string;
}

export interface BrokerAccountInput {
  broker_name: string;
  account_id: string;
  api_key?: string;
  api_secret?: string;
  totp_secret?: string;
  pin?: string;
  access_token?: string;
  refresh_token?: string;
  client_id?: string;
  client_secret?: string;
  mpin?: string;
  password?: string;
  imei?: string;
  vendor_code?: string;
  user_id?: string;
  token_expiry?: Date;
  broker_metadata?: Record<string, unknown>;
  client_code?: string;
  consumer_key?: string;
  consumer_secret?: string;
  mobile_number?: string;
}

interface BrokerKeyEntry {
  client_id: string;
  access_token: string;
  connected_at: string;
  encrypted?: boolean;
  iv?: string;
  auth_tag?: string;
  encrypted_data_key?: string;
  kms_provider?: KMSProvider;
  kms_key_id?: string;
  token_expiry?: string | null;
}

// This cache may only contain accounts whose durable encrypted write was confirmed.
const inMemoryVault = new Map<string, StoredBrokerAccount>();

function parseBrokerKeyMap(raw: string): Record<string, BrokerKeyEntry> {
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid broker key map');
  }
  return parsed as Record<string, BrokerKeyEntry>;
}

/** Never carry legacy plaintext entries forward into a new JSON-blob write. */
function encryptedBrokerEntriesOnly(entries: Record<string, BrokerKeyEntry>): Record<string, BrokerKeyEntry> {
  const encryptedEntries: Record<string, BrokerKeyEntry> = {};
  for (const [brokerName, entry] of Object.entries(entries)) {
    if (
      entry?.encrypted === true && entry.access_token && entry.iv && entry.auth_tag &&
      entry.encrypted_data_key
    ) {
      encryptedEntries[brokerName] = {
        client_id: entry.client_id || '',
        access_token: entry.access_token,
        connected_at: entry.connected_at || new Date().toISOString(),
        encrypted: true,
        iv: entry.iv,
        auth_tag: entry.auth_tag,
        encrypted_data_key: entry.encrypted_data_key,
        // Only wholly pre-metadata entries used the historical local KMS.
        kms_provider: entry.kms_provider || (entry.kms_key_id ? undefined : 'local'),
        kms_key_id: entry.kms_key_id || (entry.kms_provider ? undefined : 'local-master-key'),
        token_expiry: entry.token_expiry || null,
      };
    }
  }
  return encryptedEntries;
}

function isSchemaUnavailableError(error: any): boolean {
  const code = String(error?.code || '');
  if (['42P01', '42703', 'PGRST204', 'PGRST205'].includes(code)) return true;
  const message = String(error?.message || error || '');
  return /relation .* does not exist|could not find the table|could not find the .* column|schema cache/i.test(message);
}

const PLAINTEXT_METADATA_KEYS = new Set([
  'access_token', 'refresh_token', 'feed_token', 'raw_access_token', 'legacy_plaintext_access_token',
  'api_key', 'apikey', 'api_secret', 'apisecret', 'client_secret', 'clientsecret',
  'consumer_secret', 'consumersecret', 'totp_secret', 'password', 'passcode', 'pin', 'mpin',
  'private_key', 'privatekey', 'secret', 'secret_id',
]);

/** Arbitrary broker metadata is not an alternate plaintext credential store. */
function sanitizeBrokerMetadata(value: unknown, seen = new WeakSet<object>()): unknown {
  if (Array.isArray(value)) return value.map(item => sanitizeBrokerMetadata(item, seen));
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return undefined;
  seen.add(value);
  const sanitized: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (PLAINTEXT_METADATA_KEYS.has(key.toLowerCase().replace(/[\s-]/g, '_'))) continue;
    const clean = sanitizeBrokerMetadata(item, seen);
    if (clean !== undefined) sanitized[key] = clean;
  }
  return sanitized;
}

export class CredentialVault {
  private async getDb() {
    try {
      return createServiceClient();
    } catch {
      return await createClient();
    }
  }

  private resolveValidUserId(userId?: string): string {
    if (!userId || userId === 'anonymous' || !userId.includes('-')) {
      throw new Error('Crucible authentication required: Valid user session required to access or store credentials.');
    }
    return userId;
  }

  async storeCredentials(input: BrokerAccountInput): Promise<StoredBrokerAccount> {
    // A service-role DB client does not authenticate the caller. Always bind the
    // supplied ID to the independently verified session before writing secrets.
    const sessionUserId = this.resolveValidUserId(await this.getCurrentUserId());
    if (input.user_id && input.user_id !== sessionUserId) {
      throw new Error('Crucible authentication required: Credential owner does not match the active user session.');
    }
    const validUserId = sessionUserId;

    const creds: BrokerCredentials = {
      api_key: input.api_key,
      api_secret: input.api_secret,
      totp_secret: input.totp_secret,
      pin: input.pin,
      access_token: input.access_token,
      refresh_token: input.refresh_token,
      client_id: input.client_id,
      client_secret: input.client_secret,
      mpin: input.mpin,
      password: input.password,
      imei: input.imei,
      vendor_code: input.vendor_code,
      user_id: validUserId,
      client_code: input.client_code,
      consumer_key: input.consumer_key,
      consumer_secret: input.consumer_secret,
      mobile_number: input.mobile_number,
    };

    const encryptedDataKey = await generateEncryptedDataKey();
    const encrypted = await encryptCredentials(creds, encryptedDataKey);
    const now = new Date().toISOString();
    const expiryIso = input.token_expiry?.toISOString() || null;
    const brokerName = input.broker_name.toUpperCase();
    const cacheKey = `${validUserId}:${brokerName}`;
    const brokerMetadata = {
      ...(sanitizeBrokerMetadata(input.broker_metadata || {}) as Record<string, unknown>),
      kms_provider: encryptedDataKey.provider,
      kms_key_id: encryptedDataKey.keyId,
    };

    const accountObj: StoredBrokerAccount = {
      id: `acc_${input.broker_name.toLowerCase()}_${validUserId.slice(0, 8)}`,
      user_id: validUserId,
      broker_name: brokerName,
      account_id: input.account_id,
      encrypted_secret: encrypted.encrypted,
      iv: encrypted.iv,
      auth_tag: encrypted.authTag,
      encrypted_data_key: encryptedDataKey.encryptedKey,
      kms_provider: encryptedDataKey.provider,
      kms_key_id: encryptedDataKey.keyId,
      token_expiry: expiryIso,
      is_active: true,
      broker_metadata: brokerMetadata,
      refresh_failure_count: 0,
      last_refresh_attempt: null,
      created_at: now,
      updated_at: now,
    };

    // Prefer the canonical table. A returned row is required: a resolved
    // Supabase mutation without a row is not confirmation of durable storage.
    try {
      const sb = await this.getDb();
      const { data, error } = await sb
        .from('broker_accounts')
        .upsert({
          user_id: validUserId,
          broker_name: brokerName,
          account_id: input.account_id,
          encrypted_secret: encrypted.encrypted,
          iv: encrypted.iv,
          auth_tag: encrypted.authTag,
          encrypted_data_key: encryptedDataKey.encryptedKey,
          kms_provider: encryptedDataKey.provider,
          kms_key_id: encryptedDataKey.keyId,
          token_expiry: expiryIso,
          is_active: true,
          broker_metadata: brokerMetadata,
          refresh_failure_count: 0,
          updated_at: now,
        }, { onConflict: 'user_id,broker_name' })
        .select('*')
        .single();

      if (error) throw error;
      if (!data) throw new Error('broker_accounts returned no confirmed row');
      const stored = this.mapToStoredAccount(data);
      this.assertConfirmedEnvelope(stored, accountObj);
      inMemoryVault.set(cacheKey, stored);
      return stored;
    } catch (error) {
      console.warn('[broker_accounts storage unavailable]:', this.errorMessage(error));
    }

    // Compatibility fallback with the same complete envelope. api_key remains
    // only the non-secret account identifier required by the legacy schema.
    try {
      const sb = await this.getDb();
      const fallbackPayload = {
        user_id: validUserId,
        broker_name: brokerName,
        api_key: input.account_id,
        encrypted_secret: encrypted.encrypted,
        iv: encrypted.iv,
        auth_tag: encrypted.authTag,
        encrypted_data_key: encryptedDataKey.encryptedKey,
        kms_provider: encryptedDataKey.provider,
        kms_key_id: encryptedDataKey.keyId,
      };
      const { data, error } = await sb.from('broker_credentials')
        .upsert(fallbackPayload, { onConflict: 'user_id,broker_name' }).select('*').single();
      // Never retry without KMS columns: that would durably lose the provider
      // identity needed to decrypt. Apply the migration or use the blob fallback.
      if (error) throw error;
      if (!data) throw new Error('broker_credentials returned no confirmed row');
      const stored = this.mapBrokerCredentialRow(data, validUserId, input.account_id, accountObj);
      this.assertConfirmedEnvelope(stored, accountObj);
      inMemoryVault.set(cacheKey, stored);
      return stored;
    } catch (error) {
      console.warn('[broker_credentials storage unavailable]:', this.errorMessage(error));
    }

    // Last-resort JSON blob fallback. Only encrypted entries are serialized;
    // legacy plaintext entries are never copied into a new write.
    try {
      const sb = await this.getDb();
      const { data: existing, error: readError } = await sb
        .from('user_broker_keys')
        .select('access_token, client_id')
        .eq('user_id', validUserId)
        .maybeSingle();
      if (readError) throw readError;

      let brokersMap: Record<string, BrokerKeyEntry> = {};
      if (existing?.access_token) {
        let parsedMap: Record<string, BrokerKeyEntry> | null = null;
        try {
          parsedMap = parseBrokerKeyMap(existing.access_token);
        } catch {
          // The legacy single-value token is quarantined, not copied forward.
          // Do not overwrite it implicitly; use a targeted plaintext migration.
          throw new Error('Legacy plaintext broker storage requires migration before adding another encrypted connection.');
        }
        const hasLegacyPlaintextEntry = Object.values(parsedMap).some(
          entry => !entry || entry.encrypted !== true
        );
        if (hasLegacyPlaintextEntry) {
          throw new Error('Legacy plaintext broker entries require migration before this fallback can be rewritten.');
        }
        brokersMap = encryptedBrokerEntriesOnly(parsedMap);
      }

      brokersMap[brokerName] = {
        client_id: input.account_id,
        access_token: encrypted.encrypted,
        encrypted: true,
        iv: encrypted.iv,
        auth_tag: encrypted.authTag,
        encrypted_data_key: encryptedDataKey.encryptedKey,
        kms_provider: encryptedDataKey.provider,
        kms_key_id: encryptedDataKey.keyId,
        token_expiry: expiryIso,
        connected_at: now,
      };

      const { data, error } = await sb
        .from('user_broker_keys')
        .upsert({
          user_id: validUserId,
          broker_name: brokerName,
          client_id: input.account_id,
          access_token: JSON.stringify(brokersMap),
        }, { onConflict: 'user_id' })
        .select('*')
        .single();
      if (error) throw error;
      if (!data?.access_token) throw new Error('user_broker_keys returned no confirmed encrypted row');

      const confirmedEntry = parseBrokerKeyMap(data.access_token)[brokerName];
      if (!confirmedEntry) throw new Error('user_broker_keys confirmation omitted the broker envelope');
      const stored = this.mapBrokerKeyEntry(data, validUserId, brokerName, confirmedEntry);
      this.assertConfirmedEnvelope(stored, accountObj);
      inMemoryVault.set(cacheKey, stored);
      return stored;
    } catch (error) {
      console.warn('[user_broker_keys storage unavailable]:', this.errorMessage(error));
    }

    // Never turn a memory-only value into a successful connection. Drop any
    // prior cached value so a failed reconnect cannot look like a new success.
    inMemoryVault.delete(cacheKey);
    throw new Error('Unable to securely store broker credentials: no durable encrypted database write was confirmed.');
  }

  async getAccount(userId: string, brokerName: string): Promise<StoredBrokerAccount | null> {
    if (!userId || userId === 'anonymous' || !userId.includes('-') || !brokerName) {
      return null;
    }
    const validUserId = userId;
    const upperBroker = brokerName.toUpperCase();
    const cacheKey = `${validUserId}:${upperBroker}`;

    try {
      const { data, error } = await (await this.getDb())
        .from('broker_accounts')
        .select('*')
        .eq('user_id', validUserId)
        .eq('broker_name', upperBroker)
        .eq('is_active', true)
        .maybeSingle();

      if (!error && data) {
        const account = this.mapToStoredAccount(data);
        inMemoryVault.set(cacheKey, account);
        return account;
      }
    } catch {}

    const cached = inMemoryVault.get(cacheKey);
    if (cached?.is_active) return cached;

    try {
      const { data, error } = await (await this.getDb())
        .from('broker_credentials')
        .select('*')
        .eq('user_id', validUserId)
        .eq('broker_name', upperBroker)
        .maybeSingle();
      if (!error && data) {
        const account = this.mapBrokerCredentialRow(data, validUserId);
        inMemoryVault.set(cacheKey, account);
        return account;
      }
    } catch {}

    try {
      const { data: keysData } = await (await this.getDb())
        .from('user_broker_keys')
        .select('*')
        .eq('user_id', validUserId)
        .maybeSingle();

      if (keysData?.access_token) {
        try {
          const entry = parseBrokerKeyMap(keysData.access_token)[upperBroker];
          if (entry) {
            const account = this.mapBrokerKeyEntry(keysData, validUserId, upperBroker, entry);
            inMemoryVault.set(cacheKey, account);
            return account;
          }
        } catch {
          if ((keysData.broker_name || 'DHAN').toUpperCase() === upperBroker) {
            return this.mapLegacyBrokerKeyRow(keysData, validUserId, upperBroker);
          }
        }
      }
    } catch {}

    return null;
  }

  async getAllAccounts(userId: string): Promise<StoredBrokerAccount[]> {
    if (!userId || userId === 'anonymous' || !userId.includes('-')) {
      return [];
    }
    const validUserId = userId;
    const results: StoredBrokerAccount[] = [];
    const seen = new Set<string>();
    const add = (account: StoredBrokerAccount) => {
      const brokerName = account.broker_name.toUpperCase();
      if (seen.has(brokerName)) return;
      seen.add(brokerName);
      results.push(account);
      inMemoryVault.set(`${validUserId}:${brokerName}`, account);
    };

    try {
      const { data, error } = await (await this.getDb())
        .from('broker_accounts')
        .select('*')
        .eq('user_id', validUserId)
        .eq('is_active', true)
        .order('created_at', { ascending: false });
      if (!error && data) data.forEach((row: any) => add(this.mapToStoredAccount(row)));
    } catch {}

    try {
      const { data, error } = await (await this.getDb())
        .from('broker_credentials')
        .select('*')
        .eq('user_id', validUserId);
      if (!error && data) {
        data.forEach((row: any) => add(this.mapBrokerCredentialRow(row, validUserId)));
      }
    } catch {}

    try {
      const { data: keysData } = await (await this.getDb())
        .from('user_broker_keys')
        .select('*')
        .eq('user_id', validUserId)
        .maybeSingle();

      if (keysData?.access_token) {
        try {
          const blobMap = parseBrokerKeyMap(keysData.access_token);
          Object.entries(blobMap).forEach(([brokerName, entry]) => {
            add(this.mapBrokerKeyEntry(keysData, validUserId, brokerName.toUpperCase(), entry));
          });
        } catch {
          const brokerName = (keysData.broker_name || 'DHAN').toUpperCase();
          add(this.mapLegacyBrokerKeyRow(keysData, validUserId, brokerName));
        }
      }
    } catch {}

    inMemoryVault.forEach((account, key) => {
      if (account.is_active && key.startsWith(`${validUserId}:`)) add(account);
    });

    return results;
  }

  /**
   * Disabled: selecting an arbitrary active account would cross tenant bounds.
   * Callers must resolve the authenticated user and use getAccount/getAllAccounts.
   */
  async getAnyActiveAccount(): Promise<StoredBrokerAccount | null> {
    return null;
  }

  async decryptCredentials(account: StoredBrokerAccount): Promise<BrokerCredentials> {
    if (account.broker_metadata?.legacy_plaintext_access_token) {
      throw new Error('Legacy plaintext broker credentials are disabled. Please reconnect your broker.');
    }
    if (!account.encrypted_secret || !account.iv || !account.auth_tag || !account.encrypted_data_key) {
      throw new Error('Stored broker credential envelope is incomplete. Please reconnect your broker.');
    }
    if (!account.kms_provider || !account.kms_key_id) {
      throw new Error('Stored broker KMS metadata is incomplete. Please reconnect your broker.');
    }

    const payload: EncryptedPayload = {
      encrypted: account.encrypted_secret,
      iv: account.iv,
      authTag: account.auth_tag,
    };
    const encryptedDataKey: EncryptedDataKey = {
      encryptedKey: account.encrypted_data_key,
      provider: account.kms_provider,
      keyId: account.kms_key_id,
    };
    return decryptCredentials(payload, encryptedDataKey);
  }

  async deactivateAccount(userId: string, brokerName: string): Promise<void> {
    const validUserId = this.resolveValidUserId(userId);
    const upper = (brokerName || '').toUpperCase().trim();
    const clean = upper.replace(/[\s\-_]/g, '');

    const aliases = new Set<string>([upper]);
    if (clean.includes('KOTAK')) {
      aliases.add('KOTAK');
      aliases.add('KOTAK_NEO');
      aliases.add('KOTAK_SECURITIES');
    } else if (clean.includes('ANGEL')) {
      aliases.add('ANGELONE');
      aliases.add('ANGEL_ONE');
    } else if (clean.includes('DHAN')) {
      aliases.add('DHAN');
      aliases.add('DHANHQ');
    } else if (clean.includes('UPSTOX')) {
      aliases.add('UPSTOX');
    } else if (clean.includes('FYERS')) {
      aliases.add('FYERS');
    } else if (clean.includes('ZERODHA')) {
      aliases.add('ZERODHA');
    }

    for (const key of Array.from(inMemoryVault.keys())) {
      if (key.startsWith(`${validUserId}:`)) {
        const storedBroker = key.substring(`${validUserId}:`.length).toUpperCase();
        const storedClean = storedBroker.replace(/[\s\-_]/g, '');
        if (aliases.has(storedBroker) || storedClean === clean) {
          inMemoryVault.delete(key);
        }
      }
    }

    const sb = await this.getDb();

    for (const alias of aliases) {
      try {
        await sb.from('broker_accounts').delete()
          .eq('user_id', validUserId).eq('broker_name', alias);
      } catch {
        try {
          await sb.from('broker_accounts')
            .update({ is_active: false, updated_at: new Date().toISOString() })
            .eq('user_id', validUserId).eq('broker_name', alias);
        } catch {}
      }
    }

    for (const alias of aliases) {
      try {
        await sb.from('broker_credentials').delete()
          .eq('user_id', validUserId).eq('broker_name', alias);
      } catch {}
    }

    try {
      const { data: keysData } = await sb
        .from('user_broker_keys').select('*').eq('user_id', validUserId).maybeSingle();

      if (keysData?.access_token) {
        let isJson = false;
        let brokersMap: Record<string, any> = {};
        try {
          const parsed = JSON.parse(keysData.access_token);
          if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
            brokersMap = parsed;
            isJson = true;
          }
        } catch {
          isJson = false;
        }

        if (isJson) {
          const encryptedMap = encryptedBrokerEntriesOnly(brokersMap);
          const hasLegacyPlaintextEntry = Object.values(brokersMap).some(
            entry => !entry || entry.encrypted !== true
          );
          for (const key of Object.keys(encryptedMap)) {
            const normalized = key.toUpperCase().replace(/[\s\-_]/g, '');
            if (aliases.has(key.toUpperCase()) || normalized === clean) delete encryptedMap[key];
          }

          const remainingKeys = Object.keys(encryptedMap);
          if (remainingKeys.length === 0) {
            // Remove plaintext-only remnants as well as the targeted account.
            await sb.from('user_broker_keys').delete().eq('user_id', validUserId);
          } else if (!hasLegacyPlaintextEntry) {
            const nextBroker = remainingKeys[0];
            await sb.from('user_broker_keys').update({
              broker_name: nextBroker,
              client_id: encryptedMap[nextBroker]?.client_id || '',
              access_token: JSON.stringify(encryptedMap),
            }).eq('user_id', validUserId);
          }
          // If another legacy plaintext broker remains, do not rewrite its row.
          // Execution already rejects it; a targeted migration can remove it.
        } else {
          const legacyBroker = (keysData.broker_name || '').toUpperCase().replace(/[\s\-_]/g, '');
          if (legacyBroker === clean || Array.from(aliases).some(alias => alias.replace(/[\s\-_]/g, '') === legacyBroker)) {
            await sb.from('user_broker_keys').delete().eq('user_id', validUserId);
          }
        }
      } else if (keysData) {
        const legacyBroker = (keysData.broker_name || '').toUpperCase().replace(/[\s\-_]/g, '');
        if (legacyBroker === clean || Array.from(aliases).some(alias => alias.replace(/[\s\-_]/g, '') === legacyBroker)) {
          await sb.from('user_broker_keys').delete().eq('user_id', validUserId);
        }
      }
    } catch (error) {
      console.warn('[user_broker_keys Deactivate Warning]:', error);
    }
  }

  async decryptCredentialsInMemory(account: StoredBrokerAccount): Promise<BrokerCredentials> {
    return this.decryptCredentials(account);
  }

  async isTokenExpired(account: StoredBrokerAccount): Promise<boolean> {
    if (!account.token_expiry) return false;
    const expiryMs = new Date(account.token_expiry).getTime();
    return expiryMs - Date.now() < 5 * 60 * 1000;
  }

  async updateAccessToken(
    userId: string,
    brokerName: string,
    newAccessToken: string,
    newExpiry: Date,
    refreshToken?: string,
    options?: { refreshTokenExpiry?: Date },
  ): Promise<void> {
    const validUserId = this.resolveValidUserId(userId);
    const upperBroker = brokerName.toUpperCase();
    const cacheKey = `${validUserId}:${upperBroker}`;
    const account = await this.getAccount(validUserId, upperBroker);
    if (!account) throw new Error('Cannot refresh credentials: broker account not found.');

    // Preserve the rest of the credential set instead of replacing it with a
    // token-only payload during refresh.
    const existingCredentials = await this.decryptCredentials(account);
    const encryptedDataKey = await generateEncryptedDataKey();
    const encrypted = await encryptCredentials({
      ...existingCredentials,
      access_token: newAccessToken,
      refresh_token: refreshToken ?? existingCredentials.refresh_token,
    }, encryptedDataKey);
    const now = new Date().toISOString();
    const expiry = newExpiry.toISOString();
    const mergedMetadata = {
      ...sanitizeBrokerMetadata(account.broker_metadata) as Record<string, unknown>,
      ...(options?.refreshTokenExpiry
        ? { refresh_token_expires_at: options.refreshTokenExpiry.toISOString() }
        : {}),
    };
    // Legacy fallback tables cannot persist token_expiry. Do not make the cache
    // claim a later expiry than durable storage; derive one only from a real JWT.
    const updatedAccount: StoredBrokerAccount = {
      ...account,
      encrypted_secret: encrypted.encrypted,
      iv: encrypted.iv,
      auth_tag: encrypted.authTag,
      encrypted_data_key: encryptedDataKey.encryptedKey,
      kms_provider: encryptedDataKey.provider,
      kms_key_id: encryptedDataKey.keyId,
      token_expiry: expiry,
      updated_at: now,
      broker_metadata: {
        ...mergedMetadata,
        kms_provider: encryptedDataKey.provider,
        kms_key_id: encryptedDataKey.keyId,
      },
    };
    const encryptedUpdate = {
      encrypted_secret: encrypted.encrypted,
      iv: encrypted.iv,
      auth_tag: encrypted.authTag,
      encrypted_data_key: encryptedDataKey.encryptedKey,
      kms_provider: encryptedDataKey.provider,
      kms_key_id: encryptedDataKey.keyId,
      token_expiry: expiry,
      updated_at: now,
      broker_metadata: updatedAccount.broker_metadata,
    };

    const sb = await this.getDb();
    let primaryUnavailable = false;
    try {
      const result = await sb.from('broker_accounts').update(encryptedUpdate)
        .eq('user_id', validUserId).eq('broker_name', upperBroker).select('id');
      if (result.error) throw result.error;
      if (result.data?.length) {
        inMemoryVault.set(cacheKey, updatedAccount);
        return;
      }
      primaryUnavailable = true;
    } catch (error) {
      if (!isSchemaUnavailableError(error)) {
        throw new Error(`Failed to persist refreshed broker token: ${this.errorMessage(error)}`);
      }
      primaryUnavailable = true;
    }

    if (primaryUnavailable) {
      try {
        const { encrypted_secret, iv, auth_tag, encrypted_data_key, kms_provider, kms_key_id } = encryptedUpdate;
        const result = await sb.from('broker_credentials').update({
          encrypted_secret, iv, auth_tag, encrypted_data_key, kms_provider, kms_key_id,
        }).eq('user_id', validUserId).eq('broker_name', upperBroker).select('id');
        if (result.error) throw result.error;
        if (result.data?.length) {
          inMemoryVault.set(cacheKey, { ...updatedAccount, token_expiry: account.token_expiry });
          return;
        }
      } catch (error) {
        if (!isSchemaUnavailableError(error)) {
          throw new Error(`Failed to persist refreshed broker token: ${this.errorMessage(error)}`);
        }
      }
    }

    const { data: keysData, error: keysReadError } = await sb
      .from('user_broker_keys').select('*').eq('user_id', validUserId).maybeSingle();
    if (keysReadError) {
      throw new Error(`Failed to persist refreshed broker token: ${this.errorMessage(keysReadError)}`);
    }
    if (!keysData?.access_token) {
      throw new Error('Failed to persist refreshed broker token: no durable account row was updated.');
    }

    let brokersMap: Record<string, BrokerKeyEntry>;
    try {
      brokersMap = encryptedBrokerEntriesOnly(parseBrokerKeyMap(keysData.access_token));
    } catch {
      throw new Error('Legacy plaintext broker credentials cannot be refreshed. Please reconnect your broker.');
    }
    if (!brokersMap[upperBroker]) {
      throw new Error('Failed to persist refreshed broker token: no durable encrypted account row was updated.');
    }
    brokersMap[upperBroker] = {
      ...brokersMap[upperBroker],
      access_token: encrypted.encrypted,
      encrypted: true,
      iv: encrypted.iv,
      auth_tag: encrypted.authTag,
      encrypted_data_key: encryptedDataKey.encryptedKey,
      kms_provider: encryptedDataKey.provider,
      kms_key_id: encryptedDataKey.keyId,
      token_expiry: expiry,
    };

    const { data: updatedKeys, error: keysUpdateError } = await sb
      .from('user_broker_keys')
      .update({
        broker_name: upperBroker,
        client_id: account.account_id,
        access_token: JSON.stringify(brokersMap),
      })
      .eq('user_id', validUserId)
      .select('id');
    if (keysUpdateError) {
      throw new Error(`Failed to persist refreshed broker token: ${this.errorMessage(keysUpdateError)}`);
    }
    if (!updatedKeys?.length) {
      throw new Error('Failed to persist refreshed broker token: no durable account row was updated.');
    }

    inMemoryVault.set(cacheKey, updatedAccount);
  }

  async recordRefreshSuccess(userId: string, brokerName: string): Promise<void> {
    const validUserId = this.resolveValidUserId(userId);
    try {
      await (await this.getDb()).from('broker_accounts').update({
        refresh_failure_count: 0,
        last_refresh_attempt: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('user_id', validUserId).eq('broker_name', brokerName.toUpperCase());
    } catch {}
  }

  async recordRefreshFailure(userId: string, brokerName: string): Promise<void> {
    const validUserId = this.resolveValidUserId(userId);
    try {
      const account = await this.getAccount(validUserId, brokerName);
      const failCount = (account?.refresh_failure_count || 0) + 1;
      await (await this.getDb()).from('broker_accounts').update({
        refresh_failure_count: failCount,
        last_refresh_attempt: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('user_id', validUserId).eq('broker_name', brokerName.toUpperCase());
    } catch {}
  }

  async getAccountsNeedingRefresh(): Promise<StoredBrokerAccount[]> {
    try {
      const soon = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      const { data } = await (await this.getDb()).from('broker_accounts').select('*')
        .eq('is_active', true).lt('token_expiry', soon).lte('refresh_failure_count', 3);
      return (data || []).map((row: any) => this.mapToStoredAccount(row));
    } catch {
      return [];
    }
  }

  private async getCurrentUserId(): Promise<string> {
    try {
      // Always use the session-bound client, never the service-role client.
      const { data: { user } } = await (await createClient()).auth.getUser();
      if (!user?.id) throw new Error('No active user session');
      return user.id;
    } catch {
      throw new Error('Crucible authentication required: No active user session');
    }
  }

  private mapToStoredAccount(row: any): StoredBrokerAccount {
    const metadata = row.broker_metadata || {};
    const rawConnectedAt = metadata.connected_at || row.updated_at || row.created_at;
    const resolvedExpiry = resolveAccountExpiry(row.token_expiry, null, row.broker_name, rawConnectedAt);
    const storedProvider = row.kms_provider || metadata.kms_provider;
    const storedKeyId = row.kms_key_id || metadata.kms_key_id;
    const hasLegacyLocalEnvelope = Boolean(
      row.encrypted_secret && row.iv && row.auth_tag && row.encrypted_data_key &&
      !storedProvider && !storedKeyId
    );
    return {
      id: row.id,
      user_id: row.user_id,
      broker_name: (row.broker_name || '').toUpperCase(),
      account_id: row.account_id || '',
      encrypted_secret: row.encrypted_secret || '',
      iv: row.iv || '',
      auth_tag: row.auth_tag || '',
      encrypted_data_key: row.encrypted_data_key || '',
      kms_provider: storedProvider || (hasLegacyLocalEnvelope ? 'local' : null),
      kms_key_id: storedKeyId || (hasLegacyLocalEnvelope ? 'local-master-key' : null),
      token_expiry: resolvedExpiry,
      is_active: row.is_active ?? true,
      broker_metadata: metadata,
      refresh_failure_count: row.refresh_failure_count || 0,
      last_refresh_attempt: row.last_refresh_attempt || null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  private mapBrokerCredentialRow(
    row: any,
    userId: string,
    accountIdFallback = '',
    defaults?: StoredBrokerAccount
  ): StoredBrokerAccount {
    const now = new Date().toISOString();
    return this.mapToStoredAccount({
      ...defaults,
      ...row,
      id: row.id || defaults?.id || `acc_${String(row.broker_name || '').toLowerCase()}_${userId.slice(0, 8)}`,
      user_id: userId,
      broker_name: row.broker_name || defaults?.broker_name,
      account_id: row.account_id || row.api_key || accountIdFallback || defaults?.account_id || '',
      broker_metadata: { ...(defaults?.broker_metadata || {}), ...(row.broker_metadata || {}) },
      token_expiry: row.token_expiry || defaults?.token_expiry || null,
      is_active: row.is_active ?? defaults?.is_active ?? true,
      refresh_failure_count: row.refresh_failure_count ?? defaults?.refresh_failure_count ?? 0,
      last_refresh_attempt: row.last_refresh_attempt || defaults?.last_refresh_attempt || null,
      created_at: row.created_at || defaults?.created_at || now,
      updated_at: row.updated_at || row.created_at || defaults?.updated_at || now,
    });
  }

  private mapBrokerKeyEntry(
    row: any,
    userId: string,
    brokerName: string,
    entry: BrokerKeyEntry
  ): StoredBrokerAccount {
    const encrypted = entry.encrypted === true;
    const rawConnectedAt = entry.connected_at || row.updated_at || row.created_at;
    const connectedAt = rawConnectedAt || '2024-01-01T00:00:00.000Z';
    return {
      id: `${row.id || 'user_broker_keys'}_${brokerName}`,
      user_id: userId,
      broker_name: brokerName,
      account_id: entry.client_id || '',
      encrypted_secret: encrypted ? entry.access_token : '',
      iv: encrypted ? entry.iv || '' : '',
      auth_tag: encrypted ? entry.auth_tag || '' : '',
      encrypted_data_key: encrypted ? entry.encrypted_data_key || '' : '',
      // Only wholly pre-metadata encrypted entries used the historical local KMS.
      kms_provider: encrypted ? entry.kms_provider || (entry.kms_key_id ? null : 'local') : null,
      kms_key_id: encrypted ? entry.kms_key_id || (entry.kms_provider ? null : 'local-master-key') : null,
      token_expiry: resolveAccountExpiry(
        entry.token_expiry || row.token_expiry || null,
        encrypted ? null : entry.access_token,
        brokerName,
        rawConnectedAt
      ),
      is_active: true,
      broker_metadata: {
        connected_at: entry.connected_at || rawConnectedAt,
        ...(encrypted ? {} : { legacy_plaintext_access_token: true }),
      },
      refresh_failure_count: 0,
      last_refresh_attempt: null,
      created_at: row.created_at || connectedAt,
      updated_at: row.updated_at || connectedAt,
    };
  }

  private mapLegacyBrokerKeyRow(row: any, userId: string, brokerName: string): StoredBrokerAccount {
    const rawConnectedAt = row.updated_at || row.created_at;
    const connectedAt = rawConnectedAt || '2024-01-01T00:00:00.000Z';
    return {
      id: row.id || `acc_${brokerName.toLowerCase()}`,
      user_id: userId,
      broker_name: brokerName,
      account_id: row.client_id || '',
      encrypted_secret: '',
      iv: '',
      auth_tag: '',
      encrypted_data_key: '',
      kms_provider: null,
      kms_key_id: null,
      token_expiry: resolveAccountExpiry(null, row.access_token, brokerName, rawConnectedAt),
      is_active: true,
      broker_metadata: {
        legacy_plaintext_access_token: true,
        connected_at: rawConnectedAt,
      },
      refresh_failure_count: 0,
      last_refresh_attempt: null,
      created_at: row.created_at || connectedAt,
      updated_at: row.updated_at || connectedAt,
    };
  }

  private assertConfirmedEnvelope(actual: StoredBrokerAccount, expected: StoredBrokerAccount): void {
    const fields: Array<keyof StoredBrokerAccount> = [
      'encrypted_secret', 'iv', 'auth_tag', 'encrypted_data_key', 'kms_provider', 'kms_key_id',
    ];
    if (fields.some(field => !actual[field] || actual[field] !== expected[field])) {
      throw new Error('Confirmed database row does not match the complete encrypted credential envelope');
    }
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}

export const credentialVault = new CredentialVault();
