import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { latestOwnedUpstoxPortfolio, syncOwnedUpstoxPortfolio } from '@/lib/portfolio/upstox-store';
import { sameOriginMutation } from '@/lib/portfolio/upstox-readonly';

export const dynamic = 'force-dynamic';

async function authenticatedUserId() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  return error || !user?.id ? null : user.id;
}

function failure(error: unknown) {
  const code = String((error as any)?.code || 'UPSTOX_SYNC_FAILED');
  return NextResponse.json({ success: false, code, error: error instanceof Error ? error.message : 'Portfolio synchronization failed.' }, { status: Number((error as any)?.status || 500), headers: { 'Cache-Control': 'no-store' } });
}

export async function GET() {
  try {
    const userId = await authenticatedUserId();
    if (!userId) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    return NextResponse.json({ success: true, snapshot: await latestOwnedUpstoxPortfolio(userId), execution_enabled: false }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}

/** A sync is a server-side read transaction, never a broker order operation. */
export async function POST(req: Request) {
  try {
    if (!sameOriginMutation(req)) return NextResponse.json({ success: false, error: 'Same-origin authenticated POST required.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
    const userId = await authenticatedUserId();
    if (!userId) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const snapshot = await syncOwnedUpstoxPortfolio(userId);
    return NextResponse.json({ success: true, snapshot, execution_enabled: false, notice: 'Broker evidence stored. No rebalance or order was created.' }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}
