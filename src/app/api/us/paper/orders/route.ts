import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { executeUsPaperStrategyIntent } from '@/lib/execution/us-paper-strategy';
import { reconcileUsPaperOrder } from '@/lib/execution/us-paper-orders';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const body = await req.json();
    const operationId = req.headers.get('Idempotency-Key') || body.operation_id;
    const result = await executeUsPaperStrategyIntent({ ...body, operation_id: operationId, userId: user.id });
    return NextResponse.json({ success: true, ...result, notice: 'Broker-hosted paper submission evidence; acceptance is not a fill. Reconcile broker status before relying on it.' });
  } catch (error) {
    const status = typeof (error as any)?.status === 'number' ? (error as any).status : (error as any)?.code === 'BROKER_PAPER_REQUIRED' ? 403 : 409;
    return NextResponse.json({ success: false, code: (error as any)?.code || 'US_PAPER_ORDER_FAILED', error: error instanceof Error ? error.message : 'US paper order failed.', issues: (error as any)?.issues }, { status });
  }
}

export async function GET(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const clientOrderId = new URL(req.url).searchParams.get('client_order_id') || '';
    const evidence = await reconcileUsPaperOrder(user.id, clientOrderId);
    return NextResponse.json({ success: true, evidence, notice: 'Broker-hosted paper status; this is not a real exchange execution.' });
  } catch (error) {
    const status = typeof (error as any)?.status === 'number' ? (error as any).status : (error as any)?.code === 'BROKER_PAPER_REQUIRED' ? 403 : 409;
    return NextResponse.json({ success: false, code: (error as any)?.code || 'US_PAPER_RECONCILIATION_FAILED', error: error instanceof Error ? error.message : 'US paper reconciliation failed.' }, { status });
  }
}
