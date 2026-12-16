'use client';

import React, { useMemo } from 'react';

interface Fill {
  slippage_bps: number;
  transaction_type: string;
}

export function SlippageDistributionChart({ fills, backtestAssumptionBps }: { fills: Fill[]; backtestAssumptionBps?: number }) {
  const { bins, backtestLine, stats } = useMemo(() => {
    const slippages = fills.map(f => f.slippage_bps).filter(s => s !== null && s !== undefined);
    if (!slippages.length) return { bins: [], backtestLine: null, stats: null };

    const min = Math.min(...slippages);
    const max = Math.max(...slippages);
    const range = max - min || 1;
    const binCount = 20;
    const binWidth = range / binCount;

    const histogram: { start: number; end: number; count: number }[] = [];
    for (let i = 0; i < binCount; i++) {
      const start = min + i * binWidth;
      const end = start + binWidth;
      const count = slippages.filter(s => s >= start && (i === binCount - 1 ? s <= end : s < end)).length;
      histogram.push({ start, end, count });
    }

    const sorted = [...slippages].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const mean = slippages.reduce((a, b) => a + b, 0) / slippages.length;
    const p95 = sorted[Math.floor(sorted.length * 0.95)];

    return {
      bins: histogram,
      backtestLine: backtestAssumptionBps ?? null,
      stats: { median, mean, p95, count: slippages.length },
    };
  }, [fills, backtestAssumptionBps]);

  if (!stats) return <div className="text-[var(--qp-text-muted)] text-center py-8">No data</div>;

  const maxCount = Math.max(...bins.map(b => b.count));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[var(--qp-text)]">Slippage Distribution</h3>
        <div className="flex items-center gap-4 text-[10px] font-sans">
          <span className="text-[var(--qp-text-muted)]">
            Mean: <strong className="text-[var(--qp-text)]">{stats.mean.toFixed(1)} bps</strong>
          </span>
          <span className="text-[var(--qp-text-muted)]">
            Median: <strong className="text-[var(--qp-text)]">{stats.median.toFixed(1)} bps</strong>
          </span>
          <span className="text-[var(--qp-text-muted)]">
            P95: <strong className="text-rose-500">{stats.p95.toFixed(1)} bps</strong>
          </span>
          <span className="text-[var(--qp-text-muted)]">
            N = {stats.count}
          </span>
        </div>
      </div>

      {/* Histogram */}
      <div className="relative h-52">
        <div className="absolute inset-0 flex items-end gap-[1px]">
          {bins.map((bin, i) => {
            const height = maxCount > 0 ? (bin.count / maxCount) * 100 : 0;
            const isNegative = bin.start < 0 && bin.end <= 0;
            const isMixed = bin.start < 0 && bin.end > 0;

            return (
              <div
                key={i}
                className="flex-1 flex flex-col items-center justify-end group relative"
              >
                <div
                  className={`w-full rounded-t-sm transition-all ${
                    isNegative
                      ? 'bg-emerald-500/70 dark:bg-emerald-400/60'
                      : isMixed
                      ? 'bg-amber-500/70 dark:bg-amber-400/60'
                      : 'bg-slate-600/70 dark:bg-slate-400/60'
                  } group-hover:opacity-80`}
                  style={{ height: `${height}%`, minHeight: bin.count > 0 ? '2px' : '0' }}
                />
                {/* Tooltip */}
                <div className="absolute bottom-full mb-2 hidden group-hover:block z-10 bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-lg px-2 py-1 text-[10px] font-sans shadow-lg whitespace-nowrap">
                  <div className="text-[var(--qp-text)]">{bin.start.toFixed(1)} – {bin.end.toFixed(1)} bps</div>
                  <div className="text-[var(--qp-text-muted)]">{bin.count} fills</div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Backtest assumption vertical line */}
        {bins.length > 0 && backtestLine !== null && (() => {
          const minVal = bins[0].start;
          const maxVal = bins[bins.length - 1].end;
          const range = maxVal - minVal || 1;
          const pct = ((backtestLine - minVal) / range) * 100;
          if (pct < 0 || pct > 100) return null;
          return (
            <div
              className="absolute top-0 bottom-0 w-px border-l-2 border-dashed border-rose-500/60"
              style={{ left: `${pct}%` }}
            >
              <span className="absolute -top-5 left-1 text-[9px] font-sans text-rose-500 whitespace-nowrap">
                Backtest assumption ({backtestLine} bps)
              </span>
            </div>
          );
        })()}
      </div>

      {/* X-axis labels */}
      <div className="flex justify-between text-[9px] font-sans text-[var(--qp-text-dim)]">
        <span>{bins[0]?.start.toFixed(0)} bps</span>
        <span>Slippage (basis points)</span>
        <span>{bins[bins.length - 1]?.end.toFixed(0)} bps</span>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 text-[10px]">
        <span className="flex items-center gap-1">
          <span className="w-3 h-3 rounded-sm bg-emerald-500/70" /> Favorable (negative slippage)
        </span>
        <span className="flex items-center gap-1">
          <span className="w-3 h-3 rounded-sm bg-slate-600/70 dark:bg-slate-400/60" /> Positive slippage
        </span>
        {backtestLine !== null && <span className="flex items-center gap-1">
          <span className="w-3 h-1 border-t-2 border-dashed border-rose-500/60" /> Supplied backtest assumption
        </span>}
      </div>
    </div>
  );
}
