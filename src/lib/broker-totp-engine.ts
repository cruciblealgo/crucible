import crypto from 'crypto';

/**
 * RFC 6238 Time-based One-Time Password (TOTP) Engine
 * Used for zero-drag morning automated broker session renewal (Zerodha Kite, Angel One, Shoonya, etc.)
 */

// Base32 decoding lookup table
const BASE32_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(base32: string): Buffer {
  const clean = base32.toUpperCase().replace(/[\s=-]/g, '');
  let bits = '';
  for (let i = 0; i < clean.length; i++) {
    const val = BASE32_CHARS.indexOf(clean[i]);
    if (val === -1) continue;
    bits += val.toString(2).padStart(5, '0');
  }

  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.substring(i, i + 8), 2));
  }

  return Buffer.from(bytes);
}

/**
 * Generates current 6-digit TOTP code for a given Base32 secret
 * @param secret Base32 TOTP secret key (from Zerodha/Angel One 2FA setup)
 * @param timeStep Time interval in seconds (standard = 30s)
 * @param timestamp Optional epoch timestamp in ms (defaults to Date.now())
 */
export function generateTOTP(secret: string, timeStep = 30, timestamp = Date.now()): string {
  const key = base32Decode(secret);
  const epochSeconds = Math.floor(timestamp / 1000);
  const counter = Math.floor(epochSeconds / timeStep);

  // Buffer for 8-byte big-endian counter
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigInt64BE(BigInt(counter));

  const hmac = crypto.createHmac('sha1', key);
  hmac.update(counterBuffer);
  const digest = hmac.digest();

  // Dynamic truncation (RFC 4226)
  const offset = digest[digest.length - 1] & 0x0f;
  const code =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);

  const token = (code % 1000000).toString().padStart(6, '0');
  return token;
}

/**
 * Validates a user-provided TOTP secret by checking if it yields a valid 6-digit code
 */
export function validateTotpSecret(secret: string): { valid: boolean; currentCode?: string; error?: string } {
  try {
    const clean = secret.trim().replace(/\s/g, '');
    if (clean.length < 8) {
      return { valid: false, error: 'TOTP secret must be at least 8 base32 characters.' };
    }
    const token = generateTOTP(clean);
    return { valid: true, currentCode: token };
  } catch (err: any) {
    return { valid: false, error: err.message || 'Invalid base32 secret format.' };
  }
}
