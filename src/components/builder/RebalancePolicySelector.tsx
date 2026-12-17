'use client';

import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, Check, CircleDollarSign, Landmark, PieChart, Repeat2, ShieldCheck, SlidersHorizontal, TrendingDown } from 'lucide-react';
import {
  REBALANCE_POLICY_CATALOG,
  mapPolicyAssetsForMarket,
  type RebalanceMethod,
  type RebalancePolicy,
  type RebalancePolicyExample,
} from '@/lib/rebalance-policy-catalog';
import { useApp } from '@/context/AppContext';

export interface RebalancePolicySelection {
  policy: RebalancePolicy;
  example: RebalancePolicyExample;
}

interface Props {
  onSelect: (selection: RebalancePolicySelection) => void;
  marketRegime?: 'INDIA' | 'US';
}

const METHOD_ICONS: Record<RebalanceMethod, typeof CalendarDays> = {
  SCHEDULED: CalendarDays,
  DRIFT: SlidersHorizontal,
  CASH_FLOW: CircleDollarSign,
  RISK_BASED: PieChart,
  TACTICAL: Repeat2,
  TAX_AWARE: Landmark,
  HEDGE_ROLL: TrendingDown,
};

/** Guided goal-based portfolio rebalancing selection with market-aware asset examples. */
export function RebalancePolicySelector({ onSelect, marketRegime: marketProp }: Props) {
  const { marketRegime: appRegime } = useApp();
  const resolvedRegime = marketProp || appRegime;
  const isUS = resolvedRegime === 'US';

  const [selectedPolicyId, setSelectedPolicyId] = useState<RebalanceMethod | null>(null);
  const [selectedExampleId, setSelectedExampleId] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);

  const policies = REBALANCE_POLICY_CATALOG;
  const selectedPolicy = policies.find(policy => policy.id === selectedPolicyId);
  const selectedExample = selectedPolicy?.examples.find(example => example.id === selectedExampleId);

  if (selectedPolicy && selectedExample && reviewing) {
    const Icon = METHOD_ICONS[selectedPolicy.id];
    return (
      <section aria-labelledby="rebalance-policy-title" className="pt-3 sm:pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setReviewing(false)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-1.5 text-xs font-medium text-[var(--qp-text-muted)] transition hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff6a00] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to rules
          </button>

          {/* Slim step indicator — step 1 done, step 2 active */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium" aria-label="Rebalancing steps">
            <span className="text-[#ff6a00]">1. Pick a rule</span>
            <ArrowRight className="h-3 w-3 text-[var(--qp-text-dim)]" aria-hidden="true" />
            <span className="text-[var(--qp-text)]">2. Set your stocks</span>
            <ArrowRight className="h-3 w-3 text-[var(--qp-text-dim)]" aria-hidden="true" />
            <span className="text-[var(--qp-text-dim)]">3. Preview trades</span>
          </div>
        </div>

        {/* Compact rule header */}
        <div className="mt-2 flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#ff6a00]/30 bg-[#ff6a00]/10 text-[#ff6a00]">
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="rebalance-policy-title" className="text-lg font-semibold tracking-[-0.02em] text-[var(--qp-text)] sm:text-xl">
                {selectedPolicy.title}
              </h2>
              <span className="rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--qp-text-muted)]">
                {selectedPolicy.complexity} · Rule template
              </span>
            </div>
            <p className="mt-1 max-w-[85ch] truncate text-xs leading-5 text-[var(--qp-text-muted)]">{selectedPolicy.plainEnglish}</p>
          </div>
        </div>

        <div className="mt-5">
          <h3 className="text-sm font-semibold text-[var(--qp-text)]">Pick a starting example</h3>
          <p className="mt-1 text-xs text-[var(--qp-text-muted)]">Examples only — change any stock, weight, or schedule in the next step.</p>

          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3">
            {selectedPolicy.examples.map(example => {
              const active = selectedExampleId === example.id;
              const mappedAssets = mapPolicyAssetsForMarket(example.assets, isUS);
              return (
                <button
                  key={example.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedExampleId(example.id)}
                  className={`group flex h-full flex-col rounded-xl border p-4 text-left transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff6a00] ${
                    active
                      ? 'border-[#ff6a00]/60 bg-[#ff6a00]/10'
                      : 'border-[var(--qp-border)] bg-[var(--qp-surface)] hover:-translate-y-0.5 hover:border-[var(--qp-border-hover)] hover:bg-[var(--qp-surface-hover)]'
                  }`}
                >
                  <span className="flex flex-wrap items-start gap-x-2.5 gap-y-1.5">
                    <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${active ? 'border-[#ff6a00] bg-[#ff6a00] text-white' : 'border-[var(--qp-border)]'}`}>
                      {active && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                    </span>
                    <span className="min-w-0 flex-1 text-sm font-semibold leading-5 text-[var(--qp-text)]">{example.title}</span>
                    <span className="inline-flex shrink-0 items-center rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] px-2 py-0.5 text-[10px] font-medium uppercase tabular-nums tracking-wide text-[var(--qp-text-muted)]">
                      {example.cadence.replace('_', ' ')} · ±{example.driftPct}%
                    </span>
                  </span>

                  <span className="mt-2 block text-xs leading-5 text-[var(--qp-text-muted)]">{example.description}</span>

                  <span className="mt-3 flex flex-wrap gap-1.5">
                    {mappedAssets.map((a) => (
                      <span key={a.sym} className="rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-[var(--qp-text-dim)]">
                        {a.sym} {a.weightPct}%
                      </span>
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary action bar — kept directly below the grid so the CTA stays above the fold */}
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => setReviewing(false)}
            className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-[var(--qp-text-muted)] transition hover:text-[var(--qp-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff6a00] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Cancel
          </button>
          <button
            type="button"
            onClick={() => onSelect({ policy: selectedPolicy, example: selectedExample })}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#ff6a00] px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-[#e55f00] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff6a00] cursor-pointer"
          >
            Continue to Set Stocks <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <dl className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-[var(--qp-text)]">How trade sizes work</dt>
            <dd className="mt-1.5 text-xs leading-5 text-[var(--qp-text-muted)]">{selectedPolicy.tradeLogic}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[var(--qp-text)]">Your control</dt>
            <dd className="mt-1.5 text-xs leading-5 text-[var(--qp-text-muted)]">{selectedPolicy.execution}</dd>
          </div>
        </dl>

        <p className="mt-4 flex max-w-2xl items-start gap-2 text-[11px] leading-5 text-[var(--qp-text-dim)]">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--qp-text-muted)]" />
          You control every stock, weight, and limit. Always preview before sending to your broker.
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="rebalance-policy-title" className="pt-2">
      <p id="rebalance-policy-title" className="text-xs font-medium text-[var(--qp-text-muted)]">
        Pick a rebalancing rule to keep your portfolio on target.
      </p>

      <div className="mt-2.5 grid grid-cols-1 gap-3 md:grid-cols-2">
        {policies.map(policy => {
          const Icon = METHOD_ICONS[policy.id];
          return (
            <button
              key={policy.id}
              type="button"
              onClick={() => {
                setSelectedPolicyId(policy.id);
                setSelectedExampleId(policy.examples[0]?.id || null);
                setReviewing(true);
              }}
              className="group flex min-h-[118px] w-full flex-col rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-4 text-left shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-[#ff6a00]/60 hover:bg-[var(--qp-surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff6a00] cursor-pointer"
            >
              <span className="flex min-w-0 items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] transition group-hover:border-[#ff6a00]/40 group-hover:text-[#ff6a00]">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--qp-text)]">{policy.title}</span>
                    <span className="rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--qp-text-muted)]">
                      {policy.complexity}
                    </span>
                  </span>
                  <span className="mt-1.5 block max-w-[58ch] text-xs leading-5 text-[var(--qp-text-muted)]">{policy.plainEnglish}</span>
                </span>
              </span>
              <span className="mt-auto inline-flex items-center gap-1 pt-3 text-xs font-semibold text-[var(--qp-text-muted)] transition-colors group-hover:text-[var(--qp-text)]">
                Configure <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default RebalancePolicySelector;
