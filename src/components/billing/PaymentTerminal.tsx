'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ShieldCheck,
  Zap,
  Lock,
  ArrowRight,
  Check,
  QrCode,
  Building2,
  Sparkles,
  Loader2,
  Clock,
  Smartphone,
  Copy,
  ChevronRight,
  Tag,
  AlertCircle,
  HelpCircle,
  Shield,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  CreditCard,
} from 'lucide-react';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import { formatINR } from '@/lib/utils';
import { useAuth } from '@/components/providers/AuthProvider';
import { useApp } from '@/context/AppContext';
import { LEGAL_ENTITY } from '@/config/legalConfig';
import { AuthModal } from '@/components/auth/AuthModal';

export interface PaymentTerminalProps {
  initialPlan?: 'pro' | 'institutional';
  initialBillingCycle?: 'monthly' | 'annual';
  onSuccess?: (details: PaymentSuccessDetails) => void;
  isModal?: boolean;
  onClose?: () => void;
}

export interface PaymentSuccessDetails {
  planKey: string;
  planName: string;
  billingCycle: 'monthly' | 'annual';
  baseAmount: number;
  gstAmount: number;
  discountAmount: number;
  totalAmount: number;
  paymentMethod: string;
  paymentId: string;
  orderId: string;
  invoiceNumber: string;
  licenseKey: string;
  timestamp: string;
  userEmail: string;
  clientGstin?: string;
  clientCompany?: string;
  utrNumber?: string;
}

const PLAN_DETAILS: Record<string, {
  name: string;
  tagline: string;
  monthlyPrice: number;
  annualPrice: number;
  monthlyPriceUsd: number;
  annualPriceUsd: number;
  features: string[];
}> = {
  pro: {
    name: 'Pro Trader',
    tagline: 'Multi-portfolio automated drift rebalancing, tax-aware execution, and full code ownership.',
    monthlyPrice: 999,
    annualPrice: 799, // 20% discount (billed annually ₹9,588)
    monthlyPriceUsd: 29,
    annualPriceUsd: 23, // billed annually $276
    features: [
      '5 Live Portfolios with Unlimited Rebalances & Multi-Broker Routing (India + US)',
      'Automated Drift Sentinel & US Daily-Close Rebalancing (Alpaca BYOB / Zerodha)',
      'STCG Tax-Lock & Existing-Holdings Overlap Guard',
      '30 AI Strategy & Copilot Prompts / Day + 3 Active Paper Trading Bots',
      'Full Python & Pine Script Source Export (Own & run your code anywhere)',
      '3-Year Tick Backtests + Monte Carlo + Universal Kill-Switch',
      'Instant WhatsApp & Telegram Alerts',
    ],
  },
  institutional: {
    name: 'Advisor & Desk',
    tagline: 'Multi-client portfolio rebalancing, SEBI-ready ISO audit trails, and white-label branding.',
    monthlyPrice: 4999,
    annualPrice: 3999, // 20% discount (billed annually ₹47,988)
    monthlyPriceUsd: 199,
    annualPriceUsd: 159, // billed annually $1,908
    features: [
      '10+ Client Portfolios & Multi-Workspace Rebalance Management',
      'SEBI-Ready ISO Audit-Trail Exports & Client Approval Logs',
      '80 AI Strategy & Copilot Prompts / Day + 10 Active Paper Trading Bots',
      'Deflated Sharpe (DSR) & Overfitting Audit (PBO) — confirms true edge vs luck',
      'Real Institutional TCA Slippage Analysis (Exact STT, fees & spread impact)',
      'Multi-Tenant White-Label Branding (Use your own company logo, name & theme)',
      'Priority Desk Support with Fast Response Time',
    ],
  },
};

export function PaymentTerminal({
  initialPlan = 'pro',
  initialBillingCycle = 'monthly',
  onSuccess,
  isModal = false,
  onClose,
}: PaymentTerminalProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isLoading, refreshTier } = useAuth();
  const { marketRegime } = useApp();
  const queryCurrency = searchParams?.get('currency')?.toUpperCase();
  const checkoutCurrency: 'USD' | 'INR' =
    queryCurrency === 'USD' ? 'USD' : queryCurrency === 'INR' ? 'INR' : marketRegime === 'INDIA' ? 'INR' : 'USD';
  const isUsdCheckout = checkoutCurrency === 'USD';
  const formatPrice = (amount: number) =>
    isUsdCheckout
      ? `$${amount.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 })}`
      : formatINR(amount);

  const [selectedPlanKey, setSelectedPlanKey] = useState<'pro' | 'institutional'>(() =>
    searchParams?.get('plan') === 'institutional' ? 'institutional' : initialPlan
  );
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>(() =>
    searchParams?.get('cycle') === 'annual' || searchParams?.get('billing') === 'annual' ? 'annual' :
      searchParams?.get('cycle') === 'monthly' || searchParams?.get('billing') === 'monthly' ? 'monthly' : initialBillingCycle
  );
  useEffect(() => {
    const queryPlan = searchParams?.get('plan');
    const queryCycle = searchParams?.get('cycle') || searchParams?.get('billing');
    if (queryPlan === 'pro' || queryPlan === 'institutional') setSelectedPlanKey(queryPlan);
    if (queryCycle === 'annual' || queryCycle === 'monthly') setBillingCycle(queryCycle);
  }, [searchParams]);
  const [paymentMethod, setPaymentMethod] = useState<'razorpay' | 'upi' | 'bankwire'>('razorpay');

  // Form Fields
  const [promoCode, setPromoCode] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState<{ code: string; amount: number } | null>(null);
  const [promoError, setPromoError] = useState('');

  // IDFC FIRST Bank Settlement Fields
  const [utrNumber, setUtrNumber] = useState('');
  const [clientGstin, setClientGstin] = useState('');
  const [clientCompany, setClientCompany] = useState('');
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const handleCopyBankField = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  // Error feedback state
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // Processing Animation State
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStep, setProcessingStep] = useState(0);

  // Countdown timer for UPI QR code
  const [qrTimer, setQrTimer] = useState(599); // 10 minutes

  useEffect(() => {
    const timer = setInterval(() => {
      setQrTimer((prev) => (prev > 0 ? prev - 1 : 599));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTimer = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const plan = PLAN_DETAILS[selectedPlanKey];

  // Pricing calculations (IP-geo / currency-aware)
  const rawBase = billingCycle === 'annual'
    ? (isUsdCheckout ? plan.annualPriceUsd * 12 : plan.annualPrice * 12)
    : (isUsdCheckout ? plan.monthlyPriceUsd : plan.monthlyPrice);
  const discountVal = appliedDiscount ? appliedDiscount.amount : 0;
  const baseAfterDiscount = Math.max(0, rawBase - discountVal);
  const gstAmount = isUsdCheckout ? 0 : Number((baseAfterDiscount * 0.18).toFixed(2));
  const totalAmount = Number((baseAfterDiscount + gstAmount).toFixed(2));

  const dynamicOrderId = useMemo(() => {
    return `CRU_${selectedPlanKey.toUpperCase()}_${Date.now().toString().slice(-6)}`;
  }, [selectedPlanKey, totalAmount]);

  const dynamicUpiUri = useMemo(() => {
    const vpa = LEGAL_ENTITY.bankDetails.upiId;
    const name = encodeURIComponent(LEGAL_ENTITY.name);
    const note = encodeURIComponent(`Crucible ${plan.name} License`);
    return `upi://pay?pa=${vpa}&pn=${name}&am=${totalAmount}&cu=INR&tn=${note}&tr=${dynamicOrderId}&mc=5734`;
  }, [plan.name, totalAmount, dynamicOrderId]);

  const qrImageUrl = useMemo(() => {
    return `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data=${encodeURIComponent(dynamicUpiUri)}`;
  }, [dynamicUpiUri]);

  // Promo code validation
  const handleApplyPromo = () => {
    setPromoError('');
    const clean = promoCode.trim().toUpperCase();
    if (!clean) return;

    if (clean === 'ALPHA' || clean === 'CRUCIBLE2026' || clean === 'EARLYACCESS') {
      const discount = Math.round(rawBase * 0.15); // 15% discount
      setAppliedDiscount({ code: clean, amount: discount });
    } else if (clean === 'VIP500') {
      setAppliedDiscount({ code: clean, amount: 500 });
    } else {
      setPromoError('Invalid promo code. Try ALPHA for 15% off.');
    }
  };

  const completePaymentSuccess = async (
    paymentId: string,
    orderId: string,
    licenseKey: string,
    invoiceNum: string,
    extra?: { clientGstin?: string; clientCompany?: string; utrNumber?: string }
  ) => {
    const timestamp = new Date().toISOString();
    const userEmail = user?.email || 'trader@cruciblealgo.com';

    const successData: PaymentSuccessDetails = {
      planKey: selectedPlanKey,
      planName: plan.name,
      billingCycle,
      baseAmount: rawBase,
      gstAmount,
      discountAmount: discountVal,
      totalAmount,
      paymentMethod:
        paymentMethod === 'razorpay'
          ? 'Razorpay Checkout (UPI / Card / Netbanking)'
          : paymentMethod === 'bankwire'
          ? `Direct Bank Wire (UTR: ${extra?.utrNumber || utrNumber || 'Verified'})`
          : `Instant UPI (VPA: ${LEGAL_ENTITY.bankDetails.upiId} • UTR: ${extra?.utrNumber || utrNumber || 'Verified'})`,
      paymentId,
      orderId,
      invoiceNumber: invoiceNum,
      licenseKey,
      timestamp,
      userEmail,
      clientGstin: extra?.clientGstin || (clientGstin ? clientGstin.trim().toUpperCase() : undefined),
      clientCompany: extra?.clientCompany || (clientCompany ? clientCompany.trim() : undefined),
      utrNumber: extra?.utrNumber || (utrNumber ? utrNumber.trim().toUpperCase() : undefined),
    };

    try {
      sessionStorage.removeItem('crucible_pending_checkout_order');
    } catch {}

    try {
      localStorage.setItem('crucible_last_payment', JSON.stringify(successData));
      localStorage.setItem('crucible_active_license', licenseKey);
      localStorage.setItem('crucible_active_plan', selectedPlanKey);
    } catch {}

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('crucible-tier-updated', { detail: { tier: selectedPlanKey } })
      );
    }

    if (refreshTier) {
      try {
        await refreshTier();
      } catch {}
    }

    setIsProcessing(false);

    if (onSuccess) {
      onSuccess(successData);
    } else {
      router.push(`/checkout/success?plan=${selectedPlanKey}&ref=${paymentId}`);
    }
  };

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && (window as any).Razorpay) {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  // Recover gracefully if a phone call or external UPI app interrupts Razorpay mid-checkout.
  useEffect(() => {
    if (!isProcessing || paymentMethod !== 'razorpay') return;
    let recoveryTimer: ReturnType<typeof setTimeout> | null = null;

    const handleReturnToCheckout = () => {
      if (document.visibilityState === 'hidden') return;
      if (recoveryTimer) clearTimeout(recoveryTimer);
      recoveryTimer = setTimeout(() => {
        const hasActiveRazorpayModal = Boolean(document.querySelector('.razorpay-container'));
        if (!hasActiveRazorpayModal) {
          setIsProcessing((currentlyProcessing) => {
            if (currentlyProcessing) {
              setErrorMessage(
                'Checkout was interrupted while switching apps or taking a call. If you were not charged, tap Pay again to resume.'
              );
            }
            return false;
          });
        }
      }, 1500);
    };

    document.addEventListener('visibilitychange', handleReturnToCheckout);
    window.addEventListener('pageshow', handleReturnToCheckout);
    return () => {
      if (recoveryTimer) clearTimeout(recoveryTimer);
      document.removeEventListener('visibilitychange', handleReturnToCheckout);
      window.removeEventListener('pageshow', handleReturnToCheckout);
    };
  }, [isProcessing, paymentMethod]);

  const handleRazorpayCheckout = async () => {
    setErrorMessage(null);
    if (isLoading) return;
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }

    setIsProcessing(true);
    setProcessingStep(0);

    try {
      const orderRes = await fetch('/api/billing/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan: selectedPlanKey,
          billing_cycle: billingCycle,
          currency: checkoutCurrency,
          promo_code: appliedDiscount?.code,
          discount_amount: discountVal,
          gateway: 'razorpay',
        }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData.success || !orderData.razorpay_order_id) {
        setIsProcessing(false);
        setErrorMessage(orderData.error || 'Failed to initialize Razorpay order.');
        return;
      }

      try {
        sessionStorage.setItem(
          'crucible_pending_checkout_order',
          JSON.stringify({
            orderId: orderData.razorpay_order_id,
            planKey: selectedPlanKey,
            billingCycle,
            totalAmount,
            createdAt: Date.now(),
          })
        );
      } catch {}

      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded) {
        setIsProcessing(false);
        setErrorMessage('Failed to load Razorpay Checkout SDK. Please check your connection and try again.');
        return;
      }

      const RazorpayCtor = (window as any).Razorpay;
      const rzp = new RazorpayCtor({
        key: orderData.razorpay_key_id || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
        amount: orderData.amount_paise,
        currency: orderData.currency || 'INR',
        name: LEGAL_ENTITY.name || 'Crucible Algo',
        description: `${plan.name} (${billingCycle})`,
        order_id: orderData.razorpay_order_id,
        prefill: {
          email: user.email || '',
        },
        theme: {
          color: '#10b981',
        },
        modal: {
          ondismiss: () => {
            try { sessionStorage.removeItem('crucible_pending_checkout_order'); } catch {}
            setIsProcessing(false);
          },
        },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          setProcessingStep(2);
          try {
            const verifyRes = await fetch('/api/billing/verify-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                payment_method: 'Razorpay Checkout (UPI / Card / Netbanking)',
                plan_key: selectedPlanKey,
                plan_name: plan.name,
                amount_inr: totalAmount,
                billing_cycle: billingCycle,
                client_gstin: clientGstin ? clientGstin.trim().toUpperCase() : undefined,
                client_company: clientCompany ? clientCompany.trim() : undefined,
              }),
            });
            const verifyData = await verifyRes.json();
            if (verifyRes.ok && verifyData.success) {
              setProcessingStep(3);
              await completePaymentSuccess(
                response.razorpay_payment_id,
                response.razorpay_order_id,
                verifyData.license_key || `CRUCIBLE-${selectedPlanKey.toUpperCase()}-2026`,
                verifyData.invoice_number || `INV-2026-${Math.floor(1000 + Math.random() * 9000)}`,
                {
                  clientGstin: clientGstin ? clientGstin.trim().toUpperCase() : undefined,
                  clientCompany: clientCompany ? clientCompany.trim() : undefined,
                }
              );
            } else {
              setIsProcessing(false);
              setErrorMessage(verifyData.error || 'Razorpay signature verification failed.');
            }
          } catch (err: any) {
            setIsProcessing(false);
            setErrorMessage(err.message || 'Network error verifying Razorpay payment.');
          }
        },
      });

      rzp.on('payment.failed', (resp: any) => {
        try { sessionStorage.removeItem('crucible_pending_checkout_order'); } catch {}
        setIsProcessing(false);
        setErrorMessage(resp?.error?.description || 'Payment failed in Razorpay Checkout.');
      });

      rzp.open();
    } catch (err: any) {
      setIsProcessing(false);
      setErrorMessage(err.message || 'Could not start Razorpay Checkout.');
    }
  };

  // Execute Direct IDFC FIRST Bank Settlement or Razorpay Checkout
  const handleExecutePayment = async () => {
    if (paymentMethod === 'razorpay') {
      await handleRazorpayCheckout();
      return;
    }

    setErrorMessage(null);

    if (isLoading) return;

    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }

    const finalUtr = utrNumber.trim().toUpperCase();

    if (!finalUtr || finalUtr.length < 10) {
      setErrorMessage(
        paymentMethod === 'upi'
          ? 'Please enter the authentic 12-digit UPI Transaction ID / UTR from your UPI payment receipt (e.g. 426890123456).'
          : 'Please enter the authentic 12-to-16 digit Bank UTR / Reference number from your IMPS/NEFT transfer receipt.'
      );
      return;
    }

    setIsProcessing(true);
    setProcessingStep(0);

    const steps = [
      'Connecting to Secure Banking Settlement Switch...',
      'Verifying 12-Digit UTR with NPCI / IMPS Settlement Ledger...',
      'Minting Deterministic Quant Terminal License Token...',
      selectedPlanKey === 'institutional'
        ? 'Provisioning 80 Daily AI Builder Prompts & 5 Live Execution Nodes...'
        : 'Provisioning 30 Daily AI Builder Prompts & 1 Live Execution Node...',
    ];

    for (let i = 0; i < steps.length; i++) {
      setProcessingStep(i);
      await new Promise((r) => setTimeout(r, 450));
    }

    const randomHex = Math.random().toString(16).substring(2, 10).toUpperCase();
    const paymentId = `pay_${finalUtr || randomHex}`;
    const orderId = dynamicOrderId;
    const invoiceNum = `INV-2026-09-${Math.floor(1000 + Math.random() * 9000)}`;
    const licenseKey = `CRUCIBLE-${selectedPlanKey.toUpperCase()}-2026-${randomHex}`;

    try {
      const verifyRes = await fetch('/api/billing/verify-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          utr_number: finalUtr,
          payment_id: paymentId,
          reference_id: orderId,
          payment_method: paymentMethod === 'upi'
            ? `Direct UPI (0% Fee • UTR: ${finalUtr})`
            : `Direct Bank Wire (0% Fee • UTR: ${finalUtr})`,
          plan_key: selectedPlanKey,
          plan_name: plan.name,
          amount_inr: totalAmount,
          billing_cycle: billingCycle,
          client_gstin: clientGstin ? clientGstin.trim().toUpperCase() : undefined,
          client_company: clientCompany ? clientCompany.trim() : undefined,
        }),
      });

      const verifyData = await verifyRes.json();
      if (verifyRes.ok && verifyData.success) {
        await completePaymentSuccess(
          paymentId,
          orderId,
          verifyData.license_key || licenseKey,
          verifyData.invoice_number || invoiceNum,
          {
            clientGstin: clientGstin ? clientGstin.trim().toUpperCase() : undefined,
            clientCompany: clientCompany ? clientCompany.trim() : undefined,
            utrNumber: finalUtr,
          }
        );
      } else {
        setIsProcessing(false);
        setErrorMessage(
          verifyData.error ||
          'Payment verification failed. Please verify the 12-digit UTR from your bank or UPI transaction receipt.'
        );
      }
    } catch (e: any) {
      console.error('[IDFC Verification Error]:', e);
      setIsProcessing(false);
      setErrorMessage(
        e.message ||
        'Network error communicating with settlement verification server. Please retry in a moment.'
      );
    }
  };

  const authRedirectParams = new URLSearchParams(searchParams?.toString() || '');
  authRedirectParams.set('plan', selectedPlanKey);
  authRedirectParams.set('cycle', billingCycle);
  if (isModal) authRedirectParams.set('checkout', '1');
  const authRedirectQuery = authRedirectParams.toString();
  const authRedirectTo = `/checkout${authRedirectQuery ? `?${authRedirectQuery}` : ''}`;

  return (
    <div className="w-full max-w-5xl mx-auto rounded-3xl border border-[var(--qp-border)] bg-[var(--qp-surface)] shadow-2xl overflow-hidden font-sans select-none animate-in fade-in zoom-in-95 duration-200">
      {/* 🚀 Terminal Top Bar */}
      <div className="px-6 py-4 border-b border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <CrucibleLogo href="/dashboard" size="xs" />
          <div className="h-4 w-px bg-[var(--qp-border)] hidden sm:block" />
          <div className="flex items-center gap-1.5 text-xs font-sans text-[var(--qp-text-muted)]">
            <Lock className="w-3.5 h-3.5 text-emerald-400" />
            <span className="font-semibold text-[var(--qp-text)]">Direct Settlement Infrastructure</span>
            <span className="hidden md:inline">• 0% Gateway Fees</span>
          </div>
        </div>

        {/* Modal Close Button */}
        <div className="flex items-center gap-2.5">

          {isModal && onClose && (
            <button
              onClick={onClose}
              className="p-1.5 text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] rounded-lg hover:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* ⚡ Fast 1-Step Processing Modal Overlay */}
      {isProcessing && (
        <div className="p-12 text-center flex flex-col items-center justify-center space-y-6 min-h-[460px] bg-[var(--qp-surface)]/95 backdrop-blur-xl">
          <div className="relative">
            <div className="w-20 h-20 rounded-full border-4 border-[var(--qp-border)] border-t-[var(--qp-text)] animate-spin flex items-center justify-center" />
            <div className="absolute inset-0 flex items-center justify-center text-[var(--qp-text-muted)]">
              <Zap className="w-8 h-8" />
            </div>
          </div>

          <div className="space-y-2 max-w-md">
            <h3 className="text-lg font-bold text-[var(--qp-text)] font-sans">
              Authorizing Direct Settlement &amp; Provisioning Terminal
            </h3>
            <p className="text-xs text-[var(--qp-text-muted)]">
              {processingStep === 0 && 'Connecting to Secure Banking Settlement Switch...'}
              {processingStep === 1 && 'Verifying 12-Digit UTR with NPCI / IMPS Settlement Ledger...'}
              {processingStep === 2 && 'Minting Deterministic Quant Terminal License Token...'}
              {processingStep === 3 && (selectedPlanKey === 'institutional'
                ? 'Provisioning 80 Daily AI Builder Prompts & 5 Live Execution Nodes...'
                : 'Provisioning 30 Daily AI Builder Prompts & 1 Live Execution Node...')}
            </p>
          </div>

          <div className="w-64 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-[var(--qp-text)] transition-all duration-300"
              style={{ width: `${((processingStep + 1) / 4) * 100}%` }}
            />
          </div>
        </div>
      )}

      {/* 💳 Main 1-Step Payment Split View */}
      {!isProcessing && (
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--qp-border)]">
          {/* LEFT: Plan Summary & Perks (5 cols) */}
          <div className="lg:col-span-5 p-6 sm:p-8 bg-[var(--qp-bg-secondary)]/40 flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              {/* Plan Switcher Pills */}
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <button
                  type="button"
                  onClick={() => setSelectedPlanKey('pro')}
                  className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold font-sans transition-all cursor-pointer ${
                    selectedPlanKey === 'pro'
                      ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium'
                      : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                  }`}
                >
                  Pro Trader
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPlanKey('institutional')}
                  className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold font-sans transition-all cursor-pointer ${
                    selectedPlanKey === 'institutional'
                      ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium'
                      : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                  }`}
                >
                  Institutional Desk
                </button>
              </div>

              {/* Billing Cycle Toggle */}
              <div className="flex items-center justify-between p-3 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="flex flex-col">
                  <span className="text-xs font-bold text-[var(--qp-text)]">Billing Cycle</span>
                  <span className="text-[10px] text-[var(--qp-text-muted)]">
                    {billingCycle === 'annual' ? 'Billed annually (Save 20%)' : 'Billed monthly, cancel anytime'}
                  </span>
                </div>
                <div className="flex items-center gap-1 bg-[var(--qp-bg-secondary)] p-1 rounded-xl border border-[var(--qp-border)]">
                  <button
                    type="button"
                    onClick={() => setBillingCycle('monthly')}
                    className={`px-2.5 py-1 text-[11px] font-sans font-medium rounded-lg transition-all cursor-pointer ${
                      billingCycle === 'monthly'
                        ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-xs font-semibold'
                        : 'text-[var(--qp-text-muted)]'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingCycle('annual')}
                    className={`px-2.5 py-1 text-[11px] font-sans font-medium rounded-lg transition-all cursor-pointer relative ${
                      billingCycle === 'annual'
                        ? 'bg-emerald-500 text-black shadow-xs font-bold'
                        : 'text-[var(--qp-text-muted)]'
                    }`}
                  >
                    Annual (-20%)
                  </button>
                </div>
              </div>

              {/* Plan Title & Perks */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-extrabold text-[var(--qp-text)] font-sans">{plan.name}</h2>
                  <span className="text-[9px] font-medium text-[var(--qp-text-dim)]">
                    Active
                  </span>
                </div>
                <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">{plan.tagline}</p>

                {/* Checklist */}
                <div className="space-y-2 pt-2">
                  {plan.features.map((feat, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs text-[var(--qp-text)]">
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span className="leading-tight">{feat}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Itemized Total Card */}
            <div className="p-4 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2.5">
              <div className="flex justify-between text-xs text-[var(--qp-text-muted)]">
                <span>Base Subscription</span>
                <span className="font-sans text-[var(--qp-text)]">{formatPrice(rawBase)}</span>
              </div>

              {appliedDiscount && (
                <div className="flex justify-between text-xs text-emerald-400 font-medium">
                  <span>Discount ({appliedDiscount.code})</span>
                  <span className="font-sans">-{formatPrice(appliedDiscount.amount)}</span>
                </div>
              )}

              {!isUsdCheckout && (
                <div className="flex justify-between text-xs text-[var(--qp-text-muted)]">
                  <span className="flex items-center gap-1">
                    GST (18% SAC {LEGAL_ENTITY.sacCode})
                    <span title={LEGAL_ENTITY.sacDescription} className="cursor-help text-[10px]">ℹ️</span>
                  </span>
                  <span className="font-sans text-[var(--qp-text)]">{formatPrice(gstAmount)}</span>
                </div>
              )}

              <div className="flex justify-between text-xs text-emerald-400 font-sans">
                <span>Gateway Surcharge</span>
                <span className="font-bold">{isUsdCheckout ? '$0.00' : '₹0.00'} (0% Fee)</span>
              </div>

              <div className="pt-2 border-t border-[var(--qp-border)] flex justify-between items-baseline">
                <span className="text-sm font-bold text-[var(--qp-text)]">Total Payable</span>
                <div className="text-right">
                  <span className="text-xl font-extrabold text-[var(--qp-text)] font-sans">{formatPrice(totalAmount)}</span>
                  <span className="block text-[10px] text-[var(--qp-text-muted)] font-sans">
                    {billingCycle === 'annual' ? 'One-time annual charge' : 'Monthly subscription • Direct settlement'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: IDFC FIRST Bank Payment Switcher (7 cols) */}
          <div className="lg:col-span-7 p-6 sm:p-8 space-y-6 flex flex-col justify-between">
            <div className="space-y-5">
              {/* Payment Method Tabs */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-[var(--qp-text)] font-sans">
                    Select Direct Settlement Mode
                  </label>
                  <span className="text-[10px] font-sans text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 font-bold">
                    Zero Gateway Surcharge
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {/* Razorpay */}
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('razorpay')}
                    className={`flex flex-col items-center justify-center p-3.5 rounded-2xl border transition-all cursor-pointer ${
                      paymentMethod === 'razorpay'
                        ? 'border-[var(--qp-text)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text)]'
                        : 'border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/50 text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    <CreditCard className="w-5 h-5 mb-1 text-emerald-400" />
                    <span className="text-xs font-bold font-sans">Razorpay Checkout</span>
                    <span className="text-[9px] text-[var(--qp-text-muted)]">UPI · Cards · Netbanking</span>
                  </button>

                  {/* UPI */}
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('upi')}
                    className={`flex flex-col items-center justify-center p-3.5 rounded-2xl border transition-all cursor-pointer ${
                      paymentMethod === 'upi'
                        ? 'border-[var(--qp-text)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text)]'
                        : 'border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/50 text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    <QrCode className="w-5 h-5 mb-1 text-[var(--qp-text)]" />
                    <span className="text-xs font-bold font-sans">Instant UPI (0% Fee)</span>
                    <span className="text-[9px] text-[var(--qp-text-muted)]">Dynamic QR · GPay · PhonePe · Paytm</span>
                  </button>

                  {/* Bank Wire */}
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('bankwire')}
                    className={`flex flex-col items-center justify-center p-3.5 rounded-2xl border transition-all cursor-pointer ${
                      paymentMethod === 'bankwire'
                        ? 'border-[var(--qp-text)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text)]'
                        : 'border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/50 text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    <Building2 className="w-5 h-5 mb-1" />
                    <span className="text-xs font-bold font-sans">Corporate Bank Wire (0% Fee)</span>
                    <span className="text-[9px] text-[var(--qp-text-muted)]">IMPS · NEFT · RTGS · ITC Claim</span>
                  </button>
                </div>
              </div>

              {/* METHOD 0: Razorpay Checkout */}
              {paymentMethod === 'razorpay' && (
                <div className="p-4 sm:p-5 rounded-2xl bg-[var(--qp-bg-secondary)]/50 border border-emerald-500/30 space-y-4 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between pb-3 border-b border-[var(--qp-border)]">
                    <div className="flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-emerald-400" />
                      <span className="text-xs font-bold text-[var(--qp-text)] font-sans">Instant Razorpay Gateway</span>
                    </div>
                    <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold">
                      Instant Activation
                    </span>
                  </div>

                  <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                    Pay securely with <strong className="text-[var(--qp-text)]">UPI, Credit/Debit Cards, Netbanking, or Wallets</strong> via Razorpay. Your terminal license activates immediately upon payment confirmation.
                  </p>

                  <div className="flex flex-wrap gap-1.5">
                    {['UPI / QR', 'Visa / Mastercard / RuPay', 'Netbanking', 'Wallets'].map((method) => (
                      <span
                        key={method}
                        className="px-2.5 py-1 rounded-md bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[10px] text-[var(--qp-text-muted)] font-sans"
                      >
                        {method}
                      </span>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[var(--qp-border)]">
                    <div>
                      <label className="text-[10px] font-sans text-[var(--qp-text-muted)] block mb-1">
                        Company Name (Optional for Tax Invoice)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Alpha Quant Capital LLP"
                        value={clientCompany}
                        onChange={(e) => setClientCompany(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-xs text-[var(--qp-text)] placeholder-[var(--qp-text-dim)] focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-sans text-[var(--qp-text-muted)] block mb-1">
                        Client GSTIN (To Claim 18% Input Tax Credit)
                      </label>
                      <input
                        type="text"
                        placeholder="27AABCP1234D1Z5"
                        maxLength={15}
                        value={clientGstin}
                        onChange={(e) => setClientGstin(e.target.value.toUpperCase())}
                        className="w-full px-3 py-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-xs font-sans text-[var(--qp-text)] placeholder-[var(--qp-text-dim)] focus:outline-none focus:border-emerald-400 uppercase"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* METHOD 1: IDFC Instant UPI Form */}
              {paymentMethod === 'upi' && (
                <div className="p-4 sm:p-5 rounded-2xl bg-[var(--qp-bg-secondary)]/50 border border-zinc-700/60 space-y-4 animate-in fade-in duration-150">
                  <div className="flex flex-col sm:flex-row items-center gap-5">
                    {/* Dynamic High-Res QR Code */}
                    <div className="p-3 rounded-2xl bg-white text-black shadow-lg shrink-0 flex flex-col items-center">
                      <img
                        src={qrImageUrl}
                        alt="Instant UPI QR Code"
                        className="w-32 h-32 rounded-lg"
                      />
                      <div className="text-[9px] font-sans font-bold text-zinc-800 mt-1.5 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-rose-500 animate-spin" />
                        <span>Valid for {formatTimer(qrTimer)}</span>
                      </div>
                    </div>

                    {/* QR Instructions & Deep Link */}
                    <div className="flex-1 space-y-2.5 text-left">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--qp-text)]">
                        <Smartphone className="w-4 h-4 text-[var(--qp-text)]" />
                        <span>Scan &amp; Pay with Any UPI App</span>
                      </div>
                      <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed">
                        Scan using Google Pay, PhonePe, Paytm, CRED, or BHIM. Pre-filled with exact amount <strong className="text-[var(--qp-text)]">{formatINR(totalAmount)}</strong> for instant settlement to our corporate account.
                      </p>

                      <div className="pt-1 flex flex-wrap gap-2">
                        <a
                          href={dynamicUpiUri}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800/50 hover:bg-zinc-200 text-zinc-900/25 border border-zinc-700/40 text-[var(--qp-text)] text-xs font-bold font-sans transition-colors cursor-pointer"
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                          <span>Open in UPI App (Mobile / Desktop)</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>

                      {/* App Pills */}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {['Google Pay', 'PhonePe', 'Paytm', 'CRED', 'BHIM', 'Amazon Pay'].map((app) => (
                          <span
                            key={app}
                            className="px-2 py-0.5 rounded-md bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[9.5px] text-[var(--qp-text-muted)] font-sans"
                          >
                            {app}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Copyable UPI VPA Box */}
                  <div className="pt-2 border-t border-[var(--qp-border)] space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-sans text-[var(--qp-text-muted)]">
                      <span>Or pay manually to our Corporate UPI ID:</span>
                      <span className="text-emerald-400 font-bold">Zero Gateway Fees</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-between text-xs font-sans">
                        <div>
                          <span className="text-[9px] text-[var(--qp-text-muted)] block uppercase">Official UPI ID (VPA)</span>
                          <span className="font-bold text-[var(--qp-text)]">{LEGAL_ENTITY.bankDetails.upiId}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyBankField(LEGAL_ENTITY.bankDetails.upiId, 'upi')}
                          className="text-zinc-400 hover:text-[var(--qp-text)] p-1 cursor-pointer"
                          title="Copy UPI ID"
                        >
                          {copiedField === 'upi' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>

                      <div className="p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-between text-xs font-sans">
                        <div>
                          <span className="text-[9px] text-[var(--qp-text-muted)] block uppercase">Exact Payable Amount</span>
                          <span className="font-bold text-white">{formatINR(totalAmount)}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyBankField(String(totalAmount), 'amount')}
                          className="text-zinc-400 hover:text-[var(--qp-text)] p-1 cursor-pointer"
                          title="Copy Amount"
                        >
                          {copiedField === 'amount' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 12-digit UTR Input */}
                  <div className="pt-2 border-t border-[var(--qp-border)] space-y-1.5">
                    <label className="text-[11px] font-sans text-[var(--qp-text)] block font-bold">
                      12-Digit UPI Reference / UTR Number <span className="text-rose-400">*</span>
                    </label>

                    <input
                      type="text"
                      placeholder="e.g. 426890123456 or IDFB26090123"
                      value={utrNumber}
                      onChange={(e) => setUtrNumber(e.target.value.toUpperCase())}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--qp-surface)] border border-zinc-700/40 text-xs font-sans text-[var(--qp-text)] placeholder-[var(--qp-text-dim)] focus:outline-none focus:border-zinc-600 uppercase tracking-wider"
                    />
                    <p className="text-[10px] text-[var(--qp-text-muted)] font-sans">
                      Once payment is authorized in your UPI app, copy the 12-digit UPI Transaction ID / UTR and paste it here to authenticate.
                    </p>
                  </div>
                </div>
              )}

              {/* METHOD 2: IDFC Corporate Bank Wire Form */}
              {paymentMethod === 'bankwire' && (
                <div className="p-4 sm:p-5 rounded-2xl bg-[var(--qp-bg-secondary)]/70 border border-emerald-500/30 space-y-4 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between pb-3 border-b border-[var(--qp-border)]">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-emerald-400" />
                      <span className="text-xs font-bold text-white font-sans">Direct Corporate Bank Wire</span>
                    </div>
                    <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold">
                      Zero Gateway Fees • 18% ITC
                    </span>
                  </div>

                  {/* Bank Account Details Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-sans">
                    <div className="p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-between">
                      <div>
                        <span className="text-[10px] text-[var(--qp-text-muted)] block uppercase">Beneficiary Name</span>
                        <span className="font-bold text-zinc-100">{LEGAL_ENTITY.bankDetails.accountName}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyBankField(LEGAL_ENTITY.bankDetails.accountName, 'name')}
                        className="text-zinc-400 hover:text-emerald-400 p-1 cursor-pointer"
                        title="Copy Beneficiary Name"
                      >
                        {copiedField === 'name' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-between">
                      <div>
                        <span className="text-[10px] text-[var(--qp-text-muted)] block uppercase">Bank &amp; Branch</span>
                        <span className="font-bold text-zinc-100">{LEGAL_ENTITY.bankDetails.bankName}</span>
                        <span className="text-[10.5px] text-zinc-400 block">{LEGAL_ENTITY.bankDetails.branch}</span>
                      </div>
                      <span className="text-[10px] text-emerald-400/90 font-sans bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">{LEGAL_ENTITY.bankDetails.accountType}</span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[var(--qp-surface)] border border-emerald-500/40 flex items-center justify-between">
                      <div>
                        <span className="text-[10px] text-emerald-400/80 block uppercase">Account Number</span>
                        <span className="font-bold text-white tracking-wider">{LEGAL_ENTITY.bankDetails.accountNumber}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyBankField(LEGAL_ENTITY.bankDetails.accountNumber, 'acc')}
                        className="text-zinc-400 hover:text-emerald-400 p-1 cursor-pointer"
                        title="Copy Account Number"
                      >
                        {copiedField === 'acc' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[var(--qp-surface)] border border-emerald-500/40 flex items-center justify-between">
                      <div>
                        <span className="text-[10px] text-emerald-400/80 block uppercase">IFSC Code</span>
                        <span className="font-bold text-white tracking-wider">{LEGAL_ENTITY.bankDetails.ifscCode}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyBankField(LEGAL_ENTITY.bankDetails.ifscCode, 'ifsc')}
                        className="text-zinc-400 hover:text-emerald-400 p-1 cursor-pointer"
                        title="Copy IFSC"
                      >
                        {copiedField === 'ifsc' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* UTR Reference + Client GSTIN Inputs */}
                  <div className="space-y-2.5 pt-2 border-t border-[var(--qp-border)]">
                    <div>
                      <label className="text-[11px] font-sans text-zinc-300 block mb-1">
                        Bank Transaction Reference / UTR Number <span className="text-rose-400">*</span>
                      </label>

                      <input
                        type="text"
                        placeholder="e.g. IDFB240988421098 or UTR123456789"
                        value={utrNumber}
                        onChange={(e) => setUtrNumber(e.target.value.toUpperCase())}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--qp-surface)] border border-emerald-500/40 text-xs font-sans text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400 uppercase"
                      />
                      <p className="text-[10px] text-zinc-400 mt-1 font-sans">
                        Transfer {formatINR(totalAmount)} to our corporate bank account via Netbanking/Mobile Banking, then paste the UTR number here.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[10px] font-sans text-zinc-400 block mb-1">
                          Company Name (Optional for Tax Invoice)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Alpha Quant Capital LLP"
                          value={clientCompany}
                          onChange={(e) => setClientCompany(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-emerald-400"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-sans text-zinc-400 block mb-1">
                          Client GSTIN (To Claim 18% Input Tax Credit)
                        </label>
                        <input
                          type="text"
                          placeholder="27AABCP1234D1Z5"
                          maxLength={15}
                          value={clientGstin}
                          onChange={(e) => setClientGstin(e.target.value.toUpperCase())}
                          className="w-full px-3 py-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-xs font-sans text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-emerald-400 uppercase"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Promo Code Input Field */}
              <div className="pt-1">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Tag className="w-3.5 h-3.5 text-[var(--qp-text-dim)] absolute left-3 top-3" />
                    <input
                      type="text"
                      placeholder="Promo code (e.g. ALPHA)"
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-xs text-[var(--qp-text)] font-sans placeholder-[var(--qp-text-dim)] focus:outline-none focus:border-zinc-600 uppercase"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyPromo}
                    className="px-4 py-2 rounded-xl bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-semibold text-[var(--qp-text)] transition-colors cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
                {promoError && <p className="text-[11px] text-rose-400 mt-1 font-sans">{promoError}</p>}
                {appliedDiscount && (
                  <p className="text-[11px] text-emerald-400 mt-1 font-sans flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    Code {appliedDiscount.code} applied! Saved {formatINR(appliedDiscount.amount)}.
                  </p>
                )}
              </div>
            </div>

            {/* 1-Click Primary Action CTA */}
            <div className="space-y-3 pt-4 border-t border-[var(--qp-border)]">
              {errorMessage && (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-sans flex items-center gap-2.5 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleExecutePayment}
                className="w-full py-3.5 px-6 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-sm font-sans transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-white shrink-0" />
                <span>
                  {paymentMethod === 'razorpay'
                    ? `Pay ${formatPrice(totalAmount)} with Razorpay`
                    : paymentMethod === 'bankwire'
                    ? `Submit Bank UTR & Activate License (${formatPrice(totalAmount)})`
                    : `Submit UPI UTR & Activate Terminal (${formatPrice(totalAmount)})`}
                </span>
                <ArrowRight className="w-4 h-4 text-white shrink-0" />
              </button>

              <div className="flex flex-wrap items-center justify-center gap-3 text-[10.5px] text-[var(--qp-text-muted)] font-sans">
                <span className="flex items-center gap-1">
                  <Lock className="w-3 h-3 text-emerald-400" />
                  Direct Settlement
                </span>
                <span>•</span>
                <span>0% Gateway Fee</span>
                <span>•</span>
                <span>Instant License Token Minting</span>
                <span>•</span>
                <span>GST Tax Invoice Included</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Auth Modal for unauthenticated subscription activations */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        initialMode="signup"
        title="Create Account to Activate Plan"
        subtitle="Create your free account or sign in to bind this institutional license to your terminal."
        redirectTo={authRedirectTo}
        navigateOnSuccess={!isModal}
        onSuccess={() => {
          setIsAuthModalOpen(false);
          router.refresh();
        }}

      />
    </div>
  );
}

export default PaymentTerminal;
