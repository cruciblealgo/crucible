import { createClient } from '@/lib/supabase/server';
import { FOUNDER_EMAILS } from '@/config/founder-config';
import type { UserTierKey } from '@/lib/tier-service';
import { advisorSlotLimit } from './advisor-desk';

export async function requireAuthenticatedAdvisor() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user?.id) {
    return { ok: false as const, status: 401, error: 'Authentication required.' };
  }
  return { ok: true as const, supabase, user };
}

export function assertSameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host.replace(/^www\./, '').toLowerCase();
    const forwardedHost = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '').split(',')[0].trim().replace(/^www\./, '').toLowerCase();
    const urlHost = new URL(req.url).host.replace(/^www\./, '').toLowerCase();
    return originHost === forwardedHost || originHost === urlHost;
  } catch {
    return false;
  }
}

export async function resolveAdvisorTier(supabase: any, user: { id: string; email?: string | null }): Promise<{
  tier: UserTierKey;
  slotLimit: number;
}> {
  const email = (user.email || '').toLowerCase().trim();
  if (FOUNDER_EMAILS.includes(email)) {
    return { tier: 'institutional', slotLimit: advisorSlotLimit('institutional') };
  }

  let tier: UserTierKey = 'starter';
  try {
    const { data: subRows } = await supabase
      .from('subscriptions')
      .select('strategy_id, status, updated_at')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false });

    if (Array.isArray(subRows)) {
      const activeSub = subRows.find((s: any) => {
        const st = String(s.status || '').toLowerCase();
        return st === 'active' || st === 'authenticated' || st === 'subscribed';
      });
      if (activeSub) {
        const strat = String(activeSub.strategy_id || '').toLowerCase();
        if (strat.includes('institutional')) tier = 'institutional';
        else if (strat.includes('pro')) tier = 'pro';
      }
    }
  } catch {
    // Fail closed to starter (1 free live account)
  }

  return { tier, slotLimit: advisorSlotLimit(tier) };
}
