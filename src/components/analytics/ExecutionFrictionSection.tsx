'use client';

import React, { useState, useMemo } from 'react';
import {
  Scale,
  Receipt,
  Percent,
  ShieldAlert,
  Clock,
  ChevronDown,
  ChevronUp,
  Zap,
  CheckCircle2,
  FileText,
  Building2,
  Minus,
  Equal,
  Landmark,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { IndiaFlag, USFlag } from '@/components/ui/CountryFlag';

export type FrictionMarketMode = 'equity' | 'us_equity';

export interface ExecutionFrictionSectionProps {
  symbol?: string;
  market?: 'equity' | 'us_equity' | string;
  totalTrades?: number;
  initialCapital?: number;
  netReturnPct?: number | null;
  netPnl?: number | null;
  totalPnl?: number | null; // backwards compatibility
  trades?: any[];
  className?: string;
}

export function ExecutionFrictionSection({
  symbol = 'NIFTYBEES',
  market,
  totalTrades = 0,
  initialCapital = 100000,
  netReturnPct,
  netPnl,
  totalPnl,
  trades = [],
  className = '',
}: ExecutionFrictionSectionProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isAnatomyOpen, setIsAnatomyOpen] = useState(false);

  // Auto-detect default market mode between Indian Equities and US Equities
  const initialMode: FrictionMarketMode = useMemo(() => {
    const symUp = symbol.toUpperCase();
    if (
      ['SPX', 'SPY', 'QQQ', 'MES', 'MNQ', 'NDX', 'DIA', 'NVDA', 'AAPL', 'TSLA', 'MSFT', 'GLD', 'USO', 'TLT', 'IWM', 'AMZN', 'META', 'GOOGL'].some(
        (k) => symUp.includes(k)
      ) ||
      String(market || '').toUpperCase().startsWith('US') ||
      market === 'etfs'
    ) {
      return 'us_equity';
    }
    return 'equity';
  }, [market, symbol]);

  const [activeMode, setActiveMode] = useState<FrictionMarketMode>(initialMode);

  React.useEffect(() => {
    setActiveMode(initialMode);
  }, [initialMode]);

  const nTrades = Math.max(totalTrades || (trades?.length ?? 0), trades?.length ?? 0, 0);
  const orderLegs = Math.max(0, nTrades * 2); // Entry + Exit legs
  const cap = initialCapital > 0 ? initialCapital : 100000;

  // Resolve Net Return and Net PnL from Props
  const resolvedNetReturnPct = useMemo(() => {
    if (typeof netReturnPct === 'number' && Number.isFinite(netReturnPct)) {
      return netReturnPct;
    }
    if (typeof totalPnl === 'number' && Number.isFinite(totalPnl)) {
      if (totalPnl > -100 && totalPnl < 100) return totalPnl;
      return (totalPnl / cap) * 100;
    }
    return 0;
  }, [netReturnPct, totalPnl, cap]);

  const resolvedNetPnl = useMemo(() => {
    if (typeof netPnl === 'number' && Number.isFinite(netPnl)) {
      return netPnl;
    }
    return Math.round(cap * (resolvedNetReturnPct / 100));
  }, [netPnl, resolvedNetReturnPct, cap]);

  // Estimate or calculate actual cash equity / ETF turnover
  const totalTurnover = useMemo(() => {
    if (nTrades === 0) return 0;
    if (Array.isArray(trades) && trades.length > 0) {
      let tOver = 0;
      trades.forEach((t) => {
        const entry = Number(t.entry_price || t.entryPrice || 0);
        const exit = Number(t.exit_price || t.exitPrice || entry || 0);
        const qty = Number(t.qty || t.quantity || 50);

        if (entry > 0) {
          tOver += (entry + (exit || entry)) * qty;
        }
      });
      if (tOver > 0) return Math.round(tOver);
    }
    return Math.round(nTrades * (cap * 0.3));
  }, [trades, nTrades, cap]);

  // 1. INDIAN CASH EQUITIES & ETFS (NSE / BSE)
  const indianCalculations = useMemo(() => {
    if (nTrades === 0) {
      return {
        currency: '₹',
        grossPnl: resolvedNetPnl,
        grossReturnPct: resolvedNetReturnPct,
        slippage: 0,
        slippageDragPct: 0,
        brokerage: 0,
        exchangeCharges: 0,
        gst: 0,
        stt: 0,
        stampDuty: 0,
        sebiFee: 0,
        statutoryTaxesAndBrokerage: 0,
        taxDragPct: 0,
        netPnl: resolvedNetPnl,
        netReturnPct: resolvedNetReturnPct,
        totalFriction: 0,
        totalFrictionDragPct: 0,
        retentionPct: resolvedNetPnl > 0 ? 100 : 0,
        totalTurnover: 0,
      };
    }

    // Brokerage: ₹20 flat cap per executed intraday/equity leg
    const brokerage = orderLegs * 20;

    // NSE Equity Cash Exchange Turnover Charge: 0.00297%
    const exchangeCharges = Math.round(totalTurnover * 0.0000297);

    // GST: 18% on (Brokerage + Exchange Charges)
    const gst = Math.round((brokerage + exchangeCharges) * 0.18);

    // STT (Securities Transaction Tax): 0.025% on sell side for intraday equity
    const stt = Math.round(totalTurnover * 0.5 * 0.00025);

    // Stamp Duty (State Govt): 0.003% on buy side
    const stampDuty = Math.round(totalTurnover * 0.5 * 0.00003);

    // SEBI Turnover Fee: ₹10 per crore
    const sebiFee = Math.max(1, Math.round(totalTurnover * 0.000001));

    // Execution Slippage: Modeled institutional slippage (0.03% per fill = 3 bps per leg)
    const slippage = Math.round(totalTurnover * 0.0003);

    const statutoryTaxesAndBrokerage = brokerage + exchangeCharges + gst + stt + stampDuty + sebiFee;
    const totalFriction = statutoryTaxesAndBrokerage + slippage;

    const hasAuthenticGross = Array.isArray(trades) && trades.length > 0 && trades.some((t) => t.gross_pnl !== undefined);
    const grossPnl = hasAuthenticGross
      ? Math.round(trades.reduce((acc, t) => acc + Number(t.gross_pnl || 0), 0))
      : resolvedNetPnl + totalFriction;

    const grossReturnPct = cap > 0 ? (grossPnl / cap) * 100 : 0;
    const slippageDragPct = cap > 0 ? (slippage / cap) * 100 : 0;
    const taxDragPct = cap > 0 ? (statutoryTaxesAndBrokerage / cap) * 100 : 0;
    const totalFrictionDragPct = cap > 0 ? (totalFriction / cap) * 100 : 0;

    const retentionPct = grossPnl > 0 ? Math.min(100, Math.max(0, (resolvedNetPnl / grossPnl) * 100)) : (resolvedNetPnl >= 0 ? 100 : 0);

    return {
      currency: '₹',
      grossPnl,
      grossReturnPct,
      slippage,
      slippageDragPct,
      brokerage,
      exchangeCharges,
      gst,
      stt,
      stampDuty,
      sebiFee,
      statutoryTaxesAndBrokerage,
      taxDragPct,
      netPnl: resolvedNetPnl,
      netReturnPct: resolvedNetReturnPct,
      totalFriction,
      totalFrictionDragPct,
      retentionPct,
      totalTurnover,
    };
  }, [nTrades, orderLegs, totalTurnover, resolvedNetPnl, resolvedNetReturnPct, cap, trades]);

  // 2. US CASH EQUITIES & ETFS (NYSE / NASDAQ)
  const usCalculations = useMemo(() => {
    if (nTrades === 0) {
      return {
        currency: '$',
        grossPnl: resolvedNetPnl,
        grossReturnPct: resolvedNetReturnPct,
        slippage: 0,
        slippageDragPct: 0,
        brokerage: 0,
        exchangeCharges: 0,
        gst: 0,
        stt: 0,
        stampDuty: 0,
        sebiFee: 0,
        statutoryTaxesAndBrokerage: 0,
        taxDragPct: 0,
        netPnl: resolvedNetPnl,
        netReturnPct: resolvedNetReturnPct,
        totalFriction: 0,
        totalFrictionDragPct: 0,
        retentionPct: resolvedNetPnl > 0 ? 100 : 0,
        totalTurnover: 0,
      };
    }

    let sellNotional = 0;
    let sellShares = 0;
    let authenticFeesTotal = 0;
    let hasAuthenticFees = false;
    let authenticGrossTotal = 0;
    let hasAuthenticGross = false;

    if (Array.isArray(trades) && trades.length > 0) {
      for (const t of trades) {
        const entry = Number(t.entry_price || t.entryPrice || 0);
        const exit = Number(t.exit_price || t.exitPrice || entry || 0);
        const qty = Number(t.shares ?? t.qty ?? t.quantity ?? 1);
        const side = String(t.type || t.side || 'BUY').toUpperCase();
        if (entry > 0 && qty > 0) {
          sellNotional += (side === 'SELL' ? entry : exit) * qty;
          sellShares += qty;
        }
        if (t.cost_fees !== undefined || t.fees !== undefined) {
          hasAuthenticFees = true;
          authenticFeesTotal += Number(t.cost_fees ?? t.fees ?? 0);
        }
        if (t.grossPnl !== undefined || t.gross_pnl !== undefined) {
          hasAuthenticGross = true;
          authenticGrossTotal += Number(t.grossPnl ?? t.gross_pnl ?? 0);
        }
      }
    }
    if (sellNotional === 0) {
      sellNotional = totalTurnover * 0.5;
    }

    // Date-effective US regulatory fees (Dec 2026: SEC Sec 31 = $20.60/$1M; FINRA TAF holiday = $0.00 Oct–Dec 2026, $0.000195/sh max $9.79 from Jan 2027)
    const now = new Date();
    const inFinraHoliday = now >= new Date('2026-10-01T00:00:00Z') && now < new Date('2027-01-01T00:00:00Z');
    const secFee = Number(((sellNotional / 1_000_000) * 20.60).toFixed(2));
    const finraTaf = inFinraHoliday ? 0 : Number(Math.min(9.79 * Math.max(1, nTrades), sellShares * 0.000195).toFixed(2));
    const statutoryTaxesAndBrokerage = hasAuthenticFees ? Number(authenticFeesTotal.toFixed(2)) : Number((secFee + finraTaf).toFixed(2));
    const slippage = Number((totalTurnover * 0.0002).toFixed(2)); // 2 bps NBBO/limit slippage estimate

    const totalFriction = Number((statutoryTaxesAndBrokerage + slippage).toFixed(2));

    const grossPnl = hasAuthenticGross
      ? Number(authenticGrossTotal.toFixed(2))
      : Number((resolvedNetPnl + totalFriction).toFixed(2));
    const grossReturnPct = cap > 0 ? (grossPnl / cap) * 100 : 0;
    const slippageDragPct = cap > 0 ? (slippage / cap) * 100 : 0;
    const taxDragPct = cap > 0 ? (statutoryTaxesAndBrokerage / cap) * 100 : 0;
    const totalFrictionDragPct = cap > 0 ? (totalFriction / cap) * 100 : 0;

    const retentionPct = grossPnl > 0 ? Math.min(100, Math.max(0, (resolvedNetPnl / grossPnl) * 100)) : 100;

    return {
      currency: '$',
      grossPnl,
      grossReturnPct,
      slippage,
      slippageDragPct,
      brokerage: 0,
      exchangeCharges: 0,
      gst: 0,
      stt: hasAuthenticFees ? statutoryTaxesAndBrokerage : secFee,
      stampDuty: hasAuthenticFees ? 0 : finraTaf,
      sebiFee: 0,
      statutoryTaxesAndBrokerage,
      taxDragPct,
      netPnl: resolvedNetPnl,
      netReturnPct: resolvedNetReturnPct,
      totalFriction,
      totalFrictionDragPct,
      retentionPct,
      totalTurnover,
    };
  }, [nTrades, totalTurnover, resolvedNetPnl, resolvedNetReturnPct, cap, trades]);

  // Quantitative Integrity Guard: Never render friction, statutory taxes, or gross alpha when trades === 0
  if (nTrades === 0) {
    return null;
  }

  const calc = activeMode === 'us_equity' ? usCalculations : indianCalculations;

  const formatCurrency = (val: number) => {
    const abs = Math.abs(val);
    const formatted =
      activeMode === 'us_equity'
        ? abs.toLocaleString('en-US', { minimumFractionDigits: abs > 0 && abs < 100 ? 2 : 0, maximumFractionDigits: 2 })
        : Math.round(abs).toLocaleString('en-IN');
    return `${val < 0 ? '-' : ''}${calc.currency}${formatted}`;
  };

  const formatPct = (val: number, signed = true) => {
    return `${signed && val > 0 ? '+' : ''}${val.toFixed(2)}%`;
  };

  return (
    <div
      id="friction-anatomy"
      className={`rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] transition-colors overflow-hidden tabular-nums ${className}`}
    >
      {/* Compact Always-Visible Summary Header */}
      <div className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--qp-surface)]">
        <div className="flex items-start sm:items-center gap-2.5">
          <div className="p-2 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] shrink-0">
            <Scale className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs sm:text-sm font-bold text-[var(--qp-text)] tracking-wide font-sans">
                Execution Friction &amp; Statutory Taxes
              </h3>
              <span className="text-[10px] font-sans px-2 py-0.5 rounded-md bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] font-medium">
                {activeMode === 'us_equity' ? 'SEC / TAF & Slippage Modeled' : 'STT & Slippage Modeled'}
              </span>
            </div>
            <p className="text-[11px] text-[var(--qp-text-muted)] font-sans mt-0.5">
              Net fills modeled with {activeMode === 'us_equity' ? 'SEC Section 31 and FINRA TAF levies' : 'STT, GST (18%), stamp duty, and exchange turnover'}.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-xs font-sans tabular-nums">
            <div className="px-2.5 py-1 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text)]">
              <span className="text-[var(--qp-text-dim)] text-[10px] mr-1">Taxes &amp; Fees:</span>
              <span className="font-semibold text-rose-500 dark:text-rose-400">
                -{calc.currency}{Math.abs(calc.statutoryTaxesAndBrokerage).toLocaleString(activeMode === 'us_equity' ? 'en-US' : 'en-IN')}
              </span>
            </div>
            <div className="px-2.5 py-1 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text)]">
              <span className="text-[var(--qp-text-dim)] text-[10px] mr-1">Net Realized:</span>
              <span className={`font-semibold ${calc.netPnl >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'}`}>
                {formatCurrency(calc.netPnl)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="px-3 py-1.5 rounded-lg bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] border border-[var(--qp-border)] text-xs font-medium transition cursor-pointer flex items-center gap-1.5"
          >
            <span>{isExpanded ? 'Hide Fee Breakdown' : 'View Fee Breakdown'}</span>
            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Expanded Waterfall & Itemized Charges */}
      {isExpanded && (
        <div className="p-4 sm:p-5 border-t border-[var(--qp-border)] space-y-5">
          {/* Market Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--qp-border)] pb-3">
            <span className="text-xs font-sans text-[var(--qp-text-muted)]">Market Jurisdiction for Levies:</span>
            <div className="flex items-center gap-1 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] p-1 text-[11px] font-sans">
              <button
                type="button"
                onClick={() => setActiveMode('equity')}
                className={`px-3 py-1 rounded-md transition cursor-pointer flex items-center gap-1.5 ${
                  activeMode === 'equity'
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-2xs font-semibold'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
                }`}
                title="NSE / BSE Cash Equities & ETFs with STT, 18% GST, Stamp Duty & Exchange Turnover Fees"
              >
                <IndiaFlag className="w-3.5 h-2.5" />
                <span>NSE/BSE (STT + GST)</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveMode('us_equity')}
                className={`px-3 py-1 rounded-md transition cursor-pointer flex items-center gap-1.5 ${
                  activeMode === 'us_equity'
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-2xs font-semibold'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
                }`}
                title="US Equities & ETFs with SEC Section 31 & FINRA TAF"
              >
                <USFlag className="w-3.5 h-2.5" />
                <span>US (SEC + FINRA)</span>
              </button>
            </div>
          </div>

          {/* 4-Column Waterfall Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-muted)] font-semibold flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                  1. Before Friction
                </span>
                <span className="text-[9.5px] font-sans px-1.5 py-0.5 rounded bg-[var(--qp-surface)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] font-medium">
                  Gross Alpha
                </span>
              </div>
              <div className="pt-1">
                <div className={`text-xl font-bold font-sans tabular-nums ${calc.grossPnl > 0 ? 'text-[var(--qp-text)]' : calc.grossPnl < 0 ? 'text-rose-500 dark:text-rose-400' : 'text-[var(--qp-text)]'}`}>
                  {formatCurrency(calc.grossPnl)}
                </div>
                <div className="text-xs font-sans text-[var(--qp-text-muted)] mt-0.5">
                  Gross Return: <span className="text-[var(--qp-text)] font-semibold">{formatPct(calc.grossReturnPct)}</span>
                </div>
              </div>
              <p className="text-[10.5px] text-[var(--qp-text-dim)] leading-tight pt-1 border-t border-[var(--qp-border)]">
                Theoretical trading edge before spread crossing, brokerage, and statutory levies.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-muted)] font-semibold flex items-center gap-1">
                  <Minus className="w-3.5 h-3.5 text-amber-500" />
                  2. Execution Slippage
                </span>
                <span className="text-[9.5px] font-sans px-1.5 py-0.5 rounded bg-[var(--qp-surface)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] font-medium">
                  Spread Crossing
                </span>
              </div>
              <div className="pt-1">
                <div className="text-xl font-bold font-sans tabular-nums text-[var(--qp-text)]">
                  -{calc.currency}{Math.abs(calc.slippage).toLocaleString(activeMode === 'us_equity' ? 'en-US' : 'en-IN')}
                </div>
                <div className="text-xs font-sans text-[var(--qp-text-muted)] mt-0.5">
                  Drag on Capital: <span className="text-[var(--qp-text)] font-semibold">-{calc.slippageDragPct.toFixed(2)}%</span>
                </div>
              </div>
              <p className="text-[10.5px] text-[var(--qp-text-dim)] leading-tight pt-1 border-t border-[var(--qp-border)]">
                Arrival-to-fill price drift (2.5–3 bps) across {orderLegs} order legs.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-muted)] font-semibold flex items-center gap-1">
                  <Minus className="w-3.5 h-3.5 text-rose-500" />
                  3. Statutory &amp; Fees
                </span>
                <span className="text-[9.5px] font-sans px-1.5 py-0.5 rounded bg-[var(--qp-surface)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] font-medium">
                  Govt &amp; Broker
                </span>
              </div>
              <div className="pt-1">
                <div className="text-xl font-bold font-sans tabular-nums text-[var(--qp-text)]">
                  -{calc.currency}{Math.abs(calc.statutoryTaxesAndBrokerage).toLocaleString(activeMode === 'us_equity' ? 'en-US' : 'en-IN')}
                </div>
                <div className="text-xs font-sans text-[var(--qp-text-muted)] mt-0.5">
                  Drag on Capital: <span className="text-[var(--qp-text)] font-semibold">-{calc.taxDragPct.toFixed(2)}%</span>
                </div>
              </div>
              <p className="text-[10.5px] text-[var(--qp-text-dim)] leading-tight pt-1 border-t border-[var(--qp-border)]">
                {activeMode === 'us_equity'
                  ? 'SEC Section 31 fees, FINRA TAF regulatory levies, and clearing charges.'
                  : 'STT, 18% GST, NSE cash turnover fee, Stamp Duty & discount brokerage.'}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border-hover)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text)] font-semibold flex items-center gap-1">
                  <Equal className="w-3.5 h-3.5 text-emerald-500" />
                  4. Net Realized
                </span>
                <span className="text-[9.5px] font-sans px-1.5 py-0.5 rounded bg-[var(--qp-surface)] text-[var(--qp-text)] font-medium border border-[var(--qp-border)]">
                  After Costs
                </span>
              </div>
              <div className="pt-1">
                <div className={`text-xl font-bold font-sans tabular-nums ${calc.netPnl > 0 ? 'text-emerald-600 dark:text-emerald-400' : calc.netPnl < 0 ? 'text-rose-500 dark:text-rose-400' : 'text-[var(--qp-text)]'}`}>
                  {formatCurrency(calc.netPnl)}
                </div>
                <div className="text-xs font-sans text-[var(--qp-text-muted)] mt-0.5">
                  Net Return: <span className={`${calc.netReturnPct > 0 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : calc.netReturnPct < 0 ? 'text-rose-500 dark:text-rose-400 font-semibold' : 'text-[var(--qp-text)] font-semibold'}`}>{formatPct(calc.netReturnPct)}</span>
                </div>
              </div>
              <p className="text-[10.5px] text-[var(--qp-text-dim)] leading-tight pt-1 border-t border-[var(--qp-border)] font-sans">
                Friction-adjusted simulated yield after realistic spreads and statutory schedules.
              </p>
            </div>
          </div>

          {/* Retention Progress Bar */}
          <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="font-semibold text-[var(--qp-text)] font-sans">
                  Realized Edge Retention:
                </span>
                <span className="font-sans font-bold text-[var(--qp-text)] text-sm">
                  {calc.retentionPct.toFixed(1)}% of Gross Alpha Preserved
                </span>
              </div>
              <div className="text-[11px] font-sans text-[var(--qp-text-muted)]">
                Total Combined Friction: <span className="font-semibold text-[var(--qp-text)]">-{formatCurrency(calc.totalFriction)}</span> ({calc.totalFrictionDragPct.toFixed(2)}% of Capital)
              </div>
            </div>

            <div className="w-full h-2.5 rounded-full bg-[var(--qp-bg)] overflow-hidden flex p-0.5 gap-0.5 border border-[var(--qp-border)]">
              <div
                style={{ width: `${Math.min(100, Math.max(15, calc.retentionPct))}%` }}
                className="h-full bg-emerald-500 rounded-l-full transition-all duration-500"
                title={`Net Bankable Profit: ${calc.retentionPct.toFixed(1)}%`}
              />
              <div
                style={{ width: `${Math.min(40, Math.max(5, (calc.slippage / Math.max(calc.grossPnl, 1)) * 100))}%` }}
                className="h-full bg-amber-500 transition-all duration-500"
                title={`Slippage Drag: ${calc.slippageDragPct.toFixed(2)}%`}
              />
              <div
                style={{ width: `${Math.min(40, Math.max(5, (calc.statutoryTaxesAndBrokerage / Math.max(calc.grossPnl, 1)) * 100))}%` }}
                className="h-full bg-rose-500 rounded-r-full transition-all duration-500"
                title={`Statutory Taxes & Brokerage: ${calc.taxDragPct.toFixed(2)}%`}
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[10.5px] font-sans text-[var(--qp-text-muted)] pt-0.5">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>Net Profit ({calc.retentionPct.toFixed(1)}%)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <span>Execution Slippage ({calc.slippageDragPct.toFixed(2)}%)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                <span>Taxes &amp; Brokerage ({calc.taxDragPct.toFixed(2)}%)</span>
              </div>
            </div>
          </div>

          {/* Itemized Cost Breakdown Table */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-xs font-bold text-[var(--qp-text)] uppercase tracking-wider font-sans flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[var(--qp-text-muted)]" />
                <span>Itemized Statutory &amp; Execution Charges ({activeMode === 'us_equity' ? 'US SEC/FINRA' : 'NSE/BSE Cash Equities'})</span>
              </h4>
              <button
                type="button"
                onClick={() => setIsAnatomyOpen(!isAnatomyOpen)}
                className="flex items-center gap-1 text-[11px] font-sans text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer font-semibold"
              >
                <span>{isAnatomyOpen ? 'Collapse Mechanics' : 'Execution Mechanics'}</span>
                {isAnatomyOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[var(--qp-border)]">
              <table className="w-full text-left text-xs font-sans tabular-nums">
                <thead className="bg-[var(--qp-bg-secondary)] border-b border-[var(--qp-border)] text-[10.5px] text-[var(--qp-text-muted)] uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Charge Category</th>
                    <th className="py-2.5 px-3 font-semibold">Regulatory Authority / Basis</th>
                    <th className="py-2.5 px-3 font-semibold">Rate Applied</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Deduction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--qp-border)] text-[11px]">
                  {activeMode === 'equity' ? (
                    <>
                      <tr className="hover:bg-[var(--qp-surface-hover)]">
                        <td className="py-2 px-3 font-semibold text-[var(--qp-text)] flex items-center gap-2">
                          <Percent className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                          Execution Slippage
                        </td>
                        <td className="py-2 px-3 text-[var(--qp-text-muted)]">Bid-Ask spread crossing on {orderLegs} fills</td>
                        <td className="py-2 px-3 text-[var(--qp-text-dim)]">0.03% (3.0 bps) per leg</td>
                        <td className="py-2 px-3 text-right font-medium text-[var(--qp-text)]">-{formatCurrency(calc.slippage)}</td>
                      </tr>
                      <tr className="hover:bg-[var(--qp-surface-hover)]">
                        <td className="py-2 px-3 font-semibold text-[var(--qp-text)] flex items-center gap-2">
                          <Receipt className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                          STT (Securities Transaction Tax)
                        </td>
                        <td className="py-2 px-3 text-[var(--qp-text-muted)]">Ministry of Finance (Govt of India)</td>
                        <td className="py-2 px-3 text-[var(--qp-text-dim)]">0.025% Intraday / 0.1% Delivery Cash</td>
                        <td className="py-2 px-3 text-right font-medium text-[var(--qp-text)]">-{formatCurrency(indianCalculations.stt)}</td>
                      </tr>
                      <tr className="hover:bg-[var(--qp-surface-hover)]">
                        <td className="py-2 px-3 font-semibold text-[var(--qp-text)] flex items-center gap-2">
                          <FileText className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                          Brokerage Commissions
                        </td>
                        <td className="py-2 px-3 text-[var(--qp-text-muted)]">Discount Broker (Zerodha / Dhan)</td>
                        <td className="py-2 px-3 text-[var(--qp-text-dim)]">Up to ₹20 / executed order leg</td>
                        <td className="py-2 px-3 text-right font-medium text-[var(--qp-text)]">-{formatCurrency(indianCalculations.brokerage)}</td>
                      </tr>
                      <tr className="hover:bg-[var(--qp-surface-hover)]">
                        <td className="py-2 px-3 font-semibold text-[var(--qp-text)] flex items-center gap-2">
                          <Building2 className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                          Exchange Turnover Charges
                        </td>
                        <td className="py-2 px-3 text-[var(--qp-text-muted)]">National Stock Exchange (NSE Equity)</td>
                        <td className="py-2 px-3 text-[var(--qp-text-dim)]">0.00297% cash turnover fee</td>
                        <td className="py-2 px-3 text-right font-medium text-[var(--qp-text)]">-{formatCurrency(indianCalculations.exchangeCharges)}</td>
                      </tr>
                      <tr className="hover:bg-[var(--qp-surface-hover)]">
                        <td className="py-2 px-3 font-semibold text-[var(--qp-text)] flex items-center gap-2">
                          <Landmark className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                          GST (Goods &amp; Services Tax)
                        </td>
                        <td className="py-2 px-3 text-[var(--qp-text-muted)]">Central + State GST on brokerage &amp; exchange</td>
                        <td className="py-2 px-3 text-[var(--qp-text-dim)]">18% on (Brokerage + Exchange)</td>
                        <td className="py-2 px-3 text-right font-medium text-[var(--qp-text)]">-{formatCurrency(indianCalculations.gst)}</td>
                      </tr>
                      <tr className="hover:bg-[var(--qp-surface-hover)]">
                        <td className="py-2 px-3 font-semibold text-[var(--qp-text)] flex items-center gap-2">
                          <FileText className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                          Stamp Duty &amp; SEBI Fee
                        </td>
                        <td className="py-2 px-3 text-[var(--qp-text-muted)]">State Stamp Act &amp; SEBI Regulatory Fee</td>
                        <td className="py-2 px-3 text-[var(--qp-text-dim)]">0.003% buy + ₹10/crore</td>
                        <td className="py-2 px-3 text-right font-medium text-[var(--qp-text)]">-{formatCurrency(indianCalculations.stampDuty + indianCalculations.sebiFee)}</td>
                      </tr>
                    </>
                  ) : (
                    <>
                      <tr className="hover:bg-[var(--qp-surface-hover)]">
                        <td className="py-2 px-3 font-semibold text-[var(--qp-text)] flex items-center gap-2">
                          <Percent className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                          NBBO Spread Slippage
                        </td>
                        <td className="py-2 px-3 text-[var(--qp-text-muted)]">Bid-Ask spread crossing on {orderLegs} legs</td>
                        <td className="py-2 px-3 text-[var(--qp-text-dim)]">~2.5 bps per leg</td>
                        <td className="py-2 px-3 text-right font-medium text-[var(--qp-text)]">-${calc.slippage.toLocaleString('en-US')}</td>
                      </tr>
                      <tr className="hover:bg-[var(--qp-surface-hover)]">
                        <td className="py-2 px-3 font-semibold text-[var(--qp-text)] flex items-center gap-2">
                          <Receipt className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                          SEC Section 31 Fee
                        </td>
                        <td className="py-2 px-3 text-[var(--qp-text-muted)]">US Securities &amp; Exchange Commission</td>
                        <td className="py-2 px-3 text-[var(--qp-text-dim)]">$20.60 per $1,000,000 gross sell</td>
                        <td className="py-2 px-3 text-right font-medium text-[var(--qp-text)]">-{formatCurrency(usCalculations.stt)}</td>
                      </tr>
                      <tr className="hover:bg-[var(--qp-surface-hover)]">
                        <td className="py-2 px-3 font-semibold text-[var(--qp-text)] flex items-center gap-2">
                          <Building2 className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                          FINRA TAF Fee
                        </td>
                        <td className="py-2 px-3 text-[var(--qp-text-muted)]">Financial Industry Regulatory Authority</td>
                        <td className="py-2 px-3 text-[var(--qp-text-dim)]">$0.00/sh Q4 2026 holiday ($0.000195/sh in 2027)</td>
                        <td className="py-2 px-3 text-right font-medium text-[var(--qp-text)]">-{formatCurrency(usCalculations.stampDuty)}</td>
                      </tr>
                      <tr className="hover:bg-[var(--qp-surface-hover)]">
                        <td className="py-2 px-3 font-semibold text-[var(--qp-text)] flex items-center gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                          Broker Commission
                        </td>
                        <td className="py-2 px-3 text-[var(--qp-text-muted)]">US Cash Equity Broker Execution</td>
                        <td className="py-2 px-3 text-[var(--qp-text-dim)]">Zero Commission ($0)</td>
                        <td className="py-2 px-3 text-right font-medium text-[var(--qp-text)]">$0.00</td>
                      </tr>
                    </>
                  )}
                  <tr className="bg-[var(--qp-bg-secondary)] font-bold">
                    <td className="py-2.5 px-3 text-[var(--qp-text)]" colSpan={3}>
                      TOTAL COMBINED FRICTION &amp; REGULATORY DEDUCTIONS
                    </td>
                    <td className="py-2.5 px-3 text-right text-[var(--qp-text)] font-sans text-xs">
                      -{formatCurrency(calc.totalFriction)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Expandable Deep Dive Market Mechanics */}
          {isAnatomyOpen && (
            <div className="space-y-4 pt-2 border-t border-[var(--qp-border)]">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--qp-text)] font-sans">
                    <ShieldAlert className="w-4 h-4 text-amber-500" />
                    <span>Cash &amp; Margin Safeguards</span>
                  </div>
                  <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed font-sans">
                    Maintaining a 15–25% cash buffer prevents partial fill rejections and forced intraday square-off variance during volatility spikes.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--qp-text)] font-sans">
                    <Clock className="w-4 h-4 text-[var(--qp-text-muted)]" />
                    <span>Execution Latency Collar</span>
                  </div>
                  <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed font-sans">
                    Simulated fills apply conservative spread-crossing slippage so paper and backtest expectations stay aligned with real order books.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--qp-text)] font-sans">
                    <Zap className="w-4 h-4 text-[#ff6a00]" />
                    <span>Limit with Timeout</span>
                  </div>
                  <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed font-sans">
                    Crucible compiles orders with deterministic limit-timeout semantics, balancing passive spread capture against missed-fill risk.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default ExecutionFrictionSection;
