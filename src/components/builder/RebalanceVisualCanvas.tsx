'use client';

import React, { useState, useMemo } from 'react';
import {
  PieChart,
  Layers,
  Sparkles,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Sliders,
  DollarSign,
  Plus,
  Trash2,
  ExternalLink,
  ChevronRight,
  Info,
  Scale,
  Activity,
  Play,
  Loader2,
  Check,
} from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import Link from 'next/link';
import { deployIndiaPortfolioProposal, fetchIndiaResearchReleases, runIndiaPortfolioResearch, type IndiaResearchReleaseOption } from '@/lib/universe/portfolio-client';
import { IndiaPortfolioResearchResult } from '@/components/portfolio/IndiaPortfolioResearchResult';

export interface RebalanceVisualCanvasProps {
  strategy: any;
  onStrategyUpdated?: (updated: any) => void;
  onRunBacktest?: () => void;
  executionSupported?: boolean;
  isRunningBacktest?: boolean;
}

const QUICK_ETFS = [
  { sym: 'NIFTYBEES', name: 'Nifty 50 ETF', category: 'ETF', price: 265 },
  { sym: 'GOLDBEES', name: 'Gold BeES ETF', category: 'GOLD', price: 74 },
  { sym: 'LIQUIDBEES', name: 'Liquid Debt ETF', category: 'DEBT', price: 1000 },
  { sym: 'JUNIORBEES', name: 'Nifty Next 50', category: 'ETF', price: 720 },
  { sym: 'BANKBEES', name: 'Bank Nifty ETF', category: 'ETF', price: 540 },
  { sym: 'ITBEES', name: 'Nifty IT ETF', category: 'ETF', price: 42 },
  { sym: 'SPY', name: 'S&P 500 ETF', category: 'ETF', price: 585 },
  { sym: 'TLT', name: '20+ Yr Treasury', category: 'DEBT', price: 92 },
  { sym: 'GLD', name: 'SPDR Gold ETF', category: 'GOLD', price: 245 },
];

export function RebalanceVisualCanvas({
  strategy,
  onStrategyUpdated,
  onRunBacktest,
  isRunningBacktest = false,
  executionSupported = false,
}: RebalanceVisualCanvasProps) {
  const isUS = Boolean(
    strategy?.market?.exchange === 'NYSE' ||
    strategy?.market?.exchange === 'NASDAQ' ||
    strategy?.schema_version?.includes('US')
  );

  const initialAssets = useMemo(() => {
    if (Array.isArray(strategy?.portfolio_assets) && strategy.portfolio_assets.length > 0) {
      return strategy.portfolio_assets;
    }
    return [
      { sym: 'NIFTYBEES', name: 'Nippon India Nifty 50 ETF', category: 'ETF', price: 265, weightPct: 50 },
      { sym: 'GOLDBEES', name: 'Nippon India Gold BeES ETF', category: 'GOLD', price: 74, weightPct: 30 },
      { sym: 'LIQUIDBEES', name: 'Nippon India Liquid ETF', category: 'DEBT', price: 1000, weightPct: 20 },
    ];
  }, [strategy]);

  const [assets, setAssets] = useState<any[]>(initialAssets);
  const [cadence, setCadence] = useState<string>(strategy?.rebalance_cadence || 'MONTHLY');
  const [driftPct, setDriftPct] = useState<number>(Number(strategy?.drift_tolerance_pct ?? 5.0));
  const [cashReservePct, setCashReservePct] = useState<number>(Number(strategy?.rebalance_policy?.cash_reserve_weight ?? 0) * 100);
  const [trendShield, setTrendShield] = useState<boolean>(strategy?.trend_shield_enabled === true);
  const [capital, setCapital] = useState<number>(Number(strategy?.risk_management?.initial_capital || (isUS ? 25000 : 500000)));
  const [copiedLink, setCopiedLink] = useState(false);
  const [releases, setReleases] = useState<IndiaResearchReleaseOption[]>([]);
  const [selectedReleaseId, setSelectedReleaseId] = useState('');
  const [researchResult, setResearchResult] = useState<any>(null);
  const [deployment, setDeployment] = useState<any>(null);
  const [deploying, setDeploying] = useState(false);
  const [researchError, setResearchError] = useState<string | null>(null);
  const [researchLoading, setResearchLoading] = useState(false);
  const [period, setPeriod] = useState({ start_date: '', end_date: '', warmup_date: '' });

  // Sync internal state if strategy changes externally
  React.useEffect(() => {
    if (Array.isArray(strategy?.portfolio_assets) && strategy.portfolio_assets.length > 0) {
      setAssets(strategy.portfolio_assets);
    }
    if (strategy?.rebalance_cadence) setCadence(strategy.rebalance_cadence);
    if (strategy?.drift_tolerance_pct !== undefined) setDriftPct(Number(strategy.drift_tolerance_pct));
    if (strategy?.rebalance_policy?.cash_reserve_weight !== undefined) setCashReservePct(Number(strategy.rebalance_policy.cash_reserve_weight) * 100);
    if (strategy?.trend_shield_enabled !== undefined) setTrendShield(strategy.trend_shield_enabled);
  }, [strategy]);

  React.useEffect(() => {
    if (isUS) return;
    void fetchIndiaResearchReleases().then(items => {
      setReleases(items);
      if (items[0]) {
        setSelectedReleaseId(`${items[0].dataset_id}:${items[0].release_hash}`);
        setPeriod(current => ({ ...current, end_date: items[0].period_end }));
      }
    }).catch(error => setResearchError(error instanceof Error ? error.message : 'Research releases could not be loaded.'));
  }, [isUS]);

  const totalWeight = useMemo(() => {
    return assets.reduce((sum, a) => sum + (Number(a.weightPct) || 0), 0);
  }, [assets]);

  const isWeightValid = Math.abs(totalWeight + cashReservePct - 100) < 0.000001;

  const handleWeightChange = (index: number, newWeight: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(newWeight)));
    const updated = [...assets];
    updated[index] = { ...updated[index], weightPct: clamped };
    setAssets(updated);
    notifyChange(updated, cadence, driftPct, trendShield, capital, cashReservePct);
  };

  const handleCadenceChange = (newCadence: string) => {
    setCadence(newCadence);
    triggerHaptic('selection');
    notifyChange(assets, newCadence, driftPct, trendShield, capital, cashReservePct);
  };

  const handleDriftChange = (newDrift: number) => {
    setDriftPct(newDrift);
    triggerHaptic('selection');
    notifyChange(assets, cadence, newDrift, trendShield, capital, cashReservePct);
  };

  const handleTrendShieldToggle = () => {
    const nextVal = !trendShield;
    setTrendShield(nextVal);
    triggerHaptic('selection');
    notifyChange(assets, cadence, driftPct, nextVal, capital, cashReservePct);
  };

  const handleRemoveAsset = (index: number) => {
    if (assets.length <= 1) return;
    triggerHaptic('medium');
    const updated = assets.filter((_, idx) => idx !== index);
    setAssets(updated);
    notifyChange(updated, cadence, driftPct, trendShield, capital, cashReservePct);
  };

  const handleAddQuickAsset = (etf: typeof QUICK_ETFS[0]) => {
    if (assets.some(a => a.sym === etf.sym)) return;
    triggerHaptic('selection');
    const updated = [
      ...assets,
      {
        sym: etf.sym,
        name: etf.name,
        category: etf.category,
        price: etf.price,
        weightPct: 0,
      },
    ];
    setAssets(updated);
    notifyChange(updated, cadence, driftPct, trendShield, capital, cashReservePct);
  };

  const handleEqualWeight = () => {
    triggerHaptic('heavy');
    const eq = Math.floor(100 / assets.length);
    const updated = assets.map((a, idx) => ({
      ...a,
      weightPct: idx === assets.length - 1 ? 100 - eq * (assets.length - 1) : eq,
    }));
    setAssets(updated);
    notifyChange(updated, cadence, driftPct, trendShield, capital, cashReservePct);
  };

  const handleNormalizeWeights = () => {
    triggerHaptic('heavy');
    const currentSum = assets.reduce((s, a) => s + (a.weightPct || 0), 0);
    if (currentSum <= 0) {
      handleEqualWeight();
      return;
    }
    let running = 0;
    const updated = assets.map((a, idx) => {
      if (idx === assets.length - 1) {
        return { ...a, weightPct: Math.max(0, 100 - running) };
      }
      const proportional = Math.round(((a.weightPct || 0) / currentSum) * 100);
      running += proportional;
      return { ...a, weightPct: proportional };
    });
    setAssets(updated);
    notifyChange(updated, cadence, driftPct, trendShield, capital, cashReservePct);
  };

  const notifyChange = (
    currentAssets: any[],
    currentCadence: string,
    currentDrift: number,
    currentShield: boolean,
    currentCapital: number,
    currentCashReservePct: number,
  ) => {
    if (!onStrategyUpdated) return;
    const updatedStrategy = {
      ...strategy,
      config_type: 'PORTFOLIO_REBALANCE',
      market_segment: 'etfs',
      asset_class: 'etfs',
      symbol: 'PORTFOLIO_REBALANCE',
      asset: 'PORTFOLIO_REBALANCE',
      portfolio_assets: currentAssets,
      rebalance_cadence: currentCadence,
      drift_tolerance_pct: currentDrift,
      trend_shield_enabled: currentShield,
      rebalance_policy: { cash_reserve_weight: (currentCashReservePct / 100).toString(), minimum_trade_value: '100' },
      risk_management: {
        ...(strategy?.risk_management || {}),
        initial_capital: currentCapital,
      },
    };
    onStrategyUpdated(updatedStrategy);
  };

  const runResearch = async () => {
    const release = releases.find(item => `${item.dataset_id}:${item.release_hash}` === selectedReleaseId);
    if (!release) { setResearchError('Select an approved immutable research release. No public or synthetic fallback is available.'); return; }
    if (!period.start_date || !period.end_date || !period.warmup_date) { setResearchError('Choose a completed warmup session and a covered research window.'); return; }
    setResearchLoading(true); setResearchError(null); setResearchResult(null);
    try {
      const result = await runIndiaPortfolioResearch({
        strategy: { ...strategy, portfolio_assets: assets, rebalance_cadence: cadence, drift_tolerance_pct: driftPct, trend_shield_enabled: trendShield, rebalance_policy: { cash_reserve_weight: (cashReservePct / 100).toString(), minimum_trade_value: '100' }, risk_management: { ...(strategy?.risk_management || {}), initial_capital: capital } },
        release, period, initialCapital: String(capital),
      });
      setResearchResult({ ...result, __listings: release.listing_records });
      setDeployment(null);
    } catch (error) { setResearchError(error instanceof Error ? error.message : 'Portfolio research failed.'); }
    finally { setResearchLoading(false); }
  };

  // Zerodha Kite 1-Click Basket link (enforce valid 100% allocation guard)
  const hasKiteBasket = !isUS && isWeightValid && assets.some(a => a.weightPct > 0);

  const currencySymbol = isUS ? '$' : '₹';

  return (
    <div className="flex-1 flex flex-col h-full bg-[var(--qp-bg)] overflow-y-auto custom-scrollbar p-3 sm:p-5 font-sans space-y-4">
      {/* ── Top Header Banner ── */}
      <div className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[10px] font-sans font-semibold tracking-wider uppercase text-emerald-600 dark:text-emerald-400">
              Systematic Asset Allocation &amp; Rebalancer
            </span>
          </div>
          <h2 className="text-sm sm:text-base font-bold text-[var(--qp-text)]">
            {strategy?.strategy_name || strategy?.meta?.name || strategy?.strategyName || 'Multi-Asset Rebalance Portfolio'}
          </h2>
          <p className="text-xs text-[var(--qp-text-muted)] line-clamp-1">
            {strategy?.plain_english_summary || strategy?.meta?.description || 'Non-custodial systematic rebalancing with automated drift tolerance and capital shield.'}
          </p>
        </div>

        {/* Quick Badges & Equal Weight Action */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleEqualWeight}
            className="px-2.5 py-1 rounded-lg text-xs font-sans font-medium border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] transition cursor-pointer"
            title="Distribute 100% equally across all constituent holdings"
          >
            Equal Weight (1/N)
          </button>
          <div
            className={`px-2.5 py-1 rounded-lg text-xs font-sans font-bold border ${
              isWeightValid
                ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                : 'bg-amber-500/10 text-amber-500 border-amber-500/20'
            }`}
          >
            {totalWeight}% Targets · {cashReservePct}% Cash
          </div>
        </div>
      </div>

      {/* ── Visual Allocation Bar ── */}
      <div className="p-3 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-2 shrink-0">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--qp-text)]">Asset Weight Distribution</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleEqualWeight}
              className="text-[11px] font-sans text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] underline cursor-pointer"
            >
              Equalize (1/N)
            </button>
            <span className="text-[11px] font-sans text-[var(--qp-text-muted)]">•</span>
            <span className="text-[11px] font-sans text-[var(--qp-text-muted)]">{assets.length} Active Holdings</span>
          </div>
        </div>
        <div className="h-4 w-full rounded-lg overflow-hidden flex bg-zinc-800 border border-[var(--qp-border)]">
          {assets.map((a, idx) => {
            const colors = [
              'bg-blue-500',
              'bg-amber-500',
              'bg-purple-500',
              'bg-emerald-500',
              'bg-rose-500',
              'bg-cyan-500',
              'bg-indigo-500',
            ];
            const color = colors[idx % colors.length];
            return (
              <div
                key={a.sym}
                style={{ width: `${Math.max(0, a.weightPct)}%` }}
                className={`${color} h-full transition-all duration-300 relative group flex items-center justify-center`}
                title={`${a.sym}: ${a.weightPct}%`}
              >
                {a.weightPct >= 8 && (
                  <span className="text-[9px] font-sans font-bold text-black truncate px-1">
                    {a.sym} ({a.weightPct}%)
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {!isWeightValid && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-500">
            <span className="flex items-center gap-1.5 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Targets are {totalWeight}% and cash reserve is {cashReservePct}% (must total 100%)
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleNormalizeWeights}
                className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 font-semibold cursor-pointer text-[11px] transition-colors"
              >
                Normalize to 100%
              </button>
              <button
                type="button"
                onClick={handleEqualWeight}
                className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold cursor-pointer text-[11px] transition-colors"
              >
                Equal Weight
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── NODE 01: Multi-Asset Universe & Interactive Weight Sliders ── */}
      <div className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-blue-500/10 text-blue-500 flex items-center justify-center text-xs font-sans font-bold">
              01
            </span>
            <h3 className="text-xs sm:text-sm font-bold text-[var(--qp-text)]">
              Multi-Asset Portfolio Constituents
            </h3>
          </div>
          <span className="text-[11px] font-sans text-[var(--qp-text-muted)]">
            Adjust target allocation per asset
          </span>
        </div>

        {/* Asset Cards */}
        <div className="space-y-2">
          {assets.map((asset, idx) => {
            const targetINR = Math.round((capital * (asset.weightPct || 0)) / 100);
            
            return (
              <div
                key={asset.sym}
                className="p-3 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-[200px]">
                  <div className="w-8 h-8 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-center font-sans text-xs font-bold text-[var(--qp-text)] shrink-0">
                    {asset.sym.substring(0, 3)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[var(--qp-text)] font-sans">{asset.sym}</span>
                      <span className="text-[9px] font-sans px-1.5 py-0.2 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]">
                        {asset.category || 'ETF'}
                      </span>
                    </div>
                    <span className="text-[11px] text-[var(--qp-text-muted)] truncate block max-w-[220px]">
                      {asset.name}
                    </span>
                  </div>
                </div>

                {/* Slider & Value Controls */}
                <div className="flex-1 flex items-center gap-3 max-w-md">
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={asset.weightPct || 0}
                    onChange={(e) => handleWeightChange(idx, Number(e.target.value))}
                    className="flex-1 accent-emerald-500 cursor-pointer h-1.5 bg-zinc-800 rounded-lg"
                  />
                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={asset.weightPct || 0}
                      onChange={(e) => handleWeightChange(idx, Number(e.target.value))}
                      className="w-14 px-2 py-1 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)] text-xs font-sans font-bold text-[var(--qp-text)] text-right"
                    />
                    <span className="text-xs font-sans text-[var(--qp-text-muted)]">%</span>
                  </div>
                </div>

                {/* Target capital only; actual units require release evidence. */}
                <div className="text-right min-w-[120px] shrink-0">
                  <span className="text-xs font-sans font-semibold text-[var(--qp-text)] block">
                    {currencySymbol}{targetINR.toLocaleString()}
                  </span>
                  <span className="text-[10px] font-sans text-[var(--qp-text-muted)]">
                    Units resolved in backtest
                  </span>
                </div>

                {/* Delete button */}
                <button
                  type="button"
                  onClick={() => handleRemoveAsset(idx)}
                  className="p-1 rounded text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer shrink-0"
                  title="Remove asset from portfolio"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Quick Add Asset Pills */}
        <div className="pt-2 border-t border-[var(--qp-border)]">
          <span className="text-[10px] font-sans text-[var(--qp-text-muted)] uppercase block mb-1.5">
            Quick Add Uncorrelated Holdings:
          </span>
          <div className="flex items-center gap-1.5 flex-wrap">
            {QUICK_ETFS.filter(q => !assets.some(a => a.sym === q.sym)).slice(0, 6).map((etf) => (
              <button
                key={etf.sym}
                type="button"
                onClick={() => handleAddQuickAsset(etf)}
                className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-sans border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] transition cursor-pointer"
              >
                <Plus className="w-2.5 h-2.5 text-zinc-400" />
                <span>{etf.sym}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── NODE 02: Rebalance Cadence & Drift Corridor ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Rebalance Frequency */}
        <div className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-2.5">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-amber-500/10 text-amber-500 flex items-center justify-center text-xs font-sans font-bold">
              02
            </span>
            <h3 className="text-xs sm:text-sm font-bold text-[var(--qp-text)]">
              Rebalancing Cadence
            </h3>
          </div>
          <p className="text-[11px] text-[var(--qp-text-muted)]">
            How frequently the portfolio checks asset drift and re-aligns weights.
          </p>
          <div className="grid grid-cols-5 gap-1.5 pt-1">
            {(['MONTHLY', 'QUARTERLY', 'ANNUAL'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => handleCadenceChange(c)}
                className={`py-1.5 px-2 rounded-lg text-xs font-sans font-medium border text-center transition cursor-pointer ${
                  cadence === c
                    ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/40 font-bold'
                    : 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border-[var(--qp-border)] hover:bg-[var(--qp-surface-hover)]'
                }`}
              >
                {c.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {/* Drift Tolerance Corridor */}
        <div className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-2.5">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-purple-500/10 text-purple-500 flex items-center justify-center text-xs font-sans font-bold">
              03
            </span>
            <h3 className="text-xs sm:text-sm font-bold text-[var(--qp-text)]">
              Drift Tolerance Corridor
            </h3>
          </div>
          <p className="text-[11px] text-[var(--qp-text-muted)]">
            Rebalance triggers when any asset weight deviates outside target ± corridor.
          </p>
          <div className="grid grid-cols-5 gap-1.5 pt-1">
            {[1.0, 2.0, 3.0, 5.0, 10.0].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDriftChange(d)}
                className={`py-1.5 px-2 rounded-lg text-xs font-sans font-medium border text-center transition cursor-pointer ${
                  driftPct === d
                    ? 'bg-purple-500/10 text-purple-400 border-purple-500/40 font-bold'
                    : 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border-[var(--qp-border)] hover:bg-[var(--qp-surface-hover)]'
                }`}
              >
                ±{d}%
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-xs sm:text-sm font-bold text-[var(--qp-text)]">Cash Reserve</h3>
          <p className="text-[11px] text-[var(--qp-text-muted)]">Unallocated capital retained outside the ETF targets. Target weights plus this reserve must equal 100%.</p>
        </div>
        <label className="flex items-center gap-2 text-xs font-sans">Reserve %<input aria-label="Cash reserve percentage" type="number" min="0" max="99" step="0.1" value={cashReservePct} onChange={event => { const next = Math.max(0, Math.min(99, Number(event.target.value) || 0)); setCashReservePct(next); notifyChange(assets, cadence, driftPct, trendShield, capital, next); }} className="w-24 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2 py-1 text-right" /></label>
      </div>

      {/* ── NODE 03: Macro Regime & Capital Shield ── */}
      <div className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-emerald-500/10 text-emerald-500 flex items-center justify-center text-xs font-sans font-bold">
              04
            </span>
            <h3 className="text-xs sm:text-sm font-bold text-[var(--qp-text)]">
              Capital Shield (research unsupported)
            </h3>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={trendShield}
              onChange={handleTrendShieldToggle}
                disabled
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500" />
          </label>
        </div>

        <div className="p-3 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] flex items-start gap-2.5 text-xs text-[var(--qp-text-muted)]">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-[var(--qp-text)] block">
              200-DMA Index Regime Shield ({trendShield ? 'Active' : 'Disabled'})
            </span>
            <span>
              This legacy display flag is not supported by the current portfolio backtest. Enabled trend shields are rejected by the research API; no defensive allocation is simulated.
            </span>
          </div>
        </div>

        {strategy?.macro_trigger && (
          <div className="p-3 rounded-lg border border-amber-500/20 bg-amber-500/5 flex items-start gap-2.5 text-xs text-amber-300">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-amber-200 block">
                Conditional Macro Trigger: {strategy.macro_trigger.indicator}
              </span>
              <span>
                {strategy.macro_trigger.details || `Reallocates across sectors when threshold ${strategy.macro_trigger.threshold_pct}% is breached.`}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* ── NODE 04: Demat Execution & Broker Basket ── */}
      <div className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-sky-500/10 text-sky-500 flex items-center justify-center text-xs font-sans font-bold">
              05
            </span>
            <h3 className="text-xs sm:text-sm font-bold text-[var(--qp-text)]">
              Demat Broker Basket &amp; Execution
            </h3>
          </div>
          <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 font-semibold">
            100% Non-Custodial • Direct Demat
          </span>
        </div>

        {/* Capital Sizing Input */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]">
          <div>
            <span className="text-xs font-bold text-[var(--qp-text)] block">Portfolio Target Capital</span>
            <span className="text-[11px] text-[var(--qp-text-muted)]">Calculates exact delivery units per constituent</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-sans font-bold text-[var(--qp-text)]">{currencySymbol}</span>
            <input
              type="number"
              min="10000"
              step="10000"
              value={capital}
              onChange={(e) => {
                const val = Number(e.target.value) || 500000;
                setCapital(val);
                notifyChange(assets, cadence, driftPct, trendShield, val, cashReservePct);
              }}
              className="w-32 px-2.5 py-1 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)] text-xs font-sans font-bold text-[var(--qp-text)] text-right"
            />
          </div>
        </div>

        {/* 1-Click Execution Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
          {/* Zerodha Kite Basket */}
          {hasKiteBasket ? (
            <Link href="/portfolio/baskets" className="py-2.5 px-3 rounded-lg text-xs font-sans font-bold flex items-center justify-center gap-2 bg-orange-600 hover:bg-orange-500 text-white transition shadow-xs">Prepare Zerodha Kite Basket</Link>
          ) : (
            <button
              type="button"
              disabled
              className="py-2.5 px-3 rounded-lg text-xs font-sans font-medium flex items-center justify-center gap-2 bg-zinc-800 text-zinc-500 cursor-not-allowed"
            >
              <span>1-Click Zerodha Basket (India)</span>
            </button>
          )}

          {/* Dhan Basket */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('heavy');
              window.open('https://dhan.co', '_blank');
            }}
            className="py-2.5 px-3 rounded-lg text-xs font-sans font-bold flex items-center justify-center gap-2 bg-purple-600 hover:bg-purple-500 text-white transition shadow-xs"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Dhan for manual entry</span>
          </button>

          {/* Run Backtest */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('heavy');
              void runResearch();
            }}
            disabled={researchLoading || !isWeightValid || !selectedReleaseId || isUS}
            className="py-2.5 px-3 rounded-lg text-xs font-sans font-bold flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-black transition shadow-xs disabled:opacity-50 cursor-pointer"
          >
            {researchLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
            <span>Run Portfolio Backtest</span>
          </button>
        </div>
      </div>

      {!isUS && <section className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-3">
        <div><h3 className="text-sm font-bold text-[var(--qp-text)]">Immutable research evidence</h3><p className="mt-1 text-[11px] text-[var(--qp-text-muted)]">A saved portfolio revision and a server-verified release are required. Static prices, default histories, and client-provided data hashes are not accepted.</p></div>
        <label className="block text-xs">Research release<select value={selectedReleaseId} onChange={event => { setSelectedReleaseId(event.target.value); setResearchResult(null); setResearchError(null); }} className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2 py-2"><option value="">No release selected</option>{releases.map(release => <option key={`${release.dataset_id}:${release.release_hash}`} value={`${release.dataset_id}:${release.release_hash}`}>{release.provider} · {release.period_start} to {release.period_end} · {release.listings} listings</option>)}</select></label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <label>Warmup session<input type="date" value={period.warmup_date} onChange={event => setPeriod({ ...period, warmup_date: event.target.value })} className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2 py-2" /></label>
          <label>Decision start<input type="date" value={period.start_date} onChange={event => setPeriod({ ...period, start_date: event.target.value })} className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2 py-2" /></label>
          <label>Final session<input type="date" value={period.end_date} onChange={event => setPeriod({ ...period, end_date: event.target.value })} className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2 py-2" /></label>
        </div>
        {releases.length === 0 && <p className="text-[11px] text-amber-500">No approved research releases are available. Backtesting remains disabled until licensed evidence is provisioned.</p>}
        {researchError && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-[11px] text-rose-500">{researchError}</p>}
        <IndiaPortfolioResearchResult result={researchResult} />
        {researchResult && <section className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-3">
          <h3 className="text-sm font-bold text-[var(--qp-text)]">Deploy the latest rebalance proposal</h3>
          {researchResult.proposals.length === 0 ? <p className="text-[11px] text-[var(--qp-text-muted)]">No rebalance proposal was required during this historical window. Deployment is unavailable.</p> : <>
            <p className="text-[11px] text-[var(--qp-text-muted)]">Uses the final backtest proposal only: actual whole-share quantities and explicit LIMIT prices. Kite Publisher opens an immutable, single-use CNC review in your own Zerodha account. This does not place or fill an order.</p>
            <div className="overflow-x-auto rounded border border-[var(--qp-border)]"><table className="w-full text-left font-sans text-[10px]"><thead className="bg-[var(--qp-bg-secondary)]"><tr><th className="p-2">Instrument</th><th className="p-2">Side</th><th className="p-2">Quantity</th><th className="p-2">LIMIT price</th><th className="p-2">Status</th></tr></thead><tbody>{researchResult.proposals.at(-1).proposal.legs.map((leg: any) => <tr key={leg.leg_id} className="border-t border-[var(--qp-border)]"><td className="p-2">{leg.tradingsymbol}</td><td className="p-2">{leg.side || 'HOLD'}</td><td className="p-2">{leg.quantity}</td><td className="p-2">{leg.limit_price ? `₹${leg.limit_price}` : '—'}</td><td className="p-2">{leg.blocked_reason_codes.length ? leg.blocked_reason_codes.join(', ') : 'READY'}</td></tr>)}</tbody></table></div>
            <label className="flex items-start gap-2 text-[11px]"><input type="checkbox" checked={deployment?.reviewed || false} onChange={event => setDeployment({ reviewed: event.target.checked, handoff: null })} /> I reviewed the exact instruments, sides, quantities and LIMIT prices in the final proposal.</label>
            <button type="button" disabled={!deployment?.reviewed || deploying || deployment?.handoff} onClick={async () => { setDeploying(true); setResearchError(null); try { const handoff = await deployIndiaPortfolioProposal({ proposal: researchResult.proposals.at(-1).proposal, listings: researchResult.__listings, confirmed: true, run_id: researchResult.run_id }); setDeployment({ reviewed: true, handoff }); } catch (error) { setResearchError(error instanceof Error ? error.message : 'Deployment failed.'); } finally { setDeploying(false); } }} className="rounded-lg bg-orange-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-40">{deploying ? 'Creating Kite handoff…' : deployment?.handoff ? 'Kite handoff ready' : 'Deploy / Rebalance Now in Zerodha'}</button>
            {deployment?.handoff?.handoff?.handoff_id && <form method="POST" action={`/api/portfolio/baskets/review/${deployment.handoff.handoff.handoff_id}`}><input type="hidden" name="plan_hash" value={deployment.handoff.plan_hash} /><input type="hidden" name="form_fields" value={JSON.stringify(deployment.handoff.handoff.form.fields)} /><button type="submit" className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-black">Approve in Zerodha Kite ↗</button></form>}
          </>}
        </section>}
      </section>}
    </div>
  );
}
