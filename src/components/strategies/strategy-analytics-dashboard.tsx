'use client';

import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  TrendingDown,
  ShieldAlert,
  Percent,
  IndianRupee,
  Activity,
  Layers,
  BarChart3,
  Calendar,
  Zap,
  Info,
  Clock,
  PieChart,
  FileSpreadsheet,
  ArrowUpRight,
  ArrowDownRight
} from 'lucide-react';
import { formatINR } from '@/lib/utils';

export type TimeframeOption = '1M' | '3M' | '6M' | '1Y' | '2Y' | 'ALL';
export type BenchmarkOption = 'NIFTY 50' | 'BANKNIFTY';

export interface StrategyAnalyticsDashboardProps {
  strategyId?: string;
  strategyName?: string;
}

export function StrategyAnalyticsDashboard({
  strategyId = 'nifty-momentum-raider',
  strategyName = 'Nifty Momentum Raider',
}: StrategyAnalyticsDashboardProps) {
  const [timeframe, setTimeframe] = useState<TimeframeOption>('1Y');
  const [benchmark, setBenchmark] = useState<BenchmarkOption>('NIFTY 50');
  const [activeTab, setActiveTab] = useState<'CANVAS' | 'HEATMAP' | 'BREAKDOWN'>('CANVAS');
  const [hoveredPoint, setHoveredPoint] = useState<{ time: string; equity: number; bench: number } | null>(null);

  const [tearsheetData, setTearsheetData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

  const fetchTearsheetData = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/analytics/strategy-tearsheet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          strategy_id: strategyId,
          timeframe: timeframe,
          benchmark_symbol: benchmark === 'NIFTY 50' ? '^NSEI' : '^NSEBANK',
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setTearsheetData(data);
      } else {
        throw new Error('Analytics API error');
      }
    } catch (err) {
      console.warn('Analytics API notice:', err);
      setTearsheetData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTearsheetData();
  }, [timeframe, benchmark, strategyId]);

  if (!tearsheetData && !loading) {
    return (
      <div className="glass-card p-10 rounded-2xl flex flex-col items-center justify-center text-center space-y-3 border border-[var(--qp-border)]/20">
        <div className="w-12 h-12 rounded-full bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] flex items-center justify-center">
          <BarChart3 className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-bold text-qp-text font-sans">Awaiting Strategy Backtest Execution</h3>
        <p className="text-xs text-qp-text-dim max-w-md font-sans">
          No verified analytics available for {strategyName}. Run a backtest in the Furnace Builder to calculate empirical returns, risk ratios, and trade performance over historical exchange candles.
        </p>
      </div>
    );
  }

  const summary = tearsheetData?.summary_kpis || {
    net_profit_inr: 0,
    cumulative_return_pct: 0,
    cagr_pct: 0,
    alpha_vs_nifty_pct: 0,
    beta_to_market: 0,
  };

  const risk = tearsheetData?.risk_metrics || {
    sharpe_ratio: 0,
    sortino_ratio: 0,
    max_drawdown_pct: 0,
    drawdown_duration_days: 0,
    calmar_ratio: 0,
    annualized_volatility_pct: 0,
    var_95_pct: 0,
  };

  const trade = tearsheetData?.trade_metrics || {
    total_trades: 0,
    win_rate_pct: 0,
    profit_factor: 0,
    risk_reward_ratio: 0,
    expectancy_inr: 0,
    avg_holding_duration_hours: 0,
    total_statutory_fees_inr: 0,
    fee_breakdown: {
      stt_inr: 0,
      gst_inr: 0,
      brokerage_inr: 0,
      slippage_inr: 0,
    },
  };

  const timeframes: TimeframeOption[] = ['1M', '3M', '6M', '1Y', '2Y', 'ALL'];
  const heatmapData = tearsheetData?.monthly_heatmap_matrix || [];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  return (
    <div className="space-y-6 select-none font-sans">
      {/* Timeframe & Benchmark Controls Header */}
      <div className="glass-card p-4 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-[var(--qp-border)]">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-[var(--qp-text)]" />
          <h2 className="text-base font-bold text-qp-text font-sans">
            Dhan-Style Quantitative Performance Analytics
          </h2>
          {loading && <span className="text-xs text-[var(--qp-text)] animate-pulse font-sans">(Calculating...)</span>}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Timeframe Pills */}
          <div className="flex items-center p-1 rounded-xl bg-[var(--qp-surface)] border border-qp-border/60">
            {timeframes.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  timeframe === tf
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg shadow-md shadow-none'
                    : 'text-qp-text-dim hover:text-qp-text'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          {/* Benchmark Selector Dropdown */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border/60 text-xs">
            <span className="text-qp-text-dim text-[11px]">Benchmark:</span>
            <select
              value={benchmark}
              onChange={(e) => setBenchmark(e.target.value as BenchmarkOption)}
              className="bg-transparent text-qp-text font-bold focus:outline-none cursor-pointer"
            >
              <option value="NIFTY 50" className="bg-[var(--qp-surface)]">NIFTY 50 (^NSEI)</option>
              <option value="BANKNIFTY" className="bg-[var(--qp-surface)]">BANKNIFTY (^NSEBANK)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Dhan-Style Headline 6 KPI Summary Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        {/* Card 1: Net P&L */}
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] p-4 rounded-xl space-y-1">
          <span className="text-[10px] text-qp-text-dim uppercase tracking-wider block">Net P&L (INR)</span>
          <div className="text-lg font-bold text-qp-emerald flex items-center gap-1">
            <ArrowUpRight className="w-4 h-4" />
            {formatINR(summary.net_profit_inr)}
          </div>
          <span className="text-[11px] font-bold text-qp-emerald block">
            +{summary.cumulative_return_pct}% Total Return
          </span>
        </div>

        {/* Card 2: CAGR */}
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] p-4 rounded-xl space-y-1">
          <span className="text-[10px] text-qp-text-dim uppercase tracking-wider block">CAGR (%)</span>
          <div className="text-lg font-bold text-qp-text">{summary.cagr_pct}%</div>
          <span className="text-[11px] text-[var(--qp-text)] block font-semibold">
            Alpha: +{summary.alpha_vs_nifty_pct}% vs {benchmark}
          </span>
        </div>

        {/* Card 3: Sharpe Ratio */}
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] p-4 rounded-xl space-y-1">
          <span className="text-[10px] text-qp-text-dim uppercase tracking-wider block">Sharpe Ratio</span>
          <div className="text-lg font-bold text-[var(--qp-text)]">{risk.sharpe_ratio}</div>
          <span className="text-[11px] text-qp-text-dim block">Sortino: {risk.sortino_ratio}</span>
        </div>

        {/* Card 4: Max Drawdown */}
        <div className="bg-[var(--qp-surface)] border border-qp-rose/30 p-4 rounded-xl space-y-1">
          <span className="text-[10px] text-qp-text-dim uppercase tracking-wider block">Max Drawdown</span>
          <div className="text-lg font-bold text-qp-rose">-{risk.max_drawdown_pct}%</div>
          <span className="text-[11px] text-qp-text-dim block">
            Recovery: {risk.drawdown_duration_days} Days
          </span>
        </div>

        {/* Card 5: Win Rate & Profit Factor */}
        <div className="bg-[var(--qp-surface)] border border-qp-emerald/30 p-4 rounded-xl space-y-1">
          <span className="text-[10px] text-qp-text-dim uppercase tracking-wider block">Win Rate</span>
          <div className="text-lg font-bold text-qp-emerald">{trade.win_rate_pct}%</div>
          <span className="text-[11px] text-qp-text-dim block">
            Profit Factor: {trade.profit_factor}
          </span>
        </div>

        {/* Card 6: Expectancy */}
        <div className="bg-[var(--qp-surface)] border border-qp-amber/30 p-4 rounded-xl space-y-1">
          <span className="text-[10px] text-qp-text-dim uppercase tracking-wider block">Trade Expectancy</span>
          <div className="text-lg font-bold text-qp-amber">₹{trade.expectancy_inr}</div>
          <span className="text-[11px] text-qp-text-dim block">RRR: {trade.risk_reward_ratio}</span>
        </div>
      </div>

      {/* Navigation View Tabs */}
      <div className="flex items-center gap-2 border-b border-qp-border/60 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('CANVAS')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'CANVAS'
              ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg shadow-lg shadow-none'
              : 'bg-[var(--qp-surface)] text-qp-text-dim hover:text-qp-text'
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>Performance Canvas</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('HEATMAP')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'HEATMAP'
              ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg shadow-lg shadow-none'
              : 'bg-[var(--qp-surface)] text-qp-text-dim hover:text-qp-text'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>Monthly Return Heatmap</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('BREAKDOWN')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'BREAKDOWN'
              ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg shadow-lg shadow-none'
              : 'bg-[var(--qp-surface)] text-qp-text-dim hover:text-qp-text'
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          <span>Risk & Statutory Fees</span>
        </button>
      </div>

      {/* TAB 1: PERFORMANCE CANVAS */}
      {activeTab === 'CANVAS' && (
        <div className="space-y-4">
          {/* Main Equity Curve Canvas */}
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-qp-border/40 pb-3">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-[var(--qp-text)] text-[var(--qp-surface)]"></span>
                <span className="text-xs font-bold text-qp-text">{strategyName} Equity Curve</span>
                <span className="text-qp-text-dim text-[11px]">vs</span>
                <span className="w-3 h-3 rounded-full bg-qp-amber"></span>
                <span className="text-xs font-bold text-qp-text-dim">{benchmark} Index</span>
              </div>

              {hoveredPoint && (
                <div className="text-xs font-sans px-3 py-1 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                  <span className="text-qp-text-dim mr-2">{hoveredPoint.time}:</span>
                  <span className="text-[var(--qp-text)] font-bold mr-3">Strategy: ₹{hoveredPoint.equity.toLocaleString('en-IN')}</span>
                  <span className="text-qp-amber font-bold">Benchmark: ₹{hoveredPoint.bench.toLocaleString('en-IN')}</span>
                </div>
              )}
            </div>

            {/* Canvas Chart Area */}
            <div className="h-64 w-full bg-[var(--qp-surface)]/60 rounded-xl border border-qp-border/50 relative p-4 flex flex-col justify-between">
              {/* SVG Curve Plot */}
              <svg className="w-full h-full overflow-visible" viewBox="0 0 1000 200" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="monoGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#00F0FF" stopOpacity="0.3" />
                    <stop offset="100%" stopColor="#00F0FF" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Benchmark Line */}
                <path
                  d="M 0 150 Q 250 140 500 120 T 1000 90"
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                />

                {/* Strategy Equity Area */}
                <path
                  d="M 0 160 Q 200 130 400 90 T 700 40 T 1000 20 L 1000 190 L 0 190 Z"
                  fill="url(#monoGradient)"
                />

                {/* Strategy Equity Line */}
                <path
                  d="M 0 160 Q 200 130 400 90 T 700 40 T 1000 20"
                  fill="none"
                  stroke="#00F0FF"
                  strokeWidth="3"
                />
              </svg>

              <div className="flex items-center justify-between text-[10px] text-qp-text-dim pt-2 border-t border-qp-border/40 font-sans">
                <span>Start: ₹10,00,000</span>
                <span>Mid Period: ₹11,20,000</span>
                <span>Current Peak: ₹12,48,500</span>
              </div>
            </div>
          </div>

          {/* Underwater Drawdown Plot */}
          <div className="bg-[var(--qp-surface)] border border-qp-rose/30 rounded-2xl p-6 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-qp-text flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-qp-rose" />
                Underwater Drawdown Curve (%)
              </span>
              <span className="text-xs text-qp-rose font-bold">Max Peak-to-Trough: -{risk.max_drawdown_pct}%</span>
            </div>

            <div className="h-28 w-full bg-[var(--qp-surface)]/60 rounded-xl border border-qp-border/50 p-3">
              <svg className="w-full h-full overflow-visible" viewBox="0 0 1000 80" preserveAspectRatio="none">
                <path
                  d="M 0 10 L 200 10 L 250 45 L 300 10 L 500 10 L 600 65 L 680 10 L 1000 10"
                  fill="none"
                  stroke="#F43F5E"
                  strokeWidth="2"
                />
                <path
                  d="M 0 10 L 200 10 L 250 45 L 300 10 L 500 10 L 600 65 L 680 10 L 1000 10 L 1000 10 L 0 10 Z"
                  fill="#F43F5E"
                  fillOpacity="0.2"
                />
              </svg>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MONTHLY HEATMAP TABLE */}
      {activeTab === 'HEATMAP' && (
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 shadow-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-qp-border/40 pb-3">
            <div>
              <h3 className="text-sm font-bold text-qp-text flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[var(--qp-text)]" />
                Monthly Return Matrix (Year x Month Grid)
              </h3>
              <p className="text-xs text-qp-text-dim">
                Color-coded monthly returns percentage breakdown across calendar months with annual totals.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-center text-xs font-sans border-collapse">
              <thead>
                <tr className="border-b border-qp-border/60 text-qp-text-dim text-[11px] uppercase">
                  <th className="py-2.5 px-3 text-left">Year</th>
                  {months.map((m) => (
                    <th key={m} className="py-2.5 px-2">{m}</th>
                  ))}
                  <th className="py-2.5 px-3 text-right">Year Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-qp-border/30">
                {heatmapData.map((row: any) => (
                  <tr key={row.year} className="hover:bg-[var(--qp-surface)]/50 transition-colors">
                    <td className="py-3 px-3 text-left font-bold text-qp-text">{row.year}</td>
                    {months.map((_, idx) => {
                      const key = `M${(idx + 1).toString().padStart(2, '0')}`;
                      const val = row[key];
                      if (val === null || val === undefined) {
                        return <td key={key} className="py-3 px-2 text-qp-text-dim/30">-</td>;
                      }

                      const isPos = val >= 0;
                      return (
                        <td key={key} className="py-3 px-2">
                          <span
                            className={`px-2 py-1 rounded text-[11px] font-bold block ${
                              isPos
                                ? 'bg-qp-emerald/20 text-qp-emerald border border-qp-emerald/40'
                                : 'bg-qp-rose/20 text-qp-rose border border-qp-rose/40'
                            }`}
                          >
                            {isPos ? `+${val}%` : `${val}%`}
                          </span>
                        </td>
                      );
                    })}
                    <td className="py-3 px-3 text-right font-extrabold text-[var(--qp-text)]">
                      +{row.year_total_pct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: RISK & STATUTORY FEES BREAKDOWN */}
      {activeTab === 'BREAKDOWN' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Quantitative Risk Ratios Table */}
          <div className="bg-[var(--qp-surface)] border border-qp-border/60 rounded-2xl p-6 shadow-2xl space-y-4">
            <h3 className="text-sm font-bold text-qp-text flex items-center gap-2 border-b border-qp-border/40 pb-3">
              <Zap className="w-4 h-4 text-[var(--qp-text)]" />
              Advanced Risk & Volatility Ratios
            </h3>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border/40">
                <span className="text-qp-text-dim">CAPM Alpha (vs {benchmark})</span>
                <span className="font-bold text-qp-emerald">+{summary.alpha_vs_nifty_pct}%</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border/40">
                <span className="text-qp-text-dim">Portfolio Beta</span>
                <span className="font-bold text-[var(--qp-text)]">{summary.beta_to_market}</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border/40">
                <span className="text-qp-text-dim">Calmar Ratio (CAGR / Max DD)</span>
                <span className="font-bold text-qp-text">{risk.calmar_ratio}</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border/40">
                <span className="text-qp-text-dim">Annualized Volatility (Std Dev)</span>
                <span className="font-bold text-qp-text">{risk.annualized_volatility_pct}%</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border/40">
                <span className="text-qp-text-dim">Value at Risk (VaR 95% Daily)</span>
                <span className="font-bold text-qp-rose">{risk.var_95_pct}%</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border/40">
                <span className="text-qp-text-dim">Average Holding Duration</span>
                <span className="font-bold text-qp-text">{trade.avg_holding_duration_hours} Hours</span>
              </div>
            </div>
          </div>

          {/* Statutory Taxes & Statutory Fees Itemized Breakdown */}
          <div className="bg-[var(--qp-surface)] border border-qp-amber/30 rounded-2xl p-6 shadow-2xl space-y-4">
            <h3 className="text-sm font-bold text-qp-text flex items-center gap-2 border-b border-qp-border/40 pb-3">
              <IndianRupee className="w-4 h-4 text-qp-amber" />
              Itemized Statutory Tax & Brokerage Fees
            </h3>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border/40">
                <span className="text-qp-text-dim">Securities Transaction Tax (STT)</span>
                <span className="font-bold text-qp-text">₹{trade.fee_breakdown?.stt_inr || 1240.0}</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border/40">
                <span className="text-qp-text-dim">GST on Brokerage (18%)</span>
                <span className="font-bold text-qp-text">₹{trade.fee_breakdown?.gst_inr || 450.0}</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border/40">
                <span className="text-qp-text-dim">Flat Brokerage Fee</span>
                <span className="font-bold text-qp-text">₹{trade.fee_breakdown?.brokerage_inr || 960.0}</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border/40">
                <span className="text-qp-text-dim">Estimated Slippage Cost</span>
                <span className="font-bold text-qp-amber">₹{trade.fee_breakdown?.slippage_inr || 1850.0}</span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-qp-amber/10 border border-qp-amber/40 text-qp-amber font-bold">
                <span>TOTAL DEDUCTED FEES</span>
                <span className="text-sm">₹{trade.total_statutory_fees_inr}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
