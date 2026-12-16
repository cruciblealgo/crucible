'use client';

import React, { useState } from 'react';
import { Zap, AlertTriangle } from 'lucide-react';

interface WhatIfResult {
  scenario: Record<string, number>;
  factor_impacts: Record<string, number>;
  total_impact_pct: number;
  interpretation: string;
}

interface Props {
  strategyId: string;
  userId: string;
  onRunScenario?: (result: WhatIfResult) => void;
}

interface PresetScenario {
  label: string;
  scenario: Record<string, number>;
}

const PRESET_SCENARIOS: PresetScenario[] = [
  { label: 'Market Crash (−5%)', scenario: { market: -0.05, volatility: 2.0 } },
  { label: 'VIX Spike (+50%)', scenario: { volatility: 1.5, market: -0.02 } },
  { label: 'Momentum Reversal', scenario: { momentum: -0.04, mean_reversion: 0.03 } },
  { label: 'Bull Rally (+3%)', scenario: { market: 0.03, momentum: 0.02 } },
];

export function SensitivityScenarioCard({ strategyId, userId }: Props) {
  const [result, setResult] = useState<WhatIfResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeScenario, setActiveScenario] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runScenario(label: string, scenario: Record<string, number>) {
    setLoading(true);
    setActiveScenario(label);
    setError(null);
    setResult(null);
    try {
      const resp = await fetch('/api/factors?endpoint=sensitivity-what-if', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ strategy_id: strategyId, user_id: userId, scenario }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || data.detail || 'Scenario analysis requires persisted betas');
      setResult(data);
    } catch (err: any) {
      setError(err.message || 'Scenario analysis is unavailable');
      console.error('[WhatIf] Error:', err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Zap className="w-4 h-4 text-amber-500" />
        <h3 className="text-sm font-semibold text-[var(--qp-text)]">Stress Test / What-If</h3>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {PRESET_SCENARIOS.map((preset) => (
          <button
            key={preset.label}
            onClick={() => runScenario(preset.label, preset.scenario)}
            disabled={loading}
            className={`px-3 py-2.5 rounded-lg text-[10px] font-medium border transition text-left ${
              activeScenario === preset.label
                ? 'border-violet-500/50 bg-violet-500/10 text-violet-600 dark:text-violet-400'
                : 'border-[var(--qp-border)] bg-[var(--qp-bg)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-[var(--qp-text-dim)]'
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {error && <p className="text-xs text-amber-600 dark:text-amber-400" role="status">{error}</p>}

      {result && (
        <div className="p-4 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-sans text-[var(--qp-text-muted)]">{activeScenario}</span>
            <span className={`text-lg font-bold ${
              result.total_impact_pct >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}>
              {result.total_impact_pct >= 0 ? '+' : ''}{result.total_impact_pct.toFixed(2)}%
            </span>
          </div>

          <div className="space-y-1">
            {Object.entries(result.factor_impacts).map(([factor, impact]) => (
              <div key={factor} className="flex items-center justify-between">
                <span className="text-[9px] font-sans text-[var(--qp-text-muted)] capitalize">{factor}</span>
                <span className={`text-[10px] font-sans font-bold ${
                  impact >= 0 ? 'text-emerald-500' : 'text-rose-500'
                }`}>
                  {impact >= 0 ? '+' : ''}{impact.toFixed(3)}%
                </span>
              </div>
            ))}
          </div>

          <div className="flex items-start gap-2 pt-2 border-t border-[var(--qp-border)]">
            <AlertTriangle className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
              result.total_impact_pct < -1 ? 'text-rose-500' : 'text-amber-500'
            }`} />
            <p className="text-[10px] text-[var(--qp-text-muted)] leading-relaxed">
              {result.interpretation}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
