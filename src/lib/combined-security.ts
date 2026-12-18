import { NextRequest, NextResponse } from 'next/server';
import { withSecurity, criticalApiHandler, highApiHandler, standardApiHandler, generousApiHandler, webhookApiHandler } from '@/lib/api-security';
import { enforceStaticIp } from '@/lib/static-ip-enforcement';
import { secureLog } from '@/lib/secure-logger';

// Combined security middleware that runs all checks
export function withFullSecurity(
  handler: (req: NextRequest) => Promise<NextResponse>,
  options: {
    tier?: 'critical' | 'high' | 'standard' | 'generous' | 'webhook';
    enforceStaticIp?: boolean;
  } = {}
) {
  const { tier = 'standard', enforceStaticIp: checkStaticIp = false } = options;

  // First apply static IP check if needed
  let securedHandler = handler;
  
  if (checkStaticIp) {
    const originalHandler = securedHandler;
    securedHandler = async (req: NextRequest) => {
      const ipCheck = await enforceStaticIp(req);
      if (ipCheck) return ipCheck;
      return originalHandler(req);
    };
  }

  // Then apply rate limiting, validation, CORS, security headers
  const tierHandlers: Record<string, typeof criticalApiHandler> = {
    critical: criticalApiHandler,
    high: highApiHandler,
    standard: withSecurity,
    generous: withSecurity,
    webhook: withSecurity,
  };

  const handlerWithSecurity = tierHandlers[tier] || withSecurity;
  
  return (handlerWithSecurity as typeof withSecurity)(securedHandler, {
    tierOverride: tier as any
  });
}

// Export specific handlers for different endpoint types
export const brokerApiHandler = (handler: (req: NextRequest) => Promise<NextResponse>) => 
  withFullSecurity(handler, { tier: 'critical', enforceStaticIp: true });

export const signalApiHandler = (handler: (req: NextRequest) => Promise<NextResponse>) => 
  withFullSecurity(handler, { tier: 'critical', enforceStaticIp: true });

export const adminApiHandler = (handler: (req: NextRequest) => Promise<NextResponse>) => 
  withFullSecurity(handler, { tier: 'high' });

export const aiBuilderHandler = (handler: (req: NextRequest) => Promise<NextResponse>) => 
  withFullSecurity(handler, { tier: 'standard' });

export const webhookHandler = (handler: (req: NextRequest) => Promise<NextResponse>) => 
  withFullSecurity(handler, { tier: 'webhook' });

export const publicApiHandler = (handler: (req: NextRequest) => Promise<NextResponse>) => 
  withFullSecurity(handler, { tier: 'generous' });

// Re-export individual tier handlers for flexibility
export { criticalApiHandler, highApiHandler, standardApiHandler, generousApiHandler, webhookApiHandler } from '@/lib/api-security';