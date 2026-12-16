'use client';

import { useState, useEffect } from 'react';
import { BarChart2, Loader2, Info } from 'lucide-react';

interface PnlHistogramBucket {
  bucket: string;
  min: number;
  max: number;
  count: number;
  is_win: boolean;
}

interface PnlDistributionMetrics {
  total_trades: number;
  win_trades: number;
  loss_trades: number;
  win_rate_pct: number;
  avg_win_inr: number;
  avg_loss_inr: number;
  win_loss_ratio: number;
  skewness: number;
  kurtosis: number;
}

interface PnlDistributionChartProps {
  strategyId?: string;
}

export function PnlDistributionChart({ strategyId = 'nifty-momentum-raider' }: PnlDistributionChartProps) {
  const [metrics, setMetrics] = useState<PnlDistributionMetrics | null>(null);
  const [buckets, setBuckets] = useState<PnlHistogramBucket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoveredBucket, setHoveredBucket] = useState<PnlHistogramBucket | null>(null);

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const fetchDistribution = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`${API_BASE}/trades/distribution?strategy_id=${strategyId}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) {
            if (data.metrics) setMetrics(data.metrics);
            if (data.histogram_buckets) setBuckets(data.histogram_buckets);
          }
        } else {
          if (!cancelled) setError('No live distribution data available yet');
        }
      } catch (e: any) {
        if (e?.name !== 'AbortError' && !cancelled) {
          setError('Distribution service unreachable');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchDistribution();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [strategyId, API_BASE]);

  const maxCount = buckets.length > 0 ? Math.max(...buckets.map((b) => b.count), 1) : 1;

  return (
    <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 shadow-2xl space-y-6 select-none font-sans">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-qp-border/60 pb-4">
        <div>
          <h3 className="text-base font-bold text-qp-text font-sans flex items-center gap-2">
            <BarChart2 className="w-5 h-5 text-[var(--qp-text)]" />
            Trade P&L Frequency Distribution Histogram
          </h3>
          <p className="text-xs text-qp-text-dim mt-0.5">
            Statistical distribution showing payout dispersion, skewness, and fat-tail risk kurtosis.
          </p>
        </div>

        {/* Statistical Metrics Bar */}
        {metrics && (
          <div className="flex flex-wrap items-center gap-2 font-sans">
            <div className="px-3 py-1.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-xs">
              <span className="text-qp-text-dim text-[11px]">Skewness:</span>{' '}
              <span className="text-[var(--qp-text)] font-bold">{metrics.skewness}</span>{' '}
              <span className="text-[10px] text-qp-emerald font-semibold">
                {metrics.skewness >= 0 ? '(Right-Skewed)' : '(Left-Skewed)'}
              </span>
            </div>

            <div className="px-3 py-1.5 rounded-xl bg-[var(--qp-surface)] border border-qp-amber/30 text-xs">
              <span className="text-qp-text-dim text-[11px]">Kurtosis:</span>{' '}
              <span className="text-qp-amber font-bold">{metrics.kurtosis}</span>
            </div>

            <div className="px-3 py-1.5 rounded-xl bg-qp-emerald/10 border border-qp-emerald/30 text-xs text-qp-emerald font-bold">
              Avg W/L Ratio: {metrics.win_loss_ratio}
            </div>
          </div>
        )}
      </div>

      {loading ? (
        <div className="h-48 flex flex-col items-center justify-center gap-2 text-qp-text-dim">
          <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
          <span className="text-xs">Computing empirical trade dispersion…</span>
        </div>
      ) : buckets.length === 0 || !metrics ? (
        <div className="h-48 flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-qp-border/50 text-qp-text-dim">
          <Info className="w-6 h-6 text-slate-500" />
          <p className="text-xs font-sans">No completed trade distributions available for strategy &apos;{strategyId}&apos;.</p>
          <p className="text-[11px] text-slate-500 font-sans">
            {error || 'Deploy or run an institutional backtest to generate empirical distribution metrics.'}
          </p>
        </div>
      ) : (
        /* Main Histogram Visualizer */
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-qp-text-dim font-sans">
            <span>Loss Buckets (Crimson Red)</span>
            {hoveredBucket && (
              <span className="text-[var(--qp-text)] font-bold bg-[var(--qp-surface)] px-3 py-1 rounded border border-[var(--qp-border)]">
                {hoveredBucket.bucket}: {hoveredBucket.count} Trades ({((hoveredBucket.count / metrics.total_trades) * 100).toFixed(1)}%)
              </span>
            )}
            <span>Win Buckets (Emerald Green)</span>
          </div>

          {/* Histogram Bars Container */}
          <div className="h-48 w-full bg-[var(--qp-surface)]/70 rounded-xl border border-qp-border/50 p-4 flex items-end justify-between gap-2 relative">
            {buckets.map((b, idx) => {
              const heightPct = (b.count / maxCount) * 100;
              return (
                <div
                  key={idx}
                  onMouseEnter={() => setHoveredBucket(b)}
                  onMouseLeave={() => setHoveredBucket(null)}
                  className="flex-1 flex flex-col items-center justify-end h-full group cursor-pointer"
                >
                  {/* Bar Count Tag */}
                  <span className="text-[10px] text-qp-text-dim mb-1 font-bold group-hover:text-[var(--qp-text)]">
                    {b.count}
                  </span>

                  {/* Animated Histogram Bar */}
                  <div
                    style={{ height: `${Math.max(heightPct, 6)}%` }}
                    className={`w-full rounded-t-lg transition-all duration-300 ${
                      b.is_win
                        ? 'bg-qp-emerald/80 group-hover:bg-qp-emerald group-hover:shadow-lg group-hover:shadow-qp-emerald/40'
                        : 'bg-qp-rose/80 group-hover:bg-qp-rose group-hover:shadow-lg group-hover:shadow-qp-rose/40'
                    }`}
                  />
                </div>
              );
            })}
          </div>

          {/* Bucket Labels Grid */}
          <div className="grid grid-cols-8 gap-1 text-center text-[10px] text-qp-text-dim font-sans pt-1">
            {buckets.map((b, idx) => (
              <span key={idx} className="truncate" title={b.bucket}>
                {b.bucket}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
