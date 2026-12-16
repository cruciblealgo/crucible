import { NextResponse } from 'next/server';
import { hasAnalyticsConsent } from '@/lib/analytics-consent';
import { checkRateLimit } from '@/lib/rate-limiter';
import {
  isEarlyFunnelEventName,
  recordFunnelEvent,
} from '@/lib/funnel';

export const dynamic = 'force-dynamic';
const MAX_BODY_BYTES = 16 * 1024;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const MAX_EVENTS_PER_MINUTE = 12;

function validId(value: unknown, maxLength = 200): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= maxLength &&
    !CONTROL_CHARACTERS.test(value)
  );
}

export async function POST(request: Request) {
  try {
    if (!hasAnalyticsConsent(request)) {
      return NextResponse.json({ accepted: false, reason: 'analytics_consent_required' }, { status: 403 });
    }

    // Shared best-effort IP limiter. Multi-instance production deployments should
    // still place a persistent edge/distributed limiter in front of this endpoint.
    const rateLimit = checkRateLimit(request, {
      limit: MAX_EVENTS_PER_MINUTE,
      windowMs: 60_000,
    });
    if (!rateLimit.success) return rateLimit.errorResponse!;

    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Event payload too large' }, { status: 413 });
    }

    const body: unknown = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid event payload' }, { status: 400 });
    }
    if (JSON.stringify(body).length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Event payload too large' }, { status: 413 });
    }

    const { id, eventName, journeyId, properties } = body as Record<string, unknown>;
    if (
      !validId(id) ||
      !isEarlyFunnelEventName(eventName) ||
      (journeyId != null && !validId(journeyId))
    ) {
      return NextResponse.json({ error: 'Invalid or disallowed funnel event' }, { status: 400 });
    }

    const result = await recordFunnelEvent({
      id,
      eventName,
      journeyId: typeof journeyId === 'string' ? journeyId : null,
      // Intentionally anonymous. Client user IDs are never trusted.
      userId: null,
      properties,
    });
    if (!result.recorded) {
      return NextResponse.json({ accepted: false }, { status: 503 });
    }

    return NextResponse.json({ accepted: true, id }, { status: 202 });
  } catch {
    return NextResponse.json({ error: 'Invalid event payload' }, { status: 400 });
  }
}
