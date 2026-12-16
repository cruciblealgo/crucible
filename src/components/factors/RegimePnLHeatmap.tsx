'use client';

import React from 'react';

interface RegimeData {
  total_return: number;
  days: number;
  win_rate: number;
  sharpe: number;
  avg_daily_return: number;
}

interface Props {
  regimePnl: Record<string, RegimeData> | null;
}

const REGIME_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  BULL: { bg: 'bg-emerald-500/10', text: 'text-emerald-600 dark:text-emerald-400', border: 'border-emerald-500/30' },
  BEAR: { bg: 'bg-rose-500/10', text: 'text-rose-600 dark:text-rose-400', border: 'border-rose-500/30' },
  HIGH_VOL: { bg: 'bg-amber-500/10', text: 'text-amber-600 dark:text-amber-400', border: 'border-amber-500/30' },
  LOW_VOL: { bg: 'bg-zinc-800/50', text: 'text-zinc-400 dark:text-zinc-300', border: 'border-zinc-700/60' },
  RANGE_BOUND: { bg: 'bg-violet-500/10', text: 'text-violet-600 dark:text-violet-400', border: 'border-violet-500/30' },
};

export function RegimePnLHeatmap({ regimePnl }: Props) {
  if (!regimePnl || !Object.keys(regimePnl).length) {
    return <div className="flex items-center justify-center h-48 text-[var(--qp-text-muted)] text-sm">No regime data</div>;
  }

  const regimes = Object.entries(regimePnl).sort((a, b) => b[1].total_return - a[1].total_return);

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold text-[var(--qp-text)]">Performance by Market Regime</h3>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {regimes.map(([regime, data]) => {
          const colors = REGIME_COLORS[regime] || REGIME_COLORS.RANGE_BOUND;
          return (
            <div
              key={regime}
              className={`p-4 rounded-xl border ${colors.bg} ${colors.border}`}
            >
              <div className="flex items-center justify-between mb-3">
                <span className={`text-[10px] font-bold uppercase ${colors.text}`}>
                  {regime.replace('_', ' ')}
                </span>
                <span className="text-[9px] font-sans text-[var(--qp-text-dim)]">
                  {data.days} days
                </span>
              </div>

              <div className={`text-2xl font-bold mb-2 ${
                data.total_return >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
              }`}>
                {data.total_return >= 0 ? '+' : ''}{data.total_return.toFixed(1)}%
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <div className="text-[8px] font-sans text-[var(--qp-text-dim)]">Win Rate</div>
                  <div className="text-[11px] font-semibold text-[var(--qp-text)]">
                    {(data.win_rate * 100).toFixed(0)}%
                  </div>
                </div>
                <div>
                  <div className="text-[8px] font-sans text-[var(--qp-text-dim)]">Sharpe</div>
                  <div className={`text-[11px] font-semibold ${
                    data.sharpe > 1 ? 'text-emerald-500' : data.sharpe < 0 ? 'text-rose-500' : 'text-[var(--qp-text)]'
                  }`}>
                    {data.sharpe.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[8px] font-sans text-[var(--qp-text-dim)]">Avg/Day</div>
                  <div className="text-[11px] font-semibold text-[var(--qp-text)]">
                    {data.avg_daily_return >= 0 ? '+' : ''}{data.avg_daily_return.toFixed(2)}%
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
