import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/backendProxy';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const POST_ENDPOINTS = new Set(['decompose', 'sensitivity-what-if']);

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
  try {
    const userId = await authenticatedUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { searchParams } = new URL(req.url);
    const endpoint = searchParams.get('endpoint') || '';
    const isScopedEndpoint = /^((exposures|regime-pnl)\/[^/]+)$/.test(endpoint);
    if (endpoint !== 'regime-calendar' && !isScopedEndpoint) {
      return NextResponse.json({ error: 'Unsupported factor endpoint' }, { status: 400 });
    }
    const params = new URLSearchParams({ user_id: userId });
    if (endpoint === 'regime-calendar') {
      params.delete('user_id');
      const days = searchParams.get('days');
      if (days) params.set('days', days);
    }
    const resp = await fetchBackend(`/api/v1/factors/${endpoint}?${params.toString()}`, {
      headers: backendHeaders(userId),
    });
    return NextResponse.json(await resp.json(), { status: resp.status });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Factor service unavailable' },
      { status: 502 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const userId = await authenticatedUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const endpoint = new URL(req.url).searchParams.get('endpoint') || 'decompose';
    if (!POST_ENDPOINTS.has(endpoint)) {
      return NextResponse.json({ error: 'Unsupported factor endpoint' }, { status: 400 });
    }
    const body = await req.json();
    const resp = await fetchBackend(`/api/v1/factors/${endpoint}`, {
      method: 'POST',
      headers: backendHeaders(userId),
      body: JSON.stringify({ ...body, user_id: userId }),
    });
    return NextResponse.json(await resp.json(), { status: resp.status });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Factor service unavailable' },
      { status: 502 }
    );
  }
}
