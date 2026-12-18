import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { CredentialVault } from '@/lib/credential-vault';

export const dynamic = 'force-dynamic';

/**
 * GET /api/broker/dhan/holdings
 * Fetches live Demat holdings, intraday/delivery positions, and order book from DhanHQ v2.
 */
export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const vault = new CredentialVault();
    const account = await vault.getAccount(user.id, 'DHAN');
    if (!account) {
      return NextResponse.json({ error: 'DhanHQ account is not connected' }, { status: 404 });
    }

    const creds = await vault.decryptCredentials(account);
    const token = creds.access_token || creds.api_key;
    const clientId = creds.client_id || account.account_id;
    if (!token || !clientId) {
      return NextResponse.json({ error: 'DhanHQ credentials incomplete' }, { status: 403 });
    }

    const headers = {
      'access-token': token,
      'client-id': clientId,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };

    const [holdingsRes, positionsRes, ordersRes] = await Promise.all([
      fetch('https://api.dhan.co/v2/holdings', { headers, signal: AbortSignal.timeout(8000) }),
      fetch('https://api.dhan.co/v2/positions', { headers, signal: AbortSignal.timeout(8000) }),
      fetch('https://api.dhan.co/v2/orders', { headers, signal: AbortSignal.timeout(8000) }),
    ]);

    if (holdingsRes.status === 401 || positionsRes.status === 401) {
      return NextResponse.json(
        { error: 'DhanHQ session expired. Please reconnect your DhanHQ token.' },
        { status: 401 }
      );
    }

    const [holdings, positions, orders] = await Promise.all([
      holdingsRes.ok ? holdingsRes.json().catch(() => []) : Promise.resolve([]),
      positionsRes.ok ? positionsRes.json().catch(() => []) : Promise.resolve([]),
      ordersRes.ok ? ordersRes.json().catch(() => []) : Promise.resolve([]),
    ]);

    return NextResponse.json({
      broker: 'DHAN',
      client_id: clientId,
      holdings: Array.isArray(holdings) ? holdings : [],
      positions: Array.isArray(positions) ? positions : [],
      orders: Array.isArray(orders) ? orders : [],
      synced_at: new Date().toISOString(),
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to sync DhanHQ holdings';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
