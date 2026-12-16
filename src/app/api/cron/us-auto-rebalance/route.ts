import { NextRequest, NextResponse } from 'next/server';
import { requireCronSecret } from '@/lib/cron-auth';
import { sweepUsAutoRebalances } from '@/lib/execution/us-auto-rebalance';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = await requireCronSecret(req);
  if (denied) return denied;

  try {
    const sweep = await sweepUsAutoRebalances();
    return NextResponse.json({
      success: true,
      job: 'US_AUTO_REBALANCE',
      timestamp: new Date().toISOString(),
      ...sweep,
    });
  } catch (error: unknown) {
    return NextResponse.json({
      success: false,
      job: 'US_AUTO_REBALANCE',
      error: error instanceof Error ? error.message : 'US auto-rebalance sweep failed',
    }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  return GET(req);
}
