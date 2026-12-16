import { NextRequest, NextResponse } from 'next/server';

const ALLOWED_ORIGINS = (
  process.env.ALLOWED_ORIGINS?.split(',').map(o => o.trim()) || [
    'https://cruciblealgo.com',
    'https://www.cruciblealgo.com',
    'https://crucible.trade',
    'https://www.crucible.trade',
    'https://crucibletechnologies.in',
    'https://www.crucibletechnologies.in',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]
).filter(Boolean);

const ALLOWED_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
const ALLOWED_HEADERS = [
  'Content-Type',
  'Authorization',
  'X-Signal-Signature',
  'X-2FA-Token',
  'X-2FA-Backup-Code',
  'X-Requested-With',
  'Accept',
  'Origin',
];

const EXPOSED_HEADERS = [
  'X-RateLimit-Limit',
  'X-RateLimit-Remaining',
  'X-RateLimit-Reset',
  'Retry-After',
];

function isOriginAllowed(origin: string): boolean {
  if (!origin) return false;
  
  try {
    const url = new URL(origin);
    return ALLOWED_ORIGINS.some(allowed => {
      if (allowed === '*') return true;
      const allowedUrl = new URL(allowed);
      return url.hostname === allowedUrl.hostname && url.protocol === allowedUrl.protocol;
    });
  } catch {
    return false;
  }
}

export function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = origin && isOriginAllowed(origin);
  
  return {
    'Access-Control-Allow-Origin': allowed ? origin : ALLOWED_ORIGINS[0] || '',
    'Access-Control-Allow-Methods': ALLOWED_METHODS.join(', '),
    'Access-Control-Allow-Headers': ALLOWED_HEADERS.join(', '),
    'Access-Control-Expose-Headers': EXPOSED_HEADERS.join(', '),
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

export function handleCorsPreflight(req: NextRequest): NextResponse | null {
  if (req.method !== 'OPTIONS') return null;

  const origin = req.headers.get('origin');
  const headers = corsHeaders(origin);

  return new NextResponse(null, { 
    status: 204, 
    headers 
  });
}

export function applyCorsHeaders(response: NextResponse, origin: string | null): NextResponse {
  const headers = corsHeaders(origin);
  Object.entries(headers).forEach(([key, value]) => {
    if (value) response.headers.set(key, value);
  });
  return response;
}

export function withCors(
  handler: (req: NextRequest) => Promise<NextResponse>
): (req: NextRequest) => Promise<NextResponse> {
  return async (req: NextRequest) => {
    const preflight = handleCorsPreflight(req);
    if (preflight) return preflight;

    const origin = req.headers.get('origin');
    const response = await handler(req);
    return applyCorsHeaders(response, origin);
  };
}

export const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-XSS-Protection': '1; mode=block',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co; frame-ancestors 'none';",
};

export function applySecurityHeaders(response: NextResponse): NextResponse {
  Object.entries(securityHeaders).forEach(([key, value]) => {
    response.headers.set(key, value);
  });
  return response;
}

export function withSecurityHeaders(
  handler: (req: NextRequest) => Promise<NextResponse>
): (req: NextRequest) => Promise<NextResponse> {
  return async (req: NextRequest) => {
    const response = await handler(req);
    return applySecurityHeaders(response);
  };
}

export function createSecurityMiddleware(
  handler: (req: NextRequest) => Promise<NextResponse>
): (req: NextRequest) => Promise<NextResponse> {
  return withSecurityHeaders(withCors(handler));
}