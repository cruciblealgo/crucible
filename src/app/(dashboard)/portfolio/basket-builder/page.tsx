'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { FEATURES } from '@/config/features';
import {
  ArrowLeft,
  Briefcase,
  Layers,
  PieChart,
  ShieldCheck,
  TrendingUp,
  Sliders,
  ExternalLink,
  BookOpen,
} from 'lucide-react';
import { ETFCatalog } from '@/components/portfolio/ETFCatalog';
import { PortfolioBuilder, type BasketHoldingItem } from '@/components/portfolio/PortfolioBuilder';
import { type DetailedAssetItem } from '@/lib/portfolio/etf-catalog-data';
import { useApp } from '@/context/AppContext';
import { UserManualModal } from '@/components/manual/UserManualModal';

export default function BasketBuilderPage() {
  if (!FEATURES.ENABLE_PORTFOLIO_INVEST) {
    redirect('/builder');
  }

  const { marketRegime } = useApp();
  const isUS = marketRegime === 'US';
  const currencySymbol = isUS ? '$' : '₹';

  const [activeMobileView, setActiveMobileView] = useState<'catalog' | 'builder'>('catalog');
  const [isManualOpen, setIsManualOpen] = useState(false);

  // Initial starter basket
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

  // Handle adding an asset from the catalog to the basket
  const handleAddAsset = (asset: DetailedAssetItem) => {
    setBasketHoldings((prev) => {
      const exists = prev.find((h) => h.id === asset.id || h.symbol === asset.symbol);
      if (exists) {
        // Increase existing weight slightly or leave as is
        return prev.map((h) =>
          h.id === exists.id ? { ...h, weight: Math.min(100, h.weight + 5) } : h
        );
      }
      // Add new holding with starter 10% weight
      const newHolding: BasketHoldingItem = {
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
      };
      return [...prev, newHolding];
    });
  };

  const selectedIds = basketHoldings.map((h) => h.id);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 font-sans select-none">
      {/* ── Top Command Bar ── */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 flex-wrap">
          <Link
            href="/portfolio"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-xs font-semibold text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Portfolio Hub</span>
          </Link>

          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-lg sm:text-xl font-bold text-[var(--qp-text)] tracking-tight">
                ETF &amp; Stock Basket Builder
              </h1>
              <span className="text-[11px] font-sans px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-semibold">
                Self-Directed · Kite 1-Click
              </span>
            </div>
            <p className="text-xs text-[var(--qp-text-muted)] mt-1">
              Select securities from the catalog and adjust allocation weights to generate 1-click execution baskets.
            </p>
          </div>
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsManualOpen(true)}
            className="p-2 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
            title="User Manual"
          >
            <BookOpen className="w-4 h-4 text-sky-400" />
          </button>

          <Link
            href="/portfolio"
            className="px-3.5 py-2 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-semibold text-[var(--qp-text)] flex items-center gap-2 transition shadow-xs"
          >
            <ShieldCheck className="w-4 h-4 text-purple-400" />
            <span>Health Guardian</span>
          </Link>
        </div>
      </div>

      {/* ── Mobile View Toggle Pill (Hidden on desktop) ── */}
      <div className="flex sm:hidden p-1 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
        <button
          type="button"
          onClick={() => setActiveMobileView('catalog')}
          className={`flex-1 py-2 rounded-lg text-xs font-semibold text-center transition ${
            activeMobileView === 'catalog'
              ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-xs font-bold'
              : 'text-[var(--qp-text-muted)]'
          }`}
        >
          Catalog Explorer
        </button>
        <button
          type="button"
          onClick={() => setActiveMobileView('builder')}
          className={`flex-1 py-2 rounded-lg text-xs font-semibold text-center transition ${
            activeMobileView === 'builder'
              ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-xs font-bold'
              : 'text-[var(--qp-text-muted)]'
          }`}
        >
          My Basket ({basketHoldings.length})
        </button>
      </div>

      {/* ── Dual-Pane Responsive Grid ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left Column: Asset Catalog */}
        <div
          className={`lg:col-span-7 space-y-6 ${
            activeMobileView === 'builder' ? 'hidden sm:block' : 'block'
          }`}
        >
          <ETFCatalog
            marketRegime={isUS ? 'US' : 'IN'}
            onAddToPortfolio={handleAddAsset}
            selectedAssetIds={selectedIds}
          />
        </div>

        {/* Right Column: Custom Basket Builder */}
        <div
          className={`lg:col-span-5 space-y-6 lg:sticky lg:top-6 ${
            activeMobileView === 'catalog' ? 'hidden sm:block' : 'block'
          }`}
        >
          <PortfolioBuilder
            holdings={basketHoldings}
            onHoldingsChange={setBasketHoldings}
            currencySymbol={currencySymbol}
          />
        </div>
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
