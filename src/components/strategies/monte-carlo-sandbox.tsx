'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Activity,
  TrendingDown,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Zap,
  Sliders,
  Info,
  Flame,
  Shield,
  ArrowDownRight,
  TrendingUp,
  RefreshCw,
  Clock,
  Skull,
} from 'lucide-react';
import { formatINR } from '@/lib/utils';
import { useApp } from '@/context/AppContext';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

export type StrategyAssetClass =
  | 'US_EQUITY'
  | 'OPTIONS_SELLING'
  | 'OPTIONS_BUYING'
  | 'EQUITY'
  | 'COMMODITY'
  | 'CRYPTO';

export interface TrajectoryPoint {
  trade_step: number;
  p5_lower_bound_inr: number;
  p50_median_inr: number;
  p95_upper_bound_inr: number;
}

export interface MonteCarloResponse {
  num_simulations: number;
  horizon_trades: number;
  initial_equity_inr: number;
  ruin_drawdown_threshold_pct: number;
  probability_of_ruin_pct: number;
  median_final_equity_inr: number;
  p5_final_equity_inr: number;
  p95_final_equity_inr: number;
  median_return_pct: number;
  p5_return_pct: number;
  p95_return_pct: number;
  avg_max_drawdown_pct: number;
  trajectories: TrajectoryPoint[];
}

export interface CrisisTrajectoryPoint {
  step: number;
  equity_inr: number;
  drawdown_pct: number;
}

export interface BlackSwanStressResponse {
  event_id: string;
  event_name: string;
  strategy_type: StrategyAssetClass;
  asset_class: string;
  date_range: string;
  benchmark_symbol: string;
  market_benchmark_drop_pct: number;
  volatility_vix: number;
  volatility_surge_pct: number;
  slippage_multiplier: number;
  circuit_breaker_triggered: boolean;
  simulated_pnl_inr: number;
  simulated_return_pct: number;
  max_drawdown_pct: number;
  drawdown_duration_days: number;
  survival_status: 'ALPHA_RESILIENT' | 'SURVIVED_WITH_HAIRCUT' | 'CIRCUIT_LOCKED' | 'TOTAL_RUIN_MARGIN_CALL';
  failure_mechanism: string;
  institutional_mitigation: string;
  trajectory: CrisisTrajectoryPoint[];
  base_capital: number;
}

interface MonteCarloSandboxProps {
  strategyId?: string;
  initialStrategyType?: StrategyAssetClass;
  initialCapital?: number;
}

const CATEGORY_TABS: Array<{
  id: StrategyAssetClass;
  label: string;
  icon: string;
  desc: string;
}> = [
  { id: 'US_EQUITY', label: 'US Equities', icon: '🇺🇸', desc: 'SPY, QQQ, Megacap Tech & CBOE' },
  { id: 'OPTIONS_SELLING', label: 'Options Selling', icon: '⚡', desc: 'Short Strangle, Straddle, Iron Condor' },
  { id: 'OPTIONS_BUYING', label: 'Options Buying', icon: '🎯', desc: 'Long Gamma, 0DTE Scalper, Breakouts' },
  { id: 'EQUITY', label: 'India Equities', icon: '🇮🇳', desc: 'NSE/BSE Momentum, Breakout, Swing' },
  { id: 'COMMODITY', label: 'MCX Commodities', icon: '🛢️', desc: 'Crude Oil, Gold, Silver, Natural Gas' },
];

export function MonteCarloSandbox({
  strategyId = 'nifty-momentum-raider',
  initialStrategyType,
  initialCapital,
}: MonteCarloSandboxProps) {
  const { marketRegime } = useApp();
  const isUS = marketRegime === 'US';
  const defaultType: StrategyAssetClass = initialStrategyType || (isUS ? 'US_EQUITY' : 'OPTIONS_SELLING');
  const defaultCapital = initialCapital || (isUS ? 25000 : 1000000);

  const [strategyType, setStrategyType] = useState<StrategyAssetClass>(defaultType);
  const [selectedEvent, setSelectedEvent] = useState<string>(isUS ? 'US_COVID_HALTS_2020' : 'ELECTION_DAY_2024');
  const [baseCapital, setBaseCapital] = useState<number>(defaultCapital);
  const [stopLossPct, setStopLossPct] = useState<number>(2.0);
  const [isHedged, setIsHedged] = useState<boolean>(false);

  const [ruinThreshold, setRuinThreshold] = useState<number>(20.0);
  const [simLoading, setSimLoading] = useState<boolean>(false);
  const [stressLoading, setStressLoading] = useState<boolean>(false);

  const isUSAsset = strategyType === 'US_EQUITY' || isUS;
  const currSym = isUSAsset ? '$' : '₹';

  const formatCurr = (val: number) => {
    if (isUSAsset) {
      const sign = val < 0 ? '-' : '';
      return `${sign}$${Math.abs(Math.round(val)).toLocaleString('en-US')}`;
    }
    return formatINR(val);
  };

  const [availableScenarios, setAvailableScenarios] = useState<Record<string, any[]>>({});
  const [monteCarloData, setMonteCarloData] = useState<MonteCarloResponse | null>(null);
  const [stressResult, setStressResult] = useState<BlackSwanStressResponse | null>(null);

  // Fetch all black swan scenario definitions
  useEffect(() => {
    async function loadScenarios() {
      try {
        const res = await fetch('/api/analytics/stress-test');
        if (res.ok) {
          const data = await res.json();
          if (data.scenarios) {
            setAvailableScenarios(data.scenarios);
            const first = data.scenarios[strategyType]?.[0]?.event_id;
            if (first) setSelectedEvent(first);
          }
        }
      } catch (err) {
        console.warn('Failed to load stress scenarios:', err);
      }
    }
    loadScenarios();
  }, []);

  // When strategy category changes, select its premier worst-case event
  const handleCategoryChange = (cat: StrategyAssetClass) => {
    setStrategyType(cat);
    const catList = availableScenarios[cat];
    if (catList && catList.length > 0) {
      setSelectedEvent(catList[0].event_id);
    }
  };

  // Run Black Swan Simulation
  const executeStressTest = async () => {
    setStressLoading(true);
    try {
      const res = await fetch('/api/analytics/stress-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          strategy_id: strategyId,
          strategy_type: strategyType,
          historical_event: selectedEvent,
          base_capital: baseCapital,
          stop_loss_pct: stopLossPct,
          is_hedged: isHedged,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setStressResult(data);
      }
    } catch (e) {
      console.warn('Stress test API call failed:', e);
    } finally {
      setStressLoading(false);
    }
  };

  // Run standard Monte Carlo simulation
  const fetchMonteCarlo = async () => {
    setSimLoading(true);
    try {
      const res = await fetch('/api/analytics/monte-carlo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          strategy_id: strategyId,
          num_simulations: 1000,
          horizon_trades: 100,
          ruin_drawdown_threshold_pct: ruinThreshold,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setMonteCarloData(data);
      }
    } catch (e) {
      console.warn('Monte Carlo API fallback:', e);
    } finally {
      setSimLoading(false);
    }
  };

  useEffect(() => {
    fetchMonteCarlo();
  }, [ruinThreshold, strategyId]);

  useEffect(() => {
    executeStressTest();
  }, [selectedEvent, strategyType, baseCapital, stopLossPct, isHedged]);

  const currentScenarios = availableScenarios[strategyType] || [];

  const chartPoints = useMemo(() => {
    if (!monteCarloData?.trajectories || monteCarloData.trajectories.length === 0) return [];
    return monteCarloData.trajectories.map((pt) => ({
      tradeIndex: pt.trade_step,
      p5: pt.p5_lower_bound_inr,
      median: pt.p50_median_inr,
      p95: pt.p95_upper_bound_inr,
    }));
  }, [monteCarloData]);

  // Determine Badge Styling
  const getSurvivalBadge = (status?: string) => {
    switch (status) {
      case 'ALPHA_RESILIENT':
        return {
          bg: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400',
          icon: ShieldCheck,
          label: 'ALPHA RESILIENT',
          sub: 'Risk Contained • Minor Haircut',
        };
      case 'SURVIVED_WITH_HAIRCUT':
        return {
          bg: 'bg-zinc-800/50 border-zinc-700/60 text-zinc-300',
          icon: Shield,
          label: 'SURVIVED (HAIRCUT)',
          sub: 'Drawdown Absorbed • Capital Intact',
        };
      case 'CIRCUIT_LOCKED':
        return {
          bg: 'bg-amber-500/10 border-amber-500/30 text-amber-400',
          icon: AlertTriangle,
          label: 'CIRCUIT LOCKED',
          sub: 'Liquidity Freeze • Unfilled Stops',
        };
      case 'TOTAL_RUIN_MARGIN_CALL':
      default:
        return {
          bg: 'bg-rose-500/15 border-rose-500/40 text-rose-400',
          icon: Skull,
          label: 'MARGIN CALL RUIN',
          sub: '100% Capital Deficit • Stop Loss Jumped',
        };
    }
  };

  const badge = getSurvivalBadge(stressResult?.survival_status);

  return (
    <div className="space-y-8 select-none font-sans text-zinc-100">
      {/* ══════════════════════════════════════════════════════════════════════ */}
      {/* SECTION 1: HISTORICAL BLACK-SWAN WORST-CASE STRESS TESTER             */}
      {/* ══════════════════════════════════════════════════════════════════════ */}
      <div className="bg-[var(--qp-surface)] border border-rose-500/30 rounded-2xl p-6 shadow-2xl space-y-6">
        {/* Title Header */}
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-[var(--qp-border)] pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Flame className="w-5 h-5 text-rose-500" />
              <h3 className="text-base sm:text-lg font-bold text-white font-sans flex items-center gap-2">
                <span>Historical Black-Swan Worst-Case Stress Engine</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-400 font-sans border border-rose-500/30">
                  Institutional Tail-Risk Audit
                </span>
              </h3>
            </div>
            <p className="text-xs text-[var(--qp-text-muted)] font-sans">
              Replays the most devastating historical flash crashes, liquidity freezes, and volatility explosions in market history for your specific strategy class.
            </p>
          </div>

          <button
            onClick={executeStressTest}
            disabled={stressLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-bold text-zinc-200 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${stressLoading ? 'animate-spin text-zinc-300' : ''}`} />
            <span>Re-simulate</span>
          </button>
        </div>

        {/* Strategy Asset Class Selector Pills */}
        <div className="space-y-2">
          <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider block font-sans">
            1. Select Strategy Asset Class &amp; Execution Mechanism:
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {CATEGORY_TABS.map((tab) => {
              const active = strategyType === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => handleCategoryChange(tab.id)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'bg-rose-500/10 border-rose-500 text-white shadow-md'
                      : 'bg-[var(--qp-bg-secondary)] border-[var(--qp-border)] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  <div className="text-sm font-bold flex items-center gap-1.5 font-sans">
                    <span>{tab.icon}</span>
                    <span>{tab.label}</span>
                  </div>
                  <p className="text-[10px] text-zinc-500 mt-1 line-clamp-1 font-sans">{tab.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Controls Row: Scenario Picker + Capital + SL + Hedged Toggle */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-xs">
          {/* Historical Event Dropdown */}
          <div className="space-y-1.5">
            <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Historical Black Swan:</span>
            <select
              value={selectedEvent}
              onChange={(e) => setSelectedEvent(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-[var(--qp-surface)] border border-rose-500/40 text-rose-300 font-bold focus:outline-none cursor-pointer"
            >
              {currentScenarios.map((sc) => (
                <option key={sc.event_id} value={sc.event_id} className="bg-zinc-900 text-zinc-200">
                  {sc.event_name}
                </option>
              ))}
            </select>
          </div>

          {/* Capital Input */}
          <div className="space-y-1.5">
            <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Portfolio Capital ({currSym}):</span>
            <div className="relative">
              <input
                type="number"
                value={baseCapital}
                onChange={(e) => setBaseCapital(Math.max(1000, Number(e.target.value)))}
                className="w-full px-2.5 py-2 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-zinc-100 font-metric focus:border-zinc-700 focus:outline-none"
              />
            </div>
          </div>

          {/* Stop Loss % */}
          <div className="space-y-1.5">
            <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Normal Stop-Loss Rule:</span>
            <div className="flex items-center gap-2">
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="25"
                value={stopLossPct}
                onChange={(e) => setStopLossPct(Number(e.target.value))}
                className="w-20 px-2.5 py-2 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-zinc-100 font-metric focus:border-zinc-700 focus:outline-none"
              />
              <span className="text-zinc-500 text-[11px]">% per trade</span>
            </div>
          </div>

          {/* Hedged Wings Toggle */}
          <div className="space-y-1.5">
            <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Risk Structure:</span>
            <button
              onClick={() => setIsHedged(!isHedged)}
              className={`w-full py-2 px-3 rounded-lg border text-xs font-bold transition flex items-center justify-between cursor-pointer ${
                isHedged
                  ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400'
                  : 'bg-zinc-800/80 border-zinc-700 text-zinc-300'
              }`}
            >
              <span>{isHedged ? 'Hedged (Defined Risk)' : 'Naked / Unhedged'}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/40">
                {isHedged ? 'Wings Active' : 'High Tail Risk'}
              </span>
            </button>
          </div>
        </div>

        {/* 4 Overview Metrics Cards */}
        {stressResult && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            {/* Card 1: Benchmark Crash Drop */}
            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
              <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Market Benchmark Collapse</span>
              <div className="text-xl font-bold text-rose-400 font-metric">
                {stressResult.market_benchmark_drop_pct > 0 ? `+${stressResult.market_benchmark_drop_pct}%` : `${stressResult.market_benchmark_drop_pct}%`}
              </div>
              <div className="flex items-center justify-between text-[11px] text-zinc-500 font-sans pt-1 border-t border-zinc-800">
                <span>{stressResult.benchmark_symbol}</span>
                <span className="text-amber-400">Peak VIX: {stressResult.volatility_vix}</span>
              </div>
            </div>

            {/* Card 2: Simulated Strategy P&L */}
            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-rose-500/20 space-y-1.5">
              <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Simulated Crisis Loss</span>
              <div className="text-xl font-bold text-rose-500 font-metric">
                {formatCurr(stressResult.simulated_pnl_inr)}
              </div>
              <div className="flex items-center justify-between text-[11px] text-zinc-500 font-sans pt-1 border-t border-zinc-800">
                <span>Return: {stressResult.simulated_return_pct}%</span>
                <span className="text-rose-400">Slippage: {stressResult.slippage_multiplier}x</span>
              </div>
            </div>

            {/* Card 3: Max Drawdown & Recovery */}
            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
              <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Max Crash Drawdown</span>
              <div className="text-xl font-bold text-amber-400 font-metric">
                -{stressResult.max_drawdown_pct}%
              </div>
              <div className="flex items-center justify-between text-[11px] text-zinc-500 font-sans pt-1 border-t border-zinc-800">
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3 text-zinc-400" />
                  <span>Recovery:</span>
                </span>
                <span className="text-zinc-300 font-metric">{stressResult.drawdown_duration_days} Days</span>
              </div>
            </div>

            {/* Card 4: Survival Status Badge */}
            <div className={`p-4 rounded-xl border space-y-1.5 ${badge.bg}`}>
              <span className="text-[10px] uppercase tracking-wider block opacity-70">Survival Verdict</span>
              <div className="text-sm font-bold flex items-center gap-1.5 font-sans">
                <badge.icon className="w-4 h-4" />
                <span>{badge.label}</span>
              </div>
              <div className="text-[10px] opacity-80 pt-1 border-t border-current/20 font-sans">
                {badge.sub}
              </div>
            </div>
          </div>
        )}

        {/* Crisis Trajectory Chart */}
        {stressResult && stressResult.trajectory && stressResult.trajectory.length > 0 && (
          <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-zinc-300 font-sans flex items-center gap-1.5">
                <TrendingDown className="w-4 h-4 text-rose-400" />
                <span>Simulated Crisis Path &amp; Capital Drawdown Curve</span>
              </span>
              <span className="text-[11px] text-zinc-500 font-sans">
                Event Window: {stressResult.date_range}
              </span>
            </div>

            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stressResult.trajectory}>
                  <defs>
                    <linearGradient id="stressGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                  <XAxis dataKey="step" tick={{ fill: '#71717a', fontSize: 10 }} />
                  <YAxis
                    tick={{ fill: '#71717a', fontSize: 10 }}
                    tickFormatter={(val) => `₹${(val / 1000).toFixed(0)}k`}
                  />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#18181b', borderColor: '#3f3f46', borderRadius: '8px', fontSize: '11px' }}
                    formatter={(val: any) => [`₹${Number(val).toLocaleString('en-IN')}`, 'Portfolio Equity']}
                    labelFormatter={(label) => `Crisis Step ${label}`}
                  />
                  <Area
                    type="monotone"
                    dataKey="equity_inr"
                    stroke="#f43f5e"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#stressGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Detailed Quantitative Diagnosis */}
        {stressResult && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-sans">
            {/* Box 1: Why Stop-Losses Failed */}
            <div className="p-4 rounded-xl bg-rose-500/5 border border-rose-500/20 space-y-2">
              <div className="flex items-center gap-2 text-rose-400 font-bold text-xs">
                <AlertTriangle className="w-4 h-4 text-rose-500" />
                <span>Microstructure Failure Mechanism: Why Normal SL Failed</span>
              </div>
              <p className="text-zinc-300 leading-relaxed text-[11px]">
                {stressResult.failure_mechanism}
              </p>
            </div>

            {/* Box 2: Institutional Mitigation */}
            <div className="p-4 rounded-xl bg-zinc-200 text-zinc-900/5 border border-zinc-700/50 space-y-2">
              <div className="flex items-center gap-2 text-zinc-300 font-bold text-xs">
                <ShieldCheck className="w-4 h-4 text-zinc-400" />
                <span>Institutional Desk Mitigation &amp; Alpha Protection</span>
              </div>
              <p className="text-zinc-300 leading-relaxed text-[11px]">
                {stressResult.institutional_mitigation}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════════════════ */}
      {/* SECTION 2: MONTE CARLO STOCHASTIC RESAMPLING SANDBOX                   */}
      {/* ══════════════════════════════════════════════════════════════════════ */}
      <div className="bg-[var(--qp-surface)] border border-zinc-700/60 rounded-2xl p-6 shadow-2xl space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-[var(--qp-border)] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-zinc-300" />
              <h3 className="text-base font-bold text-white font-sans">
                Monte Carlo Stochastic Resampling (1,000 Equity Paths)
              </h3>
            </div>
            <p className="text-xs text-[var(--qp-text-muted)] mt-0.5 font-sans">
              Reshuffles trade sequences and draws random sample distributions to test risk of ruin under non-linear path dependency.
            </p>
          </div>

          {/* Ruin Threshold Slider */}
          <div className="flex items-center gap-3 px-3.5 py-2 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-xs">
            <Sliders className="w-3.5 h-3.5 text-zinc-300" />
            <span className="text-[var(--qp-text-muted)] text-[11px]">Ruin Drawdown Threshold:</span>
            <input
              type="range"
              min="10"
              max="50"
              step="5"
              value={ruinThreshold}
              onChange={(e) => setRuinThreshold(Number(e.target.value))}
              className="w-24 accent-zinc-300 cursor-pointer"
            />
            <span className="text-zinc-300 font-bold font-metric">{ruinThreshold}%</span>
          </div>
        </div>

        {/* 4 Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
            <span className="text-[10px] text-[var(--qp-text-muted)] uppercase tracking-wider block">Probability of Ruin</span>
            <div className="text-lg font-bold text-rose-400 font-metric">
              {monteCarloData ? `${monteCarloData.probability_of_ruin_pct}%` : '—'}
            </div>
            <span className="text-[10px] text-zinc-500 block">At &gt;{ruinThreshold}% Max Drawdown</span>
          </div>

          <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
            <span className="text-[10px] text-[var(--qp-text-muted)] uppercase tracking-wider block">Median Final Equity</span>
            <div className="text-lg font-bold text-zinc-300 font-metric">
              {monteCarloData ? formatCurr(monteCarloData.median_final_equity_inr) : '—'}
            </div>
            <span className="text-[10px] text-zinc-500 block">
              {monteCarloData ? `${monteCarloData.median_return_pct >= 0 ? '+' : ''}${monteCarloData.median_return_pct}% Return` : 'Pending simulation'}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
            <span className="text-[10px] text-[var(--qp-text-muted)] uppercase tracking-wider block">Worst 5th Percentile (P5)</span>
            <div className="text-lg font-bold text-rose-400 font-metric">
              {monteCarloData ? formatCurr(monteCarloData.p5_final_equity_inr) : '—'}
            </div>
            <span className="text-[10px] text-zinc-500 block">
              {monteCarloData ? `${monteCarloData.p5_return_pct}% Return` : 'Pending simulation'}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
            <span className="text-[10px] text-[var(--qp-text-muted)] uppercase tracking-wider block">Best 95th Percentile (P95)</span>
            <div className="text-lg font-bold text-emerald-400 font-metric">
              {monteCarloData ? formatCurr(monteCarloData.p95_final_equity_inr) : '—'}
            </div>
            <span className="text-[10px] text-zinc-500 block">
              {monteCarloData ? `+${monteCarloData.p95_return_pct}% Return` : 'Pending simulation'}
            </span>
          </div>
        </div>

        {/* Monte Carlo Visual Cone Chart */}
        {chartPoints.length > 0 && (
          <div className="h-56 w-full p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartPoints}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                <XAxis dataKey="tradeIndex" tick={{ fill: '#71717a', fontSize: 10 }} />
                <YAxis
                  tick={{ fill: '#71717a', fontSize: 10 }}
                  tickFormatter={(val) => `₹${(val / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  contentStyle={{ backgroundColor: '#18181b', borderColor: '#3f3f46', borderRadius: '8px', fontSize: '11px' }}
                  formatter={(val: any) => [`₹${Number(val).toLocaleString('en-IN')}`]}
                />
                <Line type="monotone" dataKey="p95" stroke="#10b981" strokeWidth={1.5} dot={false} name="P95 Upper" />
                <Line type="monotone" dataKey="median" stroke="#A1A1AA" strokeWidth={2} dot={false} name="Median (P50)" />
                <Line type="monotone" dataKey="p5" stroke="#f43f5e" strokeWidth={1.5} dot={false} name="P5 Lower Bound" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
