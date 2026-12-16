'use client';

export const dynamic = 'force-dynamic';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { ChevronLeft, LayoutDashboard, ShieldCheck } from 'lucide-react';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import { ThankYouView } from '@/components/billing/ThankYouView';

function CheckoutSuccessContent() {
  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-[var(--qp-text)] font-sans">

      {/* Navigation Header */}
      <header className="relative z-10 border-b border-[var(--qp-border)] bg-[var(--qp-nav-bg)]/80 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <CrucibleLogo href="/dashboard" size="xs" />
            <div className="h-4 w-px bg-[var(--qp-border)] hidden sm:block" />
            <span className="text-xs font-sans font-bold text-emerald-400 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Subscription Activated</span>
            </span>
          </div>

          <Link
            href="/dashboard"
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs transition-colors cursor-pointer"
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>Open Dashboard</span>
          </Link>
        </div>
      </header>

      {/* Main Thank You & Onboarding Portal */}
      <main className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <ThankYouView />
      </main>
    </div>
  );
}

export default function CheckoutSuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--qp-bg)] flex items-center justify-center font-sans text-xs text-emerald-400">
          Loading your quant license and onboarding portal...
        </div>
      }
    >
      <CheckoutSuccessContent />
    </Suspense>
  );
}
