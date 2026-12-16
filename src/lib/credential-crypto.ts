import crypto from 'crypto';
import { decryptDataKey, EncryptedDataKey, getKMSProvider } from './kms';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

export interface EncryptedPayload {
  encrypted: string;
  iv: string;
  authTag: string;
}

export interface BrokerCredentials {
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
  client_code?: string;
  app_id?: string;
  secret_id?: string;
  redirect_uri?: string;
  consumer_key?: string;
  consumer_secret?: string;
  mobile_number?: string;
  request_token?: string;
}

function serializeCredentials(creds: BrokerCredentials): string {
  return JSON.stringify(creds);
}

function deserializeCredentials(data: string): BrokerCredentials {
  if (data.trim().startsWith('{')) {
    try {
      return JSON.parse(data) as BrokerCredentials;
    } catch {}
  }
  const creds: BrokerCredentials = {};
  const pairs = data.split('|');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const key = pair.slice(0, idx);
      const val = pair.slice(idx + 1);
      (creds as Record<string, string>)[key] = val;
    }
  }
  return creds;
}

async function getDataKey(encryptedDataKey: EncryptedDataKey): Promise<Buffer> {
  return decryptDataKey(encryptedDataKey);
}

export async function encryptCredentials(
  creds: BrokerCredentials,
  encryptedDataKey: EncryptedDataKey
): Promise<EncryptedPayload> {
  const dataKey = await getDataKey(encryptedDataKey);
  const plaintext = serializeCredentials(creds);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, dataKey, iv);
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();
  return {
    encrypted,
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
  };
}

export async function decryptCredentials(
  encryptedPayload: EncryptedPayload,
  encryptedDataKey: EncryptedDataKey
): Promise<BrokerCredentials> {
  if (
    !encryptedPayload.encrypted || !encryptedPayload.iv || !encryptedPayload.authTag ||
    !encryptedDataKey.encryptedKey || !encryptedDataKey.provider || !encryptedDataKey.keyId
  ) {
    throw new Error('Encrypted credential payload and KMS metadata must be complete.');
  }
  // kms.decryptDataKey selects a client from runtime configuration. Refuse to
  // send an envelope to a different provider, where local key material could be
  // substituted for the stored identity; configure the owning provider instead.
  const runtimeProvider = getKMSProvider();
  if (runtimeProvider !== encryptedDataKey.provider) {
    throw new Error(`Credential KMS provider mismatch: stored=${encryptedDataKey.provider}, runtime=${runtimeProvider}.`);
  }
  const dataKey = await getDataKey(encryptedDataKey);
  const iv = Buffer.from(encryptedPayload.iv, 'hex');
  const authTag = Buffer.from(encryptedPayload.authTag, 'hex');
  const decipher = crypto.createDecipheriv(ALGORITHM, dataKey, iv);
  decipher.setAuthTag(authTag);
  let decrypted = decipher.update(encryptedPayload.encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return deserializeCredentials(decrypted);
}

export async function decryptCredentialsInMemory(
  encryptedPayload: EncryptedPayload,
  encryptedDataKey: EncryptedDataKey
): Promise<BrokerCredentials> {
  const creds = await decryptCredentials(encryptedPayload, encryptedDataKey);
  return creds;
}

export function createEmptyEncryptedPayload(): EncryptedPayload {
  return { encrypted: '', iv: '', authTag: '' };
}

export function isEmptyEncryptedPayload(payload: EncryptedPayload): boolean {
  return !payload.encrypted || !payload.iv || !payload.authTag;
}
