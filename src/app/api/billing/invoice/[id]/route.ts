export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import {
  generateGstInvoice,
  renderGstInvoiceHtml,
  CustomerBillingDetails,
} from '@/lib/billing-invoice-generator';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: invoiceOrPaymentId } = await context.params;
    const format = request.nextUrl.searchParams.get('format') || 'html'; // 'html' or 'json'

    let user = null;
    try {
      const supabase = await createClient();
      const {
        data: { user: authUser },
      } = await supabase.auth.getUser();
      user = authUser;
    } catch {
      // Unauthenticated or standalone request scope
    }

    const serviceClient = createServiceClient();

    // Query payment_ledger or subscriptions
    let record: any = null;
    let userId = user?.id;

    if (invoiceOrPaymentId) {
      // 1. Try matching by payment_id or razorpay_payment_id
      const { data: ledgerRow } = await serviceClient
        .from('payment_ledger')
        .select('*')
        .or(`razorpay_payment_id.eq.${invoiceOrPaymentId},payment_id.eq.${invoiceOrPaymentId},id.eq.${invoiceOrPaymentId}`)
        .maybeSingle();

      if (ledgerRow) {
        record = ledgerRow;
        userId = ledgerRow.user_id;
      }
    }

    // Authorization check: if authenticated user is requesting, ensure ownership
    if (user && record && record.user_id && record.user_id !== user.id) {
      return NextResponse.json({ error: 'Unauthorized to view this tax invoice' }, { status: 403 });
    }

    // Get customer profile
    let customerEmail = user?.email || 'customer@cruciblealgo.com';
    let customerName = user?.user_metadata?.full_name || 'Crucible Member';
    let customerGstin = record?.client_gstin || undefined;
    let customerState = 'Delhi';

    if (userId) {
      try {
        const { data: profile } = await serviceClient
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();
        if (profile) {
          customerName = profile.full_name || profile.name || customerName;
          customerEmail = profile.email || customerEmail;
          if (profile.gstin) customerGstin = profile.gstin;
          if (profile.state) customerState = profile.state;
        }
      } catch (err) {
        console.warn('[InvoiceAPI] Profile lookup notice:', err);
      }
    }

    const grossAmount = record?.amount_inr ? Number(record.amount_inr) : 4999;
    const planKey = (record?.plan_key || 'pro').toLowerCase();
    const licenseKey = record?.license_key || `LIC-${invoiceOrPaymentId.slice(0, 8).toUpperCase()}`;

    const customerDetails: CustomerBillingDetails = {
      userId: userId || 'anonymous',
      customerName,
      customerEmail,
      companyName: record?.client_company || undefined,
      customerGstin,
      state: customerState,
    };

    // Deterministic sequence number from payment/invoice id
    const numericSeed = Math.abs(
      invoiceOrPaymentId.split('').reduce((acc: number, char: string) => acc + char.charCodeAt(0), 1)
    ) % 9999 + 1;

    const invoice = generateGstInvoice({
      sequenceNumber: numericSeed,
      customer: customerDetails,
      grossAmountInr: grossAmount,
      planKey,
      paymentId: invoiceOrPaymentId,
      licenseKey,
      orderId: record?.razorpay_order_id,
      invoiceDate: record?.created_at ? new Date(record.created_at) : new Date(),
    });

    if (format === 'json') {
      return NextResponse.json({ success: true, invoice });
    }

    const html = renderGstInvoiceHtml(invoice);
    return new NextResponse(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-cache, no-store, must-revalidate',
      },
    });
  } catch (error: any) {
    console.error('[InvoiceAPI] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to render tax invoice' },
      { status: 500 }
    );
  }
}
