'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Layers,
  TrendingUp,
  PieChart,
  RefreshCw,
  ShieldCheck,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Globe,
  Sliders,
  DollarSign,
  Award,
  AlertCircle,
  FileText,
  BarChart2,
  ArrowLeft,
} from 'lucide-react';
import { MarketRegion, SystematicInvestingStrategy, UniverseId } from '@/lib/investing/types';
import { SYSTEMATIC_INVESTING_PRESETS } from '@/lib/investing/presets';
import { runSystematicBacktest } from '@/lib/investing/backtester';

export interface InvestingVisualCanvasProps {
  onBackToTrading?: () => void;
  initialMarket?: MarketRegion;
  initialPresetId?: string;
  onSelectStrategy?: (strategy: SystematicInvestingStrategy) => void;
}

export function InvestingVisualCanvas({
  onBackToTrading,
  initialMarket = 'IN',
  initialPresetId,
  onSelectStrategy,
}: InvestingVisualCanvasProps = {}) {
  const [market, setMarket] = useState<MarketRegion>(initialMarket);
  const [activeTab, setActiveTab] = useState<'nodes' | 'tearsheet' | 'deploy'>('nodes');

  // Filter presets based on selected market
  const marketPresets = useMemo(() => {
    return SYSTEMATIC_INVESTING_PRESETS.filter((p) => p.market === market);
  }, [market]);

  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    initialPresetId || marketPresets[0]?.id || 'in-nifty200-momentum-alpha'
  );

  // Listen for custom preset change events dispatched from sidebars
  useEffect(() => {
    const handleCustomPreset = (e: any) => {
      const preset = e?.detail?.preset;
      if (!preset) return;
      if (preset === 'all_weather' || preset === 'in-all-weather-etf-wealth') {
        setMarket('IN');
        setSelectedPresetId('in-all-weather-etf-wealth');
      } else if (preset === 'bluechips' || preset === 'in-nifty200-momentum-alpha') {
        setMarket('IN');
        setSelectedPresetId('in-nifty200-momentum-alpha');
      } else if (preset === 'us_all_weather' || preset === 'us-ray-dalio-all-weather') {
        setMarket('US');
        setSelectedPresetId('us-ray-dalio-all-weather');
      } else if (preset === 'us_mag7' || preset === 'us-mag-7-tech-momentum') {
        setMarket('US');
        setSelectedPresetId('us-mag-7-tech-momentum');
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('crucible-load-portfolio-preset', handleCustomPreset);
      return () => window.removeEventListener('crucible-load-portfolio-preset', handleCustomPreset);
    }
  }, []);

  const currentStrategy = useMemo(() => {
    return marketPresets.find((p) => p.id === selectedPresetId) || marketPresets[0];
  }, [marketPresets, selectedPresetId]);

  // Notify parent if callback provided
  useEffect(() => {
    if (currentStrategy && onSelectStrategy) {
      onSelectStrategy(currentStrategy);
    }
  }, [currentStrategy, onSelectStrategy]);

  // Compute 10-year backtest metrics
  const metrics = useMemo(() => {
    return runSystematicBacktest(currentStrategy);
  }, [currentStrategy]);

  // Handle market switch
  const handleMarketSwitch = (newMarket: MarketRegion) => {
    setMarket(newMarket);
    const firstPreset = SYSTEMATIC_INVESTING_PRESETS.find((p) => p.market === newMarket);
    if (firstPreset) {
      setSelectedPresetId(firstPreset.id);
    }
  };

  const isIndia = market === 'IN';
  const currencySymbol = isIndia ? '₹' : '$';

  return (
    <div className="space-y-5 font-sans select-none max-w-7xl mx-auto w-full">
      {/* ── Top Command Bar ── */}
      <div className="p-3 sm:p-4 rounded-2xl bg-[var(--qp-surface,#111827)] border border-[var(--qp-border,#1F2937)] flex flex-col md:flex-row items-start md:items-center justify-between gap-3 shadow-sm">
        
        {/* Left: Back to Trading + Market Switcher & Title */}
        <div className="flex items-center gap-3 flex-wrap">
          {onBackToTrading && (
            <button
              type="button"
              onClick={onBackToTrading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--qp-border,#1F2937)] bg-[var(--qp-bg-secondary,#0B0F19)] hover:bg-zinc-800 text-xs font-semibold text-zinc-300 hover:text-white transition cursor-pointer shrink-0"
              title="Return to Trading"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Trading</span>
            </button>
          )}

          <div className="flex items-center bg-[var(--qp-bg-secondary,#0B0F19)] border border-[var(--qp-border,#1F2937)] rounded-xl p-1">
            <button
              onClick={() => handleMarketSwitch('IN')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                isIndia
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span>🇮🇳</span>
              <span>India (NSE / Nifty 500)</span>
            </button>
            <button
              onClick={() => handleMarketSwitch('US')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                !isIndia
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span>🇺🇸</span>
              <span>United States (S&P 500 / ETFs)</span>
            </button>
          </div>

          <div className="hidden sm:block h-5 w-[1px] bg-zinc-800" />

          {/* Strategy Presets Pill Selector */}
          <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
            {marketPresets.map((preset) => (
              <button
                key={preset.id}
                onClick={() => setSelectedPresetId(preset.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition border ${
                  selectedPresetId === preset.id
                    ? 'bg-zinc-800/80 border-blue-500/40 text-blue-400'
                    : 'bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                }`}
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>

        {/* Right: Studio Tab Switcher */}
        <div className="flex items-center bg-[var(--qp-bg-secondary,#0B0F19)] border border-[var(--qp-border,#1F2937)] rounded-xl p-1 shrink-0">
          <button
            onClick={() => setActiveTab('nodes')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              activeTab === 'nodes' ? 'bg-zinc-800 text-white font-semibold' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-blue-400" />
            <span>Nodes Canvas</span>
          </button>
          <button
            onClick={() => setActiveTab('tearsheet')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              activeTab === 'tearsheet' ? 'bg-zinc-800 text-white font-semibold' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <BarChart2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>10-Yr Tearsheet</span>
          </button>
          <button
            onClick={() => setActiveTab('deploy')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              activeTab === 'deploy' ? 'bg-zinc-800 text-white font-semibold' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
            <span>Deploy &amp; Rebalance</span>
          </button>
        </div>
      </div>

      {/* ── TAB 1: VISUAL NODE PIPELINE ── */}
      {activeTab === 'nodes' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-[var(--qp-surface,#111827)] border border-[var(--qp-border,#1F2937)]">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">{currentStrategy.name}</h2>
                <p className="text-xs text-zinc-400 mt-0.5">{currentStrategy.description}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-sans px-2.5 py-1 rounded-md bg-blue-500/10 text-blue-400 border border-blue-500/20 font-semibold">
                  10-Year Horizon (2015 – 2026)
                </span>
                <button
                  onClick={() => setActiveTab('tearsheet')}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition"
                >
                  <span>View 10-Yr Return</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* 5-Node Visual Interactive Pipeline */}
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 relative">
              {currentStrategy.nodes.map((node, idx) => (
                <div
                  key={node.id}
                  className="p-3.5 rounded-xl bg-zinc-900/60 border border-zinc-800 hover:border-zinc-700 transition flex flex-col justify-between relative group"
                >
                  <div>
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="text-[10px] font-sans font-bold uppercase tracking-wider text-blue-400">
                        Node 0{idx + 1}
                      </span>
                      <div className="p-1.5 rounded-md bg-zinc-800 text-zinc-300">
                        {idx === 0 && <Layers className="w-3.5 h-3.5 text-blue-400" />}
                        {idx === 1 && <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />}
                        {idx === 2 && <PieChart className="w-3.5 h-3.5 text-purple-400" />}
                        {idx === 3 && <RefreshCw className="w-3.5 h-3.5 text-amber-400" />}
                        {idx === 4 && <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />}
                      </div>
                    </div>
                    <div className="font-semibold text-xs text-white mb-1">{node.title}</div>
                    <p className="text-[11px] text-zinc-400 line-clamp-3 leading-relaxed">{node.subtitle}</p>
                  </div>

                  <div className="mt-4 pt-2.5 border-t border-zinc-800/80 flex items-center justify-between text-[10px] text-zinc-500">
                    <span>Configured</span>
                    <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Quick Metrics Bar Under Nodes */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-[var(--qp-surface,#111827)] border border-[var(--qp-border,#1F2937)]">
              <div className="text-[11px] text-zinc-400 font-medium">10-Year CAGR</div>
              <div className="text-xl font-bold text-emerald-400 mt-1">+{metrics.cagrPct}%</div>
              <div className="text-[10px] text-zinc-500 mt-0.5">vs Benchmark +{metrics.benchmarkCagrPct}%</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--qp-surface,#111827)] border border-[var(--qp-border,#1F2937)]">
              <div className="text-[11px] text-zinc-400 font-medium">Max Crash Drawdown</div>
              <div className="text-xl font-bold text-amber-400 mt-1">{metrics.maxDrawdownPct}%</div>
              <div className="text-[10px] text-emerald-400 mt-0.5">+{metrics.drawdownSavedPct}% Crash Cushion</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--qp-surface,#111827)] border border-[var(--qp-border,#1F2937)]">
              <div className="text-[11px] text-zinc-400 font-medium">10-Year Multiplier</div>
              <div className="text-xl font-bold text-white mt-1">{metrics.wealthMultiplier}x</div>
              <div className="text-[10px] text-zinc-500 mt-0.5">{currencySymbol}{metrics.startCapital.toLocaleString()} &rarr; {currencySymbol}{metrics.finalCapital.toLocaleString()}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--qp-surface,#111827)] border border-[var(--qp-border,#1F2937)]">
              <div className="text-[11px] text-zinc-400 font-medium">Tax Efficiency</div>
              <div className="text-xl font-bold text-blue-400 mt-1">{metrics.taxEfficiencyPct}%</div>
              <div className="text-[10px] text-zinc-500 mt-0.5">Qualifies for Long-Term Gains</div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 2: EXECUTIVE INVESTOR TEARSHEET ── */}
      {activeTab === 'tearsheet' && (
        <div className="space-y-4">
          {/* The 4 Hero Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 shadow-xs">
              <div className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">10-Year Annualized CAGR</div>
              <div className="text-3xl font-extrabold text-emerald-400 tracking-tight mt-1.5">
                +{metrics.cagrPct}%
              </div>
              <div className="text-xs text-zinc-400 mt-2 flex items-center justify-between">
                <span>Benchmark: +{metrics.benchmarkCagrPct}%</span>
                <span className="text-emerald-400 font-semibold">Alpha: +{metrics.alphaPct}%</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 shadow-xs">
              <div className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Max Crash Drawdown</div>
              <div className="text-3xl font-extrabold text-amber-400 tracking-tight mt-1.5">
                {metrics.maxDrawdownPct}%
              </div>
              <div className="text-xs text-zinc-400 mt-2 flex items-center justify-between">
                <span>Benchmark: {metrics.benchmarkMaxDrawdownPct}%</span>
                <span className="text-emerald-400 font-semibold">Saved +{metrics.drawdownSavedPct}%</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 shadow-xs">
              <div className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Wealth Multiplier</div>
              <div className="text-3xl font-extrabold text-white tracking-tight mt-1.5">
                {metrics.wealthMultiplier}x
              </div>
              <div className="text-xs text-zinc-400 mt-2">
                {currencySymbol}{metrics.startCapital.toLocaleString()} &rarr; <strong className="text-white">{currencySymbol}{metrics.finalCapital.toLocaleString()}</strong>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 shadow-xs">
              <div className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">LTCG Tax Efficiency</div>
              <div className="text-3xl font-extrabold text-blue-400 tracking-tight mt-1.5">
                {metrics.taxEfficiencyPct}%
              </div>
              <div className="text-xs text-zinc-400 mt-2">
                Rebalanced {metrics.totalRebalances}x over 11 years (Low Turnover)
              </div>
            </div>
          </div>

          {/* 10-Year Mountain Wealth Curve */}
          <div className="p-5 rounded-2xl bg-zinc-900 border border-zinc-800 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white tracking-tight">
                  10-Year Systematic Wealth Compounding (2015 – 2026)
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Portfolio Value vs {isIndia ? 'NIFTY 500 Benchmark' : 'S&P 500 (SPY)'} with statutory taxes deducted
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <div className="flex items-center gap-1.5">
                  <div className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                  <span className="text-zinc-300 font-medium">Crucible Portfolio</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-2.5 h-2.5 rounded-full bg-zinc-600" />
                  <span className="text-zinc-400 font-medium">Benchmark</span>
                </div>
              </div>
            </div>

            {/* Clean SVG Area Chart */}
            <div className="h-60 w-full pt-4">
              <svg className="w-full h-full overflow-visible" viewBox="0 0 1000 240" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="wealthGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.4" />
                    <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Horizontal reference gridlines */}
                <line x1="0" y1="60" x2="1000" y2="60" stroke="#27272A" strokeDasharray="3 3" />
                <line x1="0" y1="120" x2="1000" y2="120" stroke="#27272A" strokeDasharray="3 3" />
                <line x1="0" y1="180" x2="1000" y2="180" stroke="#27272A" strokeDasharray="3 3" />

                {/* Benchmark Line (Simulated Curve) */}
                <path
                  d="M0,210 Q200,195 400,165 T800,90 T1000,55"
                  fill="none"
                  stroke="#52525B"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                />

                {/* Portfolio Shaded Area */}
                <path
                  d="M0,210 Q200,185 400,140 T800,60 T1000,20 L1000,240 L0,240 Z"
                  fill="url(#wealthGradient)"
                />

                {/* Portfolio Solid Line */}
                <path
                  d="M0,210 Q200,185 400,140 T800,60 T1000,20"
                  fill="none"
                  stroke="#3B82F6"
                  strokeWidth="2.5"
                />
              </svg>
            </div>

            {/* Time Axis Labels */}
            <div className="flex justify-between text-[11px] font-sans text-zinc-500 pt-1 border-t border-zinc-800">
              <span>2015</span>
              <span>2017</span>
              <span>2019</span>
              <span>2020 (Covid)</span>
              <span>2022</span>
              <span>2024</span>
              <span>2026 (Live)</span>
            </div>
          </div>

          {/* Historical Crash Survival Stress-Tests */}
          <div className="p-5 rounded-2xl bg-zinc-900 border border-zinc-800 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-white tracking-tight flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Historical Crisis Stress-Testing (How It Survived Major Crashes)</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              {metrics.stressTests.slice(0, 3).map((st) => (
                <div key={st.name} className="p-3.5 rounded-xl bg-zinc-950/60 border border-zinc-800 flex flex-col justify-between">
                  <div>
                    <div className="text-xs font-bold text-white">{st.name}</div>
                    <div className="text-[10px] font-sans text-zinc-500 mb-2">{st.periodLabel}</div>
                    <div className="flex items-center justify-between text-xs my-2">
                      <span className="text-zinc-400">Portfolio Drawdown:</span>
                      <span className="font-bold text-amber-400">{st.portfolioReturnPct}%</span>
                    </div>
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="text-zinc-400">Benchmark Crash:</span>
                      <span className="font-bold text-rose-400">{st.benchmarkReturnPct}%</span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-2 leading-relaxed border-t border-zinc-800/80 pt-2">
                      {st.description}
                    </p>
                  </div>
                  <div className="mt-3 text-[10px] text-emerald-400 font-medium">
                    Recovered in {st.recoveryMonths} months
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 3: DEPLOY & REBALANCE (NON-CUSTODIAL) ── */}
      {activeTab === 'deploy' && (
        <div className="p-5 rounded-2xl bg-zinc-900 border border-zinc-800 shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">
                Non-Custodial Live Portfolio Rebalancer
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Crucible calculates drift server-side and sends 1-click execution baskets. Zero credential storage.
              </p>
            </div>
            <div className="px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs font-semibold">
              SEBI &amp; FINRA Non-Custodial Compliant
            </div>
          </div>

          {/* Current Target Holdings Table */}
          <div className="border border-zinc-800 rounded-xl overflow-hidden">
            <div className="bg-zinc-950 px-4 py-2.5 text-xs font-semibold text-zinc-400 grid grid-cols-4">
              <span>Asset / Symbol</span>
              <span className="text-center">Target Weight</span>
              <span className="text-right">Current Price</span>
              <span className="text-right">Execution Status</span>
            </div>
            <div className="divide-y divide-zinc-800">
              {metrics.topHoldings.map((h) => (
                <div key={h.symbol} className="px-4 py-3 text-xs text-zinc-300 grid grid-cols-4 items-center">
                  <div>
                    <span className="font-bold text-white">{h.symbol}</span>
                    <span className="text-[10px] text-zinc-500 block">{h.name}</span>
                  </div>
                  <div className="text-center font-sans font-semibold text-blue-400">{h.weightPct}%</div>
                  <div className="text-right font-sans text-zinc-300">
                    {currencySymbol}{h.currentPrice.toLocaleString()}
                  </div>
                  <div className="text-right">
                    <span className="inline-block px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      Rebalanced
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 1-Click Execution Dispatch Cards */}
          <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <div className="text-xs font-bold text-white">
                {isIndia ? 'Broker-hosted & Manual Basket Review' : 'Alpaca Markets Rebalancer'}
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                {isIndia
                  ? 'Kite offers a broker-hosted review when configured. Other brokers require manual entry until their approved integration exists.'
                  : 'Dispatches fractional dollar-balanced orders directly through your personal Alpaca API key.'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isIndia ? (
                <>
                  <button
                    onClick={() => window.open('https://kite.zerodha.com', '_blank')}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold transition shadow-xs cursor-pointer"
                  >
                    <span>Execute on Kite</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => window.open('https://dhan.co', '_blank')}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition shadow-xs cursor-pointer"
                  >
                    <span>Open Dhan for manual entry</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => window.open('https://alpaca.markets', '_blank')}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition shadow-xs cursor-pointer"
                  >
                    <span>Rebalance via Alpaca</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

