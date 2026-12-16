import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/backendProxy';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

// Allowlisted institutional endpoints that can be proxied
const ALLOWED_ENDPOINTS = new Set([
  'regime/current',
  'regime/history',
  'market/status',
  'positions/summary',
  'risk/monitor',
  'analytics/overview',
]);

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const endpoint = searchParams.get('endpoint') || 'regime/current';

  // Validate endpoint against allowlist to prevent SSRF / path traversal
  if (!ALLOWED_ENDPOINTS.has(endpoint)) {
    return NextResponse.json(
      { success: false, error: `Endpoint '${endpoint}' is not permitted through this proxy.` },
      { status: 403 }
    );
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // Institutional endpoints require authentication
  if (!user) {
    return NextResponse.json(
      { success: false, error: 'Authentication required for institutional features.' },
      { status: 401 }
    );
  }

  const params = new URLSearchParams();
  searchParams.forEach((value, key) => {
    if (key !== 'endpoint') params.set(key, value);
  });

  const queryStr = params.toString() ? `?${params.toString()}` : '';

  try {
    const resp = await fetchBackend(`/api/v1/institutional/${endpoint}${queryStr}`, {
      headers: { 'Content-Type': 'application/json' },
    });
    const data = await resp.json();
    return NextResponse.json(data, { status: resp.status });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: 'Backend service unavailable.' },
      { status: 502 }
    );
  }
}