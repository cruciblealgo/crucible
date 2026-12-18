'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { LayoutGroup, motion } from 'motion/react';
import { Drawer } from 'vaul';
import {
  ArrowLeft,
  ArrowRight,
  BarChart2,
  Info,
  Layers,
  PieChart,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { getRebalanceBlueprintPresentation } from '@/lib/rebalance-blueprint-catalog';
import { getTradingBlueprintPresentation } from '@/lib/trading-blueprint-catalog';
import { useApp } from '@/context/AppContext';
import { triggerHaptic } from '@/lib/haptics';
import {
  STRATEGY_ZOO_CATALOG,
  type StrategyArchetypeMetadata,
  getStrategyAssetClass,
} from '@/lib/strategy-zoo';
import {
  REBALANCE_POLICY_CATALOG,
  buildRebalancePolicyStrategy,
} from '@/lib/rebalance-policy-catalog';
import { RebalancePolicySelector, type RebalancePolicySelection } from '@/components/builder/RebalancePolicySelector';
import { RebalanceBlueprintSelector } from '@/components/builder/RebalanceBlueprintSelector';
import { TradingBlueprintSelector } from '@/components/builder/TradingBlueprintSelector';
import { getDerivativesBlueprints } from '@/lib/derivatives-blueprint-catalog';
import { MarketRegimeToggle } from '@/components/ui/MarketRegimeToggle';

export type LauncherCategory = 'goal_rebalance' | 'rebalance_strategies' | 'equity_setups' | 'derivatives_setups';

export interface BlueprintLauncherGateProps {
  activeMarket?: 'stocks' | 'us_equities' | 'etfs';
  onMarketChange?: (market: 'india' | 'us' | 'all') => void;
  onSelectStrategy: (strategy: StrategyArchetypeMetadata) => void;
  objective?: 'trade' | 'invest' | null;
  onObjectiveChange?: (objective: 'trade' | 'invest' | null) => void;
  /** When true, starts collapsed showing only the 3 category pills until one is clicked. */
  startCollapsed?: boolean;
  /** When true (mobile), clicking a pill opens a vaul bottom sheet with minimal rows. */
  mobileSheet?: boolean;
  selectedCategory?: LauncherCategory | null;
  onCategoryChange?: (category: LauncherCategory | null) => void;
  /** Optional subset of categories to display for Strategy vs Portfolio modes. */
  visibleCategories?: LauncherCategory[];
  /** When true, hides the 3 category pills (used when pills are docked in the top bar). */
  hidePills?: boolean;
}

type MarketScope = 'india' | 'us';
type StudioObjective = 'trade' | 'invest' | null;

export function BlueprintLauncherGate({
  activeMarket,
  onSelectStrategy,
  objective,
  onObjectiveChange,
  startCollapsed = false,
  mobileSheet = false,
  selectedCategory: controlledCategory,
  onCategoryChange,
  visibleCategories,
  hidePills = false,
}: BlueprintLauncherGateProps) {
  const { marketRegime } = useApp();
  const [internalObjective, setInternalObjective] = useState<StudioObjective>('invest');
  const [internalCategory, setInternalCategory] = useState<LauncherCategory | null>(
    startCollapsed ? null : objective === 'trade' ? 'equity_setups' : 'goal_rebalance'
  );
  const selectedCategory = controlledCategory !== undefined ? controlledCategory : internalCategory;
  const setSelectedCategory = (next: LauncherCategory | null) => {
    setInternalCategory(next);
    onCategoryChange?.(next);
  };
  const marketScope: MarketScope = marketRegime === 'US' ? 'us' : 'india';
  const resolvedActiveMarket = activeMarket || (marketScope === 'us' ? 'us_equities' : 'stocks');

  const currentObjective = objective !== undefined ? objective : internalObjective;
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [derivativesFilter, setDerivativesFilter] = useState<'all' | 'options' | 'futures'>('all');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (startCollapsed && selectedCategory === null) return;
    if (controlledCategory !== undefined) return;
    if (currentObjective === 'trade') {
      setInternalCategory('equity_setups');
    } else if (selectedCategory === 'equity_setups') {
      setInternalCategory('goal_rebalance');
    }
  }, [currentObjective, selectedCategory, startCollapsed, controlledCategory]);

  const scopedStrategies = useMemo(
    () =>
      STRATEGY_ZOO_CATALOG.filter((strategy) => {
        const ac = getStrategyAssetClass(strategy);
        if (ac !== 'stocks' && ac !== 'etfs') return false;
        const isUS =
          strategy.market === 'us_equities' ||
          (strategy.market as string) === 'us_equity';
        return marketScope === 'us' ? isUS : !isUS;
      }),
    [marketScope]
  );

  const rebalanceStrategies = useMemo(
    () => scopedStrategies.filter((s) => getStrategyAssetClass(s) === 'etfs'),
    [scopedStrategies]
  );

  const equityStrategies = useMemo(
    () => scopedStrategies.filter((s) => getStrategyAssetClass(s) === 'stocks'),
    [scopedStrategies]
  );

  const derivativesBlueprints = useMemo(
    () => getDerivativesBlueprints(marketScope),
    [marketScope]
  );

  const filteredDerivatives = useMemo(
    () =>
      derivativesFilter === 'all'
        ? derivativesBlueprints
        : derivativesBlueprints.filter((d) => d.instrumentKind === derivativesFilter),
    [derivativesBlueprints, derivativesFilter]
  );

  const ALL_CATEGORIES: Array<{
    id: LauncherCategory;
    label: string;
    hint: string;
    count: number;
    Icon: typeof SlidersHorizontal;
  }> = [
    {
      id: 'goal_rebalance',
      label: 'Rebalance Rules',
      hint: 'Set rules for when and how your portfolio rebalances.',
      count: REBALANCE_POLICY_CATALOG.length,
      Icon: SlidersHorizontal,
    },
    {
      id: 'rebalance_strategies',
      label: 'Portfolio Templates',
      hint: 'Start from a ready-made ETF mix, then adjust it.',
      count: rebalanceStrategies.length,
      Icon: PieChart,
    },
    {
      id: 'equity_setups',
      label: 'Stock Setups',
      hint: 'Pick a trading approach for buying and selling stocks.',
      count: equityStrategies.length,
      Icon: BarChart2,
    },
    {
      id: 'derivatives_setups',
      label: 'Options & Futures',
      hint: 'Verified multi-leg options spreads and index futures setups.',
      count: derivativesBlueprints.length,
      Icon: Layers,
    },
  ];

  const CATEGORIES = visibleCategories
    ? ALL_CATEGORIES.filter((cat) => visibleCategories.includes(cat.id))
    : ALL_CATEGORIES;

  const handleCategoryClick = (category: LauncherCategory) => {
    triggerHaptic('light');
    if (startCollapsed && mobileSheet && selectedCategory === category) {
      setSelectedCategory(null);
      return;
    }
    setSelectedCategory(category);
    const nextObjective: StudioObjective =
      category === 'equity_setups' || category === 'derivatives_setups' ? 'trade' : 'invest';
    setInternalObjective(nextObjective);
    onObjectiveChange?.(nextObjective);
  };

  const handlePolicySelect = ({ policy, example }: RebalancePolicySelection) => {
    triggerHaptic('heavy');
    onSelectStrategy(
      buildRebalancePolicyStrategy(policy, example, marketScope === 'us' ? 'US' : 'INDIA')
    );
  };

  // Clean Antigravity 3-pill + minimal inline list (desktop) or vaul bottom sheet (mobile)
  if (startCollapsed) {
    const activeCategoryMeta = CATEGORIES.find((c) => c.id === selectedCategory);
    const listRows = (
      <div className="divide-y divide-[var(--qp-border)]/50">
        {selectedCategory === 'goal_rebalance' &&
          REBALANCE_POLICY_CATALOG.map((policy) => {
            const firstExample = policy.examples[0];
            const specLabel = firstExample?.cadence
              ? `${firstExample.cadence.charAt(0)}${firstExample.cadence.slice(1).toLowerCase()} • ${firstExample.driftPct}% Drift`
              : policy.complexity;
            return (
              <button
                key={policy.id}
                type="button"
                onClick={() => {
                  if (mobileSheet) setSelectedCategory(null);
                  handlePolicySelect({
                    policy,
                    example: firstExample,
                  });
                }}
                className="w-full flex items-center justify-between gap-4 px-4 py-3 text-left hover:bg-[var(--qp-surface-hover)] active:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer group"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-[var(--qp-text)] truncate">
                    {policy.title}
                  </div>
                  <div className="text-[11px] text-[var(--qp-text-muted)] truncate mt-0.5">
                    {policy.plainEnglish}
                  </div>
                </div>
                <span className="hidden sm:inline-block shrink-0 font-mono text-[10px] tabular-nums text-[var(--qp-text-dim)]">
                  {specLabel}
                </span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[var(--qp-text-dim)] group-hover:text-[var(--qp-text)] group-hover:translate-x-0.5 transition-all" />
              </button>
            );
          })}

        {selectedCategory === 'rebalance_strategies' &&
          rebalanceStrategies.map((strategy) => {
            const presentation = getRebalanceBlueprintPresentation(strategy);
            const tf = strategy.resolved_strategy?.timeframe?.candle_interval || '1d';
            const assetCount = strategy.resolved_strategy?.market?.symbols?.length;
            const specLabel = assetCount ? `${tf} • ${assetCount} ETFs` : `${tf} • ${strategy.style}`;
            return (
              <button
                key={strategy.strategy_id}
                type="button"
                onClick={() => {
                  if (mobileSheet) setSelectedCategory(null);
                  triggerHaptic('heavy');
                  onSelectStrategy(strategy);
                }}
                className="w-full flex items-center justify-between gap-4 px-4 py-3 text-left hover:bg-[var(--qp-surface-hover)] active:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer group"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-[var(--qp-text)] truncate">
                    {strategy.name}
                  </div>
                  <div className="text-[11px] text-[var(--qp-text-muted)] truncate mt-0.5">
                    {presentation.summary}
                  </div>
                </div>
                <span className="hidden sm:inline-block shrink-0 font-mono text-[10px] tabular-nums text-[var(--qp-text-dim)]">
                  {specLabel}
                </span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[var(--qp-text-dim)] group-hover:text-[var(--qp-text)] group-hover:translate-x-0.5 transition-all" />
              </button>
            );
          })}

        {selectedCategory === 'equity_setups' &&
          (equityStrategies.length > 0 ? equityStrategies : scopedStrategies).map((strategy) => {
            const presentation = getTradingBlueprintPresentation(strategy);
            const tf = strategy.resolved_strategy?.timeframe?.candle_interval || strategy.style;
            const leadSym = strategy.resolved_strategy?.market?.symbols?.[0];
            const specLabel = leadSym ? `${tf} • ${leadSym}` : `${tf} • ${strategy.direction}`;
            return (
              <button
                key={strategy.strategy_id}
                type="button"
                onClick={() => {
                  if (mobileSheet) setSelectedCategory(null);
                  triggerHaptic('heavy');
                  onSelectStrategy(strategy);
                }}
                className="w-full flex items-center justify-between gap-4 px-4 py-3 text-left hover:bg-[var(--qp-surface-hover)] active:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer group"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-[var(--qp-text)] truncate">
                    {presentation.title}
                  </div>
                  <div className="text-[11px] text-[var(--qp-text-muted)] truncate mt-0.5">
                    {presentation.plainEnglish}
                  </div>
                </div>
                <span className="hidden sm:inline-block shrink-0 font-mono text-[10px] tabular-nums text-[var(--qp-text-dim)]">
                  {specLabel}
                </span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[var(--qp-text-dim)] group-hover:text-[var(--qp-text)] group-hover:translate-x-0.5 transition-all" />
              </button>
            );
          })}

        {selectedCategory === 'derivatives_setups' && (
          <>
            <div className="flex items-center justify-between gap-2 px-4 py-2 bg-[var(--qp-bg-secondary)]/40">
              <div className="flex items-center gap-1.5">
                {(['all', 'options', 'futures'] as const).map((kind) => {
                  const active = derivativesFilter === kind;
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setDerivativesFilter(kind);
                      }}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition cursor-pointer ${
                        active
                          ? 'bg-[var(--qp-surface-hover)] text-[var(--qp-text)] border border-[var(--qp-text)]/30'
                          : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
                      }`}
                    >
                      {kind === 'all' ? 'All' : kind === 'options' ? 'Options' : 'Futures'}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-[var(--qp-text-dim)]">
                  {marketScope === 'us' ? 'US · OPRA / CME' : 'India · NFO'}
                </span>
                <MarketRegimeToggle variant="compact" />
              </div>
            </div>
            {filteredDerivatives.map((strategy) => (
              <button
                key={strategy.strategy_id}
                type="button"
                onClick={() => {
                  if (mobileSheet) setSelectedCategory(null);
                  triggerHaptic('heavy');
                  onSelectStrategy(strategy);
                }}
                className="w-full flex items-center justify-between gap-4 px-4 py-3 text-left hover:bg-[var(--qp-surface-hover)] active:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer group"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-[var(--qp-text)] truncate">
                    {strategy.name}
                  </div>
                  <div className="text-[11px] text-[var(--qp-text-muted)] truncate mt-0.5">
                    {strategy.plainEnglish}
                  </div>
                </div>
                <span className="hidden sm:inline-block shrink-0 font-mono text-[10px] tabular-nums text-[var(--qp-text-dim)]">
                  {strategy.specLabel}
                </span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[var(--qp-text-dim)] group-hover:text-[var(--qp-text)] group-hover:translate-x-0.5 transition-all" />
              </button>
            ))}
          </>
        )}
      </div>
    );

    return (
      <div className="w-full flex flex-col items-center gap-3 font-sans">
        {!hidePills && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {CATEGORIES.map(({ id, label, Icon }) => {
              const isSelected = selectedCategory === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleCategoryClick(id)}
                  className={`inline-flex items-center gap-2 rounded-full border px-3.5 sm:px-4 py-2 text-xs font-medium transition-all active:scale-[0.98] cursor-pointer ${
                    isSelected
                      ? 'border-[var(--qp-text)]/40 bg-[var(--qp-surface-hover)] text-[var(--qp-text)] shadow-xs'
                      : 'border-[var(--qp-border)] bg-[var(--qp-surface)] text-[var(--qp-text-muted)] hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        )}

        {mobileSheet && isMobileViewport ? (
          <Drawer.Root
            open={selectedCategory !== null}
            onOpenChange={(open) => {
              if (!open) setSelectedCategory(null);
            }}
          >
            <Drawer.Portal>
              <Drawer.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs" />
              <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 mt-24 flex max-h-[78dvh] flex-col rounded-t-3xl border-t border-[var(--qp-border)] bg-[var(--qp-surface)] font-sans outline-none pb-[max(1rem,env(safe-area-inset-bottom))]">
                <div className="mx-auto mt-3 mb-2 h-1 w-10 rounded-full bg-[var(--qp-border)]" />
                <div className="flex items-center justify-between px-4 pb-2.5 border-b border-[var(--qp-border)]/70">
                  <Drawer.Title className="text-sm font-semibold text-[var(--qp-text)]">
                    {activeCategoryMeta?.label || 'Choose a starting point'}
                  </Drawer.Title>
                  <button
                    type="button"
                    onClick={() => setSelectedCategory(null)}
                    aria-label="Close"
                    className="p-1.5 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto custom-scrollbar">
                  {listRows}
                </div>
              </Drawer.Content>
            </Drawer.Portal>
          </Drawer.Root>
        ) : (
          selectedCategory !== null && (
            <div className="w-full max-w-3xl rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)]/90 max-h-[380px] overflow-y-auto custom-scrollbar shadow-lg">
              {listRows}
            </div>
          )
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto bg-[var(--qp-bg)] p-3 font-sans custom-scrollbar sm:p-4">
      {/* 3-Category Studio Launcher Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--qp-border)] pb-2">
        <LayoutGroup id="studioCategoryTabs">
          <div className="grid w-full grid-cols-4 sm:inline-flex sm:w-auto items-center gap-1 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] p-1">
            {CATEGORIES.map(({ id, label, count, Icon }) => {
              const isSelected = selectedCategory === id;
              const shortLabel =
                id === 'goal_rebalance'
                  ? 'Rules'
                  : id === 'rebalance_strategies'
                  ? 'Templates'
                  : id === 'derivatives_setups'
                  ? 'F&O'
                  : 'Setups';
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleCategoryClick(id)}
                  className={`relative flex items-center justify-center gap-1 sm:gap-1.5 rounded-lg border border-transparent px-1.5 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-transform active:scale-[0.97] cursor-pointer ${
                    isSelected
                      ? 'font-semibold text-[var(--qp-text)]'
                      : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="studioCategoryPill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
                      className="absolute inset-0 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] shadow-2xs z-0"
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5 shrink-0 text-[var(--qp-text-muted)]" />
                  <span className="relative z-10 sm:hidden">{shortLabel}</span>
                  <span className="relative z-10 hidden sm:inline">{label}</span>
                  <span className="relative z-10 text-[10px] sm:text-[11px] tabular-nums opacity-65">({count})</span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>
        {startCollapsed && (
          <button
            type="button"
            onClick={() => setSelectedCategory(null)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
        )}
      </div>

      {/* Selected Category Workspace */}
      <div className="mt-1 flex-1">
        {selectedCategory === 'goal_rebalance' && (
          <RebalancePolicySelector
            key={`policy-${marketScope}`}
            marketRegime={marketScope === 'us' ? 'US' : 'INDIA'}
            onSelect={handlePolicySelect}
          />
        )}
        {selectedCategory === 'rebalance_strategies' && (
          <RebalanceBlueprintSelector
            key={`rebalance-${marketScope}`}
            strategies={rebalanceStrategies}
            onSelect={onSelectStrategy}
          />
        )}
        {selectedCategory === 'equity_setups' && (
          <TradingBlueprintSelector
            key={`equity-${marketScope}`}
            strategies={equityStrategies.length > 0 ? equityStrategies : scopedStrategies}
            activeMarket={resolvedActiveMarket}
            onSelect={onSelectStrategy}
          />
        )}
        {selectedCategory === 'derivatives_setups' && (
          <div className="mt-2 rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)]/90 divide-y divide-[var(--qp-border)]/50 overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-4 py-2 bg-[var(--qp-bg-secondary)]/40">
              <div className="flex items-center gap-1.5">
                {(['all', 'options', 'futures'] as const).map((kind) => {
                  const active = derivativesFilter === kind;
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setDerivativesFilter(kind);
                      }}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition cursor-pointer ${
                        active
                          ? 'bg-[var(--qp-surface-hover)] text-[var(--qp-text)] border border-[var(--qp-text)]/30'
                          : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
                      }`}
                    >
                      {kind === 'all' ? 'All' : kind === 'options' ? 'Options' : 'Futures'}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-[var(--qp-text-dim)]">
                  {marketScope === 'us' ? 'US · OPRA / CME' : 'India · NFO'}
                </span>
                <MarketRegimeToggle variant="compact" />
              </div>
            </div>
            {filteredDerivatives.map((strategy) => (
              <button
                key={strategy.strategy_id}
                type="button"
                onClick={() => {
                  triggerHaptic('heavy');
                  onSelectStrategy(strategy);
                }}
                className="w-full flex items-center justify-between gap-4 px-4 py-3 text-left hover:bg-[var(--qp-surface-hover)] active:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer group"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-[var(--qp-text)] truncate">
                    {strategy.name}
                  </div>
                  <div className="text-[11px] text-[var(--qp-text-muted)] truncate mt-0.5">
                    {strategy.plainEnglish}
                  </div>
                </div>
                <span className="hidden sm:inline-block shrink-0 font-mono text-[10px] tabular-nums text-[var(--qp-text-dim)]">
                  {strategy.specLabel}
                </span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[var(--qp-text-dim)] group-hover:text-[var(--qp-text)] group-hover:translate-x-0.5 transition-all" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-auto flex shrink-0 items-center gap-1.5 pt-3 text-[10px] text-[var(--qp-text-dim)]">
        <Info className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Software tool only — you set the rules and weights.</span>
      </div>
    </div>
  );
}
