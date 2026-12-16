import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';
import { credentialVault, StoredBrokerAccount } from '@/lib/credential-vault';
import { brokerTokenManager, BrokerName } from '@/lib/broker-token-manager';
import { secureLog } from '@/lib/secure-logger';
import { validateSignalFanout } from '@/lib/risk-validation';
import { signalApiHandler } from '@/lib/combined-security';

export const dynamic = 'force-dynamic';

const STRATEGY_NAMES: Record<string, string> = {
  'nifty-raider': 'Nifty Momentum Raider',
  'vortex-options': 'Delta Neutral Theta Decay',
  'mcx-crude': 'Black Gold Mean Reversion',
  'neon-crypto': 'Neon Pulse Crypto Breakout',
};

interface BrokerCredentialsForExecution {
  brokerName: string;
  apiKey: string;
  apiSecret: string;
  accessToken?: string;
  refreshToken?: string;
  clientId?: string;
  clientSecret?: string;
  totpSecret?: string;
  mpin?: string;
  password?: string;
  imei?: string;
  vendorCode?: string;
  userId?: string;
}

async function getBrokerCredentialsForExecution(account: StoredBrokerAccount): Promise<BrokerCredentialsForExecution> {
  const creds = await credentialVault.decryptCredentialsInMemory(account);
  
  return {
    brokerName: account.broker_name,
    apiKey: creds.api_key || '',
    apiSecret: creds.api_secret || '',
    accessToken: creds.access_token,
    refreshToken: creds.refresh_token,
    clientId: creds.client_id,
    clientSecret: creds.client_secret,
    totpSecret: creds.totp_secret,
    mpin: creds.mpin,
    password: creds.password,
    imei: creds.imei,
    vendorCode: creds.vendor_code,
    userId: creds.user_id,
  };
}

async function ensureValidToken(userId: string, brokerName: string, account: StoredBrokerAccount): Promise<StoredBrokerAccount | null> {
  const isExpired = await credentialVault.isTokenExpired(account);
  
  if (isExpired && brokerTokenManager.getConfig(brokerName as BrokerName).requiresDailyRefresh) {
    secureLog.info('Token expired, attempting refresh', { broker: brokerName, userId });
    const result = await brokerTokenManager.refreshToken(userId, brokerName as BrokerName);
    
    if (!result.success) {
      secureLog.warn('Token refresh failed', { broker: brokerName, userId, error: result.error });
      return null;
    }
    
    const updatedAccount = await credentialVault.getAccount(userId, brokerName);
    return updatedAccount;
  }
  
  return account;
}

async function handleSignals(request: NextRequest): Promise<NextResponse> {
  try {
    // Service client for reading subscriptions and broker accounts (bypasses RLS)
    const supabaseAdmin = createServiceClient();

    const signature = request.headers.get('x-signal-signature') || request.headers.get('authorization');
    const signalSecret = process.env.SIGNAL_SECRET;

    if (!signalSecret || signature !== signalSecret) {
      return NextResponse.json({ error: 'Unauthorized signature' }, { status: 401 });
    }

    const body = await request.json();
    const { strategy_id, ticker, action, quantity } = body;

    if (!strategy_id || !ticker || !action || quantity === undefined) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const { data: activeSubs, error: subsError } = await supabaseAdmin
      .from('subscriptions')
      .select('user_id, execution_mode, multiplier, max_daily_loss')
      .eq('strategy_id', strategy_id)
      .in('status', ['active', 'live']);

    if (subsError) {
      return NextResponse.json({ error: `Database error: ${subsError.message}` }, { status: 500 });
    }

    if (!activeSubs || activeSubs.length === 0) {
      return NextResponse.json({ success: true, message: 'No live subscriptions found. Fanout skipped.' });
    }

    const userIds = activeSubs.map((s: any) => s.user_id);

    const { data: brokerAccounts, error: accountsError } = await supabaseAdmin
      .from('broker_accounts')
      .select('*')
      .in('user_id', userIds)
      .eq('is_active', true);

    if (accountsError) {
      return NextResponse.json({ error: `Database error: ${accountsError.message}` }, { status: 500 });
    }

    const accountsMap = new Map<string, StoredBrokerAccount[]>();
    for (const acc of (brokerAccounts || [])) {
      const existing = accountsMap.get(acc.user_id) || [];
      existing.push(acc);
      accountsMap.set(acc.user_id, existing);
    }

    const results: any[] = [];
    for (const sub of activeSubs) {
      const mult = (sub as any).multiplier || 1.0;
      const validation = await validateSignalFanout(
        sub.user_id,
        strategy_id,
        ticker,
        action,
        quantity,
        mult
      );
      if (!validation.allowed) {
        console.warn(`[Signals] Risk check failed for user ${sub.user_id}: ${validation.reason}`);
        continue;
      }

      const accounts = accountsMap.get(sub.user_id) || [];
      for (const account of accounts) {
        const validAccount = await ensureValidToken(sub.user_id, account.broker_name, account);
        if (!validAccount) continue;

        results.push({
          user_id: sub.user_id,
          broker: account.broker_name,
          status: 'QUEUED',
        });
      }
    }

    return NextResponse.json({
      success: true,
      fanout: {
        strategy_id,
        ticker,
        action,
        quantity,
        subscribers: activeSubs.length,
        executions_queued: results.length,
        results,
      },
    });
  } catch (err: any) {
    console.error('[Signals Error]:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export const POST = signalApiHandler(handleSignals);