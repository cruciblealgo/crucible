"use client";

import React, { useState, useMemo, useEffect } from 'react';
import {
  PieChart,
  Scale,
  Calendar,
  ShieldCheck,
  Zap,
  TrendingUp,
  AlertTriangle,
  Plus,
  Trash2,
  Sliders,
  Sparkles,
  Bot,
  ExternalLink,
  ChevronRight,
  ArrowRight,
  RefreshCw,
  SlidersHorizontal,
  Coins,
  CheckCircle2,
  Info,
  DollarSign,
  FileCode,
  FileJson,
} from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import Link from 'next/link';
import type { BasketOrderItem } from '@/lib/broker-deep-links';

export interface RebalanceStrategyCanvasProps {
  strategy: any;
  strategySpec?: any;
  updateField: (updater: (draft: any) => void) => void;
  onConfirmAndRun?: (resolvedStrategy: any) => void;
  isRunning?: boolean;
  onBackToChat?: () => void;
}

interface PortfolioAsset {
  sym: string;
  name: string;
  category: 'ETF' | 'EQUITY' | 'GOLD' | 'DEBT';
  price: number;
  weightPct: number;
  currentUnits?: number;
}

const DEFAULT_POPULAR_ASSETS: { sym: string; name: string; category: 'ETF' | 'EQUITY' | 'GOLD' | 'DEBT'; price: number }[] = [
  { sym: 'NIFTYBEES', name: 'Nippon India Nifty 50 ETF', category: 'ETF', price: 265 },
  { sym: 'GOLDBEES', name: 'Nippon India Gold BeES ETF', category: 'GOLD', price: 74 },
  { sym: 'LIQUIDBEES', name: 'Nippon India Liquid ETF', category: 'DEBT', price: 1000 },
  { sym: 'BANKBEES', name: 'Nippon India Bank BeES ETF', category: 'ETF', price: 540 },
  { sym: 'ITBEES', name: 'Nippon India Nifty IT ETF', category: 'ETF', price: 42 },
  { sym: 'JUNIORBEES', name: 'Nippon India Nifty Next 50 ETF', category: 'ETF', price: 720 },
  { sym: 'AUTOBEES', name: 'Nippon India Nifty Auto ETF', category: 'ETF', price: 285 },
  { sym: 'RELIANCE', name: 'Reliance Industries Ltd', category: 'EQUITY', price: 2740 },
  { sym: 'TCS', name: 'Tata Consultancy Services', category: 'EQUITY', price: 3950 },
  { sym: 'HDFCBANK', name: 'HDFC Bank Ltd', category: 'EQUITY', price: 1680 },
  { sym: 'INFY', name: 'Infosys Ltd', category: 'EQUITY', price: 1720 },
  { sym: 'ONGC', name: 'Oil & Natural Gas Corp', category: 'EQUITY', price: 260 },
  { sym: 'ASIANPAINT', name: 'Asian Paints Ltd', category: 'EQUITY', price: 2480 },
];

export default function RebalanceStrategyCanvas({
  strategy,
  strategySpec,
  updateField,
  onConfirmAndRun,
  isRunning = false,
  onBackToChat,
}: RebalanceStrategyCanvasProps) {
  const [activeNode, setActiveNode] = useState<number>(1);
  const [searchAssetQuery, setSearchAssetQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'canvas' | 'json'>('canvas');
  const [corpusValueINR, setCorpusValueINR] = useState<number>(500000);

  // Extract strategy parameters
  const meta = strategy?.meta || {};
  const strategyName = meta.name || strategy?.strategy_name || strategy?.strategyName || 'Systematic Asset Allocation & Rebalancer';

  // Seed portfolio assets from strategy AST or intelligent defaults
  const [assets, setAssets] = useState<PortfolioAsset[]>(() => {
    if (Array.isArray(strategy?.portfolio_assets) && strategy.portfolio_assets.length > 0) {
      return strategy.portfolio_assets;
    }
    if (Array.isArray(strategy?.universe?.underlying_symbols) && strategy.universe.underlying_symbols.length > 0) {
      const syms = strategy.universe.underlying_symbols;
      const equalWeight = Math.round(100 / syms.length);
      return syms.map((s: string, idx: number) => {
        const found = DEFAULT_POPULAR_ASSETS.find((a) => a.sym === s.toUpperCase());
        return {
          sym: s.toUpperCase(),
          name: found?.name || s,
          category: found?.category || 'ETF',
          price: found?.price || 250,
          weightPct: idx === syms.length - 1 ? 100 - equalWeight * (syms.length - 1) : equalWeight,
        };
      });
    }
    // Default 3-asset all-weather foundation
    return [
      { sym: 'NIFTYBEES', name: 'Nippon India Nifty 50 ETF', category: 'ETF', price: 265, weightPct: 50 },
      { sym: 'GOLDBEES', name: 'Nippon India Gold BeES ETF', category: 'GOLD', price: 74, weightPct: 30 },
      { sym: 'LIQUIDBEES', name: 'Nippon India Liquid ETF', category: 'DEBT', price: 1000, weightPct: 20 },
    ];
  });

  // Rebalance schedule & corridor parameters
  const [rebalanceCadence, setRebalanceCadence] = useState<'MONTHLY' | 'QUARTERLY' | 'SEMI_ANNUAL' | 'ANNUAL'>(
    strategy?.rebalance_cadence || 'QUARTERLY'
  );
  const [driftTolerancePct, setDriftTolerancePct] = useState<number>(
    strategy?.drift_tolerance_pct !== undefined ? Number(strategy.drift_tolerance_pct) : 5.0
  );
  const [trendShieldEnabled, setTrendShieldEnabled] = useState<boolean>(
    strategy?.trend_shield_enabled !== undefined ? Boolean(strategy.trend_shield_enabled) : true
  );
  const [minTradeFloorINR, setMinTradeFloorINR] = useState<number>(2000);

  // Synchronize state when strategy changes
  useEffect(() => {
    if (Array.isArray(strategy?.portfolio_assets) && strategy.portfolio_assets.length > 0) {
      setAssets(strategy.portfolio_assets);
    } else if (Array.isArray(strategy?.universe?.underlying_symbols) && strategy.universe.underlying_symbols.length > 0) {
      const syms = strategy.universe.underlying_symbols;
      const equalWeight = Math.round(100 / syms.length);
      setAssets(
        syms.map((s: string, idx: number) => {
          const found = DEFAULT_POPULAR_ASSETS.find((a) => a.sym === s.toUpperCase());
          return {
            sym: s.toUpperCase(),
            name: found?.name || s,
            category: found?.category || 'ETF',
            price: found?.price || 250,
            weightPct: idx === syms.length - 1 ? 100 - equalWeight * (syms.length - 1) : equalWeight,
          };
        })
      );
    }
    if (strategy?.rebalance_cadence) {
      setRebalanceCadence(strategy.rebalance_cadence);
    }
    if (strategy?.drift_tolerance_pct !== undefined) {
      setDriftTolerancePct(Number(strategy.drift_tolerance_pct));
    }
    if (strategy?.trend_shield_enabled !== undefined) {
      setTrendShieldEnabled(Boolean(strategy.trend_shield_enabled));
    }
  }, [strategy]);

  // Calculate total allocation weight
  const totalWeight = useMemo(() => {
    return assets.reduce((sum, a) => sum + (Number(a.weightPct) || 0), 0);
  }, [assets]);

  const isBalanced = Math.abs(totalWeight - 100) < 0.1;

  // Handle weight change with bounds
  const handleWeightChange = (index: number, delta: number) => {
    triggerHaptic('selection');
    setAssets((prev) => {
      const next = [...prev];
      const cur = Number(next[index].weightPct) || 0;
      next[index] = {
        ...next[index],
        weightPct: Math.max(0, Math.min(100, cur + delta)),
      };
      return next;
    });
  };

  // Auto-balance Equal (1/N)
  const handleEqualWeight = () => {
    triggerHaptic('heavy');
    if (assets.length === 0) return;
    const count = assets.length;
    const base = Math.floor(100 / count);
    const remainder = 100 - base * count;
    setAssets((prev) =>
      prev.map((a, i) => ({
        ...a,
        weightPct: i === 0 ? base + remainder : base,
      }))
    );
  };

  // Auto-balance Inverse Volatility (Risk Parity proxy)
  const handleInverseVol = () => {
    triggerHaptic('heavy');
    setAssets((prev) =>
      prev.map((a) => {
        let w = 25;
        if (a.category === 'DEBT') w = 35;
        else if (a.category === 'GOLD') w = 30;
        else if (a.category === 'ETF') w = 25;
        else if (a.category === 'EQUITY') w = 10;
        return { ...a, weightPct: w };
      })
    );
  };

  // Add asset to universe
  const handleAddAsset = (asset: typeof DEFAULT_POPULAR_ASSETS[0]) => {
    triggerHaptic('medium');
    if (assets.some((a) => a.sym === asset.sym)) return;
    setAssets((prev) => [
      ...prev,
      {
        sym: asset.sym,
        name: asset.name,
        category: asset.category,
        price: asset.price,
        weightPct: 0,
      },
    ]);
    setIsSearchOpen(false);
    setSearchAssetQuery('');
  };

  // Remove asset
  const handleRemoveAsset = (sym: string) => {
    triggerHaptic('light');
    setAssets((prev) => prev.filter((a) => a.sym !== sym));
  };

  // Calculate live rebalance delta basket for Node 05
  const rebalanceBasketItems = useMemo<BasketOrderItem[]>(() => {
    return assets.filter(a => a.weightPct > 0).map((a) => {
      const targetVal = (corpusValueINR * a.weightPct) / 100;
      const targetQty = Math.max(0, Math.floor(targetVal / a.price));
      return {
        symbol: a.sym,
        exchange: 'NSE',
        transaction_type: 'BUY',
        quantity: targetQty,
        order_type: 'LIMIT',
        price: a.price,
        product: 'CNC',
      };
    });
  }, [assets, corpusValueINR]);


  const handleLaunchExecution = () => {
    if (onConfirmAndRun) {
      onConfirmAndRun({
        ...strategy,
        portfolio_assets: assets,
        rebalance_cadence: rebalanceCadence,
        drift_tolerance_pct: driftTolerancePct,
        trend_shield_enabled: trendShieldEnabled,
      });
    }
  };

  return (
    <div className="w-full rounded-2xl overflow-hidden font-sans text-xs flex flex-col h-full bg-[var(--qp-bg)] border border-[var(--qp-border)] shadow-xl select-none">
      {/* 🧭 Top Navigation & Controls Bar */}
      <div className="px-3 sm:px-4 py-2 border-b border-[var(--qp-border)] flex items-center justify-between gap-2 shrink-0 bg-[var(--qp-surface)]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg border bg-emerald-500/10 border-emerald-500/30 text-emerald-500 shadow-xs shrink-0">
            <PieChart className="w-4 h-4" />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="font-bold text-[var(--qp-text)] text-sm tracking-tight truncate max-w-[200px] sm:max-w-xs">
              {strategyName}
            </h2>
            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full font-sans text-[9px] font-bold border bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400 shrink-0">
              1-CLICK DEMAT REBALANCER
            </span>
          </div>
        </div>

        {/* View Mode & Confirm Action */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Total Allocation Balanced Pill */}
          <div className={`px-2.5 py-1 rounded-md text-[11px] font-sans font-semibold border flex items-center gap-1.5 ${
            isBalanced
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-500'
          }`}>
            <span className={`w-1.5 h-1.5 rounded-full ${isBalanced ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`} />
            <span>Target: {totalWeight}%</span>
          </div>

          <div className="flex rounded-lg bg-[var(--qp-bg-secondary)] p-0.5 border border-[var(--qp-border)]">
            <button
              type="button"
              onClick={() => setActiveTab('canvas')}
              className={`px-2.5 py-1 rounded-md font-sans text-xs transition cursor-pointer ${
                activeTab === 'canvas'
                  ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-xs border border-[var(--qp-border)]'
                  : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
              }`}
            >
              Canvas
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('json')}
              className={`px-2.5 py-1 rounded-md font-sans text-xs transition cursor-pointer flex items-center gap-1 ${
                activeTab === 'json'
                  ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-xs border border-[var(--qp-border)]'
                  : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
              }`}
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>AST</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleLaunchExecution}
            disabled={!isBalanced || isRunning}
            className="terminal-btn-primary px-3 py-1 text-xs font-semibold flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Run 10-Yr Backtest</span>
          </button>
        </div>
      </div>

      {activeTab === 'canvas' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* 🧭 Hand-Drawn Node Stepper: 1 2 3 4 5 */}
          <div className="px-3 sm:px-4 py-2 border-b border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/50 flex items-center justify-between gap-1 shrink-0 overflow-x-auto no-scrollbar">
            {[
              { id: 1, label: `1. Universe (${assets.length})` },
              { id: 2, label: '2. Target Weights' },
              { id: 3, label: '3. Rebalance Engine' },
              { id: 4, label: '4. Tax & Friction' },
              { id: 5, label: '5. 1-Click Basket' },
            ].map((node) => {
              const active = activeNode === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setActiveNode(node.id);
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer shrink-0 flex items-center gap-1.5 ${
                    active
                      ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-bold shadow-xs border border-[var(--qp-border)]'
                      : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)]/50'
                  }`}
                >
                  <span>{node.label}</span>
                </button>
              );
            })}
          </div>

          {/* ── Main Node Body ── */}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3 sm:p-5 space-y-4">
            {/* ── NODE 01: UNIVERSE SELECTOR ── */}
            {activeNode === 1 && (
              <div className="space-y-4 max-w-3xl mx-auto">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--qp-text)] tracking-tight">
                      Investable Asset Universe
                    </h3>
                    <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                      Select ETFs and blue-chip equities to include in your systematic allocation pool.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsSearchOpen(true)}
                    className="terminal-btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Stock / ETF</span>
                  </button>
                </div>

                {/* Asset Search Modal / Inline Typeahead */}
                {isSearchOpen && (
                  <div className="p-3 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] shadow-md space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[var(--qp-text)]">Select Asset to Add</span>
                      <button
                        type="button"
                        onClick={() => setIsSearchOpen(false)}
                        className="text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] text-xs cursor-pointer"
                      >
                        ✕ Close
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto custom-scrollbar">
                      {DEFAULT_POPULAR_ASSETS.filter((a) => !assets.some((item) => item.sym === a.sym)).map((asset) => (
                        <button
                          key={asset.sym}
                          type="button"
                          onClick={() => handleAddAsset(asset)}
                          className="p-2 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-left transition flex flex-col justify-between cursor-pointer"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-sans font-bold text-xs text-[var(--qp-text)]">{asset.sym}</span>
                            <span className="text-[9px] font-sans px-1 rounded bg-[var(--qp-surface)] text-[var(--qp-text-muted)] border border-[var(--qp-border)]">
                              {asset.category}
                            </span>
                          </div>
                          <span className="text-[10px] text-[var(--qp-text-muted)] truncate mt-1">{asset.name}</span>
                          <span className="font-sans text-[10px] text-emerald-500 font-semibold mt-1">₹{asset.price}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Universe Cards Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {assets.map((asset) => (
                    <div
                      key={asset.sym}
                      className="p-3.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] flex items-center justify-between gap-3 shadow-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-sans font-bold text-sm text-[var(--qp-text)]">{asset.sym}</span>
                          <span className="text-[9px] font-sans px-1.5 py-0.2 rounded bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] font-semibold">
                            {asset.category}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--qp-text-muted)] truncate mt-0.5">{asset.name}</p>
                        <span className="font-sans text-xs text-emerald-600 dark:text-emerald-400 font-bold mt-1 inline-block">
                          LTP: ₹{asset.price.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveAsset(asset.sym)}
                        className="p-1.5 rounded-lg text-[var(--qp-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                        title="Remove from universe"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setActiveNode(2)}
                    className="terminal-btn-primary px-4 py-2 text-xs flex items-center gap-1.5 cursor-pointer font-semibold"
                  >
                    <span>Next: Target Weights</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* ── NODE 02: TARGET WEIGHTS & ALLOCATION ── */}
            {activeNode === 2 && (
              <div className="space-y-4 max-w-3xl mx-auto">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--qp-text)] tracking-tight flex items-center gap-2">
                      <span className="p-1 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20">
                        <Sliders className="w-3.5 h-3.5" />
                      </span>
                      <span>Node 02: Growth Asset Allocation ({assets.length} Assets)</span>
                    </h3>
                    <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                      Active growth basket when market regime is Bullish. Search and add any stock or ETF.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                    <button
                      type="button"
                      onClick={handleEqualWeight}
                      className="px-2.5 py-1 rounded-md text-xs font-medium border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] transition cursor-pointer"
                    >
                      Equal (1/N)
                    </button>
                    <button
                      type="button"
                      onClick={handleInverseVol}
                      className="px-2.5 py-1 rounded-md text-xs font-medium border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] transition cursor-pointer"
                    >
                      Inverse Vol
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsSearchOpen(true)}
                      className="terminal-btn-primary px-3 py-1 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Stock / ETF</span>
                    </button>
                  </div>
                </div>

                {/* Asset Weight Sliders */}
                <div className="space-y-3">
                  {assets.map((asset, index) => {
                    const allocatedINR = Math.round((corpusValueINR * asset.weightPct) / 100);
                    return (
                      <div
                        key={asset.sym}
                        className="p-3.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-2.5 shadow-xs"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-sans font-bold text-sm text-[var(--qp-text)]">{asset.sym}</span>
                            <span className="text-[9px] font-sans px-1.5 py-0.5 rounded bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] font-semibold">
                              {asset.category}
                            </span>
                            <span className="text-[11px] text-[var(--qp-text-muted)] truncate hidden sm:inline">{asset.name}</span>
                            <span className="text-[10px] font-sans text-emerald-500 font-semibold ml-1">
                              LTP: ₹{asset.price.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 font-sans shrink-0">
                            <span className="text-sm font-bold text-[var(--qp-text)]">{asset.weightPct}%</span>
                            <span className="text-[11px] text-[var(--qp-text-muted)]">
                              (₹{allocatedINR.toLocaleString('en-IN')})
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveAsset(asset.sym)}
                              className="p-1 rounded text-[var(--qp-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                              title={`Remove ${asset.sym}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Slider and Step Controls */}
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleWeightChange(index, -5)}
                            className="px-2 py-0.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-xs font-sans font-bold text-[var(--qp-text)] cursor-pointer"
                          >
                            -5%
                          </button>
                          <input
                            type="range"
                            min="0"
                            max="100"
                            step="1"
                            value={asset.weightPct}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setAssets((prev) => {
                                const next = [...prev];
                                next[index] = { ...next[index], weightPct: val };
                                return next;
                              });
                            }}
                            className="flex-1 accent-sky-500 cursor-pointer h-1.5 bg-[var(--qp-bg-secondary)] rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={() => handleWeightChange(index, 5)}
                            className="px-2 py-0.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-xs font-sans font-bold text-[var(--qp-text)] cursor-pointer"
                          >
                            +5%
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Validation Status */}
                <div className={`p-3 rounded-xl border flex items-center justify-between text-xs font-sans ${
                  isBalanced
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-semibold'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-500 font-bold'
                }`}>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Total Allocation: {totalWeight}%</span>
                  </div>
                  {!isBalanced && (
                    <span>Adjust weights to equal exactly 100% before backtest</span>
                  )}
                </div>

                <div className="pt-2 flex justify-between">
                  <button
                    type="button"
                    onClick={() => setActiveNode(1)}
                    className="px-3 py-1.5 rounded-lg border border-[var(--qp-border)] text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer"
                  >
                    ← Previous Node
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveNode(3)}
                    disabled={!isBalanced}
                    className="terminal-btn-primary px-4 py-2 text-xs flex items-center gap-1.5 cursor-pointer font-semibold disabled:opacity-50"
                  >
                    <span>Next: Capital Shield (Node 3)</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* ── NODE 03: REBALANCE SCHEDULE & CORRIDORS ── */}
            {activeNode === 3 && (
              <div className="space-y-4 max-w-3xl mx-auto">
                <div>
                  <h3 className="text-sm font-bold text-[var(--qp-text)] tracking-tight">
                    Rebalance Triggers &amp; Tolerance Corridors
                  </h3>
                  <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                    Define when rebalances execute to prevent unnecessary churn and transaction drag.
                  </p>
                </div>

                {/* Cadence Selector */}
                <div className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-2.5">
                  <span className="text-xs font-bold text-[var(--qp-text)] block">Rebalance Calendar Schedule</span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { id: 'MONTHLY', label: 'Monthly', desc: '1st Trading Day' },
                      { id: 'QUARTERLY', label: 'Quarterly', desc: 'March, June, Sept, Dec' },
                      { id: 'SEMI_ANNUAL', label: 'Semi-Annual', desc: 'Every 6 Months' },
                      { id: 'ANNUAL', label: 'Annual', desc: 'Tax Year End' },
                    ].map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setRebalanceCadence(pill.id as any);
                        }}
                        className={`p-2.5 rounded-lg border text-left transition cursor-pointer flex flex-col justify-between ${
                          rebalanceCadence === pill.id
                            ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-600 dark:text-emerald-400 font-bold shadow-xs'
                            : 'bg-[var(--qp-bg-secondary)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                        }`}
                      >
                        <span className="text-xs font-sans">{pill.label}</span>
                        <span className="text-[10px] opacity-75 mt-0.5">{pill.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tolerance Corridors */}
                <div className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-bold text-[var(--qp-text)] block">Tolerance Corridor Drift Threshold</span>
                      <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                        Only trigger rebalancing if asset weight deviates by more than this corridor.
                      </p>
                    </div>
                    <span className="text-sm font-bold font-sans text-emerald-600 dark:text-emerald-400">
                      ±{driftTolerancePct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="10"
                    step="0.5"
                    value={driftTolerancePct}
                    onChange={(e) => setDriftTolerancePct(Number(e.target.value))}
                    className="w-full accent-emerald-500 cursor-pointer h-1.5 bg-[var(--qp-bg-secondary)] rounded-lg"
                  />
                  <div className="flex justify-between text-[10px] font-sans text-[var(--qp-text-dim)]">
                    <span>±1% (Frequent Rebalance)</span>
                    <span>±5% (Optimal Balance)</span>
                    <span>±10% (Low Churn)</span>
                  </div>
                </div>

                {/* Trend Shield Toggle */}
                <div className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] flex items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-bold text-[var(--qp-text)] block">200-Day SMA Trend Shield</span>
                    <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                      De-risks equity sleeve into LiquidBeES whenever Nifty 50 closes below its 200-day moving average.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setTrendShieldEnabled(!trendShieldEnabled);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-sans font-bold transition cursor-pointer border ${
                      trendShieldEnabled
                        ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                        : 'bg-[var(--qp-bg-secondary)] border-[var(--qp-border)] text-[var(--qp-text-muted)]'
                    }`}
                  >
                    {trendShieldEnabled ? 'SHIELD ACTIVE' : 'SHIELD OFF'}
                  </button>
                </div>

                <div className="pt-2 flex justify-between">
                  <button
                    type="button"
                    onClick={() => setActiveNode(2)}
                    className="px-3 py-1.5 rounded-lg border border-[var(--qp-border)] text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer"
                  >
                    ← Back to Weights
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveNode(4)}
                    className="terminal-btn-primary px-4 py-2 text-xs flex items-center gap-1.5 cursor-pointer font-semibold"
                  >
                    <span>Next: Tax &amp; Friction</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* ── NODE 04: TAX & FRICTION OPTIMIZATION ── */}
            {activeNode === 4 && (
              <div className="space-y-4 max-w-3xl mx-auto">
                <div>
                  <h3 className="text-sm font-bold text-[var(--qp-text)] tracking-tight">
                    Friction &amp; Indian Tax Guard
                  </h3>
                  <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                    Maximize post-tax compounding by reducing STCG drag and eliminating sub-scale transactions.
                  </p>
                </div>

                {/* Tax Status Card */}
                <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 font-sans">
                      LTCG TAX REVIEW
                    </span>
                  </div>
                  <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                    Review each lot’s holding period and tax treatment before trading. Quarterly reviews and drift limits can reduce unnecessary turnover, but they do not guarantee long-term capital-gains eligibility or a specific tax rate.
                  </p>
                </div>

                {/* Minimum Order Floor */}
                <div className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-2.5">
                  <span className="text-xs font-bold text-[var(--qp-text)] block">Minimum Transaction Size Floor</span>
                  <p className="text-[11px] text-[var(--qp-text-muted)]">
                    Suppresses micro-orders smaller than this threshold to avoid flat ₹20 DP/brokerage charges.
                  </p>
                  <div className="flex items-center gap-2">
                    {[1000, 2000, 5000].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setMinTradeFloorINR(val);
                        }}
                        className={`px-3 py-1.5 rounded-lg border font-sans text-xs transition cursor-pointer ${
                          minTradeFloorINR === val
                            ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] font-bold shadow-xs'
                            : 'bg-[var(--qp-bg-secondary)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                        }`}
                      >
                        ₹{val.toLocaleString('en-IN')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 flex justify-between">
                  <button
                    type="button"
                    onClick={() => setActiveNode(3)}
                    className="px-3 py-1.5 rounded-lg border border-[var(--qp-border)] text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer"
                  >
                    ← Back to Corridors
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveNode(5)}
                    className="terminal-btn-primary px-4 py-2 text-xs flex items-center gap-1.5 cursor-pointer font-semibold"
                  >
                    <span>Next: 1-Click Basket</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* ── NODE 05: 1-CLICK BROKER EXECUTION RAIL ── */}
            {activeNode === 5 && (
              <div className="space-y-4 max-w-3xl mx-auto">
                <div>
                  <h3 className="text-sm font-bold text-[var(--qp-text)] tracking-tight">
                    Non-Custodial Broker Basket Dispatch
                  </h3>
                  <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                    Pre-calculated target-order legs for review in Kite, or manual entry in another broker. This is not a holdings-derived rebalance.
                  </p>
                </div>

                {/* Portfolio Sizing Input */}
                <div className="p-3.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-[var(--qp-text)]">Total Portfolio Corpus (INR):</span>
                  <input
                    type="number"
                    step="50000"
                    value={corpusValueINR}
                    onChange={(e) => setCorpusValueINR(Math.max(10000, Number(e.target.value)))}
                    className="w-36 px-2.5 py-1 text-right rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] font-sans text-xs font-bold text-[var(--qp-text)] focus:outline-none"
                  />
                </div>

                {/* Live Basket Order Preview Sheet */}
                <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] overflow-hidden shadow-xs">
                  <div className="px-3 py-2 bg-[var(--qp-bg-secondary)] border-b border-[var(--qp-border)] flex items-center justify-between text-[11px] font-sans text-[var(--qp-text-muted)]">
                    <span>Generated Basket Legs ({rebalanceBasketItems.length} Orders)</span>
                    <span>Product: CNC Delivery</span>
                  </div>
                  <div className="divide-y divide-[var(--qp-border)] max-h-60 overflow-y-auto custom-scrollbar">
                    {rebalanceBasketItems.map((item, idx) => {
                      const totalVal = item.quantity * (item.price || 0);
                      return (
                        <div key={idx} className="p-3 flex items-center justify-between gap-2 text-xs font-sans">
                          <div className="flex items-center gap-2">
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                              BUY
                            </span>
                            <span className="font-bold text-[var(--qp-text)]">{item.symbol}</span>
                            <span className="text-[11px] text-[var(--qp-text-muted)]">({item.quantity} Qty @ ₹{item.price})</span>
                          </div>
                          <span className="font-bold text-[var(--qp-text)]">₹{totalVal.toLocaleString('en-IN')}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 1-Click Action Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <Link href="/portfolio/baskets" className="py-3 px-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] text-xs font-bold text-[var(--qp-text)] flex items-center justify-center">Prepare on Zerodha Kite</Link>
                  <a
                    href="https://web.dhan.co"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-3 px-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-xs font-bold text-[var(--qp-text)] flex items-center justify-center gap-2 transition cursor-pointer shadow-xs"
                  >
                    <span>Open Dhan for manual entry</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                {/* Non-Custodial Safety Guarantee */}
                <div className="p-3 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-start gap-2 text-[11px] text-[var(--qp-text-muted)]">
                  <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[var(--qp-text)] font-semibold">100% Non-Custodial Safety:</strong> Crucible never takes custody of funds. Basket orders are reviewed and approved by you inside your official broker application.
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ── JSON AST VIEW ── */
        <div className="flex-1 min-h-0 p-4 overflow-y-auto custom-scrollbar bg-black/90 text-zinc-200 font-sans text-[11px]">
          <pre className="select-text leading-relaxed">
            {JSON.stringify(
              {
                strategy_name: strategyName,
                engine_archetype: 'IN_ARCH_07_CROSS_SECTIONAL_FACTOR_ROTATION',
                portfolio_assets: assets,
                rebalance_rules: {
                  cadence: rebalanceCadence,
                  drift_tolerance_pct: driftTolerancePct,
                  trend_shield_200_dma: trendShieldEnabled,
                  min_order_floor_inr: minTradeFloorINR,
                },
                execution: {
                  rail: '1_CLICK_DEMAT_BASKET',
                  brokers: ['Zerodha Kite Publisher', 'Dhan manual broker entry'],
                },
              },
              null,
              2
            )}
          </pre>
        </div>
      )}
    </div>
  );
}
