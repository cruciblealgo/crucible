import crypto from 'crypto';
import type { NextRequest } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';
import { authenticateOAuthToken, OAUTH_ACCESS_PREFIX } from '@/lib/mcp/oauth';
import { resolveUserTierById } from '@/lib/mcp/tier-access';
import type { UserTierKey } from '@/lib/tier-service';

const KEY_PREFIX = 'cr_live_';
const DISPLAY_PREFIX_LENGTH = 16;
const DEFAULT_SCOPES = ['read'];

export interface McpAuthContext {
  userId: string;
  keyId: string;
  scopes: string[];
  tier: UserTierKey;
}

export interface CreatedMcpApiKey {
  id: string;
  name: string;
  prefix: string;
  rawKey: string;
  scopes: string[];
  createdAt: string;
}

export interface McpApiKeySummary {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  createdAt: string;
}

function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

function extractRawApiKey(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization');
  if (authHeader) {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }

  const customHeader = req.headers.get('x-crucible-api-key');
  if (customHeader?.trim()) {
    return customHeader.trim();
  }

  return null;
}

/**
 * Authenticates an incoming MCP HTTP request using `Authorization: Bearer <key>`
 * or `x-crucible-api-key`. Verifies the SHA-256 hash against `mcp_api_keys`
 * and updates `last_used_at` on success.
 */
export async function authenticateMcpRequest(req: NextRequest): Promise<McpAuthContext | null> {
  const rawKey = extractRawApiKey(req);
  if (!rawKey) {
    return null;
  }

  if (rawKey.startsWith(OAUTH_ACCESS_PREFIX)) {
    const oauthAuth = await authenticateOAuthToken(rawKey);
    if (!oauthAuth) return null;
    const tier = await resolveUserTierById(oauthAuth.userId);
    return { ...oauthAuth, tier };
  }

  const keyHash = hashApiKey(rawKey);
  const service = createServiceClient();

  const { data, error } = await service
    .from('mcp_api_keys')
    .select('id, user_id, scopes')
    .eq('key_hash', keyHash)
    .is('revoked_at', null)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  try {
    await service
      .from('mcp_api_keys')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', data.id);
  } catch (err) {
    console.warn('[MCP Auth] Failed to update last_used_at:', err);
  }

  const tier = await resolveUserTierById(data.user_id);

  return {
    userId: data.user_id,
    keyId: data.id,
    scopes: Array.isArray(data.scopes) ? data.scopes : [],
    tier,
  };
}

/**
 * Generates a new MCP API key for a user, storing only its SHA-256 hash and
 * display prefix in `mcp_api_keys`. The plaintext `rawKey` is returned once.
 */
export async function createMcpApiKey(
  userId: string,
  name: string,
  scopes?: string[]
): Promise<CreatedMcpApiKey> {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error('API key name is required');
  }

  const resolvedScopes =
    Array.isArray(scopes) && scopes.length > 0 ? scopes : DEFAULT_SCOPES;

  const rawKey = `${KEY_PREFIX}${crypto.randomBytes(32).toString('hex')}`;
  const prefix = rawKey.slice(0, DISPLAY_PREFIX_LENGTH);
  const keyHash = hashApiKey(rawKey);

  const service = createServiceClient();
  const { data, error } = await service
    .from('mcp_api_keys')
    .insert({
      user_id: userId,
      name: trimmedName,
      key_prefix: prefix,
      key_hash: keyHash,
      scopes: resolvedScopes,
    })
    .select('id, name, key_prefix, scopes, created_at')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Failed to create MCP API key');
  }

  return {
    id: data.id,
    name: data.name,
    prefix: data.key_prefix,
    rawKey,
    scopes: Array.isArray(data.scopes) ? data.scopes : resolvedScopes,
    createdAt: data.created_at,
  };
}

/**
 * Lists all active (non-revoked) MCP API keys belonging to a user.
 */
export async function listMcpApiKeys(userId: string): Promise<McpApiKeySummary[]> {
  const service = createServiceClient();
  const { data, error } = await service
    .from('mcp_api_keys')
    .select('id, name, key_prefix, scopes, last_used_at, created_at')
    .eq('user_id', userId)
    .is('revoked_at', null)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message || 'Failed to list MCP API keys');
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    name: row.name,
    prefix: row.key_prefix,
    scopes: Array.isArray(row.scopes) ? row.scopes : [],
    lastUsedAt: row.last_used_at ?? null,
    createdAt: row.created_at,
  }));
}

/**
 * Revokes an active MCP API key owned by the given user.
 * Returns `true` if a key was revoked, or `false` if no matching active key was found.
 */
export async function revokeMcpApiKey(userId: string, keyId: string): Promise<boolean> {
  const service = createServiceClient();
  const { data, error } = await service
    .from('mcp_api_keys')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', keyId)
    .eq('user_id', userId)
    .is('revoked_at', null)
    .select('id');

  if (error) {
    throw new Error(error.message || 'Failed to revoke MCP API key');
  }

  return Array.isArray(data) && data.length > 0;
}
