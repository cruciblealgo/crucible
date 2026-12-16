import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const BACKEND_URL = process.env.BACKTEST_RUNNER_URL || process.env.GCP_BACKTEST_SERVICE_URL || 'http://localhost:8080';
const PUBLIC_READ_ENDPOINTS = new Set(['listings']);
const POST_ENDPOINTS = new Set(['publish', 'subscribe']);

async function authenticatedUserId() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  return error || !user?.id ? null : user.id;
}

function backendHeaders(userId: string): HeadersInit {
  const serviceSecret = process.env.BACKTEST_RUNNER_SECRET;
  if (!serviceSecret) throw new Error('BACKTEST_RUNNER_SECRET is not configured');
  return {
    'Content-Type': 'application/json',
    'X-User-ID': userId,
    'X-Service-Auth': serviceSecret,
  };
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const endpoint = searchParams.get('endpoint') || 'listings';
  const publicRead = PUBLIC_READ_ENDPOINTS.has(endpoint) || /^listings\/[^/]+(\/track-record)?$/.test(endpoint);
  const privateRead = endpoint === 'subscriptions';
  if (!publicRead && !privateRead) {
    return NextResponse.json({ error: 'Unsupported marketplace endpoint' }, { status: 400 });
  }

  try {
    const params = new URLSearchParams();
    let headers: HeadersInit = { 'Content-Type': 'application/json' };
    if (privateRead) {
      const userId = await authenticatedUserId();
      if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      headers = backendHeaders(userId);
      params.set('user_id', userId);
    } else {
      for (const key of ['asset_class', 'sort_by', 'verified_only']) {
        const value = searchParams.get(key);
        if (value) params.set(key, value);
      }
    }
    const resp = await fetch(`${BACKEND_URL}/api/v1/marketplace/${endpoint}?${params.toString()}`, { headers });
    return NextResponse.json(await resp.json(), { status: resp.status });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Marketplace service unavailable' },
      { status: 502 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const userId = await authenticatedUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const endpoint = new URL(req.url).searchParams.get('endpoint') || 'publish';
    if (!POST_ENDPOINTS.has(endpoint)) {
      return NextResponse.json({ error: 'Unsupported marketplace endpoint' }, { status: 400 });
    }
    const body = await req.json();
    const {
      publisher_id: _publisherId,
      subscriber_id: _subscriberId,
      verification_status: _verificationStatus,
      verification_hash: _verificationHash,
      verification_broker: _verificationBroker,
      verified_since: _verifiedSince,
      ...safeBody
    } = body;
    const scopedBody = { ...safeBody, publisher_id: userId, subscriber_id: userId };
    const resp = await fetch(`${BACKEND_URL}/api/v1/marketplace/${endpoint}`, {
      method: 'POST',
      headers: backendHeaders(userId),
      body: JSON.stringify(scopedBody),
    });
    return NextResponse.json(await resp.json(), { status: resp.status });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Marketplace service unavailable' },
      { status: 502 }
    );
  }
}
