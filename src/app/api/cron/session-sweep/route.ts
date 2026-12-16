import { NextRequest, NextResponse } from 'next/server';
import { requireCronSecret } from '@/lib/cron-auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/cron/session-sweep
 * Runs at 03:30 AM IST (22:00 UTC prev day) — daily SEBI session expiry
 * Marks all non-Dhan broker sessions EXPIRED and pauses dependent strategies.
 */
export async function GET(req: NextRequest) {
  const denied = await requireCronSecret(req);
  if (denied) return denied;

  try {
    const { createServiceClient } = await import('@/lib/supabase/service');
    const sb = createServiceClient();
    const now = new Date().toISOString();

    // 1. Mark expired sessions EXPIRED across all brokers (including 24h Dhan tokens)
    const { data: expiredSessions, error: expireErr } = await sb
      .from('broker_accounts')
      .update({ is_active: false, status: 'EXPIRED', updated_at: now })
      .lt('token_expiry', now)
      .select('user_id, broker_name');

    const pausedBots: string[] = [];
    if (expiredSessions && expireErr === null) {
      for (const session of expiredSessions) {
        const affected = await sb
          .from('active_bots')
          .update({ status: 'PAUSED', pause_reason: 'BROKER_SESSION_EXPIRED' })
          .eq('user_id', session.user_id)
          .eq('broker', session.broker_name)
          .select('id');

        if (affected.data) {
          pausedBots.push(...affected.data.map((b: any) => b.id));
        }
      }
    }

    // 2. Auto-reset daily circuit breakers for the new trading session
    let circuitBreakersReset = 0;
    try {
      const { autoResetDailyCircuitBreakers } = await import('@/lib/intraday-risk-sentinel');
      const resetReport = await autoResetDailyCircuitBreakers();
      circuitBreakersReset = resetReport.totalUnpaused;
    } catch (resetErr) {
      console.warn('[Cron Session Sweep Notice]: Circuit breaker auto-reset notice:', resetErr);
    }

    return NextResponse.json({
      success: true,
      expired_sessions: expiredSessions?.length || 0,
      paused_bots: pausedBots.length,
      circuit_breakers_reset: circuitBreakersReset,
      executed_at: now,
    });
  } catch (err: any) {
    console.error('[Cron Session Sweep Error]:', err);
    return NextResponse.json({ error: err.message || 'Cron job failed' }, { status: 500 });
  }
}