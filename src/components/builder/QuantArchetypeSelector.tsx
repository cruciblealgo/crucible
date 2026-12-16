"use client";

import React, { useState, useMemo, useEffect } from 'react';
import {
  Sparkles,
  Search,
  Workflow,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  X,
  Layers,
  Filter,
} from 'lucide-react';
import {
  STRATEGY_ZOO_CATALOG,
  type StrategyArchetypeMetadata,
  getStrategyAssetClass,
  type StrategyAssetClass,
} from '@/lib/strategy-zoo';
import { getBlueprintDisplayInfo } from '@/lib/blueprint-catalog';
import { getRebalanceBlueprintPresentation, isRebalanceBlueprint } from '@/lib/rebalance-blueprint-catalog';
import { buildRebalancePolicyStrategy } from '@/lib/rebalance-policy-catalog';
import type { RebalancePolicySelection } from '@/components/builder/RebalancePolicySelector';
import { TradingBlueprintSelector } from '@/components/builder/TradingBlueprintSelector';

import { triggerHaptic } from '@/lib/haptics';
import { useApp } from '@/context/AppContext';
import { CountryFlag } from '@/components/ui/CountryFlag';
import type { FurnaceMarketType } from '@/components/builder/FurnaceMarketBar';

interface QuantArchetypeSelectorProps {
  onSelectTemplate: (template: StrategyArchetypeMetadata) => void;
  isLoading?: boolean;
  activeMarket?: FurnaceMarketType;
  onMarketChange?: (m: FurnaceMarketType) => void;
  isMinimized?: boolean;
  onToggleMinimize?: (minimized: boolean) => void;
}

export default function QuantArchetypeSelector({
  onSelectTemplate,
  isLoading = false,
  activeMarket,
  onMarketChange,
  isMinimized = true,
  onToggleMinimize,
}: QuantArchetypeSelectorProps) {
  const { marketRegime } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMarketTab, setSelectedMarketTab] = useState<'all' | 'us_equities' | 'india_equity_fo'>(
    activeMarket === 'us_equities' || activeMarket === 'etfs'
      ? 'us_equities'
      : marketRegime === 'US'
      ? 'us_equities'
      : 'all'
  );
  const [selectedStyle, setSelectedStyle] = useState<string>('all');
  const [selectedAssetClass, setSelectedAssetClass] = useState<'all' | StrategyAssetClass>('all');
  const [isExpanded, setIsExpanded] = useState(!isMinimized);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  // Sync with isMinimized prop when changed externally (e.g. after prompt is sent)
  useEffect(() => {
    setIsExpanded(!isMinimized);
  }, [isMinimized]);

  // Sync with activeMarket when changed externally
  useEffect(() => {
    if (activeMarket === 'us_equities' || activeMarket === 'etfs') setSelectedMarketTab('us_equities');
    else if (activeMarket === 'stocks') setSelectedMarketTab('india_equity_fo');
  }, [activeMarket]);

  const [rebalanceTypeFilter, setRebalanceTypeFilter] = useState<'all' | 'DRIFT_BAND' | 'CALENDAR' | 'RISK_BASED' | 'TACTICAL' | 'TAX_AWARE'>('all');

  // Fast client-side filter across all pre-compiled schemas strictly isolated to active regime
  const filteredStrategies = useMemo(() => {
    let list = STRATEGY_ZOO_CATALOG.filter((s) => {
      const ac = getStrategyAssetClass(s);
      return ac === 'stocks' || ac === 'etfs';
    });

    // Strict regime partition
    if (marketRegime === 'US') {
      list = list.filter((s) => s.market === 'us_equities');
    } else {
      list = list.filter((s) => s.market === 'india_equity_fo');
    }

    if (selectedMarketTab !== 'all') {
      list = list.filter((s) => s.market === selectedMarketTab);
    }

    if (selectedAssetClass !== 'all') {
      list = list.filter((s) => getStrategyAssetClass(s) === selectedAssetClass);
    }

    if (rebalanceTypeFilter !== 'all') {
      list = list.filter(s => getRebalanceBlueprintPresentation(s).type === rebalanceTypeFilter);
    }

    if (selectedStyle !== 'all') {
      list = list.filter((s) => s.style === selectedStyle);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.strategy_id.toLowerCase().includes(q) ||
          s.mechanism.toLowerCase().includes(q) ||
          s.style.toLowerCase().includes(q) ||
          getRebalanceBlueprintPresentation(s).searchTerms.some(term => term.includes(q))
      );
    }

    return list;
  }, [selectedMarketTab, selectedAssetClass, selectedStyle, searchQuery, marketRegime, rebalanceTypeFilter]);

  const handleSelect = (strat: StrategyArchetypeMetadata) => {
    triggerHaptic('heavy');
    onSelectTemplate(strat);
  };

  const handlePolicySelect = ({ policy, example }: RebalancePolicySelection) => {
    triggerHaptic('heavy');
    onSelectTemplate(buildRebalancePolicyStrategy(policy, example, activeMarket || (marketRegime === 'US' ? 'us_equities' : 'stocks')));
  };

  const getMarketBadge = (market: string) => {
    switch (market) {
      case 'us_equities':
        return { label: '🇺🇸 US Equities & ETFs', color: 'bg-blue-500/10 text-blue-400 border-blue-500/30' };
      default:
        return { label: '🇮🇳 NSE/BSE', color: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' };
    }
  };

  const supportedCatalog = useMemo(() => {
    return STRATEGY_ZOO_CATALOG.filter(s => {
      const ac = getStrategyAssetClass(s);
      return ac === 'stocks' || ac === 'etfs';
    });
  }, []);

  const marketCounts = useMemo(() => ({
    all: marketRegime === 'US'
      ? supportedCatalog.filter((s) => s.market === 'us_equities').length
      : supportedCatalog.filter((s) => s.market === 'india_equity_fo').length,
    us_equities: supportedCatalog.filter((s) => s.market === 'us_equities').length,
    india_equity_fo: supportedCatalog.filter((s) => s.market === 'india_equity_fo').length,
  }), [marketRegime, supportedCatalog]);

  const marketTabs = useMemo(() => {
    if (marketRegime === 'US') {
      return [
        { id: 'all' as const, label: 'All US Models', country: 'US', count: marketCounts.all },
        { id: 'us_equities' as const, label: 'US Equities & ETFs', country: 'US', count: marketCounts.us_equities },
      ];
    }
    return [
      { id: 'all' as const, label: 'All Indian Models', country: 'IN', count: marketCounts.all },
      { id: 'india_equity_fo' as const, label: 'NSE/BSE Cash Equities & ETFs', country: 'IN', count: marketCounts.india_equity_fo },
    ];
  }, [marketCounts, marketRegime]);

  // ── 1. MINIMIZED SLIM VERSION (When prompt is sent or user collapsed to save space) ──
  if (!isExpanded) {
    return (
      <div className="w-full border border-[var(--qp-border)] rounded-md bg-[var(--qp-surface)] px-3 py-1.5 flex items-center justify-between gap-2 text-xs font-sans transition-all hover:border-[var(--qp-border-hover)] shadow-xs">
        <div className="flex items-center gap-2 overflow-hidden">
          <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="font-semibold text-[var(--qp-text)] text-xs truncate">
            Quant Strategy Blueprints
          </span>
          <span className="text-[10px] font-sans px-1.5 py-0.2 rounded bg-[var(--qp-bg)] border border-[var(--qp-border)] text-emerald-500 shrink-0">
            {marketCounts.all} Pre-Compiled Schemas
          </span>
          <span className="hidden sm:inline-block text-[10px] text-[var(--qp-text-dim)] truncate">
            {marketRegime === 'US'
              ? '• 🇺🇸 US Equities & Index ETFs (1-Click Direct Node Load)'
              : '• 🇮🇳 NSE/BSE Cash Equities & Index ETFs (1-Click Direct Node Load)'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsExpanded(true);
            onToggleMinimize?.(false);
          }}
          className="text-[11px] font-medium text-sky-400 hover:text-sky-300 flex items-center gap-1 px-2 py-0.5 rounded border border-sky-500/20 bg-sky-500/10 cursor-pointer transition shrink-0 font-sans"
        >
          <span>Browse Blueprints</span>
          <ChevronDown className="w-3 h-3" />
        </button>
      </div>
    );
  }

  // ── 2. EXPANDED BEAUTIFUL INSTITUTIONAL BROWSER ──
  return (
    <div className="w-full border border-[var(--qp-border)] rounded-md bg-[var(--qp-surface)] p-2.5 sm:p-3 space-y-2.5 text-xs font-sans shadow-xs transition-all">
      
      <TradingBlueprintSelector
        strategies={STRATEGY_ZOO_CATALOG.filter(strategy => {
          const ac = getStrategyAssetClass(strategy);
          const isSupported = ac === 'stocks' || ac === 'etfs';
          const matchesMarket = strategy.market === (marketRegime === 'US' ? 'us_equities' : 'india_equity_fo');
          return isSupported && matchesMarket;
        })}
        activeMarket={activeMarket || (marketRegime === 'US' ? 'us_equities' : 'stocks')}
        onSelect={handleSelect}
      />


      <details className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2">
        <summary className="cursor-pointer text-[11px] font-semibold text-[var(--qp-text-muted)]">Browse legacy strategy schemas</summary>
        <p className="mt-1 text-[10px] text-[var(--qp-text-dim)]">Advanced users can load raw implementation blueprints below.</p>
      </details>

      {/* ── Top Header Row ── */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--qp-border)] pb-2">
        <div className="flex items-center gap-2">
          <div className="p-1 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20 shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[var(--qp-text)] text-xs">
                Quant Strategy Blueprints ({supportedCatalog.length} Schemas)
              </span>
              <span className="text-[10px] font-sans px-1.5 py-0.2 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-500">
                1-Click Direct Node Load
              </span>
            </div>
            <p className="text-[10px] text-[var(--qp-text-dim)] font-sans hidden sm:block">
              Select any pre-validated institutional model to load directly into the Node Graph canvas.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsExpanded(false);
            onToggleMinimize?.(true);
          }}
          className="text-[11px] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] cursor-pointer transition shrink-0"
        >
          <span>Minimize</span>
          <ChevronUp className="w-3 h-3" />
        </button>
      </div>

      {/* ── Filter Bar Row 1: Segmented Market Tabs & Fast Search ── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-0.5">
        
        {/* Segmented Market Tabs */}
        <div className="p-0.5 rounded-lg bg-[var(--qp-bg)] border border-[var(--qp-border)] flex items-center gap-0.5 overflow-x-auto no-scrollbar shrink-0">
          {marketTabs.map((tab) => {
            const isActive = selectedMarketTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSelectedMarketTab(tab.id as any);
                  if (onMarketChange) {
                    if (tab.id === 'us_equities') onMarketChange('us_equities');
                    else if (tab.id === 'india_equity_fo') onMarketChange('stocks');
                  }
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-sans transition-all cursor-pointer shrink-0 flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-xs border border-[var(--qp-border)]'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border border-transparent'
                }`}
              >
                <CountryFlag country={tab.country} className="w-3.5 h-2.5 rounded-2xs" />
                <span>{tab.label}</span>
                <span className={`text-[9.5px] font-sans px-1 py-0.1 rounded ${
                  isActive
                    ? 'bg-[var(--qp-bg)] text-[var(--qp-text)]'
                    : 'text-[var(--qp-text-dim)]'
                }`}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Instant Search Bar */}
        <div className="relative shrink-0 sm:w-56">
          <Search className="w-3.5 h-3.5 text-[var(--qp-text-dim)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search schemas (orb, vwap)..."
            className="w-full pl-7 pr-7 py-1 rounded-md bg-[var(--qp-bg)] border border-[var(--qp-border)] text-xs font-sans text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)] focus:outline-none focus:border-sky-500 transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* ── Filter Bar Row 2: Asset Class Tabs & Counter ── */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar text-[10.5px] font-sans pt-0.5">
        <div className="flex items-center gap-1">
          <span className="text-[var(--qp-text-dim)] shrink-0 mr-1 flex items-center gap-1">
            <Filter className="w-2.5 h-2.5" />
            <span>Class:</span>
          </span>
          {[
            { id: 'all' as const, label: 'All Supported', icon: '🌐' },
            { id: 'stocks' as const, label: 'Stocks & Equities', icon: '📈' },
            { id: 'etfs' as const, label: 'ETFs & Systematic', icon: '🔄' },
          ].map((ac) => (
            <button
              key={ac.id}
              type="button"
              onClick={() => setSelectedAssetClass(ac.id)}
              className={`px-2 py-0.5 rounded cursor-pointer transition shrink-0 flex items-center gap-1 ${
                selectedAssetClass === ac.id
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 font-semibold'
                  : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-bg)] border border-transparent'
              }`}
            >
              <span className="text-[10px]">{ac.icon}</span>
              <span>{ac.label}</span>
            </button>
          ))}
        </div>

        <span className="text-[var(--qp-text-dim)] shrink-0 pl-2">
          Showing <strong className="text-[var(--qp-text)]">{filteredStrategies.length}</strong> schemas
        </span>
      </div>

      {selectedAssetClass === 'etfs' && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2 text-[10px]">
          <span className="font-semibold text-[var(--qp-text)]">How should your portfolio rebalance?</span>
          <select
            aria-label="Rebalance type"
            value={rebalanceTypeFilter}
            onChange={e => setRebalanceTypeFilter(e.target.value as typeof rebalanceTypeFilter)}
            className="rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] px-2 py-1 text-[var(--qp-text)]"
          >
            <option value="all">All rebalance methods</option>
            <option value="DRIFT_BAND">When weights drift too far</option>
            <option value="CALENDAR">On a regular schedule</option>
            <option value="RISK_BASED">Balance portfolio risk</option>
            <option value="TACTICAL">When a market rule changes</option>
            <option value="TAX_AWARE">Tax-Loss Harvesting (Taxes &amp; Costs)</option>
          </select>
          <span className="text-[var(--qp-text-muted)]">Choose by what the strategy does, not its marketing name.</span>
        </div>
      )}

      {selectedAssetClass === 'etfs' && (
        <div className="rounded-lg border border-sky-500/20 bg-sky-500/5 p-2.5 text-[11px] leading-relaxed text-[var(--qp-text-muted)]">
          <strong className="text-[var(--qp-text)]">Start with the rebalance method, not the ticker.</strong>{' '}
          Choose what should trigger a trade: a schedule, too much drift, changing risk, or a market rule. Each card explains the target, trigger, proposed trades, and approval step.
        </div>
      )}

      {/* ── Strategy Models Grid (Compact, Clean, High Legibility, No Cropping) ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2 max-h-[160px] overflow-y-auto overscroll-contain pr-1 custom-scrollbar relative">
        {filteredStrategies.map((strat) => {
          const badge = getMarketBadge(strat.market);
          const ac = getStrategyAssetClass(strat);
          const info = getBlueprintDisplayInfo(strat);
          const rebalance = isRebalanceBlueprint(strat) ? getRebalanceBlueprintPresentation(strat) : null;
          const isHovered = hoveredId === strat.strategy_id;

          const acBadgeColor =
            ac === 'options'
              ? 'bg-purple-500/10 text-purple-400 border-purple-500/25'
              : ac === 'futures'
              ? 'bg-amber-500/10 text-amber-400 border-amber-500/25'
              : ac === 'stocks'
              ? 'bg-teal-500/10 text-teal-400 border-teal-500/25'
              : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25';

          return (
            <div
              key={strat.strategy_id}
              className="relative"
              onMouseEnter={() => setHoveredId(strat.strategy_id)}
              onMouseLeave={() => setHoveredId((curr) => (curr === strat.strategy_id ? null : curr))}
            >
              <button
                type="button"
                onClick={() => handleSelect(strat)}
                disabled={isLoading}
                className={`w-full p-2 rounded-md bg-[var(--qp-bg)]/80 hover:bg-[var(--qp-surface-hover)] border transition-all cursor-pointer text-left flex flex-col justify-between group h-[72px] shadow-2xs shrink-0 ${
                  isHovered ? 'border-sky-500/60 ring-1 ring-sky-500/20 bg-[var(--qp-surface-hover)]' : 'border-[var(--qp-border)] hover:border-[var(--qp-border-hover)]'
                }`}
              >
                <div className="space-y-0.5 w-full">
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-[11px] font-semibold text-[var(--qp-text)] group-hover:text-sky-400 transition-colors line-clamp-1 leading-tight">
                      {rebalance?.name || info.display_name}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className={`text-[8px] font-sans px-1 py-0.1 rounded border shrink-0 ${badge.color}`}>
                        {badge.label.includes('US') ? 'US' : 'IN'}
                      </span>
                      <span className={`text-[8px] font-sans px-1 py-0.1 rounded border shrink-0 uppercase ${acBadgeColor}`}>
                        {ac === 'stocks' ? 'POOL' : ac}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 text-[9px] font-sans text-[var(--qp-text-dim)]">
                    <span className="text-sky-400 font-medium">{rebalance ? 'Portfolio Rebalance' : info.category}</span>
                    <span>•</span>
                    <span className="truncate max-w-[90px]">{info.target_asset}</span>
                    <span>•</span>
                    <span className="text-amber-400/90">{info.timeframe}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[9px] font-sans text-[var(--qp-text-dim)] pt-0.5 border-t border-[var(--qp-border)]/60 w-full">
                  <span className="text-emerald-500 flex items-center gap-1 font-medium">
                    <Workflow className="w-2.5 h-2.5" />
                    <span>Load Blueprint</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="text-[8px] px-1 py-0.2 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      {info.risk_profile}
                    </span>
                    <ArrowRight className="w-2.5 h-2.5 text-[var(--qp-text-dim)] group-hover:text-sky-400 group-hover:translate-x-0.5 transition-all" />
                  </div>
                </div>
              </button>

              {/* ── Rich Hover Card Popover ── */}
              {isHovered && (
                <div className="absolute z-50 left-0 right-0 sm:left-auto sm:right-auto sm:w-[320px] bottom-[calc(100%+6px)] p-3 rounded-xl bg-zinc-950/95 dark:bg-black/95 text-[var(--qp-text)] border border-sky-500/40 shadow-2xl backdrop-blur-md space-y-2 pointer-events-none animate-in fade-in zoom-in-95 duration-150">
                  <div className="flex items-start justify-between gap-2 border-b border-zinc-800 pb-1.5">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-sky-400">{rebalance?.name || info.display_name}</span>
                      </div>
                      <p className="text-[10px] text-zinc-400 leading-snug mt-0.5">{rebalance?.summary || info.tagline}</p>
                    </div>
                    <span className="text-[8px] font-sans px-1.5 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 shrink-0">
                      {info.risk_profile}
                    </span>
                  </div>

                  <div className="space-y-1 text-[9.5px] font-sans">
                    {rebalance ? (
                      <>
                        <div className="text-zinc-300"><span className="text-emerald-400 font-semibold">Best for: </span>{rebalance.bestFor}</div>
                        <div className="text-zinc-300"><span className="text-emerald-400 font-semibold">Target: </span>{rebalance.target}</div>
                        <div className="text-zinc-300"><span className="text-amber-400 font-semibold">Trigger: </span>{rebalance.trigger}</div>
                        <div className="text-zinc-300"><span className="text-sky-400 font-semibold">Action: </span>{rebalance.action}</div>
                        <div className="text-zinc-300"><span className="text-violet-400 font-semibold">Execution: </span>{rebalance.execution}</div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start gap-1.5 text-zinc-300">
                          <span className="text-emerald-400 shrink-0 font-semibold">⚡ Entry:</span>
                          <span className="text-zinc-300 leading-tight">{info.entry_trigger}</span>
                        </div>
                        <div className="flex items-start gap-1.5 text-zinc-300">
                          <span className="text-amber-400 shrink-0 font-semibold">🛑 Exit:</span>
                          <span className="text-zinc-300 leading-tight">{info.exit_rules}</span>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="pt-1.5 border-t border-zinc-800/80 flex items-center justify-between text-[9px] font-sans text-zinc-400">
                    <span className="text-zinc-500 truncate max-w-[190px]">🎯 {info.target_asset} · {info.timeframe}</span>
                    <span className="text-sky-400 flex items-center gap-0.5">
                      Click to load <ArrowRight className="w-2 h-2" />
                    </span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {filteredStrategies.length === 0 && (
        <div className="p-6 text-center text-xs text-[var(--qp-text-dim)] border border-dashed border-[var(--qp-border)] rounded-md font-sans space-y-1">
          <p>No quantitative models found matching &quot;{searchQuery}&quot;.</p>
          <p className="text-[10px]">Try searching for &quot;orb&quot;, &quot;straddle&quot;, &quot;vwap&quot;, &quot;crude&quot;, or &quot;funding&quot;.</p>
        </div>
      )}

    </div>
  );
}
