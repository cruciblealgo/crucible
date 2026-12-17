'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Sliders,
  ShieldCheck,
  BarChart3,
  BookOpen,
  LineChart,
  ArrowUpRight,
  ArrowLeft,
  Wrench,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useApp } from '@/context/AppContext';
import { PortfolioAllocatorView } from '@/components/allocator/PortfolioAllocatorView';
import { FactorAnalysisDashboard } from '@/components/factors/FactorAnalysisDashboard';
import { TCADashboard } from '@/components/tca/TCADashboard';
import { UserManualModal } from '@/components/manual/UserManualModal';
import { PortfolioHealthGuardian } from '@/components/portfolio/PortfolioHealthGuardian';
import { ETFCatalog } from '@/components/portfolio/ETFCatalog';
import { PortfolioBuilder, type BasketHoldingItem } from '@/components/portfolio/PortfolioBuilder';

type PortfolioTab = 'basket' | 'guardian' | 'analytics';

export default function PortfolioPreviewSandboxPage() {
  const { user } = useAuth();
  const { marketRegime } = useApp();
  const activeMarket = marketRegime === 'US' ? 'us_equities' : 'stocks';
  const userId = user?.id || 'demo-user';
  const [activeTab, setActiveTab] = useState<PortfolioTab>('basket');
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [analyticsSubTab, setAnalyticsSubTab] = useState<'allocator' | 'factors' | 'tca'>('allocator');

  // Active basket state for the Catalog Basket Builder tab
  const [basketHoldings, setBasketHoldings] = useState<BasketHoldingItem[]>([
    {
      id: 'niftybees',
      symbol: 'NIFTYBEES',
      name: 'Nippon India ETF Nifty 50 BeES',
      assetClass: 'equity',
      price: 265.50,
      weight: 50,
      expenseRatio: 0.05,
      volatility: 16.8,
      cagr5y: 14.8,
      currency: 'INR',
    },
    {
      id: 'goldbees',
      symbol: 'GOLDBEES',
      name: 'Nippon India ETF Gold BeES',
      assetClass: 'commodity',
      price: 74.20,
      weight: 30,
      expenseRatio: 0.50,
      volatility: 12.5,
      cagr5y: 12.8,
      currency: 'INR',
    },
    {
      id: 'liquidbees',
      symbol: 'LIQUIDBEES',
      name: 'Nippon India ETF Nifty 1D Rate Liquid BeES',
      assetClass: 'liquid',
      price: 1000.00,
      weight: 20,
      expenseRatio: 0.10,
      volatility: 0.25,
      cagr5y: 6.2,
      currency: 'INR',
    },
  ]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5 font-sans select-none">
      {/* ── Developer Sandbox Banner ── */}
      <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-amber-500/20 text-amber-400 shrink-0">
            <Wrench className="w-4 h-4" />
          </div>
          <div>
            <span className="font-bold text-amber-400 block">
              Developer Sandbox Workbench
            </span>
            <span className="text-[11px] text-[var(--qp-text-muted)]">
              This module is active here for development &amp; testing. It is currently blocked from live production users.
            </span>
          </div>
        </div>

        <Link
          href="/builder"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[11px] font-semibold text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Live Trading</span>
        </Link>
      </div>

      {/* ── Spacious Portfolio Header Command Strip ── */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 flex-wrap">
          <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 shrink-0">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-lg sm:text-xl font-bold text-[var(--qp-text)] tracking-tight">
                Portfolio Basket Builder
              </h1>
              <span className="text-[11px] font-sans px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-semibold">
                Sandbox Preview · Kite 1-Click
              </span>
            </div>
            <p className="text-xs text-[var(--qp-text-muted)] mt-1">
              Select securities from the catalog and fine-tune target weights. Generates instant 1-click execution baskets for Zerodha Kite.
            </p>
          </div>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsManualOpen(true)}
            className="p-2 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
            title="Open User Manual"
            aria-label="User Manual"
          >
            <BookOpen className="w-4 h-4 text-sky-400" />
          </button>

          <Link
            href="/analytics"
            className="px-3.5 py-2 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-semibold text-[var(--qp-text)] flex items-center gap-2 transition shadow-xs"
          >
            <LineChart className="w-4 h-4 text-sky-400" />
            <span>Risk Analytics &amp; VaR</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
          </Link>
        </div>
      </div>

      {/* ── Segmented Navigation (Calm & Focused: 3 tabs) ── */}
      <div className="flex items-center gap-2 border-b border-[var(--qp-border)] pb-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('basket')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'basket'
              ? 'bg-zinc-100 text-zinc-900 shadow-xs dark:bg-zinc-100 dark:text-zinc-950 font-bold'
              : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-transparent'
          }`}
        >
          <Sliders className="w-4 h-4 text-emerald-400" />
          <span>Basket Builder</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('guardian')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'guardian'
              ? 'bg-zinc-100 text-zinc-900 shadow-xs dark:bg-zinc-100 dark:text-zinc-950 font-bold'
              : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-transparent'
          }`}
        >
          <ShieldCheck className="w-4 h-4 text-purple-400" />
          <span>Portfolio Health Guardian</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('analytics')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'analytics'
              ? 'bg-zinc-100 text-zinc-900 shadow-xs dark:bg-zinc-100 dark:text-zinc-950 font-bold'
              : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-transparent'
          }`}
        >
          <BarChart3 className="w-4 h-4 text-sky-400" />
          <span>Tax &amp; Factor Analytics</span>
        </button>
      </div>

      {/* Content Area */}
      <div>
        {activeTab === 'basket' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            {/* Left: Asset Catalog */}
            <div className="lg:col-span-7 space-y-6">
              <ETFCatalog
                marketRegime={marketRegime === 'US' ? 'US' : 'IN'}
                onAddToPortfolio={(asset) => {
                  setBasketHoldings((prev) => {
                    const exists = prev.find((h) => h.id === asset.id || h.symbol === asset.symbol);
                    if (exists) {
                      return prev.map((h) =>
                        h.id === exists.id ? { ...h, weight: Math.min(100, h.weight + 5) } : h
                      );
                    }
                    return [
                      ...prev,
                      {
                        id: asset.id,
                        symbol: asset.symbol,
                        name: asset.name,
                        assetClass: asset.assetClass,
                        price: asset.price,
                        weight: 10,
                        expenseRatio: asset.expenseRatioPct,
                        volatility: asset.volatilityPct,
                        cagr5y: asset.cagr5yPct,
                        currency: asset.currency,
                        isUS: asset.isUS,
                      },
                    ];
                  });
                }}
                selectedAssetIds={basketHoldings.map((h) => h.id)}
              />
            </div>

            {/* Right: Custom Basket Builder */}
            <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-6">
              <PortfolioBuilder
                holdings={basketHoldings}
                onHoldingsChange={setBasketHoldings}
                currencySymbol={activeMarket === 'us_equities' ? '$' : '₹'}
              />
            </div>
          </div>
        )}

        {activeTab === 'guardian' && (
          <PortfolioHealthGuardian />
        )}

        {activeTab === 'analytics' && (
          <div className="space-y-6">
            {/* Sub-tab pills for deep risk tools */}
            <div className="flex items-center gap-2 p-1 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] w-fit">
              <button
                type="button"
                onClick={() => setAnalyticsSubTab('allocator')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  analyticsSubTab === 'allocator'
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-xs'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
              >
                Asset Allocator
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsSubTab('factors')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  analyticsSubTab === 'factors'
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-xs'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
              >
                Factor Attribution
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsSubTab('tca')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  analyticsSubTab === 'tca'
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-xs'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
              >
                TCA Tax Drag
              </button>
            </div>

            {analyticsSubTab === 'allocator' && <PortfolioAllocatorView userId={userId} />}
            {analyticsSubTab === 'factors' && <FactorAnalysisDashboard userId={userId} />}
            {analyticsSubTab === 'tca' && <TCADashboard userId={userId} />}
          </div>
        )}
      </div>

      {/* User Manual Modal */}
      <UserManualModal
        isOpen={isManualOpen}
        onClose={() => setIsManualOpen(false)}
        initialSection="portfolio"
      />
    </div>
  );
}

