import { NextResponse } from 'next/server';
import {
  GENERATION_ATTEMPT_HEADER,
  releaseGenerationAttemptById,
} from '@/lib/generation-attempts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Best-effort cancellation/failure notification. The server never accepts a
 * client "completed" outcome: only a validated AI Builder response can complete.
 */
export async function POST(request: Request) {
  let attemptId = request.headers.get(GENERATION_ATTEMPT_HEADER);
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ released: false, error: 'Invalid attempt outcome' }, { status: 400 });
    }
    const values = body as Record<string, unknown>;
    const bodyAttemptId = values.attemptId ?? values.attempt_id;
    if (bodyAttemptId !== undefined) {
      if (typeof bodyAttemptId !== 'string' || (attemptId && bodyAttemptId !== attemptId)) {
        return NextResponse.json({ released: false, error: 'Conflicting generation attempt identifiers' }, { status: 400 });
      }
      attemptId = bodyAttemptId;
    }
    const outcome = values.outcome ?? values.status ?? 'cancelled';
    if (outcome !== 'cancelled' && outcome !== 'failed' && outcome !== 'released' && outcome !== 'aborted') {
      return NextResponse.json({ released: false, error: 'Only release outcomes are accepted' }, { status: 400 });
    }
    if (!attemptId) {
      return NextResponse.json({ released: false, error: 'Generation attempt identifier is required' }, { status: 400 });
    }

    const result = await releaseGenerationAttemptById(request, attemptId);
    return NextResponse.json(
      { released: result.ok, charged: result.charged, error: result.ok ? undefined : result.error },
      {
        status: result.ok ? 200 : result.status || 503,
        ...(result.attemptId ? { headers: { [GENERATION_ATTEMPT_HEADER]: result.attemptId } } : {}),
      }
    );
  } catch {
    return NextResponse.json(
      { released: false, error: 'Invalid attempt outcome' },
      { status: 400, ...(attemptId ? { headers: { [GENERATION_ATTEMPT_HEADER]: attemptId } } : {}) }
    );
  }
}
