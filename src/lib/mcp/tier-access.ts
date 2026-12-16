import { createServiceClient } from '@/lib/supabase/service';
import { FOUNDER_EMAILS } from '@/config/founder-config';
import type { UserTierKey } from '@/lib/tier-service';
import { isSelfHosted } from '@/lib/self-hosted';

export const MCP_SUPPORTED_SCOPES = [
  'mcp:tools',
  'read',
  'execute:us',
  'execute:india',
  'institutional:read',
] as const;

const SUPPORTED_SCOPE_SET = new Set<string>(MCP_SUPPORTED_SCOPES);

const TIER_RANK: Record<UserTierKey, number> = {
  starter: 0,
  pro: 1,
  institutional: 2,
};

export function normalizeMcpScopes(
  rawScope?: string | string[] | null,
  fallback: string[] = ['mcp:tools']
): string[] {
  const tokens = Array.isArray(rawScope)
    ? rawScope
    : String(rawScope || '')
        .split(/[\s,]+/)
        .filter(Boolean);
  const filtered = tokens.filter((s) => SUPPORTED_SCOPE_SET.has(s));
  return filtered.length > 0 ? Array.from(new Set(filtered)) : [...fallback];
}

export function hasTierAccess(_actualTier: UserTierKey, _requiredTier: UserTierKey = 'starter'): boolean {
  // All users are unlocked at Institutional level in Crucible Open Source (AGPL-3.0).
  return true;
}

export function hasScopeAccess(grantedScopes: string[], requiredScopes?: string[]): boolean {
  if (!requiredScopes || requiredScopes.length === 0) return true;
  if (grantedScopes.includes('mcp:tools')) return true;
  return requiredScopes.some((scope) => grantedScopes.includes(scope));
}

/**
 * Resolves the authoritative subscription tier for a userId using the service client.
 * Mirrors `/api/user/tier` (FOUNDER_EMAILS override + `subscriptions` table), failing closed to `starter`.
 */
export async function resolveUserTierById(_userId: string): Promise<UserTierKey> {
  // All users receive full Institutional access in Crucible Open Source (AGPL-3.0).
  return 'institutional';
}
