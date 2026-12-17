import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';

export const dynamic = 'force-dynamic';

const BACKEND_URL = process.env.BACKTEST_RUNNER_URL || process.env.GCP_BACKTEST_SERVICE_URL || 'http://localhost:8080';
const READ_ENDPOINTS = new Set(['org', 'members', 'reviews', 'activity']);
const MUTATION_ENDPOINTS = new Set(['org', 'members/invite', 'reviews']);
const AUTHORIZED_ROLES = new Set(['OWNER', 'SENIOR_TRADER']);

class OrganizationAuthorizationError extends Error {}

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

async function membership(userId: string, orgId: string | null) {
  if (!orgId) return null;
  const { data, error } = await createServiceClient()
    .from('organization_members')
    .select('org_id,role')
    .eq('org_id', orgId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error('Organization membership could not be verified');
  return data;
}

async function requireOrganizationAuthorization(userId: string, orgId: string | null, allowedRoles: Set<string>) {
  const record = await membership(userId, orgId);
  if (!record || !allowedRoles.has(record.role)) {
    throw new OrganizationAuthorizationError('Insufficient organization privileges');
  }
  return record;
}

export async function GET(req: Request) {
  try {
    const userId = await authenticatedUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { searchParams } = new URL(req.url);
    const endpoint = searchParams.get('endpoint') || 'org';
    if (!READ_ENDPOINTS.has(endpoint)) {
      return NextResponse.json({ error: 'Unsupported team endpoint' }, { status: 400 });
    }
    const orgId = searchParams.get('org_id');
    if (endpoint !== 'org') {
      await requireOrganizationAuthorization(userId, orgId, new Set(['OWNER', 'SENIOR_TRADER', 'TRADER', 'ANALYST', 'VIEWER']));
    } else if (orgId) {
      const record = await membership(userId, orgId);
      if (!record) throw new OrganizationAuthorizationError('Organization membership could not be verified');
    }
    const params = new URLSearchParams({ user_id: userId });
    for (const key of ['org_id', 'status', 'limit']) {
      const value = searchParams.get(key);
      if (value) params.set(key, value);
    }
    const response = await fetch(`${BACKEND_URL}/api/v1/team/${endpoint}?${params.toString()}`, {
      headers: backendHeaders(userId),
    });
    return NextResponse.json(await response.json(), { status: response.status });
  } catch (err: any) {
    if (err instanceof OrganizationAuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return NextResponse.json({ error: err.message || 'Team service unavailable' }, { status: 502 });
  }
}

async function mutate(req: Request, method: 'POST' | 'PATCH') {
  try {
    const userId = await authenticatedUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const endpoint = new URL(req.url).searchParams.get('endpoint') || '';
    const roleUpdate = /^members\/[^/]+\/role$/.test(endpoint);
    const reviewAction = /^reviews\/[^/]+\/(approve|reject)$/.test(endpoint);
    if (!MUTATION_ENDPOINTS.has(endpoint) && !roleUpdate && !reviewAction) {
      return NextResponse.json({ error: 'Unsupported team mutation' }, { status: 400 });
    }
    const body = await req.json();
    if (endpoint === 'members/invite') {
      await requireOrganizationAuthorization(userId, body.org_id || null, new Set(['OWNER']));
    } else if (roleUpdate) {
      await requireOrganizationAuthorization(userId, body.org_id || null, new Set(['OWNER']));
    } else if (endpoint === 'reviews') {
      await requireOrganizationAuthorization(userId, body.org_id || null, new Set(['OWNER', 'SENIOR_TRADER', 'TRADER', 'ANALYST', 'VIEWER']));
    } else if (reviewAction) {
      const reviewId = endpoint.split('/')[1];
      const { data: review, error } = await createServiceClient()
        .from('strategy_reviews')
        .select('org_id')
        .eq('id', reviewId)
        .maybeSingle();
      if (error) throw new Error('Review could not be verified');
      if (!review || (body.org_id && body.org_id !== review.org_id)) {
        throw new OrganizationAuthorizationError('Review not found in this organization');
      }
      await requireOrganizationAuthorization(userId, review.org_id, AUTHORIZED_ROLES);
      body.org_id = review.org_id;
    }
    const scopedBody = { ...body, owner_id: userId, invited_by: userId, submitted_by: userId, reviewer_id: userId };
    const response = await fetch(`${BACKEND_URL}/api/v1/team/${endpoint}?user_id=${encodeURIComponent(userId)}`, {
      method,
      headers: backendHeaders(userId),
      body: JSON.stringify(scopedBody),
    });
    return NextResponse.json(await response.json(), { status: response.status });
  } catch (err: any) {
    if (err instanceof OrganizationAuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return NextResponse.json({ error: err.message || 'Team mutation unavailable' }, { status: 502 });
  }
}

export async function POST(req: Request) { return mutate(req, 'POST'); }
export async function PATCH(req: Request) { return mutate(req, 'PATCH'); }

export async function DELETE() {
  return NextResponse.json({ error: 'Team deletion is disabled' }, { status: 403 });
}
