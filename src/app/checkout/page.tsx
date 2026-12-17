'use client';

export const dynamic = 'force-dynamic';

import React, { Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ChevronLeft, ShieldCheck } from 'lucide-react';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import { PaymentTerminal } from '@/components/billing/PaymentTerminal';
import { InstitutionalPaywallModal } from '@/components/pricing/InstitutionalPaywallModal';

function CheckoutContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const planParam = searchParams.get('plan')?.toLowerCase();
  const initialPlan = planParam === 'institutional' ? 'institutional' : 'pro';
  const initialBillingCycle = searchParams.get('cycle') === 'annual' || searchParams.get('billing') === 'annual' ? 'annual' as const : 'monthly' as const;
  const resumePaywall = searchParams.get('checkout') === '1';
  const [isPaywallOpen, setIsPaywallOpen] = React.useState(resumePaywall);

  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-[var(--qp-text)] font-sans">

      {/* Navigation Header */}
      <header className="relative z-10 border-b border-[var(--qp-border)] bg-[var(--qp-nav-bg)]/80 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link
              href="/billing"
              className="flex items-center gap-1.5 text-xs font-semibold text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors p-1.5 rounded-lg hover:bg-[var(--qp-surface-hover)]"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Back to Plans</span>
            </Link>
            <div className="h-4 w-px bg-[var(--qp-border)] hidden sm:block" />
            <CrucibleLogo href="/dashboard" size="xs" />
          </div>

          <div className="flex items-center gap-2 text-xs font-sans text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
            <span className="hidden sm:inline">Bank-Grade 256-Bit SSL</span>
          </div>
        </div>
      </header>

      {/* Main Checkout Area */}
      <main className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-8 pb-24 sm:py-12 sm:pb-16">
        <div className="mb-6 text-center space-y-1">
          <span className="inline-block text-xs font-medium text-[var(--qp-text-dim)]">
            1-step checkout
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--qp-text)] font-sans">
            Activate Your Crucible Terminal
          </h1>
          <p className="text-xs sm:text-sm text-[var(--qp-text-muted)]">
            Instant automated execution, multi-broker routing, and up to 80 AI prompts/day.
          </p>
        </div>

        <PaymentTerminal initialPlan={initialPlan} initialBillingCycle={initialBillingCycle} />
        {resumePaywall && <InstitutionalPaywallModal isOpen={isPaywallOpen} onClose={() => setIsPaywallOpen(false)} initialPlan={initialPlan} />}
      </main>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--qp-bg)] flex items-center justify-center text-xs text-[var(--qp-text-muted)]">
          Loading express payment terminal...
        </div>
      }
    >
      <CheckoutContent />
    </Suspense>
  );
}
