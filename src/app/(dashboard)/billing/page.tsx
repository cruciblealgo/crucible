'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PaymentTerminal } from '@/components/billing/PaymentTerminal';
import {
  Check,
  ShieldCheck,
  Sparkles,
  Zap,
  ArrowRight,
  ExternalLink,
  CreditCard,
  Receipt,
  AlertCircle,
  Clock,
  Loader2,
  RefreshCw,
  XCircle,
  CheckCircle2,
  Layers,
  Building2,
  Lock,
  ChevronRight,
  BookOpen,
} from 'lucide-react';
import { UserManualModal } from '@/components/manual/UserManualModal';
import { formatINR } from '@/lib/utils';
import { PaymentStatusModal, PaymentStatusType } from '@/components/billing/PaymentStatusModal';
import { CancelSubscriptionModal } from '@/components/billing/CancelSubscriptionModal';
import { DowngradeConfirmationModal } from '@/components/billing/DowngradeConfirmationModal';
import { useApp } from '@/context/AppContext';
import { CountryFlag } from '@/components/ui/CountryFlag';

interface PlanDetail {
  id: string;
  name: string;
  key: string;
  price: number;
  priceINR: number;
  priceUSD: number;
  strikeINR: number;
  strikeUSD: number;
  badge?: string;
  badgeUSD?: string;
  description: string;
  prompts: string;
  brokers: string;
  algos: string;
  featuresINR: string[];
  featuresUSD: string[];
}

const PLANS: PlanDetail[] = [
  {
    id: 'starter',
    name: 'Starter',
    key: 'starter',
    price: 0,
    priceINR: 0,
    priceUSD: 0,
    strikeINR: 0,
    strikeUSD: 0,
    description: 'Connect 1 broker, run unlimited live manual rebalances on 1 portfolio, and test strategies with real friction costs — free forever.',
    prompts: '5 / day',
    brokers: '1 Broker',
    algos: '1 Live Portfolio + 1 Paper Bot',
    featuresINR: [
      '✅ 1 Live Portfolio (up to 10 symbols) with Unlimited Manual Rebalances',
      '✅ 1 Connected Broker Account (Zerodha Kite Basket or Alpaca)',
      '✅ Upfront STT, GST, Brokerage & NSE Freeze-Limit Slicing Preview',
      '✅ 5 AI Strategy & Copilot Prompts / Day — Compile rules into White-Box IR',
      '✅ Crucible Survival Grade on every backtest — overfit & lookahead audit',
      '✅ 1 Active Live Paper Forward-Test Bot (5-day forward window)',
      '🔒 Multi-Broker (India + US), Auto Drift Sentinel & Tax-Aware Rebalancing (Pro)',
      '🔒 Source Code Export Locked (Python & Pine Script reserved for Pro)',
    ],
    featuresUSD: [
      '✅ 1 Live Portfolio (up to 10 symbols) with Unlimited Manual Rebalances',
      '✅ 1 Connected Broker Account (Alpaca BYOB or Zerodha)',
      '✅ Upfront Slippage, Fee & Pre-Trade Buying Power Guardrails',
      '✅ 5 AI Strategy & Copilot Prompts / Day — Compile rules into White-Box IR',
      '✅ Crucible Survival Grade on every backtest — overfit & lookahead audit',
      '✅ 1 Active Live Paper Forward-Test Bot (5-day forward window)',
      '🔒 Multi-Broker (US + India), Auto-Close Rebalance & Tax-Lock (Pro)',
      '🔒 Source Code Export Locked (Python & Pine Script reserved for Pro)',
    ],
  },
  {
    id: 'pro',
    name: 'Pro Trader',
    key: 'pro',
    price: 999,
    priceINR: 999,
    priceUSD: 19,
    strikeINR: 2999,
    strikeUSD: 49,
    badge: '66% OFF LAUNCH OFFER',
    badgeUSD: '61% OFF LAUNCH OFFER',
    description: 'Multi-portfolio automated drift rebalancing, tax-aware execution, and full code ownership.',
    prompts: '30 / day',
    brokers: 'Up to 3 Brokers',
    algos: '5 Live Portfolios + 3 Paper Bots',
    featuresINR: [
      '5 Live Portfolios with Unlimited Symbols & Multi-Broker Routing (India + US)',
      'Automated Drift Sentinel — scheduled drift checks & 1-click approval alerts',
      'STCG Tax-Lock & Existing-Holdings Overlap Guard (Personalized Basket)',
      '30 AI Strategy & Copilot Prompts / Day + 3 Active Paper Trading Bots',
      'Full Python & Pine Script Source Export (Own & run your code anywhere)',
      '3-Year Tick Backtests + Monte Carlo + Full TCA Slippage Breakdown',
      'Instant Telegram & WhatsApp Alerts + 1-Click Emergency Kill-Switch',
    ],
    featuresUSD: [
      '5 Live Portfolios with Unlimited Symbols & Multi-Broker Routing (US + India)',
      'Automated Daily-Close Rebalancing on Alpaca BYOB + Drift Sentinel',
      'Tax-Aware Rebalancing & Existing-Holdings Overlap Guard',
      '30 AI Strategy & Copilot Prompts / Day + 3 Active Paper Trading Bots',
      'Full Python & Pine Script Source Export (Own & run your code anywhere)',
      '3-Year Backtests + Monte Carlo + FINRA PDT Account Safeguards',
      '1-Click Emergency Kill-Switch & Audit Trail',
    ],
  },
  {
    id: 'institutional',
    name: 'Advisor & Desk',
    key: 'institutional',
    price: 4999,
    priceINR: 4999,
    priceUSD: 79,
    strikeINR: 9999,
    strikeUSD: 199,
    badge: 'DESK GRADE',
    badgeUSD: 'ADVISOR GRADE',
    description: 'For SEBI RIAs, wealth advisors, and quant desks managing multiple client portfolios.',
    prompts: '80 / day',
    brokers: 'Multi-Broker',
    algos: '10+ Client Portfolios',
    featuresINR: [
      '10+ Client Portfolios & Multi-Workspace Rebalance Management',
      'SEBI-Ready ISO Audit-Trail Exports & Client Approval Logs',
      '80 AI Strategy & Copilot Prompts / Day + 10 Active Paper Trading Bots',
      'Deflated Sharpe (DSR) & Overfitting Audit (PBO) — confirms true edge vs luck',
      'Real Institutional TCA Slippage Analysis (Exact STT, fees & spread impact)',
      'Multi-Tenant White-Label Branding (Use your own company logo, name & theme)',
      'Pre-Trade Daily Loss Limits & Emergency Master Kill-Switch',
      'Priority Desk Support with Fast Response Time',
    ],
    featuresUSD: [
      '10+ Client Portfolios & Multi-Workspace Rebalance Management',
      'Compliance-Ready ISO Audit-Trail Exports & Client Approval Logs',
      '80 AI Strategy & Copilot Prompts / Day + 10 Active Paper Trading Bots',
      'Deflated Sharpe (DSR) & Overfitting Audit (PBO) — confirms true edge vs luck',
      'Real Institutional TCA Slippage Analysis (Execution quality, slippage & spread)',
      'Multi-Tenant White-Label Branding (Use your own company logo, name & theme)',
      'Pre-Trade Daily Loss Limits & Emergency Master Kill-Switch',
      'Priority Desk Support with Sub-1h Response SLA',
    ],
  },
];

export default function BillingPage() {
  const router = useRouter();
  const { marketRegime } = useApp();
  const [billingCurrency, setBillingCurrency] = useState<'USD' | 'INR'>(
    marketRegime === 'INDIA' ? 'INR' : 'USD'
  );
  const [hasManuallySelectedCurrency, setHasManuallySelectedCurrency] = useState(false);

  useEffect(() => {
    if (!hasManuallySelectedCurrency) {
      setBillingCurrency(marketRegime === 'INDIA' ? 'INR' : 'USD');
    }
  }, [marketRegime, hasManuallySelectedCurrency]);

  const [billingState, setBillingState] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingTier, setLoadingTier] = useState<string | null>(null);

  // Modal States
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [isDowngradeModalOpen, setIsDowngradeModalOpen] = useState(false);
  const [isDowngrading, setIsDowngrading] = useState(false);
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [paymentModalState, setPaymentModalState] = useState<{
    isOpen: boolean;
    status: PaymentStatusType;
    planName?: string;
    amountINR?: number;
    paymentId?: string;
    errorMessage?: string;
  }>({
    isOpen: false,
    status: 'SUCCESS',
  });


  const fetchBillingStatus = async () => {
    try {
      const res = await fetch('/api/billing/status', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setBillingState(data);
      }
    } catch (e) {
      console.warn('[Billing Status Fetch Error]:', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchBillingStatus();
  }, []);

  const currentPlanKey = billingState?.current_plan?.key || 'starter';
  const currentPlanName = billingState?.current_plan?.name || 'STARTER';

  // Handle Downgrade to Starter
  const handleConfirmDowngrade = async () => {
    setIsDowngrading(true);
    try {
      const res = await fetch('/api/billing/cancel-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Downgraded to free Starter plan', feedback: 'User requested plan downgrade' }),
      });
      if (res.ok) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('crucible-tier-updated', { detail: { tier: 'starter' } }));
        }
        await fetchBillingStatus();
        setIsDowngradeModalOpen(false);
      }
    } catch (e) {
      console.error('[Downgrade Error]:', e);
    } finally {
      setIsDowngrading(false);
    }
  };

  // Direct 1-Step Payment Terminal checkout or starter plan selection
  const handlePlanUpgrade = async (plan: PlanDetail) => {
    if (plan.price === 0) {
      // If currently on paid plan, require explicit downgrade confirmation
      if (currentPlanKey !== 'starter') {
        setIsDowngradeModalOpen(true);
        return;
      }
      setPaymentModalState({
        isOpen: true,
        status: 'SUCCESS',
        planName: 'Starter',
        amountINR: 0,
        paymentId: `free_${Date.now()}`,
      });
      fetchBillingStatus();
      return;
    }

    // Direct 1-Step Payment Terminal checkout route
    router.push(`/checkout?plan=${plan.key}`);
  };

  const handleCancelSubscription = async (reason: string, feedback: string) => {
    const res = await fetch('/api/billing/cancel-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason, feedback }),
    });

    if (res.ok) {
      await fetchBillingStatus();
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-3.5 sm:p-6 space-y-4 select-none font-sans text-[var(--qp-text)] antialiased">
      {/* ── Ultra-Compact Single-Row Billing Command Strip ── */}
      <div className="p-2.5 sm:p-3 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-sky-500">
            <CreditCard className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold text-[var(--qp-text)] tracking-tight">Subscription, Quotas &amp; Invoices</h1>
              <span className="text-[10px] font-sans font-bold px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                {currentPlanName}
              </span>
            </div>
            <p className="text-[11px] text-[var(--qp-text-muted)] font-sans">
              Automated execution quotas, billing cycle &amp; GST tax invoices
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <Link
            href="/brokers"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/25 text-sky-600 dark:text-sky-400 text-xs font-semibold hover:bg-sky-500/20 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>1-Mo Free via Broker Demat</span>
          </Link>

          <button
            onClick={() => {
              setIsLoading(true);
              fetchBillingStatus();
            }}
            className="p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors cursor-pointer"
            title="Refresh Status"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setIsManualOpen(true)}
            className="p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors cursor-pointer"
            title="User Manual"
            aria-label="User Manual"
          >
            <BookOpen className="w-3.5 h-3.5 text-sky-500" />
          </button>
        </div>
      </div>

      {/* Current Active Plan Overview Card */}
      {isLoading ? (
        <div className="p-8 text-center text-[var(--qp-text-dim)] flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-6 h-6 text-sky-500 animate-spin" />
          <span className="text-xs font-sans">Loading billing profile...</span>
        </div>
      ) : (
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-[var(--qp-border)] pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[var(--qp-text-dim)] uppercase tracking-wider font-sans">
                  Active Subscription
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold font-sans">
                  {billingState?.current_plan?.status || 'ACTIVE'}
                </span>
              </div>
              <div className="text-2xl font-bold text-[var(--qp-text)] font-sans flex items-center gap-2">
                <span>{currentPlanName}</span>
                <span className="text-sm font-normal text-[var(--qp-text-dim)] font-sans">
                  {currentPlanKey === 'starter'
                    ? '(₹0 Free Forever)'
                    : `(₹${billingState?.current_plan?.price_inr?.toLocaleString('en-IN') || (currentPlanKey === 'institutional' ? 4999 : 999)}/mo)`}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {currentPlanKey !== 'starter' && (
                <button
                  onClick={() => setIsCancelModalOpen(true)}
                  className="px-4 py-2 rounded-xl bg-[var(--qp-surface)] border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-xs font-bold transition-all cursor-pointer font-sans"
                >
                  Cancel Subscription
                </button>
              )}
              <button
                onClick={() => {
                  setIsLoading(true);
                  fetchBillingStatus();
                }}
                className="p-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition-all cursor-pointer"
                title="Refresh Status"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Quota Highlights Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
              <span className="text-[10px] text-[var(--qp-text-dim)] uppercase tracking-wider block font-sans font-medium">
                Connected Brokers
              </span>
              <div className="text-lg font-bold text-[var(--qp-text)] font-metric">
                {billingState?.current_plan?.max_brokers || (currentPlanKey === 'starter' ? 1 : 3)} Quota
              </div>
              <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-sans">Zero-Lag REST &amp; WS</div>
            </div>

            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
              <span className="text-[10px] text-[var(--qp-text-dim)] uppercase tracking-wider block font-sans font-medium">
                Active Live Algos
              </span>
              <div className="text-lg font-bold text-[var(--qp-text)] font-metric">
                {billingState?.current_plan?.max_active_algos !== undefined
                  ? `${billingState.current_plan.max_active_algos} Bots`
                  : currentPlanKey === 'institutional'
                  ? '5 Bots'
                  : currentPlanKey === 'pro'
                  ? '1 Bot'
                  : '0 Bots (Paper Only)'}
              </div>
              <div className="text-[10px] text-sky-600 dark:text-sky-400 font-sans">15m / 30m Micro-loops</div>
            </div>

            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
              <span className="text-[10px] text-[var(--qp-text-dim)] uppercase tracking-wider block font-sans font-medium">
                AI Strategy Prompts
              </span>
              <div className="text-lg font-bold text-[var(--qp-text)] font-metric">
                {billingState?.current_plan?.ai_prompts || (currentPlanKey === 'institutional' ? '80 / day' : currentPlanKey === 'pro' ? '30 / day' : '5 / day')}
              </div>
              <div className="text-[10px] text-sky-600 dark:text-sky-400 font-sans">Crucible Quant Neural Engine</div>
            </div>

            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
              <span className="text-[10px] text-[var(--qp-text-dim)] uppercase tracking-wider block font-sans font-medium">
                Audit Storage
              </span>
              <div className="text-lg font-bold text-[var(--qp-text)] truncate font-metric">
                {billingState?.current_plan?.sebi_audit_storage || '1 Year Standard'}
              </div>
              <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-sans">SHA-256 White-Box</div>
            </div>
          </div>
        </div>
      )}

      {/* Plan Options Grid (Upgrade / Switch Tiers) */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--qp-text)] font-sans">Available Subscription Tiers</h2>
            <p className="text-xs text-[var(--qp-text-dim)] font-sans">
              {billingCurrency === 'USD'
                ? 'Institutional-grade quant infrastructure with DMA order routing and zero broker commissions.'
                : 'Switch plans with 0% Gateway Fees. Supports Instant Dynamic UPI and Direct Bank Wire.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center p-1 bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl shadow-xs">
              <button
                type="button"
                onClick={() => {
                  setBillingCurrency('USD');
                  setHasManuallySelectedCurrency(true);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                  billingCurrency === 'USD'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] shadow-xs'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
              >
                <CountryFlag country="US" className="w-3.5 h-2.5 rounded-2xs" />
                <span>USD ($)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBillingCurrency('INR');
                  setHasManuallySelectedCurrency(true);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                  billingCurrency === 'INR'
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] shadow-xs'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
              >
                <CountryFlag country="IN" className="w-3.5 h-2.5 rounded-2xs" />
                <span>INR (₹)</span>
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {PLANS.map((plan) => {
            const isCurrent = currentPlanKey === plan.key;
            const isFeatured = plan.key === 'pro';
            const isInstitutional = plan.key === 'institutional';
            const features = billingCurrency === 'USD' ? plan.featuresUSD : plan.featuresINR;
            const badge = billingCurrency === 'USD' ? (plan.badgeUSD || plan.badge) : plan.badge;

            return (
              <div
                key={plan.id}
                className={`p-6 rounded-2xl flex flex-col justify-between space-y-6 transition-all relative overflow-hidden ${
                  isFeatured
                    ? 'bg-[var(--qp-surface)] border border-[var(--qp-text)]'
                    : isInstitutional
                    ? 'bg-[var(--qp-surface)] border border-[var(--qp-border-hover)]'
                    : 'bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] shadow-sm'
                }`}
              >
                {badge && (
                  <div
                    className={`absolute top-0 right-0 text-[9px] font-bold px-3 py-1 rounded-bl-xl uppercase tracking-wider font-sans ${
                      isFeatured
                        ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                        : isInstitutional
                        ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                        : 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text-dim)] border-b border-l border-[var(--qp-border)]'
                    }`}
                  >
                    {badge}
                  </div>
                )}

                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-bold uppercase tracking-wider font-sans flex items-center gap-1.5 ${
                        isFeatured
                          ? 'text-sky-600 dark:text-sky-400'
                          : isInstitutional
                          ? 'text-indigo-600 dark:text-indigo-400'
                          : 'text-[var(--qp-text-muted)]'
                      }`}
                    >
                      {isFeatured && <Zap className="w-4 h-4 text-sky-500" />}
                      {isInstitutional && <ShieldCheck className="w-4 h-4 text-indigo-400" />}
                      {plan.name}
                    </span>
                    {isCurrent && (
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold font-sans">
                        CURRENT PLAN
                      </span>
                    )}
                  </div>

                  <div>
                    {isFeatured ? (
                      <div>
                        <div className="flex items-baseline gap-2">
                          <span className="text-sm line-through text-[var(--qp-text-dim)] font-sans">
                            {billingCurrency === 'USD' ? `$${plan.strikeUSD}` : `₹${plan.strikeINR.toLocaleString('en-IN')}`}
                          </span>
                          <span className="text-3xl font-extrabold text-[var(--qp-text)] font-sans">
                            {billingCurrency === 'USD' ? `$${plan.priceUSD}` : `₹${plan.priceINR.toLocaleString('en-IN')}`}
                          </span>
                          <span className="text-xs font-normal text-[var(--qp-text-dim)] font-sans">
                            {billingCurrency === 'USD' ? '/ month' : '(+ 18% GST)'}
                          </span>
                        </div>
                        <span className="text-[10px] text-sky-600 dark:text-sky-400 font-medium font-sans">
                          {billingCurrency === 'USD'
                            ? '/ month · Zero Surcharge · 63% Off Launch'
                            : '/ month · 0% Gateway Surcharge · Launch Offer'}
                        </span>
                      </div>
                    ) : isInstitutional ? (
                      <div>
                        <div className="text-3xl font-extrabold text-[var(--qp-text)] flex items-baseline gap-1 font-sans">
                          {billingCurrency === 'USD' ? (
                            <>
                              <span className="text-sm line-through text-[var(--qp-text-dim)] font-sans font-normal mr-1">
                                ${plan.strikeUSD}
                              </span>
                              <span>${plan.priceUSD}</span>
                              <span className="text-xs font-normal text-[var(--qp-text-dim)] font-sans">/ month</span>
                            </>
                          ) : (
                            <>
                              <span className="text-sm line-through text-[var(--qp-text-dim)] font-sans font-normal mr-1">
                                ₹{plan.strikeINR.toLocaleString('en-IN')}
                              </span>
                              <span>₹{plan.priceINR.toLocaleString('en-IN')}</span>
                              <span className="text-xs font-normal text-[var(--qp-text-dim)] font-sans">(+ 18% GST)</span>
                            </>
                          )}
                        </div>
                        <span className="text-[10px] text-indigo-500 dark:text-indigo-400 font-medium font-sans">
                          {billingCurrency === 'USD'
                            ? '/ month · Multi-Strategy DMA Quant Desk'
                            : '/ month · 0% Gateway Surcharge · Quant Desk'}
                        </span>
                      </div>
                    ) : (
                      <div>
                        <div className="text-3xl font-extrabold text-[var(--qp-text)] flex items-baseline gap-1 font-sans">
                          <span>{billingCurrency === 'USD' ? '$0' : '₹0'}</span>
                        </div>
                        <span className="text-[10px] text-[var(--qp-text-dim)] font-sans">
                          Free forever (No credit card required)
                        </span>
                      </div>
                    )}
                  </div>

                  <p className="text-xs text-[var(--qp-text-dim)] leading-relaxed font-sans">{plan.description}</p>

                  <div className="grid grid-cols-3 gap-2 text-center text-xs py-2">
                    <div className="p-2 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                      <div className="text-[var(--qp-text-dim)] text-[9px] font-sans font-medium tracking-wider">PROMPTS</div>
                      <div className="font-bold text-[var(--qp-text)] font-metric text-xs">{plan.prompts}</div>
                    </div>
                    <div className="p-2 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                      <div className="text-[var(--qp-text-dim)] text-[9px] font-sans font-medium tracking-wider">BROKERS</div>
                      <div className="font-bold text-[var(--qp-text)] font-metric text-xs">{plan.brokers}</div>
                    </div>
                    <div className="p-2 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                      <div className="text-[var(--qp-text-dim)] text-[9px] font-sans font-medium tracking-wider">ALGOS</div>
                      <div className="font-bold text-[var(--qp-text)] font-metric text-xs">{plan.algos}</div>
                    </div>
                  </div>

                  <ul className="space-y-2.5 text-xs border-t border-[var(--qp-border)] pt-4 font-sans">
                    {features.map((feat, i) => (
                      <li key={i} className="flex items-center gap-2">
                        <Check
                          className={`w-4 h-4 flex-shrink-0 ${
                            isFeatured
                              ? 'text-emerald-500'
                              : isInstitutional
                              ? 'text-indigo-400'
                              : 'text-sky-500'
                          }`}
                        />
                        <span className={isFeatured || isInstitutional ? 'text-[var(--qp-text)]' : 'text-[var(--qp-text-dim)]'}>
                          {feat}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {isCurrent ? (
                  <button
                    type="button"
                    disabled
                    className="w-full py-3 rounded-xl font-semibold text-xs bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-dim)] cursor-not-allowed font-sans"
                  >
                    Current Plan
                  </button>
                ) : plan.priceINR === 0 ? (
                  <button
                    type="button"
                    onClick={() => handlePlanUpgrade(plan)}
                    className="w-full py-3 rounded-xl font-semibold text-xs transition-all cursor-pointer flex items-center justify-center gap-2 font-sans bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text)]"
                  >
                    Switch to Starter
                  </button>
                ) : (
                  <Link
                    href={`/checkout?plan=${plan.key}&currency=${billingCurrency}`}
                    className={`w-full py-3 rounded-xl font-semibold text-xs transition-all cursor-pointer flex items-center justify-center gap-2 font-sans text-center ${
                      isFeatured
                        ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                        : isInstitutional
                        ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                        : 'bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text)]'
                    }`}
                  >
                    Upgrade to {plan.name} ({billingCurrency === 'USD' ? (isInstitutional ? '$199' : '$29') : (isInstitutional ? '₹4,999' : '₹999')} / mo) →
                  </Link>
                )}
              </div>
            );
          })}
        </div>

        {/* GST Transparency Note */}
        <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center gap-3 text-xs text-[var(--qp-text-dim)] font-sans">
          <ShieldCheck className="w-5 h-5 text-sky-500 shrink-0" />
          <span>
            <strong className="text-[var(--qp-text)]">GST Compliance:</strong> All paid plans are billed in INR (+ 18% GST). Full GST Tax Invoice with Input Tax Credit (ITC) details is generated automatically upon successful payment.
          </span>
        </div>
      </div>

      {/* Invoice & Payment History Table */}
      <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-4">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-sky-500" />
            <h2 className="text-sm font-bold text-[var(--qp-text)] font-sans">Payment &amp; Invoice History</h2>
          </div>
          <span className="text-xs text-[var(--qp-text-dim)] font-sans">
            GST Tax Invoices &amp; Verified Settlement Reference IDs
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[var(--qp-border)]">
          <table className="w-full text-left text-xs font-sans">
            <thead className="bg-[var(--qp-bg-secondary)] text-[var(--qp-text-dim)] uppercase text-[10px] tracking-wider border-b border-[var(--qp-border)]">
              <tr>
                <th className="p-3">Invoice #</th>
                <th className="p-3">Date</th>
                <th className="p-3">Plan Tier</th>
                <th className="p-3">Payment Method</th>
                <th className="p-3">Amount (INR)</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--qp-border)]">
              {(billingState?.invoices || []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-[var(--qp-text-muted)] font-sans">
                    No past paid invoices. You are currently enjoying the free Starter Tier.
                  </td>
                </tr>
              ) : (
                (billingState?.invoices || []).map((inv: any) => (
                  <tr key={inv.id} className="hover:bg-[var(--qp-surface-hover)] transition-colors">
                    <td className="p-3 font-semibold text-[var(--qp-text)] font-metric">{inv.id}</td>
                    <td className="p-3 text-[var(--qp-text-dim)]">{inv.date}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                        {inv.plan}
                      </span>
                    </td>
                    <td className="p-3 text-[var(--qp-text-dim)]">{inv.payment_method}</td>
                    <td className="p-3 font-semibold text-[var(--qp-text)] font-metric">
                      ₹{Number(inv.amount_inr || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center gap-1 w-fit">
                        <CheckCircle2 className="w-3 h-3" /> {inv.status}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <button
                        onClick={() => alert(`Downloading GST Tax Invoice for ${inv.id}`)}
                        className="text-sky-600 dark:text-sky-400 hover:underline text-xs flex items-center gap-1 ml-auto font-sans cursor-pointer font-medium"
                      >
                        Download <ExternalLink className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Downgrade Confirmation Modal */}
      <DowngradeConfirmationModal
        isOpen={isDowngradeModalOpen}
        currentPlanName={currentPlanName}
        isProcessing={isDowngrading}
        onClose={() => setIsDowngradeModalOpen(false)}
        onConfirm={handleConfirmDowngrade}
      />

      {/* Cancellation Modal */}
      <CancelSubscriptionModal
        isOpen={isCancelModalOpen}
        currentPlanName={currentPlanName}
        onClose={() => setIsCancelModalOpen(false)}
        onConfirmCancel={handleCancelSubscription}
      />

      {/* Payment Outcome Modal */}
      <PaymentStatusModal
        isOpen={paymentModalState.isOpen}
        status={paymentModalState.status}
        planName={paymentModalState.planName}
        amountINR={paymentModalState.amountINR}
        paymentId={paymentModalState.paymentId}
        errorMessage={paymentModalState.errorMessage}
        onClose={() => setPaymentModalState((prev) => ({ ...prev, isOpen: false }))}
        onRetry={() => {
          setPaymentModalState((prev) => ({ ...prev, isOpen: false }));
          const targetPlan = PLANS.find((p) => p.name === paymentModalState.planName) || PLANS[1];
          handlePlanUpgrade(targetPlan);
        }}
      />

      <UserManualModal
        isOpen={isManualOpen}
        onClose={() => setIsManualOpen(false)}
        initialSection="billing"
      />
    </div>
  );
}
