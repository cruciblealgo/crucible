import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { ownedUpstoxConnection } from '@/lib/portfolio/upstox-readonly';

export const dynamic = 'force-dynamic';

/** Status only. No browser token collection or generic broker-vault entry. */
export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
  return NextResponse.json({ success: true, connection: ownedUpstoxConnection(user.id), token_capability: 'CONTROLLED_UPSTOX_ANALYTICS_TOKEN_GET_ONLY' }, { headers: { 'Cache-Control': 'no-store' } });
}
