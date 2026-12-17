import crypto from 'crypto';

const TOTP_SECRET_LENGTH = 20;
const BACKUP_CODE_LENGTH = 8;
const BACKUP_CODE_COUNT = 10;

export function generateTOTPSecret(): string {
  const buffer = crypto.randomBytes(TOTP_SECRET_LENGTH);
  return base32Encode(buffer);
}

export function generateBackupCodes(count = BACKUP_CODE_COUNT): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(BACKUP_CODE_LENGTH);
    let code = '';
    for (let j = 0; j < BACKUP_CODE_LENGTH; j++) {
      const charCode = bytes[j] % 36;
      code += charCode < 10 ? String.fromCharCode(48 + charCode) : String.fromCharCode(87 + charCode);
    }
    codes.push(code.match(/.{4}/g)?.join('-') || code);
  }
  return codes;
}

export function base32Encode(buffer: Buffer): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;

    while (bits >= 5) {
      output += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += alphabet[(value << (5 - bits)) & 31];
  }

  return output;
}

export function base32Decode(str: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const lookup: Record<string, number> = {};
  for (let i = 0; i < alphabet.length; i++) {
    lookup[alphabet[i]] = i;
  }

  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (const char of str.toUpperCase().replace(/=/g, '')) {
    const val = lookup[char];
    if (val === undefined) continue;
    
    value = (value << 5) | val;
    bits += 5;

    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(output);
}

export function verifyTOTP(secret: string, token: string, window = 1): boolean {
  const decodedSecret = base32Decode(secret);
  const now = Math.floor(Date.now() / 1000 / 30);

  for (let i = -window; i <= window; i++) {
    const expectedToken = generateTOTP(decodedSecret, now + i);
    if (timingSafeEqual(expectedToken, token)) {
      return true;
    }
  }

  return false;
}

function generateTOTP(secret: Buffer, counter: number): string {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuffer.writeUInt32BE(counter & 0xffffffff, 4);

  const hmac = crypto.createHmac('sha1', secret);
  hmac.update(counterBuffer);
  const hash = hmac.digest();

  const offset = hash[hash.length - 1] & 0x0f;
  const code = (
    ((hash[offset] & 0x7f) << 24) |
    ((hash[offset + 1] & 0xff) << 16) |
    ((hash[offset + 2] & 0xff) << 8) |
    (hash[offset + 3] & 0xff)
  ) % 1000000;

  return code.toString().padStart(6, '0');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

export async function generateQRCodeDataURL(data: string): Promise<string> {
  const QRCode = await import('qrcode');
  return QRCode.toDataURL(data, {
    width: 256,
    margin: 2,
    color: {
      dark: '#00f3d4',
      light: '#06080c',
    },
  });
}

export function verifyBackupCode(hashedCodes: string[], usedCodes: string[], providedCode: string): { valid: boolean; codeIndex: number } {
  const normalizedCode = providedCode.replace(/-/g, '').toUpperCase();
  const hashedProvided = crypto.createHash('sha256').update(normalizedCode).digest('hex');

  for (let i = 0; i < hashedCodes.length; i++) {
    if (timingSafeEqual(hashedCodes[i], hashedProvided)) {
      if (usedCodes.includes(hashedCodes[i])) {
        return { valid: false, codeIndex: i };
      }
      return { valid: true, codeIndex: i };
    }
  }

  return { valid: false, codeIndex: -1 };
}