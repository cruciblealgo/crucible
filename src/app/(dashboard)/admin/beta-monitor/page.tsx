'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect } from 'react';
import {
  Activity,
  Zap,
  Server,
  AlertTriangle,
  TrendingUp,
  Clock,
  ShieldAlert,
  Users,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Flame,
  ArrowUpRight
} from 'lucide-react';
import SlippageHeatmap, { SlippagePoint } from '@/components/admin/slippage-heatmap';

export interface BrokerHealth {
  broker_name: string;
  status: string;
  ping_latency_ms: number;
  success_rate_pct: number;
  active_sessions: number;
  rate_limit_usage_pct: number;
  last_error?: string | null;
}

export interface BetaCohort {
  cohort_name: string;
  users_count: number;
  total_trades_today: number;
  win_rate_pct: number;
  net_pnl_inr: number;
  avg_slippage_ticks: number;
}

export default function BetaMonitorPage() {
  const [metrics, setMetrics] = useState<any>({
    summary: {
      total_active_bots: 0,
      live_active_capital_lakhs: 0.0,
      live_executed_value_crores: 0.0,
      avg_fill_latency_ms: 0,
      order_failure_rate_pct: 0.0,
      pre_trade_rms_rejections_count: 0,
      slippage_variance_score: 0.0
    },
    broker_health_matrix: [
      { broker_name: 'Zerodha KiteConnect', status: 'STANDBY', ping_latency_ms: 0, success_rate_pct: 100, active_sessions: 0, rate_limit_usage_pct: 0 },
      { broker_name: 'DhanHQ API', status: 'STANDBY', ping_latency_ms: 0, success_rate_pct: 100, active_sessions: 0, rate_limit_usage_pct: 0 },
      { broker_name: 'Kotak Neo API', status: 'STANDBY', ping_latency_ms: 0, success_rate_pct: 100, active_sessions: 0, rate_limit_usage_pct: 0 },
    ],
    beta_cohorts: []
  });

  const [loading, setLoading] = useState<boolean>(false);

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

  const fetchMetrics = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/beta/metrics`);
      if (res.ok) {
        const data = await res.json();
        setMetrics(data);
      }
    } catch {
      // Retain mock metrics on connection error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMetrics();
    const interval = setInterval(fetchMetrics, 15000);
    return () => clearInterval(interval);
  }, []);

  const summary = metrics.summary || {};
  const brokers: BrokerHealth[] = metrics.broker_health_matrix || [];
  const cohorts: BetaCohort[] = metrics.beta_cohorts || [];

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-bold text-slate-100">Beta Cohort Execution Monitor</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-950 text-sky-300 border border-sky-500/30">
              BETA SANDBOX
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Real-time execution latency, slippage variance scores, broker health matrix, and active user cohorts.
          </p>
        </div>

        <button
          onClick={fetchMetrics}
          disabled={loading}
          className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-xs flex items-center space-x-2 transition-colors border border-slate-700 self-start md:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Metrics</span>
        </button>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1 */}
        <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Live Active Capital</span>
            <Activity className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold font-sans text-slate-100">₹{summary.live_active_capital_lakhs || '0.00'} Lakhs</p>
          <p className="text-[11px] text-sky-400 font-medium">{summary.live_executed_value_crores > 0 ? `₹${summary.live_executed_value_crores} Cr Total Volume` : 'Pre-Launch Beta Sandbox'}</p>
        </div>

        {/* Metric 2 */}
        <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Avg Fill Latency</span>
            <Clock className="w-4 h-4 text-[var(--qp-text-muted)]" />
          </div>
          <p className="text-2xl font-bold font-sans text-slate-100">{summary.avg_fill_latency_ms > 0 ? `${summary.avg_fill_latency_ms} ms` : 'Standby'}</p>
          <p className="text-[11px] text-[var(--qp-text-muted)] font-medium">Standard Broker REST/WSS Gateway</p>
        </div>

        {/* Metric 3 */}
        <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Order Failure Rate</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold font-sans text-slate-100">{summary.order_failure_rate_pct}%</p>
          <p className="text-[11px] text-slate-400">{summary.pre_trade_rms_rejections_count} Pre-Trade RMS Blocked</p>
        </div>

        {/* Metric 4 */}
        <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Slippage Variance Score</span>
            <TrendingUp className="w-4 h-4 text-indigo-400" />
          </div>
          <p className="text-2xl font-bold font-sans text-slate-100">{summary.slippage_variance_score}%</p>
          <p className="text-[11px] text-indigo-400 font-medium">Backtest vs Fill Delta</p>
        </div>
      </div>

      {/* Broker Health Matrix */}
      <div className="p-5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-4">
        <div className="flex items-center space-x-2">
          <Server className="w-5 h-5 text-indigo-400" />
          <h2 className="text-sm font-semibold text-slate-200">Broker Gateway Health Matrix</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {brokers.map((b, idx) => (
            <div key={idx} className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">{b.broker_name}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-500/30">
                  {b.status}
                </span>
              </div>

              <div className="space-y-1.5 text-xs text-slate-400">
                <div className="flex justify-between">
                  <span>Ping Latency:</span>
                  <span className="font-sans font-medium text-slate-200">{b.ping_latency_ms} ms</span>
                </div>
                <div className="flex justify-between">
                  <span>Success Rate:</span>
                  <span className="font-sans font-medium text-emerald-400">{b.success_rate_pct}%</span>
                </div>
                <div className="flex justify-between">
                  <span>Active Sessions:</span>
                  <span className="font-sans font-medium text-slate-200">{b.active_sessions}</span>
                </div>
                <div className="flex justify-between">
                  <span>Rate Limit Usage:</span>
                  <span className="font-sans font-medium text-slate-200">{b.rate_limit_usage_pct}%</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Slippage Heatmap Component */}
      <SlippageHeatmap data={metrics.heatmap_data} />

      {/* Beta Cohort Table */}
      <div className="p-5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-4">
        <div className="flex items-center space-x-2">
          <Users className="w-5 h-5 text-indigo-400" />
          <h2 className="text-sm font-semibold text-slate-200">Active Beta User Cohorts</h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left text-slate-300">
            <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">Cohort Name</th>
                <th className="px-4 py-3">Active Users</th>
                <th className="px-4 py-3">Trades Today</th>
                <th className="px-4 py-3">Win Rate</th>
                <th className="px-4 py-3">Avg Slippage</th>
                <th className="px-4 py-3 text-right">Net Intraday P&amp;L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {cohorts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500 font-sans">
                    Beta Sandbox Mode — No live cohorts trading yet. Metrics will populate upon live broker dispatch.
                  </td>
                </tr>
              ) : (
                cohorts.map((c, idx) => (
                  <tr key={idx} className="hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-semibold text-slate-100">{c.cohort_name}</td>
                    <td className="px-4 py-3 font-sans">{c.users_count}</td>
                    <td className="px-4 py-3 font-sans">{c.total_trades_today}</td>
                    <td className="px-4 py-3 font-sans text-emerald-400">{c.win_rate_pct}%</td>
                    <td className="px-4 py-3 font-sans">{c.avg_slippage_ticks} ticks</td>
                    <td className="px-4 py-3 text-right font-sans font-bold text-emerald-400">
                      +₹{c.net_pnl_inr.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
