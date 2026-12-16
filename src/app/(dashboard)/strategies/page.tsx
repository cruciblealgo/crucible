'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect, useMemo } from 'react';
import StrategyCard, { StrategyCardData } from '@/components/strategy/StrategyCard';
import TearsheetView, { TearsheetData } from '@/components/strategy/TearsheetView';
import { ShareStrategyModal } from '@/components/strategy/ShareStrategyModal';
import PromptInput from '@/components/strategy/PromptInput';
import { SafeErrorBoundary } from '@/components/ui/SafeErrorBoundary';
import { NoSearchResults } from '@/components/ui/NoSearchResults';
import { fetchStrategies, generateStrategy } from '@/lib/api';
import {
  Layers,
  Plus,
  Search,
  Sparkles,
  AlertCircle,
  Loader2,
  RefreshCw,
  Building2,
  ArrowRight,
  X,
} from 'lucide-react';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';
import Link from 'next/link';
import InstitutionalTearsheet from '@/components/dashboard/InstitutionalTearsheet';
import type { BacktestResults } from '@/context/AppContext';
import { UserManualModal } from '@/components/manual/UserManualModal';
import DeploymentModal from '@/components/DeploymentModal';
import { useExecutionPreflight, validRestoredTearsheet } from '@/lib/execution/client';
import { useRouter } from 'next/navigation';
import { triggerHaptic } from '@/lib/haptics';
import { useApp } from '@/context/AppContext';
import {
  STRATEGY_ZOO_CATALOG,
  type StrategyArchetypeMetadata,
  getStrategyAssetClass,
  type StrategyAssetClass,
  getStockPillar,
  type StockPillar,
  getEtfCategory,
  type EtfCategory,
} from '@/lib/strategy-zoo';
import {
  getAllRebalancePolicyBlueprints,
  type PolicyBlueprintLibraryItem,
  type RebalanceMethod,
} from '@/lib/rebalance-policy-catalog';

const POLICY_METHOD_LABELS: Record<RebalanceMethod, string> = {
  SCHEDULED: 'Scheduled',
  DRIFT: 'Drift Band',
  CASH_FLOW: 'Cash Flow',
  RISK_BASED: 'Risk-Based',
  TACTICAL: 'Market Rule',
  TAX_AWARE: 'Tax-Aware',
  HEDGE_ROLL: 'Defensive Collar',
};

export default function DashboardStrategiesPage() {
  const router = useRouter();

  // Strictly Two Toggles: 'my_strategies' | 'templates' (Default to pre-compiled templates for instant SSR and SEO indexing)
  const [activeTab, setActiveTab] = useState<'my_strategies' | 'templates'>('templates');

  // My Strategies State
  const [strategies, setStrategies] = useState<(StrategyCardData & { workspace?: any; tearsheet?: any; sessionId?: string })[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStrategy, setSelectedStrategy] = useState<(TearsheetData & { sessionId?: string }) | null>(null);
  const [strategyViewMode, setStrategyViewMode] = useState<'standard' | 'institutional'>('standard');
  const [prompt, setPrompt] = useState('');
  const [genLoading, setGenLoading] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [showAiGenerator, setShowAiGenerator] = useState(false);
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [shareStrategyTarget, setShareStrategyTarget] = useState<any | null>(null);
  const [deployTarget, setDeployTarget] = useState<any | null>(null);
  const [deployError, setDeployError] = useState<string | null>(null);
  const { capabilities: deployCapabilities } = useExecutionPreflight(deployTarget?.canonical_revision?.canonical_ir || null, deployTarget?.canonical_revision ? { strategy_id: deployTarget.canonical_revision.strategy_id, strategy_revision: deployTarget.canonical_revision.revision } : null);
  const [error, setError] = useState<string | null>(null);

  // Global Market Scope derived exclusively from IP detection / Settings (no inline toggle here)
  const { marketRegime } = useApp();
  const templateScope: 'india' | 'us' = marketRegime === 'US' ? 'us' : 'india';
  const [selectedAssetClass, setSelectedAssetClass] = useState<'all' | 'stocks' | 'goal_rebalance' | 'etfs'>('all');
  const [stockPillar, setStockPillar] = useState<StockPillar>('all');
  const [etfCategory, setEtfCategory] = useState<EtfCategory>('all');
  const [policyMethodFilter, setPolicyMethodFilter] = useState<'all' | RebalanceMethod>('all');
  const [templateSearch, setTemplateSearch] = useState<string>('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const seg = urlParams.get('segment') || urlParams.get('asset_class');
        if (seg === 'stocks' || seg === 'etfs' || seg === 'goal_rebalance') {
          setSelectedAssetClass(seg);
          return;
        }
      } catch { }
    }
    setSelectedAssetClass('all');
    setStockPillar('all');
    setEtfCategory('all');
    setPolicyMethodFilter('all');
  }, [marketRegime]);

  const institutionalResultsForSelected: BacktestResults = useMemo(() => {
    const s = selectedStrategy as any;
    const symbol = s?.symbol || s?.strategy?.symbol || 'NSE:NIFTY';
    const stratName = s?.strategy_name || s?.strategy?.strategy_name || 'Selected Strategy';
    const totalReturn = Number(s?.total_return_pct ?? 0);
    const winRate = Number(s?.win_rate_pct ?? 0);
    const maxDd = Number(s?.max_drawdown_pct ?? 0);
    const sharpe = Number(s?.sharpe_ratio ?? 0);
    const sortino = Number(s?.sortino_ratio ?? 0);
    const pf = Number(s?.profit_factor ?? 0);
    const tradesCount = Number(s?.total_trades ?? 0);
    return {
      strategy_name: stratName,
      symbol,
      avg_trade_duration: s?.avg_trade_duration || '—',
      total_return_pct: totalReturn,
      win_rate_pct: winRate,
      max_drawdown_pct: maxDd,
      sharpe_ratio: sharpe,
      sortino_ratio: sortino,
      profit_factor: pf,
      total_trades: tradesCount,
      metrics: {
        total_return_pct: totalReturn,
        win_rate_pct: winRate,
        max_drawdown_pct: maxDd,
        sharpe_ratio: sharpe,
        sortino_ratio: sortino,
        profit_factor: pf,
        max_drawdown_duration: s?.metrics?.max_drawdown_duration || '0 days',
        expectancy: s?.metrics?.expectancy || 0,
        total_trades: tradesCount,
      },
      benchmarks: s?.benchmarks || s?.strategy?.benchmarks,
      time_series: {
        equity_curve: s?.equity_curve || [],
        underwater_chart: [],
        benchmarks: s?.benchmarks || s?.strategy?.benchmarks,
      },
      equity_curve: s?.equity_curve || [],
      trade_log: s?.trade_log || [],
    };
  }, [selectedStrategy]);

  const loadStrategies = async () => {
    setLoading(true);
    setError(null);
    try {
      const signal = typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(8000) : undefined;
      const res = await fetchStrategies(signal);
      if (res && res.strategies && res.strategies.length > 0) {
        setStrategies(
          res.strategies.map((item: any) => ({
            id: item.id,
            name: item.strategy_name || item.name || 'Unnamed Strategy',
            symbol: item.symbol || 'NIFTY50',
            timeframe: item.timeframe || '5m',
            sharpeRatio: item.sharpe_ratio ?? item.sharpeRatio ?? 'Unavailable',
            cagr: item.cagr || (item.total_return_pct == null ? 'Unavailable' : `${item.total_return_pct >= 0 ? '+' : ''}${item.total_return_pct}%`),
            winRate: item.win_rate_pct == null ? 'Unavailable' : `${item.win_rate_pct}%`,
            maxDrawdown: item.max_drawdown_pct == null ? 'Unavailable' : `${item.max_drawdown_pct}%`,
            description: item.description || 'Saved strategy configuration.',
            riskProfile: item.risk_profile || item.riskProfile || undefined,
            canonical_revision: item.canonical_revision || null,
            certification_status: item.certification_status || 'UNBOUND_DRAFT',
            evidence: item.evidence || null,
            revision_evidence: item.revision_evidence || null,
            auditHash: item.audit_hash || item.auditHash || '',
            workspace: item.workspace || null,
            tearsheet: item.tearsheet || null,
            sessionId: item.workspace?.session_id || null,
          }))
        );
      } else {
        setStrategies([]);
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setError(err.message || 'Failed to load strategies.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') === 'my_strategies') {
        setActiveTab('my_strategies');
      }
    }
    loadStrategies();
  }, []);

  const handleGenerateSubmit = async (userText: string) => {
    if (!userText || userText.trim().length < 8) {
      setGenError('Enter at least 8 characters.');
      return;
    }
    setGenLoading(true);
    setGenError(null);
    try {
      const data = await generateStrategy(userText.trim());
      if (data && data.strategy) {
        setSelectedStrategy({
          strategy_name: data.strategy.strategy_name,
          symbol: data.strategy.symbol,
          timeframe: data.strategy.timeframe,
          total_return_pct: null,
          win_rate_pct: null,
          max_drawdown_pct: null,
          sharpe_ratio: null,
          profit_factor: null,
          total_trades: null,
          evidence_unavailable: true,
          entry_rules: data.strategy.entry_rules,
          exit_rules: data.strategy.exit_rules,
          stop_loss_pct: data.strategy.stop_loss_pct,
          target_pct: data.strategy.target_pct,
          python_code: data.python_code || data.strategy.python_code,
        });
      }
    } catch (err: any) {
      setGenError(err.message || 'Failed to connect to strategy generator.');
    } finally {
      setGenLoading(false);
    }
  };

  const filteredStrategies = useMemo(() => {
    return strategies.filter((s) => {
      const matchesSearch =
        s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        s.symbol.toLowerCase().includes(searchTerm.toLowerCase());
      if (!matchesSearch) return false;

      const sym = s.symbol.toUpperCase();
      const isIndian =
        sym.includes('NIFTY') ||
        sym.includes('BANKNIFTY') ||
        sym.includes('NSE') ||
        sym.includes('BSE') ||
        sym.includes('RELIANCE') ||
        sym.includes('HDFCBANK') ||
        sym.includes('TCS') ||
        sym.includes('INFY');
      const isUS =
        sym.includes('SPY') ||
        sym.includes('QQQ') ||
        sym.includes('NVDA') ||
        sym.includes('AAPL') ||
        sym.includes('TSLA') ||
        sym.includes('MSFT') ||
        sym.includes('AMZN') ||
        sym.includes('META') ||
        sym.startsWith('US:');

      if (marketRegime === 'US') {
        return !isIndian;
      } else if (marketRegime === 'INDIA') {
        return !isUS;
      }
      return true;
    });
  }, [strategies, searchTerm, marketRegime]);

  const scopedSupportedCatalog = useMemo(() => {
    return STRATEGY_ZOO_CATALOG.filter((t) => {
      const ac = getStrategyAssetClass(t);
      if (ac !== 'stocks' && ac !== 'etfs') return false;
      const isUS = (t.market as string) === 'us_equities' || (t.market as string) === 'us_equity';
      return templateScope === 'us' ? isUS : !isUS;
    });
  }, [templateScope]);

  const policyBlueprints = useMemo(
    () => getAllRebalancePolicyBlueprints(templateScope === 'us' ? 'US' : 'INDIA'),
    [templateScope]
  );

  const assetClassCounts = useMemo(
    () => ({
      all: scopedSupportedCatalog.length + policyBlueprints.length,
      stocks: scopedSupportedCatalog.filter((t) => getStrategyAssetClass(t) === 'stocks').length,
      goal_rebalance: policyBlueprints.length,
      etfs: scopedSupportedCatalog.filter((t) => getStrategyAssetClass(t) === 'etfs').length,
    }),
    [scopedSupportedCatalog, policyBlueprints]
  );

  const policyMethodCounts = useMemo(() => {
    const counts: Record<RebalanceMethod, number> = {
      SCHEDULED: 0,
      DRIFT: 0,
      CASH_FLOW: 0,
      RISK_BASED: 0,
      TACTICAL: 0,
      TAX_AWARE: 0,
      HEDGE_ROLL: 0,
    };
    for (const item of policyBlueprints) {
      counts[item.policyMethod] = (counts[item.policyMethod] || 0) + 1;
    }
    return counts;
  }, [policyBlueprints]);

  const stocksCounts = useMemo(() => {
    const scoped = scopedSupportedCatalog.filter((t) => getStrategyAssetClass(t) === 'stocks');
    return {
      all: scoped.length,
      momentum_gap: scoped.filter((t) => getStockPillar(t) === 'momentum_gap').length,
      breakout_orb: scoped.filter((t) => getStockPillar(t) === 'breakout_orb').length,
      vwap_pullback: scoped.filter((t) => getStockPillar(t) === 'vwap_pullback').length,
      trend_following: scoped.filter((t) => getStockPillar(t) === 'trend_following').length,
      factor_rotation: scoped.filter((t) => getStockPillar(t) === 'factor_rotation').length,
    };
  }, [scopedSupportedCatalog]);

  const etfCounts = useMemo(() => {
    const scoped = scopedSupportedCatalog.filter((t) => getStrategyAssetClass(t) === 'etfs');
    return {
      all: scoped.length,
      sector_rotation: scoped.filter((t) => getEtfCategory(t) === 'sector_rotation').length,
      all_weather: scoped.filter((t) => getEtfCategory(t) === 'all_weather').length,
      index_timing: scoped.filter((t) => getEtfCategory(t) === 'index_timing').length,
    };
  }, [scopedSupportedCatalog]);

  const filteredTemplates = useMemo(() => {
    if (selectedAssetClass === 'goal_rebalance') return [];
    let list = scopedSupportedCatalog;

    if (selectedAssetClass !== 'all') {
      list = list.filter((t) => getStrategyAssetClass(t) === selectedAssetClass);
    }

    if (selectedAssetClass === 'stocks' && stockPillar !== 'all') {
      list = list.filter((t) => getStockPillar(t) === stockPillar);
    } else if (selectedAssetClass === 'etfs' && etfCategory !== 'all') {
      list = list.filter((t) => getEtfCategory(t) === etfCategory);
    }

    if (templateSearch.trim()) {
      const q = templateSearch.toLowerCase().trim();
      list = list.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.strategy_id.toLowerCase().includes(q) ||
          t.mechanism.toLowerCase().includes(q) ||
          t.style.toLowerCase().includes(q) ||
          (t.empirical_edge && t.empirical_edge.toLowerCase().includes(q))
      );
    }

    return list;
  }, [scopedSupportedCatalog, selectedAssetClass, stockPillar, etfCategory, templateSearch]);

  const filteredPolicyBlueprints = useMemo(() => {
    if (selectedAssetClass === 'stocks' || selectedAssetClass === 'etfs') return [];
    let list = policyBlueprints;

    if (selectedAssetClass === 'goal_rebalance' && policyMethodFilter !== 'all') {
      list = list.filter((item) => item.policyMethod === policyMethodFilter);
    }

    if (templateSearch.trim()) {
      const q = templateSearch.toLowerCase().trim();
      list = list.filter((item) =>
        item.searchTerms.some((term) => term.toLowerCase().includes(q)) ||
        item.strategy_id.toLowerCase().includes(q)
      );
    }

    return list;
  }, [policyBlueprints, selectedAssetClass, policyMethodFilter, templateSearch]);

  const totalVisibleBlueprints = filteredTemplates.length + filteredPolicyBlueprints.length;

  const templateAssetTabs = useMemo(
    () => [
      { id: 'all' as const, label: `All (${assetClassCounts.all})` },
      { id: 'goal_rebalance' as const, label: `Goal-Based Rebalancing (${assetClassCounts.goal_rebalance})` },
      { id: 'etfs' as const, label: `ETFs & Portfolio Models (${assetClassCounts.etfs})` },
      { id: 'stocks' as const, label: `Cash Equities (${assetClassCounts.stocks})` },
    ],
    [assetClassCounts]
  );

  const handleOpenTemplateInStudio = (strat: StrategyArchetypeMetadata) => {
    triggerHaptic('heavy');
    router.push(`/builder?template_id=${encodeURIComponent(strat.strategy_id)}&tab=nodes`);
  };

  const getTemplateCategoryLabel = (strat: StrategyArchetypeMetadata): string => {
    const ac = getStrategyAssetClass(strat);
    if (ac === 'etfs') {
      const cat = getEtfCategory(strat);
      if (cat === 'sector_rotation') return 'Sector Rotation';
      if (cat === 'all_weather') return 'All-Weather';
      return 'Index Timing';
    }
    const pillar = getStockPillar(strat);
    if (pillar === 'momentum_gap') return 'Momentum';
    if (pillar === 'breakout_orb') return 'Opening Range';
    if (pillar === 'factor_rotation') return 'Factor Model';
    if (pillar === 'trend_following') return 'Trend Following';
    return 'VWAP Reversion';
  };

  const getCleanMechanismName = (item: StrategyArchetypeMetadata): string => {
    const mech = item.mechanism || '';
    if (mech.includes('TIME_DRIVEN_OPTION_SELLING') || mech.includes('0920')) return 'Time-Decay Theta Harvest';
    if (mech.includes('SPOT_TO_OPTION') || mech.includes('GAMMA_SCALPING')) return 'Gamma Scalping & Momentum';
    if (mech.includes('0DTE') || mech.includes('PINNING')) return '0DTE Expiry Pinning';
    if (mech.includes('RATIO_SPREADS') || mech.includes('POSITIONAL')) return 'Delta-Neutral Spreads';
    if (mech.includes('ORB') || mech.includes('OPENING_RANGE')) return 'Opening Range Breakout';
    if (mech.includes('VWAP')) return 'VWAP Mean Reversion';
    if (mech.includes('FACTOR_ROTATION') || mech.includes('MOMENTUM')) return 'Cross-Sectional Momentum';
    if (mech.includes('STAT_ARB') || mech.includes('BASIS') || mech.includes('COINTEGRATED')) return 'Statistical Arbitrage';
    if (mech.includes('SECTOR_ROTATION') || mech.includes('DUAL_MOMENTUM')) return 'Sector Dual Momentum';
    if (mech.includes('RISK_PARITY') || mech.includes('ALL_WEATHER')) return 'All-Weather Risk Parity';
    if (mech.includes('TREND_SHIELD') || mech.includes('200_DAY')) return '200-Day Trend Shield';
    return mech.replace(/^(ARCHETYPE_\d+_|IN_ARCH_\d+_|US_\w+_\d+_)/, '').replace(/_/g, ' ').trim() || 'Quantitative Model';
  };

  return (
    <div className="w-full max-w-screen-xl mx-auto px-4 lg:px-8 py-6 font-sans">

      {/* ── HEADER ─────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between pb-4 border-b border-[var(--qp-border)] mb-4 gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-bold text-[var(--qp-text)] tracking-tight">Strategy Library</h1>
          <span className="text-[11px] font-sans text-[var(--qp-text-dim)] tabular-nums">
            {activeTab === 'my_strategies'
              ? loading
                ? 'syncing...'
                : `${filteredStrategies.length} saved`
              : `${totalVisibleBlueprints} blueprints`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'my_strategies' && (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--qp-text-dim)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search saved..."
                  className="pl-8 pr-3 py-1.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)] focus:outline-none focus:border-[var(--qp-border-hover)] transition w-44 font-sans"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowAiGenerator(!showAiGenerator)}
                className={`px-2.5 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${showAiGenerator
                  ? 'border-[var(--qp-text)] text-[var(--qp-text)]'
                  : 'border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                  }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Quick Draft</span>
              </button>

              <button
                type="button"
                onClick={loadStrategies}
                className="text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition cursor-pointer p-1"
                title="Refresh"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </>
          )}

          <Link
            href="/builder"
            className="px-3.5 py-1.5 rounded-lg bg-[#ff6a00] hover:bg-[#e85d00] text-white font-semibold text-xs transition-colors flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Strategy</span>
          </Link>
        </div>
      </div>

      {/* ── UNIFIED TOOLBAR: TABS + (BLUEPRINTS) FILTER PILLS + SEARCH ── */}
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2 border-b border-[var(--qp-border)] mb-5">
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => {
              setActiveTab('my_strategies');
              setSelectedStrategy(null);
            }}
            className={`relative pb-2.5 text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${activeTab === 'my_strategies'
              ? 'text-[var(--qp-text)] font-semibold'
              : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text-muted)]'
              }`}
          >
            <span>My Strategies</span>
            <span className="text-[10px] font-sans tabular-nums px-1.5 py-0.5 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-dim)]">
              {strategies.length}
            </span>
            {activeTab === 'my_strategies' && (
              <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[var(--qp-text)] rounded-t" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('templates');
              setSelectedStrategy(null);
            }}
            className={`relative pb-2.5 text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${activeTab === 'templates'
              ? 'text-[var(--qp-text)] font-semibold'
              : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text-muted)]'
              }`}
          >
            <span>Blueprints</span>
            <span className="text-[10px] font-sans tabular-nums px-1.5 py-0.5 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]">
              {assetClassCounts.all}
            </span>
            {activeTab === 'templates' && (
              <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[var(--qp-text)] rounded-t" />
            )}
          </button>
        </div>

        {activeTab === 'templates' && (
          <div className="flex flex-1 min-w-0 flex-wrap items-center gap-1.5 pb-2.5">
            {templateAssetTabs.map((tab) => {
              const isActive = selectedAssetClass === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setSelectedAssetClass(tab.id);
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer shrink-0 ${isActive
                    ? 'bg-[var(--qp-bg)] text-[var(--qp-text)] border border-[var(--qp-border-hover)] font-semibold'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent hover:bg-[var(--qp-surface-hover)]'
                    }`}
                >
                  {tab.label}
                </button>
              );
            })}

            <div className="relative ml-auto">
              <Search className="w-3.5 h-3.5 text-[var(--qp-text-dim)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={templateSearch}
                onChange={(e) => setTemplateSearch(e.target.value)}
                placeholder={`Filter ${marketRegime === 'US' ? 'US' : 'NSE / BSE'} blueprints...`}
                className="pl-8 pr-3 py-1.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)] focus:outline-none focus:border-[var(--qp-border-hover)] transition w-44 font-sans"
              />
            </div>
          </div>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════ */}
      {/* TAB 1: MY STRATEGIES                                      */}
      {/* ══════════════════════════════════════════════════════════ */}
      {activeTab === 'my_strategies' && (
        <>
          {/* AI Generator Panel */}
          {showAiGenerator && (
            <div className="mb-5 border border-[var(--qp-border)] rounded-md overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--qp-border)] bg-[var(--qp-surface)] flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                <span className="text-xs font-semibold text-[var(--qp-text)]">Generate strategy from prompt</span>
              </div>
              <div className="p-4 space-y-3">
                <PromptInput
                  value={prompt}
                  onChange={setPrompt}
                  onSubmit={handleGenerateSubmit}
                  loading={genLoading}
                  showGenerateButton={true}
                  generateButtonText="Generate strategy"
                  placeholder={
                    marketRegime === 'US'
                      ? "Describe a US cash equity or ETF strategy (e.g. 'Buy SPY on 5m pullback to VWAP with 0.8% stop loss')..."
                      : "Describe an NSE / BSE cash equity or ETF strategy (e.g. 'Buy NIFTYBEES above 200 SMA with 2% trailing stop')..."
                  }
                />
                {genError && (
                  <div className="px-3 py-2 rounded border border-rose-500/30 bg-rose-500/5 text-rose-500 text-[11px] flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{genError}</span>
                    <button
                      onClick={() => setGenError(null)}
                      className="ml-auto text-rose-400 hover:text-rose-500 cursor-pointer font-semibold"
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tearsheet Detail View */}
          {selectedStrategy ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between border border-[var(--qp-border)] rounded-md px-4 py-3 bg-[var(--qp-surface)]">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStrategyViewMode('standard')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${strategyViewMode === 'standard'
                      ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                      : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                      }`}
                  >
                    Standard view
                  </button>
                  <button
                    type="button"
                    onClick={() => setStrategyViewMode('institutional')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition flex items-center gap-1.5 cursor-pointer ${strategyViewMode === 'institutional'
                      ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                      : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                      }`}
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    Institutional
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href={selectedStrategy.sessionId ? `/builder?session=${encodeURIComponent(selectedStrategy.sessionId)}` : `/builder?prompt=${encodeURIComponent(selectedStrategy.strategy_name || '')}&autogenerate=true`}
                    className="px-3 py-1.5 rounded-md border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] flex items-center gap-1.5 transition"
                  >
                    <FurnaceIcon className="w-3.5 h-3.5" />
                    Open in Studio
                  </Link>
                  <button
                    type="button"
                    onClick={() => setSelectedStrategy(null)}
                    className="px-3 py-1.5 rounded-md border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer"
                  >
                    ← Back
                  </button>
                </div>
              </div>

              <SafeErrorBoundary fallbackTitle="Strategy Tearsheet Notice">
                {(selectedStrategy as any).evidence_unavailable ? (
                  <TearsheetView
                    data={selectedStrategy}
                    onReset={() => setSelectedStrategy(null)}
                    onRunBacktest={() => {
                      window.location.href = selectedStrategy.sessionId ? `/builder?session=${encodeURIComponent(selectedStrategy.sessionId)}` : `/builder?prompt=${encodeURIComponent(selectedStrategy.strategy_name || '')}&autogenerate=true`;
                    }}
                  />
                ) : strategyViewMode === 'standard' ? (
                  <TearsheetView
                    data={selectedStrategy}
                    onReset={() => setSelectedStrategy(null)}
                    onRunBacktest={() => {
                      sessionStorage.setItem('crucible_draft_prompt', selectedStrategy.prompt || selectedStrategy.strategy_name || '');
                      window.location.href = `/builder?prompt=${encodeURIComponent(selectedStrategy.strategy_name || '')}&autogenerate=true`;
                    }}
                  />
                ) : (
                  <InstitutionalTearsheet results={institutionalResultsForSelected} />
                )}
              </SafeErrorBoundary>
            </div>
          ) : (
            <>
              {/* Strategy Grid / Loading / Empty */}
              {loading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-[var(--qp-text-dim)]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span className="text-xs font-sans">Loading saved strategies...</span>
                </div>
              ) : error ? (
                <div className="py-12 text-center space-y-3">
                  <p className="text-xs font-medium text-rose-500">{error}</p>
                  <button
                    type="button"
                    onClick={loadStrategies}
                    className="px-3 py-1.5 rounded-md border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer flex items-center gap-1.5 mx-auto"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                </div>
              ) : filteredStrategies.length === 0 ? (
                searchTerm ? (
                  <NoSearchResults
                    query={searchTerm}
                    onClear={() => setSearchTerm('')}
                    description="No strategies matched your filter."
                  />
                ) : (
                  /* Clean Minimal Empty State */
                  <div className="border border-dashed border-[var(--qp-border)] rounded-md p-8 text-center space-y-4 max-w-lg mx-auto my-8">
                    <div className="w-10 h-10 rounded-full bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-center mx-auto text-[var(--qp-text-muted)]">
                      <Layers className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-xs font-semibold text-[var(--qp-text)]">
                        No Saved {marketRegime === 'US' ? 'US' : 'Indian'} Strategies Yet
                      </h3>
                      <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed">
                        {marketRegime === 'US'
                          ? 'Start from a US Cash Equity or ETF blueprint (SPY, QQQ, NVDA), or write a custom rule in Strategy Studio.'
                          : 'Start from an NSE / BSE Cash Equity or ETF blueprint (NIFTYBEES, RELIANCE, TCS), or write a custom rule in Strategy Studio.'}
                      </p>
                    </div>
                    <div className="flex items-center justify-center gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={() => setActiveTab('templates')}
                        className="px-3 py-1.5 rounded-md bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-medium cursor-pointer transition hover:opacity-90"
                      >
                        Browse Blueprints ({scopedSupportedCatalog.length})
                      </button>
                      <Link
                        href="/builder"
                        className="px-3 py-1.5 rounded-md border border-[var(--qp-border)] text-xs font-medium text-[var(--qp-text)] hover:bg-[var(--qp-surface)] transition"
                      >
                        Open Strategy Studio
                      </Link>
                    </div>
                  </div>
                )
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredStrategies.map((strat) => (
                    <StrategyCard
                      key={strat.id}
                      strategy={strat}
                      onViewTearsheet={(s) =>
                        setSelectedStrategy(s.tearsheet && validRestoredTearsheet(s.tearsheet, s.canonical_revision?.ir_hash) ? {
                          ...s.tearsheet,
                          strategy_name: s.name,
                          symbol: s.symbol,
                          timeframe: s.timeframe,
                          python_code: s.workspace?.session_payload?.generatedCode,
                          sessionId: s.sessionId,
                          canonical_revision: s.canonical_revision,
                          certification_status: s.certification_status,
                        } : {
                          strategy_name: s.name,
                          symbol: s.symbol,
                          timeframe: s.timeframe,
                          total_return_pct: null,
                          win_rate_pct: null,
                          max_drawdown_pct: null,
                          sharpe_ratio: null,
                          profit_factor: null,
                          total_trades: null,
                          evidence_unavailable: true,
                          canonical_revision: s.canonical_revision,
                          certification_status: s.certification_status,
                        })
                      }
                      onDeploy={(s) => {
                        triggerHaptic('heavy');
                        if (!s.canonical_revision) {
                          setDeployError('This legacy strategy has no bound canonical revision. Open it in Studio and save a canonical revision before deployment.');
                          return;
                        }
                        setDeployError(null);
                        setDeployTarget({
                          ...s,
                          canonical_revision: s.canonical_revision,
                        });
                      }}
                      onShare={(s) => setShareStrategyTarget(s)}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* ══════════════════════════════════════════════════════════ */}
      {/* TAB 2: BLUEPRINTS (Clean Monochrome Single-Region Catalog) */}
      {/* ══════════════════════════════════════════════════════════ */}
      {activeTab === 'templates' && (
        <div className="space-y-4">
          {/* Sub-Filter Strip (primary asset-class pills live in the toolbar above) */}
          {selectedAssetClass !== 'all' && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar mb-4 text-[11px]">
                <span className="text-[var(--qp-text-dim)] font-sans shrink-0 mr-1">
                  {selectedAssetClass === 'stocks'
                    ? 'Style:'
                    : selectedAssetClass === 'goal_rebalance'
                    ? 'Policy Method:'
                    : 'Allocation:'}
                </span>

                {selectedAssetClass === 'goal_rebalance' &&
                  [
                    { id: 'all' as const, label: `All (${policyBlueprints.length})` },
                    ...(Object.keys(POLICY_METHOD_LABELS) as RebalanceMethod[]).map((method) => ({
                      id: method,
                      label: `${POLICY_METHOD_LABELS[method]} (${policyMethodCounts[method] || 0})`,
                    })),
                  ].map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setPolicyMethodFilter(pill.id)}
                      className={`px-2.5 py-1 rounded-md cursor-pointer transition shrink-0 font-sans ${
                        policyMethodFilter === pill.id
                          ? 'bg-[var(--qp-bg)] text-[var(--qp-text)] border border-[var(--qp-border-hover)] font-semibold'
                          : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] border border-transparent'
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}

                {selectedAssetClass === 'stocks' &&
                  [
                    { id: 'all' as const, label: `All (${stocksCounts.all})` },
                    { id: 'breakout_orb' as const, label: `Opening Range (${stocksCounts.breakout_orb})` },
                    { id: 'momentum_gap' as const, label: `Momentum (${stocksCounts.momentum_gap})` },
                    { id: 'vwap_pullback' as const, label: `VWAP Reversion (${stocksCounts.vwap_pullback})` },
                    { id: 'trend_following' as const, label: `Trend Following (${stocksCounts.trend_following})` },
                    { id: 'factor_rotation' as const, label: `Factor Models (${stocksCounts.factor_rotation})` },
                  ].map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setStockPillar(pill.id)}
                      className={`px-2.5 py-1 rounded-md cursor-pointer transition shrink-0 font-sans ${stockPillar === pill.id
                        ? 'bg-[var(--qp-bg)] text-[var(--qp-text)] border border-[var(--qp-border-hover)] font-semibold'
                        : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] border border-transparent'
                        }`}
                    >
                      {pill.label}
                    </button>
                  ))}

                {selectedAssetClass === 'etfs' &&
                  [
                    { id: 'all' as const, label: `All (${etfCounts.all})` },
                    { id: 'sector_rotation' as const, label: `Sector Rotation (${etfCounts.sector_rotation})` },
                    { id: 'all_weather' as const, label: `All-Weather (${etfCounts.all_weather})` },
                    { id: 'index_timing' as const, label: `Trend Shield (${etfCounts.index_timing})` },
                  ].map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setEtfCategory(pill.id)}
                      className={`px-2.5 py-1 rounded-md cursor-pointer transition shrink-0 font-sans ${etfCategory === pill.id
                        ? 'bg-[var(--qp-bg)] text-[var(--qp-text)] border border-[var(--qp-border-hover)] font-semibold'
                        : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] border border-transparent'
                        }`}
                    >
                      {pill.label}
                    </button>
                  ))}
            </div>
          )}

          {/* Templates Grid (Clean Monochrome Cards) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredPolicyBlueprints.map((item) => {
              const cadenceLabel =
                item.cadence === 'ANNUAL'
                  ? 'Annual'
                  : item.cadence === 'MONTHLY'
                  ? 'Monthly'
                  : item.cadence === 'WEEKLY'
                  ? 'Weekly'
                  : 'Quarterly';
              return (
                <div
                  key={item.strategy_id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleOpenTemplateInStudio(item.archetype)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenTemplateInStudio(item.archetype);
                    }
                  }}
                  className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:border-zinc-600 transition-colors flex flex-col justify-between space-y-3.5 group cursor-pointer"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-semibold text-[var(--qp-text)] line-clamp-1" title={item.exampleTitle}>
                        {item.exampleTitle}
                      </h4>
                      <span className="text-[10px] font-sans px-2 py-0.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] text-[var(--qp-text-muted)] shrink-0">
                        {POLICY_METHOD_LABELS[item.policyMethod]}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] font-sans text-[var(--qp-text-dim)] flex-wrap">
                      <span>{item.policyTitle}</span>
                      <span>·</span>
                      <span>{cadenceLabel}</span>
                      <span>·</span>
                      <span>±{item.driftPct}% Drift</span>
                    </div>

                    <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed font-sans line-clamp-2">
                      {item.description}
                    </p>

                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {item.assets.map((asset) => (
                        <span
                          key={`${item.strategy_id}-${asset.sym}`}
                          className="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]"
                        >
                          {asset.sym} {asset.weightPct}%
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[var(--qp-border)]/70 flex items-center justify-end gap-2">
                    <span className="text-xs text-[var(--qp-text-muted)] group-hover:text-[var(--qp-text)] inline-flex items-center gap-1 transition-colors">
                      <span>Open</span>
                      <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                </div>
              );
            })}

            {filteredTemplates.map((item) => {
              const categoryLabel = getTemplateCategoryLabel(item);
              const assetLabel = getStrategyAssetClass(item) === 'etfs' ? 'ETF / Portfolio' : 'Cash Equity';
              return (
                <div
                  key={item.strategy_id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleOpenTemplateInStudio(item)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenTemplateInStudio(item);
                    }
                  }}
                  className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:border-zinc-600 transition-colors flex flex-col justify-between space-y-3.5 group cursor-pointer"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-semibold text-[var(--qp-text)] line-clamp-1" title={item.name}>
                        {item.name}
                      </h4>
                      <span className="text-[10px] font-sans px-2 py-0.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] text-[var(--qp-text-muted)] shrink-0">
                        {categoryLabel}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] font-sans text-[var(--qp-text-dim)] flex-wrap">
                      <span className="capitalize">
                        {String(item.style || '').toLowerCase() === 'options' ? 'Swing' : item.style}
                      </span>
                      <span>·</span>
                      <span>{assetLabel}</span>
                      <span>·</span>
                      <span className="uppercase">{item.direction}</span>
                    </div>

                    <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed font-sans line-clamp-2">
                      {item.empirical_edge || 'Editable strategy ruleset ready for historical backtesting and live review.'}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[var(--qp-border)]/70 flex items-center justify-end gap-2">
                    <span className="text-xs text-[var(--qp-text-muted)] group-hover:text-[var(--qp-text)] inline-flex items-center gap-1 transition-colors">
                      <span>Open</span>
                      <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {totalVisibleBlueprints === 0 && (
            <div className="p-12 text-center text-xs text-[var(--qp-text-dim)] border border-dashed border-[var(--qp-border)] rounded-xl font-sans space-y-2.5">
              <p>No blueprints match the selected filter.</p>
              <button
                type="button"
                onClick={() => {
                  setSelectedAssetClass('all');
                  setStockPillar('all');
                  setEtfCategory('all');
                  setPolicyMethodFilter('all');
                  setTemplateSearch('');
                }}
                className="px-3 py-1.5 rounded-md bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer text-xs"
              >
                Reset Filters
              </button>
            </div>
          )}

          <p className="text-[11px] text-[var(--qp-text-dim)] pt-1">
            Blueprints are user-configured screening rules with editable stop-loss and take-profit parameters.{' '}
            <Link href="/settings" className="underline hover:text-[var(--qp-text)] transition-colors">
              Switch market region in Settings
            </Link>
            .
          </p>
        </div>
      )}

      {/* Global Modals */}
      <UserManualModal isOpen={isManualOpen} onClose={() => setIsManualOpen(false)} initialSection="strategies" />
      {shareStrategyTarget && (
        <ShareStrategyModal
          isOpen={Boolean(shareStrategyTarget)}
          onClose={() => setShareStrategyTarget(null)}
          strategy={shareStrategyTarget}
        />
      )}
      {deployTarget && (
        <DeploymentModal
          isOpen={Boolean(deployTarget)}
          onClose={() => setDeployTarget(null)}
          strategyName={deployTarget.name || deployTarget.strategy_name}
          symbol={deployTarget.symbol}
          strategyIR={deployTarget.canonical_revision?.canonical_ir}
          canonicalRevision={{ strategy_id: deployTarget.canonical_revision.strategy_id, strategy_revision: deployTarget.canonical_revision.revision, ir_hash: deployTarget.canonical_revision.ir_hash }}
          executionCapabilities={deployCapabilities}
        />
      )}
      {deployError && <div role="alert" className="fixed bottom-4 right-4 z-50 max-w-md rounded-lg border border-rose-500/30 bg-[var(--qp-surface)] p-3 text-xs text-rose-500 shadow-xl">{deployError}<button type="button" className="ml-3 underline" onClick={() => setDeployError(null)}>Dismiss</button></div>}
    </div>
  );
}
