import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { secureLog } from '@/lib/secure-logger';

const ALLOWED_BROKER_IPS = (
  process.env.ALLOWED_BROKER_IPS?.split(',').map(ip => ip.trim()) || []
).filter(Boolean);

const BROKER_API_PATHS = [
  '/api/signals',
  '/api/broker',
  '/api/strategies/deploy',
  '/api/strategies/save',
  '/api/deploy',
  '/api/deploy/paper',
];

function isBrokerApiPath(path: string): boolean {
  return BROKER_API_PATHS.some(p => path.startsWith(p));
}

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return req.headers.get('x-real-ip') || 'unknown';
}

export async function enforceStaticIp(req: NextRequest): Promise<NextResponse | null> {
  if (!isBrokerApiPath(req.nextUrl.pathname)) {
    return null;
  }

  // Skip enforcement in development
  if (process.env.NODE_ENV === 'development' && process.env.ENFORCE_STATIC_IP !== 'true') {
    return null;
  }

  const clientIp = getClientIp(req);
  
  if (!ALLOWED_BROKER_IPS.length) {
    secureLog.warn('Static IP enforcement enabled but no IPs configured', { 
      path: req.nextUrl.pathname,
      clientIp: clientIp.slice(0, 20) 
    });
    return null; // Allow but warn
  }

  const isAllowed = ALLOWED_BROKER_IPS.some(allowed => {
    if (allowed.includes('/')) {
      // CIDR notation support
      const [subnet, bits] = allowed.split('/');
      const mask = parseInt(bits, 10);
      const ipParts = clientIp.split('.').map(Number);
      const subnetParts = subnet.split('.').map(Number);
      
      if (ipParts.length !== 4 || subnetParts.length !== 4) return false;
      
      const ipNum = (ipParts[0] << 24) | (ipParts[1] << 16) | (ipParts[2] << 8) | ipParts[3];
      const subnetNum = (subnetParts[0] << 24) | (subnetParts[1] << 16) | (subnetParts[2] << 8) | subnetParts[3];
      const maskNum = mask === 0 ? 0 : (~0 << (32 - mask));
      
      return (ipNum & maskNum) === (subnetNum & maskNum);
    }
    return clientIp === allowed;
  });

  if (!isAllowed) {
    secureLog.error('Static IP enforcement: Access denied', { 
      path: req.nextUrl.pathname,
      clientIp: clientIp.slice(0, 20),
      allowedCount: ALLOWED_BROKER_IPS.length
    });
    
    return NextResponse.json(
      { 
        error: 'Access denied: Static IP required for broker operations',
        code: 'STATIC_IP_REQUIRED',
        message: 'SEBI compliance requires broker API calls from whitelisted static IPs only'
      },
      { status: 403 }
    );
  }

  return null;
}

export function getAllowedBrokerIps(): string[] {
  return ALLOWED_BROKER_IPS;
}

export function isIpAllowed(ip: string): boolean {
  if (!ALLOWED_BROKER_IPS.length) return true;
  
  return ALLOWED_BROKER_IPS.some(allowed => {
    if (allowed.includes('/')) {
      const [subnet, bits] = allowed.split('/');
      const mask = parseInt(bits, 10);
      const ipParts = ip.split('.').map(Number);
      const subnetParts = subnet.split('.').map(Number);
      
      if (ipParts.length !== 4 || subnetParts.length !== 4) return false;
      
      const ipNum = (ipParts[0] << 24) | (ipParts[1] << 16) | (ipParts[2] << 8) | ipParts[3];
      const subnetNum = (subnetParts[0] << 24) | (subnetParts[1] << 16) | (subnetParts[2] << 8) | subnetParts[3];
      const maskNum = mask === 0 ? 0 : (~0 << (32 - mask));
      
      return (ipNum & maskNum) === (subnetNum & maskNum);
    }
    return ip === allowed;
  });
}