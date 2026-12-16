'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LayoutGroup, motion } from 'motion/react';
import { FEATURES } from '@/config/features';
import {
  BarChart3,
  BookOpen,
  Landmark,
  Sliders,
  MessageSquare,
} from 'lucide-react';
import { WorkspaceAssistantDrawer } from '@/components/assistant/WorkspaceAssistantDrawer';
import { useAuth } from '@/components/providers/AuthProvider';
import { useApp } from '@/context/AppContext';
import { PortfolioAllocatorView } from '@/components/allocator/PortfolioAllocatorView';
import { FactorAnalysisDashboard } from '@/components/factors/FactorAnalysisDashboard';
import { TCADashboard } from '@/components/tca/TCADashboard';
import { UserManualModal } from '@/components/manual/UserManualModal';
import { ETFCatalog, type LiveUniverseInstrument } from '@/components/portfolio/ETFCatalog';
import { PortfolioBuilder, type BasketHoldingItem } from '@/components/portfolio/PortfolioBuilder';
import { TaxLossHarvestPanel } from '@/components/portfolio/TaxLossHarvestPanel';

type PortfolioTab = 'basket' | 'analytics' | 'tlh';

export default function PortfolioHubPage() {
  if (!FEATURES.ENABLE_PORTFOLIO_INVEST) {
    redirect('/builder');
  }

  const { user } = useAuth();
  const { marketRegime } = useApp();
  const activeMarket = marketRegime === 'US' ? 'us_equities' : 'stocks';
  const userId = user?.id || 'demo-user';
  const [activeTab, setActiveTab] = useState<PortfolioTab>('basket');
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const [analyticsSubTab, setAnalyticsSubTab] = useState<'allocator' | 'factors' | 'tca'>('allocator');

  // Start with an empty Active Basket — user adds real NSE equities/ETFs
  const [basketHoldings, setBasketHoldings] = useState<BasketHoldingItem[]>([]);

  const handleAddInstrument = (asset: LiveUniverseInstrument) => {
    setBasketHoldings((prev) => {
      const exists = prev.find(
        (h) => h.symbol.toUpperCase() === asset.symbol.toUpperCase() || h.id === asset.id
      );
      if (exists) {
        return prev.map((h) =>
          h.symbol.toUpperCase() === exists.symbol.toUpperCase()
            ? {
                ...h,
                price: asset.ltp ?? h.price,
                ltp: asset.ltp ?? h.ltp ?? null,
                changePct: asset.changePct ?? h.changePct ?? null,
                expenseRatio: asset.expenseRatioPct ?? h.expenseRatio,
                peRatio: asset.peRatio ?? h.peRatio,
                beta: asset.beta ?? h.beta,
                sector: asset.sector ?? h.sector,
                fiftyTwoWeekHigh: asset.fiftyTwoWeekHigh ?? h.fiftyTwoWeekHigh,
                fiftyTwoWeekLow: asset.fiftyTwoWeekLow ?? h.fiftyTwoWeekLow,
                weight: Math.min(100, h.weight + 5),
              }
            : h
        );
      }
      return [
        ...prev,
        {
          id: asset.id || asset.symbol,
          symbol: asset.symbol,
          name: asset.name,
          instrumentType: asset.type,
          assetClass: asset.type === 'ETF' ? 'etf' : 'equity',
          price: asset.ltp ?? asset.lastClose ?? 0,
          ltp: asset.ltp ?? asset.lastClose ?? null,
          changePct: asset.changePct ?? null,
          weight: 10,
          expenseRatio: asset.expenseRatioPct ?? undefined,
          peRatio: asset.peRatio ?? null,
          beta: asset.beta ?? null,
          sector: asset.sector ?? null,
          fiftyTwoWeekHigh: asset.fiftyTwoWeekHigh ?? null,
          fiftyTwoWeekLow: asset.fiftyTwoWeekLow ?? null,
          currency: marketRegime === 'US' ? 'USD' : 'INR',
          isUS: marketRegime === 'US',
        },
      ];
    });
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-3 sm:px-6 py-2.5 sm:py-4 font-sans select-none">
      {/* ── MERGED COMPACT TOP BAR ───────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 pb-2.5 sm:pb-3 border-b border-[var(--qp-border)] mb-3 sm:mb-5">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0 w-full sm:w-auto">
          <div className="flex items-center justify-between gap-2 min-w-0 w-full sm:w-auto">
            <div className="flex items-center gap-2.5 min-w-0">
              <h1 className="text-sm font-semibold text-[var(--qp-text)] tracking-tight whitespace-nowrap">
                Portfolio Desk
              </h1>
              <Link
                href="/settings"
                className="inline-flex items-center px-2 py-0.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[11px] font-sans text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-[var(--qp-border-hover)] transition-colors whitespace-nowrap shrink-0"
                title="Change market region in Settings"
              >
                {activeMarket === 'us_equities' ? 'US · USD' : 'NSE • INR'}
              </Link>
            </div>

            <button
              type="button"
              onClick={() => setIsManualOpen(true)}
              className="sm:hidden px-2 py-1 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[11px] font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors cursor-pointer inline-flex items-center gap-1 shrink-0"
              title="Open User Manual"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Guide</span>
            </button>
          </div>

          <span className="hidden sm:block h-4 w-px bg-[var(--qp-border)]" aria-hidden="true" />

          <LayoutGroup id="portfolioTabs">
            <nav className="flex items-center gap-1 overflow-x-auto scrollbar-none p-0.5 rounded-xl bg-[var(--qp-bg-secondary)]/60 border border-[var(--qp-border)]" aria-label="Portfolio sections">
              <button
                type="button"
                onClick={() => setActiveTab('basket')}
                className={`relative px-3 py-1.5 rounded-[10px] text-xs font-medium transition-transform active:scale-[0.97] cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === 'basket'
                    ? 'text-[var(--qp-text)] font-semibold'
                    : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text-muted)]'
                }`}
              >
                {activeTab === 'basket' && (
                  <motion.span
                    layoutId="portfolioActiveTabPill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
                    className="absolute inset-0 rounded-[10px] bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-2xs z-0"
                  />
                )}
                <Sliders className="relative z-10 w-3.5 h-3.5" />
                <span className="relative z-10">Basket Builder</span>
                <span className="relative z-10 text-[10px] font-sans tabular-nums px-1.5 py-0.2 rounded bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]">
                  {basketHoldings.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('analytics')}
                className={`relative px-3 py-1.5 rounded-[10px] text-xs font-medium transition-transform active:scale-[0.97] cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === 'analytics'
                    ? 'text-[var(--qp-text)] font-semibold'
                    : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text-muted)]'
                }`}
              >
                {activeTab === 'analytics' && (
                  <motion.span
                    layoutId="portfolioActiveTabPill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
                    className="absolute inset-0 rounded-[10px] bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-2xs z-0"
                  />
                )}
                <BarChart3 className="relative z-10 w-3.5 h-3.5" />
                <span className="relative z-10">Analytics</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('tlh')}
                className={`relative px-3 py-1.5 rounded-[10px] text-xs font-medium transition-transform active:scale-[0.97] cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === 'tlh'
                    ? 'text-[var(--qp-text)] font-semibold'
                    : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text-muted)]'
                }`}
              >
                {activeTab === 'tlh' && (
                  <motion.span
                    layoutId="portfolioActiveTabPill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
                    className="absolute inset-0 rounded-[10px] bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-2xs z-0"
                  />
                )}
                <Landmark className="relative z-10 w-3.5 h-3.5" />
                <span className="relative z-10">Tax-Loss Harvest</span>
              </button>
            </nav>
          </LayoutGroup>
        </div>

        <div className="hidden sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsAssistantOpen((open) => !open)}
            className={`hidden lg:flex px-2.5 py-1.5 rounded border text-xs font-medium transition-colors cursor-pointer items-center gap-1.5 shrink-0 ${
              isAssistantOpen
                ? 'bg-[var(--qp-accent)] text-white border-[var(--qp-accent)]'
                : 'border-[var(--qp-border)] bg-[var(--qp-surface)] text-[var(--qp-text)] hover:border-[var(--qp-border-hover)]'
            }`}
            title="Open Portfolio Assistant"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Portfolio Assistant</span>
          </button>

          <button
            type="button"
            onClick={() => setIsManualOpen(true)}
            className="px-2.5 py-1.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-[var(--qp-border-hover)] transition-colors cursor-pointer flex items-center gap-1.5 shrink-0"
          title="Open User Manual"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Guide</span>
        </button>
        </div>
      </div>

      {/* ── CONTENT AREA ─────────────────────────────────────────── */}
      <div>
        {activeTab === 'basket' && (
          <div className="flex flex-col lg:grid lg:grid-cols-12 gap-4 lg:gap-5 items-start">
            {/* Active Basket Builder — first on mobile for real-time visibility, right sticky on desktop */}
            <div className="w-full order-1 lg:order-2 lg:col-span-5 min-w-0 lg:sticky lg:top-4">
              <PortfolioBuilder
                holdings={basketHoldings}
                onHoldingsChange={setBasketHoldings}
                currencySymbol={activeMarket === 'us_equities' ? '$' : '₹'}
              />
            </div>

            {/* Live Equities & ETFs — below Active Basket on mobile, left on desktop */}
            <div className="w-full order-2 lg:order-1 lg:col-span-7 min-w-0">
              <ETFCatalog
                marketRegime={marketRegime === 'US' ? 'US' : 'IN'}
                onAddToPortfolio={handleAddInstrument}
                selectedAssetIds={basketHoldings.map((h) => h.id)}
                selectedSymbols={basketHoldings.map((h) => h.symbol)}
              />
            </div>
          </div>
        )}

        {activeTab === 'analytics' && (
          <div className="space-y-4">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] overflow-x-auto scrollbar-none max-w-full w-fit">
              <button
                type="button"
                onClick={() => setAnalyticsSubTab('allocator')}
                className={`px-3 py-1.5 rounded text-xs font-medium transition cursor-pointer ${
                  analyticsSubTab === 'allocator'
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] font-semibold'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
                }`}
              >
                Asset Allocator
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsSubTab('factors')}
                className={`px-3 py-1.5 rounded text-xs font-medium transition cursor-pointer ${
                  analyticsSubTab === 'factors'
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] font-semibold'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
                }`}
              >
                Factor Attribution
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsSubTab('tca')}
                className={`px-3 py-1.5 rounded text-xs font-medium transition cursor-pointer ${
                  analyticsSubTab === 'tca'
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] font-semibold'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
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

        {activeTab === 'tlh' && (
          <TaxLossHarvestPanel market={marketRegime === 'US' ? 'US' : 'INDIA'} />
        )}
      </div>

      <WorkspaceAssistantDrawer
        mode="portfolio"
        isOpen={isAssistantOpen}
        onClose={() => setIsAssistantOpen(false)}
        onApplyPortfolioAllocations={async (allocs) => {
          setActiveTab('basket');
          let priceMap: Record<string, { price: number; name: string; type: 'EQ' | 'ETF' }> = {};
          try {
            const res = await fetch('/api/portfolio/live-universe', { cache: 'no-store' });
            const data = await res.json();
            for (const item of data.instruments || data.assets || []) {
              const sym = String(item.symbol || '').toUpperCase();
              if (sym) {
                priceMap[sym] = {
                  price: Number(item.ltp || item.lastClose || item.price || 0),
                  name: String(item.name || sym),
                  type: item.type === 'ETF' ? 'ETF' : 'EQ',
                };
              }
            }
          } catch {}
          setBasketHoldings(
            allocs.map((a) => {
              const meta = priceMap[a.symbol];
              const isEtf = meta ? meta.type === 'ETF' : (a.symbol.includes('BEES') || ['SPY', 'QQQ', 'VTI', 'TLT'].includes(a.symbol));
              const px = meta?.price || 0;
              return {
                id: a.symbol,
                symbol: a.symbol,
                name: meta?.name || a.symbol,
                instrumentType: isEtf ? 'ETF' : 'EQ',
                assetClass: isEtf ? 'etf' : 'equity',
                price: px,
                ltp: px > 0 ? px : null,
                changePct: null,
                weight: a.weight,
                currency: marketRegime === 'US' ? 'USD' : 'INR',
              };
            })
          );
        }}
      />

      <UserManualModal
        isOpen={isManualOpen}
        onClose={() => setIsManualOpen(false)}
        initialSection="portfolio"
      />
    </div>
  );
}
