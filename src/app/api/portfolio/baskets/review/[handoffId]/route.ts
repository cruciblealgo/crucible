import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { consumeBrokerHandoff, readBrokerHandoff } from '@/lib/portfolio/broker-basket-handoff';

export const dynamic = 'force-dynamic';
function escapeAttribute(value: string) { return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function extractHandoffId(url: string): string {
  try {
    const pathname = new URL(url).pathname;
    return pathname.split('/').filter(Boolean).pop() || '';
  } catch {
    return '';
  }
}

export async function GET(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user?.id) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }
    const handoffId = extractHandoffId(req.url);
    const handoff = await readBrokerHandoff(user.id, handoffId);
    return NextResponse.json(
      {
        success: true,
        handoff: {
          id: handoff.id,
          plan: handoff.plan,
          plan_hash: handoff.plan_hash,
          form_action: handoff.form_action,
          form_fields: handoff.form_fields,
          expires_at: handoff.expires_at,
          consumed: Boolean(handoff.consumed_at),
          broker: handoff.plan?.broker || 'ZERODHA',
        },
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    const isNotFound = error instanceof Error && error.message === 'BASKET_HANDOFF_NOT_FOUND';
    if (!isNotFound) {
      console.error('[Handoff Review Error]:', error);
    }
    return NextResponse.json(
      { success: false, error: 'Handoff unavailable.' },
      { status: isNotFound ? 404 : 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

export async function POST(req: Request) {
  try {
    const origin = req.headers.get('origin');
    if (!origin || new URL(origin).origin !== new URL(req.url).origin) return NextResponse.json({ success: false, error: 'Same-origin request required.' }, { status: 403 });
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const handoffId = extractHandoffId(req.url);
    const body = await req.formData();
    let fields: unknown;
    try { fields = JSON.parse(String(body.get('form_fields') || '')); } catch { return NextResponse.json({ success: false, error: 'Invalid handoff evidence.' }, { status: 422 }); }
    const handoff = await consumeBrokerHandoff(user.id, handoffId, String(body.get('plan_hash') || ''), fields);
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Continue to Kite</title></head><body style="font-family:system-ui;padding:2rem;background:#111;color:#eee"><p>Continue to Zerodha Kite to review your exact basket. Crucible has not placed an order.</p><form id="kite" method="post" action="${handoff.action}"><input type="hidden" name="api_key" value="${escapeAttribute(handoff.fields.api_key)}"><input type="hidden" name="data" value="${escapeAttribute(handoff.fields.data)}"><button type="submit" style="padding:1rem">Continue to Kite</button></form><script>document.getElementById('kite').submit()</script></body></html>`;
    return new NextResponse(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': `default-src 'none'; form-action ${handoff.action}; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'` } });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Handoff unavailable.' }, { status: 410, headers: { 'Cache-Control': 'no-store' } });
  }
}
