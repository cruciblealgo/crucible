import { NextRequest, NextResponse } from 'next/server';
import { POST as shoonyaLoginPost } from '@/app/api/broker/shoonya-login/route';
import { POST as angelLoginPost } from '@/app/api/broker/angel-login/route';
import { POST as kotakLoginPost } from '@/app/api/broker/kotak-login/route';
import { POST as brokerGenericPost } from '@/app/api/broker/route';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ broker: string }> }
) {
  const { broker } = await params;
  const normalized = (broker || '').toUpperCase();
  const url = new URL(req.url);

  // DhanHQ uses 24h access-token + client-id credentials, not OAuth redirect
  if (normalized === 'DHAN') {
    const connectUrl = new URL('/brokers', url.origin);
    connectUrl.searchParams.set('connect', 'DHAN');
    return NextResponse.redirect(connectUrl);
  }

  const target = new URL('/api/broker/oauth/authorize', url.origin);
  target.searchParams.set('broker', normalized);

  // Copy any additional query parameters
  url.searchParams.forEach((val, key) => {
    if (key !== 'broker') {
      target.searchParams.set(key, val);
    }
  });

  return NextResponse.redirect(target);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ broker: string }> }
) {
  const { broker } = await context.params;
  const normalizedBroker = (broker || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  if (normalizedBroker === 'shoonya' || normalizedBroker === 'finvasia') {
    return shoonyaLoginPost(req);
  }
  if (normalizedBroker === 'angel' || normalizedBroker === 'angelone' || normalizedBroker === 'smartapi') {
    return angelLoginPost(req);
  }
  if (normalizedBroker === 'kotak' || normalizedBroker === 'kotakneo' || normalizedBroker === 'neo') {
    return kotakLoginPost(req);
  }

  // Delta Exchange, Dhan, Fyers, AliceBlue, Upstox direct token, etc.
  return brokerGenericPost(req);
}
