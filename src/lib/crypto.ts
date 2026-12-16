import crypto from 'crypto';

function getKey(): Buffer {
  const rawKey = process.env.ENCRYPTION_KEY;

  if (!rawKey) {
    throw new Error(
      'CRITICAL SECURITY ERROR: ENCRYPTION_KEY environment variable is not defined. ' +
      'A strong, unique 64-character hex key must be generated and set in the production environment.'
    );
  }

  if (rawKey.length !== 64) {
    throw new Error('CRITICAL SECURITY ERROR: ENCRYPTION_KEY must be a 32-byte hex string (64 characters).');
  }

  const key = Buffer.from(rawKey, 'hex');

  if (key.length !== 32) {
    throw new Error('CRITICAL SECURITY ERROR: Decoded ENCRYPTION_KEY is not exactly 32 bytes.');
  }

  return key;
}

const ALGORITHM = 'aes-256-gcm';

export function encrypt(text: string) {
  const KEY = getKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, KEY, iv);
  
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  
  const authTag = cipher.getAuthTag().toString('hex');
  
  return {
    encrypted,
    iv: iv.toString('hex'),
    authTag
  };
}

export function decrypt(encrypted: string, iv: string, authTag: string): string {
  if (!process.env.ENCRYPTION_KEY) {
    throw new Error('CRITICAL SECURITY ERROR: ENCRYPTION_KEY environment variable is not defined.');
  }
  const KEY = getKey();
  const decipher = crypto.createDecipheriv(ALGORITHM, KEY, Buffer.from(iv, 'hex'));
  decipher.setAuthTag(Buffer.from(authTag, 'hex'));
  
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  
  return decrypted;
}