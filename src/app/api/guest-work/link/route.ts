import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { recordFunnelEvent } from '@/lib/funnel';
import { isLegacyFnoOrBrokenSession } from '@/lib/workspace-session-filter';

export const dynamic = 'force-dynamic';
const MAX_BODY_BYTES = 1024 * 1024;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const FORBIDDEN_FIELD =
  /^(?:.*password.*|.*passwd.*|.*token.*|.*cookie.*|.*secret.*|.*credential.*|.*authorization.*|.*verifier.*|.*challenge.*|.*jwt.*|.*apikey.*|.*api_key.*|.*privatekey.*|.*private_key.*)$/i;
const SECRET_ASSIGNMENT = /(?:password|passwd|secret|access[_-]?token|refresh[_-]?token|api[_-]?key|authorization|code_verifier)\s*[:=]\s*['"]?[A-Za-z0-9_\-\/+=]{12,}/i;
const LONG_CREDENTIAL = /\b[A-Za-z0-9_-]{64,}\b/;
const MAX_STRING_BYTES = 768 * 1024;
const AUTH_CONTENT_FIELD = /^(?:python(?:code)?|pinescript(?:code)?|code|base64|image|attachment|attachmentdata|strategyhash|audithash|audit_hash|furnacedsl)$/i;
const SENSITIVE_VALUE_FIELD = /^(?:email|emailaddress|password|passwd|secret|credential|credentials|authorization|cookie|accesstoken|refreshtoken|idtoken|apikey|privatekey|codeverifier|codechallenge|jwt)$/i;
function isSensitiveField(key: string): boolean {
  const normalized = key.replace(/[^a-z0-9_]/gi, '').toLowerCase();
  return FORBIDDEN_FIELD.test(normalized) || SENSITIVE_VALUE_FIELD.test(normalized);
}

function validString(
  value: unknown,
  maxLength: number,
  allowEmpty = false
): value is string {
  return (
    typeof value === 'string' &&
    (allowEmpty || value.length > 0) &&
    value.length <= maxLength &&
    !CONTROL_CHARACTERS.test(value)
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function containsForbiddenGuestData(value: unknown, depth = 0, parentKey = ''): boolean {
  if (typeof value === 'string') {
    if (value.length > MAX_STRING_BYTES) return true;
    if (AUTH_CONTENT_FIELD.test(parentKey.replace(/[^a-z0-9_]/gi, ''))) return false;
    if (isSensitiveField(parentKey)) return true;
    // Strategy code, SHA hashes, and base64 are valid content. Scan only actual
    // credential-shaped values, not every long identifier or sentence.
    return SECRET_ASSIGNMENT.test(value) ||
      (LONG_CREDENTIAL.test(value) && /(?:bearer|credential|secret|private|auth)/i.test(value));
  }
  if (depth > 24 || !value || typeof value !== 'object') return depth > 24;
  if (Array.isArray(value)) {
    return value.some((item) => containsForbiddenGuestData(item, depth + 1, parentKey));
  }
  return Object.entries(value).some(
    ([key, item]) => isSensitiveField(key) || containsForbiddenGuestData(item, depth + 1, key)
  );
}

async function verifiedUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  return error || !user ? null : user;
}

export async function POST(request: Request) {
  let user: { id: string } | null = null;
  let journeyId: string | null = null;

  try {
    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return NextResponse.json({ linked: false, error: 'Workspace payload too large' }, { status: 413 });
    }

    const body: unknown = await request.json();
    if (!isObject(body)) {
      return NextResponse.json({ linked: false, error: 'Invalid workspace' }, { status: 400 });
    }
    if (JSON.stringify(body).length > MAX_BODY_BYTES) {
      return NextResponse.json({ linked: false, error: 'Workspace payload too large' }, { status: 413 });
    }

    const {
      journeyId: suppliedJourneyId,
      operationId,
      sessionId,
      strategy,
      session,
      capturedAt,
      appVersion,
    } = body;
    journeyId = typeof suppliedJourneyId === 'string' ? suppliedJourneyId : null;

    if (
      !validString(suppliedJourneyId, 200) ||
      (operationId !== undefined && !validString(operationId, 400)) ||
      !validString(sessionId, 512) ||
      !isObject(strategy) ||
      !isObject(session) ||
      !validString(capturedAt, 64) ||
      !Number.isFinite(Date.parse(capturedAt)) ||
      (appVersion !== undefined && !validString(appVersion, 100)) ||
      containsForbiddenGuestData(strategy) ||
      containsForbiddenGuestData(session)
    ) {
      return NextResponse.json({ linked: false, error: 'Invalid guest workspace' }, { status: 400 });
    }

    user = await verifiedUser();
    if (!user) {
      return NextResponse.json({ linked: false, error: 'Unauthorized' }, { status: 401 });
    }

    const service = createServiceClient();
    const { data, error } = await service
      .from('guest_workspaces')
      .upsert(
        {
          user_id: user.id,
          journey_id: suppliedJourneyId,
          operation_id: typeof operationId === 'string' ? operationId : `${suppliedJourneyId}:${sessionId}:save`,
          session_id: sessionId,
          strategy_name:
            typeof strategy.name === 'string'
              ? strategy.name.slice(0, 500)
              : typeof strategy.strategy_name === 'string'
                ? strategy.strategy_name.slice(0, 500)
                : 'Guest strategy',
          strategy_payload: strategy,
          session_payload: session,
          app_version: appVersion || null,
          created_at: capturedAt,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,operation_id' }
      )
      .select('id')
      .single();

    if (error || !data?.id) {
      console.error('[Guest Work] Workspace persistence failed', {
        userId: user.id,
        error: error?.message || 'No workspace ID returned',
      });
      return NextResponse.json(
        { linked: false, error: 'Failed to persist guest workspace' },
        { status: 503 }
      );
    }

    const funnel = await recordFunnelEvent({
      id: `guest-strategy-linked:${user.id}:${typeof operationId === 'string' ? operationId : `${suppliedJourneyId}:${sessionId}:save`}`,
      eventName: 'guest_strategy_linked',
      journeyId: suppliedJourneyId,
      userId: user.id,
      properties: {
        sessionId,
        appVersion: typeof appVersion === 'string' ? appVersion : undefined,
      },
    });
    if (!funnel.recorded) {
      console.error('[Guest Work] Linked workspace funnel persistence failed', {
        userId: user.id,
      });
    }

    return NextResponse.json({ linked: true, workspaceId: data.id, id: data.id });
  } catch (error) {
    console.error('[Guest Work] Link failed', {
      userId: user?.id,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return NextResponse.json(
      { linked: false, error: 'Failed to persist guest workspace' },
      { status: 503 }
    );
  }
}

export async function GET(request: Request) {
  try {
    const user = await verifiedUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const service = createServiceClient();
    let query = service.from('guest_workspaces').select('*').eq('user_id', user.id);
    const sessionId = new URL(request.url).searchParams.get('sessionId');
    if (sessionId && !validString(sessionId, 512)) {
      return NextResponse.json({ error: 'Invalid workspace session' }, { status: 400 });
    }
    if (sessionId) query = query.eq('session_id', sessionId);
    const { data, error } = await query
      .order('updated_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      console.error('[Guest Work] Latest workspace fetch failed', {
        userId: user.id,
        error: error.message,
      });
      return NextResponse.json({ error: 'Failed to fetch guest workspace' }, { status: 503 });
    }

    const filtered = (data || []).filter((item: any) => !isLegacyFnoOrBrokenSession({
      id: item.session_id,
      strategy_name: item.strategy_name,
      strategy_payload: item.strategy_payload,
      messages: item.session_payload?.messages,
      selectedSymbol: item.session_payload?.selectedSymbol,
    }));

    return NextResponse.json({ workspace: filtered[0] || null, workspaces: filtered });
  } catch {
    return NextResponse.json({ error: 'Failed to fetch guest workspace' }, { status: 503 });
  }
}
