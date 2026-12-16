import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, MCP-Protocol-Version',
  'Cache-Control': 'no-store',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function GET(req: NextRequest) {
  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, '') ||
    req.nextUrl.origin ||
    'https://www.cruciblealgo.com';

  return NextResponse.json(
    {
      resource: `${origin}/api/mcp/server`,
      authorization_servers: [origin],
      scopes_supported: ['mcp:tools', 'read'],
      bearer_methods_supported: ['header'],
      resource_documentation: `${origin}/mcp`,
    },
    { status: 200, headers: CORS }
  );
}
