import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { credentialVault, BrokerAccountInput } from '@/lib/credential-vault';
import { secureLog } from '@/lib/secure-logger';
import { enforce2FAForBrokerAccess, checkBrokerConnectionRequires2FA, verify2FAToken } from '@/lib/auth-2fa-guard';
import { brokerApiHandler, highApiHandler } from '@/lib/combined-security';
import { exchangeBrokerOAuthCode, SupportedBrokerCode } from '@/lib/broker-oauth-config';
import { getBrokerDeveloperCredentials } from '@/lib/broker-credentials-store';
import { getPublicAppOrigin } from '@/lib/canonical-url';

export const dynamic = 'force-dynamic';

async function getUserId(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    return user?.id || null;
  } catch {
    return null;
  }
}

async function handleGet(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = await getUserId();
    if (!userId) {
      return NextResponse.json({ success: false, brokers: [], error: 'Crucible authentication required' }, { status: 401 });
    }
    const accounts = await credentialVault.getAllAccounts(userId);
    const sanitized = accounts.map((acc: any) => {
      const { encrypted_secret, iv, auth_tag, encrypted_data_key, ...safe } = acc;
      const safeMeta = { ...(acc.broker_metadata || {}) };
      delete safeMeta.legacy_plaintext_access_token;
      delete safeMeta.access_token;
      delete safeMeta.apiKey;
      delete safeMeta.apiSecret;
      return { ...safe, broker_metadata: safeMeta };
    });
    return NextResponse.json({ success: true, brokers: sanitized });
  } catch (err: any) {
    secureLog.error('Failed to fetch broker accounts', { error: err.message });
    return NextResponse.json({ error: err.message || 'Failed to fetch broker accounts' }, { status: 500 });
  }
}

async function handlePost(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = await getUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      broker_name,
      account_id,
      api_key,
      api_secret,
      totp_secret,
      pin,
      access_token,
      refresh_token,
      client_id,
      client_secret,
      mpin,
      password,
      imei,
      vendor_code,
      token_expiry,
      broker_metadata,
    } = body;

    if (!broker_name || !account_id) {
      return NextResponse.json({ error: 'Missing required broker name or account ID' }, { status: 400 });
    }

    const upperBrokerName = String(broker_name).toUpperCase();
    const isUsPaperSandbox =
      (upperBrokerName === 'ALPACA' || upperBrokerName === 'TRADIER') && body.is_paper !== false;

    if (!isUsPaperSandbox) {
      const { allowed, error } = await enforce2FAForBrokerAccess(userId);
      if (!allowed) {
        return NextResponse.json({ error, requires2FA: true }, { status: 403 });
      }

      const requires2FA = await checkBrokerConnectionRequires2FA(broker_name, userId);
      if (requires2FA) {
        const totpToken = req.headers.get('x-2fa-token');
        const backupCode = req.headers.get('x-2fa-backup-code');

        if (!totpToken && !backupCode) {
          return NextResponse.json({
            error: '2FA verification required',
            requires2FA: true,
            message: 'Please provide 2FA token or backup code in headers'
          }, { status: 403 });
        }

        const { valid } = await verify2FAToken(userId, totpToken || '', backupCode || '');

        if (!valid) {
          return NextResponse.json({ error: 'Invalid 2FA token or backup code' }, { status: 403 });
        }
      }
    }

    let resolvedAccessToken = access_token;
    let resolvedAccountId = account_id;
    let resolvedTokenExpiry = token_expiry ? new Date(token_expiry) : undefined;
    let resolvedMetadata = broker_metadata ? { ...broker_metadata } : {};

    const normBroker = broker_name.toUpperCase();

    // Auto-exchange Fyers auth code if provided directly
    if (normBroker === 'FYERS' && (body.auth_code || body.code) && !resolvedAccessToken) {
      try {
        const origin = getPublicAppOrigin(req);
        const host = new URL(origin).host;
        const redirectUri = host.includes('cruciblealgo.com')
          ? 'https://cruciblealgo.com/api/broker/oauth/callback'
          : `${origin}/api/broker/oauth/callback`;

        const exchanged = await exchangeBrokerOAuthCode(
          'FYERS',
          body.auth_code || body.code,
          redirectUri
        );
        resolvedAccessToken = exchanged.accessToken;
        resolvedTokenExpiry = exchanged.tokenExpiry;
        if (exchanged.accountId && (!resolvedAccountId || resolvedAccountId === 'FYERS_USER')) {
          resolvedAccountId = exchanged.accountId;
        }
        resolvedMetadata = {
          ...resolvedMetadata,
          ...(exchanged.metadata || {}),
          auth_type: 'AUTH_CODE_EXCHANGE',
        };
      } catch (fyersExchangeErr: any) {
        return NextResponse.json(
          { error: `Fyers authentication failed: ${fyersExchangeErr.message}` },
          { status: 400 }
        );
      }
    }

    // Default Dhan sessions to 24 hours (SEBI mandated) and verify against live Dhan API
    if (normBroker === 'DHAN') {
      resolvedTokenExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);
      resolvedMetadata = {
        ...resolvedMetadata,
        broker: 'DHAN',
        auth_type: 'DHAN_ACCESS_TOKEN',
        connected_at: new Date().toISOString(),
      };

      // Live verification ping against DhanHQ (fail closed if unverified)
      if (!resolvedAccessToken || !resolvedAccountId) {
        return NextResponse.json(
          { error: 'DhanHQ requires both Client ID and Access Token.' },
          { status: 400 }
        );
      }
      try {
        const verifyRes = await fetch('https://api.dhan.co/v2/fundlimit', {
          headers: {
            'access-token': resolvedAccessToken,
            'client-id': resolvedAccountId,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(6000),
        });

        if (!verifyRes.ok) {
          return NextResponse.json(
            {
              error:
                verifyRes.status === 401 || verifyRes.status === 403
                  ? 'DhanHQ Token Rejected: Invalid Client ID or Access Token. Please ensure your token was generated today from web.dhan.co (valid for 24 hours per SEBI mandate).'
                  : `DhanHQ verification failed with HTTP ${verifyRes.status}. Please try again.`,
            },
            { status: verifyRes.status === 401 || verifyRes.status === 403 ? 400 : 502 }
          );
        }
      } catch (dhanErr: any) {
        return NextResponse.json(
          { error: `Unable to verify DhanHQ credentials: ${dhanErr?.message || 'timeout'}` },
          { status: 502 }
        );
      }
    }

    let resolvedApiKey = api_key;
    let resolvedApiSecret = api_secret;

    // Alpaca Markets (US Equities & Options) BYOK verification & persistence
    if (normBroker === 'ALPACA') {
      const isPaper = body.is_paper !== false;
      // Default to 1-year persistent session (US broker tokens do not reset daily)
      resolvedTokenExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
      resolvedMetadata = {
        ...resolvedMetadata,
        broker: 'ALPACA',
        market_type: 'US_MARKETS',
        auth_type: 'BYOK_API_KEY',
        is_paper: isPaper,
        endpoint: isPaper ? 'https://paper-api.alpaca.markets' : 'https://api.alpaca.markets',
        connected_at: new Date().toISOString(),
      };

      if (resolvedApiKey && resolvedApiSecret) {
        try {
          const alpacaBase = isPaper
            ? 'https://paper-api.alpaca.markets'
            : 'https://api.alpaca.markets';
          const alpacaRes = await fetch(`${alpacaBase}/v2/account`, {
            headers: {
              'APCA-API-KEY-ID': resolvedApiKey,
              'APCA-API-SECRET-KEY': resolvedApiSecret,
            },
            signal: AbortSignal.timeout(6000),
          });

          if (!alpacaRes.ok && (alpacaRes.status === 401 || alpacaRes.status === 403)) {
            return NextResponse.json(
              {
                error:
                  'Alpaca Authentication Rejected: Invalid API Key ID or Secret Key. Please verify whether your keys are Paper (starts with PK...) or Live (starts with AK...).',
              },
              { status: 400 }
            );
          }
          if (alpacaRes.ok) {
            const accData = await alpacaRes.json();
            if (accData?.account_number) {
              resolvedMetadata.account_number = accData.account_number;
              resolvedMetadata.buying_power = accData.buying_power;
              resolvedMetadata.portfolio_value = accData.portfolio_value;
              resolvedMetadata.pattern_day_trader = accData.pattern_day_trader;
            }
          }
        } catch (alpacaErr: any) {
          console.warn('[Alpaca Validation Notice]:', alpacaErr.message);
        }
      }
    }

    // Tradier Brokerage (US Equities & Options) Personal API Token verification & persistence
    if (normBroker === 'TRADIER') {
      const isPaper = body.is_paper !== false;
      const tradierToken = resolvedAccessToken || resolvedApiKey;
      if (!tradierToken) {
        return NextResponse.json(
          { error: 'Tradier Personal Access Token is required.' },
          { status: 400 }
        );
      }
      resolvedAccessToken = tradierToken;
      resolvedTokenExpiry = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
      const tradierBase = isPaper ? 'https://sandbox.tradier.com' : 'https://api.tradier.com';
      resolvedMetadata = {
        ...resolvedMetadata,
        broker: 'TRADIER',
        market_type: 'US_MARKETS',
        auth_type: 'PERSONAL_ACCESS_TOKEN',
        is_paper: isPaper,
        endpoint: tradierBase,
        connected_at: new Date().toISOString(),
      };

      try {
        const tradierRes = await fetch(`${tradierBase}/v1/user/profile`, {
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${tradierToken}`,
          },
          signal: AbortSignal.timeout(6000),
        });

        if (!tradierRes.ok && (tradierRes.status === 401 || tradierRes.status === 403)) {
          return NextResponse.json(
            {
              error: `Tradier ${isPaper ? 'Sandbox' : 'Live'} token rejected (${tradierRes.status}). Confirm you selected the right environment (Sandbox vs Live) and copied your full Access Token.`,
            },
            { status: 400 }
          );
        }

        if (tradierRes.ok) {
          const profileData = await tradierRes.json().catch(() => null);
          const rawAcc = profileData?.profile?.account;
          const firstAcc = Array.isArray(rawAcc) ? rawAcc[0] : rawAcc;
          if (firstAcc?.account_number) {
            resolvedMetadata.account_number = String(firstAcc.account_number);
            resolvedMetadata.account_type = firstAcc.type || firstAcc.classification;
            if (!resolvedAccountId || resolvedAccountId.startsWith('TRADIER_')) {
              resolvedAccountId = String(firstAcc.account_number);
            }
          }
        }
      } catch (tradierErr: any) {
        console.warn('[Tradier Validation Notice]:', tradierErr.message);
      }
    }

    // Public.com (US Equities, ETFs & Options) Self-Serve Secret Key verification & persistence
    if (normBroker === 'PUBLIC') {
      const secretKey = resolvedApiSecret || resolvedAccessToken || resolvedApiKey;
      if (!secretKey) {
        return NextResponse.json(
          { error: 'Public.com API Secret Key is required.' },
          { status: 400 }
        );
      }
      resolvedApiSecret = secretKey;
      resolvedTokenExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
      resolvedMetadata = {
        ...resolvedMetadata,
        broker: 'PUBLIC',
        market_type: 'US_MARKETS',
        auth_type: 'BYOK_SECRET_KEY',
        is_paper: false,
        endpoint: 'https://api.public.com',
        connected_at: new Date().toISOString(),
      };

      try {
        const tokenRes = await fetch('https://api.public.com/userapiauthservice/personal/access-tokens', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ validityInMinutes: 60, secret: secretKey }),
          signal: AbortSignal.timeout(6000),
        });

        if (!tokenRes.ok && (tokenRes.status === 401 || tokenRes.status === 403)) {
          return NextResponse.json(
            {
              error: 'Public.com Secret Key rejected. Generate a fresh API Secret Key from your Public.com Account Settings.',
            },
            { status: 400 }
          );
        }

        if (tokenRes.ok) {
          const tokenData = await tokenRes.json().catch(() => null);
          const jwt = tokenData?.accessToken;
          if (jwt) {
            resolvedAccessToken = jwt;
            const accRes = await fetch('https://api.public.com/userapigateway/trading/account', {
              headers: { Authorization: `Bearer ${jwt}`, Accept: 'application/json' },
              signal: AbortSignal.timeout(6000),
            });
            if (accRes.ok) {
              const accData = await accRes.json().catch(() => null);
              const firstAcc = Array.isArray(accData?.accounts) ? accData.accounts[0] : accData;
              if (firstAcc?.accountId) {
                resolvedMetadata.account_number = String(firstAcc.accountId);
                if (!resolvedAccountId || resolvedAccountId.startsWith('PUBLIC_')) {
                  resolvedAccountId = String(firstAcc.accountId);
                }
              }
            }
          }
        }
      } catch (publicErr: any) {
        console.warn('[Public.com Validation Notice]:', publicErr.message);
      }
    }

    if (normBroker === 'INTERACTIVE_BROKERS' || normBroker === 'IBKR') {
      resolvedTokenExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      resolvedMetadata = {
        ...resolvedMetadata,
        broker: 'INTERACTIVE_BROKERS',
        market_type: 'US_MARKETS',
        auth_type: 'TWS_GATEWAY',
        connected_at: new Date().toISOString(),
      };
    }

    // If connecting Kotak Neo without custom BYOK keys, use platform master developer keys
    if (normBroker === 'KOTAK_NEO') {
      const devCreds = getBrokerDeveloperCredentials('KOTAK_NEO');
      if (!resolvedApiKey && devCreds?.apiKey) {
        resolvedApiKey = devCreds.apiKey;
      }
      if (!resolvedApiSecret && devCreds?.apiSecret) {
        resolvedApiSecret = devCreds.apiSecret;
      }
    }

    const input: BrokerAccountInput = {
      broker_name: normBroker,
      account_id: resolvedAccountId,
      api_key: resolvedApiKey,
      api_secret: resolvedApiSecret,
      totp_secret,
      pin,
      access_token: resolvedAccessToken,
      refresh_token,
      client_id,
      client_secret,
      mpin,
      password,
      imei,
      vendor_code,
      user_id: userId,
      token_expiry: resolvedTokenExpiry,
      broker_metadata: resolvedMetadata,
    };

    const account = await credentialVault.storeCredentials(input);

    secureLog.info('Broker credentials stored', {
      broker: broker_name.toUpperCase(),
      accountId: account_id,
      hasTokenExpiry: !!token_expiry
    });

    return NextResponse.json({
      success: true,
      status: 'CONNECTED',
      message: `${broker_name.toUpperCase()} credentials saved to secure vault (envelope encryption with KMS).`,
      broker: {
        id: account.id,
        broker_name: account.broker_name,
        account_id: account.account_id,
        is_active: account.is_active,
        token_expiry: account.token_expiry,
        broker_metadata: (() => {
          const meta = { ...(account.broker_metadata || {}) };
          delete meta.legacy_plaintext_access_token;
          delete meta.access_token;
          delete meta.apiKey;
          delete meta.apiSecret;
          return meta;
        })(),
      },
    });
  } catch (err: any) {
    secureLog.error('Failed to save broker credentials', { error: err.message });
    return NextResponse.json({ error: err.message || 'Failed to save broker credentials' }, { status: 500 });
  }
}

async function handleDelete(req: NextRequest): Promise<NextResponse> {
  try {
    const userId = await getUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const brokerName = searchParams.get('broker_name') || searchParams.get('broker');

    if (!brokerName) {
      return NextResponse.json({ error: 'Missing broker_name parameter' }, { status: 400 });
    }

    await credentialVault.deactivateAccount(userId, brokerName);

    secureLog.info('Broker account deactivated', { broker: brokerName.toUpperCase() });

    return NextResponse.json({
      success: true,
      message: `${brokerName.toUpperCase()} broker account deactivated.`,
    });
  } catch (err: any) {
    secureLog.error('Failed to deactivate broker account', { error: err.message });
    return NextResponse.json({ error: err.message || 'Failed to deactivate broker account' }, { status: 500 });
  }
}

export const GET = highApiHandler(handleGet);
export const POST = highApiHandler(handlePost);
export const DELETE = highApiHandler(handleDelete);
