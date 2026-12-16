import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

/**
 * Scheduled HTTP endpoints authentication policy.
 * Verifies caller using CRON_SECRET from environment using constant-time comparison.
 */
export function verifyCronSecret(request: NextRequest): boolean {
  const rawExpected = process.env.CRON_SECRET;
  if (!rawExpected) return false;
  const expected = rawExpected.replace(/^["']|["']$/g, '').trim();
  if (expected.length < 16) return false;

  const authorization = request.headers.get('authorization');
  const bearerToken = authorization?.startsWith('Bearer ') ? authorization.slice(7) : null;
  const headerSecret = request.headers.get('x-cron-secret');
  const querySecret =
    request.nextUrl.searchParams.get('cron_secret') ||
    request.nextUrl.searchParams.get('secret');

  const rawProvided = headerSecret || bearerToken || querySecret;
  if (!rawProvided) return false;
  const provided = rawProvided.replace(/^["']|["']$/g, '').trim();
  if (!provided) return false;

  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function requireCronSecret(request: NextRequest): Promise<NextResponse | null> {
  if (verifyCronSecret(request)) return null;
  return NextResponse.json(
    { error: 'Unauthorized. Scheduler authentication is required.' },
    { status: 401 },
  );
}

/**
 * Apply the same authentication policy to every scheduled HTTP job.
 * This wrapper never executes the handler when the scheduler secret is absent,
 * too short, or incorrect.
 */
export function withCronAuth<T extends NextRequest>(
  handler: (request: T) => Promise<Response>,
) {
  return async (request: T): Promise<Response> => {
    if (!verifyCronSecret(request)) {
      return NextResponse.json(
        { error: 'Unauthorized. Scheduler authentication is required.' },
        { status: 401 },
      );
    }
    return handler(request);
  };
}
