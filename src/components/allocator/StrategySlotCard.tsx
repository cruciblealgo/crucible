'use client';

import React from 'react';
import { TrendingUp, TrendingDown, Activity } from 'lucide-react';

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

const COLORS = [
  'border-l-indigo-500',
  'border-l-sky-500',
  'border-l-emerald-500',
  'border-l-amber-500',
  'border-l-pink-500',
  'border-l-violet-500',
  'border-l-zinc-400',
];

export function StrategySlotCard({ slot, index }: { slot: Slot; index: number }) {
  const drift = slot.current_weight_pct - slot.target_weight_pct;
  const driftAbs = Math.abs(drift);
  const hasDrift = driftAbs > 0.02;

  return (
    <div className={`p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] border-l-[3px] ${COLORS[index % COLORS.length]}`}>
      <div className="flex items-start justify-between mb-3">
        <div>
          <h4 className="text-sm font-semibold text-[var(--qp-text)]">{slot.strategy_name || slot.strategy_id.slice(0, 8)}</h4>
          <span className="text-[9px] font-sans text-[var(--qp-text-dim)]">{slot.strategy_id.slice(0, 12)}</span>
        </div>
        <div className="text-right">
          <div className="text-lg font-bold text-[var(--qp-text)]">
            {slot.current_weight_pct.toFixed(1)}%
          </div>
          {hasDrift && (
            <span className={`text-[9px] font-sans ${drift > 0 ? 'text-amber-500' : 'text-zinc-400'}`}>
              {drift > 0 ? 'up' : 'down'} {driftAbs.toFixed(1)}% drift
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <MetricCell label="Capital" value={`₹${(slot.allocated_capital / 100000).toFixed(1)}L`} />
        <MetricCell
          label="Sharpe"
          value={slot.sharpe_ratio?.toFixed(2) || 'Unavailable'}
          color={slot.sharpe_ratio != null && slot.sharpe_ratio > 1.5 ? 'emerald' : slot.sharpe_ratio != null && slot.sharpe_ratio < 0.5 ? 'rose' : undefined}
        />
        <MetricCell
          label="Max DD"
          value={slot.max_drawdown_pct != null ? `${slot.max_drawdown_pct.toFixed(1)}%` : 'Unavailable'}
          color={slot.max_drawdown_pct != null && slot.max_drawdown_pct < -15 ? 'rose' : undefined}
        />
        <MetricCell
          label="Return"
          value={slot.annualized_return_pct != null ? `${slot.annualized_return_pct.toFixed(1)}%` : 'Unavailable'}
          color={slot.annualized_return_pct != null && slot.annualized_return_pct > 0 ? 'emerald' : 'rose'}
        />
        <MetricCell
          label="Corr"
          value={slot.correlation_to_portfolio?.toFixed(2) || 'Unavailable'}
          color={slot.correlation_to_portfolio != null && slot.correlation_to_portfolio > 0.6 ? 'amber' : undefined}
        />
        <MetricCell
          label="Regime Fit"
          value={slot.regime_fit_score != null ? `${(slot.regime_fit_score * 100).toFixed(0)}%` : 'Unavailable'}
          color={slot.regime_fit_score != null && slot.regime_fit_score > 0.7 ? 'emerald' : slot.regime_fit_score != null && slot.regime_fit_score < 0.4 ? 'rose' : undefined}
        />
      </div>
    </div>
  );
}

function MetricCell({ label, value, color }: { label: string; value: string; color?: string }) {
  const colorClass = color === 'emerald'
    ? 'text-emerald-600 dark:text-emerald-400'
    : color === 'rose'
    ? 'text-rose-600 dark:text-rose-400'
    : color === 'amber'
    ? 'text-amber-600 dark:text-amber-400'
    : 'text-[var(--qp-text)]';

  return (
    <div>
      <div className="text-[8px] font-sans uppercase text-[var(--qp-text-dim)]">{label}</div>
      <div className={`text-xs font-semibold ${colorClass}`}>{value}</div>
    </div>
  );
}
