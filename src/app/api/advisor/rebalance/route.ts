import { NextResponse } from 'next/server';
import { computeClientRebalancePreview, type AdvisorClientRecord } from '@/lib/advisor/advisor-desk';
import { decryptAdvisorClientPayload } from '@/lib/advisor/advisor-crypto';
import { assertSameOrigin, requireAuthenticatedAdvisor } from '@/lib/advisor/advisor-server';
import { generateKiteBasketUrl } from '@/lib/broker-deep-links';
import { buildAdvisorConsentRiaSnapshot } from '@/lib/advisor/ria-consent-snapshot';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!assertSameOrigin(req)) {
    return NextResponse.json({ success: false, error: 'Same-origin request required.' }, { status: 403 });
  }
  const auth = await requireAuthenticatedAdvisor();
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });

  const body = await req.json().catch(() => ({}));
  const action = body.action === 'create_handoffs' ? 'create_handoffs' : 'preview';
  const requestedIds: string[] | null = Array.isArray(body.clientIds) ? body.clientIds : null;
  const livePrices: Record<string, number> = (body.livePrices && typeof body.livePrices === 'object') ? body.livePrices : {};

  let query = auth.supabase
    .from('advisor_clients')
    .select('*')
    .eq('advisor_user_id', auth.user.id)
    .eq('status', 'ACTIVE');

  if (requestedIds && requestedIds.length > 0) {
    query = query.in('id', requestedIds);
  }

  const { data: clients, error } = await query;
  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  const typedClients = await Promise.all(
    (clients || []).map(async (row: any) => {
      const clear = await decryptAdvisorClientPayload(row);
      return {
        ...row,
        client_label: clear.client_label,
        client_email: clear.client_email,
        broker_account_id: clear.broker_account_id,
        current_holdings: clear.current_holdings,
        cash_available: clear.cash_available,
      } as AdvisorClientRecord;
    })
  );
  const previews = typedClients.map((c) => computeClientRebalancePreview(c, livePrices));

  if (action === 'preview') {
    return NextResponse.json({ success: true, previews });
  }

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const createdHandoffs: any[] = [];

  for (const preview of previews) {
    if (preview.legs.length === 0) continue;

    let formAction: string | null = null;
    if (preview.market === 'IN' && preview.broker === 'ZERODHA') {
      try {
        formAction = generateKiteBasketUrl(
          preview.legs.map((l) => ({
            symbol: l.symbol,
            exchange: l.exchange === 'BSE' ? 'BSE' : 'NSE',
            transaction_type: l.side,
            quantity: l.quantity,
            order_type: 'LIMIT',
            price: l.price,
            product: 'CNC',
          }))
        );
      } catch {
        // Publisher key not configured; client consent page still renders full basket review
        formAction = null;
      }
    }

    const { data: handoff, error: handoffErr } = await auth.supabase
      .from('advisor_consent_handoffs')
      .insert({
        advisor_user_id: auth.user.id,
        client_id: preview.clientId,
        market: preview.market,
        broker: preview.broker,
        plan_hash: preview.planHash,
        legs: JSON.stringify(preview.legs),
        form_action: formAction,
        status: preview.market === 'IN' ? 'PENDING_CLIENT_CONSENT' : 'CLIENT_APPROVED',
        expires_at: expiresAt,
      })
      .select('*')
      .single();

    if (!handoffErr && handoff) {
      const clientRecord = typedClients.find((c) => c.id === preview.clientId);
      const targetAllocs = clientRecord?.rebalance_policy?.targetAllocations || [];
      const riaMetrics = await buildAdvisorConsentRiaSnapshot({
        market: preview.market,
        allocations: targetAllocs.map((a: { symbol: string; targetWeightPct: number }) => ({
          symbol: a.symbol,
          weightPct: a.targetWeightPct,
        })),
      }).catch(() => null);

      createdHandoffs.push({
        ...handoff,
        client_label: preview.clientLabel,
        consent_path: `/advisor-consent/${handoff.id}`,
        ria_metrics: riaMetrics,
      });
    }
  }

  return NextResponse.json({
    success: true,
    previews,
    handoffs: createdHandoffs,
  }, { status: 201 });
}
