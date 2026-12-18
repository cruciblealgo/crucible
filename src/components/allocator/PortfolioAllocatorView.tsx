'use client';

import React, { useState, useEffect } from 'react';
import {
  PieChart,
  RefreshCw,
  Settings,
  Play,
  Clock,
  TrendingUp,
  Shield,
  AlertCircle,
  CheckCircle2,
  Mail,
} from 'lucide-react';
import { AllocationPieChart } from './AllocationPieChart';
import { CorrelationHeatmap } from './CorrelationHeatmap';
import { StrategySlotCard } from './StrategySlotCard';
import { RebalancePreviewModal } from './RebalancePreviewModal';

interface Portfolio {
  id: string;
  name: string;
  total_capital: number;
  rebalance_frequency: string;
  optimization_method: string;
  max_strategy_pct: number;
  min_strategy_pct: number;
  max_correlation_threshold: number;
  lookback_days: number;
  last_rebalance_at: string | null;
}

interface Slot {
  strategy_id: string;
  strategy_name: string;
  trading_symbol?: string;
  current_weight_pct: number;
  target_weight_pct: number;
  allocated_capital: number;
  sharpe_ratio: number | null;
  max_drawdown_pct: number | null;
  correlation_to_portfolio: number | null;
  regime_fit_score: number | null;
  annualized_return_pct: number | null;
  volatility_pct: number | null;
}

interface CorrelationData {
  labels: string[];
  matrix: number[][];
  breaches: { pair: string[]; correlation: number }[];
}

interface RebalanceLog {
  id: string;
  trigger_type: string;
  old_weights: Record<string, number>;
  new_weights: Record<string, number>;
  regime_state: string;
  total_capital_at_rebalance: number;
  created_at: string;
}

export function PortfolioAllocatorView({ userId }: { userId: string }) {
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [correlation, setCorrelation] = useState<CorrelationData | null>(null);
  const [rebalanceLogs, setRebalanceLogs] = useState<RebalanceLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [optimizeResult, setOptimizeResult] = useState<any>(null);
  const [showRebalanceModal, setShowRebalanceModal] = useState(false);
  const [optimizing, setOptimizing] = useState(false);

  // CRITICAL BUG #4 FIX: Add toast notification state
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [dispatchingEmail, setDispatchingEmail] = useState(false);

  // Helper to show toast notifications
  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 5000);
  };

  useEffect(() => {
    fetchAll();
  }, [userId]);

  async function fetchAll() {
    setLoading(true);
    try {
      const portfolioRes = await fetch(`/api/allocator?endpoint=portfolios&user_id=${userId}`);
      const portfolioData = await portfolioRes.json();
      const portfolios = portfolioData.portfolios || [];

      if (!portfolioRes.ok) {
        setPortfolio(null);
        setSlots([]);
        setCorrelation(null);
        setRebalanceLogs([]);
        showToast('error', portfolioData.error || portfolioData.detail || 'Persisted portfolios are unavailable.');
        return;
      }
      setPortfolio(null);
      setSlots([]);
      setCorrelation(null);
      setRebalanceLogs([]);
      if (portfolios.length > 0) {
        const p = portfolios[0];
        setPortfolio(p);

        const [slotsRes, corrRes, logsRes] = await Promise.all([
          fetch(`/api/allocator?endpoint=portfolios/${p.id}/slots`),
          fetch(`/api/allocator?endpoint=portfolios/${p.id}/correlation-matrix`),
          fetch(`/api/allocator?endpoint=portfolios/${p.id}/rebalance-log`),
        ]);

        const slotsData = await slotsRes.json();
        const corrData = await corrRes.json();
        const logsData = await logsRes.json();

        if (slotsRes.ok) setSlots(slotsData.slots || []);
        if (corrRes.ok) setCorrelation(corrData);
        if (logsRes.ok) setRebalanceLogs(logsData.logs || []);
        if (!slotsRes.ok || !corrRes.ok || !logsRes.ok) {
          showToast('error', 'Some portfolio analytics are unavailable because observed histories could not be loaded.');
        }
      }
    } catch (err) {
      // CRITICAL BUG #4 FIX: Show error toast to user
      console.error('[Allocator] Fetch error:', err);
      showToast('error', 'Failed to load portfolio data. Please check your connection.');
    } finally {
      setLoading(false);
    }
  }

  async function runOptimize() {
    if (!portfolio) return;
    setOptimizing(true);
    try {
      const resp = await fetch(`/api/allocator?endpoint=portfolios/${portfolio.id}/optimize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method: portfolio.optimization_method }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        showToast('error', data.error || data.detail || 'Optimization requires observed strategy return histories.');
        return;
      }
      if (!data.proposed_weights && data.target_weights) {
        data.proposed_weights = slots.map(s => {
          const cur = (s.current_weight_pct || 0) / 100;
          const prop = (data.target_weights[s.strategy_id] ?? s.current_weight_pct ?? 0) / 100;
          return {
            strategy_id: s.strategy_id,
            strategy_name: s.strategy_name,
            current: cur,
            proposed: prop,
            change: prop - cur,
          };
        });
      }
      setOptimizeResult(data);
      setShowRebalanceModal(true);
      showToast('success', 'Optimization preview complete. No broker orders have been executed.');
    } catch (err) {
      // CRITICAL BUG #4 FIX: Show error toast
      console.error('[Allocator] Optimize error:', err);
      showToast('error', 'Optimization failed. Please try again or check system status.');
    } finally {
      setOptimizing(false);
    }
  }

  async function dispatchEmailAlert() {
    if (!slots.length) return;
    setDispatchingEmail(true);
    try {
      const slotsPayload = slots.map(s => ({
        symbol: s.trading_symbol || s.strategy_id || s.strategy_name,
        name: s.strategy_name,
        currentWeightPct: s.current_weight_pct || 0,
        targetWeightPct: s.target_weight_pct || s.current_weight_pct || 0,
      }));

      const res = await fetch('/api/rebalance/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          portfolioId: portfolio?.id,
          portfolioName: portfolio?.name || 'Crucible Systematic Portfolio',
          totalCapital,
          slots: slotsPayload,
          broker: 'ZERODHA',
          triggerReason: 'DRIFT_BREACH',
        }),
      });

      const data = await res.json();
      if (data.success) {
        showToast('success', 'Rebalance email dispatched! Check your inbox for the 1-click broker execution button.');
      } else {
        showToast('error', data.error || 'Failed to dispatch email');
      }
    } catch (err: any) {
      showToast('error', err.message || 'Failed to dispatch rebalance email');
    } finally {
      setDispatchingEmail(false);
    }
  }


  if (loading) {
    return (
      <div className="relative">
        {/* CRITICAL BUG #4 FIX: Toast notification */}
        {toast && (
          <div className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-lg shadow-lg border ${
            toast.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400'
          }`}>
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span className="text-sm font-medium">{toast.message}</span>
          </div>
        )}
        <div className="flex items-center justify-center h-64">
          <RefreshCw className="w-6 h-6 animate-spin text-[var(--qp-text-muted)]" />
        </div>
      </div>
    );
  }

  if (!portfolio) {
    return (
      <div className="relative">
        {/* CRITICAL BUG #4 FIX: Toast notification */}
        {toast && (
          <div className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-lg shadow-lg border ${
            toast.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400'
          }`}>
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span className="text-sm font-medium">{toast.message}</span>
          </div>
        )}
        <div className="p-8 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-center max-w-lg mx-auto my-12 space-y-4">
          <PieChart className="w-12 h-12 text-violet-500 mx-auto opacity-80" />
          <h2 className="text-xl font-bold text-[var(--qp-text)]">No Active Portfolio Found</h2>
          <p className="text-sm text-[var(--qp-text-muted)]">
            No persisted portfolio exists for this account. Create an allocation with your own strategies and observed return histories; no sample capital or performance is shown.
          </p>
        </div>
      </div>
    );
  }

  const totalCapital = portfolio?.total_capital || 0;
  const sharpeSlots = slots.filter(s => s.sharpe_ratio !== null && s.current_weight_pct > 0);
  const sharpeWeight = sharpeSlots.reduce((sum, s) => sum + s.current_weight_pct, 0);
  const portfolioSharpe = sharpeWeight > 0
    ? sharpeSlots.reduce((sum, s) => sum + (s.sharpe_ratio as number) * s.current_weight_pct, 0) / sharpeWeight
    : null;
  const drawdowns = slots.map(s => s.max_drawdown_pct).filter((value): value is number => value !== null);
  const worstDD = drawdowns.length ? Math.min(...drawdowns) : null;

  return (
    <div className="relative space-y-4">
      {/* CRITICAL BUG #4 FIX: Toast notification */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-lg shadow-lg border animate-in slide-in-from-right ${
          toast.type === 'success'
            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400'
            : 'bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400'
        }`}>
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span className="text-sm font-medium">{toast.message}</span>
        </div>
      )}

      {/* Allocator Control Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 sm:p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-[var(--qp-text)] font-sans">
            {portfolio?.name || 'Capital Allocator'}
          </span>
          <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] font-semibold uppercase">
            {portfolio?.optimization_method?.replace('_', ' ') || 'Equal Weight'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={runOptimize}
            disabled={optimizing || !slots.length}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--qp-text)] text-[var(--qp-surface)] disabled:opacity-40 transition flex items-center gap-1.5 cursor-pointer"
          >
            {optimizing ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
            Run Optimization
          </button>
          <button
            onClick={dispatchEmailAlert}
            disabled={dispatchingEmail || !slots.length}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-sky-600/10 hover:bg-sky-600/20 text-sky-400 border border-sky-500/30 disabled:opacity-40 transition flex items-center gap-1.5 cursor-pointer"
            title="Dispatch Rebalance Alert with 1-click broker execution basket to your email"
          >
            <Mail className="w-3 h-3" />
            {dispatchingEmail ? 'Sending...' : 'Email Basket'}
          </button>
          <button
            onClick={fetchAll}
            className="p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
            title="Refresh Portfolio State"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <KPICard
          icon={<PieChart className="w-4 h-4" />}
          label="Total Capital"
          value={`₹${(totalCapital / 100000).toFixed(1)}L`}
          color="violet"
        />
        <KPICard
          icon={<TrendingUp className="w-4 h-4" />}
          label="Portfolio Sharpe"
          value={portfolioSharpe === null ? 'Unavailable' : portfolioSharpe.toFixed(2)}
          color={portfolioSharpe === null ? 'zinc' : portfolioSharpe > 1.5 ? 'emerald' : 'amber'}
        />
        <KPICard
          icon={<Shield className="w-4 h-4" />}
          label="Worst Drawdown"
          value={worstDD === null ? 'Unavailable' : `${worstDD.toFixed(1)}%`}
          color={worstDD === null ? 'zinc' : worstDD < -15 ? 'rose' : 'emerald'}
        />
        <KPICard
          icon={<Clock className="w-4 h-4" />}
          label="Last Rebalance"
          value={portfolio?.last_rebalance_at ? new Date(portfolio.last_rebalance_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : 'Never'}
          color="zinc"
        />
      </div>

      {/* Main Grid: Pie + Correlation | Strategy Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Left: Pie + Correlation */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-[var(--qp-surface)] rounded-xl border border-[var(--qp-border)] p-5">
            <AllocationPieChart slots={slots} totalCapital={totalCapital} />
          </div>
          <div className="bg-[var(--qp-surface)] rounded-xl border border-[var(--qp-border)] p-5">
            <CorrelationHeatmap data={correlation} />
          </div>
        </div>

        {/* Right: Strategy Slot Cards */}
        <div className="lg:col-span-3 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--qp-text)]">
            Strategy Allocations ({slots.length})
          </h3>
          {slots.map((slot, idx) => (
            <StrategySlotCard key={slot.strategy_id} slot={slot} index={idx} />
          ))}
          {!slots.length && (
            <div className="text-center py-12 text-[var(--qp-text-muted)] text-sm">
              No strategies in portfolio. Add strategies from your vault.
            </div>
          )}
        </div>
      </div>

      {/* Rebalance History */}
      {rebalanceLogs.length > 0 && (
        <div className="bg-[var(--qp-surface)] rounded-xl border border-[var(--qp-border)] p-5">
          <h3 className="text-sm font-semibold text-[var(--qp-text)] mb-4">Rebalance History</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--qp-border)]">
                  <th className="text-left py-2 font-sans text-[var(--qp-text-muted)]">Date</th>
                  <th className="text-left py-2 font-sans text-[var(--qp-text-muted)]">Trigger</th>
                  <th className="text-left py-2 font-sans text-[var(--qp-text-muted)]">Regime</th>
                  <th className="text-right py-2 font-sans text-[var(--qp-text-muted)]">Capital</th>
                </tr>
              </thead>
              <tbody>
                {rebalanceLogs.map((log) => (
                  <tr key={log.id} className="border-b border-[var(--qp-border)] last:border-0">
                    <td className="py-2.5 text-[var(--qp-text)]">
                      {new Date(log.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </td>
                    <td className="py-2.5">
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                        log.trigger_type === 'MANUAL' ? 'bg-zinc-800/50 text-zinc-400 dark:text-zinc-300' :
                        log.trigger_type === 'DRIFT_BREACH' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' :
                        'bg-violet-500/10 text-violet-600 dark:text-violet-400'
                      }`}>
                        {log.trigger_type}
                      </span>
                    </td>
                    <td className="py-2.5 font-sans text-[var(--qp-text-muted)]">{log.regime_state}</td>
                    <td className="py-2.5 text-right font-sans text-[var(--qp-text)]">
                      ₹{(log.total_capital_at_rebalance / 100000).toFixed(1)}L
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Settings Panel */}
      {portfolio && (
        <div className="bg-[var(--qp-surface)] rounded-xl border border-[var(--qp-border)] p-5">
          <div className="flex items-center gap-2 mb-4">
            <Settings className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h3 className="text-sm font-semibold text-[var(--qp-text)]">Portfolio Settings</h3>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <SettingTile label="Method" value={portfolio.optimization_method.replace('_', ' ')} />
            <SettingTile label="Rebalance" value={portfolio.rebalance_frequency} />
            <SettingTile label="Max per strategy" value={`${portfolio.max_strategy_pct.toFixed(0)}%`} />
            <SettingTile label="Correlation cap" value={portfolio.max_correlation_threshold.toFixed(2)} />
            <SettingTile label="Min per strategy" value={`${portfolio.min_strategy_pct.toFixed(0)}%`} />
            <SettingTile label="Lookback" value={`${portfolio.lookback_days} days`} />
          </div>
        </div>
      )}

      {/* Rebalance Modal */}
      {showRebalanceModal && optimizeResult && (
        <RebalancePreviewModal
          result={optimizeResult}
          totalCapital={totalCapital}
          onConfirm={() => showToast('error', 'Headless allocator execution is unavailable. No orders were submitted.')}
          onClose={() => setShowRebalanceModal(false)}
        />
      )}
    </div>
  );
}

function KPICard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string; color: string }) {
  const colorMap: Record<string, string> = {
    violet: 'text-violet-600 dark:text-violet-400',
    emerald: 'text-emerald-600 dark:text-emerald-400',
    amber: 'text-amber-600 dark:text-amber-400',
    rose: 'text-rose-600 dark:text-rose-400',
    zinc: 'text-zinc-400 dark:text-zinc-300',
  };

  return (
    <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
      <div className="flex items-center gap-2 mb-2">
        <span className={colorMap[color] || 'text-[var(--qp-text-muted)]'}>{icon}</span>
        <span className="text-[9px] font-sans uppercase text-[var(--qp-text-muted)]">{label}</span>
      </div>
      <div className={`text-xl font-bold ${colorMap[color] || 'text-[var(--qp-text)]'}`}>{value}</div>
    </div>
  );
}

function SettingTile({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[9px] font-sans uppercase text-[var(--qp-text-dim)]">{label}</div>
      <div className="text-xs font-semibold text-[var(--qp-text)] mt-0.5">{value}</div>
    </div>
  );
}
