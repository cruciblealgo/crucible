import { NextResponse } from 'next/server';
import {
  defaultBrokerForMarket,
  defaultExecutionModeForMarket,
  parseAdvisorImportCsv,
  type AdvisorMarket,
  type AdvisorSourceFormat,
} from '@/lib/advisor/advisor-desk';
import {
  decryptAdvisorClientPayload,
  encryptAdvisorClientPayload,
  maskClientLabel,
} from '@/lib/advisor/advisor-crypto';
import { assertSameOrigin, requireAuthenticatedAdvisor, resolveAdvisorTier } from '@/lib/advisor/advisor-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireAuthenticatedAdvisor();
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });

  const [{ tier, slotLimit }, clientsRes, profileRes, handoffsRes, brokersRes] = await Promise.all([
    resolveAdvisorTier(auth.supabase, auth.user),
    auth.supabase
      .from('advisor_clients')
      .select('*')
      .eq('advisor_user_id', auth.user.id)
      .order('created_at', { ascending: true }),
    auth.supabase
      .from('advisor_profiles')
      .select('*')
      .eq('user_id', auth.user.id)
      .maybeSingle(),
    auth.supabase
      .from('advisor_consent_handoffs')
      .select('id, client_id, market, broker, plan_hash, status, client_approved_at, expires_at, created_at, legs')
      .eq('advisor_user_id', auth.user.id)
      .order('created_at', { ascending: false })
      .limit(50),
    auth.supabase
      .from('broker_accounts')
      .select('id, broker_name, account_id, is_active')
      .eq('user_id', auth.user.id),
  ]);

  if (clientsRes.error) {
    return NextResponse.json({ success: false, error: clientsRes.error.message }, { status: 500 });
  }

  const decryptedClients = await Promise.all(
    (clientsRes.data || []).map(async (row: any) => {
      const clear = await decryptAdvisorClientPayload(row);
      return {
        ...row,
        client_label: clear.client_label,
        client_email: clear.client_email,
        broker_account_id: clear.broker_account_id,
        current_holdings: clear.current_holdings,
        cash_available: clear.cash_available,
        encrypted_payload: undefined,
        encrypted_data_key: undefined,
        iv: undefined,
        auth_tag: undefined,
      };
    })
  );

  return NextResponse.json({
    success: true,
    tier,
    slotLimit,
    profile: profileRes.data || null,
    clients: decryptedClients,
    handoffs: handoffsRes.data || [],
    brokerAccounts: brokersRes.data || [],
  });
}

export async function POST(req: Request) {
  if (!assertSameOrigin(req)) {
    return NextResponse.json({ success: false, error: 'Same-origin request required.' }, { status: 403 });
  }
  const auth = await requireAuthenticatedAdvisor();
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });

  const body = await req.json().catch(() => ({}));
  const [{ tier, slotLimit }, existingRes, profileRes] = await Promise.all([
    resolveAdvisorTier(auth.supabase, auth.user),
    auth.supabase.from('advisor_clients').select('id').eq('advisor_user_id', auth.user.id),
    auth.supabase
      .from('advisor_profiles')
      .select('software_attestation_accepted_at')
      .eq('user_id', auth.user.id)
      .maybeSingle(),
  ]);

  const existingCount = Array.isArray(existingRes.data) ? existingRes.data.length : 0;

  // Enforce software-only B2B attestation before managing multiple clients
  if (existingCount >= 1 && !profileRes.data?.software_attestation_accepted_at) {
    return NextResponse.json(
      {
        success: false,
        code: 'ATTESTATION_REQUIRED',
        error: 'Accept the B2B Software-Only Advisor Attestation in Firm Settings before adding multiple clients.',
      },
      { status: 403 }
    );
  }

  let drafts: any[] = [];
  let importWarnings: string[] = [];

  if (typeof body.csv_text === 'string' && body.csv_text.trim().length > 0) {
    const parsed = parseAdvisorImportCsv(body.csv_text, {
      defaultClientLabel: body.default_client_label,
      defaultMarket: body.default_market === 'IN' ? 'IN' : body.default_market === 'US' ? 'US' : undefined,
      sourceFormat: (body.source_format as AdvisorSourceFormat) || 'EXCEL_CSV',
    });
    if (parsed.errors.length > 0 && parsed.clients.length === 0) {
      return NextResponse.json({ success: false, error: parsed.errors.join(' ') }, { status: 400 });
    }
    drafts = parsed.clients;
    importWarnings = parsed.clients.flatMap((c) => c.warnings);
  } else {
    const market: AdvisorMarket = String(body.market).toUpperCase() === 'IN' ? 'IN' : 'US';
    const label = String(body.client_label || '').trim();
    const strategyName = String(body.strategy_name || '').trim();
    if (!label || !strategyName) {
      return NextResponse.json({ success: false, error: 'client_label and strategy_name are required.' }, { status: 400 });
    }
    drafts = [
      {
        client_label: label,
        client_email: body.client_email ? String(body.client_email).trim() : null,
        market,
        broker: String(body.broker || defaultBrokerForMarket(market)).toUpperCase(),
        broker_account_id: body.broker_account_id ? String(body.broker_account_id).trim() : null,
        broker_connection_id: body.broker_connection_id || null,
        strategy_name: strategyName,
        rebalance_policy: body.rebalance_policy || {
          frequency: 'DRIFT_BAND',
          driftThresholdPct: 5,
          cashBufferPct: 2,
          targetAllocations: Array.isArray(body.target_allocations) ? body.target_allocations : [],
        },
        current_holdings: Array.isArray(body.current_holdings) ? body.current_holdings : [],
        cash_available: Number(body.cash_available) || 0,
        source_format: (body.source_format as AdvisorSourceFormat) || 'MANUAL',
      },
    ];
  }

  if (existingCount + drafts.length > slotLimit) {
    return NextResponse.json(
      {
        success: false,
        code: 'TIER_SLOT_LIMIT_REACHED',
        error: `Your ${tier} plan supports up to ${slotLimit} client account(s). You currently have ${existingCount} and tried to add ${drafts.length}. Upgrade to Advisor & Desk for 10+ client slots.`,
        tier,
        slotLimit,
        existingCount,
      },
      { status: 403 }
    );
  }

  const rowsToInsert = await Promise.all(
    drafts.map(async (d) => {
      const market: AdvisorMarket = d.market === 'IN' ? 'IN' : 'US';
      const encrypted = await encryptAdvisorClientPayload({
        client_label: d.client_label,
        client_email: d.client_email || null,
        broker_account_id: d.broker_account_id || null,
        current_holdings: d.current_holdings || [],
        cash_available: Number(d.cash_available) || 0,
      });
      return {
        advisor_user_id: auth.user.id,
        client_label: maskClientLabel(d.client_label),
        client_email: null,
        market,
        broker: d.broker || defaultBrokerForMarket(market),
        broker_account_id: null,
        broker_connection_id: d.broker_connection_id || null,
        strategy_name: d.strategy_name,
        rebalance_policy: d.rebalance_policy,
        current_holdings: JSON.stringify([]),
        cash_available: 0,
        execution_mode: defaultExecutionModeForMarket(market),
        source_format: d.source_format || 'MANUAL',
        status: 'ACTIVE',
        ...encrypted,
      };
    })
  );

  const { data: inserted, error: insertError } = await auth.supabase
    .from('advisor_clients')
    .insert(rowsToInsert)
    .select('*');

  if (insertError) {
    return NextResponse.json({ success: false, error: insertError.message }, { status: 500 });
  }

  const decryptedInserted = await Promise.all(
    (inserted || []).map(async (row: any) => {
      const clear = await decryptAdvisorClientPayload(row);
      return {
        ...row,
        client_label: clear.client_label,
        client_email: clear.client_email,
        broker_account_id: clear.broker_account_id,
        current_holdings: clear.current_holdings,
        cash_available: clear.cash_available,
        encrypted_payload: undefined,
        encrypted_data_key: undefined,
        iv: undefined,
        auth_tag: undefined,
      };
    })
  );

  return NextResponse.json({
    success: true,
    clients: decryptedInserted,
    warnings: importWarnings,
  }, { status: 201 });
}

export async function DELETE(req: Request) {
  if (!assertSameOrigin(req)) {
    return NextResponse.json({ success: false, error: 'Same-origin request required.' }, { status: 403 });
  }
  const auth = await requireAuthenticatedAdvisor();
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });

  const url = new URL(req.url);
  const clientId = url.searchParams.get('id');
  if (!clientId) {
    return NextResponse.json({ success: false, error: 'Client id is required.' }, { status: 400 });
  }

  const { error } = await auth.supabase
    .from('advisor_clients')
    .delete()
    .eq('id', clientId)
    .eq('advisor_user_id', auth.user.id);

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
