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

export function hasTierAccess(actualTier: UserTierKey, requiredTier: UserTierKey = 'starter'): boolean {
  if (isSelfHosted()) return true;
  return (TIER_RANK[actualTier] ?? 0) >= (TIER_RANK[requiredTier] ?? 0);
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
export async function resolveUserTierById(userId: string): Promise<UserTierKey> {
  if (isSelfHosted()) return 'institutional';
  if (!userId) return 'starter';
  try {
    const service = createServiceClient();

    try {
      const { data: userRes } = await service.auth.admin.getUserById(userId);
      const email = (userRes?.user?.email || '').toLowerCase().trim();
      if (email && FOUNDER_EMAILS.includes(email)) {
        return 'institutional';
      }
    } catch {
      // Continue to subscriptions lookup
    }

    const { data: subRows } = await service
      .from('subscriptions')
      .select('status, strategy_id, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });

    if (subRows && subRows.length > 0) {
      const activeSub = subRows.find((s: any) => {
        const st = String(s.status || '').toLowerCase();
        return st === 'active' || st === 'authenticated' || st === 'subscribed';
      });
      if (activeSub) {
        const strat = String(activeSub.strategy_id || '').toLowerCase();
        if (strat.includes('institutional')) return 'institutional';
        if (strat.includes('pro')) return 'pro';
      }
    }
  } catch {
    // Fail closed to starter
  }
  return 'starter';
}
