'use client';

import React, { useState, useEffect } from 'react';
import { RefreshCw, Layers, Activity } from 'lucide-react';
import Link from 'next/link';
import { ConnectBrokerButton } from '@/components/broker/ConnectBrokerButton';
import { FactorLoadingRadar } from './FactorLoadingRadar';
import { ReturnAttributionWaterfall } from './ReturnAttributionWaterfall';
import { RegimePnLHeatmap } from './RegimePnLHeatmap';
import { SensitivityScenarioCard } from './SensitivityScenarioCard';

interface Decomposition {
  strategy_id: string;
  betas: {
    market: number;
    momentum: number;
    mean_reversion: number;
    volatility: number;
  };
  contributions: {
    market: number;
    momentum: number;
    mean_reversion: number;
    volatility: number;
  };
  idiosyncratic_pct: number;
  total_return_pct: number;
  r_squared: number;
  dominant_regime: string | null;
}

interface RegimeData {
  total_return: number;
  days: number;
  win_rate: number;
  sharpe: number;
  avg_daily_return: number;
}

export function FactorAnalysisDashboard({ userId }: { userId: string }) {
  const [decomposition, setDecomposition] = useState<Decomposition | null>(null);
  const [regimePnl, setRegimePnl] = useState<Record<string, RegimeData> | null>(null);
  const [strategies, setStrategies] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [strategyId, setStrategyId] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadStrategies() {
      try {
        const resStrat = await fetch('/api/strategies');
        if (resStrat.ok) {
          const dataStrat = await resStrat.json();
          if (dataStrat.strategies && Array.isArray(dataStrat.strategies) && dataStrat.strategies.length > 0) {
            const mapped = dataStrat.strategies.map((s: any, idx: number) => ({
              id: s.id || `strat-${idx}`,
              name: s.strategy_name || s.name || `Strategy #${idx + 1}`,
            }));
            setStrategies(mapped);
            setStrategyId(mapped[0].id);
            return;
          }
        }
      } catch {
        // Fallback to empty
      }

      setStrategies([]);
      setStrategyId('');
      setLoading(false);
    }
    loadStrategies();
  }, []);

  useEffect(() => {
    if (strategyId) {
      fetchData();
    } else {
      setLoading(false);
    }
  }, [strategyId, userId]);

  async function fetchData() {
    if (!strategyId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setDecomposition(null);
    setRegimePnl(null);
    try {
      const decompRes = await fetch('/api/factors?endpoint=decompose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ strategy_id: strategyId, user_id: userId }),
      });
      const decompData = await decompRes.json();
      if (!decompRes.ok) throw new Error(decompData.error || decompData.detail || 'Factor analysis requires observed returns and factors');
      setDecomposition(decompData.decomposition || null);

      const regimeRes = await fetch(`/api/factors?endpoint=regime-pnl/${encodeURIComponent(strategyId)}&user_id=${encodeURIComponent(userId)}`);
      const regimeData = await regimeRes.json();
      if (regimeRes.ok) setRegimePnl(regimeData.regime_pnl || null);
    } catch (err: any) {
      setError(err.message || 'Factor analytics are unavailable');
      console.error('[Factors] Fetch error:', err);
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <RefreshCw className="w-6 h-6 animate-spin text-[var(--qp-text-muted)]" />
      </div>
    );
  }

  if (strategies.length === 0) {
    return (
      <div className="p-10 rounded-2xl bg-[var(--qp-surface)] border border-dashed border-[var(--qp-border)] text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-full bg-sky-500/10 border border-sky-500/20 text-sky-400 flex items-center justify-center">
          <Layers className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h3 className="text-base font-bold text-[var(--qp-text)]">No Strategies Deployed for Factor Decomposition</h3>
          <p className="text-xs text-[var(--qp-text-muted)] max-w-md mx-auto leading-relaxed">
            Factor attribution decomposes live strategy returns into Market, Momentum, Mean-Reversion, and Volatility betas. Build or backtest a quantitative strategy in Studio to view multi-factor risk attribution.
          </p>
        </div>
        <div className="flex items-center justify-center gap-3 pt-2">
          <Link
            href="/studio"
            className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-semibold text-xs transition shadow-sm"
          >
            Build Strategy in Studio
          </Link>
          <ConnectBrokerButton
            href="/brokers"
            size="md"
            variant="primary"
            showAuthStatus
          />
        </div>
      </div>
    );
  }

  if (error || !decomposition) {
    return (
      <div className="p-10 rounded-2xl bg-[var(--qp-surface)] border border-dashed border-[var(--qp-border)] text-center space-y-3">
        <Activity className="w-8 h-8 mx-auto text-[var(--qp-text-muted)]" />
        <h3 className="text-base font-bold text-[var(--qp-text)]">Factor analytics unavailable</h3>
        <p className="text-xs text-[var(--qp-text-muted)] max-w-lg mx-auto">
          {error || 'No persisted decomposition exists for this strategy. Betas, R-squared, contributions, and regimes are not estimated without observed aligned return and factor series.'}
        </p>
        <button onClick={fetchData} className="px-3 py-1.5 rounded-lg border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)]">Retry</button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Factor Control Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 sm:p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-[var(--qp-text)] font-sans">
            Factor Attribution
          </span>
          <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] font-semibold">
            4-Factor Model
          </span>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={strategyId}
            onChange={e => setStrategyId(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg text-xs font-sans bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text)] cursor-pointer"
          >
            {strategies.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            onClick={fetchData}
            className="p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
            title="Refresh Analysis"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* KPI Row */}
      {decomposition && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <KPITile
            label="Total Return"
            value={`${decomposition.total_return_pct >= 0 ? '+' : ''}${decomposition.total_return_pct.toFixed(2)}%`}
            color={decomposition.total_return_pct >= 0 ? 'emerald' : 'rose'}
          />
          <KPITile
            label="Alpha (Idiosyncratic)"
            value={`${decomposition.idiosyncratic_pct >= 0 ? '+' : ''}${decomposition.idiosyncratic_pct.toFixed(2)}%`}
            color={decomposition.idiosyncratic_pct >= 0 ? 'emerald' : 'rose'}
          />
          <KPITile
            label="R-squared (Model Fit)"
            value={`${(decomposition.r_squared * 100).toFixed(1)}%`}
            color={decomposition.r_squared > 0.6 ? 'zinc' : 'amber'}
          />
          <KPITile
            label="Dominant Regime"
            value={decomposition.dominant_regime?.replace('_', ' ') || 'Unavailable'}
            color="violet"
          />
        </div>
      )}

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Radar */}
        <div className="bg-[var(--qp-surface)] rounded-xl border border-[var(--qp-border)] p-5">
          <FactorLoadingRadar betas={decomposition?.betas || null} />
        </div>

        {/* Waterfall */}
        <div className="bg-[var(--qp-surface)] rounded-xl border border-[var(--qp-border)] p-5">
          <ReturnAttributionWaterfall
            contributions={decomposition?.contributions || null}
            idiosyncratic={decomposition?.idiosyncratic_pct || 0}
            totalReturn={decomposition?.total_return_pct || 0}
          />
        </div>
      </div>

      {/* Regime PnL */}
      <div className="bg-[var(--qp-surface)] rounded-xl border border-[var(--qp-border)] p-5">
        <RegimePnLHeatmap regimePnl={regimePnl} />
      </div>

      {/* Sensitivity / What-If */}
      <div className="bg-[var(--qp-surface)] rounded-xl border border-[var(--qp-border)] p-5">
        <SensitivityScenarioCard strategyId={strategyId} userId={userId} />
      </div>
    </div>
  );
}

function KPITile({ label, value, color }: { label: string; value: string; color: string }) {
  const colorMap: Record<string, string> = {
    emerald: 'text-emerald-600 dark:text-emerald-400',
    rose: 'text-rose-600 dark:text-rose-400',
    zinc: 'text-zinc-400 dark:text-zinc-300',
    amber: 'text-amber-600 dark:text-amber-400',
    violet: 'text-violet-600 dark:text-violet-400',
  };

  return (
    <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
      <div className="text-[9px] font-sans uppercase text-[var(--qp-text-muted)] mb-1">{label}</div>
      <div className={`text-lg font-bold ${colorMap[color] || 'text-[var(--qp-text)]'}`}>{value}</div>
    </div>
  );
}
