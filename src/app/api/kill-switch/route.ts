import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { secureLog } from '@/lib/secure-logger';
import { validateAndSanitize, KillSwitchSchema } from '@/lib/api-validation';
import {
  executeUniversalKillSwitch, RUNNER_INCOMPLETE, RUNNER_NOT_CONFIGURED, RUNNER_VERIFIED,
} from '@/lib/broker-killswitch-executor';

export const dynamic = 'force-dynamic';

const KILLSWITCH_SECRET = process.env.KILLSWITCH_SECRET || '';
const KILLSWITCH_SERVICE_USER_IDS = new Set(
  (process.env.KILLSWITCH_SERVICE_USER_ID || '').split(',').map((id) => id.trim()).filter(Boolean),
);

async function pauseSubscriptions(userId: string): Promise<number> {
  try {
    const serviceClient = createServiceClient();
    const { data } = await serviceClient
      .from('subscriptions')
      .update({ status: 'inactive', updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('status', 'active');

    return (data || []).length;
  } catch (err: any) {
    console.error('[KillSwitch PauseSubs]:', err);
    return 0;
  }
}

async function writeAudit(userId: string, action: string, payload: any, req: Request) {
  try {
    const serviceClient = createServiceClient();
    await serviceClient
      .from('admin_audit_log')
      .insert({
        user_id: userId,
        action,
        details: payload,
        ip_address: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown',
      });
  } catch (err) {
    console.warn('[KillSwitch Audit Notice]:', err);
  }
}

export async function POST(req: Request) {
  const executedAt = new Date().toISOString();
  let userId = 'unknown';

  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    // Direct service auth is bound to an explicit server-side tenant allowlist.
    // Browser calls always use the session identity; body.user_id is never authoritative.
    const authHeader = req.headers.get('authorization') || '';
    const killswitchHeader = req.headers.get('x-killswitch-auth') || '';
    const suppliedSecret = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : killswitchHeader;
    const directServiceAuth = Boolean(KILLSWITCH_SECRET && suppliedSecret === KILLSWITCH_SECRET);

    if (directServiceAuth) {
      if (KILLSWITCH_SERVICE_USER_IDS.size === 0) {
        return NextResponse.json({ error: 'Direct kill-switch service access is not configured.' }, { status: 403 });
      }
      if (KILLSWITCH_SERVICE_USER_IDS.size > 1) {
        return NextResponse.json({ error: 'Direct kill-switch service access requires one explicit tenant mapping.' }, { status: 503 });
      }
      userId = [...KILLSWITCH_SERVICE_USER_IDS][0];
    } else {
      const supabase = await createClient();
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      userId = user.id;
    }

    const validation = validateAndSanitize(KillSwitchSchema, body);
    if (!validation.success) {
      return NextResponse.json({ error: 'Invalid payload', details: validation.errors }, { status: 422 });
    }

    const { reason, broker_name } = validation.data;

    // Named live-broker requests cannot trigger account-wide paper, runner, or subscription effects.
    const normalizedBroker = (broker_name || 'ALL').toUpperCase();
    const paperInScope = normalizedBroker === 'ALL' || normalizedBroker === 'PAPER';
    const [killReport, pausedCount] = await Promise.all([
      executeUniversalKillSwitch(userId, broker_name),
      paperInScope ? pauseSubscriptions(userId) : Promise.resolve(0),
    ]);

    const runnerResult = killReport.brokerResults.find((result) => result.broker === 'PAPER_RUNNER');
    const gcpDispatchStatus = runnerResult
      ? runnerResult.success ? RUNNER_VERIFIED : RUNNER_INCOMPLETE
      : paperInScope ? RUNNER_NOT_CONFIGURED : 'GCP_NOT_REQUIRED';
    const gcpFailed = paperInScope && gcpDispatchStatus === RUNNER_INCOMPLETE;
    const overallSuccess = killReport.overallSuccess && !gcpFailed;
    const auditPayload = {
      action: 'KILL_SWITCH_EXECUTED',
      user_id: userId,
      reason: reason || 'Emergency kill switch engaged',
      executed_at: executedAt,
      deployments_stopped: killReport.deploymentsHalted,
      subscriptions_paused: pausedCount,
      gcp_dispatch_status: gcpDispatchStatus,
      orders_cancelled: killReport.totalOrdersCancelled,
      positions_flattened: killReport.totalPositionsFlattened,
      broker_results: killReport.brokerResults,
      overall_success: overallSuccess,
    };

    await writeAudit(userId, 'KILL_SWITCH_EXECUTED', auditPayload, req);

    // 2. Dispatch Emergency Kill Switch Alert to User's Email, Telegram, and In-App Hub
    if (userId && userId !== 'system') {
      try {
        const { dispatchNotification } = await import('@/lib/notification-dispatcher');
        await dispatchNotification({
          userId,
          event: 'KILL_SWITCH',
          title: overallSuccess ? '🚨 KILL SWITCH VERIFIED: Positions Flat' : '⚠️ KILL SWITCH INCOMPLETE: Manual Review Required',
          body: overallSuccess
            ? `Trading is halted and broker positions were verified flat. Orders cancelled: ${killReport.totalOrdersCancelled}.`
            : `Trading is halted, but broker liquidation is incomplete. Review broker orders and positions before resetting. Reason: ${reason || 'Manual kill switch activated'}.`,
          broker: broker_name || 'ALL',
          actionUrl: '/settings',
        });
      } catch (notifErr: any) {
        secureLog.warn('KillSwitch: notification dispatch warning', { error: notifErr?.message });
      }
    }

    const latencyMs = Date.now() - new Date(executedAt).getTime();

    secureLog.warn('KILL SWITCH EXECUTED', {
      userId,
      reason: reason || 'Manual trigger',
      latencyMs
    });

    return NextResponse.json({
      success: overallSuccess,
      code: overallSuccess ? 'KILL_SWITCH_VERIFIED' : 'KILL_SWITCH_INCOMPLETE',
      message: overallSuccess
        ? 'Kill switch completed and broker positions were verified flat.'
        : 'Kill switch is incomplete. Trading remains halted; review broker orders and positions before resetting.',
      report: killReport,
      gcpDispatchStatus,
      audit: { ...auditPayload, overall_success: overallSuccess },
      latency_ms: latencyMs,
    }, { status: overallSuccess ? 200 : 502 });
  } catch (err: any) {
    console.error('[KillSwitch Error]:', err);
    secureLog.error('KillSwitch', { error: err.message, userId });
    return NextResponse.json(
      { error: 'Failed to execute kill switch', details: err.message },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const serviceClient = createServiceClient();
    const { data: riskLimits, error: riskError } = await serviceClient
      .from('user_risk_limits')
      .select('blocked_symbols')
      .eq('user_id', user.id)
      .maybeSingle();
    if (riskError) return NextResponse.json({ error: 'Unable to verify the trading halt state.' }, { status: 503 });
    const remainingBlocks = (riskLimits?.blocked_symbols || []).filter((symbol: string) => symbol !== '*ALL_TRADING_HALTED*');
    const { error: clearError } = await serviceClient
      .from('user_risk_limits')
      .update({ blocked_symbols: remainingBlocks, updated_at: new Date().toISOString() })
      .eq('user_id', user.id);
    if (clearError) return NextResponse.json({ error: 'Unable to clear the trading halt.' }, { status: 500 });
    const { resetUserRiskCircuitBreaker } = await import('@/lib/intraday-risk-sentinel');
    const result = await resetUserRiskCircuitBreaker(user.id, `USER_${user.email || user.id}`);

    return NextResponse.json({
      success: true,
      message: result.message,
      unpausedCount: result.unpausedCount,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to reset circuit breaker' }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json(
    { error: 'Kill switch accepts POST (to trigger) or PATCH (to reset circuit breaker) requests with valid authentication.' },
    { status: 405 }
  );
}
