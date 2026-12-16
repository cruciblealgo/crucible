/**
 * Crucible Remote MCP Server — Streamable HTTP / JSON-RPC 2.0 Endpoint
 * =====================================================================
 * Implements Model Context Protocol (MCP) Streamable HTTP transport
 * (protocolVersion "2025-03-26" and "2024-11-05") over POST /api/mcp/server.
 *
 * Authentication Policy:
 * All POST JSON-RPC requests (including `initialize`, `ping`, `tools/list`,
 * and `tools/call`) consistently require a valid Crucible MCP API key via
 * `Authorization: Bearer <key>` or `x-crucible-api-key`, verified by
 * `authenticateMcpRequest(req)` from `@/lib/mcp/server-auth`.
 * Unauthenticated requests receive HTTP 401 with a JSON-RPC -32001 error
 * and `WWW-Authenticate: Bearer realm="Crucible MCP"`.
 *
 * Supported JSON-RPC 2.0 Methods:
 * - initialize
 * - notifications/initialized
 * - ping
 * - tools/list
 * - tools/call
 */

import { NextRequest, NextResponse } from 'next/server';
import { authenticateMcpRequest, type McpAuthContext } from '@/lib/mcp/server-auth';
import { callMcpTool, listMcpTools, type McpToolContext } from '@/lib/mcp/server-tools';
import { getAppOrigin, isSelfHosted, LOCAL_USER } from '@/lib/self-hosted';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const SUPPORTED_PROTOCOL_VERSIONS = ['2025-03-26', '2024-11-05'] as const;
const DEFAULT_PROTOCOL_VERSION = '2025-03-26';

/** Tools that are strictly public, stateless, and safe to invoke without an API key. */
const PUBLIC_RESEARCH_TOOLS = new Set(['get_market_snapshot', 'run_backtest']);

/** Strict per-IP rate limits for unauthenticated public MCP callers (10 req/min & 50 req/day). */
const PUBLIC_MINUTE_LIMIT = 10;
const PUBLIC_MINUTE_WINDOW_MS = 60_000;
const PUBLIC_DAILY_LIMIT = 50;
const PUBLIC_DAILY_WINDOW_MS = 86_400_000;

interface PublicRateBucket {
  minuteStamps: number[];
  dailyStamps: number[];
}

const publicRateBuckets = new Map<string, PublicRateBucket>();

function checkPublicRateLimit(req: NextRequest): {
  allowed: boolean;
  retryAfterSeconds?: number;
  reason?: string;
} {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'unknown';
  const now = Date.now();
  const minCutoff = now - PUBLIC_MINUTE_WINDOW_MS;
  const dayCutoff = now - PUBLIC_DAILY_WINDOW_MS;

  const existing = publicRateBuckets.get(ip) || { minuteStamps: [], dailyStamps: [] };
  const minuteStamps = existing.minuteStamps.filter((ts) => ts > minCutoff);
  const dailyStamps = existing.dailyStamps.filter((ts) => ts > dayCutoff);

  if (minuteStamps.length >= PUBLIC_MINUTE_LIMIT) {
    publicRateBuckets.set(ip, { minuteStamps, dailyStamps });
    const oldest = minuteStamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + PUBLIC_MINUTE_WINDOW_MS - now) / 1000));
    return { allowed: false, retryAfterSeconds, reason: '10 requests/minute limit reached' };
  }

  if (dailyStamps.length >= PUBLIC_DAILY_LIMIT) {
    publicRateBuckets.set(ip, { minuteStamps, dailyStamps });
    const oldest = dailyStamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + PUBLIC_DAILY_WINDOW_MS - now) / 1000));
    return { allowed: false, retryAfterSeconds, reason: '50 requests/day limit reached' };
  }

  minuteStamps.push(now);
  dailyStamps.push(now);
  publicRateBuckets.set(ip, { minuteStamps, dailyStamps });

  if (publicRateBuckets.size > 2000) {
    for (const [k, b] of publicRateBuckets.entries()) {
      if (b.dailyStamps.every((ts) => ts <= dayCutoff)) publicRateBuckets.delete(k);
    }
  }
  return { allowed: true };
}

const SERVER_INFO = {
  name: 'crucible-quant-mcp',
  version: '1.0.0',
};

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, x-crucible-api-key, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Expose-Headers': 'WWW-Authenticate',
  'Cache-Control': 'no-store',
};

function getOrigin(req: NextRequest): string {
  return getAppOrigin(req.nextUrl.origin);
}

function unauthorizedResponse(req: NextRequest, reqId: string | number | null) {
  const origin = getOrigin(req);
  return NextResponse.json(
    jsonRpcError(
      reqId,
      -32001,
      'Unauthorized: valid Crucible MCP Bearer API key or OAuth token required.'
    ),
    {
      status: 401,
      headers: {
        ...CORS_HEADERS,
        'WWW-Authenticate': `Bearer realm="Crucible MCP", resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
      },
    }
  );
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

function jsonRpcSuccess(id: string | number | null, result: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, result };
}

function jsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown
): JsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    error: { code, message, ...(data !== undefined ? { data } : {}) },
  };
}

function negotiateProtocolVersion(requested?: unknown): string {
  if (
    typeof requested === 'string' &&
    (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
  ) {
    return requested;
  }
  return DEFAULT_PROTOCOL_VERSION;
}

async function handleJsonRpcMessage(
  msg: JsonRpcRequest,
  ctx: McpToolContext,
  isAuthenticated: boolean
): Promise<JsonRpcResponse | null> {
  const id = msg.id !== undefined ? msg.id : null;
  const isNotification = msg.id === undefined;

  if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string' || !msg.method) {
    return jsonRpcError(id, -32600, 'Invalid Request: expected JSON-RPC 2.0 object with method.');
  }

  const method = msg.method;
  const params =
    msg.params && typeof msg.params === 'object' && !Array.isArray(msg.params)
      ? msg.params
      : {};

  // MCP notifications (no response body expected when id is omitted)
  if (method === 'notifications/initialized' || method.startsWith('notifications/')) {
    return isNotification ? null : jsonRpcSuccess(id, {});
  }

  switch (method) {
    case 'initialize': {
      const protocolVersion = negotiateProtocolVersion(params.protocolVersion);
      return jsonRpcSuccess(id, {
        protocolVersion,
        capabilities: {
          tools: { listChanged: false },
          resources: { listChanged: false },
          prompts: { listChanged: false },
        },
        serverInfo: SERVER_INFO,
        instructions:
          'Crucible Quantitative Research & Portfolio MCP Server. Public research tools (get_market_snapshot, run_backtest) require no authentication; portfolio & rebalance tools require a Crucible API key or OAuth and explicit 2FA approval for live execution.',
      });
    }

    case 'ping': {
      return jsonRpcSuccess(id, {});
    }

    case 'resources/list': {
      return jsonRpcSuccess(id, { resources: [] });
    }

    case 'prompts/list': {
      return jsonRpcSuccess(id, { prompts: [] });
    }

    case 'tools/list': {
      return jsonRpcSuccess(id, {
        tools: listMcpTools(),
      });
    }

    case 'tools/call': {
      const toolName = typeof params.name === 'string' ? params.name : '';
      if (!toolName) {
        return jsonRpcError(id, -32602, 'Invalid params: "name" is required for tools/call.');
      }
      if (!isAuthenticated && !PUBLIC_RESEARCH_TOOLS.has(toolName)) {
        return jsonRpcError(
          id,
          -32001,
          `Unauthorized: "${toolName}" requires a Crucible MCP API key or OAuth token. Run "crucible login <api-key>" or pass Authorization: Bearer <cr_live_key>. Public zero-auth tools: ${Array.from(PUBLIC_RESEARCH_TOOLS).join(', ')}.`
        );
      }
      const result = await callMcpTool(toolName, params.arguments, ctx);
      return jsonRpcSuccess(id, result);
    }

    default: {
      return jsonRpcError(id, -32601, `Method not found: "${method}".`);
    }
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

export async function GET(req: NextRequest) {
  const auth = await authenticateMcpRequest(req).catch(() => null);
  if (!auth) {
    return unauthorizedResponse(req, null);
  }

  return NextResponse.json(
    {
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32000,
        message: 'Method Not Allowed: use POST for MCP Streamable HTTP JSON-RPC 2.0 requests.',
      },
    },
    {
      status: 405,
      headers: {
        ...CORS_HEADERS,
        Allow: 'POST, OPTIONS',
      },
    }
  );
}

export async function POST(req: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      jsonRpcError(null, -32700, 'Parse error: invalid JSON payload.'),
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const reqId =
    rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody) && 'id' in rawBody
      ? ((rawBody as JsonRpcRequest).id ?? null)
      : null;

  let auth: McpAuthContext | null = null;
  const hasAuthHeader =
    Boolean(req.headers.get('authorization')) || Boolean(req.headers.get('x-crucible-api-key'));

  if (hasAuthHeader) {
    try {
      auth = await authenticateMcpRequest(req);
    } catch (err) {
      console.error('[MCP Server] Auth verification error:', err);
      return NextResponse.json(
        jsonRpcError(reqId, -32603, 'Internal authentication service error.'),
        { status: 500, headers: CORS_HEADERS }
      );
    }

    if (!auth) {
      return unauthorizedResponse(req, reqId);
    }
  } else {
    const rateCheck = checkPublicRateLimit(req);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        jsonRpcError(
          reqId,
          -32002,
          `Public MCP rate limit exceeded (${rateCheck.reason}). Create a free API key at /mcp or run crucible.mcpb locally for unlimited access.`
        ),
        {
          status: 429,
          headers: {
            ...CORS_HEADERS,
            'Retry-After': String(rateCheck.retryAfterSeconds ?? 60),
          },
        }
      );
    }
  }

  const selfHosted = isSelfHosted();
  const origin = getAppOrigin(req.nextUrl.origin);
  const isAuthenticated = selfHosted || auth !== null;
  const ctx: McpToolContext = {
    userId: auth?.userId ?? (selfHosted ? LOCAL_USER.id : 'public-anonymous'),
    keyId: auth?.keyId ?? (selfHosted ? 'self-hosted-local' : 'public'),
    scopes: auth?.scopes ?? (selfHosted ? ['mcp:tools', 'read', 'execute:us', 'execute:india', 'institutional:read'] : ['public:research']),
    tier: auth?.tier ?? (selfHosted ? 'institutional' : 'starter'),
    origin,
  };

  // Support JSON-RPC 2.0 batch requests
  if (Array.isArray(rawBody)) {
    if (rawBody.length === 0) {
      return NextResponse.json(
        jsonRpcError(null, -32600, 'Invalid Request: empty JSON-RPC batch.'),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const responses = (
      await Promise.all(
        rawBody.map((item) =>
          item && typeof item === 'object'
            ? handleJsonRpcMessage(item as JsonRpcRequest, ctx, isAuthenticated)
            : Promise.resolve(
                jsonRpcError(null, -32600, 'Invalid Request: batch item must be an object.')
              )
        )
      )
    ).filter((res): res is JsonRpcResponse => res !== null);

    if (responses.length === 0) {
      return new NextResponse(null, { status: 202, headers: CORS_HEADERS });
    }

    return NextResponse.json(responses, { status: 200, headers: CORS_HEADERS });
  }

  if (!rawBody || typeof rawBody !== 'object') {
    return NextResponse.json(
      jsonRpcError(null, -32600, 'Invalid Request: body must be a JSON-RPC 2.0 object or array.'),
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const response = await handleJsonRpcMessage(rawBody as JsonRpcRequest, ctx, isAuthenticated);
  if (response === null) {
    return new NextResponse(null, { status: 202, headers: CORS_HEADERS });
  }

  return NextResponse.json(response, { status: 200, headers: CORS_HEADERS });
}
