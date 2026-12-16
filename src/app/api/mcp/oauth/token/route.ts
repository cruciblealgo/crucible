import { NextRequest, NextResponse } from 'next/server';
import { exchangeAuthorizationCode, refreshOAuthToken } from '@/lib/mcp/oauth';

export const dynamic = 'force-dynamic';

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, MCP-Protocol-Version',
  'Cache-Control': 'no-store',
  Pragma: 'no-cache',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: HEADERS });
}

function parseBasicAuth(req: NextRequest): { clientId?: string; clientSecret?: string } {
  const auth = req.headers.get('authorization');
  if (!auth || !/^Basic\s+/i.test(auth)) return {};
  try {
    const decoded = Buffer.from(auth.replace(/^Basic\s+/i, '').trim(), 'base64').toString('utf8');
    const idx = decoded.indexOf(':');
    if (idx === -1) return {};
    return {
      clientId: decodeURIComponent(decoded.slice(0, idx)),
      clientSecret: decodeURIComponent(decoded.slice(idx + 1)),
    };
  } catch {
    return {};
  }
}

export async function POST(req: NextRequest) {
  const contentType = req.headers.get('content-type') || '';
  let params: Record<string, string> = {};

  try {
    if (contentType.includes('application/json')) {
      const json = await req.json();
      for (const [k, v] of Object.entries(json || {})) {
        if (v != null) params[k] = String(v);
      }
    } else {
      const text = await req.text();
      const sp = new URLSearchParams(text);
      sp.forEach((v, k) => {
        params[k] = v;
      });
    }
  } catch {
    return NextResponse.json(
      { error: 'invalid_request', error_description: 'Malformed token request body' },
      { status: 400, headers: HEADERS }
    );
  }

  const basic = parseBasicAuth(req);
  const clientId = params.client_id || basic.clientId || '';
  const clientSecret = params.client_secret || basic.clientSecret || null;
  const grantType = params.grant_type || '';

  try {
    if (grantType === 'authorization_code') {
      if (!params.code || !clientId) {
        return NextResponse.json(
          { error: 'invalid_request', error_description: 'code and client_id are required' },
          { status: 400, headers: HEADERS }
        );
      }
      const tokenResponse = await exchangeAuthorizationCode({
        code: params.code,
        clientId,
        clientSecret,
        redirectUri: params.redirect_uri || null,
        codeVerifier: params.code_verifier || null,
      });
      return NextResponse.json(tokenResponse, { status: 200, headers: HEADERS });
    }

    if (grantType === 'refresh_token') {
      if (!params.refresh_token) {
        return NextResponse.json(
          { error: 'invalid_request', error_description: 'refresh_token is required' },
          { status: 400, headers: HEADERS }
        );
      }
      const tokenResponse = await refreshOAuthToken({
        refreshToken: params.refresh_token,
        clientId: clientId || null,
        clientSecret,
      });
      return NextResponse.json(tokenResponse, { status: 200, headers: HEADERS });
    }

    return NextResponse.json(
      { error: 'unsupported_grant_type' },
      { status: 400, headers: HEADERS }
    );
  } catch (err) {
    const code = err instanceof Error ? err.message : 'invalid_grant';
    const status = code === 'invalid_client' ? 401 : 400;
    return NextResponse.json({ error: code }, { status, headers: HEADERS });
  }
}
