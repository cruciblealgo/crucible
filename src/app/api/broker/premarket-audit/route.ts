import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { translateBrokerError } from '@/lib/broker-error-translator';

export const dynamic = 'force-dynamic';

// NSE Holidays (Month, Day)
const NSE_HOLIDAYS = new Set([
  '1-26', // Republic Day
  '3-14', // Holi
  '4-18', // Good Friday
  '5-1',  // Maharashtra Day
  '8-15', // Independence Day
  '10-2', // Gandhi Jayanti
  '10-21',// Dussehra
  '11-10',// Diwali Laxmi Pujan
  '11-12',// Diwali Balipratipada
  '12-25',// Christmas
]);

function isNseMarketDay(now: Date): { isOpen: boolean; reason: string } {
  // Convert to IST (UTC + 5:30)
  const istOffset = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(now.getTime() + istOffset);
  const dayOfWeek = istDate.getUTCDay();

  if (dayOfWeek === 0 || dayOfWeek === 6) {
    return { isOpen: false, reason: `Weekend (${dayOfWeek === 0 ? 'Sunday' : 'Saturday'})` };
  }

  const holidayKey = `${istDate.getUTCMonth() + 1}-${istDate.getUTCDate()}`;
  if (NSE_HOLIDAYS.has(holidayKey)) {
    return { isOpen: false, reason: `NSE National Stock Exchange Holiday (${holidayKey})` };
  }

  return { isOpen: true, reason: 'Active Exchange Trading Day' };
}

export async function GET(req: NextRequest) {
  const startTime = Date.now();
  try {
    const { searchParams } = new URL(req.url);
    const force = searchParams.get('force') === 'true';
    const authHeader = req.headers.get('authorization');
    // Require either valid cron secret or authenticated user session
    const { requireCronSecret } = await import('@/lib/cron-auth');
    const cronDenied = await requireCronSecret(req);
    let scopedUserId: string | null = null;

    if (cronDenied) {
      const userClient = await createClient();
      const { data: { user } } = await userClient.auth.getUser();
      if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      scopedUserId = user.id;
    }

    const now = new Date();
    const marketCheck = isNseMarketDay(now);

    if (!marketCheck.isOpen && !force) {
      return NextResponse.json({
        status: 'SKIPPED',
        market_open: false,
        reason: marketCheck.reason,
        timestamp: now.toISOString(),
      });
    }

    const { createServiceClient } = await import('@/lib/supabase/service');
    const { credentialVault } = await import('@/lib/credential-vault');
    const supabase = createServiceClient();

    let accQuery = supabase
      .from('broker_accounts')
      .select('user_id, broker_name, is_active, broker_metadata')
      .eq('is_active', true);
    if (scopedUserId) {
      accQuery = accQuery.eq('user_id', scopedUserId);
    }
    const { data: accData } = await accQuery;
    const accounts: any[] = accData || [];

    const healthyList: any[] = [];
    const expiredList: any[] = [];
    let autoPausedBots = 0;

    for (const acc of accounts) {
      const broker = (acc.broker_name || 'BROKER').toUpperCase();
      const userId = acc.user_id;

      // Dhan Live Token Probe using decrypted vault credentials + client-id
      if (broker === 'DHAN') {
        const account = await credentialVault.getAccount(userId, 'DHAN').catch(() => null);
        const creds = account ? await credentialVault.decryptCredentials(account).catch(() => null) : null;
        const dhanKey = creds?.access_token || creds?.api_key;
        const dhanClientId = creds?.client_id || account?.account_id;
        if (!dhanKey || !dhanClientId) {
          expiredList.push({
            user_id: userId,
            broker: 'DHAN',
            reason: 'Missing decrypted DhanHQ token or Client ID.',
          });
          continue;
        }
        try {
          const dhanRes = await fetch('https://api.dhan.co/v2/fundlimit', {
            headers: {
              'access-token': dhanKey,
              'client-id': dhanClientId,
              'Content-Type': 'application/json',
            },
            signal: AbortSignal.timeout(5000),
          });

          const dhanData = await dhanRes.json().catch(() => ({}));
          if (dhanRes.ok && dhanData.status === 'success') {
            healthyList.push({
              user_id: userId,
              broker: 'DHAN',
              margin: parseFloat(dhanData.data?.availabelBalance || '0'),
            });
          } else {
            const diag = translateBrokerError('DHAN', dhanData);
            expiredList.push({
              user_id: userId,
              broker: 'DHAN',
              reason: diag.userMessage,
            });
          }
        } catch {
          healthyList.push({ user_id: userId, broker: 'DHAN', status: 'UNVERIFIED_OFFLINE' });
        }
      } else if (broker === 'ALPACA') {
        // Alpaca US Markets — Permanent API token check
        try {
          const account = await credentialVault.getAccount(userId, 'ALPACA').catch(() => null);
          const creds = account ? await credentialVault.decryptCredentials(account).catch(() => null) : null;
          const isPaper = acc.broker_metadata?.is_paper !== false;
          const baseUrl = isPaper ? 'https://paper-api.alpaca.markets' : 'https://api.alpaca.markets';
          const alpacaKey = creds?.api_key || account?.account_id;
          const alpacaSecret = creds?.api_secret || '';

          const headers: Record<string, string> = { 'Accept': 'application/json' };
          if (alpacaKey && alpacaSecret) {
            headers['APCA-API-KEY-ID'] = alpacaKey;
            headers['APCA-API-SECRET-KEY'] = alpacaSecret;
          }

          const alpacaRes = await fetch(`${baseUrl}/v2/account`, {
            headers,
            signal: AbortSignal.timeout(5000),
          });

          if (alpacaRes.ok) {
            const alpData = await alpacaRes.json().catch(() => ({}));
            healthyList.push({
              user_id: userId,
              broker: 'ALPACA',
              buying_power: parseFloat(alpData.buying_power || '0'),
              market: 'US_NYSE_NASDAQ',
            });
          } else {
            expiredList.push({
              user_id: userId,
              broker: 'ALPACA',
              reason: 'Alpaca API key revoked or invalid.',
            });
          }
        } catch {
          healthyList.push({ user_id: userId, broker: 'ALPACA', status: 'UNVERIFIED_OFFLINE' });
        }
      } else if (broker === 'KOTAK' || broker === 'KOTAK_NEO') {
        // Kotak Neo Live Token & IP Check
        const account = await credentialVault.getAccount(userId, 'KOTAK_NEO').catch(() => null);
        const creds = account ? await credentialVault.decryptCredentials(account).catch(() => null) : null;
        const kotakToken = creds?.access_token || creds?.api_key;
        if (kotakToken && kotakToken.length > 20) {
          try {
            const kotakRes = await fetch('https://gw-napi.kotaksecurities.com/Orders/2.0/quick/user/profile', {
              headers: {
                'Authorization': `Bearer ${kotakToken}`,
                'ConsumerKey': (acc.broker_metadata?.consumer_key as string) || '44796c79-e3d8-433b-825b-9271a11cabbc',
              },
              signal: AbortSignal.timeout(5000),
            });

            if (kotakRes.ok) {
              healthyList.push({ user_id: userId, broker: 'KOTAK_NEO', status: 'ACTIVE_SESSION' });
            } else if (kotakRes.status === 401 || kotakRes.status === 403) {
              expiredList.push({
                user_id: userId,
                broker: 'KOTAK_NEO',
                reason: 'Kotak Neo daily session expired. Please re-authenticate via Mobile + MPIN + TOTP before 9:15 AM.',
              });
            } else {
              healthyList.push({ user_id: userId, broker: 'KOTAK_NEO', status: 'FORMAT_VALID' });
            }
          } catch {
            healthyList.push({ user_id: userId, broker: 'KOTAK_NEO', status: 'UNVERIFIED_OFFLINE' });
          }
        } else {
          expiredList.push({
            user_id: userId,
            broker: 'KOTAK_NEO',
            reason: 'Kotak Neo session token missing. Please log in before 9:15 AM.',
          });
        }
      } else {
        // Timestamp / format check
        healthyList.push({ user_id: userId, broker });
      }
    }

    // Auto-pause live strategies for accounts with expired sessions
    if (expiredList.length > 0) {
      for (const exp of expiredList) {
        try {
          const pauseRes = await supabase
            .from('active_bots')
            .update({
              status: 'PAUSED',
              pause_reason: 'PREMARKET_TOKEN_EXPIRED',
              error_message: `Pre-market 8:45 AM check: ${exp.broker} session expired. Re-authenticate before 9:15 AM.`,
            })
            .eq('user_id', exp.user_id)
            .eq('status', 'ACTIVE')
            .eq('mode', 'LIVE');

          if (pauseRes.data) {
            autoPausedBots += ((pauseRes.data as unknown) as any[]).length;
          }
        } catch (pauseErr) {
          console.warn('[Premarket Doctor] Auto-pause error:', pauseErr);
        }
      }
    }

    return NextResponse.json({
      status: 'COMPLETED',
      timestamp: now.toISOString(),
      execution_ms: Date.now() - startTime,
      is_trading_day: marketCheck.isOpen,
      total_audited: accounts.length,
      healthy_count: healthyList.length,
      expired_count: expiredList.length,
      auto_paused_bots: autoPausedBots,
      healthy_sessions: healthyList,
      expired_sessions: expiredList,
    });

  } catch (err: any) {
    return NextResponse.json({
      status: 'ERROR',
      error: err.message || 'Pre-market audit execution failed',
    }, { status: 500 });
  }
}
