import { NextRequest, NextResponse } from 'next/server';
import { authenticateMcpRequest } from '@/lib/mcp/server-auth';
import { isBrokerVisible, normalizeVisibleBrokerCode } from '@/lib/broker-visibility';
import { credentialVault } from '@/lib/credential-vault';
import { publicExecutionAdapter } from '@/lib/execution/adapters/public-adapter';

export const dynamic = 'force-dynamic';

/**
 * CLI-only BYOK broker connection endpoint authenticated via Crucible MCP API key (`cr_live_*`).
 * Never exposed as an MCP tool so raw broker secrets never enter LLM chat logs.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateMcpRequest(req).catch(() => null);
  if (!auth) {
    return NextResponse.json(
      { error: 'Unauthorized: valid Crucible API key required.' },
      { status: 401 }
    );
  }

  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const broker = normalizeVisibleBrokerCode(String(body.broker || ''));
  if (!isBrokerVisible(broker)) {
    return NextResponse.json(
      {
        error: `Broker "${broker}" is not enabled. Verified brokers: ZERODHA, DHAN, ALPACA, TRADIER, PUBLIC.`,
      },
      { status: 422 }
    );
  }

  const isPaper = body.is_paper === true;
  let accountId = String(body.account_id || `${broker}_CLI`).trim();
  const metadata: Record<string, unknown> = {
    broker,
    connected_via: 'CRUCIBLE_CLI',
    is_paper: isPaper,
    connected_at: new Date().toISOString(),
  };

  if (broker === 'ALPACA') {
    const apiKey = String(body.api_key || '').trim();
    const apiSecret = String(body.api_secret || '').trim();
    if (!apiKey || !apiSecret) {
      return NextResponse.json({ error: 'Alpaca requires api_key and api_secret.' }, { status: 400 });
    }
    const base = isPaper ? 'https://paper-api.alpaca.markets' : 'https://api.alpaca.markets';
    const res = await fetch(`${base}/v2/account`, {
      headers: { 'APCA-API-KEY-ID': apiKey, 'APCA-API-SECRET-KEY': apiSecret },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return NextResponse.json({ error: `Alpaca rejected credentials (${res.status}).` }, { status: 400 });
    }
    const acc = await res.json().catch(() => ({}));
    if (acc?.account_number) accountId = String(acc.account_number);
  } else if (broker === 'TRADIER') {
    const accessToken = String(body.access_token || '').trim();
    if (!accessToken) {
      return NextResponse.json({ error: 'Tradier requires access_token.' }, { status: 400 });
    }
    const base = isPaper ? 'https://sandbox.tradier.com' : 'https://api.tradier.com';
    const res = await fetch(`${base}/v1/user/profile`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return NextResponse.json({ error: `Tradier rejected token (${res.status}).` }, { status: 400 });
    }
    const prof = await res.json().catch(() => ({}));
    const rawAcc = prof?.profile?.account;
    const firstAcc = Array.isArray(rawAcc) ? rawAcc[0] : rawAcc;
    if (firstAcc?.account_number) accountId = String(firstAcc.account_number);
  } else if (broker === 'PUBLIC') {
    const apiSecret = String(body.api_secret || '').trim();
    if (!apiSecret) {
      return NextResponse.json({ error: 'Public.com requires api_secret.' }, { status: 400 });
    }
    accountId = await publicExecutionAdapter.resolveAccountId({ apiSecret, isPaper: false });
    metadata.account_number = accountId;
  } else if (broker === 'DHAN') {
    const accessToken = String(body.access_token || '').trim();
    if (!body.account_id || !accessToken) {
      return NextResponse.json({ error: 'Dhan requires account_id (Client ID) and access_token.' }, { status: 400 });
    }
  } else if (broker === 'ZERODHA') {
    if (!body.api_key || !body.api_secret) {
      return NextResponse.json({ error: 'Zerodha requires api_key and api_secret.' }, { status: 400 });
    }
  }

  await credentialVault.storeCredentials({
    user_id: auth.userId,
    broker_name: broker,
    account_id: accountId,
    api_key: body.api_key ? String(body.api_key).trim() : undefined,
    api_secret: body.api_secret ? String(body.api_secret).trim() : undefined,
    access_token: body.access_token ? String(body.access_token).trim() : undefined,
    token_expiry: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    broker_metadata: metadata,
  });

  return NextResponse.json({
    success: true,
    broker,
    accountId,
    isPaper,
  });
}
