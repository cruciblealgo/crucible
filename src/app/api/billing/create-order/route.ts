import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import crypto from 'crypto';
import Razorpay from 'razorpay';
import { LEGAL_ENTITY } from '@/config/legalConfig';
import { isSelfHosted } from '@/lib/self-hosted';

export const dynamic = 'force-dynamic';

const PLAN_PRICES: Record<string, { name: string; monthlyAmount: number; annualAmount: number; monthlyAmountUsd: number; annualAmountUsd: number }> = {
  pro: { name: 'Pro Trader', monthlyAmount: 999, annualAmount: 9588, monthlyAmountUsd: 29, annualAmountUsd: 276 },
  institutional: { name: 'Institutional Desk', monthlyAmount: 4999, annualAmount: 47988, monthlyAmountUsd: 199, annualAmountUsd: 1908 },
  starter: { name: 'Starter', monthlyAmount: 0, annualAmount: 0, monthlyAmountUsd: 0, annualAmountUsd: 0 },
  terminal: { name: 'Private Terminal', monthlyAmount: 14999, annualAmount: 143988, monthlyAmountUsd: 499, annualAmountUsd: 4788 },
};

export async function POST(req: NextRequest) {
  if (isSelfHosted()) {
    return NextResponse.json({
      success: true,
      self_hosted: true,
      message: 'All features are unlocked in Crucible Self-Hosted Community Edition. No billing required.',
    });
  }
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json(
        { success: false, error: 'Authentication required before creating a payment order.' },
        { status: 401 }
      );
    }
    const userId = user.id;
    const userEmail = user.email || 'trader@cruciblealgo.com';

    const body = await req.json().catch(() => ({}));
    const headerCountry = (req.headers.get('cf-ipcountry') || req.headers.get('x-vercel-ip-country') || '').toUpperCase();
    const requestedCurrency = String(body.currency || '').toUpperCase();
    const currency: 'USD' | 'INR' =
      requestedCurrency === 'USD'
        ? 'USD'
        : requestedCurrency === 'INR'
        ? 'INR'
        : headerCountry && headerCountry !== 'IN' && headerCountry !== 'XX' && headerCountry !== 'T1'
        ? 'USD'
        : 'INR';
    const isUsd = currency === 'USD';
    const planKey = String(body.plan || 'pro').toLowerCase();
    const billingCycleRaw = String(body.billing_cycle || body.billingCycle || 'monthly').toLowerCase();
    if (billingCycleRaw !== 'monthly' && billingCycleRaw !== 'annual') {
      return NextResponse.json(
        { success: false, error: 'Invalid billing_cycle. Expected "monthly" or "annual".' },
        { status: 400 }
      );
    }
    const billingCycle = billingCycleRaw as 'monthly' | 'annual';
    const plan = PLAN_PRICES[planKey];
    if (!plan) {
      return NextResponse.json(
        { success: false, error: 'Invalid plan selected.' },
        { status: 400 }
      );
    }

    if (plan.monthlyAmount === 0) {
      return NextResponse.json({
        success: true,
        is_free: true,
        message: 'Starter plan activated.',
      });
    }

    // Determine base amount strictly from server-side catalog
    const baseAmount = billingCycle === 'annual'
      ? (isUsd ? plan.annualAmountUsd : plan.annualAmount)
      : (isUsd ? plan.monthlyAmountUsd : plan.monthlyAmount);

    // Calculate promo discount strictly from server-side promo rules (never trust client discount_amount or amount_inr)
    let discountAmount = 0;
    if (body.promo_code) {
      const code = String(body.promo_code).trim().toUpperCase();
      if (code === 'ALPHA' || code === 'CRUCIBLE2026' || code === 'EARLYACCESS') {
        discountAmount = Math.round(baseAmount * 0.15);
      } else if (code === 'VIP500') {
        discountAmount = Math.min(isUsd ? 15 : 500, baseAmount);
      }
    }

    const baseAfterDiscount = Math.max(0, baseAmount - discountAmount);
    const gstAmount = isUsd ? 0 : Number((baseAfterDiscount * 0.18).toFixed(2));
    const calculatedTotal = Number((baseAfterDiscount + gstAmount).toFixed(2));
    const calculatedTotalINR = calculatedTotal;
    const finalAmountINR = calculatedTotal;

    const receiptId = `rcpt_${userId.substring(0, 8)}_${Date.now()}`;

    if (body.gateway === 'razorpay') {
      const keyId = process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
      const keySecret = process.env.RAZORPAY_KEY_SECRET;
      if (!keyId || !keySecret) {
        return NextResponse.json(
          { success: false, error: 'Razorpay API keys are not configured on the server.' },
          { status: 500 }
        );
      }

      const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
      const amountPaise = Math.round(calculatedTotal * 100);
      const rzpOrder = await razorpay.orders.create({
        amount: amountPaise,
        currency,
        receipt: receiptId.slice(0, 40),
        notes: {
          user_id: userId,
          plan_key: planKey,
          billing_cycle: billingCycle,
        },
      });

      return NextResponse.json({
        success: true,
        gateway: 'razorpay',
        order_id: rzpOrder.id,
        razorpay_order_id: rzpOrder.id,
        razorpay_key_id: keyId,
        amount_paise: rzpOrder.amount,
        currency: rzpOrder.currency,
        amount_inr: calculatedTotalINR,
        base_amount: baseAmount,
        discount_amount: discountAmount,
        gst_amount: gstAmount,
        plan_name: plan.name,
        plan_key: planKey,
        billing_cycle: billingCycle,
        user: {
          id: userId,
          email: userEmail,
        },
      });
    }

    const orderId = `CRU_${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

    // Construct dynamic UPI payment URI
    const upiUri = `upi://pay?pa=${LEGAL_ENTITY.bankDetails.upiId}&pn=${encodeURIComponent(LEGAL_ENTITY.name)}&am=${finalAmountINR}&cu=INR&tn=${encodeURIComponent(`Crucible ${plan.name} License`)}&tr=${orderId}&mc=${LEGAL_ENTITY.bankDetails.mccCode}`;
    const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=8&data=${encodeURIComponent(upiUri)}`;

    return NextResponse.json({
      success: true,
      order_id: orderId,
      receipt: receiptId,
      currency: 'INR',
      amount_inr: finalAmountINR,
      base_amount: baseAmount,
      discount_amount: discountAmount,
      gst_amount: gstAmount,
      plan_name: plan.name,
      plan_key: planKey,
      billing_cycle: billingCycle,
      settlement_channel: 'Direct Payment Infrastructure (0% Gateway Fee)',
      bank_details: {
        account_name: LEGAL_ENTITY.bankDetails.accountName,
        bank_name: LEGAL_ENTITY.bankDetails.bankName,
        branch: LEGAL_ENTITY.bankDetails.branch,
        account_number: LEGAL_ENTITY.bankDetails.accountNumber,
        ifsc_code: LEGAL_ENTITY.bankDetails.ifscCode,
        account_type: LEGAL_ENTITY.bankDetails.accountType,
        upi_id: LEGAL_ENTITY.bankDetails.upiId,
      },
      upi_intent: {
        uri: upiUri,
        qr_code_url: qrCodeUrl,
        vpa: LEGAL_ENTITY.bankDetails.upiId,
        payee_name: LEGAL_ENTITY.name,
      },
      user: {
        id: userId,
        email: userEmail,
      },
    });
  } catch (err: any) {
    console.error('[Create Order Error]:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to initialize payment order' },
      { status: 500 }
    );
  }
}
