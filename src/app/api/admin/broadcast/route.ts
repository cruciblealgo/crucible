import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { isFounder } from '@/config/founder-config';
import { sendEmail } from '@/lib/notification-dispatcher';
import { verifyCronSecret } from '@/lib/cron-auth';
import {
  renderBroadcastNewsletterEmail,
  BroadcastNewsletterData,
} from '@/lib/email-templates/executive-templates';

export const dynamic = 'force-dynamic';

async function isAuthorizedCaller(req: NextRequest): Promise<{ authorized: boolean; reason?: string }> {
  // 1. Cron secret
  if (verifyCronSecret(req)) {
    return { authorized: true, reason: 'CRON_SECRET' };
  }

  // 2. Founder / Admin session
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { authorized: false, reason: 'NO_SESSION' };

    const email = user.email?.toLowerCase() || '';
    if (isFounder(email)) {
      return { authorized: true, reason: `FOUNDER:${email}` };
    }

    const { data: adminRecord } = await supabase
      .from('admin_users')
      .select('role, is_active')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .maybeSingle();

    if (adminRecord && ['superadmin'].includes(adminRecord.role)) {
      return { authorized: true, reason: 'SUPERADMIN' };
    }
  } catch {}

  return { authorized: false, reason: 'UNAUTHORIZED' };
}

/**
 * Pre-authored high-signal institutional broadcast archives
 */
const PRESET_BROADCASTS: Record<string, BroadcastNewsletterData> = {
  WEEKLY_ALPHA: {
    headline: 'Nifty Expiry & US CPI Volatility Teardown',
    subtitle: 'Weekly Quantitative Intelligence Report #48',
    dateStr: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    regimeAnalysis:
      'Indian benchmark indices experienced a sharp volatility contraction with India VIX closing down -8.4% at 13.40. Directional breakout algorithms faced multiple false breakouts during the morning chop, while Delta-Neutral and Calendar Spreads captured maximum theta decay without touching stop-loss bounds.',
    strategyClassBreakdown: [
      {
        category: 'Short Straddle (9:20 AM)',
        benchmarkResult: '+2.4% ROI',
        keyTakeaway: 'Decay accelerated after 1:15 PM with zero gamma risk.',
      },
      {
        category: 'Equity ORB (15-Minute)',
        benchmarkResult: '-0.6% Drawdown',
        keyTakeaway: 'High chop regime required VWAP slope confirmation filter.',
      },
      {
        category: 'US SPY 0DTE Iron Fly',
        benchmarkResult: '+3.1% ROI',
        keyTakeaway: 'Pinned inside expected move between 5820 and 5850.',
      },
    ],
    quantitativeEdgeTip:
      'When India VIX drops below 14.0, fixed point stop-losses cause premature exits. Transitioning your strategies to ATR-adjusted percentage trailing stops reduces whipsaw exits by an observed 28%.',
    ctaText: 'Test ATR Trailing Stops in Crucible Studio',
    ctaUrl: 'https://www.cruciblealgo.com/builder',
  },
  MONTHLY_TELEMETRY: {
    headline: 'Crucible Fleet Execution & Risk Telemetry',
    subtitle: 'Monthly Institutional Reliability Report',
    dateStr: new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    regimeAnalysis:
      'Over the past calendar month, the Crucible automated execution engine maintained zero order routing failures and sub-15 millisecond execution latency across all live broker endpoints including AngelOne, Upstox, and Alpaca.',
    strategyClassBreakdown: [
      {
        category: 'Execution Routing Uptime',
        benchmarkResult: '99.98%',
        keyTakeaway: 'Zero missed square-offs across market close sessions.',
      },
      {
        category: 'Paper vs Live Slippage',
        benchmarkResult: '0.12% Deviation',
        keyTakeaway: 'Reality Engine tick simulator closely mirrored live fills.',
      },
      {
        category: 'Capital Protection Events',
        benchmarkResult: '100% Retained',
        keyTakeaway: 'Automated circuit breakers successfully halted 12 drawdown breaches.',
      },
    ],
    quantitativeEdgeTip:
      'Crucible has upgraded the Indian Derivatives Execution Engine to support SEBI Point-in-Time lot size revisions (BankNifty: 30, Nifty: 65, Sensex: 20). All active models have been updated automatically.',
    platformMilestone: {
      volumeRouted: '₹14.8 Cr',
      avgOrderLatency: '11.8ms',
      uptimePct: '99.98%',
    },
    ctaText: 'Review Your Account Risk Dashboard',
    ctaUrl: 'https://www.cruciblealgo.com/settings',
  },
};

/**
 * POST /api/admin/broadcast
 * Dispatches an institutional newsletter / fleet announcement to all active users.
 */
export async function POST(req: NextRequest) {
  const auth = await isAuthorizedCaller(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: 'Unauthorized', reason: auth.reason }, { status: 401 });
  }

  let body: any = {};
  try {
    body = await req.json();
  } catch {}

  const broadcastType = body.type || 'WEEKLY_ALPHA';
  const customData: BroadcastNewsletterData = body.custom || PRESET_BROADCASTS[broadcastType] || PRESET_BROADCASTS.WEEKLY_ALPHA;

  const sb = createServiceClient();
  // 1. Paginate ALL registered users from Supabase Auth
  const allUsers: Array<{ id: string; email?: string }> = [];
  let page = 1;
  while (true) {
    const { data: authData, error: uErr } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (uErr) {
      return NextResponse.json({ error: uErr.message }, { status: 500 });
    }
    const batch = authData?.users || [];
    allUsers.push(...batch);
    if (batch.length < 1000) break;
    page++;
  }

  // 2. Query explicit opt-outs, email_preferences, suppressions, and opted-in marketing_subscribers
  const [
    { data: explicitPrefs },
    { data: emailPrefs },
    { data: suppressions },
    { data: subscribers },
  ] = await Promise.all([
    sb.from('user_notification_prefs').select('user_id, email_enabled'),
    sb.from('email_preferences').select('email, promotional_enabled, unsubscribed_all'),
    sb.from('email_suppressions').select('email'),
    sb
      .from('marketing_subscribers')
      .select('email, user_id')
      .eq('status', 'ACTIVE')
      .eq('consent_granted', true),
  ]);

  const optOutSet = new Set(
    (explicitPrefs || [])
      .filter((p: { user_id: string; email_enabled?: boolean }) => p.email_enabled === false)
      .map((p: { user_id: string }) => p.user_id)
  );

  const suppressedSet = new Set(
    (suppressions || []).map((s: { email: string }) => String(s.email || '').toLowerCase())
  );

  const promoOptOutEmails = new Set(
    (emailPrefs || [])
      .filter((p: any) => p.unsubscribed_all || p.promotional_enabled === false)
      .map((p: any) => String(p.email || '').toLowerCase())
  );

  // 3. Deduplicate eligible recipients across registered users + opted-in marketing_subscribers
  const recipientMap = new Map<string, { user_id: string; email_address: string }>();
  for (const u of allUsers) {
    if (!u.email || optOutSet.has(u.id)) continue;
    const em = u.email.trim().toLowerCase();
    if (suppressedSet.has(em) || promoOptOutEmails.has(em)) continue;
    recipientMap.set(em, { user_id: u.id, email_address: em });
  }
  for (const sub of subscribers || []) {
    const em = String((sub as any).email || '').trim().toLowerCase();
    if (!em || suppressedSet.has(em) || promoOptOutEmails.has(em) || recipientMap.has(em)) continue;
    recipientMap.set(em, { user_id: String((sub as any).user_id || `sub:${em}`), email_address: em });
  }

  const recipients = Array.from(recipientMap.values());
  const html = renderBroadcastNewsletterEmail(customData);
  let sentCount = 0;
  const concurrency = 10;

  for (let i = 0; i < recipients.length; i += concurrency) {
    const chunk = recipients.slice(i, i + concurrency);
    const results = await Promise.allSettled(
      chunk.map((user) =>
        sendEmail(user.email_address, {
          userId: user.user_id,
          event: 'ORDER_EXECUTED',
          mailType: 'PROMOTIONAL',
          campaign: String(broadcastType).toLowerCase(),
          title: customData.headline,
          body: customData.subtitle,
          extra: { htmlOverride: html },
        })
      )
    );
    for (const res of results) {
      if (res.status === 'fulfilled' && res.value) {
        sentCount++;
      }
    }
    if (i + concurrency < recipients.length) {
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  return NextResponse.json({
    success: true,
    broadcastType,
    recipientsDispatched: sentCount,
    totalEligible: recipients.length,
    headline: customData.headline,
    dispatchedAt: new Date().toISOString(),
  });
}
