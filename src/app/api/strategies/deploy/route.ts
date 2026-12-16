import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isFounder } from '@/config/founder-config';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Crucible authentication required before deploying strategies' }, { status: 401 });
    }

    const userId = user.id;
    const userEmail = (user.email || '').toLowerCase().trim();

    if (!isFounder(userEmail)) {
      let hasActivePlan = false;
      try {
        const { data: subRows } = await supabase
          .from('subscriptions')
          .select('status, strategy_id')
          .eq('user_id', userId);

        if (subRows && subRows.length > 0) {
          hasActivePlan = subRows.some((s: any) => {
            const st = (s.status || '').toLowerCase();
            return st === 'active' || st === 'authenticated' || st === 'subscribed';
          });
        }
      } catch (subErr) {
        console.warn('[Strategies Deploy Tier Check Notice]:', subErr);
      }

      // ONLY check subscriptions table — user_metadata.tier is NOT used for authorization
      if (!hasActivePlan) {
        return NextResponse.json(
          {
            error: 'Live strategy deployment requires an active Crucible Pro or Institutional plan. Upgrade to deploy real capital.',
            requires_upgrade: true,
          },
          { status: 403 }
        );
      }
    }

    const body = await req.json();
    const { strategy, broker, credentials, lotSize } = body;

    return NextResponse.json({
      error: 'Autonomous live-capital deployment is disabled. This endpoint no longer records an ACTIVE_LIVE strategy without a runner-confirmed execution. Use the canonical IR paper deployment route.',
      code: 'LIVE_DEPLOYMENT_NOT_IMPLEMENTED',
    }, { status: 501 });

    const { data, error } = await supabase.from('user_strategies').insert({
      user_id: userId,
      strategy_name: strategy?.strategyName || strategy?.strategy_name || 'Quantitative Strategy',
      description: strategy?.description || '',
      asset: strategy?.asset || strategy?.symbol || 'NIFTY50',
      timeframe: strategy?.timeframe || '15m',
      metrics: strategy?.metrics || {},
      is_deployed: true,
      broker_name: broker,
      client_id: credentials?.accountNumber,
      lot_size: lotSize,
      status: 'ACTIVE_LIVE',
    }).select().single();

    if (error) {
      console.error('[Deploy Strategy Error]:', error.message);
      return NextResponse.json(
        { success: false, error: 'Deployment failed. No live strategy was activated.' },
        { status: 503 }
      );
    }

    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error('[Deploy Error]:', err);
    return NextResponse.json({ error: err.message || 'Deployment failed' }, { status: 500 });
  }
}