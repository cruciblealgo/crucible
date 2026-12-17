import { NextRequest, NextResponse } from 'next/server';
import { withRateLimit, RATE_LIMIT_TIERS } from '@/lib/api-rate-limit';
import { withValidation, ENDPOINT_SCHEMAS } from '@/lib/api-validation';
import { createSecurityMiddleware } from '@/lib/api-cors';
import { secureLog } from '@/lib/secure-logger';

export interface SecurityConfig {
  rateLimit?: boolean;
  validation?: boolean;
  cors?: boolean;
  securityHeaders?: boolean;
  tierOverride?: keyof typeof RATE_LIMIT_TIERS;
}

const DEFAULT_CONFIG: SecurityConfig = {
  rateLimit: true,
  validation: true,
  cors: true,
  securityHeaders: true,
};

export function withSecurity(
  handler: (req: NextRequest, validatedData?: unknown) => Promise<NextResponse>,
  config: SecurityConfig = {}
): (req: NextRequest) => Promise<NextResponse> {
  const finalConfig = { ...DEFAULT_CONFIG, ...config };
  const path = ''; // Will be determined at runtime from req.nextUrl.pathname

  let securedHandler = handler;

  if (finalConfig.validation) {
    const originalHandler = securedHandler;
    securedHandler = async (req: NextRequest, validatedData?: unknown) => {
      const schema = ENDPOINT_SCHEMAS[req.nextUrl.pathname];
      if (!schema) return originalHandler(req, validatedData);
      
      return withValidation(req, async (r, data) => originalHandler(r as NextRequest, data), schema) as Promise<NextResponse>;
    };
  }

  if (finalConfig.rateLimit) {
    const originalHandler = securedHandler;
    securedHandler = async (req: NextRequest, validatedData?: unknown) => {
      return withRateLimit(req, (r) => originalHandler(r, validatedData), finalConfig.tierOverride);
    };
  }

  if (finalConfig.cors || finalConfig.securityHeaders) {
    securedHandler = createSecurityMiddleware(securedHandler as (req: NextRequest) => Promise<NextResponse>);
  }

  return async (req: NextRequest) => {
    const startTime = Date.now();
    
    try {
      const response = await securedHandler(req);
      
      const duration = Date.now() - startTime;
      if (duration > 5000) {
        secureLog.warn('Slow API response', { 
          path: req.nextUrl.pathname, 
          method: req.method, 
          durationMs: duration 
        });
      }
      
      return response;
    } catch (err: any) {
      secureLog.error('API handler error', { 
        path: req.nextUrl.pathname, 
        method: req.method, 
        error: err.message,
        stack: err.stack 
      });
      
      return NextResponse.json(
        { error: 'Internal server error' },
        { status: 500 }
      );
    }
  };
}

export function createApiHandler(
  handler: (req: NextRequest, validatedData?: unknown) => Promise<NextResponse>,
  config: SecurityConfig = {}
) {
  return withSecurity(handler, config);
}

export const apiHandler = createApiHandler;

export const criticalApiHandler = (handler: (req: NextRequest, validatedData?: unknown) => Promise<NextResponse>) => 
  createApiHandler(handler, { tierOverride: 'critical' });

export const highApiHandler = (handler: (req: NextRequest, validatedData?: unknown) => Promise<NextResponse>) => 
  createApiHandler(handler, { tierOverride: 'high' });

export const standardApiHandler = (handler: (req: NextRequest, validatedData?: unknown) => Promise<NextResponse>) => 
  createApiHandler(handler, { tierOverride: 'standard' });

export const generousApiHandler = (handler: (req: NextRequest, validatedData?: unknown) => Promise<NextResponse>) => 
  createApiHandler(handler, { tierOverride: 'generous' });

export const webhookApiHandler = (handler: (req: NextRequest, validatedData?: unknown) => Promise<NextResponse>) => 
  createApiHandler(handler, { tierOverride: 'webhook', validation: false });