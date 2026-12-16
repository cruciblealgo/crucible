import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/backendProxy';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const READ_ENDPOINTS = new Set(['fills', 'summary', 'broker-ranking']);

function backendHeaders(userId: string): HeadersInit {
  const serviceSecret = process.env.BACKTEST_RUNNER_SECRET;
  if (!serviceSecret) throw new Error('BACKTEST_RUNNER_SECRET is not configured');
  return { 'Content-Type': 'application/json', 'X-User-ID': userId, 'X-Service-Auth': serviceSecret };
}

async function authenticatedUserId() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  return error || !user?.id ? null : user.id;
}

export async function GET(req: Request) {
  try {
    const userId = await authenticatedUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { searchParams } = new URL(req.url);
    const endpoint = searchParams.get('endpoint') || 'fills';
    if (!READ_ENDPOINTS.has(endpoint)) {
      return NextResponse.json({ error: 'Unsupported TCA endpoint' }, { status: 400 });
    }
    const params = new URLSearchParams({ user_id: userId });
    for (const key of ['strategy_id', 'from_date', 'limit']) {
      const value = searchParams.get(key);
      if (value) params.set(key, value);
    }
    const response = await fetchBackend(`/api/v1/tca/${endpoint}?${params.toString()}`, {
      headers: {
        ...backendHeaders(userId),
      },
    });
    return NextResponse.json(await response.json(), { status: response.status });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'TCA service unavailable' }, { status: 502 });
  }
}

export async function POST(req: Request) {
  try {
    const userId = await authenticatedUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const endpoint = new URL(req.url).searchParams.get('endpoint') || 'fills/ingest';
    // Seeding creates synthetic cross-user data and is not a normal runtime API.
    if (endpoint === 'seed') {
      return NextResponse.json({ error: 'Synthetic TCA seeding is disabled' }, { status: 403 });
    }
    if (endpoint !== 'fills/ingest') {
      return NextResponse.json({ error: 'Unsupported TCA endpoint' }, { status: 400 });
    }
    const body = await req.json();
    const scopedBody = Array.isArray(body)
      ? body.map((fill) => ({ ...fill, user_id: userId }))
      : body?.fills && Array.isArray(body.fills)
        ? { ...body, user_id: userId, fills: body.fills.map((fill: any) => ({ ...fill, user_id: userId })) }
        : { ...body, user_id: userId };
    const response = await fetchBackend(`/api/v1/tca/fills/ingest?user_id=${encodeURIComponent(userId)}`, {
      method: 'POST',
      headers: {
        ...backendHeaders(userId),
      },
      body: JSON.stringify(scopedBody),
    });
    return NextResponse.json(await response.json(), { status: response.status });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'TCA service unavailable' }, { status: 502 });
  }
}
