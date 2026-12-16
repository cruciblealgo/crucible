import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';
import { decryptAdvisorClientPayload } from '@/lib/advisor/advisor-crypto';
import { buildAdvisorConsentRiaSnapshot } from '@/lib/advisor/ria-consent-snapshot';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  context: { params: Promise<{ handoffId: string }> }
) {
  const { handoffId } = await context.params;
  if (!handoffId) {
    return NextResponse.json({ success: false, error: 'Missing handoffId.' }, { status: 400 });
  }

  const db = createServiceClient();
  const { data: handoff, error } = await db
    .from('advisor_consent_handoffs')
    .select('*')
    .eq('id', handoffId)
    .maybeSingle();

  if (error || !handoff) {
    return NextResponse.json({ success: false, error: 'Consent handoff not found.' }, { status: 404 });
  }

  const [{ data: clientRow }, { data: profile }] = await Promise.all([
    db.from('advisor_clients').select('*').eq('id', handoff.client_id).maybeSingle(),
    db.from('advisor_profiles').select('firm_name, advisor_name, registration_number, jurisdiction, logo_url').eq('user_id', handoff.advisor_user_id).maybeSingle(),
  ]);

  const clearClient = clientRow ? await decryptAdvisorClientPayload(clientRow) : null;
  const client = clientRow
    ? {
        client_label: clearClient?.client_label || clientRow.client_label,
        strategy_name: clientRow.strategy_name,
        market: clientRow.market,
        broker: clientRow.broker,
      }
    : null;

  const isExpired = Date.parse(handoff.expires_at) <= Date.now();
  const targetAllocations: Array<{ symbol: string; targetWeightPct: number }> =
    Array.isArray(clientRow?.rebalance_policy?.targetAllocations)
      ? clientRow.rebalance_policy.targetAllocations
      : [];

  const allocationsForSnapshot =
    targetAllocations.length > 0
      ? targetAllocations.map((a) => ({ symbol: a.symbol, weightPct: a.targetWeightPct }))
      : Array.isArray(handoff.legs)
        ? handoff.legs.map((l: any) => ({
            symbol: String(l.symbol || ''),
            weightPct: Number(l.targetWeightPct || 0),
          }))
        : [];

  const riaMetrics = await buildAdvisorConsentRiaSnapshot({
    market: handoff.market === 'US' ? 'US' : 'IN',
    allocations: allocationsForSnapshot,
  }).catch(() => null);

  return NextResponse.json({
    success: true,
    handoff: {
      ...handoff,
      isExpired,
      ria_metrics: riaMetrics,
    },
    client,
    advisorProfile: profile || null,
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ handoffId: string }> }
) {
  const { handoffId } = await context.params;
  if (!handoffId) {
    return NextResponse.json({ success: false, error: 'Missing handoffId.' }, { status: 400 });
  }

  const db = createServiceClient();
  const { data: handoff, error } = await db
    .from('advisor_consent_handoffs')
    .select('*')
    .eq('id', handoffId)
    .maybeSingle();

  if (error || !handoff) {
    return NextResponse.json({ success: false, error: 'Consent handoff not found.' }, { status: 404 });
  }

  if (Date.parse(handoff.expires_at) <= Date.now()) {
    return NextResponse.json({ success: false, error: 'This rebalance approval link has expired.' }, { status: 410 });
  }

  if (handoff.status === 'CLIENT_APPROVED' || handoff.status === 'DISPATCHED') {
    return NextResponse.json({ success: true, handoff, alreadyApproved: true });
  }

  const ip = (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
  const userAgent = (req.headers.get('user-agent') || 'unknown').slice(0, 240);
  const nowIso = new Date().toISOString();

  const { data: updated, error: updateErr } = await db
    .from('advisor_consent_handoffs')
    .update({
      status: 'CLIENT_APPROVED',
      client_approved_at: nowIso,
      client_approval_ip: ip,
      client_approval_user_agent: userAgent,
    })
    .eq('id', handoffId)
    .select('*')
    .single();

  if (updateErr) {
    return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 });
  }

  await db
    .from('advisor_clients')
    .update({ last_rebalance_at: nowIso, updated_at: nowIso })
    .eq('id', handoff.client_id);

  return NextResponse.json({ success: true, handoff: updated });
}
