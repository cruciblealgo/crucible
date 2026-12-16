import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  createAuthorizationCode,
  getOAuthClient,
  isRedirectUriAllowed,
} from '@/lib/mcp/oauth';
import { normalizeMcpScopes } from '@/lib/mcp/tier-access';

export const dynamic = 'force-dynamic';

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
  const clientId = String(body?.clientId || '').trim();
  const redirectUri = String(body?.redirectUri || '').trim();
  const state = typeof body?.state === 'string' ? body.state : '';
  const codeChallenge = typeof body?.codeChallenge === 'string' ? body.codeChallenge : null;
  const codeChallengeMethod =
    typeof body?.codeChallengeMethod === 'string' ? body.codeChallengeMethod : null;
  const scope = normalizeMcpScopes(body?.scope, ['mcp:tools']).join(' ');

  if (!clientId || !redirectUri) {
    return NextResponse.json({ error: 'client_id and redirect_uri are required' }, { status: 400 });
  }

  const client = await getOAuthClient(clientId);
  if (!client) {
    return NextResponse.json({ error: 'Unknown OAuth client_id' }, { status: 400 });
  }

  if (!isRedirectUriAllowed(client, redirectUri)) {
    return NextResponse.json({ error: 'Redirect URI is not allowed for this client' }, { status: 400 });
  }

  const code = await createAuthorizationCode({
    clientId: client.client_id,
    userId: user.id,
    redirectUri,
    codeChallenge,
    codeChallengeMethod,
    scope,
  });

  const target = new URL(redirectUri);
  target.searchParams.set('code', code);
  if (state) target.searchParams.set('state', state);

  return NextResponse.json({ redirectUrl: target.toString() });
}
