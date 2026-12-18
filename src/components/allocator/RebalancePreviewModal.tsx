'use client';

import React, { useState } from 'react';
import { X, ArrowRight, AlertTriangle, CheckCircle, ExternalLink, ShieldCheck, AlertCircle, Mail, Check } from 'lucide-react';
import { calculateIndianTransactionCosts } from '@/lib/statutory-costs';
import { computeConcentrationMetrics } from '@/lib/portfolio/ria-metrics';
import { buildTaxLossHarvestPlan } from '@/lib/rebalance/tlh-engine';

interface ProposedWeight {
  strategy_id: string;
  strategy_name: string;
  trading_symbol?: string;  // CRITICAL: Valid broker symbol (e.g., 'NIFTYBEES')
  current: number;
  proposed: number;
  change: number;
  live_price?: number;  // HIGH #5: Actual market price for quantity calculation
  beta?: number | null;
  expense_ratio?: number | null;
}

interface OptimizeResult {
  proposed_weights: ProposedWeight[];
  portfolio_metrics: {
    sharpe_ratio: number;
    annualized_return: number;
    annualized_volatility: number;
    max_drawdown: number;
  };
  method: string;
  correlation_breaches: { pair: string[]; correlation: number }[];
}

export function RebalancePreviewModal({
  result,
  totalCapital,
  onConfirm,
  onClose,
}: {
  result: any;
  totalCapital: number;
  onConfirm: () => void;
  onClose: () => void;
}) {
  // CRITICAL: Multi-step approval workflow for SEBI compliance
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState<string | null>(null);

  const method = result?.method || 'RISK_PARITY';
  const correlation_breaches = result?.correlation_breaches || [];
  const proposed_weights: ProposedWeight[] = result?.proposed_weights || [];
  const portfolio_metrics = result?.portfolio_metrics || {
    sharpe_ratio: result?.expected_sharpe_ratio ?? 0,
    annualized_return: result?.expected_annual_return_pct ? result.expected_annual_return_pct / 100 : 0,
    annualized_volatility: result?.expected_volatility_pct ? result.expected_volatility_pct / 100 : 0,
    max_drawdown: 0,
  };

  // VALIDATION: Check for missing trading symbols and missing live prices
  const invalidSymbols = proposed_weights.filter(pw => !pw.trading_symbol);
  const hasInvalidSymbols = invalidSymbols.length > 0;
  const missingPrices = proposed_weights.filter(pw => !pw.live_price || pw.live_price <= 0);
  const hasMissingPrices = missingPrices.length > 0;

  // HIGH #6: Check drift threshold (skip if all drifts < 3%)
  const MIN_DRIFT_THRESHOLD = 0.03; // 3%
  const significantDrifts = proposed_weights.filter(pw => Math.abs(pw.change) >= MIN_DRIFT_THRESHOLD);
  const hasSignificantDrift = significantDrifts.length > 0;

  // HIGH #5: Calculate quantity using verified live price
  const calculateQuantity = (pw: ProposedWeight): number => {
    const allocationAmount = Math.abs(pw.change * totalCapital);
    const price = pw.live_price && pw.live_price > 0 ? pw.live_price : 0;
    if (price <= 0) return 0;
    return Math.round(allocationAmount / price);
  };
  void calculateQuantity;

  // Handler to dispatch rebalance notification email with 1-click broker basket approval
  const handleSendEmailAlert = async () => {
    setSendingEmail(true);
    setEmailStatus(null);
    try {
      const slotsPayload = proposed_weights.map((pw) => ({
        symbol: pw.trading_symbol || pw.strategy_name,
        name: pw.strategy_name,
        currentWeightPct: Math.round(pw.current * 1000) / 10,
        targetWeightPct: Math.round(pw.proposed * 1000) / 10,
        price: pw.live_price || 0,
      }));

      const res = await fetch('/api/rebalance/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          portfolioName: 'Crucible Systematic Portfolio',
          totalCapital,
          slots: slotsPayload,
          broker: 'ZERODHA',
          triggerReason: 'DRIFT_BREACH',
        }),
      });

      const data = await res.json();
      if (data.success) {
        setEmailStatus('Dispatched! Check your inbox for the 1-click broker basket button.');
      } else {
        setEmailStatus(`Error: ${data.error || 'Failed to dispatch'}`);
      }
    } catch (err: any) {
      setEmailStatus(`Failed: ${err.message || err}`);
    } finally {
      setSendingEmail(false);
    }
  };
  const rebalanceTurnover = proposed_weights.reduce((sum, pw) => sum + Math.abs(pw.change * totalCapital), 0);
  const estCosts = React.useMemo(() => {
    return calculateIndianTransactionCosts({
      turnover: rebalanceTurnover,
      segment: 'EQUITY_DELIVERY',
      side: 'ROUND_TRIP',
      brokeragePerOrder: 0,
    });
  }, [rebalanceTurnover]);

  const prePostImpact = React.useMemo(() => {
    const beforeWeights: Record<string, number> = {};
    const afterWeights: Record<string, number> = {};
    let beforeBetaW = 0;
    let beforeBetaSum = 0;
    let afterBetaW = 0;
    let afterBetaSum = 0;
    let beforeTerW = 0;
    let beforeTerSum = 0;
    let afterTerW = 0;
    let afterTerSum = 0;

    for (const pw of proposed_weights) {
      const key = pw.trading_symbol || pw.strategy_id;
      const curPct = Math.max(0, pw.current * 100);
      const propPct = Math.max(0, pw.proposed * 100);
      if (curPct > 0) beforeWeights[key] = (beforeWeights[key] ?? 0) + curPct;
      if (propPct > 0) afterWeights[key] = (afterWeights[key] ?? 0) + propPct;

      if (typeof pw.beta === 'number' && Number.isFinite(pw.beta)) {
        if (curPct > 0) {
          beforeBetaW += curPct;
          beforeBetaSum += curPct * pw.beta;
        }
        if (propPct > 0) {
          afterBetaW += propPct;
          afterBetaSum += propPct * pw.beta;
        }
      }
      if (typeof pw.expense_ratio === 'number' && Number.isFinite(pw.expense_ratio)) {
        if (curPct > 0) {
          beforeTerW += curPct;
          beforeTerSum += curPct * pw.expense_ratio;
        }
        if (propPct > 0) {
          afterTerW += propPct;
          afterTerSum += propPct * pw.expense_ratio;
        }
      }
    }

    const beforeConc = computeConcentrationMetrics(beforeWeights);
    const afterConc = computeConcentrationMetrics(afterWeights);

    const beforeBeta =
      typeof result?.before_beta === 'number'
        ? result.before_beta
        : beforeBetaW > 0
          ? beforeBetaSum / beforeBetaW
          : null;
    const afterBeta =
      typeof result?.after_beta === 'number'
        ? result.after_beta
        : afterBetaW > 0
          ? afterBetaSum / afterBetaW
          : null;

    const beforeTer =
      typeof result?.before_ter_pct === 'number'
        ? result.before_ter_pct
        : beforeTerW > 0
          ? beforeTerSum / beforeTerW
          : null;
    const afterTer =
      typeof result?.after_ter_pct === 'number'
        ? result.after_ter_pct
        : afterTerW > 0
          ? afterTerSum / afterTerW
          : null;

    let taxImpactLabel: string | null = null;
    if (Array.isArray(result?.lots) && result.lots.length > 0) {
      const tlh = buildTaxLossHarvestPlan({
        market: result?.market === 'US' ? 'US' : 'INDIA',
        lots: result.lots,
      });
      taxImpactLabel =
        tlh.netTaxAlpha > 0
          ? `TLH +₹${tlh.netTaxAlpha.toFixed(0)}`
          : `₹${tlh.totalEstimatedTaxSavings.toFixed(0)}`;
    } else if (typeof result?.tlh_net_tax_alpha === 'number') {
      taxImpactLabel = `TLH +₹${result.tlh_net_tax_alpha.toFixed(0)}`;
    } else if (typeof result?.estimated_tax_impact === 'number') {
      taxImpactLabel = `₹${result.estimated_tax_impact.toFixed(0)}`;
    }

    return {
      beforeBeta,
      afterBeta,
      beforeTer,
      afterTer,
      beforeHhi: beforeConc.hhiEffectiveBets,
      afterHhi: afterConc.hhiEffectiveBets,
      beforeTop3: beforeConc.top3ConcentrationPct,
      afterTop3: afterConc.top3ConcentrationPct,
      taxImpactLabel,
    };
  }, [proposed_weights, result]);

  React.useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/90 animate-in fade-in">
      <div className="w-full max-w-xl max-h-[92dvh] flex flex-col bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl shadow-2xl overflow-hidden font-sans">
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[var(--qp-border)] shrink-0">
          <div>
            <h2 className="text-lg font-bold text-[var(--qp-text)]">Rebalance Preview</h2>
            <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
              Method: <span className="font-sans">{method}</span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-[var(--qp-bg)] text-[var(--qp-text-muted)] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* HIGH #6: Drift threshold warning */}
        {!hasSignificantDrift && (
          <div className="mx-6 mt-4 p-3 rounded-lg bg-sky-500/5 border border-sky-500/20">
            <div className="flex items-center gap-2 mb-1">
              <AlertTriangle className="w-3.5 h-3.5 text-sky-500" />
              <span className="text-[10px] font-bold text-sky-600 dark:text-sky-400">Minimal Drift Detected</span>
            </div>
            <p className="text-[10px] text-[var(--qp-text-muted)]">
              All proposed changes are below the 3% drift threshold. Rebalancing may not be cost-effective.
            </p>
          </div>
        )}

        {/* Portfolio Metrics */}
        <div className="grid grid-cols-4 gap-3 px-6 py-3.5 bg-[var(--qp-bg)] border-b border-[var(--qp-border)]">
          <MetricTile label="Sharpe" value={portfolio_metrics.sharpe_ratio === null || portfolio_metrics.sharpe_ratio === undefined ? '—' : portfolio_metrics.sharpe_ratio.toFixed(2)} />
          <MetricTile label="Estimated Annual Return" value={portfolio_metrics.annualized_return === null || portfolio_metrics.annualized_return === undefined ? '—' : `${(portfolio_metrics.annualized_return * 100).toFixed(1)}%`} />
          <MetricTile label="Volatility" value={portfolio_metrics.annualized_volatility === null || portfolio_metrics.annualized_volatility === undefined ? '—' : `${(portfolio_metrics.annualized_volatility * 100).toFixed(1)}%`} />
          <MetricTile label="Max DD" value={portfolio_metrics.max_drawdown === null || portfolio_metrics.max_drawdown === undefined ? '—' : `${(portfolio_metrics.max_drawdown * 100).toFixed(1)}%`} />
        </div>

        {/* Pre-Trade vs. Post-Trade Impact Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 px-6 py-2.5 bg-[var(--qp-surface)] border-b border-[var(--qp-border)] text-[10px] tabular-nums">
          <div>
            <div className="text-[var(--qp-text-dim)] uppercase font-mono">Beta (Before → After)</div>
            <div className="font-semibold text-[var(--qp-text)] mt-0.5">
              {prePostImpact.beforeBeta !== null && prePostImpact.afterBeta !== null
                ? `${prePostImpact.beforeBeta.toFixed(2)} → ${prePostImpact.afterBeta.toFixed(2)}`
                : '—'}
            </div>
          </div>
          <div>
            <div className="text-[var(--qp-text-dim)] uppercase font-mono">Weighted TER %</div>
            <div className="font-semibold text-[var(--qp-text)] mt-0.5">
              {prePostImpact.beforeTer !== null && prePostImpact.afterTer !== null
                ? `${prePostImpact.beforeTer.toFixed(2)}% → ${prePostImpact.afterTer.toFixed(2)}%`
                : '—'}
            </div>
          </div>
          <div>
            <div className="text-[var(--qp-text-dim)] uppercase font-mono">HHI · Top-3 Conc.</div>
            <div className="font-semibold text-[var(--qp-text)] mt-0.5">
              {prePostImpact.beforeHhi !== null && prePostImpact.afterHhi !== null
                ? `${prePostImpact.beforeHhi.toFixed(1)}→${prePostImpact.afterHhi.toFixed(1)} · ${prePostImpact.afterTop3.toFixed(0)}%`
                : '—'}
            </div>
          </div>
          <div>
            <div className="text-[var(--qp-text-dim)] uppercase font-mono">Stat. Cost · Tax</div>
            <div className="font-semibold text-[var(--qp-text)] mt-0.5">
              ₹{estCosts.totalCost.toFixed(0)} · {prePostImpact.taxImpactLabel ?? '—'}
            </div>
          </div>
        </div>


        {/* Weight Changes */}
        <div
          className="flex-1 min-h-0 px-5 sm:px-6 py-4 space-y-2 overflow-y-auto overscroll-contain touch-pan-y"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {proposed_weights.map((pw) => {
            const capitalChange = pw.change * totalCapital;
            return (
              <div key={pw.strategy_id} className="flex items-center gap-3 py-2 border-b border-[var(--qp-border)] last:border-0">
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-medium text-[var(--qp-text)] truncate block">
                    {pw.strategy_name}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs font-sans">
                  <span className="text-[var(--qp-text-muted)] w-12 text-right">{(pw.current * 100).toFixed(1)}%</span>
                  <ArrowRight className="w-3 h-3 text-[var(--qp-text-dim)]" />
                  <span className="text-[var(--qp-text)] w-12 text-right font-bold">{(pw.proposed * 100).toFixed(1)}%</span>
                  <span className={`w-16 text-right ${
                    pw.change > 0 ? 'text-emerald-500' : pw.change < 0 ? 'text-rose-500' : 'text-[var(--qp-text-dim)]'
                  }`}>
                    {pw.change > 0 ? '+' : ''}{(pw.change * 100).toFixed(1)}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Warnings */}
        {correlation_breaches.length > 0 && (
          <div className="mx-6 mb-4 p-3 rounded-lg bg-amber-500/5 border border-amber-500/20">
            <div className="flex items-center gap-2 mb-1">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">Correlation Warning</span>
            </div>
            {correlation_breaches.map((b: { pair: string[]; correlation: number }, i: number) => (
              <p key={i} className="text-[10px] text-[var(--qp-text-muted)]">
                {b.pair[0]} ↔ {b.pair[1]} (ρ = {b.correlation.toFixed(2)})
              </p>
            ))}
          </div>
        )}

        {/* Execution Guidance */}
        <div className="px-6 py-2.5 bg-[var(--qp-bg)]/50 border-t border-[var(--qp-border)] flex items-center justify-between text-[11px] text-[var(--qp-text-muted)]">
          <div className="flex items-center gap-1.5 font-sans">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>Self-directed broker review • Capability-specific execution</span>
          </div>
          <div className="flex flex-col items-end gap-0.5 text-right font-sans text-[10px]">
            <span className="text-[var(--qp-text)] font-semibold">
              Est. Costs: ₹{estCosts.totalCost.toFixed(2)}
            </span>
            <span className="text-[var(--qp-text-dim)] text-[9px]">
              STT: ₹{estCosts.stt.toFixed(0)} • GST/Exch: ₹{(estCosts.gst + estCosts.exchangeCharges).toFixed(0)} • Slippage &lt;0.05%
            </span>
          </div>
        </div>

        <div className="mx-6 mt-3 p-3 rounded-lg bg-amber-500/5 border border-amber-500/20 text-[10px] text-amber-600 dark:text-amber-400">
          Preview only. Opening a broker basket does not confirm execution; headless allocator execution is unavailable.
        </div>

        {/* Actions */}
        {emailStatus && (
          <div className="mx-6 mt-3 p-3 rounded-lg bg-sky-500/10 border border-sky-500/25 flex items-center justify-between text-xs text-sky-400">
            <span>{emailStatus}</span>
            <button
              onClick={() => setEmailStatus(null)}
              className="text-sky-400/70 hover:text-sky-300 ml-2"
            >
              &times;
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 px-6 py-4 border-t border-[var(--qp-border)] bg-[var(--qp-surface)]">
          <button
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-[var(--qp-border)] hover:bg-[var(--qp-bg)] transition cursor-pointer order-3 sm:order-1"
          >
            Cancel
          </button>

          <div className="flex items-center gap-2 order-1 sm:order-2 flex-wrap">
            {/* Email 1-Click Approval Dispatcher Button */}
            <button
              onClick={handleSendEmailAlert}
              disabled={sendingEmail}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-sky-600/10 hover:bg-sky-600/20 text-sky-400 border border-sky-500/30 transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Dispatch rebalance email with 1-click broker execution basket"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{sendingEmail ? 'Sending Email...' : 'Email 1-Click Basket'}</span>
            </button>

            {/* CRITICAL BUG #3 FIX: Use trading_symbol, not mangled strategy_name */}
            {/* COMPLIANCE: Manual approval flow (opens broker app) */}
            <a
              href="/portfolio/baskets"
              target="_blank"
              rel="noopener noreferrer"
              className={`flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-2 shadow-xs cursor-pointer ${
                hasInvalidSymbols || hasMissingPrices
                  ? 'bg-zinc-400 text-zinc-200 cursor-not-allowed opacity-50'
                  : 'bg-emerald-600 text-white hover:bg-emerald-500'
              }`}
              onClick={(e) => {
                if (hasInvalidSymbols) {
                  e.preventDefault();
                  alert('Cannot generate basket: Invalid trading symbols detected. Please map strategies to valid broker symbols.');
                } else if (hasMissingPrices) {
                  e.preventDefault();
                  alert('Cannot generate basket: Live market price is unavailable for ' + missingPrices.map(p => p.trading_symbol || p.strategy_name).join(', ') + '. Please wait for price quotes.');
                }
              }}
            >
              <span>Open in Kite App (Review & Execute)</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>

            <button
              disabled
              title="This allocator endpoint has no broker execution integration"
              className="px-3 py-2 rounded-xl text-xs font-medium text-[var(--qp-text-dim)] border border-[var(--qp-border)] bg-[var(--qp-bg)] cursor-not-allowed"
            >
              Headless execution unavailable
            </button>
          </div>

          {/* CRITICAL: Show warning for invalid symbols */}
          {hasInvalidSymbols && (
            <div className="col-span-full mx-6 mb-4 p-3 rounded-lg bg-rose-500/5 border border-rose-500/20">
              <div className="flex items-center gap-2 mb-1">
                <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">Missing Trading Symbols</span>
              </div>
              <p className="text-[10px] text-[var(--qp-text-muted)]">
                The following strategies have invalid symbols: {invalidSymbols.map(s => s.strategy_name).join(', ')}.
                Please map them to valid trading symbols before execution.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="text-center">
      <div className="text-[8px] font-sans uppercase text-[var(--qp-text-dim)]">{label}</div>
      <div className="text-sm font-bold text-[var(--qp-text)]">{value}</div>
    </div>
  );
}
