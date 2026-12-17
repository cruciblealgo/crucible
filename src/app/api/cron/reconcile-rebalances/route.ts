import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';
import { persistBrokerHandoff } from '@/lib/portfolio/broker-basket-handoff';
import { recordRebalanceAuditEvent } from '@/lib/portfolio/system-guard';
import type { IndiaBrokerId } from '@/lib/portfolio/broker-basket-contract';
import { reconcileUsInFlightBatch } from '@/lib/execution/us-rebalance-reconciler';
import { requireCronSecret } from '@/lib/cron-auth';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const denied = await requireCronSecret(req);
  if (denied) return denied;

  try {

    const serviceClient = createServiceClient();
    const now = new Date();
    const nowIso = now.toISOString();

    const results = {
      india_matured_to_tranche2: 0,
      india_expired: 0,
      us_reconciled_completed: 0,
      us_recovery_required: 0,
      us_still_in_flight: 0,
      us_claim_contended: 0,
    };

    // =========================================================================
    // 2. INDIA TWO-STAGE RECONCILIATION
    // =========================================================================

    // A. Transition SETTLEMENT_WAIT -> TRANCHE_2_READY when cooling window has elapsed
    const { data: maturedRows, error: maturedErr } = await serviceClient
      .from('india_two_stage_rebalances')
      .select('*')
      .eq('status', 'SETTLEMENT_WAIT')
      .lte('settlement_release_at', nowIso)
      .limit(50);

    if (!maturedErr && maturedRows && maturedRows.length > 0) {
      for (const row of maturedRows) {
        if (!row.tranche2_plan || !row.tranche2_plan.legs || row.tranche2_plan.legs.length === 0) {
          await serviceClient
            .from('india_two_stage_rebalances')
            .update({ status: 'COMPLETED', updated_at: nowIso })
            .eq('id', row.id);
          continue;
        }

        let tranche2HandoffId: string | null = null;
        try {
          const handoffResult = await persistBrokerHandoff(
            row.user_id,
            row.broker as IndiaBrokerId,
            row.tranche2_plan.legs,
            row.id
          );
          tranche2HandoffId = handoffResult.handoff.handoff_id;
        } catch (hErr: any) {
          console.warn(`Could not create fresh handoff for Tranche 2 (run ${row.id}):`, hErr.message);
        }

        const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();

        await serviceClient
          .from('india_two_stage_rebalances')
          .update({
            status: 'TRANCHE_2_READY',
            tranche2_handoff_id: tranche2HandoffId,
            expires_at: expiresAt,
            updated_at: nowIso,
          })
          .eq('id', row.id);

        await recordRebalanceAuditEvent({
          runId: row.id,
          userId: row.user_id,
          market: 'INDIA',
          eventType: 'TRANCHE_2_READY',
          payload: {
            matured_at: nowIso,
            tranche2_handoff_id: tranche2HandoffId,
            legs_count: row.tranche2_plan.legs.length,
          },
        });

        results.india_matured_to_tranche2++;
      }
    }

    // B. Expire abandoned or unsubmitted rebalances beyond expires_at
    const { data: expiredRows, error: expiredErr } = await serviceClient
      .from('india_two_stage_rebalances')
      .select('id, user_id')
      .in('status', ['TRANCHE_1_PENDING', 'TRANCHE_2_READY'])
      .lte('expires_at', nowIso)
      .limit(50);

    if (!expiredErr && expiredRows && expiredRows.length > 0) {
      for (const row of expiredRows) {
        await serviceClient
          .from('india_two_stage_rebalances')
          .update({ status: 'EXPIRED', updated_at: nowIso })
          .eq('id', row.id);

        await recordRebalanceAuditEvent({
          runId: row.id,
          userId: row.user_id,
          market: 'INDIA',
          eventType: 'REBALANCE_EXPIRED',
          payload: { expired_at: nowIso },
        });

        results.india_expired++;
      }
    }

    // =========================================================================
    // 3. US ASYNC TWO-STAGE RECONCILIATION
    // =========================================================================

    // A reserved batch (SUBMITTING) is only picked up once it is stale: a
    // live engine may still be working on it, and the claim lease decides
    // which worker owns the batch.
    const staleReservedBefore = new Date(now.getTime() - 60_000).toISOString();
    const { data: inFlightUsBatches } = await serviceClient
      .from('us_paper_rebalance_batches')
      .select('*')
      .or(
        `status.in.("SELL_IN_FLIGHT","BUY_IN_FLIGHT"),and(status.eq.SUBMITTING,updated_at.lt.${staleReservedBefore})`,
      )
      .limit(20);

    if (inFlightUsBatches && inFlightUsBatches.length > 0) {
      for (const batch of inFlightUsBatches) {
        try {
          const outcome = await reconcileUsInFlightBatch(batch, { serviceClient, now });
          if (outcome === 'COMPLETED') results.us_reconciled_completed++;
          if (outcome === 'RECOVERY_REQUIRED') results.us_recovery_required++;
          if (outcome === 'SELL_IN_FLIGHT' || outcome === 'BUY_IN_FLIGHT') results.us_still_in_flight++;
          // Another worker owns the batch: it was neither reconciled nor skipped
          // for a broker reason, it simply was not this worker's turn.
          if (outcome === 'SKIPPED') results.us_claim_contended++;
        } catch (bErr: any) {
          // A disabled LIVE batch, temporarily unavailable broker credential, or
          // unavailable risk state must remain resumable rather than being
          // incorrectly reclassified as PAPER.
          console.warn(`Error reconciling US batch ${batch.id}:`, bErr.message);
        }
      }
    }

    return NextResponse.json({
      success: true,
      timestamp: nowIso,
      reconciliation: results,
    });
  } catch (error: any) {
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Reconciliation cron failed',
    }, { status: 500 });
  }
}
