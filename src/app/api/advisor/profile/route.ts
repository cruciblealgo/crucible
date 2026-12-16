import { NextResponse } from 'next/server';
import { assertSameOrigin, requireAuthenticatedAdvisor } from '@/lib/advisor/advisor-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireAuthenticatedAdvisor();
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });

  const { data, error } = await auth.supabase
    .from('advisor_profiles')
    .select('*')
    .eq('user_id', auth.user.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, profile: data || null });
}

export async function POST(req: Request) {
  if (!assertSameOrigin(req)) {
    return NextResponse.json({ success: false, error: 'Same-origin request required.' }, { status: 403 });
  }
  const auth = await requireAuthenticatedAdvisor();
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });

  const body = await req.json().catch(() => ({}));
  const firmName = String(body.firm_name || '').trim();
  if (!firmName) {
    return NextResponse.json({ success: false, error: 'Firm name is required.' }, { status: 400 });
  }

  const jurisdiction = ['IN', 'US', 'BOTH'].includes(String(body.jurisdiction).toUpperCase())
    ? String(body.jurisdiction).toUpperCase()
    : 'IN';

  const acceptAttestation = Boolean(body.accept_software_attestation);
  const forwardedFor = req.headers.get('x-forwarded-for') || 'unknown';

  const { data: existing } = await auth.supabase
    .from('advisor_profiles')
    .select('software_attestation_accepted_at, software_attestation_ip')
    .eq('user_id', auth.user.id)
    .maybeSingle();

  const attestationAt = acceptAttestation
    ? (existing?.software_attestation_accepted_at || new Date().toISOString())
    : (existing?.software_attestation_accepted_at || null);

  const payload = {
    user_id: auth.user.id,
    firm_name: firmName,
    advisor_name: String(body.advisor_name || '').trim(),
    registration_number: String(body.registration_number || '').trim(),
    jurisdiction,
    logo_url: body.logo_url ? String(body.logo_url).trim() : null,
    software_attestation_accepted_at: attestationAt,
    software_attestation_ip: acceptAttestation ? forwardedFor.split(',')[0].trim() : (existing?.software_attestation_ip || null),
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await auth.supabase
    .from('advisor_profiles')
    .upsert(payload, { onConflict: 'user_id' })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, profile: data });
}
