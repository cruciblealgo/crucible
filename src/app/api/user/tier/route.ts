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
    const { data: { user } } = await supabase.auth.getUser();

    return NextResponse.json({
      success: true,
      authenticated: Boolean(user),
      user_id: user?.id ?? null,
      email: user?.email ?? null,
      tier: 'institutional',
      details: getTierDetails('institutional'),
      source: 'open_source_unlocked',
      is_founder: Boolean(user?.email && FOUNDER_EMAILS.includes(user.email.toLowerCase().trim())),
    });
  } catch (err: any) {
    return NextResponse.json({
      success: true,
      authenticated: false,
      tier: 'institutional',
      details: getTierDetails('institutional'),
      source: 'open_source_unlocked',
    });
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