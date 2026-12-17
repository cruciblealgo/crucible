'use client';

import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Compass, ShieldCheck } from 'lucide-react';
import type { StrategyArchetypeMetadata } from '@/lib/strategy-zoo';
import { getStrategyAssetClass } from '@/lib/strategy-zoo';
import { getTradingBlueprintPresentation } from '@/lib/trading-blueprint-catalog';
import type { FurnaceMarketType } from '@/components/builder/FurnaceMarketBar';
import { ExecutionSupportBadge } from '@/components/execution/ExecutionSupportBadge';

interface Props {
  strategies: StrategyArchetypeMetadata[];
  activeMarket: FurnaceMarketType;
  onSelect: (strategy: StrategyArchetypeMetadata) => void;
}

/** One decision at a time: purpose, a small curated list, then a focused review. */
export function TradingBlueprintSelector({ strategies, activeMarket, onSelect }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [reviewing, setReviewing] = useState(false);

  const supportedStrategies = useMemo(() => {
    return strategies.filter(strategy => {
      const ac = getStrategyAssetClass(strategy);
      return ac === 'stocks' || ac === 'etfs';
    });
  }, [strategies]);

  const visible = useMemo(() => {
    const search = query.trim().toLowerCase();
    return supportedStrategies.filter(strategy => {
      if (!search) return true;
      const presentation = getTradingBlueprintPresentation(strategy);
      return `${strategy.name} ${strategy.mechanism} ${presentation.structure}`.toLowerCase().includes(search);
    });
  }, [supportedStrategies, query]);
  const selected = visible.find(strategy => strategy.strategy_id === selectedId);
  const presentation = selected ? getTradingBlueprintPresentation(selected) : null;

  if (selected && presentation && reviewing) {
    return (
      <section aria-labelledby="trading-blueprints-title" className="pt-5 sm:pt-7">
        <button
          type="button"
          onClick={() => setReviewing(false)}
          className="mb-6 inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-medium text-[var(--qp-text-muted)] transition hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
        >
          <ArrowLeft className="h-4 w-4" /> Back to setups
        </button>
        <div className="max-w-3xl">
          <div className="flex items-start gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-400">
              <Compass className="h-5 w-5" />
            </span>
            <div>
              <h2 id="trading-blueprints-title" className="text-xl font-semibold tracking-[-0.02em] text-[var(--qp-text)] sm:text-2xl">{presentation.title}</h2>
              <p className="mt-2 text-sm leading-6 text-[var(--qp-text-muted)]">{presentation.structure} · {presentation.complexity}</p>
            </div>
          </div>
          <p className="mt-6 max-w-[65ch] text-sm leading-7 text-[var(--qp-text)]">{presentation.plainEnglish}</p>

          <dl className="mt-7 divide-y divide-[var(--qp-border)] border-y border-[var(--qp-border)]">
            <div className="grid gap-2 py-4 sm:grid-cols-[150px_1fr] sm:gap-5">
              <dt className="text-sm font-medium text-[var(--qp-text)]">What you set</dt>
              <dd className="text-sm leading-6 text-[var(--qp-text-muted)]">{presentation.youChoose.join(' · ')}</dd>
            </div>
            <div className="grid gap-2 py-4 sm:grid-cols-[150px_1fr] sm:gap-5">
              <dt className="text-sm font-medium text-[var(--qp-text)]">How it works</dt>
              <dd className="text-sm leading-6 text-[var(--qp-text-muted)]">{presentation.example}</dd>
            </div>
          </dl>

          <div className="mt-6 flex items-start gap-3 text-sm leading-6 text-[var(--qp-text-muted)]">
            <ExecutionSupportBadge draft />
            <ShieldCheck className="mt-1 h-4 w-4 shrink-0 text-sky-400" />
            <p>{presentation.execution}</p>
          </div>
          <div className="mt-7 flex flex-col gap-4 border-t border-[var(--qp-border)] pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-md space-y-2">
              <ExecutionSupportBadge draft />
              <p className="text-xs leading-5 text-[var(--qp-text-muted)]">
                Starting template only — you set all stocks, trade sizes, and stop-loss limits.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelect(selected)}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--qp-text)] px-5 text-sm font-semibold text-[var(--qp-surface)] transition hover:opacity-90 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--qp-text)] cursor-pointer"
            >
              Open in Studio <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="trading-blueprints-title" className="pt-2">
      <p id="trading-blueprints-title" className="text-xs font-medium text-[var(--qp-text-muted)]">
        Pick a stock setup, then choose your own symbols and limits.
      </p>

      <div className="mt-2.5 grid grid-cols-1 gap-3 md:grid-cols-2">
        {visible.map(strategy => {
          const item = getTradingBlueprintPresentation(strategy);
          return (
            <button
              key={strategy.strategy_id}
              type="button"
              onClick={() => { setSelectedId(strategy.strategy_id); setReviewing(true); }}
              className="group flex min-h-[118px] w-full flex-col rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-4 text-left shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-[#ff6a00]/60 hover:bg-[var(--qp-surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff6a00] cursor-pointer"
            >
              <span className="flex min-w-0 items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] transition group-hover:border-[#ff6a00]/40 group-hover:text-[#ff6a00]">
                  <Compass className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--qp-text)]">{item.title}</span>
                    <span className="rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--qp-text-muted)]">
                      {item.complexity}
                    </span>
                  </span>
                  <span className="mt-1.5 block max-w-[58ch] text-xs leading-5 text-[var(--qp-text-muted)]">{item.structure}</span>
                </span>
              </span>
              <span className="mt-auto inline-flex items-center gap-1 pt-3 text-xs font-semibold text-[var(--qp-text-muted)] transition-colors group-hover:text-[var(--qp-text)]">
                Configure <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </button>
          );
        })}
      </div>

      {visible.length === 0 && (
        <div className="py-10 text-center">
          <p className="text-sm text-[var(--qp-text)]">No setups match this search.</p>
          <button type="button" onClick={() => setQuery('')} className="mt-3 min-h-10 text-sm font-medium text-[#ff6a00] hover:underline">Clear search</button>
        </div>
      )}
    </section>
  );
}

export default TradingBlueprintSelector;
