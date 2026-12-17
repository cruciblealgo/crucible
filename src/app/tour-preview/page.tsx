'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Terminal,
  LineChart,
  ShieldCheck,
  Briefcase,
  Play,
  RotateCcw,
  Smartphone,
  Monitor,
  ArrowRight,
  TrendingUp,
  CheckCircle2,
  Sliders,
  ChevronRight,
  Zap,
} from 'lucide-react';
import { ProductTourGuide } from '@/components/tour/ProductTourGuide';
import { triggerHaptic } from '@/lib/haptics';

export default function TourPreviewPage() {
  const [isTourActive, setIsTourActive] = useState(false);
  const [simulateMobile, setSimulateMobile] = useState(false);
  const [resetMessage, setResetMessage] = useState('');

  const launchTour = (mobileMode: boolean) => {
    triggerHaptic('medium');
    setSimulateMobile(mobileMode);
    setIsTourActive(true);
  };

  const handleResetTour = () => {
    triggerHaptic('light');
    try {
      localStorage.removeItem('crucible_product_tour_completed');
      setResetMessage('Tour state reset! Next dashboard visit will automatically trigger the tour.');
      setTimeout(() => setResetMessage(''), 4000);
    } catch {}
  };

  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-[var(--qp-text)] font-sans select-none">
      {/* ── Top Command Bar ── */}
      <header className="sticky top-0 z-40 border-b border-[var(--qp-border)] bg-[var(--qp-surface)]/90 backdrop-blur-md px-4 py-3">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-sans font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-500 border border-amber-500/20">
                Interactive Preview
              </span>
              <h1 className="text-base font-bold text-[var(--qp-text)] tracking-tight">
                Crucible Product Tour Guide
              </h1>
            </div>
            <p className="text-xs text-[var(--qp-text-muted)] mt-0.5">
              Desktop Spotlight with keyboard controls + Mobile Bottom Sheet with swipe handle
            </p>
          </div>

          {/* Action Triggers */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => launchTour(false)}
              className="px-3.5 py-1.5 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-semibold flex items-center gap-2 shadow-xs transition hover:opacity-90 active:scale-95 cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Launch Desktop Spotlight</span>
            </button>

            <button
              type="button"
              onClick={() => launchTour(true)}
              className="px-3.5 py-1.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-xs font-semibold text-[var(--qp-text)] flex items-center gap-2 transition active:scale-95 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5 text-amber-500" />
              <span>Preview Phone Bottom Sheet</span>
            </button>

            <button
              type="button"
              onClick={handleResetTour}
              className="p-1.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
              title="Reset Tour Completion State in LocalStorage"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {resetMessage && (
          <div className="max-w-7xl mx-auto mt-2 text-xs font-sans text-emerald-500 flex items-center gap-1.5 animate-in fade-in">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{resetMessage}</span>
          </div>
        )}
      </header>

      {/* ── Main Canvas ── */}
      <main className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
        {/* Mobile Simulation Frame (if mobile mode toggled) */}
        {simulateMobile ? (
          <div className="flex flex-col items-center justify-center py-6">
            <div className="w-[375px] h-[720px] rounded-[44px] border-[8px] border-slate-800 bg-[var(--qp-bg)] shadow-2xl relative overflow-hidden flex flex-col">
              {/* iPhone Dynamic Island */}
              <div className="w-28 h-5 bg-black rounded-full mx-auto mt-2 z-30" />

              {/* Mobile View Content */}
              <div className="flex-1 p-4 space-y-4 overflow-y-auto">
                <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-2 text-xs">
                  <span className="font-bold font-sans">NIFTY 50</span>
                  <span className="font-sans text-emerald-500 font-bold">23,960.60 ▲ +0.63%</span>
                </div>

                {/* Step 1 Target on Mobile */}
                <div
                  data-tour="prompt-bar"
                  className="p-3 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-2"
                >
                  <div className="text-[10px] font-sans text-amber-500 font-bold">STEP 1 TARGET</div>
                  <div className="text-xs font-semibold">Build in Plain English</div>
                  <div className="text-[11px] font-sans text-[var(--qp-text-dim)] bg-[var(--qp-bg-secondary)] p-2 rounded">
                    &quot;Buy NIFTY when 9 EMA crosses 21 EMA with 1% stop loss&quot;
                  </div>
                </div>

                {/* Step 2 Target on Mobile */}
                <div
                  data-tour="backtest-panel"
                  className="p-3 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-1.5"
                >
                  <div className="text-[10px] font-sans text-amber-500 font-bold">STEP 2 TARGET</div>
                  <div className="text-xs font-semibold">Check Past Results (3-Year Test)</div>
                  <div className="grid grid-cols-2 gap-2 text-[10px] font-sans">
                    <div className="p-1.5 rounded bg-[var(--qp-bg-secondary)]">Win Rate: 68.4%</div>
                    <div className="p-1.5 rounded bg-[var(--qp-bg-secondary)]">Drawdown: -4.8%</div>
                  </div>
                </div>

                {/* Step 3 Target on Mobile */}
                <div
                  data-tour="deploy-controls"
                  className="p-3 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-1.5"
                >
                  <div className="text-[10px] font-sans text-amber-500 font-bold">STEP 3 TARGET</div>
                  <div className="text-xs font-semibold">Practice or Trade Live</div>
                  <div className="text-[10px] text-[var(--qp-text-dim)]">Virtual Practice &amp; Zerodha / Dhan / Alpaca</div>
                </div>

                {/* Step 4 Target on Mobile */}
                <div
                  data-tour="portfolio-link"
                  className="p-3 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-1.5"
                >
                  <div className="text-[10px] font-sans text-sky-500 font-bold">STEP 4 TARGET</div>
                  <div className="text-xs font-semibold">Keep Your Portfolio Balanced</div>
                  <div className="text-[10px] text-[var(--qp-text-dim)]">1-Click Balance for Stocks, Gold, Cash</div>
                </div>
              </div>

              {/* iPhone Home Bar */}
              <div className="w-32 h-1 bg-white/40 rounded-full mx-auto mb-2 z-30" />
            </div>
          </div>
        ) : (
          /* Desktop Workspace with the 4 Target Elements */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column (Targets 1 & 2) */}
            <div className="lg:col-span-8 space-y-6">
              {/* TARGET 1: Prompt Bar */}
              <div
                data-tour="prompt-bar"
                className="p-6 rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] shadow-xs space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-500 border border-amber-500/20">
                      <Terminal className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-sans font-bold uppercase text-[var(--qp-text)]">
                      Target 1: Build in Plain English
                    </span>
                  </div>
                  <span className="text-[10px] font-sans text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    Active
                  </span>
                </div>

                <div className="p-3 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-sm font-sans text-[var(--qp-text-muted)] flex items-center justify-between">
                  <span>Buy NIFTY when 9 EMA crosses 21 EMA with 1% stop loss on 15m candles</span>
                  <span className="text-xs font-sans text-amber-500">Run ↵</span>
                </div>
              </div>

              {/* TARGET 2: 3-Year Backtest Tearsheet */}
              <div
                data-tour="backtest-panel"
                className="p-6 rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] shadow-xs space-y-4"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                      <LineChart className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-sans font-bold uppercase text-[var(--qp-text)]">
                      Target 2: Past 3-Year Performance Test
                    </span>
                  </div>
                  <span className="text-[10px] font-sans text-[var(--qp-text-dim)]">Real Market Data</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-sans text-xs">
                  <div className="p-3 rounded-xl border border-[var(--qp-border)]/60 bg-[var(--qp-bg-secondary)]/40">
                    <div className="text-[10px] text-[var(--qp-text-dim)]">Win Rate</div>
                    <div className="text-base font-bold text-emerald-500 mt-0.5 font-sans">68.4%</div>
                  </div>
                  <div className="p-3 rounded-xl border border-[var(--qp-border)]/60 bg-[var(--qp-bg-secondary)]/40">
                    <div className="text-[10px] text-[var(--qp-text-dim)]">Profit Factor</div>
                    <div className="text-base font-bold text-[var(--qp-text)] mt-0.5 font-sans">2.41</div>
                  </div>
                  <div className="p-3 rounded-xl border border-[var(--qp-border)]/60 bg-[var(--qp-bg-secondary)]/40">
                    <div className="text-[10px] text-[var(--qp-text-dim)]">Max Drawdown</div>
                    <div className="text-base font-bold text-rose-500 mt-0.5 font-sans">-4.8%</div>
                  </div>
                  <div className="p-3 rounded-xl border border-[var(--qp-border)]/60 bg-[var(--qp-bg-secondary)]/40">
                    <div className="text-[10px] text-[var(--qp-text-dim)]">Sharpe Score</div>
                    <div className="text-base font-bold text-[var(--qp-text)] mt-0.5 font-sans">2.18</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column (Targets 3 & 4) */}
            <div className="lg:col-span-4 space-y-6">
              {/* TARGET 3: Deploy & Execution Controls */}
              <div
                data-tour="deploy-controls"
                className="p-6 rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] shadow-xs space-y-3"
              >
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-sky-500/10 text-sky-500 border border-sky-500/20">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-sans font-bold uppercase text-[var(--qp-text)]">
                    Target 3: Practice or Trade Live
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] flex items-center justify-between text-xs font-sans">
                  <span>Mode:</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-500 font-bold border border-emerald-500/20">
                    Virtual Practice (Zero Risk)
                  </span>
                </div>
                <div className="text-[11px] text-[var(--qp-text-dim)] leading-relaxed">
                  Place trades directly through Zerodha, Dhan, or Alpaca with a one-click pause switch.
                </div>
              </div>

              {/* TARGET 4: Systematic Portfolio Desk Link */}
              <div
                data-tour="portfolio-link"
                className="p-6 rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] shadow-xs space-y-3"
              >
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-purple-500/10 text-purple-500 border border-purple-500/20">
                    <Briefcase className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-sans font-bold uppercase text-[var(--qp-text)]">
                    Target 4: Keep Portfolio Balanced
                  </span>
                </div>
                <div className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                  Track your stocks, gold, and cash mix. Rebalance in 1 click when markets drift.
                </div>
                <div className="p-2.5 rounded-xl border border-sky-500/20 bg-sky-500/5 text-xs font-sans text-sky-400 flex items-center justify-between">
                  <span>Smart Rebalance:</span>
                  <span className="font-bold">Minimizes Trades &amp; Taxes</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ── Active Tour Component Mounted ── */}
      {isTourActive && (
        <ProductTourGuide
          forceOpen={true}
          forceMobile={simulateMobile}
          onTourClose={() => setIsTourActive(false)}
        />
      )}
    </div>
  );
}
