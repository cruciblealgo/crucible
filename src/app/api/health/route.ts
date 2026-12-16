import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function isAuthorizedForDiagnostics(req: NextRequest): Promise<boolean> {
  const healthSecret = process.env.HEALTH_CHECK_SECRET?.trim();
  const authHeader = req.headers.get('authorization');
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (healthSecret && healthSecret.length >= 16 && bearer) {
    const a = Buffer.from(bearer, 'utf8');
    const b = Buffer.from(healthSecret, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;

    const { data: admin } = await supabase
      .from('admin_users')
      .select('id')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .maybeSingle();

    return Boolean(admin);
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  const startTime = Date.now();
  const components: Record<
    string,
    { status: 'UP' | 'DOWN' | 'DEGRADED'; latencyMs?: number; details?: string }
  > = {};

  let isHealthy = true;

  // 1. Check Database Connectivity (Supabase Service Client)
  const dbStart = Date.now();
  try {
    const sb = createServiceClient();
    const { error } = await sb.from('user_broker_sessions').select('id').limit(1);
    const dbLatency = Date.now() - dbStart;

    if (error && error.code !== 'PGRST116') {
      components.database = {
        status: 'DEGRADED',
        latencyMs: dbLatency,
        details: error.message,
      };
    } else {
      components.database = {
        status: 'UP',
        latencyMs: dbLatency,
      };
    }
  } catch (err: unknown) {
    components.database = {
      status: 'DOWN',
      latencyMs: Date.now() - dbStart,
      details: err instanceof Error ? err.message : 'Database unreachable',
    };
    isHealthy = false;
  }

  const authorized = await isAuthorizedForDiagnostics(req);

  if (!authorized) {
    return NextResponse.json(
      {
        status: isHealthy ? 'HEALTHY' : 'UNHEALTHY',
        timestamp: new Date().toISOString(),
      },
      {
        status: isHealthy ? 200 : 503,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  }

  // 2. Check Email Infrastructure (admin/internal diagnostics only)
  const hasAwsSes = Boolean(
    process.env.AWS_ACCESS_KEY_ID || process.env.AWS_SES_ACCESS_KEY_ID || process.env.ACCESS_KEY_ID
  );
  const hasResend = Boolean(process.env.RESEND_API_KEY);
  components.email = {
    status: hasAwsSes || hasResend ? 'UP' : 'DEGRADED',
    details: hasAwsSes ? 'AWS SES Active' : hasResend ? 'Resend Fallback Active' : 'No credentials configured',
  };

  // 3. System Runtime & Memory (admin/internal diagnostics only)
  const mem = process.memoryUsage();
  components.system = {
    status: 'UP',
    details: `RSS: ${Math.round(mem.rss / 1024 / 1024)}MB, Heap: ${Math.round(
      mem.heapUsed / 1024 / 1024
    )}MB`,
  };

  const totalLatencyMs = Date.now() - startTime;

  return NextResponse.json(
    {
      status: isHealthy ? 'HEALTHY' : 'UNHEALTHY',
      service: 'crucible-quant-engine',
      version: '2.4.0',
      timestamp: new Date().toISOString(),
      latencyMs: totalLatencyMs,
      components,
    },
    {
      status: isHealthy ? 200 : 503,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}
