'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, TrendingUp } from 'lucide-react';

interface TCASummary {
  strategy_id: string;
  broker_name: string;
  total_trades: number;
  avg_slippage_bps: number;
  median_slippage_bps: number;
  p95_slippage_bps: number | null;
  worst_fill_slippage_bps: number;
  total_transaction_costs_inr: number;
  backtest_assumed_slippage_bps: number;
  actual_vs_assumed_gap_bps: number;
  avg_time_to_fill_ms: number | null;
}

export function BacktestVsRealityCard({ summaries }: { summaries: TCASummary[] }) {
  if (!summaries.length) {
    return <div className="text-[var(--qp-text-muted)] text-center py-8">No real fills with supplied backtest assumptions are available for comparison.</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[var(--qp-text)]">Backtest Assumptions vs Reality</h3>
        <span className="text-[10px] font-sans text-[var(--qp-text-dim)]">
          Is your execution costing more than your backtest predicted?
        </span>
      </div>

      <div className="space-y-3">
        {summaries.map((summary) => {
          const gap = summary.actual_vs_assumed_gap_bps;
          const isGood = gap <= 0;
          const isAcceptable = gap <= 3;
          const isBad = gap > 5;

          return (
            <div
              key={`${summary.strategy_id}-${summary.broker_name}`}
              className="p-5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]"
            >
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h4 className="text-sm font-semibold text-[var(--qp-text)]">{summary.strategy_id}</h4>
                  <span className="text-[10px] text-[var(--qp-text-muted)]">
                    via {summary.broker_name} &middot; {summary.total_trades} trades
                  </span>
                </div>
                <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold ${
                  isGood ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' :
                  isAcceptable ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' :
                  'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                }`}>
                  {isGood ? <CheckCircle2 className="w-3 h-3" /> :
                   isBad ? <AlertTriangle className="w-3 h-3" /> :
                   <TrendingUp className="w-3 h-3" />}
                  {isGood ? 'BETTER THAN EXPECTED' : isAcceptable ? 'WITHIN TOLERANCE' : 'EXECUTION GAP'}
                </div>
              </div>

              {/* Comparison visualization */}
              <div className="grid grid-cols-3 gap-4">
                <ComparisonMetric
                  label="Backtest Assumed"
                  value={`${summary.backtest_assumed_slippage_bps.toFixed(1)} bps`}
                  sublabel="What your backtest used"
                />
                <ComparisonMetric
                  label="Actual Avg"
                  value={`${summary.avg_slippage_bps.toFixed(1)} bps`}
                  sublabel="Real execution slippage"
                  highlight={isBad ? 'rose' : isGood ? 'emerald' : 'amber'}
                />
                <ComparisonMetric
                  label="Gap"
                  value={`${gap > 0 ? '+' : ''}${gap.toFixed(1)} bps`}
                  sublabel={isBad ? 'Costing you real money' : isGood ? 'Saving vs assumption' : 'Marginal difference'}
                  highlight={isBad ? 'rose' : isGood ? 'emerald' : undefined}
                />
              </div>

              {/* Additional metrics row */}
              <div className="grid grid-cols-4 gap-3 mt-4 pt-3 border-t border-[var(--qp-border)]">
                <MiniStat label="Median" value={`${summary.median_slippage_bps.toFixed(1)} bps`} />
                <MiniStat label="P95" value={summary.p95_slippage_bps ? `${summary.p95_slippage_bps.toFixed(1)} bps` : '—'} />
                <MiniStat label="Worst Fill" value={`${summary.worst_fill_slippage_bps.toFixed(1)} bps`} />
                <MiniStat label="Total Costs" value={`₹${summary.total_transaction_costs_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`} />
              </div>

              {/* Impact estimate */}
              {isBad && (
                <div className="mt-3 p-3 rounded-lg bg-rose-500/5 border border-rose-500/20">
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">
                    Your execution is costing <strong>{gap.toFixed(1)} bps more</strong> than your backtest assumed.
                    Over {summary.total_trades} trades, this gap erodes approximately{' '}
                    <strong>
                      ₹{Math.round(
                        summary.total_transaction_costs_inr *
                          (summary.avg_slippage_bps > 0 ? gap / summary.avg_slippage_bps : 0)
                      ).toLocaleString('en-IN')}
                    </strong>{' '}
                    of your P&L.
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ComparisonMetric({
  label,
  value,
  sublabel,
  highlight,
}: {
  label: string;
  value: string;
  sublabel: string;
  highlight?: 'rose' | 'emerald' | 'amber';
}) {
  const colorClass = highlight === 'rose'
    ? 'text-rose-600 dark:text-rose-400'
    : highlight === 'emerald'
    ? 'text-emerald-600 dark:text-emerald-400'
    : highlight === 'amber'
    ? 'text-amber-600 dark:text-amber-400'
    : 'text-[var(--qp-text)]';

  return (
    <div className="text-center">
      <div className="text-[10px] font-sans uppercase text-[var(--qp-text-muted)] mb-1">{label}</div>
      <div className={`text-lg font-bold ${colorClass}`}>{value}</div>
      <div className="text-[9px] text-[var(--qp-text-dim)] mt-0.5">{sublabel}</div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[9px] font-sans uppercase text-[var(--qp-text-dim)]">{label}</div>
      <div className="text-xs font-semibold text-[var(--qp-text)]">{value}</div>
    </div>
  );
}
