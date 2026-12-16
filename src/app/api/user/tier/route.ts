import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { normalizeTierKey, getTierDetails, UserTierKey } from '@/lib/tier-service';
import { FOUNDER_EMAILS } from '@/config/founder-config';
import { isSelfHosted, LOCAL_USER } from '@/lib/self-hosted';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (isSelfHosted()) {
    return NextResponse.json({
      success: true,
      authenticated: true,
      user_id: LOCAL_USER.id,
      email: LOCAL_USER.email,
      tier: 'institutional',
      details: getTierDetails('institutional'),
      source: 'self_hosted',
      is_founder: false,
      self_hosted: true,
    });
  }
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({
        success: false,
        authenticated: false,
        tier: 'starter',
        details: getTierDetails('starter'),
      });
    }

    // Founder / Admin permanent Institutional override (explicit list only, no wildcard)
    const userEmail = (user.email || '').toLowerCase().trim();
    if (FOUNDER_EMAILS.includes(userEmail)) {
      return NextResponse.json({
        success: true,
        authenticated: true,
        user_id: user.id,
        email: user.email,
        tier: 'institutional',
        details: getTierDetails('institutional'),
        source: 'founder_override',
        is_founder: true,
      });
    }

    let resolvedTier: UserTierKey = 'starter';
    let source = 'default';

    // 1. ONLY source of truth: subscriptions table (service-role written)
    try {
      const { data: subRows } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false });

      if (subRows && subRows.length > 0) {
        const activeSub = subRows.find((s: any) => {
          const st = (s.status || '').toLowerCase();
          return st === 'active' || st === 'authenticated' || st === 'subscribed';
        });

        if (activeSub) {
          const strat = (activeSub.strategy_id || '').toLowerCase();
          if (strat.includes('institutional')) {
            resolvedTier = 'institutional';
            source = 'subscription';
          } else if (strat.includes('pro')) {
            resolvedTier = 'pro';
            source = 'subscription';
          }
        }
      }
    } catch (dbErr) {
      console.warn('[Tier API DB Check Notice]:', dbErr);
    }

    // NOTE: user_metadata.tier is NO LONGER used as a fallback.
    // The subscriptions table is the single source of truth and is only
    // writable by service_role (payment settlement, admin ops).

    return NextResponse.json({
      success: true,
      authenticated: true,
      user_id: user.id,
      email: user.email,
      tier: resolvedTier,
      details: getTierDetails(resolvedTier),
      source,
    });
  } catch (err: any) {
    console.error('[User Tier GET Error]:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to determine tier' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (isSelfHosted()) {
    return NextResponse.json({
      success: true,
      authenticated: true,
      user_id: LOCAL_USER.id,
      email: LOCAL_USER.email,
      tier: 'institutional',
      details: getTierDetails('institutional'),
      source: 'self_hosted',
      self_hosted: true,
    });
  }
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized. Please sign in to configure tier.' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const requestedTier = normalizeTierKey(body.tier);

    const userEmail = (user.email || '').toLowerCase().trim();
    const isFounder = FOUNDER_EMAILS.includes(userEmail);

    // All tier changes must be verified against the subscriptions table
    // (which is now service_role-write only — user cannot self-grant)
    if (requestedTier !== 'starter' && !isFounder) {
      const { data: verifiedSubs } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('user_id', user.id)
        .eq('status', 'active');

      const hasPaidSub = verifiedSubs && verifiedSubs.some((s: any) => {
        const strat = (s.strategy_id || '').toLowerCase();
        return strat.includes(requestedTier) || (requestedTier === 'pro' && strat.includes('institutional'));
      });

      if (!hasPaidSub) {
        return NextResponse.json(
          {
            success: false,
            error: 'Direct tier promotion rejected. Paid plans require verified IDFC bank settlement or authorized admin approval.',
          },
          { status: 403 }
        );
      }
    }

    // Update user_metadata for display purposes only (NOT used for authorization)
    try {
      await supabase.auth.updateUser({
        data: {
          tier: requestedTier,
          tier_updated_at: new Date().toISOString(),
        },
      });
    } catch (metaErr) {
      console.warn('[Tier Update User Metadata Notice]:', metaErr);
    }

    // Sync to subscriptions table is now service_role only — skip client write
    // The subscriptions table is only written by payment settlement or admin.

    return NextResponse.json({
      success: true,
      message: `User tier configured successfully to ${getTierDetails(requestedTier).name}`,
      tier: requestedTier,
      details: getTierDetails(requestedTier),
    });
  } catch (err: any) {
    console.error('[User Tier POST Error]:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to configure tier' },
      { status: 500 }
    );
  }
}