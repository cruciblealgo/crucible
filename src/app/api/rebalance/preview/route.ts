import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { buildRebalancePayload, GenerateRebalanceParams } from '@/lib/rebalance-email-dispatcher';
import { buildTaxLossHarvestPlan } from '@/lib/rebalance/tlh-engine';
import { resolveUserTierById } from '@/lib/mcp/tier-access';
import { TIER_QUOTAS } from '@/lib/tier-service';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const origin = req.nextUrl.origin || 'https://www.cruciblealgo.com';

    const params: GenerateRebalanceParams = {
      portfolioId: body.portfolioId,
      portfolioName: body.portfolioName || 'All-Weather Momentum Portfolio',
      userId: user.id,
      userEmail: user.email || body.userEmail || 'user@cruciblealgo.com',
      broker: body.broker || 'ZERODHA',
      totalCapital: Number(body.totalCapital || 500000),
      slots: body.slots,
      triggerReason: body.triggerReason || 'DRIFT_BREACH',
      triggerDescription: body.triggerDescription,
      appBaseUrl: origin,
      isUS: Boolean(body.isUS),
    };

    const rebalanceData = buildRebalancePayload(params);

    let tlhPlan: unknown = undefined;
    if (Boolean(body.includeTlh)) {
      const tier = await resolveUserTierById(user.id);
      const canStageFull = TIER_QUOTAS[tier].tlhFullPreview;
      const computed = buildTaxLossHarvestPlan({
        market: params.isUS ? 'US' : 'INDIA',
        lots: Array.isArray(body.lots) ? body.lots : [],
        holdCashMode: Boolean(body.holdCashMode),
      });
      tlhPlan = canStageFull ? computed : { ...computed, pairedTradeLegs: [] };
    }

    return NextResponse.json({
      success: true,
      data: rebalanceData,
      ...(tlhPlan ? { tlhPlan } : {}),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to generate rebalance preview' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user?.id) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const broker = searchParams.get('broker') || 'ZERODHA';
  const capital = Number(searchParams.get('capital') || 500000);
  const origin = req.nextUrl.origin || 'https://www.cruciblealgo.com';

  const data = buildRebalancePayload({
    userId: user.id,
    userEmail: user.email || 'preview@cruciblealgo.com',
    broker,
    totalCapital: capital,
    appBaseUrl: origin,
  });

  return NextResponse.json({
    success: true,
    data,
  });
}

