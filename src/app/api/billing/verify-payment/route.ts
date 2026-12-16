import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import crypto from 'crypto';
import Razorpay from 'razorpay';
import { isFounder } from '@/config/founder-config';
import { isSelfHosted } from '@/lib/self-hosted';

export const dynamic = 'force-dynamic';

const SERVER_PLAN_MONTHLY_INR: Record<string, number> = {
  starter: 0,
  pro: 999,
  institutional: 4999,
  terminal: 14999,
};

function generateLicenseKey(planKey: string): string {
  const segment1 = crypto.randomBytes(2).toString('hex').toUpperCase();
  const segment2 = crypto.randomBytes(2).toString('hex').toUpperCase();
  const segment3 = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `CRUCIBLE-${planKey.toUpperCase()}-2026-${segment1}-${segment2}-${segment3}`;
}

export async function POST(req: NextRequest) {
  if (isSelfHosted()) {
    return NextResponse.json({
      success: true,
      self_hosted: true,
      tier: 'institutional',
      message: 'All features are unlocked in Crucible Self-Hosted Community Edition.',
    });
  }
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json(
        { success: false, error: 'Authentication required. Please log in or sign up before verifying payment.' },
        { status: 401 }
      );
    }
    const userId = user.id;
    const userEmail = (user.email || '').toLowerCase().trim();

    const body = await req.json().catch(() => ({}));
    const {
      utr_number,
      payment_id,
      reference_id,
      payment_method,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      plan_key,
      plan_name,
      amount_inr,
      billing_cycle = 'monthly',
      client_gstin,
      client_company,
    } = body;

    const cleanUtr = utr_number ? String(utr_number).trim().toUpperCase() : undefined;
    const isRazorpayFlow = Boolean(razorpay_order_id && razorpay_payment_id && razorpay_signature);
    const resolvedPaymentId = cleanUtr || razorpay_payment_id || payment_id || reference_id;

    if (!resolvedPaymentId) {
      return NextResponse.json(
        { success: false, error: 'Missing payment transaction reference / UTR number.' },
        { status: 400 }
      );
    }

    let verifiedPlanKey: string | null = null;
    let verifiedBillingCycle: string | null = null;
    let verifiedAmountInr: number | null = null;

    if (isRazorpayFlow) {
      const keyId = process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
      const keySecret = process.env.RAZORPAY_KEY_SECRET;
      if (!keyId || !keySecret) {
        return NextResponse.json(
          { success: false, error: 'Razorpay secret is not configured on the server.' },
          { status: 500 }
        );
      }

      const expectedSignature = crypto
        .createHmac('sha256', keySecret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest('hex');

      const sigBuf = Buffer.from(String(razorpay_signature), 'utf8');
      const expBuf = Buffer.from(expectedSignature, 'utf8');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return NextResponse.json(
          { success: false, error: 'Invalid Razorpay payment signature.' },
          { status: 400 }
        );
      }

      // Verify authoritative order & payment details directly from Razorpay API
      const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
      const [rzpOrder, rzpPayment] = await Promise.all([
        razorpay.orders.fetch(String(razorpay_order_id)),
        razorpay.payments.fetch(String(razorpay_payment_id)),
      ]);

      if (!rzpOrder || !rzpPayment) {
        return NextResponse.json(
          { success: false, error: 'Unable to verify Razorpay order or payment.' },
          { status: 400 }
        );
      }

      if (rzpPayment.order_id !== razorpay_order_id) {
        return NextResponse.json(
          { success: false, error: 'Razorpay payment does not belong to this order.' },
          { status: 400 }
        );
      }

      if (rzpPayment.status !== 'captured' && rzpPayment.status !== 'authorized') {
        return NextResponse.json(
          { success: false, error: `Payment is not captured (status: ${rzpPayment.status}).` },
          { status: 400 }
        );
      }

      const orderNotes = (rzpOrder.notes || {}) as Record<string, unknown>;
      if (orderNotes.user_id && String(orderNotes.user_id) !== userId) {
        return NextResponse.json(
          { success: false, error: 'Order ownership mismatch.' },
          { status: 403 }
        );
      }

      if (Number(rzpPayment.amount) < Number(rzpOrder.amount)) {
        return NextResponse.json(
          { success: false, error: 'Paid amount is less than the order amount.' },
          { status: 400 }
        );
      }

      verifiedPlanKey = orderNotes.plan_key ? String(orderNotes.plan_key).toLowerCase() : null;
      verifiedBillingCycle = orderNotes.billing_cycle ? String(orderNotes.billing_cycle).toLowerCase() : null;
      verifiedAmountInr = Number((Number(rzpOrder.amount) / 100).toFixed(2));
    }

    // UTR Format Validation (Indian Banking IMPS / UPI / NEFT references are 10-22 chars)
    if (cleanUtr) {
      const isAlphanumeric = /^[A-Z0-9]{10,24}$/.test(cleanUtr);
      const isRepeating = /^([A-Z0-9])\1+$/.test(cleanUtr);

      if (!isAlphanumeric || isRepeating) {
        return NextResponse.json(
          {
            success: false,
            error: 'Invalid UTR reference format. Please enter the authentic 12-digit transaction number from your UPI or banking app (e.g., 426189012345).',
          },
          { status: 400 }
        );
      }

      if (cleanUtr.startsWith('IDFB') && !isFounder(userEmail)) {
        return NextResponse.json(
          {
            success: false,
            error: 'Test UTR prefixes are not allowed. Please enter your authentic bank or UPI 12-digit transaction reference number.',
          },
          { status: 400 }
        );
      }

      // Anti-Duplication Check against payment_ledger (immutable)
      try {
        const serviceClient = createServiceClient();
        const { data: duplicate } = await serviceClient
          .from('payment_ledger')
          .select('id, user_id, utr_number')
          .eq('utr_number', cleanUtr)
          .maybeSingle();

        if (duplicate) {
          if (duplicate.user_id !== userId) {
            return NextResponse.json(
              {
                success: false,
                error: 'This transaction reference (UTR) has already been submitted by another account. Duplicate submissions are strictly audited.',
              },
              { status: 409 }
            );
          }
          // Same user re-submitting same UTR — idempotent, return existing
          return NextResponse.json(
            {
              success: false,
              error: 'This UTR has already been submitted. Your payment is pending settlement verification.',
            },
            { status: 409 }
          );
        }
      } catch (checkErr) {
        console.warn('[UTR Dedup Check Notice]:', checkErr);
      }
    }

    const normalizedPlan = verifiedPlanKey || String(plan_key || 'pro').toLowerCase();
    const resolvedBillingCycle = verifiedBillingCycle || String(billing_cycle || 'monthly').toLowerCase();
    const resolvedAmountInr =
      verifiedAmountInr ??
      (Number.isFinite(Number(amount_inr)) && Number(amount_inr) > 0
        ? Number(amount_inr)
        : (SERVER_PLAN_MONTHLY_INR[normalizedPlan] ?? 999));
    const licenseKey = generateLicenseKey(normalizedPlan);
    const invoiceNumber = `INV-2026-09-${Math.floor(1000 + Math.random() * 9000)}`;
    const submittedAt = new Date().toISOString();

    // Write to payment_ledger (service_role only)
    // For verified Razorpay payments, confirm & activate subscription immediately;
    // for manual UTR submissions, keep PENDING until admin CONFIRM.
    const settlementStatus = isRazorpayFlow ? 'confirmed' : 'pending';
    try {
      const serviceClient = createServiceClient();
      const { error: ledgerErr } = await serviceClient
        .from('payment_ledger')
        .insert({
          user_id: userId,
          utr_number: cleanUtr || resolvedPaymentId,
          payment_id: resolvedPaymentId,
          razorpay_order_id: razorpay_order_id || null,
          razorpay_payment_id: razorpay_payment_id || null,
          plan_key: normalizedPlan,
          amount_inr: resolvedAmountInr,
          billing_cycle: resolvedBillingCycle,
          client_gstin: client_gstin ? String(client_gstin).trim().toUpperCase() : null,
          client_company: client_company ? String(client_company).trim() : null,
          license_key: licenseKey,
          settlement_status: settlementStatus,
          ...(isRazorpayFlow ? { settled_at: submittedAt } : {}),
        });

      if (ledgerErr) {
        console.error('[Payment Ledger Insert Error]:', ledgerErr);
        return NextResponse.json(
          { success: false, error: 'Failed to record payment. Please try again.' },
          { status: 500 }
        );
      }

      if (isRazorpayFlow) {
        await serviceClient
          .from('subscriptions')
          .upsert(
            {
              user_id: userId,
              strategy_id: `plan_${normalizedPlan}`,
              status: 'active',
              execution_mode: 'LIVE_AUTO',
              multiplier: 1.0,
              updated_at: submittedAt,
            },
            { onConflict: 'user_id,strategy_id' }
          );

        await serviceClient
          .from('deployments')
          .insert({
            user_id: userId,
            payment_id: resolvedPaymentId,
            license_key: licenseKey,
            status: 'PENDING_INSTALLATION',
          });
      }
    } catch (ledgerErr) {
      console.error('[Payment Ledger Exception]:', ledgerErr);
      return NextResponse.json(
        { success: false, error: 'Payment recording service unavailable.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: isRazorpayFlow
        ? `Payment verified via Razorpay. Your ${plan_name || 'Pro Trader'} plan is now active.`
        : `Payment reference recorded. Your ${plan_name || 'Pro Trader'} plan will activate once settlement is verified (typically within 2-4 business hours).`,
      payment_id: resolvedPaymentId,
      utr_number: cleanUtr,
      order_id: razorpay_order_id || `CRU_${Date.now()}`,
      invoice_number: invoiceNumber,
      license_key: licenseKey,
      plan_key: normalizedPlan,
      plan_name: plan_name || (normalizedPlan === 'institutional' ? 'Institutional Desk' : 'Pro Trader'),
      amount_inr: amount_inr || (normalizedPlan === 'institutional' ? 4999 : 999),
      billing_cycle,
      settlement_status: settlementStatus,
      settlement_channel: isRazorpayFlow ? 'Razorpay Payment Gateway' : 'Direct Payment Infrastructure (0% Gateway Fee)',
      settlement_bank: isRazorpayFlow ? 'Razorpay' : 'IDFC FIRST Bank',
      payment_method: payment_method || (isRazorpayFlow ? 'Razorpay Checkout' : cleanUtr ? `Direct UPI / Wire (${cleanUtr})` : 'Instant UPI (0% Fee)'),
      client_gstin: client_gstin ? String(client_gstin).trim().toUpperCase() : undefined,
      client_company: client_company ? String(client_company).trim() : undefined,
      submitted_at: submittedAt,
    });
  } catch (err: any) {
    console.error('[Verify Payment Error]:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Payment verification failed' },
      { status: 500 }
    );
  }
}