import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const BACKEND_URL = process.env.BACKTEST_RUNNER_URL || process.env.GCP_BACKTEST_SERVICE_URL || 'http://localhost:8080';

const ENDPOINT_MAP: Record<string, string> = {
  'snapshot': 'snapshot',
  'option-chain': 'option-chain',
  'screener': 'screener',
  'fii-dii-flows': 'fii-dii-flows',
  'oi-buildup': 'oi-buildup',
  'pcr-history': 'pcr-history',
  'vix-term-structure': 'vix-term-structure',
  'alerts': 'alerts',
};

async function authenticatedAlertContext(): Promise<{ userId: string; secret: string } | null> {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user?.id) return null;
  const secret = (process.env.BACKTEST_RUNNER_SECRET || '').trim();
  if (!secret) throw new Error('BACKTEST_RUNNER_SECRET is not configured');
  return { userId: user.id, secret };
}

function alertHeaders(userId: string, secret: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'X-Service-Auth': secret,
    'X-User-ID': userId,
  };
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const endpoint = searchParams.get('endpoint') || 'snapshot';

  const backendEndpoint = ENDPOINT_MAP[endpoint];
  if (!backendEndpoint) {
    return NextResponse.json(
      { error: `Unsupported endpoint: ${endpoint}` },
      { status: 404 }
    );
  }

  const params = new URLSearchParams();
  searchParams.forEach((value, key) => {
    // Caller-selected tenant identity is never forwarded for private alerts.
    if (key !== 'endpoint' && !(endpoint === 'alerts' && key === 'user_id')) params.set(key, value);
  });

  try {
    let headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (endpoint === 'alerts') {
      const context = await authenticatedAlertContext();
      if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      headers = alertHeaders(context.userId, context.secret);
    }
    const resp = await fetch(`${BACKEND_URL}/api/v1/intel/${backendEndpoint}?${params.toString()}`, {
      headers,
      cache: 'no-store',
    });

    const data = await resp.json();
    return NextResponse.json(data, { status: resp.status });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Market Intelligence service unavailable' },
      { status: 502 }
    );
  }
}

export async function PATCH(req: Request) {
  const { searchParams } = new URL(req.url);
  const endpoint = searchParams.get('endpoint');

  if (endpoint?.startsWith('alerts/') && endpoint.endsWith('/read')) {
    const alertId = endpoint.split('/')[1];

    // Sanitize: only allow safe alphanumeric/UUID alert IDs — prevent path traversal
    const ALERT_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
    if (!alertId || !ALERT_ID_RE.test(alertId)) {
      return NextResponse.json({ error: 'Invalid alert ID format.' }, { status: 400 });
    }

    try {
      const context = await authenticatedAlertContext();
      if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      const resp = await fetch(`${BACKEND_URL}/api/v1/intel/alerts/${alertId}/read`, {
        method: 'PATCH',
        headers: alertHeaders(context.userId, context.secret),
      });
      const data = await resp.json();
      return NextResponse.json(data, { status: resp.status });
    } catch (err: any) {
      return NextResponse.json(
        { error: err.message || 'Failed to mark alert as read' },
        { status: 502 }
      );
    }
  }

  return NextResponse.json({ error: 'Unsupported PATCH endpoint' }, { status: 404 });
}
