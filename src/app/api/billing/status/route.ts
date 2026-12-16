import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isFounder } from '@/config/founder-config';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user?.id || 'anonymous';

    let activePlan = 'STARTER';
    let planKey = 'starter';
    let billingCycle = 'Free Forever';
    let renewalDate = 'No Renewal (Free Tier)';
    let status = 'ACTIVE';
    let invoices: any[] = [];

    // Query subscriptions table for real active plan
    try {
      const { data: subRows } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false });

      if (subRows && subRows.length > 0) {
        const primary = subRows[0];
        const stratId = (primary.strategy_id || '').toLowerCase();
        const subStatus = primary.status?.toUpperCase() || 'ACTIVE';

        if (subStatus === 'ACTIVE' || subStatus === 'AUTHENTICATED') {
          if (stratId.includes('institutional')) {
            activePlan = 'INSTITUTIONAL';
            planKey = 'institutional';
            billingCycle = 'Monthly';
            renewalDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
          } else if (stratId.includes('pro')) {
            activePlan = 'PRO TRADER';
            planKey = 'pro';
            billingCycle = 'Monthly';
            renewalDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
          }
          status = subStatus;
        }

        // Build invoice list from subscription rows
        invoices = subRows.map((s: any, idx: number) => ({
          id: `INV-${s.id ? String(s.id).slice(0, 8).toUpperCase() : `2026-0${idx + 1}`}`,
          date: s.created_at ? new Date(s.created_at).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
          plan: stratId.includes('institutional') ? 'INSTITUTIONAL' : stratId.includes('pro') ? 'PRO TRADER' : 'STARTER',
          amount_inr: stratId.includes('institutional') ? 4999 : stratId.includes('pro') ? 999 : 0,
          payment_method: 'Direct UPI / Corporate Wire (0% Fee)',
          status: s.status?.toUpperCase() || 'PAID',
          receipt_url: '#',
        }));
      }
    } catch (e) {
      console.warn('[Billing Status DB Notice]:', e);
    }

    // Founder override for display purposes
    const userEmail = (session?.user?.email || '').toLowerCase().trim();
    if (isFounder(userEmail)) {
      activePlan = 'INSTITUTIONAL';
      planKey = 'institutional';
      status = 'ACTIVE';
    }

    return NextResponse.json({
      success: true,
      current_plan: {
        name: activePlan,
        key: planKey,
        status: status,
        price_inr: planKey === 'institutional' ? 4999 : planKey === 'starter' ? 0 : 999,
        billing_cycle: billingCycle,
        renewal_date: renewalDate,
        max_brokers: planKey === 'institutional' ? 3 : planKey === 'starter' ? 1 : 3,
        max_active_algos: planKey === 'institutional' ? 5 : planKey === 'starter' ? 0 : 1,
        ai_prompts: planKey === 'institutional' ? '80 / day' : planKey === 'starter' ? '5 / day' : '30 / day',
        sebi_audit_storage: planKey === 'institutional' ? '5-Year Tamper-Evident Institutional Audit Vault' : '1-Year Strategy Audit Trail',
      },
      invoices: invoices,
    });
  } catch (err: any) {
    console.error('[Billing Status Error]:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to fetch billing status' },
      { status: 500 }
    );
  }
}