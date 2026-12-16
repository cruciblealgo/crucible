import { NextRequest, NextResponse } from 'next/server';
import { requireCronSecret } from '@/lib/cron-auth';
import {
  dispatchMorningMarketNote,
  dispatchEveningMarketWrap,
  dispatchLiveBrokerMorningAlerts,
  dispatchDailyPaperBotDigests,
  dispatchUSMorningMarketNote,
  dispatchUSEveningMarketWrap,
} from '@/lib/market-email-dispatcher';
import { sweepAndDispatchRebalanceSentinel } from '@/lib/rebalance-email-dispatcher';
import { isSelfHostedEmailsEnabled } from '@/lib/self-hosted';

export const dynamic = 'force-dynamic';

export type AutomationTrigger =
  | 'NSE_PRE'
  | 'NSE_POST'
  | 'LIVE_BROKER'
  | 'PAPER_DAILY'
  | 'US_PRE'
  | 'US_POST'
  | 'REBALANCE'
  | 'OUTSIDE_SCHEDULE';

function resolveCurrentTrigger(requested?: string | null): AutomationTrigger {
  if (
    requested &&
    ['NSE_PRE', 'NSE_POST', 'LIVE_BROKER', 'PAPER_DAILY', 'US_PRE', 'US_POST', 'REBALANCE'].includes(
      requested.toUpperCase()
    )
  ) {
    return requested.toUpperCase() as AutomationTrigger;
  }

  const now = new Date();
  const utcHour = now.getUTCHours();
  const utcMinute = now.getUTCMinutes();
  const timeNum = utcHour * 60 + utcMinute;

  // 02:45 UTC = 165 mins (08:15 AM IST) -> Live Broker Reconnect Alert (Only live accounts)
  if (timeNum >= 150 && timeNum < 185) return 'LIVE_BROKER';
  // 03:15 UTC = 195 mins (08:45 AM IST) -> Morning Pre-Market Perspective (All registered users)
  if (timeNum >= 185 && timeNum <= 240) return 'NSE_PRE';
  // 10:15 UTC = 615 mins (03:45 PM IST) -> Evening Post-Market Wrap (All registered users)
  if (timeNum >= 600 && timeNum < 645) return 'NSE_POST';
  // 10:45 UTC = 645 mins (04:15 PM IST) -> Paper Bot Daily Digest (10-Day test window)
  if (timeNum >= 645 && timeNum <= 720) return 'PAPER_DAILY';
  // 13:45 UTC = 825 mins (08:45 AM EST / 19:15 IST) -> US Morning Pre-Market Note
  if (timeNum >= 810 && timeNum < 870) return 'US_PRE';
  // 21:15 UTC = 1275 mins (04:15 PM EST / 02:45 IST) -> US Evening Post-Market Wrap
  if (timeNum >= 1260 && timeNum < 1320) return 'US_POST';

  // Strict Protection: Do NOT default to sending emails if called outside active market windows
  return 'OUTSIDE_SCHEDULE';
}

/**
 * Universal Time-Based Market Sentinel & Bot Automation Dispatcher
 * Strictly segments emails by time and target audience:
 * - NSE_PRE (08:45 AM IST): Broker-grade morning outlook to all registered users.
 * - NSE_POST (03:45 PM IST): End-of-day market wrap to all registered users.
 * - LIVE_BROKER (08:15 AM IST): Reconnect alert ONLY for users with active live broker bots.
 * - PAPER_DAILY (04:15 PM IST): 10-day daily performance update & 10-day inactivity timeout.
 * - US_PRE (08:45 AM EST / 19:15 IST): Wall Street morning note to all registered users.
 * - US_POST (04:15 PM EST / 02:45 IST next day): Wall Street closing bell wrap to all registered users.
 * - REBALANCE: Portfolio cadence & drift check.
 */
// In-memory idempotency cache: Prevents duplicate dispatches if cron triggers retry rapidly
const IDEMPOTENCY_WINDOW_MS = 3 * 60 * 1000; // 3 minutes
const lastExecutionTimes = new Map<AutomationTrigger, number>();

export async function GET(req: NextRequest) {
  const denied = await requireCronSecret(req);
  if (denied) return denied;

  const forceDispatch = req.nextUrl.searchParams.get('force') === 'true';
  if (!forceDispatch && !isSelfHostedEmailsEnabled()) {
    return NextResponse.json({
      success: true,
      skipped: true,
      status: 'SELF_HOSTED_DISABLED',
      message: 'Automated market-brief & marketing email crons are disabled in SELF_HOSTED mode.',
      timestamp: new Date().toISOString(),
    });
  }

  const trigger = resolveCurrentTrigger(req.nextUrl.searchParams.get('market'));
  const cursorParam = Number(req.nextUrl.searchParams.get('cursor') || 0);
  const limitParam = Number(req.nextUrl.searchParams.get('limit') || 0);
  const dispatchOpts = {
    cursor: Number.isFinite(cursorParam) && cursorParam > 0 ? cursorParam : 0,
    limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined,
  };
  const timestamp = new Date().toISOString();

  // Idempotency guard: protect users from receiving duplicate emails on rapid workflow retries
  const lastRun = lastExecutionTimes.get(trigger);
  const now = Date.now();
  const force = req.nextUrl.searchParams.get('force') === 'true';

  if (!force && lastRun && (now - lastRun) < IDEMPOTENCY_WINDOW_MS) {
    return NextResponse.json({
      success: true,
      trigger,
      status: 'IDEMPOTENT_SKIPPED',
      message: `Trigger ${trigger} was already dispatched ${Math.round((now - lastRun) / 1000)}s ago. Skipping duplicate run.`,
      timestamp,
    });
  }

  lastExecutionTimes.set(trigger, now);

  try {
    switch (trigger) {
      case 'LIVE_BROKER': {
        const result = await dispatchLiveBrokerMorningAlerts();
        return NextResponse.json({
          success: true,
          trigger: 'LIVE_BROKER',
          description: 'Morning broker renewal alert dispatched ONLY to users with active live accounts',
          dispatched: result.sent,
          timestamp,
        });
      }

      case 'NSE_PRE': {
        const result = await dispatchMorningMarketNote(dispatchOpts);
        if (result.error) {
          return NextResponse.json({ success: false, trigger: 'NSE_PRE', error: result.error, timestamp }, { status: 502 });
        }
        return NextResponse.json({
          success: true,
          trigger: 'NSE_PRE',
          description: 'Morning pre-market perspective note dispatched to eligible users',
          dispatched: result.sent,
          totalEligible: result.total,
          nextCursor: result.nextCursor,
          timestamp,
        });
      }

      case 'NSE_POST': {
        const result = await dispatchEveningMarketWrap(dispatchOpts);
        if (result.error) {
          return NextResponse.json({ success: false, trigger: 'NSE_POST', error: result.error, timestamp }, { status: 502 });
        }
        return NextResponse.json({
          success: true,
          trigger: 'NSE_POST',
          description: 'Evening post-market wrap note dispatched to eligible users',
          dispatched: result.sent,
          totalEligible: result.total,
          nextCursor: result.nextCursor,
          timestamp,
        });
      }

      case 'PAPER_DAILY': {
        const result = await dispatchDailyPaperBotDigests();
        return NextResponse.json({
          success: true,
          trigger: 'PAPER_DAILY',
          description: '10-day paper bot performance digest dispatched to bot owners',
          dispatched: result.updated,
          autoExpiredInactivity: result.expired,
          timestamp,
        });
      }

      case 'US_PRE': {
        const result = await dispatchUSMorningMarketNote(dispatchOpts);
        if (result.error) {
          return NextResponse.json({ success: false, trigger: 'US_PRE', error: result.error, timestamp }, { status: 502 });
        }
        return NextResponse.json({
          success: true,
          trigger: 'US_PRE',
          description: 'Wall Street pre-market perspective note dispatched to eligible users',
          dispatched: result.sent,
          totalEligible: result.total,
          nextCursor: result.nextCursor,
          timestamp,
        });
      }

      case 'US_POST': {
        const result = await dispatchUSEveningMarketWrap(dispatchOpts);
        if (result.error) {
          return NextResponse.json({ success: false, trigger: 'US_POST', error: result.error, timestamp }, { status: 502 });
        }
        return NextResponse.json({
          success: true,
          trigger: 'US_POST',
          description: 'Wall Street closing wrap note dispatched to eligible users',
          dispatched: result.sent,
          totalEligible: result.total,
          nextCursor: result.nextCursor,
          timestamp,
        });
      }

      case 'REBALANCE': {
        const result = await sweepAndDispatchRebalanceSentinel();
        return NextResponse.json({
          success: true,
          trigger: 'REBALANCE',
          description: 'Portfolio cadence and drift tolerance check sweep executed',
          scanned: result.scanned,
          dispatched: result.dispatched,
          skipped: result.skipped,
          errors: result.errors,
          timestamp,
        });
      }

      case 'OUTSIDE_SCHEDULE': {
        return NextResponse.json({
          success: true,
          trigger: 'OUTSIDE_SCHEDULE',
          description: 'Current UTC time does not match an active market window. Zero emails dispatched.',
          dispatched: 0,
          timestamp,
        });
      }

      default:
        return NextResponse.json({ error: `Unknown trigger: ${trigger}` }, { status: 400 });
    }
  } catch (err: any) {
    console.error(`[Market Sentinel Error - ${trigger}]:`, err);
    const isMissingEnv =
      err?.message?.includes('must be set') ||
      err?.message?.includes('SUPABASE_SERVICE_ROLE_KEY') ||
      err?.message?.includes('key');

    return NextResponse.json(
      {
        success: !isMissingEnv,
        skipped: isMissingEnv,
        trigger,
        error: err?.message || 'Automation dispatch failed',
        timestamp,
      },
      { status: isMissingEnv ? 200 : 500 }
    );
  }
}
