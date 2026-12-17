import { NextRequest, NextResponse } from 'next/server';
import { brokerTokenManager } from '@/lib/broker-token-manager';
import { secureLog } from '@/lib/secure-logger';
import { requireCronSecret } from '@/lib/cron-auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = await requireCronSecret(req);
  if (denied) return denied;

  try {

    secureLog.info('Starting proactive token refresh job');

    const results = await brokerTokenManager.refreshAllExpiringTokens();

    const sanitizedResults = Object.fromEntries(
      Object.entries(results).map(([key, r]) => [
        key,
        {
          success: r.success,
          tokenExpiry: r.tokenExpiry,
          error: r.error,
        },
      ])
    );

    const summary = {
      total: Object.keys(results).length,
      succeeded: Object.values(results).filter(r => r.success).length,
      failed: Object.values(results).filter(r => !r.success).length,
      results: sanitizedResults,
    };

    secureLog.info('Proactive token refresh job completed', { summary });

    return NextResponse.json({
      success: true,
      summary,
    });
  } catch (err: any) {
    secureLog.error('Token refresh cron job failed', { error: err.message });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}