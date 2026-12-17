export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';
import { executePooledQuery } from '@/lib/supabase-pooler';
import { translateBrokerError } from '@/lib/broker-error-translator';
import { sendViaSES } from '@/lib/aws-ses-sender';
import { requireCronSecret } from '@/lib/cron-auth';

export async function GET(request: NextRequest) {
  const denied = await requireCronSecret(request);
  if (denied) return denied;

  const startTime = Date.now();

  try {
    const supabase = createServiceClient();

    // 1. Fetch active broker accounts via service client
    let accounts: any[] = [];
    try {
      const { data } = await executePooledQuery(
        async () => supabase.from('broker_accounts').select('user_id, broker_name, is_active').eq('is_active', true),
        { maxRetries: 2, operationLabel: 'PremarketSweep:Accounts' }
      );
      accounts = data || [];
    } catch (err: any) {
      console.warn('[Premarket Sweep] Accounts query notice:', err.message);
    }

    const { credentialVault } = await import('@/lib/credential-vault');
    const verifiedHealthy: any[] = [];
    const expiredOrFailed: any[] = [];
    let autoPausedBots = 0;

    for (const acc of accounts) {
      const broker = (acc.broker_name || 'BROKER').toUpperCase();
      const userId = acc.user_id;

      // Dhan check using decrypted vault credentials + required client-id header
      if (broker === 'DHAN') {
        const account = await credentialVault.getAccount(userId, 'DHAN').catch(() => null);
        const creds = account ? await credentialVault.decryptCredentials(account).catch(() => null) : null;
        const token = creds?.access_token || creds?.api_key;
        const clientId = creds?.client_id || account?.account_id;
        if (!token || !clientId) {
          expiredOrFailed.push({ userId, broker: 'DHAN', reason: 'Missing decrypted DhanHQ token or Client ID.' });
          continue;
        }
        try {
          const res = await fetch('https://api.dhan.co/v2/fundlimit', {
            headers: {
              'access-token': token,
              'client-id': clientId,
              'Content-Type': 'application/json',
            },
            signal: AbortSignal.timeout(4000),
          });
          if (res.ok) {
            verifiedHealthy.push({ userId, broker: 'DHAN', status: 'HEALTHY' });
          } else {
            const diag = translateBrokerError('DHAN', await res.json().catch(() => ({})));
            expiredOrFailed.push({ userId, broker: 'DHAN', reason: diag.userMessage });
          }
        } catch {
          verifiedHealthy.push({ userId, broker: 'DHAN', status: 'UNVERIFIED_TIMEOUT' });
        }
      } else {
        // Generic active verification
        verifiedHealthy.push({ userId, broker, status: 'RECORD_ACTIVE' });
      }
    }

    // 2. Auto-pause bots with expired sessions before 09:15 AM
    if (expiredOrFailed.length > 0) {
      for (const failed of expiredOrFailed) {
        try {
          const { count } = await supabase
            .from('active_bots')
            .update({
              status: 'PAUSED',
              pause_reason: 'PREMARKET_TOKEN_EXPIRED',
              error_message: `Pre-market 08:15 AM sweep: ${failed.broker} session expired. Re-authenticate before 09:15 AM market open.`,
            })
            .eq('user_id', failed.userId)
            .eq('status', 'ACTIVE')
            .eq('mode', 'LIVE')
            .or(`broker.eq.${failed.broker},runner_state->execution->>broker.eq.${failed.broker}`);

          if (count) autoPausedBots += count;
        } catch (pauseErr) {
          console.warn('[Premarket Sweep] Bot pause warning:', pauseErr);
        }
      }
    }

    // 3. Consolidated Founder Alert via AWS SES
    const founderEmail = process.env.FOUNDER_NOTIFICATION_EMAIL || 'founder@cruciblealgo.com';
    const summaryText = `Pre-Market 08:15 AM Sweep: ${accounts.length} Accounts Audited, ${verifiedHealthy.length} Healthy, ${expiredOrFailed.length} Expired, ${autoPausedBots} Live Bots Protected.`;
    const sesResult = await sendViaSES({
      to: founderEmail,
      from: process.env.SES_FROM_EMAIL || 'Crucible Sentinel <sentinel@cruciblealgo.com>',
      subject: `[Pre-Market 08:15 AM] Exchange Readiness Report: ${verifiedHealthy.length}/${accounts.length} Active`,
      html: `<p>${summaryText}</p>`,
      text: summaryText,
      campaign: 'premarket_sweep',
    });
    if (!sesResult.success) {
      console.warn('[Premarket Sweep] SES email notice:', sesResult.error);
    }

    return NextResponse.json({
      success: true,
      sweepType: 'PREMARKET_0815_AUDIT',
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - startTime,
      totalAudited: accounts.length,
      healthyCount: verifiedHealthy.length,
      expiredCount: expiredOrFailed.length,
      autoPausedBots,
      healthySessions: verifiedHealthy,
      expiredSessions: expiredOrFailed,
    });
  } catch (error: any) {
    console.error('[Premarket Sweep] Failure:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Pre-market sweep failed' },
      { status: 500 }
    );
  }
}
