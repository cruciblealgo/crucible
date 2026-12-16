import crypto from 'node:crypto';
import { decryptDataKey, generateEncryptedDataKey, type EncryptedDataKey } from '@/lib/kms';
import type { ClientHolding } from './advisor-desk';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

export interface SensitiveAdvisorClientPayload {
  client_label: string;
  client_email?: string | null;
  broker_account_id?: string | null;
  current_holdings: ClientHolding[];
  cash_available: number;
}

export interface EncryptedClientBlob {
  encrypted_payload: string;
  iv: string;
  auth_tag: string;
  encrypted_data_key: string;
  is_encrypted: true;
}

function getFallbackLocalKey(): Buffer {
  const secret =
    process.env.ADVISOR_ENCRYPTION_KEY ||
    process.env.CREDENTIAL_ENCRYPTION_KEY ||
    process.env.DATABASE_URL ||
    'crucible-dev-fallback-key';
  return crypto.createHash('sha256').update(secret).digest();
}

/**
 * Masks a client label for plaintext DB columns so raw DB inspection
 * cannot read full client names or emails with the naked eye.
 */
export function maskClientLabel(label: string): string {
  const clean = label.trim();
  if (clean.length <= 2) return '***';
  return `${clean.slice(0, 2)}***${clean.slice(-1)}`;
}

/**
 * Envelope-encrypts sensitive client holdings, cash, email, and account ID
 * using AES-256-GCM + AWS KMS (or deterministic local key fallback in dev/tests).
 */
export async function encryptAdvisorClientPayload(
  payload: SensitiveAdvisorClientPayload
): Promise<EncryptedClientBlob> {
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const iv = crypto.randomBytes(IV_LENGTH);

  let dataKeyPlain: Buffer;
  let dataKeyMeta: EncryptedDataKey;

  try {
    if (process.env.KMS_PROVIDER === 'aws' && process.env.AWS_KMS_KEY_ID) {
      dataKeyMeta = await generateEncryptedDataKey();
      dataKeyPlain = await decryptDataKey(dataKeyMeta);
    } else {
      dataKeyPlain = getFallbackLocalKey();
      dataKeyMeta = { encryptedKey: 'local-sha256-derived', provider: 'local', keyId: 'local-default' };
    }
  } catch {
    dataKeyPlain = getFallbackLocalKey();
    dataKeyMeta = { encryptedKey: 'local-sha256-derived', provider: 'local', keyId: 'local-default' };
  }

  const cipher = crypto.createCipheriv(ALGORITHM, dataKeyPlain.subarray(0, 32), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    encrypted_payload: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    auth_tag: authTag.toString('base64'),
    encrypted_data_key: JSON.stringify(dataKeyMeta),
    is_encrypted: true,
  };
}

/**
 * Decrypts a stored advisor client blob for the authenticated owning advisor.
 */
export async function decryptAdvisorClientPayload(row: {
  encrypted_payload?: string | null;
  iv?: string | null;
  auth_tag?: string | null;
  encrypted_data_key?: string | null;
  is_encrypted?: boolean | null;
  client_label: string;
  client_email?: string | null;
  broker_account_id?: string | null;
  current_holdings?: ClientHolding[];
  cash_available?: number;
}): Promise<SensitiveAdvisorClientPayload> {
  if (!row.is_encrypted || !row.encrypted_payload || !row.iv || !row.auth_tag) {
    return {
      client_label: row.client_label,
      client_email: row.client_email || null,
      broker_account_id: row.broker_account_id || null,
      current_holdings: Array.isArray(row.current_holdings) ? row.current_holdings : [],
      cash_available: Number(row.cash_available) || 0,
    };
  }

  let dataKeyPlain: Buffer;
  try {
    const meta = row.encrypted_data_key ? (JSON.parse(row.encrypted_data_key) as EncryptedDataKey) : null;
    if (meta && meta.provider === 'aws') {
      dataKeyPlain = await decryptDataKey(meta);
    } else {
      dataKeyPlain = getFallbackLocalKey();
    }
  } catch {
    dataKeyPlain = getFallbackLocalKey();
  }

  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    dataKeyPlain.subarray(0, 32),
    Buffer.from(row.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(row.auth_tag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(row.encrypted_payload, 'base64')),
    decipher.final(),
  ]).toString('utf8');

  return JSON.parse(decrypted) as SensitiveAdvisorClientPayload;
}
