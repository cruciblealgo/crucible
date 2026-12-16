'use client';

import React, { useState } from 'react';
import {
  TrendingUp,
  TrendingDown,
  ShieldAlert,
  Percent,
  Receipt,
  ChevronUp,
  Info,
  ArrowRight,
  ShieldCheck,
  X,
} from 'lucide-react';

export interface RealityScorecardProps {
  netProfitPostTax?: number; // In INR or USD
  periodLabel?: string; // e.g. "across 3 years"
  worstMonthLoss?: number; // e.g. -18500
  worstMonthDate?: string; // e.g. "July 2024"
  maxDrawdownPct?: number; // e.g. 11.2%
  winRatePct?: number; // e.g. 58%
  totalTrades?: number; // e.g. 312
  winningTrades?: number;
  losingTrades?: number;
  monthlyFeesAndTax?: number; // e.g. 1200
  currency?: string; // "₹" or "$"
  onOpenInstitutionalTearsheet?: () => void;
  children?: React.ReactNode; // Optional expanded institutional view
}

export function RealityScorecard({
  netProfitPostTax = 142000,
  periodLabel = 'across 3 years',
  worstMonthLoss = -18500,
  worstMonthDate = 'July 2024',
  maxDrawdownPct = 8.4,
  winRatePct = 58,
  totalTrades = 312,
  winningTrades,
  losingTrades,
  monthlyFeesAndTax = 1200,
  currency = '₹',
  onOpenInstitutionalTearsheet,
  children,
}: RealityScorecardProps) {
  const [isDeepBreakdownOpen, setIsDeepBreakdownOpen] = useState(false);

  const wins = winningTrades ?? Math.round((winRatePct / 100) * totalTrades);
  const isProfitable = netProfitPostTax >= 0;
  const locale = currency === '$' ? 'en-US' : 'en-IN';

  return (
    <div className="space-y-4 tabular-nums">
      {/* Plain-English Scorecard Banner */}
      <div className="p-4 sm:p-5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--qp-border)] pb-4 mb-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-sans font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 uppercase tracking-wider">
                <ShieldCheck className="w-3 h-3" />
                Reality Scorecard
              </span>
              <span className="text-xs text-[var(--qp-text-muted)] font-sans">
                Plain-English Strategy Health
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-bold text-[var(--qp-text)] mt-1 font-sans">
              Expected Real-World Outcome
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-sans text-[var(--qp-text-dim)]">
              Model Period: <strong className="text-[var(--qp-text)]">{periodLabel}</strong>
            </span>
          </div>
        </div>

        {/* 4 Primary Metric Tiles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex flex-col justify-between space-y-2 hover:border-[var(--qp-border-hover)] transition-colors">
            <div className="flex items-center justify-between text-[var(--qp-text-dim)]">
              <span className="text-[11px] font-sans font-semibold uppercase tracking-wider">
                Net Profit (After Tax &amp; Fees)
              </span>
              <span className={isProfitable ? 'text-emerald-500' : 'text-rose-500'}>
                {isProfitable ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
              </span>
            </div>
            <div className={`text-2xl font-bold font-sans tabular-nums tracking-tight ${isProfitable ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
              {isProfitable ? '+' : '-'}{currency}{Math.abs(netProfitPostTax).toLocaleString(locale)}
            </div>
            <div className="text-[11px] text-[var(--qp-text-muted)] font-sans">
              Simulated net outcome {periodLabel}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex flex-col justify-between space-y-2 hover:border-[var(--qp-border-hover)] transition-colors">
            <div className="flex items-center justify-between text-[var(--qp-text-dim)]">
              <span className="text-[11px] font-sans font-semibold uppercase tracking-wider">
                Worst Month
              </span>
              <span className="text-rose-500">
                <ShieldAlert className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl font-bold font-sans tabular-nums tracking-tight text-rose-600 dark:text-rose-400">
              -{currency}{Math.abs(worstMonthLoss).toLocaleString(locale)}
            </div>
            <div className="text-[11px] text-[var(--qp-text-muted)] font-sans">
              Hit in {worstMonthDate} (Max DD: {maxDrawdownPct.toFixed(1)}%)
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex flex-col justify-between space-y-2 hover:border-[var(--qp-border-hover)] transition-colors">
            <div className="flex items-center justify-between text-[var(--qp-text-dim)]">
              <span className="text-[11px] font-sans font-semibold uppercase tracking-wider">
                Win Rate
              </span>
              <span className="text-[var(--qp-text-muted)]">
                <Percent className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl font-bold font-sans tabular-nums tracking-tight text-[var(--qp-text)]">
              {winRatePct.toFixed(0)}%
            </div>
            <div className="text-[11px] text-[var(--qp-text-muted)] font-sans">
              {wins} wins out of {totalTrades} trades
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex flex-col justify-between space-y-2 hover:border-[var(--qp-border-hover)] transition-colors">
            <div className="flex items-center justify-between text-[var(--qp-text-dim)]">
              <span className="text-[11px] font-sans font-semibold uppercase tracking-wider">
                Est. Monthly Friction
              </span>
              <span className="text-amber-500">
                <Receipt className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl font-bold font-sans tabular-nums tracking-tight text-[var(--qp-text)]">
              ~{currency}{monthlyFeesAndTax.toLocaleString(locale)}<span className="text-xs font-normal text-[var(--qp-text-dim)]">/mo</span>
            </div>
            <div className="text-[11px] text-[var(--qp-text-muted)] font-sans">
              {currency === '$' ? 'SEC fees, TAF & slippage' : 'STT, SEBI fees & brokerage'}
            </div>
          </div>
        </div>

        {/* Bottom Link */}
        <div className="mt-4 pt-3.5 border-t border-[var(--qp-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs text-[var(--qp-text-muted)]">
            <Info className="w-3.5 h-3.5 text-[#ff6a00] shrink-0" />
            <span>Friction-adjusted using historical transaction costs and statutory fee schedules.</span>
          </div>

          <button
            type="button"
            onClick={() => {
              if (onOpenInstitutionalTearsheet) {
                onOpenInstitutionalTearsheet();
              } else {
                setIsDeepBreakdownOpen(!isDeepBreakdownOpen);
              }
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#ff6a00] hover:opacity-85 transition cursor-pointer self-start sm:self-auto group"
          >
            <span>View Full Tearsheet &amp; Stress Analysis</span>
            {isDeepBreakdownOpen ? (
              <ChevronUp className="w-3.5 h-3.5 transition-transform group-hover:-translate-y-0.5" />
            ) : (
              <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
            )}
          </button>
        </div>
      </div>

      {/* Expandable Deep Breakdown */}
      {isDeepBreakdownOpen && children && (
        <div className="p-4 sm:p-5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-[var(--qp-border)]">
            <div>
              <h4 className="text-sm font-bold text-[var(--qp-text)]">Extended Quantitative Breakdown</h4>
              <p className="text-xs text-[var(--qp-text-muted)]">Sharpe, Sortino, Calmar, and Monte Carlo stress test distribution curves</p>
            </div>
            <button
              type="button"
              onClick={() => setIsDeepBreakdownOpen(false)}
              className="inline-flex items-center gap-1 text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] font-semibold p-1 cursor-pointer"
            >
              <span>Hide Breakdown</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {children}
        </div>
      )}
    </div>
  );
}
