import { NextRequest, NextResponse } from 'next/server';
import { sweepAndDispatchRebalanceSentinel } from '@/lib/rebalance-email-dispatcher';
import { requireCronSecret } from '@/lib/cron-auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = await requireCronSecret(req);
  if (denied) return denied;

  try {
    const sweep = await sweepAndDispatchRebalanceSentinel();
    return NextResponse.json({
      success: true,
      job: 'REBALANCE_SENTINEL',
      timestamp: new Date().toISOString(),
      ...sweep,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Rebalance sentinel execution failed' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  return GET(req);
}

