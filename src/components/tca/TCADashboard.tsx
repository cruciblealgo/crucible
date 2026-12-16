'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart3,
  TrendingDown,
  Clock,
  DollarSign,
  AlertTriangle,
  ChevronDown,
  Filter,
  RefreshCw,
} from 'lucide-react';
import { SlippageDistributionChart } from './SlippageDistributionChart';
import { CostBreakdownChart } from './CostBreakdownChart';
import { BrokerComparisonChart } from './BrokerComparisonChart';
import { BacktestVsRealityCard } from './BacktestVsRealityCard';
import { TCAFillsTable } from './TCAFillsTable';
import { useApp } from '@/context/AppContext';
import { getCachedUsdInrRate } from '@/lib/currency';

interface TCAFill {
  id: string;
  strategy_id: string;
  broker_name: string;
  symbol: string;
  transaction_type: string;
  quantity: number;
  arrival_price: number;
  fill_price: number;
  slippage_bps: number;
  vwap_slippage_bps: number | null;
  brokerage_inr: number;
  stt_inr: number;
  exchange_charges_inr: number;
  gst_inr: number;
  stamp_duty_inr: number;
  total_cost_inr: number;
  time_to_fill_ms: number | null;
  filled_at: string;
}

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

interface BrokerRanking {
  broker_name: string;
  avg_slippage_bps: number;
  avg_time_to_fill_ms: number | null;
  total_trades: number;
  total_costs_inr: number;
}

type TabId = 'slippage' | 'costs' | 'brokers' | 'comparison';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

export function TCADashboard({ userId }: { userId: string }) {
  const [fills, setFills] = useState<TCAFill[]>([]);
  const [summaries, setSummaries] = useState<TCASummary[]>([]);
  const [brokerRanking, setBrokerRanking] = useState<BrokerRanking[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabId>('slippage');
  const [selectedStrategy, setSelectedStrategy] = useState<string>('all');
  const [period, setPeriod] = useState<string>('30d');
  const [error, setError] = useState<string | null>(null);

  const { marketRegime } = useApp();
  const isUS = marketRegime === 'US';

  useEffect(() => {
    fetchTCAData();
  }, [userId, selectedStrategy, period]);

  async function fetchTCAData() {
    setLoading(true);
    setError(null);
    try {
      const fromDate = getFromDate(period);
      const params = new URLSearchParams({ user_id: userId });
      if (selectedStrategy !== 'all') params.set('strategy_id', selectedStrategy);
      if (fromDate) params.set('from_date', fromDate);

      const [fillsRes, summaryRes, rankingRes] = await Promise.all([
        fetch(`/api/tca?endpoint=fills&${params.toString()}`),
        fetch(`/api/tca?endpoint=summary&${params.toString()}`),
        fetch(`/api/tca?endpoint=broker-ranking&user_id=${encodeURIComponent(userId)}`),
      ]);

      const fillsData = await fillsRes.json();
      const summaryData = await summaryRes.json();
      const rankingData = await rankingRes.json();
      if (!fillsRes.ok || !summaryRes.ok || !rankingRes.ok) {
        throw new Error(fillsData.error || fillsData.detail || summaryData.error || rankingData.error || 'Real execution fills are unavailable');
      }
      setFills(Array.isArray(fillsData.fills) ? fillsData.fills : []);
      setSummaries(Array.isArray(summaryData.summaries) ? summaryData.summaries : []);
      setBrokerRanking(Array.isArray(rankingData.ranking) ? rankingData.ranking : []);
    } catch (err: any) {
      setFills([]);
      setSummaries([]);
      setBrokerRanking([]);
      setError(err.message || 'Real execution fills are unavailable');
      console.error('[TCA] Fetch error:', err);
    } finally {
      setLoading(false);
    }
  }


  const strategies = useMemo(() => {
    const ids = new Set(fills.map(f => f.strategy_id));
    return Array.from(ids);
  }, [fills]);

  const hasRealFills = fills.length > 0;
  const kpis = useMemo(() => {
    if (!fills.length) return { avgSlippage: null, totalCosts: null, worstFill: null, avgLatency: null };
    const slippages = fills.map(f => f.slippage_bps);
    const latencies = fills.filter(f => f.time_to_fill_ms).map(f => f.time_to_fill_ms!);
    return {
      avgSlippage: slippages.reduce((a, b) => a + b, 0) / slippages.length,
      totalCosts: fills.reduce((a, f) => a + f.total_cost_inr, 0),
      worstFill: Math.max(...slippages),
      avgLatency: latencies.length ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0,
    };
  }, [fills]);

  const backtestGap = useMemo(() => {
    if (!summaries.length) return null;
    return summaries.reduce((a, s) => a + s.actual_vs_assumed_gap_bps, 0) / summaries.length;
  }, [summaries]);

  const tabs: { id: TabId; label: string }[] = [
    { id: 'slippage', label: 'Slippage Distribution' },
    { id: 'costs', label: 'Cost Breakdown' },
    { id: 'brokers', label: 'Broker Comparison' },
    { id: 'comparison', label: 'Backtest vs Reality' },
  ];

  return (
    <div className="space-y-0 font-sans">
      {/* ── PAGE HEADER ─────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3.5 border-b border-[var(--qp-border)] mb-4 sm:mb-6">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
          <h1 className="text-sm font-semibold text-[var(--qp-text)] tracking-tight">Taxes &amp; Fees (TCA)</h1>
          <span className="text-[11px] font-sans text-[var(--qp-text-dim)]">
            Execution vs Backtest
          </span>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          <select
            value={period}
            onChange={e => setPeriod(e.target.value)}
            className="px-2.5 py-1.5 rounded-md text-xs font-sans bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] cursor-pointer"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="all">All time</option>
          </select>
          <select
            value={selectedStrategy}
            onChange={e => setSelectedStrategy(e.target.value)}
            className="px-2.5 py-1.5 rounded-md text-xs font-sans bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] cursor-pointer"
          >
            <option value="all">All Strategies</option>
            {strategies.map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={fetchTCAData}
            disabled={loading}
            className="p-1.5 rounded-md border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-[var(--qp-border-hover)] transition cursor-pointer"
            title="Refresh TCA Data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* ── FOUR STAT CELLS ─────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border border-[var(--qp-border)] rounded-xl divide-x divide-y sm:divide-y-0 divide-[var(--qp-border)] mb-5 sm:mb-6 overflow-hidden">
        <div className="px-3 py-3 sm:px-5 sm:py-4 space-y-0.5 min-w-0">
          <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium truncate">Avg Slippage</div>
          <div className="text-base sm:text-xl font-bold tabular-nums tracking-tight text-[var(--qp-text)] truncate">
            {kpis.avgSlippage === null ? 'Unavailable' : `${kpis.avgSlippage.toFixed(1)} bps`}
          </div>
          <div className="text-[11px] text-[var(--qp-text-dim)] truncate">Execution slippage</div>
        </div>
        <div className="px-3 py-3 sm:px-5 sm:py-4 space-y-0.5 min-w-0">
          <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium truncate">Total Costs</div>
          <div className="text-base sm:text-xl font-bold tabular-nums tracking-tight text-[var(--qp-text)] truncate">
            {kpis.totalCosts === null ? 'Unavailable' : isUS
              ? `$${(kpis.totalCosts / getCachedUsdInrRate()).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
              : `₹${kpis.totalCosts.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
          </div>
          <div className="text-[11px] text-[var(--qp-text-dim)] truncate">
            {isUS ? 'SEC, FINRA & ECN Routing' : 'STT, GST & Brokerage'}
          </div>
        </div>
        <div className="px-3 py-3 sm:px-5 sm:py-4 space-y-0.5 min-w-0">
          <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium truncate">Backtest Gap</div>
          <div className={`text-base sm:text-xl font-bold tabular-nums tracking-tight truncate ${backtestGap === null ? 'text-[var(--qp-text)]' : backtestGap > 5 ? 'text-rose-500' : 'text-emerald-500'}`}>
            {backtestGap === null ? 'Unavailable' : `${backtestGap > 0 ? '+' : ''}${backtestGap.toFixed(1)} bps`}
          </div>
          <div className="text-[11px] text-[var(--qp-text-dim)] truncate">
            {backtestGap === null ? 'Needs real fills' : backtestGap > 5 ? 'Above tolerance' : 'Within tolerance'}
          </div>
        </div>
        <div className="px-3 py-3 sm:px-5 sm:py-4 space-y-0.5 min-w-0">
          <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium truncate">Fill Latency</div>
          <div className="text-base sm:text-xl font-bold tabular-nums tracking-tight text-[var(--qp-text)] truncate">
            {kpis.avgLatency === null ? 'Unavailable' : kpis.avgLatency ? `${Math.round(kpis.avgLatency)} ms` : '—'}
          </div>
          <div className="text-[11px] text-[var(--qp-text-dim)] truncate">Avg order round-trip</div>
        </div>
      </div>

      {/* ── TAB NAVIGATION ───────────────────────────────────────── */}
      <div className="flex items-center gap-1 border-b border-[var(--qp-border)] mb-5 overflow-x-auto scrollbar-none">
        {tabs.map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-2 text-xs font-medium transition cursor-pointer border-b-2 -mb-[1px] whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'border-[var(--qp-text)] text-[var(--qp-text)] font-semibold'
                : 'border-transparent text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── CHART PANEL ──────────────────────────────────────────── */}
      <div className="border border-[var(--qp-border)] rounded-md bg-[var(--qp-surface)] p-5 mb-6">
        {loading ? (
          <div className="flex items-center justify-center h-64">
            <RefreshCw className="w-5 h-5 animate-spin text-[var(--qp-text-muted)]" />
          </div>
        ) : !hasRealFills ? (
          <EmptyState error={error} />
        ) : (
          <>
            {activeTab === 'slippage' && <SlippageDistributionChart fills={fills} />}
            {activeTab === 'costs' && <CostBreakdownChart fills={fills} />}
            {activeTab === 'brokers' && <BrokerComparisonChart ranking={brokerRanking} />}
            {activeTab === 'comparison' && <BacktestVsRealityCard summaries={summaries} />}
          </>
        )}
      </div>

      {/* ── FILLS TABLE ──────────────────────────────────────────── */}
      {fills.length > 0 && (
        <div className="border border-[var(--qp-border)] rounded-md overflow-hidden">
          <TCAFillsTable fills={fills} />
        </div>
      )}
    </div>
  );
}

function KPICard({
  icon,
  label,
  value,
  color,
  subtitle,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  color: string;
  subtitle?: string;
}) {
  const colorMap: Record<string, string> = {
    sky: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/20',
    amber: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20',
    rose: 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/20',
    emerald: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
    slate: 'text-[var(--qp-text)] bg-[var(--qp-bg-secondary)] border-[var(--qp-border)]',
  };

  return (
    <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-sm">
      <div className="flex items-center gap-2 mb-2">
        <div className={`p-1.5 rounded-lg border ${colorMap[color]}`}>{icon}</div>
        <span className="text-[11px] font-sans uppercase text-[var(--qp-text-muted)]">{label}</span>
      </div>
      <div className="text-xl font-bold text-[var(--qp-text)]">{value}</div>
      {subtitle && <p className="text-[10px] text-[var(--qp-text-dim)] mt-1">{subtitle}</p>}
    </div>
  );
}

function EmptyState({ error }: { error: string | null }) {
  return (
    <div className="flex flex-col items-center justify-center h-64 text-center">
      <BarChart3 className="w-12 h-12 text-[var(--qp-text-dim)] mb-4" />
      <h3 className="text-lg font-semibold text-[var(--qp-text)]">No real execution fills</h3>
      <p className="text-sm text-[var(--qp-text-muted)] mt-2 max-w-md">
        {error || 'No recorded broker or paper fills are available. Slippage, costs, broker quality, and backtest-vs-reality comparisons are unavailable; no sample fills are loaded.'}
      </p>
    </div>
  );
}


function getFromDate(period: string): string | null {
  const now = new Date();
  switch (period) {
    case '7d': now.setDate(now.getDate() - 7); break;
    case '30d': now.setDate(now.getDate() - 30); break;
    case '90d': now.setDate(now.getDate() - 90); break;
    default: return null;
  }
  return now.toISOString();
}
