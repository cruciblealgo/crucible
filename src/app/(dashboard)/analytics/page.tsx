'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect } from 'react';
import { BarChart3, TrendingUp, Award, Activity, ShieldCheck, Sparkles } from 'lucide-react';
import { formatINR } from '@/lib/utils';
import { useApp } from '@/context/AppContext';
import { getCachedUsdInrRate } from '@/lib/currency';
import { UserManualModal } from '@/components/manual/UserManualModal';
import { MonteCarloSandbox } from '@/components/strategies/monte-carlo-sandbox';
import Link from 'next/link';

interface BenchmarkMetrics {
  total_portfolio_pnl_inr: number;
  total_portfolio_return_pct: number;
  total_nifty50_return_pct: number;
  alpha_vs_nifty50_pct: number;
  beta_to_market: number;
  information_ratio: number;
  outperformance_inr: number;
  max_aggregate_drawdown_pct: number;
  sharpe_ratio: number;
  win_rate_pct: number;
}

interface BenchmarkTimeSeriesPoint {
  time: string;
  portfolio_equity: number;
  nifty50_benchmark: number;
  portfolio_return_pct: number;
  nifty50_return_pct: number;
}

export default function PortfolioAnalyticsPage() {
  const { marketRegime } = useApp();
  const isUS = marketRegime === 'US';
  const [activeTab, setActiveTab] = useState<'stress_test' | 'benchmark'>('stress_test');
  const [timeframe, setTimeframe] = useState<'1M' | '3M' | '6M' | '1Y' | 'ALL'>('1Y');
  const [loading, setLoading] = useState(true);
  const [isManualOpen, setIsManualOpen] = useState(false);

  const formatCurrency = (val: number) => {
    if (isUS) {
      const usdVal = val / getCachedUsdInrRate();
      const sign = usdVal < 0 ? '-' : '';
      return `${sign}$${Math.abs(Math.round(usdVal)).toLocaleString('en-US')}`;
    }
    return formatINR(val);
  };

  const [metrics, setMetrics] = useState<BenchmarkMetrics>({
    total_portfolio_pnl_inr: 0, total_portfolio_return_pct: 0, total_nifty50_return_pct: 0,
    alpha_vs_nifty50_pct: 0, beta_to_market: 0, information_ratio: 0, outperformance_inr: 0,
    max_aggregate_drawdown_pct: 0, sharpe_ratio: 0, win_rate_pct: 0,
  });

  const [timeSeries, setTimeSeries] = useState<BenchmarkTimeSeriesPoint[]>([]);

  const fetchBenchmarkData = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/analytics/benchmark-comparison?timeframe=${timeframe}`);
      if (res.ok) {
        const data = await res.json();
        if (data.metrics) setMetrics(data.metrics);
        if (data.time_series) setTimeSeries(data.time_series);
      }
    } catch {}
    finally { setLoading(false); }
  };

  useEffect(() => { fetchBenchmarkData(); }, [timeframe]);

  return (
    <div className="w-full max-w-screen-xl mx-auto px-4 lg:px-8 py-6 font-sans space-y-5">

      {/* ── HEADER ─────────────────────────────────────────────── */}
      <div className="flex items-center justify-between pb-4 border-b border-[var(--qp-border)]">
        <h1 className="text-sm font-semibold text-[var(--qp-text)] tracking-tight">Analytics</h1>
        <div className="flex items-center gap-2">
          {/* Tab toggle */}
          <div className="flex items-center border border-[var(--qp-border)] rounded-md overflow-hidden text-xs">
            {[
              { id: 'stress_test', label: 'Stress test' },
              { id: 'benchmark', label: 'Benchmark' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as 'stress_test' | 'benchmark')}
                className={`px-3 py-1.5 font-medium transition-colors cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Timeframe (benchmark tab only) */}
          {activeTab === 'benchmark' && (
            <div className="flex items-center border border-[var(--qp-border)] rounded-md overflow-hidden text-xs font-sans">
              {(['1M', '3M', '6M', '1Y', 'ALL'] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`px-2.5 py-1.5 transition-colors cursor-pointer ${
                    timeframe === tf ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]' : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── STRESS TEST TAB ────────────────────────────────────── */}
      {activeTab === 'stress_test' && (
        <MonteCarloSandbox strategyId="live-portfolio" />
      )}

      {/* ── BENCHMARK TAB ──────────────────────────────────────── */}
      {activeTab === 'benchmark' && (
        <div className="space-y-5">
          {/* Metrics row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border border-[var(--qp-border)] rounded-md divide-x divide-y sm:divide-y-0 divide-[var(--qp-border)]">
            <div className="px-5 py-4">
              <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium mb-1">Net P&amp;L</div>
              <div className={`text-xl font-bold tabular-nums ${metrics.total_portfolio_pnl_inr >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                {metrics.total_portfolio_pnl_inr > 0 ? '+' : ''}{formatCurrency(metrics.total_portfolio_pnl_inr)}
              </div>
              <div className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">{metrics.total_portfolio_return_pct > 0 ? '+' : ''}{metrics.total_portfolio_return_pct}% return</div>
            </div>
            <div className="px-5 py-4">
              <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium mb-1">
                Alpha vs {isUS ? 'S&P 500 (SPY)' : 'NIFTY 50'}
              </div>
              <div className="text-xl font-bold tabular-nums text-[var(--qp-text)]">
                {metrics.alpha_vs_nifty50_pct > 0 ? '+' : ''}{metrics.alpha_vs_nifty50_pct}%
              </div>
              <div className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">Outperf: {formatCurrency(metrics.outperformance_inr)}</div>
            </div>
            <div className="px-5 py-4">
              <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium mb-1">Beta / Info Ratio</div>
              <div className="text-xl font-bold tabular-nums text-[var(--qp-text)]">{metrics.beta_to_market || '0.00'}</div>
              <div className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">IR: {metrics.information_ratio || '0.00'}</div>
            </div>
            <div className="px-5 py-4">
              <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium mb-1">Max Drawdown</div>
              <div className="text-xl font-bold tabular-nums text-rose-500">
                {metrics.max_aggregate_drawdown_pct > 0 ? `-${metrics.max_aggregate_drawdown_pct}%` : '0.0%'}
              </div>
              <div className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">Sharpe: {metrics.sharpe_ratio || '0.00'}</div>
            </div>
          </div>

          {/* Chart panel */}
          <div className="border border-[var(--qp-border)] rounded-md overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--qp-border)] bg-[var(--qp-surface)]">
              <span className="text-xs font-semibold text-[var(--qp-text)]">
                Portfolio vs {isUS ? 'S&P 500 (SPY buy-and-hold)' : 'NIFTY 50 (buy-and-hold)'}
              </span>
              <div className="flex items-center gap-3 text-[10px] font-sans">
                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500" />Portfolio</span>
                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-zinc-400" />{isUS ? 'S&P 500 (SPY)' : 'NIFTY 50'}</span>
              </div>
            </div>

            {timeSeries.length === 0 ? (
              <div className="px-4 py-12 text-center space-y-3">
                <p className="text-xs font-medium text-[var(--qp-text)]">No deployment data yet</p>
                <p className="text-[11px] text-[var(--qp-text-dim)] max-w-xs mx-auto">
                  Deploy strategies to stream live portfolio performance and benchmark comparison.
                </p>
                <div className="flex items-center justify-center gap-2">
                  <Link href="/builder" className="px-3 py-1.5 rounded-md bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-medium hover:opacity-90 transition-opacity">
                    Build strategy
                  </Link>
                  <Link href="/brokers" className="px-3 py-1.5 rounded-md border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors">
                    Connect broker
                  </Link>
                </div>
              </div>
            ) : (
              <div className="p-5 space-y-4">
                {timeSeries.map((point, idx) => {
                  const maxVal = Math.max(...timeSeries.map((t) => t.portfolio_equity));
                  const portWidth = (point.portfolio_equity / maxVal) * 100;
                  const niftyWidth = (point.nifty50_benchmark / maxVal) * 100;
                  return (
                    <div key={idx} className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-[11px] text-[var(--qp-text-dim)]">
                        <span className="font-sans">{point.time}</span>
                        <div className="flex items-center gap-4">
                          <span className="text-emerald-500 font-sans">{formatCurrency(point.portfolio_equity)} (+{point.portfolio_return_pct}%)</span>
                          <span className="text-[var(--qp-text-muted)] font-sans">{formatCurrency(point.nifty50_benchmark)} (+{point.nifty50_return_pct}%)</span>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="w-full h-2 rounded-full bg-[var(--qp-border)] overflow-hidden">
                          <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${portWidth}%` }} />
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[var(--qp-border)] overflow-hidden">
                          <div className="h-full bg-zinc-400 dark:bg-zinc-600 rounded-full transition-all" style={{ width: `${niftyWidth}%` }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <UserManualModal isOpen={isManualOpen} onClose={() => setIsManualOpen(false)} initialSection="analytics" />
    </div>
  );
}
