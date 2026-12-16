import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/backendProxy';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

function validEndpoint(endpoint: string): boolean {
  if (endpoint === 'portfolios') return true;
  const match = endpoint.match(/^portfolios\/([^/]+)\/(slots|correlation-matrix|optimize|rebalance|rebalance-log)$/);
  return Boolean(match && match[1] !== '..' && !match[1].includes('\\'));
}

async function authenticatedUserId() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  return error || !user?.id ? null : user.id;
}

function proxyHeaders(userId: string): Record<string, string> {
  const serviceSecret = process.env.BACKTEST_RUNNER_SECRET;
  if (!serviceSecret) throw new Error('BACKTEST_RUNNER_SECRET is not configured');
  return {
    'Content-Type': 'application/json',
    'X-User-ID': userId,
    'X-Service-Auth': serviceSecret,
  };
}

async function proxy(req: Request, method: 'GET' | 'POST' | 'PATCH') {
  try {
    const userId = await authenticatedUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const endpoint = new URL(req.url).searchParams.get('endpoint') ||
      (method === 'GET' ? 'portfolios' : 'portfolios');
    if (!validEndpoint(endpoint)) {
      return NextResponse.json({ error: 'Unsupported allocator endpoint' }, { status: 400 });
    }

    const params = new URLSearchParams({ user_id: userId });
    if (method === 'GET') {
      const strategyId = new URL(req.url).searchParams.get('strategy_id');
      const rawLimit = Number(new URL(req.url).searchParams.get('limit') || 10);
      if (strategyId) params.set('strategy_id', strategyId);
      if (Number.isInteger(rawLimit) && rawLimit > 0) params.set('limit', String(Math.min(rawLimit, 100)));
    }
    const body = method === 'GET' ? undefined : JSON.stringify({
      ...await req.json(),
      user_id: userId,
    });
    const response = await fetchBackend(`/api/v1/allocator/${endpoint}?${params.toString()}`, {
      method,
      headers: proxyHeaders(userId),
      body,
    });
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Allocator service unavailable' }, { status: 502 });
  }
}

export async function GET(req: Request) { return proxy(req, 'GET'); }
export async function POST(req: Request) { return proxy(req, 'POST'); }
export async function PATCH(req: Request) { return proxy(req, 'PATCH'); }
