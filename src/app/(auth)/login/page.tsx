'use client';

export const dynamic = 'force-dynamic';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Loader2 } from 'lucide-react';
import { UnifiedAuthCard } from '@/components/auth/UnifiedAuthCard';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';

const SHOWCASE_PROMPTS = [
  {
    headline: 'Ideas become live algorithms.',
    prompt: 'Build RSI < 30 mean reversion on RELIANCE 15m with 1.5% stop-loss',
    tag: 'Strategy Studio',
  },
  {
    headline: 'Backtest five years in seconds.',
    prompt: '60% NIFTYBEES, 25% GOLDBEES, 15% LIQUIDBEES · monthly rebalance',
    tag: 'Portfolio Desk',
  },
  {
    headline: 'Rebalance client accounts at scale.',
    prompt: 'Preview drift & generate consent links across active client mandates',
    tag: 'Advisor Desk',
  },
];

function LoginContent() {
  const searchParams = useSearchParams();
  const next = searchParams.get('next') || undefined;
  const reason = searchParams.get('reason') || undefined;
  const explicitMode = searchParams.get('mode') as 'signin' | 'signup' | null;

  const isIntentionalOnboarding = Boolean(
    next &&
      (next.includes('/builder') ||
        next.includes('/pricing') ||
        next.includes('/onboarding') ||
        next.includes('/checkout'))
  );
  const initialMode = explicitMode || (isIntentionalOnboarding ? 'signup' : 'signin');

  const [promptIdx, setPromptIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setPromptIdx((i) => (i + 1) % SHOWCASE_PROMPTS.length);
    }, 3800);
    return () => clearInterval(id);
  }, []);

  const current = SHOWCASE_PROMPTS[promptIdx];

  return (
    <div className="min-h-[100dvh] bg-[var(--qp-bg)] text-[var(--qp-text)] grid grid-cols-1 lg:grid-cols-12 font-sans select-none">
      {/* Left Brand & Animated Showcase Column (Desktop — Claude / ChatGPT aesthetic) */}
      <aside className="hidden lg:flex lg:col-span-6 relative flex-col justify-between p-10 xl:p-14 bg-[#0C0C0F] border-r border-[var(--qp-border)] overflow-hidden">
        {/* Subtle ember radial glow */}
        <div
          className="pointer-events-none absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full opacity-20 blur-[140px]"
          style={{ background: 'radial-gradient(circle, #ff6a00 0%, transparent 70%)' }}
        />

        <div className="relative z-10">
          <CrucibleLogo href="/" size="md" />
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={promptIdx}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-5"
            >
              <h1 className="text-4xl xl:text-[44px] font-semibold tracking-[-0.03em] leading-[1.12] text-white">
                {current.headline}
              </h1>

              <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3.5 backdrop-blur-sm">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[11px] font-medium text-[#ff6a00]">{current.tag}</span>
                  <span className="flex items-center gap-1">
                    {SHOWCASE_PROMPTS.map((_, idx) => (
                      <span
                        key={idx}
                        className={`h-1 rounded-full transition-all duration-300 ${
                          idx === promptIdx ? 'w-4 bg-white/80' : 'w-1.5 bg-white/20'
                        }`}
                      />
                    ))}
                  </span>
                </div>
                <p className="text-sm text-zinc-300 leading-relaxed font-normal">
                  &ldquo;{current.prompt}&rdquo;
                </p>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="relative z-10 text-xs text-zinc-500">
          Non-custodial execution · Zero custody of client funds
        </div>
      </aside>

      {/* Right Auth Column (Full-height clean canvas on Mobile & Desktop) */}
      <section className="lg:col-span-6 flex flex-col justify-between min-h-[100dvh] px-5 py-6 sm:px-8">
        {/* Mobile Top Bar */}
        <header className="flex items-center justify-between lg:justify-end">
          <div className="lg:hidden">
            <CrucibleLogo href="/" size="md" />
          </div>
          <Link
            href="/"
            className="text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors"
          >
            Back to home
          </Link>
        </header>

        {/* Auth Form */}
        <main className="flex-1 flex flex-col items-center justify-center py-6">
          <UnifiedAuthCard
            initialMode={initialMode}
            isModal={false}
            redirectTo={next}
            reason={reason}
          />

          <Link
            href="/builder?guest=true"
            className="mt-6 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition-colors"
          >
            <span>Try Studio without signing in</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </main>

        {/* Quiet Footer */}
        <footer className="text-center text-[11px] text-[var(--qp-text-dim)]">
          &copy; {new Date().getFullYear()} Crucible Technologies Private Limited
        </footer>
      </section>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] bg-[var(--qp-bg)] flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-[var(--qp-text-muted)] animate-spin" />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
