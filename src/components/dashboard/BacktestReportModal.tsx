'use client';

import { useEffect, useRef, useState } from 'react';
import {
  X,
  TrendingUp,
  TrendingDown,
  Activity,
  Target,
  BarChart3,
  Zap,
  Play,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Info,
} from 'lucide-react';
import {
  createChart,
  AreaSeries,
  ColorType,
  type IChartApi,
  type Time,
} from 'lightweight-charts';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { useDashboard } from '@/components/providers/DashboardContext';

/* ─── Types ─── */

interface EquityCurvePoint {
  time: string;
  value: number;
}

interface BacktestResults {
  strategy_name: string;
  symbol: string;
  total_return_pct: number;
  win_rate_pct: number;
  max_drawdown_pct: number;
  sharpe_ratio: number;
  profit_factor: number;
  total_trades: number;
  avg_trade_duration: string;
  equity_curve: EquityCurvePoint[];
  // Optional fields for friction audit
  gross_profit?: number;
  net_profit?: number;
  total_slippage_pct?: number;   // % of gross eaten by slippage+STT
  out_of_sample_sharpe?: number; // Sharpe on last 20% of data
  trades_per_day?: number;
}

interface BacktestReportModalProps {
  results: BacktestResults;
  onClose: () => void;
  onPaperTrade: () => void;
  onOpenPrivateTerminal?: () => void;
}

/* ─── Statutory Friction & Stress Audit Engine ─── */
// Evaluates factual mathematical robustness based on 4 quantitative stress factors:
// 1. Friction Drag: Net profit after estimated statutory costs (NSE STT/GST + 2x slippage)
// 2. Drawdown Safety: Max peak-to-trough historical drawdown
// 3. Risk-Adjusted Edge: Historical Sharpe ratio
// 4. Overfit Telemetry: In-sample vs. out-of-sample Sharpe divergence

interface FrictionRiskAudit {
  status: 'STRESS_VERIFIED' | 'ELEVATED_FRICTION' | 'HIGH_STRESS';
  statusLabel: string;
  frictionRatioPct: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  warnings: string[];
  passedStressCheck: boolean;
  color: string;
  bgColor: string;
  borderColor: string;
  icon: React.ComponentType<{ className?: string }>;
}

function computeFrictionAndRiskAudit(r: BacktestResults): FrictionRiskAudit {
  const warnings: string[] = [];
  let score = 100;

  // Factor 1: Friction — statutory costs impact
  const estimatedFrictionPct = r.total_slippage_pct ?? 0.25;
  const grossReturn = r.total_return_pct;
  const frictionImpact = estimatedFrictionPct * (r.total_trades ?? 10);
  const frictionRatio = grossReturn > 0 ? frictionImpact / grossReturn : 1;
  const frictionRatioPct = Math.round(frictionRatio * 100);

  if (frictionRatio > 0.7) {
    score -= 40;
    warnings.push(
      `Statutory taxes & slippage consume an estimated ${frictionRatioPct}% of gross edge. Switch to a lower-frequency timeframe or add a 2x ATR filter.`
    );
  } else if (frictionRatio > 0.4) {
    score -= 20;
    warnings.push(
      `${frictionRatioPct}% of gross profit is absorbed by STT + slippage. Consider reducing execution frequency.`
    );
  }

  // Factor 2: Max Drawdown safety
  if (r.max_drawdown_pct > 25) {
    score -= 35;
    warnings.push(
      `Max drawdown of ${r.max_drawdown_pct}% exceeds the 25% capital safety threshold.`
    );
  } else if (r.max_drawdown_pct > 15) {
    score -= 15;
    warnings.push(
      `Max drawdown of ${r.max_drawdown_pct}% is elevated. Review stop-loss rules or position sizing.`
    );
  }

  // Factor 3: Risk-adjusted return (Sharpe)
  if (r.sharpe_ratio < 0.5) {
    score -= 30;
    warnings.push(`Sharpe ratio of ${r.sharpe_ratio} suggests subdued risk-adjusted edge.`);
  } else if (r.sharpe_ratio < 1.0) {
    score -= 15;
    warnings.push(`Sharpe ratio of ${r.sharpe_ratio} is below 1.0.`);
  }

  // Factor 4: Out-of-sample overfitting check
  if (r.out_of_sample_sharpe !== undefined) {
    const oosDrop = (r.sharpe_ratio - r.out_of_sample_sharpe) / r.sharpe_ratio;
    if (oosDrop > 0.5) {
      score -= 30;
      warnings.push(
        `Overfit Telemetry: Out-of-sample Sharpe (${r.out_of_sample_sharpe.toFixed(2)}) is ${Math.round(oosDrop * 100)}% lower than in-sample (${r.sharpe_ratio}).`
      );
    } else if (oosDrop > 0.3) {
      score -= 15;
      warnings.push(
        `Mild divergence: Out-of-sample Sharpe drops ${Math.round(oosDrop * 100)}% vs in-sample.`
      );
    }
  }

  // Net profit below zero?
  if (r.total_return_pct < 0) {
    score = Math.min(score, 20);
    warnings.push(`Net return is negative (${r.total_return_pct}%). Execution requires optimization.`);
  }

  const passedStressCheck = score >= 60 && r.total_return_pct > 0;
  let status: 'STRESS_VERIFIED' | 'ELEVATED_FRICTION' | 'HIGH_STRESS';
  let statusLabel: string;
  let color: string;
  let bgColor: string;
  let borderColor: string;
  let icon: React.ComponentType<{ className?: string }>;

  if (score >= 75) {
    status = 'STRESS_VERIFIED';
    statusLabel = 'Stress Test Verified';
    color = 'text-emerald-400';
    bgColor = 'bg-emerald-500/10';
    borderColor = 'border-emerald-500/30';
    icon = ShieldCheck;
  } else if (score >= 50) {
    status = 'ELEVATED_FRICTION';
    statusLabel = 'Elevated Friction / Moderate Risk';
    color = 'text-amber-400';
    bgColor = 'bg-amber-500/10';
    borderColor = 'border-amber-500/30';
    icon = AlertTriangle;
  } else {
    status = 'HIGH_STRESS';
    statusLabel = 'High Friction Stress Detected';
    color = 'text-rose-400';
    bgColor = 'bg-rose-500/10';
    borderColor = 'border-rose-500/30';
    icon = ShieldAlert;
  }

  return {
    status,
    statusLabel,
    frictionRatioPct,
    maxDrawdownPct: r.max_drawdown_pct,
    sharpeRatio: r.sharpe_ratio,
    warnings,
    passedStressCheck,
    color,
    bgColor,
    borderColor,
    icon,
  };
}

/* ─── Metric Card ─── */

function MetricCard({
  label,
  value,
  suffix,
  tooltip,
  colorClass,
  icon: Icon,
}: {
  label: string;
  value: string;
  suffix?: string;
  tooltip: string;
  colorClass: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="glass-card-solid p-4">
      <div className="flex items-start justify-between mb-2">
        <InfoTooltip term={label} explanation={tooltip}>
          <span className="text-[11px] font-medium text-qp-text-dim uppercase tracking-wide">
            {label}
          </span>
        </InfoTooltip>
        <Icon className={`w-4 h-4 ${colorClass}`} />
      </div>
      <p className={`text-2xl font-bold font-sans ${colorClass}`}>
        {value}
        {suffix && <span className="text-sm ml-0.5">{suffix}</span>}
      </p>
    </div>
  );
}

/* ─── Statutory Friction & Stress Audit Badge ─── */

function FrictionRiskAuditBadge({ audit }: { audit: FrictionRiskAudit }) {
  const [showWarnings, setShowWarnings] = useState(false);
  const Icon = audit.icon;

  return (
    <div className={`mx-6 mt-4 rounded-xl border ${audit.borderColor} ${audit.bgColor} overflow-hidden`}>
      {/* Telemetry Header */}
      <div className="p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-xl ${audit.bgColor} border ${audit.borderColor} flex items-center justify-center ${audit.color}`}>
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <div className={`text-sm font-bold ${audit.color} flex items-center gap-2`}>
              <span>Statutory Friction &amp; Stress Audit</span>
            </div>
            <div className="text-xs text-qp-text-muted">{audit.statusLabel} • Friction Drag: {audit.frictionRatioPct}% • Max DD: {audit.maxDrawdownPct}%</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {audit.passedStressCheck ? (
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold">
              ✓ STRESS CHECK PASSED
            </span>
          ) : (
            <span className="px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-[10px] font-bold">
              ⚠ REVIEW RECOMMENDED
            </span>
          )}
          {audit.warnings.length > 0 && (
            <button
              onClick={() => setShowWarnings(v => !v)}
              className={`flex items-center gap-1 text-[10px] ${audit.color} hover:opacity-80 transition-opacity cursor-pointer`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{audit.warnings.length} {audit.warnings.length === 1 ? 'factor' : 'factors'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Warnings Panel */}
      {showWarnings && audit.warnings.length > 0 && (
        <div className="border-t border-current/10 p-4 space-y-2">
          {audit.warnings.map((w, i) => (
            <p key={i} className="text-[11px] text-qp-text-muted leading-relaxed">
              • {w}
            </p>
          ))}
          <p className="text-[10px] text-qp-text-dim/60 border-t border-current/10 pt-2 mt-2">
            Crucible calculates factual mathematical telemetry for friction (slippage + STT drag), drawdown tolerance, and sample consistency. Telemetry is informational — not investment advice or strategy endorsement.
          </p>
        </div>
      )}
    </div>
  );
}

/* ─── Main Modal ─── */

export default function BacktestReportModal({
  results,
  onClose,
  onPaperTrade,
  onOpenPrivateTerminal: propOnOpenPrivateTerminal,
}: BacktestReportModalProps) {
  const { mode, openPrivateTerminal: contextOpenPrivateTerminal } = useDashboard();
  const onOpenPrivateTerminal = propOnOpenPrivateTerminal || contextOpenPrivateTerminal;
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  // Compute Friction & Stress Telemetry
  const frictionAudit = computeFrictionAndRiskAudit(results);

  // ── Render Equity Curve ──
  useEffect(() => {
    if (!chartContainerRef.current || !results?.equity_curve || results.equity_curve.length === 0) return;

    const container = chartContainerRef.current;

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: '#070709' },
        textColor: '#a1a1aa',
        fontFamily: 'var(--font-geist-sans), Inter, system-ui, sans-serif',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(255, 255, 255, 0.04)' },
        horzLines: { color: 'rgba(255, 255, 255, 0.04)' },
      },
      rightPriceScale: { borderColor: 'rgba(255, 255, 255, 0.08)' },
      timeScale: { borderColor: 'rgba(255, 255, 255, 0.08)' },
    });

    chartRef.current = chart;

    const isPositive = results.total_return_pct >= 0;

    const areaSeries = chart.addSeries(AreaSeries, {
      lineColor: isPositive ? '#10B981' : '#F43F5E',
      topColor: isPositive ? 'rgba(16, 185, 129, 0.3)' : 'rgba(244, 63, 94, 0.3)',
      bottomColor: isPositive ? 'rgba(16, 185, 129, 0.02)' : 'rgba(244, 63, 94, 0.02)',
      lineWidth: 2,
    });

    areaSeries.setData(
      results.equity_curve.map((p) => ({
        time: p.time as Time,
        value: p.value,
      }))
    );

    chart.timeScale().fitContent();

    // ResizeObserver
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.resize(width, height);
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
    };
  }, [results]);

  // ── Color helpers ──
  const returnColor = results.total_return_pct >= 0 ? 'text-qp-emerald' : 'text-qp-rose';
  const winRateColor =
    results.win_rate_pct >= 55
      ? 'text-qp-emerald'
      : results.win_rate_pct >= 45
      ? 'text-qp-amber'
      : 'text-qp-rose';
  const sharpeColor = results.sharpe_ratio >= 1.5 ? 'text-[var(--qp-text)]' : 'text-qp-amber';
  const ddColor = results.max_drawdown_pct > 10 ? 'text-qp-rose' : 'text-qp-amber';

  return (
    <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-4">
      <div className="bg-qp-bg border border-qp-border rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-qp-border">
          <div>
            <h2 className="text-lg font-bold text-qp-text flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[var(--qp-text)]" />
              Backtest Report
            </h2>
            <p className="text-sm text-qp-text-dim mt-0.5">
              {results.strategy_name} • {results.symbol}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-qp-text-dim hover:text-qp-text hover:bg-qp-card/60 transition-smooth cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ── STATUTORY FRICTION & STRESS TELEMETRY ── */}
        <FrictionRiskAuditBadge audit={frictionAudit} />

        {/* Simple Mode Friendly Badge Banner */}
        {mode === 'simple' && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-qp-emerald/10 border border-qp-emerald/30 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-qp-emerald/20 text-qp-emerald font-semibold text-[10px]">
                Simple Mode Summary
              </span>
              <span className="text-qp-text font-medium">
                {results.win_rate_pct >= 55 ? '✨ Strong Historical Win Rate' : '⚡ Moderate Win Rate Strategy'}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <span className="px-2 py-0.5 rounded bg-zinc-800/50 text-[var(--qp-text)] font-sans font-semibold">
                Good Risk Return
              </span>
              <span className="px-2 py-0.5 rounded bg-qp-rose/10 text-qp-rose font-sans font-semibold">
                Max DD: {results.max_drawdown_pct}%
              </span>
            </div>
          </div>
        )}

        {/* Metrics Grid */}
        <div className="p-6 grid grid-cols-2 lg:grid-cols-5 gap-3">
          <MetricCard
            label="Total Return"
            value={`${results.total_return_pct >= 0 ? '+' : ''}${results.total_return_pct}`}
            suffix="%"
            tooltip="The total percentage return of the strategy over the backtest period, including all fees and slippage."
            colorClass={returnColor}
            icon={results.total_return_pct >= 0 ? TrendingUp : TrendingDown}
          />
          <MetricCard
            label="Win Rate"
            value={`${results.win_rate_pct}`}
            suffix="%"
            tooltip="Percentage of trades that ended in profit. Above 55% is considered good for trend-following strategies."
            colorClass={winRateColor}
            icon={Target}
          />
          <MetricCard
            label="Max Drawdown"
            value={`${results.max_drawdown_pct}`}
            suffix="%"
            tooltip="The largest peak-to-trough decline in equity. Lower is better. Above 15% is considered high risk."
            colorClass={ddColor}
            icon={TrendingDown}
          />
          <MetricCard
            label="Sharpe Ratio"
            value={`${results.sharpe_ratio}`}
            tooltip="Risk-adjusted return metric. Above 1.0 is acceptable, above 1.5 is good, above 2.0 is excellent."
            colorClass={sharpeColor}
            icon={Activity}
          />
          <MetricCard
            label="Profit Factor"
            value={`${results.profit_factor}`}
            tooltip="Ratio of gross profit to gross loss. Above 1.5 is good. Above 2.0 is excellent."
            colorClass={results.profit_factor >= 1.5 ? 'text-qp-emerald' : 'text-qp-amber'}
            icon={Zap}
          />
        </div>

        {/* Trade Stats */}
        <div className="px-6 pb-3 flex items-center gap-6 text-xs text-qp-text-dim">
          <span>
            Total Trades: <span className="text-qp-text font-sans">{results.total_trades}</span>
          </span>
          <span>
            Avg Duration: <span className="text-qp-text font-sans">{results.avg_trade_duration}</span>
          </span>
        </div>

        {/* Equity Curve */}
        <div className="px-6 pb-4">
          <h3 className="text-sm font-semibold text-qp-text mb-3">Equity Curve</h3>
          <div
            ref={chartContainerRef}
            className="w-full h-[220px] rounded-xl border border-qp-border overflow-hidden"
          />
        </div>

        {/* Action Buttons */}
        <div className="p-6 border-t border-qp-border flex flex-col sm:flex-row gap-3">
          <button
            onClick={() => {
              onPaperTrade();
              onClose();
            }}
            className="flex-1 flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-qp-emerald/10 border border-qp-emerald/40 text-qp-emerald font-semibold text-sm hover:bg-qp-emerald/20 transition-smooth cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Run in Paper Simulator
          </button>
          <button
            onClick={() => {
              onClose();
              onOpenPrivateTerminal?.();
            }}
            disabled={!frictionAudit.passedStressCheck}
            title={!frictionAudit.passedStressCheck ? 'Pre-flight stress test thresholds exceeded. Review parameters before live deployment.' : undefined}
            className={`flex-1 flex items-center justify-center gap-2 px-6 py-3 rounded-xl border font-semibold text-sm transition-smooth cursor-pointer ${
              frictionAudit.passedStressCheck
                ? 'border-[var(--qp-border)] text-[var(--qp-text)] hover:bg-zinc-800/50 animate-glow-pulse'
                : 'border-amber-500/30 text-amber-400/60 cursor-not-allowed opacity-60'
            }`}
          >
            <Rocket className="w-4 h-4" />
            {frictionAudit.passedStressCheck
              ? 'Deploy Live via Private Terminal'
              : 'Deploy Blocked — Stress Threshold Exceeded'}
          </button>
        </div>
      </div>
    </div>
  );
}
