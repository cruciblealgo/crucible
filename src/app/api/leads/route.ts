export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const body = await request.json();
    const { name, whatsappNumber, preferredBroker, gcpStatus, email, marketingOptIn, preferredMarket } = body;

    if (!name || !whatsappNumber || !preferredBroker || !gcpStatus) {
      return NextResponse.json(
        { error: 'Missing required lead details' },
        { status: 400 }
      );
    }

    const normalizedEmail = typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : null;
    if (normalizedEmail && !isValidEmail(normalizedEmail)) {
      return NextResponse.json(
        { error: 'Invalid email address format' },
        { status: 400 }
      );
    }

    const consentGranted = Boolean(marketingOptIn) && Boolean(normalizedEmail);

    const { data, error } = await supabase
      .from('leads')
      .insert({
        user_id: user?.id ?? null,
        name: name.trim(),
        whatsapp_number: whatsappNumber.trim(),
        preferred_broker: preferredBroker,
        gcp_status: gcpStatus,
        email: normalizedEmail,
        marketing_opt_in: consentGranted,
        amount: 14999,
        status: 'pending',
      })
      .select()
      .single();

    // Sync opted-in leads into marketing_subscribers (strictly opt-in only)
    if (normalizedEmail && consentGranted) {
      try {
        const sbService = createServiceClient();
        const now = new Date().toISOString();
        const market =
          preferredMarket === 'US' || preferredMarket === 'INDIA' ? preferredMarket : 'BOTH';

        await sbService.from('marketing_subscribers').upsert(
          {
            email: normalizedEmail,
            name: name.trim(),
            source: 'INBOUND_LEAD',
            preferred_market: market,
            preferred_broker: String(preferredBroker),
            consent_granted: true,
            consent_timestamp: now,
            status: 'ACTIVE',
            user_id: user?.id ?? null,
            updated_at: now,
          },
          { onConflict: 'email' }
        );

        await sbService.from('email_preferences').upsert(
          {
            email: normalizedEmail,
            user_id: user?.id ?? null,
            promotional_enabled: true,
            preferred_market: market,
            updated_at: now,
          },
          { onConflict: 'email' }
        );
      } catch (syncErr) {
        console.warn('[Leads API] marketing_subscribers sync notice:', syncErr);
      }
    }

    if (error) {
      console.warn('[Leads API] Supabase leads table notice:', error.message);
      return NextResponse.json({
        success: true,
        marketingSubscribed: consentGranted,
        lead: {
          id: `lead_${Date.now()}`,
          name: name.trim(),
          whatsapp_number: whatsappNumber.trim(),
          preferred_broker: preferredBroker,
          gcp_status: gcpStatus,
          email: normalizedEmail,
          marketing_opt_in: consentGranted,
          amount: 14999,
          status: 'pending',
        },
      });
    }

    return NextResponse.json({ success: true, marketingSubscribed: consentGranted, lead: data });
  } catch (err: unknown) {
    console.error('[Leads API] Unexpected error:', err);
    const message = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
