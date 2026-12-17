'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  CandlestickChart,
  Briefcase,
  PieChart,
  BarChart3,
  Receipt,
  LineChart,
  ArrowRight,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import ChartPage from '@/app/(dashboard)/chart/page';
import { PortfolioAllocatorView } from '@/components/allocator/PortfolioAllocatorView';
import { FactorAnalysisDashboard } from '@/components/factors/FactorAnalysisDashboard';
import { TCADashboard } from '@/components/tca/TCADashboard';
import { useAuth } from '@/components/providers/AuthProvider';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';

type MainTab = 'charts' | 'portfolio';
type PortfolioSubTab = 'stress' | 'allocator' | 'factors' | 'tca';

function MorePageContent() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab') as MainTab | null;
  const { user, isLoading: isAuthLoading } = useAuth();

  const [activeMainTab, setActiveMainTab] = useState<MainTab>(
    tabParam === 'portfolio' ? 'portfolio' : 'charts'
  );
  const [portfolioSubTab, setPortfolioSubTab] = useState<PortfolioSubTab>('stress');

  useEffect(() => {
    if (tabParam === 'portfolio' || tabParam === 'charts') {
      setActiveMainTab(tabParam);
    }
  }, [tabParam]);

  return (
    <div
      className={`w-full bg-[var(--qp-bg)] text-[var(--qp-text)] font-sans flex-1 min-h-0 flex flex-col ${
        activeMainTab === 'charts' ? 'overflow-hidden' : 'overflow-y-auto touch-pan-y min-h-0'
      }`}
    >
      {/* ── TOP SEGMENT CONTROLLER ── */}
      <div className="sticky top-0 z-40 bg-[var(--qp-bg)] border-b border-[var(--qp-border)] px-3 sm:px-4 lg:px-6 pt-2.5 pb-0 shrink-0">
        <div className="w-full max-w-[1920px] mx-auto flex items-center justify-between gap-4">
          <div className="grid grid-cols-2 w-full sm:max-w-md">
            {[
              { id: 'charts', label: 'Trading Charts', icon: CandlestickChart },
              { id: 'portfolio', label: 'Portfolio & Risk Tools', icon: Briefcase },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeMainTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveMainTab(tab.id as MainTab)}
                  className={`relative flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold transition pb-2.5 cursor-pointer select-none ${
                    isActive
                      ? 'text-[var(--qp-text)]'
                      : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#ff6a00]' : ''}`} />
                  <span className="truncate">{tab.label}</span>
                  {isActive && (
                    <span className="absolute bottom-0 inset-x-2 sm:inset-x-4 h-[2px] bg-[#ff6a00] rounded-t" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="hidden sm:flex items-center gap-3 text-[11px] font-sans shrink-0 pb-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] font-sans text-[10px]">
              <ShieldCheck className="w-3 h-3 text-emerald-500" />
              Research &amp; Simulation Hub
            </span>
            {activeMainTab === 'charts' && (
              <Link
                href="/chart"
                className="px-2.5 py-1 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] text-[11px] font-medium transition cursor-pointer"
                title="Open standalone chart"
              >
                Standalone Chart →
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* ── TAB 1: TRADING CHARTS ── */}
      {activeMainTab === 'charts' && (
        <div className="w-full flex-1 min-h-0 flex flex-col overflow-hidden pb-14 lg:pb-0">
          <Suspense
            fallback={
              <div className="max-w-screen-2xl mx-auto space-y-4 animate-pulse p-4">
                <div className="h-10 bg-[var(--qp-surface)] rounded-xl border border-[var(--qp-border)]" />
                <div className="h-12 bg-[var(--qp-surface)] rounded-xl border border-[var(--qp-border)]" />
                <div className="h-[520px] bg-[var(--qp-surface)] rounded-xl border border-[var(--qp-border)]" />
              </div>
            }
          >
            <ChartPage />
          </Suspense>
        </div>
      )}

      {/* ── TAB 2: PORTFOLIO & QUANT TOOLS ── */}
      {activeMainTab === 'portfolio' && (
        <div className="w-full max-w-screen-xl mx-auto px-3 sm:px-6 pt-4 space-y-4 pb-20">
          <div className="p-1 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center gap-1 overflow-x-auto no-scrollbar text-xs">
            {[
              { id: 'stress', label: 'Monte Carlo Stress', icon: LineChart },
              { id: 'allocator', label: 'Multi-Asset Allocator', icon: PieChart },
              { id: 'factors', label: 'Factor Attribution', icon: BarChart3 },
              { id: 'tca', label: 'TCA Cost Analytics', icon: Receipt },
            ].map((sub) => {
              const Icon = sub.icon;
              const active = portfolioSubTab === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setPortfolioSubTab(sub.id as PortfolioSubTab)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer shrink-0 ${
                    active
                      ? 'bg-[#ff6a00] text-white'
                      : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{sub.label}</span>
                </button>
              );
            })}
          </div>

          {portfolioSubTab === 'stress' && (
            <div className="p-6 sm:p-8 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-center space-y-4">
              <div className="w-11 h-11 rounded-xl bg-[#ff6a00]/10 border border-[#ff6a00]/25 text-[#ff6a00] flex items-center justify-center mx-auto">
                <LineChart className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[var(--qp-text)]">
                  Monte Carlo Stress Simulation
                </h3>
                <p className="text-xs text-[var(--qp-text-muted)] max-w-md mx-auto leading-relaxed">
                  Run a backtest in Strategy Studio to generate resampled drawdown percentiles and stress envelopes inside your Tearsheet.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] max-w-md mx-auto text-left text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--qp-text-dim)]">Bootstrap Paths</span>
                  <span className="font-sans font-semibold text-[var(--qp-text)]">10,000 Resampled Walks</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--qp-text-dim)]">Historical Regimes</span>
                  <span className="font-sans font-semibold text-[var(--qp-text)]">2008 · 2020 · 2022</span>
                </div>
              </div>

              <div className="pt-1">
                <Link
                  href="/builder"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#ff6a00] hover:bg-[#e85d00] text-white text-xs font-semibold transition cursor-pointer"
                >
                  <FurnaceIcon className="w-3.5 h-3.5" />
                  <span>Run Backtest in Strategy Studio</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          )}

          {portfolioSubTab !== 'stress' && !isAuthLoading && !user?.id && (
            <div className="p-8 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-center space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] flex items-center justify-center mx-auto">
                <Lock className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[var(--qp-text)]">
                  Sign In to Access Account Analytics
                </h3>
                <p className="text-xs text-[var(--qp-text-muted)] max-w-md mx-auto">
                  Portfolio allocation, factor attribution, and execution TCA require your authenticated strategy history.
                </p>
              </div>
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#ff6a00] hover:bg-[#e85d00] text-white text-xs font-semibold transition"
              >
                <span>Sign In</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}

          {portfolioSubTab === 'allocator' && user?.id && (
            <div className="rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] p-4">
              <PortfolioAllocatorView userId={user.id} />
            </div>
          )}

          {portfolioSubTab === 'factors' && user?.id && (
            <div className="rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] p-4">
              <FactorAnalysisDashboard userId={user.id} />
            </div>
          )}

          {portfolioSubTab === 'tca' && user?.id && (
            <div className="rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] p-4">
              <TCADashboard userId={user.id} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function MorePage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-screen-xl mx-auto p-6 text-xs text-[var(--qp-text-dim)] font-sans">
          Loading workspace tools...
        </div>
      }
    >
      <MorePageContent />
    </Suspense>
  );
}
