import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { createUsPaperRebalancePreview } from '@/lib/execution/us-rebalance-store';
import { executeUsAsyncRebalance, UsRebalanceExecutionError } from '@/lib/execution/us-async-rebalancer';
import { normalizeUsBrokerCode } from '@/lib/us-execution-client';

export const dynamic = 'force-dynamic';

async function userId() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user?.id) return null;
  return user.id;
}

export async function POST(req: Request) {
  try {
    const owner = await userId();
    if (!owner) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const result = await createUsPaperRebalancePreview(owner, await req.json());
    return NextResponse.json({
      success: true,
      ...result,
      notice: `${String(result.batch.environment || 'PAPER').toUpperCase()} broker-derived preview only. Quotes are not fills and this creates no broker order.`,
    }, { status: 201 });
  } catch (error) {
    return NextResponse.json({
      success: false,
      code: (error as any)?.code || 'REBALANCE_PREVIEW_INVALID',
      error: error instanceof Error ? error.message : 'A valid portfolio preview is required.',
    }, { status: (error as any)?.status || 422 });
  }
}

/**
 * Idempotent, Non-Blocking US Rebalance Execution.
 * Dispatches Stage 1 Sells under PostgreSQL advisory locks.
 * If sells complete within 10s, completes Stage 2 Buys synchronously (200).
 * If sells take longer, transitions to SELL_IN_FLIGHT and hands off to reconciler cron (202).
 */
export async function PUT(req: Request) {
  try {
    const owner = await userId();
    if (!owner) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const { plan_id, plan_hash, state_version = 0 } = body;

    if (!plan_id || !plan_hash) {
      return NextResponse.json({
        success: false,
        code: 'MISSING_REBALANCE_IDENTIFIERS',
        error: 'Both plan_id and plan_hash are required to execute a rebalance under advisory lock.',
      }, { status: 422 });
    }

    // The broker is bound to the persisted plan. It is read back from the
    // batch so the engine can never execute a plan through another broker.
    const service = createServiceClient();
    const { data: batch, error: batchError } = await service
      .from('us_paper_rebalance_batches')
      .select('broker, environment')
      .eq('user_id', owner)
      .eq('plan_id', plan_id)
      .maybeSingle();
    if (batchError || !batch) {
      return NextResponse.json({
        success: false,
        code: 'REBALANCE_BATCH_NOT_FOUND',
        error: 'No approved rebalance batch was found for this plan.',
      }, { status: 404 });
    }

    const result = await executeUsAsyncRebalance({
      userId: owner,
      planId: plan_id,
      planHash: plan_hash,
      stateVersion: Number(state_version),
      mode: String(batch.environment || 'PAPER').toUpperCase() === 'LIVE' ? 'LIVE' : 'PAPER',
      broker: normalizeUsBrokerCode(batch.broker || 'ALPACA'),
    });

    // 202: the batch is still working and the reconciler cron continues it.
    // 200: the batch completed.
    // 409: the batch needs broker reconciliation; it did not complete.
    if (result.status === 'NEEDS_RECOVERY' && !result.asyncHandoff) {
      return NextResponse.json({
        success: false,
        ...result,
        error: 'The rebalance could not be completed automatically. The batch requires broker reconciliation before any further order is placed.',
      }, { status: 409 });
    }

    const httpStatus = result.asyncHandoff ? 202 : 200;

    return NextResponse.json({
      success: true,
      ...result,
    }, { status: httpStatus });
  } catch (error: any) {
    const status = error instanceof UsRebalanceExecutionError ? error.status : 500;
    const code = error instanceof UsRebalanceExecutionError ? error.code : 'REBALANCE_DISPATCH_FAILED';

    return NextResponse.json({
      success: false,
      code,
      error: error instanceof Error ? error.message : 'Unknown rebalance dispatch error',
    }, { status });
  }
}
