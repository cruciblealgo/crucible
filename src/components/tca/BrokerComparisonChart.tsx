'use client';

import React from 'react';

interface BrokerRanking {
  broker_name: string;
  avg_slippage_bps: number;
  avg_time_to_fill_ms: number | null;
  total_trades: number;
  total_costs_inr: number;
}

export function BrokerComparisonChart({ ranking }: { ranking: BrokerRanking[] }) {
  if (!ranking.length) {
    return <div className="text-[var(--qp-text-muted)] text-center py-8">No broker comparison data yet</div>;
  }

  const maxSlippage = Math.max(...ranking.map(r => Math.abs(r.avg_slippage_bps)), 1);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[var(--qp-text)]">Broker Execution Quality</h3>
        <span className="text-[10px] font-sans text-[var(--qp-text-dim)]">Ranked by avg slippage (lower = better)</span>
      </div>

      <div className="space-y-3">
        {ranking.map((broker, idx) => {
          const barWidth = (Math.abs(broker.avg_slippage_bps) / maxSlippage) * 100;
          const isGood = broker.avg_slippage_bps <= 3;
          const isOk = broker.avg_slippage_bps <= 7;

          return (
            <div
              key={broker.broker_name}
              className="p-4 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] transition"
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-3">
                  <span className={`w-6 h-6 flex items-center justify-center rounded-lg text-[10px] font-bold ${
                    idx === 0 ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' :
                    idx === 1 ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400' :
                    'bg-zinc-500/20 text-[var(--qp-text-muted)]'
                  }`}>
                    #{idx + 1}
                  </span>
                  <div>
                    <span className="text-sm font-semibold text-[var(--qp-text)]">{broker.broker_name}</span>
                    <span className="ml-2 text-[10px] text-[var(--qp-text-dim)]">{broker.total_trades} trades</span>
                  </div>
                </div>
                <div className="flex items-center gap-4 text-right">
                  <div>
                    <div className={`text-sm font-bold ${
                      isGood ? 'text-emerald-600 dark:text-emerald-400' :
                      isOk ? 'text-amber-600 dark:text-amber-400' :
                      'text-rose-600 dark:text-rose-400'
                    }`}>
                      {broker.avg_slippage_bps.toFixed(1)} bps
                    </div>
                    <div className="text-[9px] text-[var(--qp-text-dim)]">avg slippage</div>
                  </div>
                  <div>
                    <div className="text-sm font-medium text-[var(--qp-text)]">
                      {broker.avg_time_to_fill_ms ? `${broker.avg_time_to_fill_ms} ms` : '—'}
                    </div>
                    <div className="text-[9px] text-[var(--qp-text-dim)]">latency</div>
                  </div>
                  <div>
                    <div className="text-sm font-medium text-[var(--qp-text)]">
                      ₹{broker.total_costs_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </div>
                    <div className="text-[9px] text-[var(--qp-text-dim)]">total costs</div>
                  </div>
                </div>
              </div>
              {/* Slippage bar */}
              <div className="h-2 rounded-full bg-[var(--qp-bg-secondary)] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    isGood ? 'bg-emerald-500' : isOk ? 'bg-amber-500' : 'bg-rose-500'
                  }`}
                  style={{ width: `${barWidth}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
