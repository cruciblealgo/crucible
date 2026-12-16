import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { resolveUserTierById } from '@/lib/mcp/tier-access';
import { TIER_QUOTAS, UPGRADE_URL } from '@/lib/tier-service';
import { isBrokerVisible } from '@/lib/broker-visibility';
import { getUsExecutionCredentials } from '@/lib/us-execution-client';
import { getUsBrokerAdapter } from '@/lib/execution/us-broker-adapter';
import {
  buildTaxLossHarvestPlan,
  type TaxLotInput,
  type TlhMarket,
} from '@/lib/rebalance/tlh-engine';
import { buildRebalancePayload } from '@/lib/rebalance-email-dispatcher';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const market: TlhMarket = String(body.market || 'US').toUpperCase() === 'INDIA' ? 'INDIA' : 'US';
    const tier = await resolveUserTierById(user.id);
    const canStageFullPreview = TIER_QUOTAS[tier].tlhFullPreview;

    let lots: TaxLotInput[] = Array.isArray(body.lots) ? body.lots : [];
    const service = createServiceClient();

    // Fetch connected verified broker positions when explicit lots are not supplied
    if (lots.length === 0) {
      const { data: accounts } = await service
        .from('broker_accounts')
        .select('broker_name')
        .eq('user_id', user.id)
        .eq('is_active', true);

      const connectedNames: string[] = (accounts || [])
        .map((a: any) => String(a.broker_name || '').toUpperCase())
        .filter((b: string) => isBrokerVisible(b));

      if (market === 'US') {
        const usBroker = connectedNames.find((b: string) => ['ALPACA', 'TRADIER', 'PUBLIC'].includes(b));
        if (usBroker) {
          const creds = await getUsExecutionCredentials(user.id, usBroker).catch(() => null);
          if (creds) {
            const adapter = getUsBrokerAdapter(usBroker);
            const positions = await adapter.getPositions(creds).catch(() => []);
            lots = positions
              .filter((p) => p.quantity > 0 && p.averageEntryPrice !== null && p.averageEntryPrice > 0)
              .map((p) => ({
                symbol: p.symbol,
                quantity: p.quantity,
                costBasisPerShare: p.averageEntryPrice!,
                currentPrice: p.marketValue / p.quantity,
                isExactLot: false,
              }));
          }
        }
      }
    }

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data: recentOrders } = await service
      .from('us_execution_orders')
      .select('symbol, side, submitted_qty, filled_avg_price, created_at')
      .eq('user_id', user.id)
      .gte('created_at', thirtyDaysAgo);

    const recentActivity = (recentOrders || []).map((o: any) => ({
      symbol: String(o.symbol || '').toUpperCase(),
      side: (String(o.side || '').toUpperCase() === 'SELL' ? 'SELL' : 'BUY') as 'BUY' | 'SELL',
      quantity: Number(o.submitted_qty || 0),
      price: Number(o.filled_avg_price || 0),
      executedAt: String(o.created_at || new Date().toISOString()),
    }));

    const plan = buildTaxLossHarvestPlan({
      market,
      lots,
      recentActivity,
      minLossThreshold: body.minLossThreshold != null ? Number(body.minLossThreshold) : undefined,
      holdCashMode: Boolean(body.holdCashMode),
      customProxies: body.customProxies && typeof body.customProxies === 'object' ? body.customProxies : undefined,
    });

    let approvalUrl: string | null = null;
    let rebalanceId: string | null = null;

    if (canStageFullPreview && Boolean(body.stageForApproval) && plan.eligibleCandidates.length > 0) {
      const origin = req.nextUrl.origin || 'https://www.cruciblealgo.com';
      const totalCapital = Math.max(
        1000,
        plan.pairedTradeLegs
          .filter((l) => l.side === 'SELL')
          .reduce((s, l) => s + l.estimatedValue, 0)
      );
      const staged = buildRebalancePayload({
        portfolioName: `TLH ${market} Harvest Basket`,
        userId: user.id,
        userEmail: user.email || 'user@cruciblealgo.com',
        broker: market === 'US' ? 'ALPACA' : 'ZERODHA',
        totalCapital,
        slots: plan.eligibleCandidates.map((c) => ({
          symbol: c.symbol,
          name: c.symbol,
          price: c.currentPrice,
          currentWeightPct: 100 / Math.max(1, plan.eligibleCandidates.length),
          targetWeightPct: 0,
        })),
        triggerReason: 'MANUAL_DISPATCH',
        triggerDescription: 'Non-custodial Tax-Loss Harvesting rebalance preview. Requires 1-click 2FA approval.',
        appBaseUrl: origin,
        isUS: market === 'US',
      });
      approvalUrl = staged.approvalRedirectUrl;
      rebalanceId = staged.rebalanceId;
    }

    return NextResponse.json({
      success: true,
      tier,
      canStageFullPreview,
      upgradeUrl: UPGRADE_URL,
      rebalanceId,
      approvalUrl,
      plan: canStageFullPreview
        ? plan
        : {
            ...plan,
            pairedTradeLegs: [],
          },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to run TLH scan' },
      { status: 500 }
    );
  }
}
