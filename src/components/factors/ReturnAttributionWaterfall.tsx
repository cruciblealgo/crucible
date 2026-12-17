'use client';

import React from 'react';

interface Contributions {
  market: number;
  momentum: number;
  mean_reversion: number;
  volatility: number;
}

interface Props {
  contributions: Contributions | null;
  idiosyncratic: number;
  totalReturn: number;
}

export function ReturnAttributionWaterfall({ contributions, idiosyncratic, totalReturn }: Props) {
  if (!contributions) {
    return <div className="flex items-center justify-center h-48 text-[var(--qp-text-muted)] text-sm">No data</div>;
  }

  const items = [
    { label: 'Market', value: contributions.market, color: 'bg-blue-500' },
    { label: 'Momentum', value: contributions.momentum, color: 'bg-violet-500' },
    { label: 'Mean Rev', value: contributions.mean_reversion, color: 'bg-zinc-200 text-zinc-900' },
    { label: 'Volatility', value: contributions.volatility, color: 'bg-amber-500' },
    { label: 'Alpha (α)', value: idiosyncratic, color: 'bg-emerald-500' },
  ];

  const maxAbs = Math.max(...items.map(i => Math.abs(i.value)), Math.abs(totalReturn), 1);

  let runningTotal = 0;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[var(--qp-text)]">Return Attribution</h3>
        <span className={`text-sm font-bold ${totalReturn >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
          {totalReturn >= 0 ? '+' : ''}{totalReturn.toFixed(2)}%
        </span>
      </div>

      <div className="space-y-2">
        {items.map((item) => {
          const prevTotal = runningTotal;
          runningTotal += item.value;
          const barWidth = (Math.abs(item.value) / maxAbs) * 50;
          const isPositive = item.value >= 0;

          return (
            <div key={item.label} className="flex items-center gap-3">
              <span className="w-16 text-[10px] font-sans text-[var(--qp-text-muted)] text-right shrink-0">
                {item.label}
              </span>
              <div className="flex-1 h-7 relative flex items-center">
                {/* Center line */}
                <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[var(--qp-border)]" />
                {/* Bar */}
                <div
                  className={`absolute h-5 rounded-sm ${item.color} opacity-70`}
                  style={{
                    left: isPositive ? '50%' : `${50 - barWidth}%`,
                    width: `${barWidth}%`,
                  }}
                />
              </div>
              <span className={`w-14 text-right text-xs font-sans font-bold ${
                item.value >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
              }`}>
                {item.value >= 0 ? '+' : ''}{item.value.toFixed(2)}%
              </span>
            </div>
          );
        })}

        {/* Total */}
        <div className="flex items-center gap-3 pt-2 border-t border-[var(--qp-border)]">
          <span className="w-16 text-[10px] font-sans font-bold text-[var(--qp-text)] text-right">TOTAL</span>
          <div className="flex-1" />
          <span className={`w-14 text-right text-xs font-sans font-bold ${
            totalReturn >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
          }`}>
            {totalReturn >= 0 ? '+' : ''}{totalReturn.toFixed(2)}%
          </span>
        </div>
      </div>
    </div>
  );
}
