export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createServiceClient } from '@/lib/supabase/service';
import { isSelfHosted } from '@/lib/self-hosted';
import {
  generateGstInvoice,
  sendInvoiceEmail,
  CustomerBillingDetails,
} from '@/lib/billing-invoice-generator';

function generateLicenseKey(): string {
  const segment1 = crypto.randomBytes(2).toString('hex').toUpperCase();
  const segment2 = crypto.randomBytes(2).toString('hex').toUpperCase();
  const segment3 = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `QP-GCP-${segment1}-${segment2}-${segment3}`;
}

export async function POST(request: NextRequest) {
  if (isSelfHosted()) {
    return NextResponse.json({
      success: true,
      self_hosted: true,
      message: 'Billing webhooks are disabled in SELF_HOSTED mode.',
    });
  }
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-razorpay-signature');

    // Dev test bypass: ONLY in development, never in production
    const isDevTest =
      process.env.NODE_ENV === 'development' &&
      (request.headers.get('x-dev-test') === 'true' || request.nextUrl.searchParams.get('dev') === 'true');

    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

    // Verify Signature (unless in explicit dev test mode in dev environment)
    if (!isDevTest) {
      if (!webhookSecret || webhookSecret === 'your_razorpay_webhook_secret_here') {
        console.error('[Razorpay Webhook] RAZORPAY_WEBHOOK_SECRET is not configured');
        return NextResponse.json(
          { error: 'Webhook verification unavailable' },
          { status: 500 }
        );
      }

      if (!signature) {
        return NextResponse.json(
          { error: 'Missing webhook signature' },
          { status: 400 }
        );
      }

      const expectedSignature = crypto
        .createHmac('sha256', webhookSecret)
        .update(rawBody)
        .digest('hex');

      const sigBuf = Buffer.from(signature, 'utf8');
      const expBuf = Buffer.from(expectedSignature, 'utf8');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return NextResponse.json(
          { error: 'Invalid webhook signature' },
          { status: 400 }
        );
      }
    }

    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(rawBody);
    } catch {
      payload = {};
    }

    const event = (payload.event as string) || 'payment.captured';
    const serviceClient = createServiceClient();

    // 1. Payment Captured / Order Paid / Subscription Charged
    if (event === 'payment.captured' || event === 'order.paid' || event === 'subscription.charged' || isDevTest) {
      const paymentEntity = ((payload.payload as Record<string, unknown>)?.payment as Record<string, unknown>)?.entity as Record<string, unknown> | undefined;
      const paymentId = (paymentEntity?.id as string) || `pay_${crypto.randomBytes(8).toString('hex')}`;
      const notes = (paymentEntity?.notes as Record<string, unknown>) || {};

      // SECURITY: Never trust user_id from Razorpay webhook notes — the buyer controls those.
      // Look up the user_id from our own payment_ledger using the Razorpay payment/order ID.
      let userId: string | null = null;
      let planKey = 'pro';
      try {
        const { data: ledgerRow } = await serviceClient
          .from('payment_ledger')
          .select('user_id, plan_key')
          .eq('razorpay_payment_id', paymentId)
          .maybeSingle();

        if (ledgerRow) {
          userId = ledgerRow.user_id as string;
          planKey = ((ledgerRow.plan_key as string) || 'pro').toLowerCase();
        } else {
          // Fallback: try matching by order ID from notes (last resort, log warning)
          const orderId = (paymentEntity?.order_id as string) || null;
          if (orderId) {
            const { data: orderRow } = await serviceClient
              .from('payment_ledger')
              .select('user_id, plan_key')
              .eq('razorpay_order_id', orderId)
              .maybeSingle();
            if (orderRow) {
              userId = orderRow.user_id as string;
              planKey = ((orderRow.plan_key as string) || 'pro').toLowerCase();
            }
          }
          if (!userId) {
            console.warn('[Razorpay Webhook] Could not resolve user_id from payment_ledger for paymentId:', paymentId, '— skipping subscription activation');
          }
        }
      } catch (lookupErr) {
        console.error('[Razorpay Webhook] Ledger lookup failed:', lookupErr);
      }

      const licenseKey = generateLicenseKey();

      // Record deployment license (service_role)
      await serviceClient
        .from('deployments')
        .insert({
          user_id: userId,
          payment_id: paymentId,
          license_key: licenseKey,
          status: 'PENDING_INSTALLATION',
        });

      // Record active subscription (service_role only)
      if (userId) {
        await serviceClient
          .from('subscriptions')
          .upsert({
            user_id: userId,
            strategy_id: `plan_${planKey}`,
            status: 'active',
            execution_mode: 'LIVE_AUTO',
            multiplier: 1.0,
            updated_at: new Date().toISOString(),
          }, { onConflict: 'user_id,strategy_id' });

        // Update payment_ledger settlement status
        await serviceClient
          .from('payment_ledger')
          .update({
            settlement_status: 'confirmed',
            settled_at: new Date().toISOString(),
          })
          .eq('razorpay_payment_id', paymentId);
      }

      // Generate institutional 18% GST Tax Invoice (SAC 998313)
      let invoice = null;
      try {
        const rawAmount = paymentEntity?.amount ? Number(paymentEntity.amount) / 100 : 4999;
        const customerName = (notes.name as string) || (paymentEntity?.contact as string) || 'Crucible Member';
        const customerEmail = (paymentEntity?.email as string) || (notes.email as string) || 'billing@cruciblealgo.com';
        const customerGstin = (notes.gstin as string) || undefined;
        const customerState = (notes.state as string) || 'Delhi';

        const customerDetails: CustomerBillingDetails = {
          userId: userId || 'anonymous',
          customerName,
          customerEmail,
          customerGstin,
          state: customerState,
        };

        invoice = generateGstInvoice({
          sequenceNumber: Math.floor(Math.random() * 8999) + 1000,
          customer: customerDetails,
          grossAmountInr: rawAmount,
          planKey,
          paymentId,
          licenseKey,
          orderId: (paymentEntity?.order_id as string) || undefined,
        });

        // Automatically dispatch tax invoice email via AWS SES / Resend
        await sendInvoiceEmail(invoice);
      } catch (invErr) {
        console.warn('[Razorpay Webhook] GST Tax invoice generation notice:', invErr);
      }

      return NextResponse.json({
        success: true,
        event,
        license_key: licenseKey,
        invoice_number: invoice?.invoiceNumber,
      });
    }

    // 2. Subscription Cancelled / Paused
    if (event === 'subscription.cancelled' || event === 'subscription.paused') {
      const subEntity = ((payload.payload as Record<string, unknown>)?.subscription as Record<string, unknown>)?.entity as Record<string, unknown> | undefined;
      const notes = (subEntity?.notes as Record<string, unknown>) || {};
      const userId = (notes.user_id as string) || null;

      if (userId) {
        await serviceClient
          .from('subscriptions')
          .update({
            status: 'inactive',
            updated_at: new Date().toISOString(),
          })
          .eq('user_id', userId);
      }

      return NextResponse.json({ success: true, event, status: 'cancelled' });
    }

    // 3. Payment Failed (3-Day Grace Period Protection per Pillar VI)
    if (event === 'payment.failed') {
      const paymentEntity = ((payload.payload as Record<string, unknown>)?.payment as Record<string, unknown>)?.entity as Record<string, unknown> | undefined;
      const paymentId = (paymentEntity?.id as string) || 'unknown';
      console.warn(`[Razorpay Webhook] Payment failed for ID: ${paymentId}. Entering 3-day grace period.`);

      try {
        const { error: graceErr } = await serviceClient
          .from('payment_ledger')
          .update({
            settlement_status: 'grace_period',
            updated_at: new Date().toISOString(),
          })
          .eq('razorpay_payment_id', paymentId);

        if (graceErr) {
          console.warn('[Razorpay Webhook] Grace period status update notice (fallback to pending):', graceErr.message);
          // Defensive fallback if database constraint hasn't been migrated yet
          await serviceClient
            .from('payment_ledger')
            .update({
              settlement_status: 'pending',
              updated_at: new Date().toISOString(),
            })
            .eq('razorpay_payment_id', paymentId);
        }
      } catch (updateErr) {
        console.warn('[Razorpay Webhook] Non-blocking payment_ledger update notice:', updateErr);
      }

      return NextResponse.json({ success: true, event, status: 'grace_period_activated' });
    }

    return NextResponse.json({ received: true });
  } catch (err: unknown) {
    console.error('[Razorpay Webhook] Error:', err);
    const message = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}