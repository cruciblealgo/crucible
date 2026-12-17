import { NextRequest, NextResponse } from 'next/server';
import { requireCronSecret } from '@/lib/cron-auth';
import { sweepActivePaperBots } from '@/lib/execution/paper-bot-runner';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = await requireCronSecret(req);
  if (denied) return denied;

  try {
    const result = await sweepActivePaperBots();
    return NextResponse.json({
      success: true,
      job: 'PAPER_BOTS_SWEEP',
      timestamp: new Date().toISOString(),
      ...result,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        job: 'PAPER_BOTS_SWEEP',
        error: error instanceof Error ? error.message : 'Paper bots sweep failed',
      },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  return GET(req);
}
