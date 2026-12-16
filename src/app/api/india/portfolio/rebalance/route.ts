import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { partitionRebalanceProposal } from '@/lib/portfolio/two-stage-rebalance';
import { resolveBrokerInstrument } from '@/lib/portfolio/broker-instrument-resolver';
import { createBrokerBasketPlan, brokerBasketPlanHash, type IndiaBrokerId } from '@/lib/portfolio/broker-basket-contract';
import { persistBrokerHandoff } from '@/lib/portfolio/broker-basket-handoff';
import { assertSystemNotHalted, assertCorporateActionDriftSanity, recordRebalanceAuditEvent } from '@/lib/portfolio/system-guard';
import { randomUUID } from 'node:crypto';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    // 1. Authenticate user
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user?.id) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    // 2. Enforce Kill Switches
    await assertSystemNotHalted(['GLOBAL', 'INDIA']);

    const body = await req.json();
    const {
      portfolio_id = `india-portfolio-${Date.now()}`,
      broker = 'ZERODHA',
      legs = [],
      available_cash = 0,
      holdings = [],
    } = body;

    if (!Array.isArray(legs) || legs.length === 0) {
      return NextResponse.json({ success: false, error: 'Rebalance proposal requires at least one order leg.' }, { status: 422 });
    }

    // 3. Corporate Action / Abnormal Overnight Drift Guard
    if (Array.isArray(holdings) && holdings.length > 0) {
      assertCorporateActionDriftSanity(holdings);
    }

    // 4. Validate and resolve all order legs against authoritative master data (Fail-Closed)
    const validatedLegs = legs.map((leg: any) => {
      const resolved = resolveBrokerInstrument(leg.symbol, leg.exchange);
      return {
        symbol: resolved.tradingsymbol,
        exchange: resolved.exchange,
        transaction_type: leg.transaction_type as 'BUY' | 'SELL',
        quantity: Math.floor(Number(leg.quantity)),
        order_type: 'LIMIT' as const,
        price: Number(Number(leg.price).toFixed(2)),
        product: 'CNC' as const,
      };
    });

    for (const leg of validatedLegs) {
      if (!Number.isSafeInteger(leg.quantity) || leg.quantity <= 0) {
        throw new Error(`INVALID_QUANTITY: Leg ${leg.symbol} has invalid quantity ${leg.quantity}.`);
      }
      if (!Number.isFinite(leg.price) || leg.price <= 0) {
        throw new Error(`INVALID_LIMIT_PRICE: Leg ${leg.symbol} requires a positive limit price.`);
      }
    }

    // 5. Partition proposal into SEBI 80/20 Two-Stage or Unified Plan
    const partition = partitionRebalanceProposal(validatedLegs, {
      availableCash: Number(available_cash),
      settlementCreditRatio: 0.80,
    });

    const runId = randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000); // 10-minute review TTL

    // 6. Generate Tranche 1 (or Unified) basket handoff
    const activeLegs = partition.mode === 'TWO_STAGE' ? partition.tranche1_sell!.legs : partition.unified!.legs;
    const tranche1Plan = createBrokerBasketPlan(broker as IndiaBrokerId, activeLegs);
    const tranche1Handoff = await persistBrokerHandoff(user.id, broker as IndiaBrokerId, activeLegs, runId);

    let tranche2Hash: string | null = null;
    let tranche2PlanJson: Record<string, unknown> | null = null;

    if (partition.mode === 'TWO_STAGE' && partition.tranche2_buy) {
      const tranche2Plan = createBrokerBasketPlan(broker as IndiaBrokerId, partition.tranche2_buy.legs);
      tranche2Hash = brokerBasketPlanHash(tranche2Plan);
      tranche2PlanJson = tranche2Plan as any;
    }

    // 7. Persist state row into india_two_stage_rebalances
    const serviceClient = createServiceClient();
    const { data: dbRow, error: dbError } = await serviceClient
      .from('india_two_stage_rebalances')
      .insert({
        id: runId,
        user_id: user.id,
        portfolio_id: portfolio_id,
        broker: broker,
        mode: partition.mode,
        status: 'TRANCHE_1_PENDING',
        tranche1_plan: tranche1Plan,
        tranche1_hash: tranche1Handoff.plan_hash,
        tranche1_handoff_id: tranche1Handoff.handoff.handoff_id,
        tranche2_plan: tranche2PlanJson,
        tranche2_hash: tranche2Hash,
        available_cash: partition.availableCash,
        gross_sell_value: partition.grossSellValue,
        gross_buy_value: partition.grossBuyValue,
        projected_credit: partition.projectedCredit,
        settlement_wait_minutes: partition.settlementWaitMinutes,
        expires_at: expiresAt.toISOString(),
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      })
      .select('*')
      .single();

    if (dbError) {
      console.warn('Warning: Could not save two-stage state row to database:', dbError.message);
    }

    // 8. Record Immutable Audit Event
    await recordRebalanceAuditEvent({
      runId,
      userId: user.id,
      market: 'INDIA',
      eventType: 'PROPOSAL_GENERATED',
      payload: {
        portfolio_id,
        broker,
        mode: partition.mode,
        plan_hash: tranche1Handoff.plan_hash,
        gross_sell_value: partition.grossSellValue,
        gross_buy_value: partition.grossBuyValue,
        projected_credit: partition.projectedCredit,
        shortfall: partition.shortfall,
      },
    });

    const handoffId = tranche1Handoff.handoff.handoff_id;

    return NextResponse.json({
      success: true,
      run_id: runId,
      mode: partition.mode,
      status: 'TRANCHE_1_PENDING',
      handoff_id: handoffId,
      review_url: `/rebalance/${handoffId}`,
      available_cash: partition.availableCash,
      gross_sell_value: partition.grossSellValue,
      gross_buy_value: partition.grossBuyValue,
      projected_credit: partition.projectedCredit,
      shortfall: partition.shortfall,
      expires_at: expiresAt.toISOString(),
    }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({
      success: false,
      code: error.code || 'INDIA_REBALANCE_ERROR',
      error: error instanceof Error ? error.message : 'Unknown rebalance error',
    }, { status: error.status || 422 });
  }
}
