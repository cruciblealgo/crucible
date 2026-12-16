import { NextResponse } from 'next/server';
import { requireAuthenticatedAdvisor } from '@/lib/advisor/advisor-server';
import { decryptAdvisorClientPayload } from '@/lib/advisor/advisor-crypto';

export const dynamic = 'force-dynamic';

function csvEscape(val: unknown): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET() {
  const auth = await requireAuthenticatedAdvisor();
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });

  const [{ data: clients }, { data: handoffs }] = await Promise.all([
    auth.supabase
      .from('advisor_clients')
      .select('*')
      .eq('advisor_user_id', auth.user.id),
    auth.supabase
      .from('advisor_consent_handoffs')
      .select('*')
      .eq('advisor_user_id', auth.user.id)
      .order('created_at', { ascending: false }),
  ]);

  const decryptedClientPairs = await Promise.all(
    (clients || []).map(async (c: any) => {
      const clear = await decryptAdvisorClientPayload(c);
      return [String(c.id), clear.client_label] as const;
    })
  );
  const labelById = new Map<string, string>(decryptedClientPairs);

  const header = [
    'handoff_id',
    'client_label',
    'market',
    'broker',
    'status',
    'plan_hash',
    'client_approved_at',
    'client_approval_ip',
    'expires_at',
    'created_at',
    'legs_json',
  ].join(',');

  const rows = (handoffs || []).map((h: any) =>
    [
      csvEscape(h.id),
      csvEscape(labelById.get(String(h.client_id)) || h.client_id),
      csvEscape(h.market),
      csvEscape(h.broker),
      csvEscape(h.status),
      csvEscape(h.plan_hash),
      csvEscape(h.client_approved_at || ''),
      csvEscape(h.client_approval_ip || ''),
      csvEscape(h.expires_at),
      csvEscape(h.created_at),
      csvEscape(JSON.stringify(h.legs || [])),
    ].join(',')
  );

  const csv = [header, ...rows].join('\n');
  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="crucible-advisor-consent-audit.csv"',
      'Cache-Control': 'no-store',
    },
  });
}
