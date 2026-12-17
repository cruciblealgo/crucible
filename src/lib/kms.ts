import crypto from 'crypto';

export type KMSProvider = 'aws' | 'gcp' | 'local';

export interface KMSConfig {
  provider: KMSProvider;
  aws?: {
    region: string;
    keyId: string;
    accessKeyId?: string;
    secretAccessKey?: string;
  };
  gcp?: {
    projectId: string;
    location: string;
    keyRing: string;
    cryptoKey: string;
  };
  local?: {
    masterKeyHex: string;
  };
}

export interface EncryptedDataKey {
  encryptedKey: string;
  provider: KMSProvider;
  keyId: string;
}

export interface KMSClient {
  generateDataKey(keyId?: string): Promise<{ plaintext: Buffer; encrypted: Buffer }>;
  decryptDataKey(encryptedKey: Buffer): Promise<Buffer>;
}

let kmsClient: KMSClient | null = null;
let kmsConfig: KMSConfig | null = null;

function getKMSConfig(): KMSConfig {
  if (kmsConfig) return kmsConfig;

  const provider = (process.env.KMS_PROVIDER as KMSProvider) || 'local';

  if (provider === 'aws') {
    const region = process.env.AWS_KMS_REGION || process.env.AWS_REGION || 'us-east-1';
    const keyId = process.env.AWS_KMS_KEY_ID;
    if (!keyId) throw new Error('AWS_KMS_KEY_ID must be set for AWS KMS');
    kmsConfig = {
      provider: 'aws',
      aws: {
        region,
        keyId,
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      },
    };
  } else if (provider === 'gcp') {
    const projectId = process.env.GCP_KMS_PROJECT_ID;
    const location = process.env.GCP_KMS_LOCATION || 'global';
    const keyRing = process.env.GCP_KMS_KEY_RING;
    const cryptoKey = process.env.GCP_KMS_CRYPTO_KEY;
    if (!projectId || !keyRing || !cryptoKey) {
      throw new Error('GCP_KMS_PROJECT_ID, GCP_KMS_KEY_RING, GCP_KMS_CRYPTO_KEY must be set for GCP KMS');
    }
    kmsConfig = {
      provider: 'gcp',
      gcp: { projectId, location, keyRing, cryptoKey },
    };
  } else {
    let masterKeyHex = process.env.KMS_LOCAL_MASTER_KEY;
    if (!masterKeyHex || masterKeyHex.length !== 64) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error(
          'KMS_LOCAL_MASTER_KEY must be set to a 64-character hex string in production. ' +
          'Generate with: openssl rand -hex 32'
        );
      }
      // Development only: derive from environment secret
      const seed = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
      if (!seed) {
        throw new Error('KMS_LOCAL_MASTER_KEY or a Supabase key must be configured.');
      }
      masterKeyHex = crypto.createHash('sha256').update(seed).digest('hex');
    }
    kmsConfig = {
      provider: 'local',
      local: { masterKeyHex },
    };
  }

  return kmsConfig;
}

async function getAWSKMSClient(): Promise<KMSClient> {
  const { KMSClient: AWSKMSClient, GenerateDataKeyCommand, DecryptCommand } = await import('@aws-sdk/client-kms');
  const config = getKMSConfig();
  if (!config.aws) throw new Error('AWS KMS config not initialized');

  const client = new AWSKMSClient({
    region: config.aws.region,
    credentials: config.aws.accessKeyId && config.aws.secretAccessKey
      ? { accessKeyId: config.aws.accessKeyId, secretAccessKey: config.aws.secretAccessKey }
      : undefined,
  });

  return {
    async generateDataKey(keyId: string) {
      const cmd = new GenerateDataKeyCommand({
        KeyId: keyId,
        KeySpec: 'AES_256',
      });
      const resp = await client.send(cmd);
      return { plaintext: Buffer.from(resp.Plaintext!), encrypted: Buffer.from(resp.CiphertextBlob!) };
    },
    async decryptDataKey(encryptedKey: Buffer) {
      const cmd = new DecryptCommand({ CiphertextBlob: encryptedKey });
      const resp = await client.send(cmd);
      return Buffer.from(resp.Plaintext!);
    },
  };
}

async function getGCPKMSClient(): Promise<KMSClient> {
  const { KeyManagementServiceClient } = await import('@google-cloud/kms');
  const config = getKMSConfig();
  if (!config.gcp) throw new Error('GCP KMS config not initialized');

  const client = new KeyManagementServiceClient();
  const keyName = `projects/${config.gcp.projectId}/locations/${config.gcp.location}/keyRings/${config.gcp.keyRing}/cryptoKeys/${config.gcp.cryptoKey}`;

  return {
    async generateDataKey() {
      const gcpResp = await (client.generateRandomBytes as any)({
        location: keyName.replace(/\/cryptoKeys\/[^/]+$/, ''),
        lengthBytes: 32,
        protectionLevel: (process.env.GCP_KMS_PROTECTION_LEVEL as any) || 'SOFTWARE',
      });
      const respData = Array.isArray(gcpResp) ? gcpResp[0] : gcpResp;
      const plaintext = Buffer.from(respData?.data ?? respData);
      const [encResp] = await client.encrypt({
        name: keyName,
        plaintext,
      });
      return { plaintext, encrypted: Buffer.from(encResp.ciphertext!) };
    },
    async decryptDataKey(encryptedKey: Buffer) {
      const [resp] = await client.decrypt({
        name: keyName,
        ciphertext: encryptedKey,
      });
      return Buffer.from(resp.plaintext!);
    },
  };
}

function getLocalKMSClient(): KMSClient {
  const config = getKMSConfig();
  if (!config.local) throw new Error('Local KMS config not initialized');
  const masterKey = Buffer.from(config.local.masterKeyHex, 'hex');

  return {
    async generateDataKey() {
      const plaintext = crypto.randomBytes(32);
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', masterKey, iv);
      const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      const authTag = cipher.getAuthTag();
      const combined = Buffer.concat([iv, authTag, ciphertext]);
      return { plaintext, encrypted: combined };
    },
    async decryptDataKey(encryptedKey: Buffer) {
      const iv = encryptedKey.subarray(0, 12);
      const authTag = encryptedKey.subarray(12, 28);
      const ciphertext = encryptedKey.subarray(28);
      const decipher = crypto.createDecipheriv('aes-256-gcm', masterKey, iv);
      decipher.setAuthTag(authTag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return decrypted;
    },
  };
}

export async function getKMSClient(): Promise<KMSClient> {
  if (kmsClient) return kmsClient;

  const config = getKMSConfig();
  if (config.provider === 'aws') {
    kmsClient = await getAWSKMSClient();
  } else if (config.provider === 'gcp') {
    kmsClient = await getGCPKMSClient();
  } else {
    kmsClient = getLocalKMSClient();
  }
  return kmsClient;
}

export async function generateEncryptedDataKey(): Promise<EncryptedDataKey> {
  const client = await getKMSClient();
  const config = getKMSConfig();

  if (config.provider === 'aws') {
    const { plaintext, encrypted } = await client.generateDataKey(config.aws!.keyId);
    return { encryptedKey: encrypted.toString('base64'), provider: 'aws', keyId: config.aws!.keyId };
  } else if (config.provider === 'gcp') {
    const { plaintext, encrypted } = await client.generateDataKey();
    return { encryptedKey: encrypted.toString('base64'), provider: 'gcp', keyId: config.gcp!.cryptoKey };
  } else {
    const { plaintext, encrypted } = await client.generateDataKey();
    return { encryptedKey: encrypted.toString('base64'), provider: 'local', keyId: 'local-master-key' };
  }
}

export async function decryptDataKey(encryptedDataKey: EncryptedDataKey): Promise<Buffer> {
  const client = await getKMSClient();
  const encrypted = Buffer.from(encryptedDataKey.encryptedKey, 'base64');
  return client.decryptDataKey(encrypted);
}

export function getKMSProvider(): KMSProvider {
  return getKMSConfig().provider;
}

export function isProductionKMS(): boolean {
  const provider = getKMSProvider();
  return provider === 'aws' || provider === 'gcp';
}