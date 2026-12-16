'use client';

import React, { useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  Trash2,
  Layers,
  Plus,
  Minus,
  Copy,
  Check,
  Mail,
  LineChart,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { triggerHaptic } from '@/lib/haptics';
import {
  computeConcentrationMetrics,
  type RiaPortfolioMetrics,
} from '@/lib/portfolio/ria-metrics';

export interface BasketHoldingItem {
  id: string;
  symbol: string;
  name: string;
  assetClass: string;
  instrumentType?: 'EQ' | 'ETF';
  price: number;
  ltp?: number | null;
  changePct?: number | null;
  weight: number; // 0 - 100
  expenseRatio?: number;
  peRatio?: number | null;
  beta?: number | null;
  sector?: string | null;
  fiftyTwoWeekHigh?: number | null;
  fiftyTwoWeekLow?: number | null;
  volatility?: number;
  cagr5y?: number;
  currency: 'INR' | 'USD';
  isUS?: boolean;
}

export interface PortfolioBuilderProps {
  holdings: BasketHoldingItem[];
  onHoldingsChange: (holdings: BasketHoldingItem[]) => void;
  className?: string;
  currencySymbol?: string;
}

function getEffectiveLtp(holding: BasketHoldingItem): number | null {
  if (typeof holding.ltp === 'number' && Number.isFinite(holding.ltp) && holding.ltp > 0) {
    return holding.ltp;
  }
  if (typeof holding.price === 'number' && Number.isFinite(holding.price) && holding.price > 0) {
    return holding.price;
  }
  return null;
}

export function PortfolioBuilder({
  holdings,
  onHoldingsChange,
  className,
  currencySymbol = '₹',
}: PortfolioBuilderProps) {
  const isUS = currencySymbol === '$';
  const locale = isUS ? 'en-US' : 'en-IN';
  const [totalCapital, setTotalCapital] = useState<number>(isUS ? 25000 : 500000);
  const [copiedKite, setCopiedKite] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState<string | null>(null);
  const [includeTlh, setIncludeTlh] = useState(false);
  const [previewingRebalance, setPreviewingRebalance] = useState(false);
  const [rebalancePreviewResult, setRebalancePreviewResult] = useState<{
    approvalUrl?: string;
    tlhSummary?: {
      eligibleCount: number;
      estimatedTaxSavings: number;
      netTaxBenefit: number;
      tierLocked?: boolean;
    };
  } | null>(null);
  const [runningBacktest, setRunningBacktest] = useState(false);
  const [backtestError, setBacktestError] = useState<string | null>(null);
  const [tearSheetTab, setTearSheetTab] = useState<'performance' | 'attribution'>('performance');
  const [backtestResult, setBacktestResult] = useState<{
    total_return_pct: number;
    annualized_return_pct: number;
    sharpe_zero_risk_free: number;
    max_drawdown_pct: number;
    curvePoints: number[];
    benchmarkSymbol: string;
    riskFreeRateUsed: number | null;
    riskFreeRateLabel: string | null;
    riaMetrics: RiaPortfolioMetrics | null;
  } | null>(null);

  const totalWeight = useMemo(
    () => holdings.reduce((sum, h) => sum + h.weight, 0),
    [holdings]
  );

  const isValid100 = Math.abs(totalWeight - 100) < 0.1;
  const underAllocated = totalWeight < 99.9;

  const liveHealth = useMemo(() => {
    const active = holdings.filter((h) => h.weight > 0);
    const weightsMap: Record<string, number> = {};
    for (const h of active) {
      weightsMap[h.symbol] = (weightsMap[h.symbol] ?? 0) + h.weight;
    }
    const { hhiEffectiveBets, top3ConcentrationPct } = computeConcentrationMetrics(weightsMap);

    // Weighted TER (only across holdings with valid expenseRatio)
    let terWeightSum = 0;
    let terWeighted = 0;
    let betaWeightSum = 0;
    let betaWeighted = 0;

    const splitBuckets = new Map<string, number>();
    const totalActiveW = active.reduce((s, h) => s + h.weight, 0);

    for (const h of active) {
      if (typeof h.expenseRatio === 'number' && Number.isFinite(h.expenseRatio) && h.expenseRatio >= 0) {
        terWeightSum += h.weight;
        terWeighted += h.weight * h.expenseRatio;
      }
      if (typeof h.beta === 'number' && Number.isFinite(h.beta)) {
        betaWeightSum += h.weight;
        betaWeighted += h.weight * h.beta;
      }
      const bucket = h.sector
        ? h.sector
        : h.assetClass === 'commodity'
          ? 'Commodity'
          : h.assetClass === 'liquid'
            ? 'Liquid'
            : h.instrumentType === 'ETF' || h.assetClass === 'etf'
              ? 'ETF'
              : 'Equity';
      splitBuckets.set(bucket, (splitBuckets.get(bucket) ?? 0) + h.weight);
    }

    const weightedTer = terWeightSum > 0 ? terWeighted / terWeightSum : null;
    const portfolioBeta = betaWeightSum > 0 ? betaWeighted / betaWeightSum : null;

    const split = [...splitBuckets.entries()]
      .map(([label, w]) => ({
        label,
        pct: totalActiveW > 0 ? (w / totalActiveW) * 100 : 0,
      }))
      .sort((a, b) => b.pct - a.pct);

    return {
      weightedTer,
      portfolioBeta,
      hhiEffectiveBets,
      top3ConcentrationPct,
      split,
    };
  }, [holdings]);

  const allocationSummary = useMemo(() => {
    let totalAllocated = 0;
    let totalTarget = 0;
    let hasMissingQuotes = false;

    for (const h of holdings) {
      const targetAlloc = totalCapital * (h.weight / 100);
      totalTarget += targetAlloc;
      const ltp = getEffectiveLtp(h);
      if (ltp !== null && ltp > 0) {
        const qty = Math.floor(targetAlloc / ltp);
        totalAllocated += qty * ltp;
      } else {
        hasMissingQuotes = true;
      }
    }

    const unallocatedCash = Math.max(0, totalCapital - totalAllocated);

    return {
      totalAllocated,
      totalTarget,
      unallocatedCash,
      hasMissingQuotes,
    };
  }, [holdings, totalCapital]);

  const handleUpdateWeight = useCallback(
    (id: string, newWeight: number) => {
      triggerHaptic('light');
      const clamped = Math.max(0, Math.min(100, Math.round(newWeight * 10) / 10));
      onHoldingsChange(
        holdings.map((h) => (h.id === id ? { ...h, weight: clamped } : h))
      );
    },
    [holdings, onHoldingsChange]
  );

  const handleRemove = useCallback(
    (id: string) => {
      triggerHaptic('medium');
      onHoldingsChange(holdings.filter((h) => h.id !== id));
    },
    [holdings, onHoldingsChange]
  );

  const handleEqualWeight = useCallback(() => {
    triggerHaptic('heavy');
    if (holdings.length === 0) return;
    const equal = Math.round((100 / holdings.length) * 10) / 10;
    const updated = holdings.map((h, i) => ({
      ...h,
      weight:
        i === holdings.length - 1
          ? Math.round((100 - equal * (holdings.length - 1)) * 10) / 10
          : equal,
    }));
    onHoldingsChange(updated);
  }, [holdings, onHoldingsChange]);

  const handleNormalize = useCallback(() => {
    triggerHaptic('heavy');
    if (holdings.length === 0 || totalWeight === 0) return;
    const scale = 100 / totalWeight;
    const updated = holdings.map((h) => ({
      ...h,
      weight: Math.round(h.weight * scale * 10) / 10,
    }));
    onHoldingsChange(updated);
  }, [holdings, totalWeight, onHoldingsChange]);

  const handleClear = useCallback(() => {
    triggerHaptic('medium');
    onHoldingsChange([]);
  }, [onHoldingsChange]);

  const hasActiveHoldings = useMemo(() => holdings.some((h) => h.weight > 0), [holdings]);

  const handleRun5YBacktest = async () => {
    if (!hasActiveHoldings || !isValid100 || runningBacktest) return;
    setRunningBacktest(true);
    setBacktestError(null);
    try {
      const res = await fetch('/api/portfolio/live-backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assets: holdings.map((h) => ({
            sym: h.symbol,
            name: h.name,
            weightPct: h.weight,
            category: h.assetClass,
          })),
          cadence: 'MONTHLY',
          driftTolerancePct: 5,
          cashReservePct: 0,
          initialCapital: totalCapital,
          lookbackRange: '5y',
          isUS,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setBacktestError(data.error || '5-year backtest unavailable.');
        setBacktestResult(null);
      } else {
        const rawCurve: any[] = data.equityCurve || data.equity_curve || [];
        const curvePoints = rawCurve
          .map((pt) => Number(pt.equity ?? pt.value ?? 0))
          .filter((n) => Number.isFinite(n) && n > 0);
        setBacktestResult({
          total_return_pct: Number(data.metrics?.total_return_pct ?? 0),
          annualized_return_pct: Number(data.metrics?.annualized_return_pct ?? 0),
          sharpe_zero_risk_free: Number(data.metrics?.sharpe_zero_risk_free ?? 0),
          max_drawdown_pct: Number(data.metrics?.max_drawdown_pct ?? 0),
          curvePoints,
          benchmarkSymbol: String(data.benchmark_symbol || (isUS ? 'SPY' : 'NIFTY 50')),
          riskFreeRateUsed:
            typeof data.risk_free_rate_used === 'number' ? data.risk_free_rate_used : null,
          riskFreeRateLabel:
            typeof data.risk_free_rate_label === 'string' ? data.risk_free_rate_label : null,
          riaMetrics: data.ria_metrics ?? null,
        });
      }
    } catch {
      setBacktestError('Network error running 5-year backtest.');
    } finally {
      setRunningBacktest(false);
    }
  };

  const handleCopyKiteLink = async () => {
    if (!hasActiveHoldings) return;
    try {
      const url = typeof window !== 'undefined' ? window.location.href : '/portfolio/baskets';
      const payload = holdings
        .filter((h) => h.weight > 0)
        .map((h) => `${h.symbol}:${h.weight.toFixed(1)}%`)
        .join(',');
      const shareText = `${url}?basket=${encodeURIComponent(payload)}&capital=${totalCapital}`;
      await navigator.clipboard?.writeText(shareText);
    } catch {
      // Clipboard fallback ignored
    }
    setCopiedKite(true);
    triggerHaptic('light');
    setTimeout(() => setCopiedKite(false), 2000);
  };

  const handleEmailBasket = async () => {
    if (holdings.length === 0 || !isValid100) return;
    setSendingEmail(true);
    setEmailStatus(null);
    try {
      const slotsPayload = holdings.map((h) => ({
        symbol: h.symbol,
        name: h.name,
        currentWeightPct: 0,
        targetWeightPct: h.weight,
        price: getEffectiveLtp(h) ?? 0,
      }));

      const res = await fetch('/api/rebalance/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          portfolioName: 'NSE Equity & ETF Basket',
          totalCapital,
          slots: slotsPayload,
          broker: 'ZERODHA',
          triggerReason: 'MANUAL_DISPATCH',
          triggerDescription:
            'Your NSE equity & ETF basket is ready for 1-click execution in your connected broker.',
          isUS,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setEmailStatus('Dispatched. Check your inbox for the 1-click broker execution link.');
        setTimeout(() => setEmailStatus(null), 6000);
      } else {
        setEmailStatus(`Error: ${data.error || 'Failed to dispatch'}`);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      setEmailStatus(`Failed: ${message}`);
    } finally {
      setSendingEmail(false);
    }
  };

  const handlePreviewRebalance = async () => {
    if (holdings.length === 0 || !isValid100) return;
    setPreviewingRebalance(true);
    setEmailStatus(null);
    setRebalancePreviewResult(null);
    try {
      const slotsPayload = holdings.map((h) => ({
        symbol: h.symbol,
        name: h.name,
        currentWeightPct: 0,
        targetWeightPct: h.weight,
        price: getEffectiveLtp(h) ?? 0,
      }));
      const res = await fetch('/api/rebalance/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          portfolioName: isUS ? 'US Equity & ETF Basket' : 'NSE Equity & ETF Basket',
          totalCapital,
          slots: slotsPayload,
          broker: isUS ? 'ALPACA' : 'ZERODHA',
          isUS,
          includeTlh,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEmailStatus(`Error: ${data.error || 'Failed to preview rebalance'}`);
        return;
      }
      setRebalancePreviewResult({
        approvalUrl: data.approvalUrl,
        tlhSummary: data.tlhPlan
          ? {
              eligibleCount: data.tlhPlan.summary?.eligibleCount ?? 0,
              estimatedTaxSavings: data.tlhPlan.summary?.estimatedTaxSavings ?? 0,
              netTaxBenefit: data.tlhPlan.summary?.netTaxBenefit ?? 0,
              tierLocked: Boolean(data.tlhPlan.tierLocked),
            }
          : undefined,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      setEmailStatus(`Failed: ${message}`);
    } finally {
      setPreviewingRebalance(false);
    }
  };

  const capitalPresets = isUS ? [10000, 25000, 50000] : [100000, 500000, 1000000];

  return (
    <div className={cn('space-y-3 font-sans select-none', className)}>
      <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] divide-y divide-[var(--qp-border)] overflow-hidden">
        {/* ── Panel Header + Weight Actions ── */}
        <div className="px-3.5 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-sm font-semibold text-[var(--qp-text)] tracking-tight whitespace-nowrap">
              Active Basket
            </h2>
            <span className="text-[11px] font-sans tabular-nums px-1.5 py-0.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)]">
              {holdings.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleEqualWeight}
              disabled={holdings.length === 0}
              className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:border-[var(--qp-border-hover)] text-[11px] font-medium text-[var(--qp-text)] transition-all active:scale-[0.97] cursor-pointer disabled:opacity-40 whitespace-nowrap"
              title="Equally divide 100% across holdings"
            >
              Equal Weight
            </button>
            <button
              type="button"
              onClick={handleNormalize}
              disabled={holdings.length === 0 || isValid100 || totalWeight === 0}
              className={`min-h-[32px] px-2.5 py-1 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:border-[var(--qp-border-hover)] text-[11px] font-medium transition-all active:scale-[0.97] cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                holdings.length > 0 && !isValid100 && totalWeight > 0
                  ? 'text-[var(--qp-accent)]'
                  : 'text-[var(--qp-text-muted)]'
              }`}
              title="Scale weights proportionally to 100%"
            >
              Normalize
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={holdings.length === 0}
              className="px-2 py-1 rounded border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:border-[var(--qp-border-hover)] text-[11px] font-medium text-[var(--qp-text-muted)] hover:text-rose-500 transition-colors cursor-pointer disabled:opacity-40"
              title="Clear basket"
            >
              Clear
            </button>
          </div>
        </div>

        {/* ── Summary Strip: Total Weight, Holdings Count, Investment Capital ── */}
        <div className="grid grid-cols-3 divide-x divide-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/50">
          <div className="px-3.5 py-2.5">
            <div className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)]">
              Total Weight
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span
                className={cn(
                  'text-sm font-sans font-semibold tabular-nums',
                  holdings.length === 0
                    ? 'text-[var(--qp-text-muted)]'
                    : isValid100
                      ? 'text-emerald-500'
                      : 'text-amber-500'
                )}
              >
                {totalWeight.toFixed(1)}%
              </span>
              {holdings.length > 0 && !isValid100 && (
                <span className="text-[10px] font-sans text-[var(--qp-text-dim)] tabular-nums">
                  {underAllocated
                    ? `(+${(100 - totalWeight).toFixed(0)}%)`
                    : `(-${(totalWeight - 100).toFixed(0)}%)`}
                </span>
              )}
            </div>
          </div>

          <div className="px-3.5 py-2.5">
            <div className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)]">
              Holdings
            </div>
            <div className="text-sm font-sans font-semibold tabular-nums text-[var(--qp-text)] mt-0.5">
              {holdings.length}
            </div>
          </div>

          <div className="px-3.5 py-2.5">
            <label
              htmlFor="basket-capital-input"
              className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] block"
            >
              Capital ({currencySymbol})
            </label>
            <input
              id="basket-capital-input"
              type="number"
              min={1000}
              step={isUS ? 1000 : 10000}
              value={totalCapital}
              onChange={(e) => setTotalCapital(Math.max(0, Number(e.target.value) || 0))}
              className="w-full mt-0.5 bg-transparent text-sm font-sans font-semibold tabular-nums text-[var(--qp-text)] focus:outline-none border-b border-transparent focus:border-[var(--qp-border-hover)]"
            />
          </div>
        </div>

        {/* ── Investment Capital Chips ── */}
        <div className="px-4 py-2 flex items-center justify-between gap-2 bg-[var(--qp-surface)]">
          <span className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)]">
            Investment Capital
          </span>
          <div className="flex items-center gap-1.5">
            {capitalPresets.map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setTotalCapital(val);
                }}
                className={cn(
                  'px-2 py-0.5 rounded text-[11px] font-sans tabular-nums transition-colors cursor-pointer border',
                  totalCapital === val
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] border-[var(--qp-text)] font-medium'
                    : 'bg-transparent text-[var(--qp-text-muted)] border-[var(--qp-border)] hover:text-[var(--qp-text)] hover:border-[var(--qp-border-hover)]'
                )}
              >
                {currencySymbol}
                {isUS ? `${val / 1000}k` : `${val / 100000}L`}
              </button>
            ))}
          </div>
        </div>

        {/* ── Empty State or Holding Rows ── */}
        {holdings.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2">
            <Layers className="w-6 h-6 mx-auto text-[var(--qp-text-dim)] opacity-60" />
            <p className="text-xs text-[var(--qp-text-muted)] max-w-[30ch] mx-auto leading-relaxed">
              Your basket is empty. Add equities or ETFs from the {isUS ? 'US' : 'NSE'} list on the left.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--qp-border)]">
            {holdings.map((holding) => {
              const targetAlloc = totalCapital * (holding.weight / 100);
              const ltp = getEffectiveLtp(holding);
              const qty = ltp !== null && ltp > 0 ? Math.floor(targetAlloc / ltp) : null;
              const actualAllocated = qty !== null && ltp !== null ? qty * ltp : null;
              const typeLabel =
                holding.instrumentType ?? (holding.assetClass === 'etf' ? 'ETF' : 'EQ');
              const riskContrib =
                backtestResult?.riaMetrics?.riskContributionBySymbol?.[holding.symbol] ?? null;
              const w52Low = holding.fiftyTwoWeekLow ?? null;
              const w52High = holding.fiftyTwoWeekHigh ?? null;
              const w52Pos =
                w52Low !== null &&
                w52High !== null &&
                w52High > w52Low &&
                ltp !== null
                  ? Math.max(0, Math.min(100, ((ltp - w52Low) / (w52High - w52Low)) * 100))
                  : null;
              const metaMetric =
                typeLabel === 'ETF'
                  ? typeof holding.expenseRatio === 'number'
                    ? `TER ${holding.expenseRatio.toFixed(2)}%`
                    : null
                  : typeof holding.peRatio === 'number'
                    ? `P/E ${holding.peRatio.toFixed(1)}x`
                    : null;

              return (
                <div
                  key={holding.id}
                  className="px-4 py-3 space-y-2 hover:bg-[var(--qp-surface-hover)] transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-sans font-semibold text-xs text-[var(--qp-text)] tracking-tight">
                          {holding.symbol}
                        </span>
                        <span className="text-[10px] font-sans px-1 py-0.2 rounded border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text-dim)] uppercase">
                          {typeLabel}
                        </span>
                        {riskContrib !== null && (
                          <span
                            className="text-[10px] font-sans tabular-nums px-1.5 py-0.2 rounded border border-[var(--qp-accent-border)] bg-[var(--qp-accent-bg)] text-[var(--qp-accent)]"
                            title="Marginal contribution to total portfolio variance"
                          >
                            Risk {riskContrib.toFixed(1)}%
                          </span>
                        )}
                      </div>
                      <div
                        className="text-[11px] text-[var(--qp-text-dim)] truncate"
                        title={holding.name}
                      >
                        {holding.name}
                      </div>
                      {(metaMetric || w52Pos !== null) && (
                        <div className="flex items-center gap-2 mt-0.5 text-[10px] tabular-nums text-[var(--qp-text-dim)]">
                          {metaMetric && <span>{metaMetric}</span>}
                          {w52Pos !== null && <span>52W Pos {Math.round(w52Pos)}%</span>}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <div className="text-right">
                        <div className="font-sans text-xs font-medium tabular-nums text-[var(--qp-text)]">
                          {qty !== null && actualAllocated !== null ? (
                            <>
                              {qty} Qty · {currencySymbol}
                              {actualAllocated.toLocaleString(locale, {
                                maximumFractionDigits: 0,
                              })}
                            </>
                          ) : (
                            <>
                              — Qty · {currencySymbol}
                              {Math.round(targetAlloc).toLocaleString(locale)}
                            </>
                          )}
                        </div>
                        <div className="text-[10px] font-sans tabular-nums text-[var(--qp-text-dim)]">
                          {ltp !== null
                            ? `@ ${currencySymbol}${ltp.toLocaleString(locale, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}`
                            : '@ — (Quote unavailable)'}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemove(holding.id)}
                        className="p-1 rounded text-[var(--qp-text-dim)] hover:text-rose-500 transition-colors cursor-pointer"
                        title={`Remove ${holding.symbol}`}
                        aria-label={`Remove ${holding.symbol}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Flat Weight Slider + Stepper + Input */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleUpdateWeight(holding.id, holding.weight - 5)}
                      className="p-1 rounded border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition-colors cursor-pointer"
                      title="-5%"
                      aria-label={`Decrease ${holding.symbol} weight`}
                    >
                      <Minus className="w-3 h-3" />
                    </button>

                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value={holding.weight}
                      onChange={(e) => handleUpdateWeight(holding.id, Number(e.target.value))}
                      className="flex-1 h-1 bg-[var(--qp-border)] rounded-lg appearance-none cursor-pointer accent-[var(--qp-accent)]"
                      aria-label={`${holding.symbol} weight slider`}
                    />

                    <button
                      type="button"
                      onClick={() => handleUpdateWeight(holding.id, holding.weight + 5)}
                      className="p-1 rounded border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition-colors cursor-pointer"
                      title="+5%"
                      aria-label={`Increase ${holding.symbol} weight`}
                    >
                      <Plus className="w-3 h-3" />
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={holding.weight}
                        onChange={(e) => handleUpdateWeight(holding.id, Number(e.target.value))}
                        className="w-14 px-1.5 py-0.5 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] font-sans font-medium text-xs text-right tabular-nums text-[var(--qp-text)] focus:outline-none focus:border-[var(--qp-border-hover)]"
                        aria-label={`${holding.symbol} weight percentage`}
                      />
                      <span className="text-[11px] font-sans text-[var(--qp-text-dim)]">%</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── Instant Live Health Strip (updates on weight changes) ── */}
        {holdings.length > 0 && (
          <div className="px-4 py-2.5 bg-[var(--qp-bg-secondary)]/20 space-y-2">
            <div className="grid grid-cols-4 gap-2 text-xs">
              <div>
                <div className="text-[10px] text-[var(--qp-text-dim)]">Weighted TER</div>
                <div className="font-semibold tabular-nums text-[var(--qp-text)] mt-0.5">
                  {liveHealth.weightedTer !== null ? `${liveHealth.weightedTer.toFixed(2)}%` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--qp-text-dim)]">Portfolio Beta</div>
                <div className="font-semibold tabular-nums text-[var(--qp-text)] mt-0.5">
                  {liveHealth.portfolioBeta !== null ? liveHealth.portfolioBeta.toFixed(2) : '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--qp-text-dim)]">Eff. Bets (HHI)</div>
                <div className="font-semibold tabular-nums text-[var(--qp-text)] mt-0.5">
                  {liveHealth.hhiEffectiveBets !== null ? liveHealth.hhiEffectiveBets.toFixed(2) : '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--qp-text-dim)]">Top-3 Conc.</div>
                <div className="font-semibold tabular-nums text-[var(--qp-text)] mt-0.5">
                  {liveHealth.top3ConcentrationPct.toFixed(1)}%
                </div>
              </div>
            </div>

            {liveHealth.split.length > 0 && (
              <div className="space-y-1">
                <div className="flex h-1.5 w-full rounded-full overflow-hidden bg-[var(--qp-border)]">
                  {liveHealth.split.map((item, idx) => {
                    const palette = [
                      'bg-[var(--qp-accent)]',
                      'bg-emerald-500',
                      'bg-amber-500',
                      'bg-sky-500',
                      'bg-zinc-400',
                    ];
                    return (
                      <div
                        key={item.label}
                        className={palette[idx % palette.length]}
                        style={{ width: `${item.pct}%` }}
                        title={`${item.label}: ${item.pct.toFixed(1)}%`}
                      />
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-[var(--qp-text-dim)] tabular-nums">
                  {liveHealth.split.slice(0, 4).map((item, idx) => {
                    const dotPalette = [
                      'bg-[var(--qp-accent)]',
                      'bg-emerald-500',
                      'bg-amber-500',
                      'bg-sky-500',
                      'bg-zinc-400',
                    ];
                    return (
                      <span key={item.label} className="inline-flex items-center gap-1">
                        <span className={`w-1.5 h-1.5 rounded-full ${dotPalette[idx % dotPalette.length]}`} />
                        <span>
                          {item.label} {item.pct.toFixed(0)}%
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Real Broker Capital Summary ── */}
        {holdings.length > 0 && (
          <div className="px-4 py-3 bg-[var(--qp-bg-secondary)]/30">
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <div className="text-[10px] font-sans text-[var(--qp-text-dim)]">Capital</div>
                <div className="font-sans font-semibold tabular-nums text-[var(--qp-text)] mt-0.5">
                  {currencySymbol}
                  {totalCapital.toLocaleString(locale, { maximumFractionDigits: 0 })}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-sans text-[var(--qp-text-dim)]">Allocated</div>
                <div className="font-sans font-semibold tabular-nums text-[var(--qp-text)] mt-0.5">
                  {currencySymbol}
                  {allocationSummary.totalAllocated.toLocaleString(locale, {
                    maximumFractionDigits: 0,
                  })}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-sans text-[var(--qp-text-dim)]">
                  Unallocated Cash
                </div>
                <div className="font-sans font-semibold tabular-nums text-[var(--qp-text-muted)] mt-0.5">
                  {currencySymbol}
                  {allocationSummary.unallocatedCash.toLocaleString(locale, {
                    maximumFractionDigits: 0,
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Broker Handoff Action Bar ── */}
        {holdings.length > 0 && (
          <div className="px-4 py-3 space-y-2.5 bg-[var(--qp-surface)]">
            {emailStatus && (
              <div className="px-3 py-1.5 rounded border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] flex items-center justify-between text-xs text-[var(--qp-text-muted)]">
                <span>{emailStatus}</span>
                <button
                  type="button"
                  onClick={() => setEmailStatus(null)}
                  className="text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] ml-2 cursor-pointer"
                >
                  ×
                </button>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-[var(--qp-text-muted)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeTlh}
                onChange={(e) => setIncludeTlh(e.target.checked)}
                className="rounded border-[var(--qp-border)] accent-[var(--qp-accent)] cursor-pointer"
              />
              <span>Include Tax-Loss Harvesting</span>
            </label>

            {rebalancePreviewResult && (
              <div className="px-3 py-2 rounded border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-[var(--qp-text-muted)]">
                  {rebalancePreviewResult.tlhSummary ? (
                    <span>
                      TLH Scan: {rebalancePreviewResult.tlhSummary.eligibleCount} candidate(s), Est. Savings{' '}
                      {currencySymbol}
                      {rebalancePreviewResult.tlhSummary.estimatedTaxSavings.toLocaleString(locale, {
                        maximumFractionDigits: 2,
                      })}
                      {rebalancePreviewResult.tlhSummary.tierLocked ? ' (Pro required for paired legs)' : ''}
                    </span>
                  ) : (
                    <span>Rebalance staged for review.</span>
                  )}
                </div>
                {rebalancePreviewResult.approvalUrl && (
                  <Link
                    href={rebalancePreviewResult.approvalUrl}
                    className="font-semibold text-[var(--qp-accent)] hover:underline"
                  >
                    Open 2FA Approval
                  </Link>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleEmailBasket}
                  disabled={!hasActiveHoldings || !isValid100 || sendingEmail}
                  className="px-2.5 py-1.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:border-[var(--qp-border-hover)] text-xs font-medium text-[var(--qp-text)] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  title="Email basket with 1-click Kite approval"
                >
                  <Mail className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                  <span>{sendingEmail ? 'Sending...' : 'Email'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleRun5YBacktest}
                  disabled={!hasActiveHoldings || !isValid100 || runningBacktest}
                  className="px-2.5 py-1.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:border-[var(--qp-border-hover)] text-xs font-medium text-[var(--qp-text)] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  title="Run 5-year historical OHLCV backtest"
                >
                  <LineChart className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                  <span>{runningBacktest ? 'Running 5Y...' : '5Y Backtest'}</span>
                </button>

                <button
                  type="button"
                  onClick={handlePreviewRebalance}
                  disabled={!hasActiveHoldings || !isValid100 || previewingRebalance}
                  className="px-2.5 py-1.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:border-[var(--qp-border-hover)] text-xs font-medium text-[var(--qp-text)] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  title="Preview rebalance orders and optional Tax-Loss Harvesting"
                >
                  <span>{previewingRebalance ? 'Previewing...' : 'Preview'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyKiteLink}
                  disabled={!hasActiveHoldings}
                  className="px-2.5 py-1.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:border-[var(--qp-border-hover)] text-xs font-medium text-[var(--qp-text)] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  {copiedKite ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                  )}
                  <span>{copiedKite ? 'Copied' : 'Copy Link'}</span>
                </button>
              </div>

              <Link
                href="/portfolio/baskets"
                className="px-3.5 py-1.5 rounded bg-[var(--qp-accent)] text-white text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                Kite Handoff
              </Link>
            </div>

            {backtestError && (
              <div className="px-3 py-2 rounded border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-xs text-[var(--qp-text-muted)]">
                {backtestError}
              </div>
            )}

            {backtestResult && (
              <div className="p-3 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--qp-text-dim)]">
                    RIA Tear-Sheet · vs {backtestResult.benchmarkSymbol}
                    {backtestResult.riskFreeRateUsed !== null
                      ? ` · Rf ${backtestResult.riskFreeRateUsed.toFixed(2)}%`
                      : ''}
                  </div>
                  <div className="inline-flex p-0.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)]">
                    <button
                      type="button"
                      onClick={() => setTearSheetTab('performance')}
                      className={cn(
                        'px-2 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer',
                        tearSheetTab === 'performance'
                          ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                          : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                      )}
                    >
                      Performance
                    </button>
                    <button
                      type="button"
                      onClick={() => setTearSheetTab('attribution')}
                      className={cn(
                        'px-2 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer',
                        tearSheetTab === 'attribution'
                          ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]'
                          : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                      )}
                    >
                      RIA Risk &amp; Attribution
                    </button>
                  </div>
                </div>

                {tearSheetTab === 'performance' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <div className="text-[10px] text-[var(--qp-text-dim)]">CAGR</div>
                        <div className="font-semibold tabular-nums text-[var(--qp-text)]">
                          {backtestResult.riaMetrics?.cagr !== null &&
                          backtestResult.riaMetrics?.cagr !== undefined
                            ? `${backtestResult.riaMetrics.cagr.toFixed(1)}%`
                            : `${backtestResult.annualized_return_pct.toFixed(1)}%`}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--qp-text-dim)]">Volatility</div>
                        <div className="font-semibold tabular-nums text-[var(--qp-text)]">
                          {backtestResult.riaMetrics?.annualizedVolatility !== null &&
                          backtestResult.riaMetrics?.annualizedVolatility !== undefined
                            ? `${backtestResult.riaMetrics.annualizedVolatility.toFixed(1)}%`
                            : '—'}
                        </div>
                      </div>
                      <div>
                        <div
                          className="text-[10px] text-[var(--qp-text-dim)]"
                          title={backtestResult.riskFreeRateLabel || 'Risk-free rate adjusted'}
                        >
                          Sharpe (Rf-adj)
                        </div>
                        <div className="font-semibold tabular-nums text-[var(--qp-text)]">
                          {backtestResult.riaMetrics?.sharpe !== null &&
                          backtestResult.riaMetrics?.sharpe !== undefined
                            ? backtestResult.riaMetrics.sharpe.toFixed(2)
                            : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--qp-text-dim)]">Sortino</div>
                        <div className="font-semibold tabular-nums text-[var(--qp-text)]">
                          {backtestResult.riaMetrics?.sortino !== null &&
                          backtestResult.riaMetrics?.sortino !== undefined
                            ? backtestResult.riaMetrics.sortino.toFixed(2)
                            : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--qp-text-dim)]">Calmar</div>
                        <div className="font-semibold tabular-nums text-[var(--qp-text)]">
                          {backtestResult.riaMetrics?.calmar !== null &&
                          backtestResult.riaMetrics?.calmar !== undefined
                            ? backtestResult.riaMetrics.calmar.toFixed(2)
                            : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--qp-text-dim)]">Max DD &amp; Rec.</div>
                        <div className="font-semibold tabular-nums text-[var(--qp-text)]">
                          -{Math.abs(
                            backtestResult.riaMetrics?.maxDrawdown ??
                              backtestResult.max_drawdown_pct
                          ).toFixed(1)}%
                          {backtestResult.riaMetrics?.recoveryDays !== null &&
                          backtestResult.riaMetrics?.recoveryDays !== undefined
                            ? ` · ${backtestResult.riaMetrics.recoveryDays}d`
                            : ' · Unrec.'}
                        </div>
                      </div>
                    </div>

                    {/* Equity Curve vs Benchmark + Underwater Drawdown */}
                    {backtestResult.curvePoints.length >= 2 && (() => {
                      const portPts = backtestResult.curvePoints;
                      const benchPts = backtestResult.riaMetrics?.benchmarkCurve || [];
                      const ddSeries = backtestResult.riaMetrics?.drawdownSeries || [];
                      const allVals = [...portPts, ...benchPts];
                      const minV = Math.min(...allVals);
                      const maxV = Math.max(...allVals);
                      const span = Math.max(1e-6, maxV - minV);
                      const w = 320;
                      const h = 76;

                      const toPath = (pts: number[]) =>
                        pts
                          .map((v, i) => {
                            const x = (i / Math.max(1, pts.length - 1)) * w;
                            const y = h - ((v - minV) / span) * (h - 8) - 4;
                            return `${x.toFixed(1)},${y.toFixed(1)}`;
                          })
                          .join(' ');

                      const minDd = ddSeries.length > 0
                        ? Math.min(...ddSeries.map((d) => d.drawdownPct), -1)
                        : -10;
                      const ddH = 38;
                      const ddPath = ddSeries
                        .map((d, i) => {
                          const x = (i / Math.max(1, ddSeries.length - 1)) * w;
                          const y = (Math.abs(d.drawdownPct) / Math.max(1, Math.abs(minDd))) * (ddH - 4);
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(' ');

                      return (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] text-[var(--qp-text-dim)]">
                            <div className="flex items-center gap-3">
                              <span className="inline-flex items-center gap-1">
                                <span className="w-2 h-0.5 bg-[var(--qp-accent)] inline-block" />
                                Portfolio
                              </span>
                              {benchPts.length >= 2 && (
                                <span className="inline-flex items-center gap-1">
                                  <span className="w-2 h-0.5 bg-[var(--qp-text-dim)] inline-block" />
                                  {backtestResult.benchmarkSymbol}
                                </span>
                              )}
                            </div>
                            <span>{portPts.length} sessions</span>
                          </div>
                          <svg
                            viewBox={`0 0 ${w} ${h}`}
                            className="w-full h-20 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)]"
                            preserveAspectRatio="none"
                          >
                            {benchPts.length >= 2 && (
                              <polyline
                                fill="none"
                                stroke="var(--qp-text-dim)"
                                strokeWidth="1.2"
                                strokeDasharray="3,2"
                                points={toPath(benchPts)}
                              />
                            )}
                            <polyline
                              fill="none"
                              stroke="var(--qp-accent)"
                              strokeWidth="1.6"
                              points={toPath(portPts)}
                            />
                          </svg>
                          {ddSeries.length >= 2 && (
                            <svg
                              viewBox={`0 0 ${w} ${ddH}`}
                              className="w-full h-10 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)]"
                              preserveAspectRatio="none"
                              aria-label="Underwater drawdown chart"
                            >
                              <polyline
                                fill="none"
                                stroke="#f43f5e"
                                strokeWidth="1.2"
                                points={ddPath}
                              />
                            </svg>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {tearSheetTab === 'attribution' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <div className="text-[10px] text-[var(--qp-text-dim)]">Alpha (Ann.)</div>
                        <div className="font-semibold tabular-nums text-[var(--qp-text)]">
                          {backtestResult.riaMetrics?.alpha !== null &&
                          backtestResult.riaMetrics?.alpha !== undefined
                            ? `${backtestResult.riaMetrics.alpha >= 0 ? '+' : ''}${backtestResult.riaMetrics.alpha.toFixed(2)}%`
                            : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--qp-text-dim)]">Beta</div>
                        <div className="font-semibold tabular-nums text-[var(--qp-text)]">
                          {backtestResult.riaMetrics?.beta !== null &&
                          backtestResult.riaMetrics?.beta !== undefined
                            ? backtestResult.riaMetrics.beta.toFixed(2)
                            : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--qp-text-dim)]">Up / Down Cap.</div>
                        <div className="font-semibold tabular-nums text-[var(--qp-text)]">
                          {backtestResult.riaMetrics?.upCapture !== null &&
                          backtestResult.riaMetrics?.upCapture !== undefined &&
                          backtestResult.riaMetrics?.downCapture !== null &&
                          backtestResult.riaMetrics?.downCapture !== undefined
                            ? `${backtestResult.riaMetrics.upCapture.toFixed(0)}% / ${backtestResult.riaMetrics.downCapture.toFixed(0)}%`
                            : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--qp-text-dim)]">Tracking Error</div>
                        <div className="font-semibold tabular-nums text-[var(--qp-text)]">
                          {backtestResult.riaMetrics?.trackingError !== null &&
                          backtestResult.riaMetrics?.trackingError !== undefined
                            ? `${backtestResult.riaMetrics.trackingError.toFixed(2)}%`
                            : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--qp-text-dim)]">R²</div>
                        <div className="font-semibold tabular-nums text-[var(--qp-text)]">
                          {backtestResult.riaMetrics?.rSquared !== null &&
                          backtestResult.riaMetrics?.rSquared !== undefined
                            ? backtestResult.riaMetrics.rSquared.toFixed(2)
                            : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--qp-text-dim)]">95% CVaR (Daily)</div>
                        <div className="font-semibold tabular-nums text-[var(--qp-text)]">
                          {backtestResult.riaMetrics?.cvar95 !== null &&
                          backtestResult.riaMetrics?.cvar95 !== undefined
                            ? `-${backtestResult.riaMetrics.cvar95.toFixed(2)}%`
                            : '—'}
                        </div>
                      </div>
                    </div>

                    {/* Risk Contribution Breakdown */}
                    {backtestResult.riaMetrics?.riskContributionBySymbol && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-medium text-[var(--qp-text-dim)]">
                          Weight vs. Risk Contribution
                        </div>
                        <div className="space-y-1">
                          {holdings
                            .filter((h) => h.weight > 0)
                            .map((h) => {
                              const rc =
                                backtestResult.riaMetrics?.riskContributionBySymbol?.[h.symbol] ??
                                null;
                              return (
                                <div key={h.symbol} className="flex items-center gap-2 text-[10px] tabular-nums">
                                  <span className="w-20 truncate font-medium text-[var(--qp-text)]">
                                    {h.symbol}
                                  </span>
                                  <div className="flex-1 h-1.5 rounded-full bg-[var(--qp-border)] overflow-hidden">
                                    <div
                                      className="h-full bg-[var(--qp-accent)]"
                                      style={{ width: `${Math.max(0, Math.min(100, rc ?? h.weight))}%` }}
                                    />
                                  </div>
                                  <span className="w-24 text-right text-[var(--qp-text-muted)]">
                                    {h.weight.toFixed(0)}% W · {rc !== null ? `${rc.toFixed(1)}% R` : '—'}
                                  </span>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    )}

                    {/* Correlation Matrix (flagging pairs > 0.80) */}
                    {backtestResult.riaMetrics?.correlationMatrix &&
                      backtestResult.riaMetrics.correlationMatrix.symbols.length >= 2 && (
                        <div className="space-y-1 overflow-x-auto">
                          <div className="text-[10px] font-medium text-[var(--qp-text-dim)]">
                            Pairwise Correlation (pairs &gt; 0.80 flagged)
                          </div>
                          <table className="w-full text-[10px] tabular-nums border-collapse">
                            <thead>
                              <tr>
                                <th className="py-1 pr-2 text-left text-[var(--qp-text-dim)] font-normal" />
                                {backtestResult.riaMetrics.correlationMatrix.symbols.map((s) => (
                                  <th key={s} className="py-1 px-1 text-right text-[var(--qp-text-dim)] font-medium">
                                    {s.slice(0, 6)}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {backtestResult.riaMetrics.correlationMatrix.symbols.map((rowSym, i) => (
                                <tr key={rowSym} className="border-t border-[var(--qp-border)]/60">
                                  <td className="py-1 pr-2 font-medium text-[var(--qp-text)]">
                                    {rowSym.slice(0, 8)}
                                  </td>
                                  {backtestResult.riaMetrics!.correlationMatrix.matrix[i].map((val, j) => {
                                    const isHighOffDiag = i !== j && val !== null && val > 0.8;
                                    return (
                                      <td
                                        key={`${rowSym}-${j}`}
                                        className={cn(
                                          'py-1 px-1 text-right',
                                          isHighOffDiag
                                            ? 'text-amber-600 font-semibold bg-amber-500/10'
                                            : 'text-[var(--qp-text-muted)]'
                                        )}
                                      >
                                        {val !== null ? val.toFixed(2) : '—'}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <p className="text-[11px] text-[var(--qp-text-dim)] leading-relaxed px-1">
        Self-directed NSE equity &amp; ETF basket using live NSE quotes where available. Confirm quantities and order prices in your connected broker before execution.
      </p>
    </div>
  );
}

export default PortfolioBuilder;
