import { NextRequest, NextResponse } from 'next/server';
import { sweepIntradayRiskSentinel, evaluateUserIntradayRisk } from '@/lib/intraday-risk-sentinel';
import { requireCronSecret } from '@/lib/cron-auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = await requireCronSecret(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const targetUserId = searchParams.get('user_id');

  try {
    if (targetUserId) {
      const singleResult = await evaluateUserIntradayRisk(targetUserId);
      return NextResponse.json({
        success: true,
        type: 'SINGLE_USER_CHECK',
        data: singleResult,
      });
    }

    const sweepResult = await sweepIntradayRiskSentinel();
    return NextResponse.json({
      success: true,
      type: 'FLEET_RISK_SWEEP',
      timestamp: new Date().toISOString(),
      ...sweepResult,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Risk sentinel sweep failed' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  return GET(req);
}

