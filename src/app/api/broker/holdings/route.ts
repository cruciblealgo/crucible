import { publicExecutionAdapter } from '@/lib/execution/adapters/public-adapter';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { CredentialVault } from '@/lib/credential-vault';

export const dynamic = 'force-dynamic';

/**
 * GET /api/broker/holdings?broker=DHAN|ZERODHA|UPSTOX|FYERS|ALPACA
 * Unified live Demat holdings, positions, and order book sync across connected brokers.
 */
export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const broker = (req.nextUrl.searchParams.get('broker') || 'DHAN').toUpperCase().trim();
    const vault = new CredentialVault();
    const account = await vault.getAccount(user.id, broker);
    if (!account) {
      return NextResponse.json({ error: `${broker} account is not connected` }, { status: 404 });
    }

    let creds: Record<string, any> = {};
    try {
      creds = await vault.decryptCredentials(account);
    } catch {
      return NextResponse.json(
        {
          broker,
          client_id: account.account_id,
          holdings: [],
          positions: [],
          orders: [],
          error: `${broker} session needs reconnection`,
        },
        { status: 200 }
      );
    }
    const token = creds.access_token || creds.api_key;
    const clientId = creds.client_id || account.account_id;

    if (broker === 'DHAN') {
      if (!token || !clientId) return NextResponse.json({ error: 'DhanHQ credentials incomplete' }, { status: 403 });
      const headers = { 'access-token': token, 'client-id': clientId, 'Content-Type': 'application/json', Accept: 'application/json' };
      const [hRes, pRes, oRes] = await Promise.all([
        fetch('https://api.dhan.co/v2/holdings', { headers, signal: AbortSignal.timeout(8000) }),
        fetch('https://api.dhan.co/v2/positions', { headers, signal: AbortSignal.timeout(8000) }),
        fetch('https://api.dhan.co/v2/orders', { headers, signal: AbortSignal.timeout(8000) }),
      ]);
      const [holdings, positions, orders] = await Promise.all([
        hRes.ok ? hRes.json().catch(() => []) : Promise.resolve([]),
        pRes.ok ? pRes.json().catch(() => []) : Promise.resolve([]),
        oRes.ok ? oRes.json().catch(() => []) : Promise.resolve([]),
      ]);
      return NextResponse.json({ broker, client_id: clientId, holdings, positions, orders, synced_at: new Date().toISOString() });
    }

    if (broker === 'ZERODHA' || broker === 'KITE') {
      const apiKey = creds.api_key || process.env.ZERODHA_API_KEY || '';
      if (!apiKey || !token) return NextResponse.json({ error: 'Zerodha Kite credentials incomplete' }, { status: 403 });
      const headers = { 'X-Kite-Version': '3', Authorization: `token ${apiKey}:${token}` };
      const [hRes, pRes, oRes] = await Promise.all([
        fetch('https://api.kite.trade/portfolio/holdings', { headers, signal: AbortSignal.timeout(8000) }),
        fetch('https://api.kite.trade/portfolio/positions', { headers, signal: AbortSignal.timeout(8000) }),
        fetch('https://api.kite.trade/orders', { headers, signal: AbortSignal.timeout(8000) }),
      ]);
      const [hJson, pJson, oJson] = await Promise.all([
        hRes.ok ? hRes.json().catch(() => ({})) : Promise.resolve({}),
        pRes.ok ? pRes.json().catch(() => ({})) : Promise.resolve({}),
        oRes.ok ? oRes.json().catch(() => ({})) : Promise.resolve({}),
      ]);
      return NextResponse.json({
        broker: 'ZERODHA',
        client_id: clientId,
        holdings: Array.isArray(hJson?.data) ? hJson.data : [],
        positions: Array.isArray(pJson?.data?.net) ? pJson.data.net : [],
        orders: Array.isArray(oJson?.data) ? oJson.data : [],
        synced_at: new Date().toISOString(),
      });
    }

    if (broker === 'UPSTOX') {
      if (!token) return NextResponse.json({ error: 'Upstox access token missing' }, { status: 403 });
      const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
      const [hRes, pRes, oRes] = await Promise.all([
        fetch('https://api.upstox.com/v2/portfolio/long-term-holdings', { headers, signal: AbortSignal.timeout(8000) }),
        fetch('https://api.upstox.com/v2/portfolio/short-term-positions', { headers, signal: AbortSignal.timeout(8000) }),
        fetch('https://api.upstox.com/v2/order/retrieve-all', { headers, signal: AbortSignal.timeout(8000) }),
      ]);
      const [hJson, pJson, oJson] = await Promise.all([
        hRes.ok ? hRes.json().catch(() => ({})) : Promise.resolve({}),
        pRes.ok ? pRes.json().catch(() => ({})) : Promise.resolve({}),
        oRes.ok ? oRes.json().catch(() => ({})) : Promise.resolve({}),
      ]);
      return NextResponse.json({
        broker: 'UPSTOX',
        client_id: clientId,
        holdings: Array.isArray(hJson?.data) ? hJson.data : [],
        positions: Array.isArray(pJson?.data) ? pJson.data : [],
        orders: Array.isArray(oJson?.data) ? oJson.data : [],
        synced_at: new Date().toISOString(),
      });
    }

    if (broker === 'FYERS') {
      const appId = creds.api_key || process.env.FYERS_APP_ID || '';
      if (!token) return NextResponse.json({ error: 'Fyers access token missing' }, { status: 403 });
      const authHeader = token.includes(':') ? token : appId ? `${appId}:${token}` : token;
      const headers = { Authorization: authHeader };
      const [hRes, pRes, oRes] = await Promise.all([
        fetch('https://api-t1.fyers.in/api/v3/holdings', { headers, signal: AbortSignal.timeout(8000) }),
        fetch('https://api-t1.fyers.in/api/v3/positions', { headers, signal: AbortSignal.timeout(8000) }),
        fetch('https://api-t1.fyers.in/api/v3/orders', { headers, signal: AbortSignal.timeout(8000) }),
      ]);
      const [hJson, pJson, oJson] = await Promise.all([
        hRes.ok ? hRes.json().catch(() => ({})) : Promise.resolve({}),
        pRes.ok ? pRes.json().catch(() => ({})) : Promise.resolve({}),
        oRes.ok ? oRes.json().catch(() => ({})) : Promise.resolve({}),
      ]);
      return NextResponse.json({
        broker: 'FYERS',
        client_id: clientId,
        holdings: Array.isArray(hJson?.holdings) ? hJson.holdings : [],
        positions: Array.isArray(pJson?.netPositions) ? pJson.netPositions : [],
        orders: Array.isArray(oJson?.orderBook) ? oJson.orderBook : [],
        synced_at: new Date().toISOString(),
      });
    }

    if (broker === 'ALPACA') {
      const isPaper = account.broker_metadata?.is_paper !== false;
      const base = isPaper ? 'https://paper-api.alpaca.markets' : 'https://api.alpaca.markets';
      const headers: Record<string, string> =
        creds.api_key && creds.api_secret
          ? { 'APCA-API-KEY-ID': creds.api_key, 'APCA-API-SECRET-KEY': creds.api_secret }
          : { Authorization: `Bearer ${token || ''}` };
      const [pRes, oRes] = await Promise.all([
        fetch(`${base}/v2/positions`, { headers, signal: AbortSignal.timeout(8000) }),
        fetch(`${base}/v2/orders?status=all&limit=50`, { headers, signal: AbortSignal.timeout(8000) }),
      ]);
      const [positions, orders] = await Promise.all([
        pRes.ok ? pRes.json().catch(() => []) : Promise.resolve([]),
        oRes.ok ? oRes.json().catch(() => []) : Promise.resolve([]),
      ]);
      return NextResponse.json({
        broker: 'ALPACA',
        client_id: clientId,
        holdings: Array.isArray(positions) ? positions : [],
        positions: Array.isArray(positions) ? positions : [],
        orders: Array.isArray(orders) ? orders : [],
        synced_at: new Date().toISOString(),
      });
    }

    if (broker === 'TRADIER') {
      const tradierToken = token || creds.api_key || '';
      if (!tradierToken) return NextResponse.json({ error: 'Tradier access token incomplete' }, { status: 403 });
      const isPaper = account.broker_metadata?.is_paper !== false;
      const base = isPaper ? 'https://sandbox.tradier.com' : 'https://api.tradier.com';
      const headers = { Accept: 'application/json', Authorization: `Bearer ${tradierToken}` };

      let resolvedAccId = String(account.broker_metadata?.account_number || clientId || '').trim();
      if (!resolvedAccId || resolvedAccId.startsWith('TRADIER_')) {
        const profRes = await fetch(`${base}/v1/user/profile`, { headers, signal: AbortSignal.timeout(6000) });
        if (profRes.ok) {
          const profJson = await profRes.json().catch(() => ({}));
          const rawAcc = profJson?.profile?.account;
          const firstAcc = Array.isArray(rawAcc) ? rawAcc[0] : rawAcc;
          if (firstAcc?.account_number) resolvedAccId = String(firstAcc.account_number);
        }
      }
      if (!resolvedAccId) {
        return NextResponse.json({ error: 'Tradier account number could not be resolved' }, { status: 403 });
      }

      const [pRes, oRes, bRes] = await Promise.all([
        fetch(`${base}/v1/accounts/${encodeURIComponent(resolvedAccId)}/positions`, { headers, signal: AbortSignal.timeout(8000) }),
        fetch(`${base}/v1/accounts/${encodeURIComponent(resolvedAccId)}/orders?includeTags=true`, { headers, signal: AbortSignal.timeout(8000) }),
        fetch(`${base}/v1/accounts/${encodeURIComponent(resolvedAccId)}/balances`, { headers, signal: AbortSignal.timeout(8000) }),
      ]);
      const [pJson, oJson, bJson] = await Promise.all([
        pRes.ok ? pRes.json().catch(() => ({})) : Promise.resolve({}),
        oRes.ok ? oRes.json().catch(() => ({})) : Promise.resolve({}),
        bRes.ok ? bRes.json().catch(() => ({})) : Promise.resolve({}),
      ]);
      const rawPos = pJson?.positions?.position;
      const positions = Array.isArray(rawPos) ? rawPos : rawPos ? [rawPos] : [];
      const rawOrders = oJson?.orders?.order;
      const orders = Array.isArray(rawOrders) ? rawOrders : rawOrders ? [rawOrders] : [];
      return NextResponse.json({
        broker: 'TRADIER',
        client_id: resolvedAccId,
        holdings: positions,
        positions,
        orders,
        balances: bJson?.balances || null,
        synced_at: new Date().toISOString(),
      });
    }

    if (broker === 'PUBLIC') {
      const secret = creds.api_secret || creds.api_key || '';
      if (!secret && !token) {
        return NextResponse.json({ error: 'Public.com credentials incomplete' }, { status: 403 });
      }
      const pubCreds = {
        apiSecret: secret,
        accessToken: token,
        accountId: String(account.broker_metadata?.account_number || clientId || '').trim(),
        isPaper: false,
        account,
      };
      const resolvedAccId = await publicExecutionAdapter.resolveAccountId(pubCreds);
      const portfolio = await publicExecutionAdapter.getPortfolio({ ...pubCreds, accountId: resolvedAccId });
      const positions = Array.isArray(portfolio?.positions) ? portfolio.positions : [];
      const orders = Array.isArray(portfolio?.orders) ? portfolio.orders : [];
      return NextResponse.json({
        broker: 'PUBLIC',
        client_id: resolvedAccId,
        holdings: positions,
        positions,
        orders,
        balances: portfolio?.buyingPower || null,
        synced_at: new Date().toISOString(),
      });
    }

    if (broker === 'ANGELONE' || broker === 'ANGEL_ONE') {
      const apiKey = creds.api_key || process.env.ANGELONE_API_KEY || '';
      if (!token || !apiKey) return NextResponse.json({ error: 'Angel One credentials incomplete' }, { status: 403 });
      const headers = {
        Authorization: `Bearer ${token}`,
        'X-PrivateKey': apiKey,
        'X-UserType': 'USER',
        'X-SourceID': 'WEB',
        'X-ClientLocalIP': '127.0.0.1',
        'X-ClientPublicIP': '127.0.0.1',
        'X-MACAddress': '00:00:00:00:00:00',
        Accept: 'application/json',
      };
      const [hRes, pRes, oRes] = await Promise.all([
        fetch('https://apiconnect.angelone.in/rest/secure/angelbroking/portfolio/v1/getAllHolding', { headers, signal: AbortSignal.timeout(8000) }),
        fetch('https://apiconnect.angelone.in/rest/secure/angelbroking/order/v1/getPosition', { headers, signal: AbortSignal.timeout(8000) }),
        fetch('https://apiconnect.angelone.in/rest/secure/angelbroking/order/v1/getOrderBook', { headers, signal: AbortSignal.timeout(8000) }),
      ]);
      const [hJson, pJson, oJson] = await Promise.all([
        hRes.ok ? hRes.json().catch(() => ({})) : Promise.resolve({}),
        pRes.ok ? pRes.json().catch(() => ({})) : Promise.resolve({}),
        oRes.ok ? oRes.json().catch(() => ({})) : Promise.resolve({}),
      ]);
      return NextResponse.json({
        broker: 'ANGELONE',
        client_id: clientId,
        holdings: Array.isArray(hJson?.data?.holdings) ? hJson.data.holdings : Array.isArray(hJson?.data) ? hJson.data : [],
        positions: Array.isArray(pJson?.data) ? pJson.data : [],
        orders: Array.isArray(oJson?.data) ? oJson.data : [],
        synced_at: new Date().toISOString(),
      });
    }

    if (broker === 'KOTAK_NEO' || broker === 'KOTAK') {
      const consumerKey = creds.consumer_key || process.env.KOTAK_NEO_CONSUMER_KEY || '';
      const sid = typeof account.broker_metadata?.sid === 'string' ? account.broker_metadata.sid : '';
      const baseUrl =
        typeof account.broker_metadata?.base_url === 'string' && account.broker_metadata.base_url.startsWith('https://')
          ? account.broker_metadata.base_url.replace(/\/+$/, '')
          : 'https://gw-napi.kotaksecurities.com';
      if (!token || !consumerKey) return NextResponse.json({ error: 'Kotak Neo credentials incomplete' }, { status: 403 });
      const headers: Record<string, string> = {
        Auth: token,
        Authorization: `Bearer ${token}`,
        ConsumerKey: consumerKey,
        ...(sid ? { Sid: sid } : {}),
        'neo-fin-key': 'neotradeapi',
        Accept: 'application/json',
      };
      const [hRes, pRes, oRes] = await Promise.all([
        fetch(`${baseUrl}/Portfolio/1.0/portfolio/v1/holdings`, { headers, signal: AbortSignal.timeout(8000) }),
        fetch(`${baseUrl}/Orders/2.0/quick/user/positions`, { headers, signal: AbortSignal.timeout(8000) }),
        fetch(`${baseUrl}/Orders/2.0/quick/user/orders`, { headers, signal: AbortSignal.timeout(8000) }),
      ]);
      const [hJson, pJson, oJson] = await Promise.all([
        hRes.ok ? hRes.json().catch(() => ({})) : Promise.resolve({}),
        pRes.ok ? pRes.json().catch(() => ({})) : Promise.resolve({}),
        oRes.ok ? oRes.json().catch(() => ({})) : Promise.resolve({}),
      ]);
      return NextResponse.json({
        broker: 'KOTAK_NEO',
        client_id: clientId,
        holdings: Array.isArray(hJson?.data) ? hJson.data : [],
        positions: Array.isArray(pJson?.data) ? pJson.data : [],
        orders: Array.isArray(oJson?.data) ? oJson.data : [],
        synced_at: new Date().toISOString(),
      });
    }

    if (broker === 'SHOONYA' || broker === 'FINVASIA') {
      if (!token || !clientId) return NextResponse.json({ error: 'Shoonya credentials incomplete' }, { status: 403 });
      const postShoonya = (endpoint: string, payload: Record<string, unknown>) =>
        fetch(`https://api.shoonya.com/NorenWClientTP/${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: `jData=${encodeURIComponent(JSON.stringify(payload))}&jKey=${encodeURIComponent(token)}`,
          signal: AbortSignal.timeout(8000),
        });
      const [hRes, pRes, oRes] = await Promise.all([
        postShoonya('Holdings', { uid: clientId, actid: clientId, prd: 'C' }),
        postShoonya('PositionBook', { uid: clientId, actid: clientId }),
        postShoonya('OrderBook', { uid: clientId }),
      ]);
      const [holdings, positions, orders] = await Promise.all([
        hRes.ok ? hRes.json().catch(() => []) : Promise.resolve([]),
        pRes.ok ? pRes.json().catch(() => []) : Promise.resolve([]),
        oRes.ok ? oRes.json().catch(() => []) : Promise.resolve([]),
      ]);
      return NextResponse.json({
        broker: 'SHOONYA',
        client_id: clientId,
        holdings: Array.isArray(holdings) ? holdings : [],
        positions: Array.isArray(positions) ? positions : [],
        orders: Array.isArray(orders) ? orders : [],
        synced_at: new Date().toISOString(),
      });
    }

    return NextResponse.json({ error: `Unified holdings sync not yet implemented for ${broker}` }, { status: 501 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to sync broker holdings';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
