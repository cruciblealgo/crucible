'use client';

import React from 'react';
import {
  Activity,
  Zap,
  Clock,
  ShieldCheck,
  AlertTriangle,
  TrendingUp,
  Percent,
  Building2,
} from 'lucide-react';
import { FurnaceMarketType } from '@/components/builder/FurnaceMarketBar';
import { IndiaFlag, USFlag } from '@/components/ui/CountryFlag';

export interface MarketMicrostructureCardProps {
  market: FurnaceMarketType;
  symbol: string;
  metrics?: any;
  trades?: any[];
  strategyConfig?: any;
  totalReturn?: number | null;
  maxDrawdown?: number | null;
  totalTrades?: number | null;
  className?: string;
}

export function MarketMicrostructureCard({
  market,
  symbol,
  metrics,
  trades = [],
  strategyConfig,
  totalReturn = null,
  maxDrawdown = null,
  totalTrades = null,
  className = '',
}: MarketMicrostructureCardProps) {
  const isUsMarket = market === 'us_equities' || market === 'etfs';
  let normSym = String(symbol || '').toUpperCase();
  if (
    isUsMarket &&
    (!normSym ||
      normSym.includes('NIFTY') ||
      normSym.includes('BANKNIFTY') ||
      normSym.includes('SENSEX') ||
      normSym.includes('NSE') ||
      normSym.includes('BSE'))
  ) {
    normSym = 'SPY';
  }

  const retVal = metrics?.totalReturn ?? metrics?.total_return_pct ?? totalReturn;
  const tradesList = Array.isArray(trades) && trades.length > 0 ? trades : Array.isArray(metrics?.trades) ? metrics.trades : [];
  const tradeCount = metrics?.totalTrades ?? metrics?.total_trades ?? (tradesList.length > 0 ? tradesList.length : totalTrades);

  const hasBacktestData = Boolean(
    tradeCount !== null &&
      tradeCount !== undefined &&
      tradeCount > 0 &&
      retVal !== null &&
      retVal !== undefined
  );

  // US EQUITIES & MACRO ETFS (NYSE / NASDAQ / NYSE ARCA — 23/5)
  if (market === 'us_equities' || market === 'etfs') {
    const isEtf = market === 'etfs';
    const sizingMode = String(strategyConfig?.risk_management?.position_sizing || '').toUpperCase();
    const sizingVal = Number(strategyConfig?.risk_management?.position_size_value ?? 0);
    const sizingHeadline =
      sizingVal > 0 && (sizingMode.includes('RISK') || sizingMode.includes('PERCENT') || sizingMode.includes('ALLOC'))
        ? `${sizingVal}% Equity Cap`
        : sizingVal > 0 && sizingMode === 'FIXED_QTY'
        ? `${sizingVal} Share${sizingVal === 1 ? '' : 's'} / Trade`
        : 'Portfolio / Whole-Share';

    const now = new Date();
    const inFinraHoliday = now >= new Date('2026-10-01T00:00:00Z') && now < new Date('2027-01-01T00:00:00Z');
    const finraTafDesc = inFinraHoliday
      ? 'FINRA TAF: $0.00/sh (Q4 2026 holiday; $0.000195/sh Jan 2027)'
      : 'FINRA TAF: $0.000195/sh (max $9.79)';

    return (
      <div
        className={`rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-4 sm:p-5 space-y-4 tabular-nums ${className}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--qp-border)] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-center text-[#ff6a00] shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-[var(--qp-text)] flex items-center gap-2 flex-wrap">
                <span>{isEtf ? 'US Macro ETF & Liquidity Microstructure' : 'US Equity Market Microstructure & SEC Telemetry'}</span>
                <span className="inline-flex items-center gap-1 text-[9px] font-sans px-1.5 py-0.5 rounded bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] border border-[var(--qp-border)] font-semibold">
                  <USFlag className="w-3 h-2" />
                  NYSE / NASDAQ · 23/5
                </span>
              </h3>
              <p className="text-[11px] text-[var(--qp-text-muted)] font-sans">
                Asset: {normSym || 'SPY'} · 23/5 US Equities (Core 09:30–16:00 ET) · Regulatory Rulebook
              </p>
            </div>
          </div>
          <span className="text-[10px] font-sans px-2.5 py-1 rounded-full bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] shrink-0 self-start sm:self-auto">
            {hasBacktestData ? '23/5 Rulebook Active' : 'Awaiting Strategy Backtest'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[var(--qp-text-muted)]">
              <span>FINRA Rule 4210</span>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            </div>
            <div className="text-sm font-bold font-sans text-emerald-600 dark:text-emerald-400">
              PDT Guard Active
            </div>
            <p className="text-[10px] text-[var(--qp-text-dim)] leading-tight">
              Rate-limits intraday round-trips if equity &lt; $25,000 to prevent account freeze
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[var(--qp-text-muted)]">
              <span>Trading Hours</span>
              <Clock className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
            </div>
            <div className="text-sm sm:text-base font-bold font-sans text-[var(--qp-text)]">
              23/5 (Sun 21:00–Fri 20:00 ET)
            </div>
            <p className="text-[10px] text-[var(--qp-text-dim)] leading-tight">
              Core 09:30–16:00 ET · Overnight/Ext Limit-only · 20:00–21:00 ET pause
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[var(--qp-text-muted)]">
              <span>Execution Router</span>
              <Zap className="w-3.5 h-3.5 text-[#ff6a00]" />
            </div>
            <div className="text-sm font-bold font-sans text-[var(--qp-text)]">
              Broker-Neutral US Router
            </div>
            <p className="text-[10px] text-[var(--qp-text-dim)] leading-tight">
              Supports BYOK Paper &amp; Whole-Share Basket Execution with SEC 15c3-5 collars
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[var(--qp-text-muted)]">
              <span>Statutory Levies</span>
              <Percent className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
            </div>
            <div className="text-sm font-bold font-sans text-[var(--qp-text)]">
              $0 Comm + SEC 31
            </div>
            <p className="text-[10px] text-[var(--qp-text-dim)] leading-tight">
              $0 comm · SEC 31: $20.60/$1M sell · {finraTafDesc}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[var(--qp-text-muted)]">
              <span>Position Sizing</span>
              <Activity className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
            </div>
            <div className="text-sm sm:text-base font-bold font-sans text-[var(--qp-text)]">
              {sizingHeadline}
            </div>
            <p className="text-[10px] text-[var(--qp-text-dim)] leading-tight">
              Cash equities and ETFs; whole-share or configured equity allocation
            </p>
          </div>
        </div>
      </div>
    );
  }

  // NSE / BSE CASH EQUITIES & ETFS
  const rawBeta = metrics?.benchmark_beta ?? metrics?.beta;
  const dynamicBeta =
    hasBacktestData && rawBeta !== null && rawBeta !== undefined && Number.isFinite(Number(rawBeta))
      ? Number(rawBeta).toFixed(2)
      : '—';

  const rawAlpha = metrics?.benchmark_alpha_pct ?? metrics?.alpha;
  const dynamicAlpha =
    hasBacktestData && rawAlpha !== null && rawAlpha !== undefined && Number.isFinite(Number(rawAlpha))
      ? Number(rawAlpha).toFixed(1)
      : null;

  const overnightTradesCount = tradesList.filter((t: any) => t.entryDate && t.exitDate && t.entryDate !== t.exitDate).length;
  const isPureIntraday = hasBacktestData && overnightTradesCount === 0;
  const gapPct =
    hasBacktestData && tradesList.length > 0
      ? isPureIntraday
        ? 0
        : Math.round((overnightTradesCount / Math.max(1, tradesList.length)) * 100)
      : null;
  const intradayPct = gapPct !== null ? 100 - gapPct : null;

  const initialCapital = Number(metrics?.initialCapital ?? 100000);
  const totalTaxAmount =
    typeof metrics?.total_fees_paid === 'number' && Number.isFinite(metrics.total_fees_paid)
      ? metrics.total_fees_paid
      : tradesList.reduce((acc: number, t: any) => {
          if (t.cost_fees !== undefined && Number.isFinite(Number(t.cost_fees))) {
            return acc + Math.max(0, Number(t.cost_fees));
          }
          if (t.fees !== undefined && Number.isFinite(Number(t.fees))) {
            return acc + Math.max(0, Number(t.fees));
          }
          if (t.gross_pnl !== undefined && t.net_pnl_after_fees !== undefined) {
            return acc + Math.max(0, Number(t.gross_pnl) - Number(t.net_pnl_after_fees));
          }
          return acc;
        }, 0);
  const taxPctOfCapital =
    hasBacktestData && initialCapital > 0 ? ((totalTaxAmount / initialCapital) * 100).toFixed(2) : '0.00';

  const configuredSquareOff =
    strategyConfig?.timeframe?.square_off_time ||
    strategyConfig?.timeframe?.mandatory_square_off ||
    strategyConfig?.square_off_time ||
    (isPureIntraday ? '15:15 IST Pre-Close' : 'Positional (CNC Delivery)');

  return (
    <div
      className={`rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-4 sm:p-5 space-y-4 tabular-nums ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--qp-border)] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-center text-emerald-500 shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-[var(--qp-text)] flex items-center gap-2 flex-wrap">
              <span>NSE / BSE Cash Equity &amp; ETF Microstructure</span>
              <span className="inline-flex items-center gap-1 text-[9px] font-sans px-1.5 py-0.5 rounded bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] border border-[var(--qp-border)] font-semibold">
                <IndiaFlag className="w-3 h-2" />
                NSE · BSE
              </span>
            </h3>
            <p className="text-[11px] text-[var(--qp-text-muted)] font-sans">
              Instrument: {normSym || 'NIFTYBEES'} · Cash Equities &amp; ETFs · Non-Custodial Execution Architecture
            </p>
          </div>
        </div>
        <span className="text-[10px] font-sans px-2.5 py-1 rounded-full bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] shrink-0 self-start sm:self-auto">
          {hasBacktestData ? '09:15–15:30 IST Cash Equities' : 'Awaiting Strategy Backtest'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[var(--qp-text-muted)]">
            <span>Beta to NIFTY 50</span>
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <div className="text-sm sm:text-base font-bold font-sans text-[var(--qp-text)]">
            {hasBacktestData && dynamicBeta !== '—' ? (
              <>
                {dynamicBeta}{' '}
                {dynamicAlpha !== null && (
                  <span className={`text-[10px] font-normal ${Number(dynamicAlpha) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'}`}>
                    α {Number(dynamicAlpha) >= 0 ? `+${dynamicAlpha}%` : `${dynamicAlpha}%`}
                  </span>
                )}
              </>
            ) : (
              <span className="text-[var(--qp-text-muted)] font-normal text-xs">— (Run backtest)</span>
            )}
          </div>
          <p className="text-[10px] text-[var(--qp-text-dim)] leading-tight">
            {hasBacktestData
              ? 'Systematic benchmark sensitivity and excess alpha vs NIFTY 50'
              : 'Computed dynamically against NIFTY 50 benchmark upon backtest'}
          </p>
        </div>

        <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[var(--qp-text-muted)]">
            <span>Overnight Gap Risk</span>
            <AlertTriangle className={`w-3.5 h-3.5 ${isPureIntraday ? 'text-emerald-500' : 'text-amber-500'}`} />
          </div>
          <div className="text-sm sm:text-base font-bold font-sans text-[var(--qp-text)]">
            {hasBacktestData && gapPct !== null ? (
              isPureIntraday ? (
                <span className="text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm">0% Gap (Pure Intraday)</span>
              ) : (
                <>
                  {gapPct}% <span className="text-[10px] font-normal text-[var(--qp-text-dim)]">Gap</span> / {intradayPct}%{' '}
                  <span className="text-[10px] font-normal text-[var(--qp-text-dim)]">Intraday</span>
                </>
              )
            ) : (
              <span className="text-[var(--qp-text-muted)] font-normal text-xs">— (Run backtest)</span>
            )}
          </div>
          <p className="text-[10px] text-[var(--qp-text-dim)] leading-tight">
            {hasBacktestData
              ? isPureIntraday
                ? 'Zero overnight exposure: all trades entered and squared off intraday'
                : 'Return attribution separating 09:15 IST opening jumps from daytime trends'
              : 'Analyzes overnight gap vs intraday holding risk'}
          </p>
        </div>

        <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[var(--qp-text-muted)]">
            <span>Statutory Taxes &amp; STT</span>
            <Percent className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
          </div>
          <div className="text-sm sm:text-base font-bold font-sans text-[var(--qp-text)]">
            {hasBacktestData ? (
              <>
                ₹{Math.round(totalTaxAmount).toLocaleString('en-IN')}{' '}
                <span className="text-[10px] font-normal text-[var(--qp-text-dim)]">({taxPctOfCapital}%)</span>
              </>
            ) : (
              <span className="text-[var(--qp-text-muted)] font-normal text-xs">— (Run backtest)</span>
            )}
          </div>
          <p className="text-[10px] text-[var(--qp-text-dim)] leading-tight">
            {hasBacktestData
              ? `STT, stamp duty, GST (18%) and SEBI fees modeled across ${tradeCount} trades`
              : 'Real-world statutory friction subtracted net-of-tax from realized PnL'}
          </p>
        </div>

        <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[var(--qp-text-muted)]">
            <span>Square-off Protocol</span>
            <Clock className="w-3.5 h-3.5 text-[#ff6a00]" />
          </div>
          <div className="text-sm sm:text-base font-bold font-sans text-[var(--qp-text)]">
            {configuredSquareOff}
          </div>
          <p className="text-[10px] text-[var(--qp-text-dim)] leading-tight">
            {isPureIntraday
              ? 'Automated pre-close square-off guard prevents unintended overnight delivery'
              : 'Holding schedule configured for this equity/ETF specification'}
          </p>
        </div>
      </div>
    </div>
  );
}
