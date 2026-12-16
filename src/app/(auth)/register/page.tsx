'use client';

export const dynamic = 'force-dynamic';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { UnifiedAuthCard } from '@/components/auth/UnifiedAuthCard';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import {
  Sparkles,
  Zap,
  BarChart3,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  TrendingUp,
  Terminal,
  Activity,
  Cpu,
  Loader2,
} from 'lucide-react';

function RegisterContent() {
  const searchParams = useSearchParams();
  const next = searchParams.get('next') || undefined;
  const reason = searchParams.get('reason') || undefined;

  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-[var(--qp-text)] flex flex-col justify-between relative overflow-hidden font-sans select-none">
      {/* ── Ambient Background Lighting ── */}
      <div className="absolute top-0 left-1/4 w-[600px] h-[400px] bg-orange-500/5 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-[500px] h-[350px] bg-sky-500/5 rounded-full blur-[140px] pointer-events-none" />

      {/* ── Top Minimalist Navigation ── */}
      <header className="w-full max-w-7xl mx-auto px-6 py-5 flex items-center justify-between z-20">
        <CrucibleLogo href="/" size="md" />

        <div className="flex items-center gap-3">
          <Link
            href="/builder?guest=true"
            className="hidden sm:inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] transition"
          >
            <Terminal className="w-3.5 h-3.5 text-orange-400" />
            <span>Open Strategy Sandbox</span>
            <span className="text-[10px] font-sans px-1.5 py-0.2 rounded bg-orange-500/10 text-orange-400 border border-orange-500/20">
              No Login
            </span>
          </Link>
          <Link
            href="/"
            className="text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition"
          >
            Back to Home &rarr;
          </Link>
        </div>
      </header>

      {/* ── Main Two-Column Split Experience ── */}
      <main className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 lg:py-12 flex-1 flex items-center justify-center z-10">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-16 items-center">
          
          {/* ── Left Column: Value Proposition & Institutional Social Proof (Desktop) ── */}
          <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col space-y-8 pr-4">
            
            {/* Pill Badge */}
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-sans font-medium bg-orange-500/10 text-orange-400 border border-orange-500/20 w-fit">
              <Sparkles className="w-3.5 h-3.5" />
              <span>FREE QUANT WORKSPACE</span>
            </div>

            {/* Headline & Value Narrative */}
            <div className="space-y-3">
              <h1 className="text-3xl xl:text-4xl font-extrabold tracking-tight text-[var(--qp-text)] leading-[1.15]">
                Start designing and backtesting <span className="text-[var(--qp-text)] underline decoration-[var(--qp-border)]">quantitative strategies</span> today.
              </h1>
              <p className="text-sm xl:text-base text-[var(--qp-text-muted)] leading-relaxed max-w-xl">
                Create your free Crucible account in 10 seconds. Get unlimited access to the Furnace AI strategy compiler, institutional tick backtesting, and direct non-custodial broker bridging.
              </p>
            </div>

            {/* Feature Proof Points */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2">
                <div className="w-8 h-8 rounded-lg bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400">
                  <Cpu className="w-4 h-4" />
                </div>
                <div className="text-xs font-bold text-[var(--qp-text)]">Furnace AI Compiler</div>
                <p className="text-[11px] text-[var(--qp-text-muted)] leading-snug">
                  AST validated strategy generation for equities, options &amp; futures.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2">
                <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
                  <BarChart3 className="w-4 h-4" />
                </div>
                <div className="text-xs font-bold text-[var(--qp-text)]">Tick-Level Backtesting</div>
                <p className="text-[11px] text-[var(--qp-text-muted)] leading-snug">
                  5+ years of order book historical data with realistic fill latency.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="text-xs font-bold text-[var(--qp-text)]">Non-Custodial BYOK</div>
                <p className="text-[11px] text-[var(--qp-text-muted)] leading-snug">
                  Zero custody. Connect Zerodha, Dhan &amp; Alpaca directly.
                </p>
              </div>
            </div>

            {/* Live Strategy Proof Snippet */}
            <div className="p-4 rounded-xl bg-gradient-to-br from-zinc-900/90 to-zinc-950/90 border border-zinc-800 shadow-xl space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="font-sans text-zinc-300 font-semibold">NIFTY 15m Momentum Breakout</span>
                </div>
                <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold uppercase">
                  Backtest Verified
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center pt-1 border-t border-zinc-800/80">
                <div>
                  <div className="text-[10px] text-zinc-500 uppercase tracking-wider font-sans">CAGR</div>
                  <div className="text-sm font-bold text-emerald-400 font-sans">+44.2%</div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500 uppercase tracking-wider font-sans">Sharpe</div>
                  <div className="text-sm font-bold text-white font-sans">2.31</div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500 uppercase tracking-wider font-sans">Max DD</div>
                  <div className="text-sm font-bold text-zinc-300 font-sans">-5.8%</div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500 uppercase tracking-wider font-sans">Win Rate</div>
                  <div className="text-sm font-bold text-emerald-400 font-sans">68.4%</div>
                </div>
              </div>
            </div>

            {/* Sandbox Direct CTA */}
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-orange-500/5 border border-orange-500/20">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-orange-500/10 flex items-center justify-center text-orange-400">
                  <Zap className="w-3.5 h-3.5" />
                </div>
                <div className="text-xs">
                  <span className="font-bold text-[var(--qp-text)]">Just want to test first?</span>{' '}
                  <span className="text-[var(--qp-text-muted)]">Explore the Strategy Studio freely without signing up.</span>
                </div>
              </div>
              <Link
                href="/builder?guest=true"
                className="shrink-0 text-xs font-semibold text-orange-400 hover:text-orange-300 flex items-center gap-1 transition"
              >
                <span>Try Sandbox</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

          </div>

          {/* ── Right Column: The Refined, Context-Aware Auth Card ── */}
          <div className="lg:col-span-6 xl:col-span-5 flex flex-col items-center justify-center w-full">
            <UnifiedAuthCard
              initialMode="signup"
              isModal={false}
              redirectTo={next}
              reason={reason}
            />
          </div>

        </div>
      </main>

      {/* ── Minimalist Regulatory Trust Footer ── */}
      <footer className="w-full max-w-7xl mx-auto px-6 py-4 flex flex-col sm:flex-row items-center justify-between text-[11px] text-[var(--qp-text-muted)] border-t border-[var(--qp-border)]/50 z-20 gap-2">
        <div className="flex items-center gap-3 font-sans text-[10.5px]">
          <span className="flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>SEC § 15(a) Safe-Harbor ISV</span>
          </span>
          <span>&bull;</span>
          <span>SEBI Non-Advisory BYOK</span>
          <span>&bull;</span>
          <span>AES-256 GCM Storage</span>
        </div>
        <div>
          &copy; {new Date().getFullYear()} Crucible Technologies Private Limited. All rights reserved.
        </div>
      </footer>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--qp-bg)] flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-orange-500 animate-spin" />
        </div>
      }
    >
      <RegisterContent />
    </Suspense>
  );
}
