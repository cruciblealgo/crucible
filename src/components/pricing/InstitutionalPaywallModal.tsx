'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  X,
  ArrowRight,
  ChevronRight,
  Sparkles,
  ArrowLeft,
  Check,
} from 'lucide-react';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import { PaymentTerminal } from '@/components/billing/PaymentTerminal';
import { useApp } from '@/context/AppContext';

export interface InstitutionalPaywallModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialPlan?: 'pro' | 'institutional';
  triggerContext?: string;
}

export function InstitutionalPaywallModal({
  isOpen,
  onClose,
  initialPlan = 'pro',
  triggerContext,
}: InstitutionalPaywallModalProps) {
  const { marketRegime } = useApp();
  const isIndia = marketRegime === 'INDIA';
  const [step, setStep] = useState<'PAYWALL' | 'CHECKOUT'>(() => {
    if (typeof window === 'undefined') return 'PAYWALL';
    try { return new URLSearchParams(window.location.search).get('checkout') === '1' || JSON.parse(sessionStorage.getItem('crucible_paywall_return') || '{}').step === 'CHECKOUT' ? 'CHECKOUT' : 'PAYWALL'; } catch { return 'PAYWALL'; }
  });
  const [selectedPlan, setSelectedPlan] = useState<'pro' | 'institutional'>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = JSON.parse(sessionStorage.getItem('crucible_paywall_return') || '{}');
        const query = new URLSearchParams(window.location.search);
      const queryPlan = query.get('plan');
      if (queryPlan === 'pro' || queryPlan === 'institutional') return queryPlan;
      if (saved.plan === 'pro' || saved.plan === 'institutional') return saved.plan;
      } catch {}
    }
    return initialPlan;
  });
  const [billingCycle, setBillingCycle] = useState<'annual' | 'monthly'>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = JSON.parse(sessionStorage.getItem('crucible_paywall_return') || '{}');
        const queryCycle = new URLSearchParams(window.location.search).get('cycle');
      if (queryCycle === 'annual' || queryCycle === 'monthly') return queryCycle;
      if (saved.cycle === 'annual' || saved.cycle === 'monthly') return saved.cycle;
      } catch {}
    }
    return 'annual';
  });
  const [showExitIntent, setShowExitIntent] = useState(false);
  useEffect(() => {
    if (!isOpen) return;
    try { sessionStorage.setItem('crucible_paywall_return', JSON.stringify({ step, plan: selectedPlan, cycle: billingCycle })); } catch {}
  }, [isOpen, step, selectedPlan, billingCycle]);

  if (!isOpen) return null;

  const handleAttemptClose = () => {
    if (step === 'PAYWALL' && !showExitIntent) {
      setShowExitIntent(true);
    } else {
      setShowExitIntent(false);
      setStep('PAYWALL');
      onClose();
    }
  };

  const handleProceedToCheckout = () => {
    setShowExitIntent(false);
    setStep('CHECKOUT');
  };

  const handleExitToMonthly = () => {
    setBillingCycle('monthly');
    setShowExitIntent(false);
    setStep('CHECKOUT');
  };

  const handleExitToPaper = () => {
    setShowExitIntent(false);
    setStep('PAYWALL');
    onClose();
    if (typeof window !== 'undefined') {
      window.location.href = '/deployments?mode=paper';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-3 sm:p-4 animate-in fade-in overflow-y-auto font-sans">
      <div className="relative w-full max-w-3xl my-auto rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg)] shadow-2xl overflow-hidden">
        {/* Header bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--qp-border)] bg-[var(--qp-surface)]">
          <div className="flex items-center gap-3">
            <CrucibleLogo href="/" size="sm" />
            <span className="hidden sm:inline-block px-2 py-0.5 rounded text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] border border-[var(--qp-border)]">
              Execution Desk
            </span>
          </div>

          <div className="flex items-center gap-3">
            {step === 'CHECKOUT' && (
              <button
                type="button"
                onClick={() => setStep('PAYWALL')}
                className="flex items-center gap-1.5 text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleAttemptClose}
              className="text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition p-1.5 rounded hover:bg-[var(--qp-surface-hover)] cursor-pointer"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* STEP 1: VALUE-UNFOLDING PAYWALL (MONOCHROME MINIMALIST) */}
        {step === 'PAYWALL' && (
          <div className="p-6 sm:p-8 space-y-7 max-h-[85vh] overflow-y-auto">
            {/* Value / Outcome Hook */}
            <div className="space-y-2 max-w-xl">
              <span className="text-[10px] font-sans uppercase tracking-widest text-[var(--qp-text-dim)] block">
                Direct Non-Custodial Gateway
              </span>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--qp-text)]">
                Automated Live Broker Execution
              </h2>
              <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                Connect your Demat or brokerage account (Zerodha, Dhan, Alpaca) to run automated order execution with pre-trade risk guardrails and Python source code export.
              </p>
            </div>

            {/* 1. TIMELINE (MONOCHROME) */}
            <div className="border border-[var(--qp-border)] rounded-lg p-4 bg-[var(--qp-surface)]/30 space-y-3">
              <div className="flex items-center justify-between text-[11px] font-sans text-[var(--qp-text-dim)]">
                <span>ACTIVATION TIMELINE</span>
                <span>CANCEL ANYTIME</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] space-y-1">
                  <div className="text-[10px] font-sans text-[var(--qp-text-dim)]">STAGE 01</div>
                  <div className="text-xs font-semibold text-[var(--qp-text)]">Instant Access</div>
                  <div className="text-[11px] text-[var(--qp-text-dim)] leading-relaxed">
                    Live execution bot, 3-year tick backtests, and full code export.
                  </div>
                </div>

                <div className="p-3 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] space-y-1">
                  <div className="text-[10px] font-sans text-[var(--qp-text-dim)]">STAGE 02</div>
                  <div className="text-xs font-semibold text-[var(--qp-text)]">Reminder Notice</div>
                  <div className="text-[11px] text-[var(--qp-text-dim)] leading-relaxed">
                    Notice sent 48 hours prior to renewal. No surprises.
                  </div>
                </div>

                <div className="p-3 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] space-y-1">
                  <div className="text-[10px] font-sans text-[var(--qp-text-dim)]">STAGE 03</div>
                  <div className="text-xs font-semibold text-[var(--qp-text)]">Subscription Active</div>
                  <div className="text-[11px] text-[var(--qp-text-dim)] leading-relaxed">
                    Renews at chosen plan rate. Cancel with 1 click in settings.
                  </div>
                </div>
              </div>
            </div>

            {/* 2. PLAN SELECTION & BILLING TOGGLE */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-[var(--qp-text)] block">Crucible Pro Tier</span>
                  <span className="text-[11px] text-[var(--qp-text-dim)]">Single, high-conviction all-inclusive pass</span>
                </div>
                <div className="p-0.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] inline-flex items-center text-xs">
                  <button
                    type="button"
                    onClick={() => setBillingCycle('annual')}
                    className={`px-3 py-1 rounded transition cursor-pointer font-medium ${
                      billingCycle === 'annual'
                        ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                        : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    Annual (Save 20%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingCycle('monthly')}
                    className={`px-3 py-1 rounded transition cursor-pointer font-medium ${
                      billingCycle === 'monthly'
                        ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                        : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    Monthly
                  </button>
                </div>
              </div>

              {/* Single Crucible Pro Card */}
              <div className="p-5 rounded-xl border-2 border-emerald-500/50 bg-[var(--qp-surface)]/80 text-left shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold font-sans uppercase tracking-wider text-[var(--qp-text)]">
                        Crucible Pro
                      </span>
                      <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold">
                        All Capabilities Unlocked
                      </span>
                    </div>
                    <p className="text-xs text-[var(--qp-text-muted)] mt-1">
                      Everything you need for quantitative algorithmic trading and systematic multi-asset investing.
                    </p>
                  </div>

                  <div className="text-left sm:text-right shrink-0">
                    <div className="flex items-baseline gap-1 sm:justify-end">
                      <span className="text-3xl font-extrabold tabular-nums text-[var(--qp-text)]">
                        {isIndia ? `₹${billingCycle === 'annual' ? '799' : '999'}` : `$${billingCycle === 'annual' ? '23' : '29'}`}
                      </span>
                      <span className="text-xs text-[var(--qp-text-dim)]">/ mo</span>
                    </div>
                    <div className="text-[11px] text-emerald-400 font-sans mt-0.5">
                      {isIndia
                        ? (billingCycle === 'annual' ? 'Billed annually at ₹9,588 (Save ₹2,400)' : 'Billed monthly · Cancel anytime')
                        : (billingCycle === 'annual' ? 'Billed annually at $276 (Save $72)' : 'Billed monthly · Cancel anytime')}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)]">
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Live Broker Execution (Zerodha, Dhan, Alpaca)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Systematic Studio (1Y, 3Y, 5Y, 10Y Backtest Engine)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Portfolio Health Guardian (Daily 08:15 &amp; 16:00 Briefs)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Section 111A Statutory Tax-Loss Harvesting Ledger</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Mathematical Diversity Index (HHI &amp; True Independent Bets)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Full Python / Pine Code Export &amp; 1-Click Kite Baskets</span>
                  </div>
                </div>
              </div>
            </div>

            {/* 3. COMPARISON TABLE (MINIMAL MONOCHROME) */}
            <div className="border border-[var(--qp-border)] rounded-lg overflow-hidden text-xs">
              <table className="w-full text-left divide-y divide-[var(--qp-border)]">
                <thead className="bg-[var(--qp-surface)] font-medium text-[var(--qp-text-dim)] text-[11px]">
                  <tr>
                    <th className="py-2.5 px-3">Capability</th>
                    <th className="py-2.5 px-3 text-center">Free Sandbox</th>
                    <th className="py-2.5 px-3 text-center text-emerald-400 font-bold bg-emerald-500/5">Crucible Pro</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--qp-border)] bg-[var(--qp-bg)] text-[11px]">
                  <tr>
                    <td className="py-2.5 px-3 text-[var(--qp-text)] font-medium">Live Broker Execution</td>
                    <td className="py-2.5 px-3 text-center text-[var(--qp-text-dim)]">Paper Only</td>
                    <td className="py-2.5 px-3 text-center text-emerald-400 font-semibold bg-emerald-500/5">1 Live Bot + Unlimited Paper</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 text-[var(--qp-text)] font-medium">Systematic Investing Studio</td>
                    <td className="py-2.5 px-3 text-center text-[var(--qp-text-dim)]">Preview Only</td>
                    <td className="py-2.5 px-3 text-center text-emerald-400 font-semibold bg-emerald-500/5">1Y, 3Y, 5Y, 10Y Backtests</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 text-[var(--qp-text)] font-medium">Portfolio Health Guardian</td>
                    <td className="py-2.5 px-3 text-center text-[var(--qp-text-dim)]">&mdash;</td>
                    <td className="py-2.5 px-3 text-center text-emerald-400 font-semibold bg-emerald-500/5">Daily 08:15 AM &amp; 04:00 PM Briefings</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 text-[var(--qp-text)] font-medium">Section 111A Tax Alpha Ledger</td>
                    <td className="py-2.5 px-3 text-center text-[var(--qp-text-dim)]">&mdash;</td>
                    <td className="py-2.5 px-3 text-center text-emerald-400 font-semibold bg-emerald-500/5">Automated Harvest + Proxies</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 text-[var(--qp-text)] font-medium">True Bets Mathematical Index (HHI)</td>
                    <td className="py-2.5 px-3 text-center text-[var(--qp-text-dim)]">Basic</td>
                    <td className="py-2.5 px-3 text-center text-emerald-400 font-semibold bg-emerald-500/5">Full N_eff &amp; Factor Betas</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 text-[var(--qp-text)] font-medium">Code &amp; Deep-Link Export</td>
                    <td className="py-2.5 px-3 text-center text-[var(--qp-text-dim)]">&mdash;</td>
                    <td className="py-2.5 px-3 text-center text-emerald-400 font-semibold bg-emerald-500/5">Python, Pine, Kite Publisher</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* 4. PRIMARY CTA */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleProceedToCheckout}
                className="w-full py-3 rounded-lg font-medium text-xs bg-[var(--qp-text)] text-[var(--qp-surface)] hover:opacity-90 transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Proceed to Activation</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center justify-between text-[11px] text-[var(--qp-text-dim)]">
                <span>Cancel anytime &bull; Non-custodial</span>
                <span>IDFC FIRST Virtual Account</span>
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: EMBEDDED CHECKOUT */}
        {step === 'CHECKOUT' && (
          <div className="p-3 sm:p-6 max-h-[85vh] overflow-y-auto">
            <Suspense fallback={<div className="p-6 text-center text-xs text-[var(--qp-text-muted)]">Loading secure checkout…</div>}>
              <PaymentTerminal
                initialPlan={selectedPlan}
                initialBillingCycle={billingCycle}
                isModal={true}
                onClose={handleAttemptClose}
                onSuccess={(details) => {
                  onClose();
                  window.location.href = `/checkout/success?plan=${details.planKey}&ref=${details.paymentId}`;
                }}
              />
            </Suspense>
          </div>
        )}

        {/* 5. EXIT-INTENT RECOVERY (MINIMAL MONOCHROME) */}
        {showExitIntent && (
          <div className="absolute inset-0 z-50 bg-black/90 p-4 flex items-center justify-center animate-in fade-in">
            <div className="w-full max-w-sm rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-5 space-y-4 text-left">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[var(--qp-text)]">
                  Continue in Paper Trading?
                </h3>
                <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                  You can test strategies in our free paper sandbox with zero capital at risk, or switch to month-to-month billing.
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleExitToMonthly}
                  className="w-full p-2.5 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] hover:bg-[var(--qp-surface-hover)] text-left transition flex items-center justify-between cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-medium text-[var(--qp-text)]">Switch to Monthly</div>
                    <div className="text-[10px] text-[var(--qp-text-dim)]">{isIndia ? '₹999' : '$29'} / month · No annual lock-in</div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
                </button>

                <button
                  type="button"
                  onClick={handleExitToPaper}
                  className="w-full p-2.5 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] hover:bg-[var(--qp-surface-hover)] text-left transition flex items-center justify-between cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-medium text-[var(--qp-text)]">Continue in Paper Sandbox</div>
                    <div className="text-[10px] text-[var(--qp-text-dim)]">Zero financial commitment</div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
                </button>
              </div>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowExitIntent(false);
                    onClose();
                  }}
                  className="text-[11px] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default InstitutionalPaywallModal;
