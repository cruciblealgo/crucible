import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getPgPool } from '@/lib/aws/postgres';
import { registerOAuthClient } from '@/lib/mcp/oauth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user?.id) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const pool = getPgPool();
  const res = await pool.query(
    `SELECT client_id, client_name, redirect_uris, created_at
     FROM public.mcp_oauth_clients
     WHERE created_by_user_id = $1
     ORDER BY created_at DESC`,
    [user.id]
  );

  return NextResponse.json({ clients: res.rows });
}

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user?.id) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const clientName =
    typeof body?.clientName === 'string' && body.clientName.trim()
      ? body.clientName.trim()
      : 'Gemini / Web AI Connector';

  const redirectUris: string[] = [];
  if (typeof body?.redirectUri === 'string' && /^https?:\/\//i.test(body.redirectUri.trim())) {
    redirectUris.push(body.redirectUri.trim());
  }

  const created = await registerOAuthClient({
    clientName,
    redirectUris,
    createdByUserId: user.id,
    issueSecret: true,
  });

  return NextResponse.json(
    {
      clientId: created.client_id,
      clientSecret: created.client_secret,
      clientName: created.client_name,
      redirectUris: created.redirect_uris,
    },
    { status: 201 }
  );
}
