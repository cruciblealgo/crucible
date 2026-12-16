import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const sb = await createClient();
    const { data: { user } } = await sb.auth.getUser();

    if (!user) {
      return NextResponse.json({ missed: [], total: 0 });
    }

    const userId = user.id;
    const { searchParams } = new URL(req.url);
    const limit = Number(searchParams.get('limit') || '20');

    const { data, error } = await sb
      .from('missed_trades')
      .select('*')
      .eq('user_id', userId)
      .order('triggered_at', { ascending: false })
      .limit(limit);

    if (error) {
      // Table might not exist yet — return empty
      return NextResponse.json({ missed: [], total: 0 });
    }

    return NextResponse.json({ missed: data || [], total: data?.length || 0 });
  } catch (err: any) {
    return NextResponse.json({ missed: [], total: 0 });
  }
}
