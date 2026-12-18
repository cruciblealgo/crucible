import { NextRequest, NextResponse } from 'next/server';
import { registerOAuthClient } from '@/lib/mcp/oauth';

export const dynamic = 'force-dynamic';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, MCP-Protocol-Version',
  'Cache-Control': 'no-store',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

/**
 * RFC 7591 OAuth 2.0 Dynamic Client Registration (used by ChatGPT, Claude.ai, and MCP clients).
 */
export async function POST(req: NextRequest) {
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'invalid_client_metadata', error_description: 'Invalid JSON payload' },
      { status: 400, headers: CORS }
    );
  }

  const redirectUris: string[] = Array.isArray(body?.redirect_uris)
    ? body.redirect_uris.filter((u: unknown) => typeof u === 'string' && /^https?:\/\//i.test(u))
    : [];

  if (redirectUris.length === 0) {
    return NextResponse.json(
      {
        error: 'invalid_redirect_uri',
        error_description: 'At least one valid redirect_uri is required.',
      },
      { status: 400, headers: CORS }
    );
  }

  const clientName =
    typeof body?.client_name === 'string' && body.client_name.trim()
      ? body.client_name.trim()
      : 'MCP Client';

  const authMethod = String(body?.token_endpoint_auth_method || 'none');
  const issueSecret = authMethod !== 'none';

  const registered = await registerOAuthClient({
    clientName,
    redirectUris,
    issueSecret,
  });

  return NextResponse.json(registered, { status: 201, headers: CORS });
}
