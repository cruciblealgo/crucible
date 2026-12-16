import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { recordRebalanceAuditEvent } from '@/lib/portfolio/system-guard';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(req: Request, context: RouteContext) {
  try {
    const { id: rebalanceId } = await context.params;

    // 1. Authenticate user
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user?.id) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const confirmationMethod = body.confirmation_method || 'USER_TPIN_CONFIRMED';

    // 2. Load rebalance record
    const serviceClient = createServiceClient();
    const { data: record, error: fetchError } = await serviceClient
      .from('india_two_stage_rebalances')
      .select('*')
      .eq('id', rebalanceId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (fetchError || !record) {
      return NextResponse.json({ success: false, error: 'Rebalance run not found or unowned.' }, { status: 404 });
    }

    // If already in SETTLEMENT_WAIT or beyond, return current state idempotently
    if (record.status === 'SETTLEMENT_WAIT' || record.status === 'TRANCHE_2_READY' || record.status === 'COMPLETED') {
      return NextResponse.json({
        success: true,
        status: record.status,
        settlement_release_at: record.settlement_release_at,
        message: `Tranche 1 is already verified. Current state: ${record.status}.`,
      });
    }

    if (record.status !== 'TRANCHE_1_PENDING' && record.status !== 'TRANCHE_1_SUBMITTED') {
      return NextResponse.json({
        success: false,
        error: `INVALID_STATE_TRANSITION: Cannot verify Tranche 1 from state '${record.status}'.`,
      }, { status: 409 });
    }

    // 3. Compute 15-minute cooling release window
    const now = new Date();
    const waitMinutes = Number(record.settlement_wait_minutes || 15);
    const releaseAt = new Date(now.getTime() + waitMinutes * 60 * 1000);

    // 4. Update status in database
    const { error: updateError } = await serviceClient
      .from('india_two_stage_rebalances')
      .update({
        status: 'SETTLEMENT_WAIT',
        settlement_release_at: releaseAt.toISOString(),
        updated_at: now.toISOString(),
      })
      .eq('id', rebalanceId);

    if (updateError) {
      throw new Error(`Failed to advance state to SETTLEMENT_WAIT: ${updateError.message}`);
    }

    // 5. Record immutable audit events
    await recordRebalanceAuditEvent({
      runId: rebalanceId,
      userId: user.id,
      market: 'INDIA',
      eventType: 'TRANCHE_1_VERIFIED',
      payload: {
        confirmation_method: confirmationMethod,
        verified_at: now.toISOString(),
        settlement_release_at: releaseAt.toISOString(),
      },
    });

    await recordRebalanceAuditEvent({
      runId: rebalanceId,
      userId: user.id,
      market: 'INDIA',
      eventType: 'SETTLEMENT_WAIT_STARTED',
      payload: {
        wait_minutes: waitMinutes,
        release_at: releaseAt.toISOString(),
      },
    });

    return NextResponse.json({
      success: true,
      status: 'SETTLEMENT_WAIT',
      settlement_release_at: releaseAt.toISOString(),
      message: `Tranche 1 execution verified via ${confirmationMethod}. Cooling period active until ${releaseAt.toLocaleTimeString()}.`,
    });
  } catch (error: any) {
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to verify Tranche 1',
    }, { status: 500 });
  }
}
