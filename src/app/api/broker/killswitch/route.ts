import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { secureLog } from '@/lib/secure-logger';

export const dynamic = 'force-dynamic';

const KILLSWITCH_URL = '/api/kill-switch';

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const userId = user?.id;

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { reason, broker_name } = body;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      // The primary route requires the original authenticated browser session.
      // Never replace it with a shared secret or a caller-supplied tenant ID.
      Cookie: req.headers.get('cookie') || '',
    };

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
    const res = await fetch(`${baseUrl}${KILLSWITCH_URL}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason, broker_name, user_id: userId }),
    });

    const data = await res.json();

    if (!res.ok) {
      secureLog.error('KillSwitch proxy failed', { userId, status: res.status, error: data.error });
      return NextResponse.json(data, { status: res.status });
    }

    secureLog.warn('KillSwitch executed via proxy', { userId, reason });

    return NextResponse.json(data);
  } catch (err: any) {
    secureLog.error('KillSwitch proxy error', { error: err.message });
    return NextResponse.json({ error: 'Kill switch proxy failed' }, { status: 500 });
  }
}
