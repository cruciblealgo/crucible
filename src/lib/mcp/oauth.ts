import crypto from 'crypto';
import { getPgPool } from '@/lib/aws/postgres';

export const OAUTH_ACCESS_PREFIX = 'cr_oauth_';
export const OAUTH_REFRESH_PREFIX = 'cr_rt_';

const ACCESS_TTL_SECONDS = 3600; // 1 hour
const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
const CODE_TTL_SECONDS = 300; // 5 minutes

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function base64UrlSha256(verifier: string): string {
  return crypto
    .createHash('sha256')
    .update(verifier)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export interface OAuthClientRecord {
  client_id: string;
  client_secret_hash: string | null;
  client_name: string;
  redirect_uris: string[];
  created_by_user_id: string | null;
  created_at: string;
}

export async function registerOAuthClient(params: {
  clientName: string;
  redirectUris: string[];
  createdByUserId?: string | null;
  issueSecret?: boolean;
}) {
  const pool = getPgPool();
  const clientId = `cr_client_${crypto.randomBytes(12).toString('hex')}`;
  const rawSecret = params.issueSecret
    ? `cr_secret_${crypto.randomBytes(24).toString('hex')}`
    : null;
  const secretHash = rawSecret ? sha256Hex(rawSecret) : null;

  await pool.query(
    `INSERT INTO public.mcp_oauth_clients (client_id, client_secret_hash, client_name, redirect_uris, created_by_user_id)
     VALUES ($1, $2, $3, $4::jsonb, $5)`,
    [
      clientId,
      secretHash,
      params.clientName.trim().slice(0, 100) || 'MCP Client',
      JSON.stringify(params.redirectUris),
      params.createdByUserId ?? null,
    ]
  );

  return {
    client_id: clientId,
    ...(rawSecret ? { client_secret: rawSecret } : {}),
    client_name: params.clientName.trim() || 'MCP Client',
    redirect_uris: params.redirectUris,
    token_endpoint_auth_method: rawSecret ? 'client_secret_post' : 'none',
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
  };
}

export async function getOAuthClient(clientId: string): Promise<OAuthClientRecord | null> {
  const pool = getPgPool();
  const res = await pool.query(
    `SELECT client_id, client_secret_hash, client_name, redirect_uris, created_by_user_id, created_at
     FROM public.mcp_oauth_clients
     WHERE client_id = $1
     LIMIT 1`,
    [clientId]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    client_id: row.client_id,
    client_secret_hash: row.client_secret_hash || null,
    client_name: row.client_name,
    redirect_uris: Array.isArray(row.redirect_uris) ? row.redirect_uris : [],
    created_by_user_id: row.created_by_user_id || null,
    created_at: String(row.created_at),
  };
}

export function isRedirectUriAllowed(client: OAuthClientRecord, redirectUri: string): boolean {
  if (!redirectUri) return false;
  if (client.redirect_uris.includes(redirectUri)) return true;
  // Allow Google / Gemini / OpenAI / Anthropic standard OAuth callback domains when client was created with wildcard or matching host
  try {
    const parsed = new URL(redirectUri);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'gemini.google.com' ||
        parsed.hostname === 'vertexaisearch.cloud.google.com' ||
        parsed.hostname === 'chatgpt.com' ||
        parsed.hostname === 'chat.openai.com' ||
        parsed.hostname === 'claude.ai')
    ) {
      return client.redirect_uris.length === 0 || client.redirect_uris.some((u) => {
        try {
          return new URL(u).hostname === parsed.hostname;
        } catch {
          return false;
        }
      });
    }
  } catch {
    return false;
  }
  return false;
}

export function verifyClientSecret(
  client: OAuthClientRecord,
  providedSecret: string | null | undefined
): boolean {
  if (!client.client_secret_hash) return true;
  if (!providedSecret) return false;
  const expected = Buffer.from(client.client_secret_hash, 'hex');
  const actual = Buffer.from(sha256Hex(providedSecret), 'hex');
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export async function createAuthorizationCode(params: {
  clientId: string;
  userId: string;
  redirectUri: string;
  codeChallenge?: string | null;
  codeChallengeMethod?: string | null;
  scope?: string;
}): Promise<string> {
  const pool = getPgPool();
  const rawCode = `cr_code_${crypto.randomBytes(24).toString('hex')}`;
  const codeHash = sha256Hex(rawCode);
  const expiresAt = new Date(Date.now() + CODE_TTL_SECONDS * 1000).toISOString();

  await pool.query(
    `INSERT INTO public.mcp_oauth_codes
      (code_hash, client_id, user_id, redirect_uri, code_challenge, code_challenge_method, scope, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      codeHash,
      params.clientId,
      params.userId,
      params.redirectUri,
      params.codeChallenge || null,
      params.codeChallengeMethod || null,
      params.scope || 'mcp:tools',
      expiresAt,
    ]
  );

  return rawCode;
}

export async function exchangeAuthorizationCode(params: {
  code: string;
  clientId: string;
  clientSecret?: string | null;
  redirectUri?: string | null;
  codeVerifier?: string | null;
}) {
  const client = await getOAuthClient(params.clientId);
  if (!client) {
    throw new Error('invalid_client');
  }
  if (!verifyClientSecret(client, params.clientSecret)) {
    throw new Error('invalid_client');
  }

  const pool = getPgPool();
  const codeHash = sha256Hex(params.code);
  const res = await pool.query(
    `SELECT code_hash, client_id, user_id, redirect_uri, code_challenge, code_challenge_method, scope, expires_at, used_at
     FROM public.mcp_oauth_codes
     WHERE code_hash = $1
     LIMIT 1`,
    [codeHash]
  );
  const row = res.rows[0];
  if (!row || row.client_id !== client.client_id || row.used_at) {
    throw new Error('invalid_grant');
  }
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    throw new Error('invalid_grant');
  }
  if (params.redirectUri && row.redirect_uri !== params.redirectUri) {
    throw new Error('invalid_grant');
  }

  if (row.code_challenge) {
    if (!params.codeVerifier) {
      throw new Error('invalid_grant');
    }
    const method = (row.code_challenge_method || 'S256').toUpperCase();
    const computed =
      method === 'PLAIN' ? params.codeVerifier : base64UrlSha256(params.codeVerifier);
    if (computed !== row.code_challenge) {
      throw new Error('invalid_grant');
    }
  }

  await pool.query(
    `UPDATE public.mcp_oauth_codes SET used_at = NOW() WHERE code_hash = $1`,
    [codeHash]
  );

  return issueTokenPair({
    clientId: client.client_id,
    userId: row.user_id,
    scope: row.scope || 'mcp:tools',
  });
}

async function issueTokenPair(params: {
  clientId: string;
  userId: string;
  scope: string;
}) {
  const pool = getPgPool();
  const accessToken = `${OAUTH_ACCESS_PREFIX}${crypto.randomBytes(32).toString('hex')}`;
  const refreshToken = `${OAUTH_REFRESH_PREFIX}${crypto.randomBytes(32).toString('hex')}`;
  const accessHash = sha256Hex(accessToken);
  const refreshHash = sha256Hex(refreshToken);
  const expiresAt = new Date(Date.now() + ACCESS_TTL_SECONDS * 1000).toISOString();
  const refreshExpiresAt = new Date(Date.now() + REFRESH_TTL_SECONDS * 1000).toISOString();

  await pool.query(
    `INSERT INTO public.mcp_oauth_tokens
      (access_token_hash, refresh_token_hash, client_id, user_id, scope, expires_at, refresh_expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [accessHash, refreshHash, params.clientId, params.userId, params.scope, expiresAt, refreshExpiresAt]
  );

  return {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: ACCESS_TTL_SECONDS,
    refresh_token: refreshToken,
    scope: params.scope,
  };
}

export async function refreshOAuthToken(params: {
  refreshToken: string;
  clientId?: string | null;
  clientSecret?: string | null;
}) {
  const pool = getPgPool();
  const refreshHash = sha256Hex(params.refreshToken);
  const res = await pool.query(
    `SELECT id, client_id, user_id, scope, refresh_expires_at, revoked_at
     FROM public.mcp_oauth_tokens
     WHERE refresh_token_hash = $1
     LIMIT 1`,
    [refreshHash]
  );
  const row = res.rows[0];
  if (!row || row.revoked_at) {
    throw new Error('invalid_grant');
  }
  if (row.refresh_expires_at && new Date(row.refresh_expires_at).getTime() <= Date.now()) {
    throw new Error('invalid_grant');
  }
  if (params.clientId && row.client_id !== params.clientId) {
    throw new Error('invalid_grant');
  }

  const client = await getOAuthClient(row.client_id);
  if (!client || !verifyClientSecret(client, params.clientSecret)) {
    throw new Error('invalid_client');
  }

  await pool.query(
    `UPDATE public.mcp_oauth_tokens SET revoked_at = NOW() WHERE id = $1`,
    [row.id]
  );

  return issueTokenPair({
    clientId: row.client_id,
    userId: row.user_id,
    scope: row.scope || 'mcp:tools',
  });
}

export async function authenticateOAuthToken(rawToken: string) {
  const pool = getPgPool();
  const accessHash = sha256Hex(rawToken);
  const res = await pool.query(
    `SELECT id, user_id, scope, expires_at, revoked_at
     FROM public.mcp_oauth_tokens
     WHERE access_token_hash = $1
     LIMIT 1`,
    [accessHash]
  );
  const row = res.rows[0];
  if (!row || row.revoked_at) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;

  await pool
    .query(`UPDATE public.mcp_oauth_tokens SET last_used_at = NOW() WHERE id = $1`, [row.id])
    .catch(() => {});

  return {
    userId: String(row.user_id),
    keyId: String(row.id),
    scopes: String(row.scope || 'mcp:tools').split(/\s+/).filter(Boolean),
  };
}
