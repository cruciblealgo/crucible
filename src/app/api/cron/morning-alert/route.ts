import { NextRequest, NextResponse } from 'next/server';
import { dispatchMorningReconnectAlerts } from '@/lib/notification-dispatcher';
import { requireCronSecret } from '@/lib/cron-auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/cron/morning-alert
 * Runs at 08:30 AM IST (03:00 UTC) — 45 min before market open
 * Sends reconnect alerts to all users with expired broker sessions + live strategies
 */
export async function GET(req: NextRequest) {
  const denied = await requireCronSecret(req);
  if (denied) return denied;

  try {
    const result = await dispatchMorningReconnectAlerts();

    // Morning alert cron completed - logging handled by monitoring system

    return NextResponse.json({
      success: true,
      alerted_at: new Date().toISOString(),
      alerts_sent: result.sent,
    });
  } catch (err: any) {
    console.error('[Morning Alert Error]:', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
