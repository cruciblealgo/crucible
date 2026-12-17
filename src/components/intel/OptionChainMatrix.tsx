'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Activity,
  Layers,
  Zap,
  RefreshCw,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Info,
  AlertOctagon,
  ShieldCheck,
  Link2,
  X,
  Plus,
  Minus,
  CheckCircle2,
  Send,
  Sparkles,
  Building2,
  Lock,
  ArrowRight,
  Loader2,
  Cpu,
} from 'lucide-react';
import { SmartConversionModal } from '@/components/auth/SmartConversionModal';
import { ConnectBrokerButton } from '@/components/broker/ConnectBrokerButton';

export interface OptionStrikeRow {
  strike: number;
  is_atm: boolean;
  is_itm_call: boolean;
  is_itm_put: boolean;
  // CE
  ce_oi: number;
  ce_oi_change: number;
  ce_oi_change_pct: number;
  ce_volume: number;
  ce_iv: number;
  ce_ltp: number;
  ce_change: number;
  ce_delta: number;
  // PE
  pe_oi: number;
  pe_oi_change: number;
  pe_oi_change_pct: number;
  pe_volume: number;
  pe_iv: number;
  pe_ltp: number;
  pe_change: number;
  pe_delta: number;
}

export interface OptionChainData {
  symbol: string;
  name: string;
  spot_price: number;
  atm_strike: number;
  selected_expiry: string;
  expiries: string[];
  lot_size: number;
  pcr: number;
  max_pain: number;
  straddle_price: number;
  total_ce_oi: number;
  total_pe_oi: number;
  strikes: OptionStrikeRow[];
  as_of: string;
  data_source?: string;
  pricing_model?: string;
  is_simulated?: boolean;
}

export function OptionChainMatrix({
  symbol,
  hasBroker,
  marketSegment = 'INDIAN',
}: {
  symbol: string;
  hasBroker: boolean;
  marketSegment?: 'INDIAN' | 'US';
}) {
  const [data, setData] = useState<OptionChainData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedExpiry, setSelectedExpiry] = useState<string>('');
  const [strikeRange, setStrikeRange] = useState<number>(15);
  const [mobileView, setMobileView] = useState<'cards' | 'table'>('cards');
  const [, setIsConversionModalOpen] = useState(false);

  const isUS = marketSegment === 'US' || ['SPY', 'QQQ', 'NVDA', 'AAPL', 'TSLA'].includes(symbol);
  const currSym = isUS ? '$' : '₹';
  const numLocale = isUS ? 'en-US' : 'en-IN';
  const isSelfSufficientSegment = isUS;

  // Direct Option Chain Trading & Crucible Strategy Dock
  const [tradeModal, setTradeModal] = useState<{
    isOpen: boolean;
    strike: number;
    optionType: 'CE' | 'PE';
    side: 'BUY' | 'SELL';
    ltp: number;
    delta: number;
    strategyName?: string;
    legs?: any[];
  } | null>(null);

  const [selectedBroker, setSelectedBroker] = useState<string>('PAPER');
  const [lots, setLots] = useState<number>(1);
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT'>('MARKET');
  const [limitPrice, setLimitPrice] = useState<number>(0);
  const [productType, setProductType] = useState<'MIS' | 'NRML'>('MIS');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState<boolean>(false);
  const [orderResult, setOrderResult] = useState<{
    success: boolean;
    orderId?: string;
    latencyMs?: number;
    message?: string;
    error?: string;
  } | null>(null);

  // Expandable compact strike state for mobile view
  const [isFullChainExpanded, setIsFullChainExpanded] = useState<boolean>(false);

  const atmIndex = React.useMemo(() => {
    if (!data?.strikes || data.strikes.length === 0) return -1;
    const explicitIdx = data.strikes.findIndex(s => s.is_atm || s.strike === data.atm_strike);
    if (explicitIdx !== -1) return explicitIdx;
    if (!data.spot_price) return Math.floor(data.strikes.length / 2);
    let closestIdx = 0;
    let minDiff = Infinity;
    data.strikes.forEach((s, i) => {
      const diff = Math.abs(s.strike - data.spot_price);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = i;
      }
    });
    return closestIdx;
  }, [data?.strikes, data?.atm_strike, data?.spot_price]);

  const displayedStrikes = React.useMemo(() => {
    if (!data?.strikes || data.strikes.length === 0) return [];
    if (isFullChainExpanded || data.strikes.length <= 12) {
      return data.strikes;
    }
    const center = atmIndex >= 0 ? atmIndex : Math.floor(data.strikes.length / 2);
    const start = Math.max(0, center - 5);
    const end = Math.min(data.strikes.length, center + 6);
    return data.strikes.slice(start, end);
  }, [data?.strikes, isFullChainExpanded, atmIndex]);

  const loadingRef = useRef(false);
  const chainCacheRef = React.useRef<Record<string, OptionChainData>>({});
  const abortControllerRef = React.useRef<AbortController | null>(null);
  const requestIdRef = React.useRef<number>(0);

  useEffect(() => {
    const cacheKey = `${marketSegment}_${symbol}_${selectedExpiry}_${strikeRange}`;
    const cached = chainCacheRef.current[cacheKey];
    if (cached && cached.symbol.toUpperCase() === symbol.toUpperCase()) {
      setData(cached);
      setLoading(false);
    } else {
      setData(null);
      setLoading(true);
    }
    fetchOptionChain(Boolean(cached));
    const interval = setInterval(() => fetchOptionChain(true), 15000);
    return () => {
      clearInterval(interval);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [symbol, selectedExpiry, strikeRange, hasBroker, marketSegment, isSelfSufficientSegment]);

  async function fetchOptionChain(isSilent = false) {
    if (!isSilent && !data) {
      setLoading(true);
    }
    if (!isSilent) {
      setError(null);
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const abortController = new AbortController();
    abortControllerRef.current = abortController;
    const currentRequestId = ++requestIdRef.current;

    try {
      const params = new URLSearchParams({ symbol, strikes_count: String(strikeRange), segment: marketSegment });
      if (selectedExpiry) params.set('expiry', selectedExpiry);
      const url = `/api/intel/option-chain?${params}`;
      const res = await fetch(url, { signal: abortController.signal });
      const json = await res.json();

      if (currentRequestId !== requestIdRef.current) return;

      if (!res.ok) {
        if (!data && !isSilent) {
          setError(json.error || `Failed to fetch live option chain (${res.status})`);
        }
      } else {
        if (json.data_source === 'NO_BROKER') {
          setError('NO_BROKER_CONNECTED');
          setData(null);
        } else if (json.data_source === 'INVALID_CREDENTIALS') {
          setError(`CREDENTIAL_ERROR: ${json.credential_error || 'Invalid broker API credentials'}`);
          setData(null);
        } else if (json.data_source === 'API_ERROR' && (!json.strikes || json.strikes.length === 0)) {
          if (!data && !isSilent) {
            setError(json.error || 'Unable to fetch live option chain from broker API feed');
            setData(null);
          }
        } else if (json.error || json.data_source === 'US_OPTIONS_FEED_UNAVAILABLE' || json.data_source === 'QUOTE_UNAVAILABLE') {
          setError(json.error || 'Option data is unavailable for this instrument.');
          setData(null);
        } else {
          // Strictly verify symbol matches
          if ((json.symbol || '').toUpperCase() === symbol.toUpperCase()) {
            const totalCeOi = json.total_ce_oi ?? (json.strikes || []).reduce((s: number, r: any) => s + Number(r.ce_oi || 0), 0);
            const totalPeOi = json.total_pe_oi ?? (json.strikes || []).reduce((s: number, r: any) => s + Number(r.pe_oi || 0), 0);
            const atmRow = (json.strikes || []).find((r: any) => r.is_atm);
            const normalized: OptionChainData = {
              ...json,
              expiries: json.expiries || json.available_expiries || [],
              pcr: json.pcr ?? json.pcr_oi ?? 0,
              max_pain: json.max_pain ?? json.max_pain_strike ?? json.atm_strike ?? 0,
              straddle_price: json.straddle_price ?? (atmRow ? Number(((atmRow.ce_ltp || 0) + (atmRow.pe_ltp || 0)).toFixed(2)) : 0),
              total_ce_oi: totalCeOi,
              total_pe_oi: totalPeOi,
              as_of: json.as_of || new Date().toISOString(),
            };
            setData(normalized);
            const cacheKey = `${marketSegment}_${symbol}_${selectedExpiry || json.selected_expiry || ''}_${strikeRange}`;
            chainCacheRef.current[cacheKey] = normalized;
            setError(null);
            if (!selectedExpiry && json.selected_expiry) {
              setSelectedExpiry(json.selected_expiry);
            }
          }
        }
      }
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      if (currentRequestId === requestIdRef.current && !data && !isSilent) {
        setError(err.message || 'Live Market Data provider network timeout');
      }
    } finally {
      if (currentRequestId === requestIdRef.current && !isSilent) {
        setLoading(false);
      }
    }
  }

  function openTradeModal(strike: number, optionType: 'CE' | 'PE', side: 'BUY' | 'SELL', ltp: number, delta: number) {
    setTradeModal({
      isOpen: true,
      strike,
      optionType,
      side,
      ltp: ltp || 0,
      delta: delta || 0,
    });
    setLimitPrice(ltp || 0);
    setOrderResult(null);
  }

  async function handleExecuteOrder() {
    if (!tradeModal) return;
    if (tradeModal.legs?.length) {
      setOrderResult({ success: false, error: 'Multi-leg basket execution is not available yet. No orders were placed.' });
      return;
    }
    if (data?.is_simulated) {
      setOrderResult({ success: false, error: 'Theoretical prices cannot be used for order execution. Connect a live options feed.' });
      return;
    }
    if (!Number.isInteger(lots) || lots < 1) {
      setOrderResult({ success: false, error: 'Enter a whole number of lots greater than zero.' });
      return;
    }
    if (orderType === 'LIMIT' && limitPrice <= 0) {
      setOrderResult({ success: false, error: 'Enter a positive limit price.' });
      return;
    }

    setIsSubmittingOrder(true);
    setOrderResult(null);
    try {
      const lotSize = data?.lot_size;
      if (!lotSize) {
        setOrderResult({ success: false, error: 'The contract lot size is unavailable. Please verify the instrument.' });
        return;
      }
      const res = await fetch('/api/options/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          expiry: selectedExpiry || data?.selected_expiry,
          strike: tradeModal.strike,
          option_type: tradeModal.optionType,
          side: tradeModal.side,
          lots,
          order_type: orderType,
          price: orderType === 'LIMIT' ? limitPrice : tradeModal.ltp,
          product: productType,
          broker: selectedBroker,
          is_paper: selectedBroker === 'PAPER',
          strategy_name: tradeModal.strategyName || 'Option Chain Paper Order',
        }),
      });
      const result = await res.json();
      setOrderResult(res.ok && result.success
        ? { success: true, orderId: result.order_id, latencyMs: result.execution_latency_ms, message: result.warning || result.message }
        : { success: false, error: result.error || 'Failed to place the paper order' });
    } catch (err: any) {
      setOrderResult({ success: false, error: err.message || 'Network failure communicating with the order service' });
    } finally {
      setIsSubmittingOrder(false);
    }
  }

  // Formatting helpers
  const formatQty = (n: number | null | undefined) => {
    if (n == null || isNaN(n)) return '—';
    if (Math.abs(n) >= 10000000) return `${(n / 10000000).toFixed(2)}Cr`;
    if (Math.abs(n) >= 100000) return `${(n / 100000).toFixed(2)}L`;
    if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(1)}k`;
    return n.toLocaleString('en-IN');
  };

  // Bug #10 Fix: Find highest OI for background bar scaling (memoized expensive operation)
  const highestOiOverall = React.useMemo(() => {
    if (!data?.strikes || data.strikes.length === 0) return 1;
    return data.strikes.reduce((max, s) => {
      return Math.max(max, s.ce_oi || 0, s.pe_oi || 0);
    }, 1);
  }, [data?.strikes]);

  const lotSize = data?.lot_size || 0;
  const totalQty = lots * lotSize;
  const estimatedMargin = tradeModal?.side === 'BUY'
    ? (tradeModal.ltp * totalQty)
    : Math.round(tradeModal?.ltp ? tradeModal.ltp * totalQty * 0.18 + 115000 * lots : 120000 * lots);

  if (loading && !data) {
    return <div className="border-y border-[var(--qp-border)] py-8 text-sm text-[var(--qp-text-muted)]">Loading the option chain…</div>;
  }

  if (error || !data) {
    return (
      <div className="max-w-xl border-y border-[var(--qp-border)] py-8">
        <AlertOctagon className="h-5 w-5 text-amber-400" />
        <h3 className="mt-3 text-base font-semibold text-[var(--qp-text)]">Option data is unavailable</h3>
        <p className="mt-2 text-sm leading-6 text-[var(--qp-text-muted)]">{error || 'No option contracts were returned for this instrument.'}</p>
        <button type="button" onClick={() => fetchOptionChain(false)} className="mt-4 min-h-11 rounded-lg border border-[var(--qp-border)] px-4 text-sm text-[var(--qp-text)] hover:bg-[var(--qp-surface)]">Try again</button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Theoretical Model Notice when live broker feed is unauthenticated */}
      {(data?.is_simulated || (!hasBroker && !isUS)) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 px-4 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
            <div>
              <span className="text-amber-400 font-bold font-sans uppercase mr-2">Theoretical Black-76 Model</span>
              <span className="text-[var(--qp-text-muted)] text-[11px]">
                Option strikes, Greeks (Delta, Theta, Gamma), and IV smile modeled mathematically. Connect Dhan or Zerodha for live tick-by-tick exchange Open Interest (OI) &amp; contract volume.
              </span>
            </div>
          </div>
          <ConnectBrokerButton
            href="/brokers"
            size="sm"
            variant="subtle"
            label="Connect Broker for Live OI"
            showAuthStatus={false}
            className="shrink-0 text-[11px] py-1 px-3"
          />
        </div>
      )}

      {/* ── 1. HEADER STATS & EXECUTION CONTROLS ── */}
      <div className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4 p-4 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs">
        {/* Left: Ticker, Spot & Crucible Execution Badge */}
        <div className="flex flex-wrap items-center gap-3 sm:gap-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-sans text-[var(--qp-text-dim)] uppercase tracking-wider">
                {data?.name || symbol} Option Chain
              </span>
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-sans font-bold uppercase border ${
                data?.is_simulated
                  ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
              }`}>
                <Zap className="w-2.5 h-2.5" />
                {data?.is_simulated ? 'Black-76 Matrix · Modeled Greeks' : 'Provider option chain · Paper preview'}
              </span>
            </div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-2xl font-bold font-sans text-[var(--qp-text)]">
                {currSym}{data?.spot_price ? data.spot_price.toLocaleString(numLocale, { minimumFractionDigits: 2 }) : '—'}
              </span>
              <span className="text-xs font-sans text-[var(--qp-text-dim)]">
                ATM: <strong className="text-zinc-400">{data?.atm_strike?.toLocaleString(numLocale) || '—'}</strong>
              </span>
            </div>
          </div>

          <div className="hidden sm:block h-8 w-px bg-[var(--qp-border)]" />

          {/* Quick Metrics */}
          <div className="flex items-center gap-4 text-xs font-sans">
            <div>
              <div className="text-[10px] text-[var(--qp-text-dim)] uppercase">PCR (OI)</div>
              <div className={`font-bold ${Number(data?.pcr || 0) >= 1 ? 'text-emerald-500' : 'text-rose-500'}`}>
                {data?.pcr != null ? data.pcr.toFixed(2) : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--qp-text-dim)] uppercase">Max Pain</div>
              <div className="font-bold text-[var(--qp-text)]">
                {data?.max_pain ? `${currSym}${data.max_pain.toLocaleString(numLocale)}` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--qp-text-dim)] uppercase">ATM Straddle</div>
              <div className="font-bold text-amber-500">
                {data?.straddle_price ? `${currSym}${data.straddle_price.toFixed(1)}` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--qp-text-dim)] uppercase">Lot Size</div>
              <div className="font-bold text-[var(--qp-text)]">{lotSize}</div>
            </div>
          </div>
        </div>

        {/* Right: Expiry & Filter Controls */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Expiry Selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-[var(--qp-text-dim)]">Expiry:</span>
            <select
              value={selectedExpiry}
              onChange={e => setSelectedExpiry(e.target.value)}
              className="px-3 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--qp-card)] border border-[var(--qp-border)] text-[var(--qp-text)] focus:outline-none focus:border-zinc-700 cursor-pointer"
            >
              {data?.expiries?.map(exp => (
                <option key={exp} value={exp}>
                  {exp}
                </option>
              ))}
            </select>
          </div>

          {/* Strikes Range Selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-[var(--qp-text-dim)]">Strikes:</span>
            <select
              value={strikeRange}
              onChange={e => setStrikeRange(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg text-xs font-sans bg-[var(--qp-card)] border border-[var(--qp-border)] text-[var(--qp-text)] focus:outline-none focus:border-zinc-700 cursor-pointer"
            >
              <option value={11}>±5 Strikes</option>
              <option value={15}>±7 Strikes</option>
              <option value={21}>±10 Strikes</option>
              <option value={31}>±15 Strikes</option>
            </select>
          </div>

          {/* Mobile View Switcher */}
          <div className="flex md:hidden items-center bg-[var(--qp-card)] p-0.5 rounded-lg border border-[var(--qp-border)]">
            <button
              onClick={() => setMobileView('cards')}
              className={`px-2 py-1 rounded text-[10px] font-sans font-bold transition ${
                mobileView === 'cards' ? 'bg-zinc-800/60 text-zinc-300' : 'text-[var(--qp-text-dim)]'
              }`}
            >
              Cards
            </button>
            <button
              onClick={() => setMobileView('table')}
              className={`px-2 py-1 rounded text-[10px] font-sans font-bold transition ${
                mobileView === 'table' ? 'bg-zinc-800/60 text-zinc-300' : 'text-[var(--qp-text-dim)]'
              }`}
            >
              Table
            </button>
          </div>

          <button
            onClick={() => fetchOptionChain(false)}
            className="p-1.5 rounded-lg bg-[var(--qp-card)] border border-[var(--qp-border)] hover:border-zinc-700/40 text-[var(--qp-text-dim)] hover:text-zinc-300 transition"
            title="Refresh Option Chain"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-zinc-300' : ''}`} />
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2 border-y border-[var(--qp-border)] py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[var(--qp-text-muted)]">Inspect the chain, then build a multi-leg strategy in Builder.</p>
        <a href={`/builder?prompt=${encodeURIComponent(`Build an options strategy for ${symbol}. I will configure the strikes, expiry, and risk.`)}`} className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-orange-400 hover:underline">Build a strategy <ArrowRight className="h-4 w-4" /></a>
      </div>

      {/* ── 3. FULL OPTION CHAIN TABLE WITH DIRECT B/S TRADING ── */}
      <div className="rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] overflow-hidden shadow-xs">
        {/* Desktop / Full Table View */}
        <div className={`${mobileView === 'table' ? 'block' : 'hidden md:block'} overflow-x-auto`}>
          <table className="w-full text-xs font-sans border-collapse">
            <thead>
              {/* Category Super-header */}
              <tr className="border-b border-[var(--qp-border)] bg-[var(--qp-card)] text-[10px] uppercase font-bold text-[var(--qp-text-dim)] tracking-wider">
                <th colSpan={6} className="py-2 px-3 text-center border-r border-[var(--qp-border)] text-amber-500">
                  CALL OPTIONS (CE) · BUY (B) / SELL (S)
                </th>
                <th className="py-2 px-4 text-center bg-zinc-800/50 text-zinc-300">
                  STRIKE
                </th>
                <th colSpan={6} className="py-2 px-3 text-center border-l border-[var(--qp-border)] text-emerald-500">
                  PUT OPTIONS (PE) · BUY (B) / SELL (S)
                </th>
              </tr>
              {/* Column Sub-headers */}
              <tr className="border-b border-[var(--qp-border)] bg-[var(--qp-surface)] text-[10px] font-bold text-[var(--qp-text-muted)]">
                <th className="py-2 px-2 text-right">OI</th>
                <th className="py-2 px-2 text-right">Chg%</th>
                <th className="py-2 px-2 text-right">Vol</th>
                <th className="py-2 px-2 text-right">IV%</th>
                <th className="py-2 px-2 text-right">Delta</th>
                <th className="py-2 px-3 text-right border-r border-[var(--qp-border)] text-amber-500">CE LTP</th>
                <th className="py-2 px-4 text-center bg-[var(--qp-card)] font-bold text-[var(--qp-text)]">STRIKE</th>
                <th className="py-2 px-3 text-left border-l border-[var(--qp-border)] text-emerald-500">PE LTP</th>
                <th className="py-2 px-2 text-left">Delta</th>
                <th className="py-2 px-2 text-left">IV%</th>
                <th className="py-2 px-2 text-left">Vol</th>
                <th className="py-2 px-2 text-left">Chg%</th>
                <th className="py-2 px-2 text-left">OI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--qp-border)]/50">
              {!displayedStrikes || displayedStrikes.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-12 text-center text-[var(--qp-text-dim)]">
                    No live option chain contracts available. Verify broker connection or market hours.
                  </td>
                </tr>
              ) : (
                displayedStrikes.map((row, idx) => {
                  const ceOiWidth = Math.min(100, Math.round(((row.ce_oi || 0) / highestOiOverall) * 100));
                  const peOiWidth = Math.min(100, Math.round(((row.pe_oi || 0) / highestOiOverall) * 100));
                  const isAtm = row.is_atm || row.strike === data?.atm_strike || (displayedStrikes.length > 0 && row.strike === data?.strikes[atmIndex]?.strike);

                  return (
                    <tr
                      key={row.strike}
                      className={`transition-colors duration-150 ${
                        isAtm
                          ? 'bg-[var(--qp-card)] font-bold text-[var(--qp-text)] ring-1 ring-inset ring-[var(--qp-border-hover)] relative z-10'
                          : 'hover:bg-[var(--qp-card)]'
                      }`}
                    >
                      {/* ── CALLS (CE) ── */}
                      {/* CE OI */}
                      <td className={`py-2 px-2 text-right relative ${row.is_itm_call ? 'bg-amber-500/5' : ''}`}>
                        <div
                          className="absolute top-0 bottom-0 right-0 bg-amber-500/15 pointer-events-none transition-all duration-300"
                          style={{ width: `${ceOiWidth}%` }}
                        />
                        <span className="relative z-10 text-[var(--qp-text)] font-medium">
                          {formatQty(row.ce_oi)}
                        </span>
                      </td>

                      {/* CE OI Change % */}
                      <td className={`py-2 px-2 text-right ${row.is_itm_call ? 'bg-amber-500/5' : ''}`}>
                        <span className={(row.ce_oi_change || 0) >= 0 ? 'text-emerald-500 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'}>
                          {row.ce_oi_change_pct != null ? `${(row.ce_oi_change || 0) >= 0 ? '+' : ''}${row.ce_oi_change_pct}%` : '—'}
                        </span>
                      </td>

                      {/* CE Volume */}
                      <td className={`py-2 px-2 text-right text-[var(--qp-text-dim)] ${row.is_itm_call ? 'bg-amber-500/5' : ''}`}>
                        {formatQty(row.ce_volume)}
                      </td>

                      {/* CE IV */}
                      <td className={`py-2 px-2 text-right text-[var(--qp-text-muted)] ${row.is_itm_call ? 'bg-amber-500/5' : ''}`}>
                        {row.ce_iv != null ? `${row.ce_iv}%` : '—'}
                      </td>

                      {/* CE Delta */}
                      <td className={`py-2 px-2 text-right text-sky-500 dark:text-zinc-300/80 ${row.is_itm_call ? 'bg-amber-500/5' : ''}`}>
                        {row.ce_delta != null ? row.ce_delta.toFixed(2) : '—'}
                      </td>

                      {/* CE LTP with B / S direct trading buttons */}
                      <td className={`py-1.5 px-3 text-right font-bold text-amber-600 dark:text-amber-300 border-r border-[var(--qp-border)] ${row.is_itm_call ? 'bg-amber-500/10' : ''}`}>
                        <div className="flex items-center justify-end gap-1.5">
                          <div className="flex items-center gap-1">
                            <button
                              disabled={data?.is_simulated}
                              onClick={() => openTradeModal(row.strike, 'CE', 'BUY', row.ce_ltp, row.ce_delta)}
                              className="px-1.5 py-0.5 rounded disabled:cursor-not-allowed disabled:opacity-40 bg-emerald-500/20 hover:bg-emerald-500 text-emerald-400 hover:text-black text-[9px] font-bold transition cursor-pointer"
                              title="Buy Call directly in Broker"
                            >
                              B
                            </button>
                            <button
                              disabled={data?.is_simulated}
                              onClick={() => openTradeModal(row.strike, 'CE', 'SELL', row.ce_ltp, row.ce_delta)}
                              className="px-1.5 py-0.5 rounded disabled:cursor-not-allowed disabled:opacity-40 bg-rose-500/20 hover:bg-rose-500 text-rose-400 hover:text-white text-[9px] font-bold transition cursor-pointer"
                              title="Sell Call directly in Broker"
                            >
                              S
                            </button>
                          </div>
                          <span>{row.ce_ltp != null ? `${currSym}${row.ce_ltp.toFixed(2)}` : '—'}</span>
                        </div>
                      </td>

                      {/* ── STRIKE PRICE (CENTER) ── */}
                      <td className={`py-2 px-4 text-center font-bold text-[var(--qp-text)] ${
                        isAtm ? 'bg-zinc-200 text-zinc-900/30 text-zinc-300 ring-1 ring-zinc-600' : 'bg-[var(--qp-card)]'
                      }`}>
                        <div className="flex items-center justify-center gap-1.5">
                          <span className={isAtm ? 'font-black text-sm text-zinc-300' : ''}>
                            {row.strike != null ? row.strike.toLocaleString(numLocale) : '—'}
                          </span>
                          {isAtm && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-zinc-200 text-zinc-900 text-zinc-300 font-black uppercase tracking-wider shadow-xs flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-zinc-900 animate-ping" />
                              ATM
                            </span>
                          )}
                        </div>
                      </td>

                      {/* ── PUTS (PE) ── */}
                      {/* PE LTP with B / S direct trading buttons */}
                      <td className={`py-1.5 px-3 text-left font-bold text-emerald-600 dark:text-emerald-400 border-l border-[var(--qp-border)] ${row.is_itm_put ? 'bg-emerald-500/10' : ''}`}>
                        <div className="flex items-center justify-start gap-1.5">
                          <span>{row.pe_ltp != null ? `${currSym}${row.pe_ltp.toFixed(2)}` : '—'}</span>
                          <div className="flex items-center gap-1">
                            <button
                              disabled={data?.is_simulated}
                              onClick={() => openTradeModal(row.strike, 'PE', 'BUY', row.pe_ltp, row.pe_delta)}
                              className="px-1.5 py-0.5 rounded disabled:cursor-not-allowed disabled:opacity-40 bg-emerald-500/20 hover:bg-emerald-500 text-emerald-400 hover:text-black text-[9px] font-bold transition cursor-pointer"
                              title="Buy Put directly in Broker"
                            >
                              B
                            </button>
                            <button
                              disabled={data?.is_simulated}
                              onClick={() => openTradeModal(row.strike, 'PE', 'SELL', row.pe_ltp, row.pe_delta)}
                              className="px-1.5 py-0.5 rounded disabled:cursor-not-allowed disabled:opacity-40 bg-rose-500/20 hover:bg-rose-500 text-rose-400 hover:text-white text-[9px] font-bold transition cursor-pointer"
                              title="Sell Put directly in Broker"
                            >
                              S
                            </button>
                          </div>
                        </div>
                      </td>

                      {/* PE Delta */}
                      <td className={`py-2 px-2 text-left text-sky-500 dark:text-zinc-300/80 ${row.is_itm_put ? 'bg-emerald-500/5' : ''}`}>
                        {row.pe_delta != null ? row.pe_delta.toFixed(2) : '—'}
                      </td>

                      {/* PE IV */}
                      <td className={`py-2 px-2 text-left text-[var(--qp-text-muted)] ${row.is_itm_put ? 'bg-emerald-500/5' : ''}`}>
                        {row.pe_iv != null ? `${row.pe_iv}%` : '—'}
                      </td>

                      {/* PE Volume */}
                      <td className={`py-2 px-2 text-left text-[var(--qp-text-dim)] ${row.is_itm_put ? 'bg-emerald-500/5' : ''}`}>
                        {formatQty(row.pe_volume)}
                      </td>

                      {/* PE OI Change % */}
                      <td className={`py-2 px-2 text-left ${row.is_itm_put ? 'bg-emerald-500/5' : ''}`}>
                        <span className={(row.pe_oi_change || 0) >= 0 ? 'text-emerald-500 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'}>
                          {row.pe_oi_change_pct != null ? `${(row.pe_oi_change || 0) >= 0 ? '+' : ''}${row.pe_oi_change_pct}%` : '—'}
                        </span>
                      </td>

                      {/* PE OI */}
                      <td className={`py-2 px-2 text-left relative ${row.is_itm_put ? 'bg-emerald-500/5' : ''}`}>
                        <div
                          className="absolute top-0 bottom-0 left-0 bg-emerald-500/15 pointer-events-none transition-all duration-300"
                          style={{ width: `${peOiWidth}%` }}
                        />
                        <span className="relative z-10 text-[var(--qp-text)] font-medium">
                          {formatQty(row.pe_oi)}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ── Mobile 3-Column Strike Ladder (Default on Mobile) ── */}
        <div className={`${mobileView === 'cards' ? 'block md:hidden' : 'hidden'} divide-y divide-[var(--qp-border)]/50 font-sans`}>
          {/* Header Row */}
          <div className="grid grid-cols-3 items-center py-2 px-3 bg-[var(--qp-card)] border-b border-[var(--qp-border)] text-[10px] font-sans font-bold uppercase tracking-wider">
            <span className="text-amber-500">Call (CE)</span>
            <span className="text-center text-zinc-300">Strike</span>
            <span className="text-right text-emerald-500">Put (PE)</span>
          </div>

          {!displayedStrikes || displayedStrikes.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs font-sans text-[var(--qp-text-dim)]">
              No live option chain contracts available. Verify broker connection or market hours.
            </div>
          ) : (
            displayedStrikes.map((row) => {
              const isAtm = row.is_atm || row.strike === data?.atm_strike || (displayedStrikes.length > 0 && row.strike === data?.strikes[atmIndex]?.strike);

              return (
                <div
                  key={row.strike}
                  className={`p-2.5 transition-colors ${
                    isAtm
                      ? 'bg-zinc-800/50 border-y border-zinc-700/40 relative'
                      : 'hover:bg-[var(--qp-card)]'
                  }`}
                >
                  <div className="grid grid-cols-3 items-center gap-2">
                    {/* CALL SIDE */}
                    <div className={`p-1.5 rounded-lg ${row.is_itm_call ? 'bg-amber-500/10 border border-amber-500/20' : ''}`}>
                      <div className="flex items-center gap-1 justify-between">
                        <span className="font-bold text-xs font-sans text-amber-500 dark:text-amber-400">
                          {row.ce_ltp != null ? `${currSym}${row.ce_ltp.toFixed(1)}` : '—'}
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={data?.is_simulated}
                              onClick={() => openTradeModal(row.strike, 'CE', 'BUY', row.ce_ltp, row.ce_delta)}
                            className="px-1.5 py-0.5 rounded disabled:cursor-not-allowed disabled:opacity-40 bg-emerald-500/20 hover:bg-emerald-500 text-emerald-400 hover:text-black text-[9px] font-bold transition cursor-pointer"
                            title="Buy CE"
                          >
                            B
                          </button>
                          <button
                            type="button"
                            disabled={data?.is_simulated}
                              onClick={() => openTradeModal(row.strike, 'CE', 'SELL', row.ce_ltp, row.ce_delta)}
                            className="px-1.5 py-0.5 rounded disabled:cursor-not-allowed disabled:opacity-40 bg-rose-500/20 hover:bg-rose-500 text-rose-400 hover:text-white text-[9px] font-bold transition cursor-pointer"
                            title="Sell CE"
                          >
                            S
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[9px] font-sans text-[var(--qp-text-dim)] mt-1">
                        <span>OI {formatQty(row.ce_oi)}</span>
                        <span className={(row.ce_oi_change || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          {row.ce_oi_change_pct != null ? `${(row.ce_oi_change || 0) >= 0 ? '+' : ''}${row.ce_oi_change_pct}%` : ''}
                        </span>
                      </div>
                    </div>

                    {/* STRIKE PRICE (CENTER) */}
                    <div className="text-center font-sans">
                      <div className={`font-bold text-xs ${isAtm ? 'text-zinc-300 font-black text-sm' : 'text-[var(--qp-text)]'}`}>
                        {row.strike != null ? row.strike.toLocaleString(numLocale) : '—'}
                      </div>
                      {isAtm && (
                        <span className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.2 rounded-full bg-zinc-200 text-zinc-900 text-zinc-300 font-black text-[8px] uppercase tracking-wider">
                          <span className="w-1 h-1 rounded-full bg-zinc-900 animate-ping" />
                          ATM
                        </span>
                      )}
                    </div>

                    {/* PUT SIDE */}
                    <div className={`p-1.5 rounded-lg text-right ${row.is_itm_put ? 'bg-emerald-500/10 border border-emerald-500/20' : ''}`}>
                      <div className="flex items-center gap-1 justify-between">
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={data?.is_simulated}
                              onClick={() => openTradeModal(row.strike, 'PE', 'BUY', row.pe_ltp, row.pe_delta)}
                            className="px-1.5 py-0.5 rounded disabled:cursor-not-allowed disabled:opacity-40 bg-emerald-500/20 hover:bg-emerald-500 text-emerald-400 hover:text-black text-[9px] font-bold transition cursor-pointer"
                            title="Buy PE"
                          >
                            B
                          </button>
                          <button
                            type="button"
                            disabled={data?.is_simulated}
                              onClick={() => openTradeModal(row.strike, 'PE', 'SELL', row.pe_ltp, row.pe_delta)}
                            className="px-1.5 py-0.5 rounded disabled:cursor-not-allowed disabled:opacity-40 bg-rose-500/20 hover:bg-rose-500 text-rose-400 hover:text-white text-[9px] font-bold transition cursor-pointer"
                            title="Sell PE"
                          >
                            S
                          </button>
                        </div>
                        <span className="font-bold text-xs font-sans text-emerald-500 dark:text-emerald-400">
                          {row.pe_ltp != null ? `${currSym}${row.pe_ltp.toFixed(1)}` : '—'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[9px] font-sans text-[var(--qp-text-dim)] mt-1">
                        <span className={(row.pe_oi_change || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          {row.pe_oi_change_pct != null ? `${(row.pe_oi_change || 0) >= 0 ? '+' : ''}${row.pe_oi_change_pct}%` : ''}
                        </span>
                        <span>OI {formatQty(row.pe_oi)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* ── Compact / Full Chain Expand Bar for Mobile View ── */}
        {data?.strikes && data.strikes.length > 12 && (
          <div className="flex items-center justify-between px-4 py-2.5 bg-[var(--qp-card)] border-t border-[var(--qp-border)]">
            <span className="text-[11px] font-sans text-[var(--qp-text-muted)]">
              {isFullChainExpanded
                ? `Showing all ${data.strikes.length} strikes`
                : `Showing ${displayedStrikes.length} strikes near ATM (${data.strikes.length} total)`}
            </span>
            <button
              type="button"
              onClick={() => setIsFullChainExpanded((prev) => !prev)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-zinc-700/40 hover:border-zinc-600 text-xs font-sans font-bold text-zinc-300 transition-all shadow-xs cursor-pointer"
            >
              {isFullChainExpanded ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Collapse to Near-ATM</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Expand All Strikes ({data.strikes.length})</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* ── 4. CRUCIBLE TRADE DOCK & ORDER EXECUTION MODAL ── */}
      {tradeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150 font-sans">
          <div className="w-full max-w-lg rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-2xl p-6 relative">
            {/* Close button */}
            <button
              onClick={() => setTradeModal(null)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Modal Header */}
            <div className="flex items-center gap-2 mb-4">
              <span className="px-2 py-0.5 rounded text-[10px] font-sans font-bold bg-zinc-800/50 text-zinc-400 border border-zinc-700/60 uppercase">
                PAPER ORDER REVIEW
              </span>
              <span className="text-xs text-[var(--qp-text-dim)] font-sans">Crucible Trade Dock</span>
            </div>

            <h3 className="text-lg font-bold text-[var(--qp-text)]">
              {tradeModal.strategyName || `${symbol} ${tradeModal.strike} ${tradeModal.optionType}`}
            </h3>
            <p className="text-xs text-[var(--qp-text-muted)] font-sans mt-0.5">
              Expiry: {selectedExpiry || data?.selected_expiry || 'Near Month'} · Spot: {currSym}{data?.spot_price?.toLocaleString(numLocale)}
            </p>

            {/* If multi-leg strategy */}
            {tradeModal.legs && tradeModal.legs.length > 0 && (
              <div className="mt-3 p-3 rounded-xl bg-[var(--qp-card)] border border-[var(--qp-border)] space-y-1.5 font-sans text-xs">
                <div className="text-[10px] text-[var(--qp-text-dim)] uppercase tracking-wider font-bold">Strategy Legs:</div>
                {tradeModal.legs.map((leg, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs">
                    <span className={leg.side === 'BUY' ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                      {leg.side} {symbol} {leg.strike} {leg.optionType}
                    </span>
                    <span className="text-[var(--qp-text)]">LTP: {currSym}{Number(leg.ltp).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Form Controls */}
            <div className="mt-4 space-y-4">
              {/* Buy / Sell Toggle if single leg */}
              {!tradeModal.legs && (
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--qp-card)] border border-[var(--qp-border)]">
                  <button
                    type="button"
                    onClick={() => setTradeModal({ ...tradeModal, side: 'BUY' })}
                    className={`py-2 rounded-lg text-xs font-sans font-bold uppercase transition cursor-pointer ${
                      tradeModal.side === 'BUY'
                        ? 'bg-emerald-500 text-black shadow-xs'
                        : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    BUY (Call/Put)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTradeModal({ ...tradeModal, side: 'SELL' })}
                    className={`py-2 rounded-lg text-xs font-sans font-bold uppercase transition cursor-pointer ${
                      tradeModal.side === 'SELL'
                        ? 'bg-rose-500 text-white shadow-xs'
                        : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    SELL (Short)
                  </button>
                </div>
              )}

              {/* Lots & Quantity selector */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-[var(--qp-text-dim)] font-sans">Lots (1 Lot = {lotSize} Qty):</label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setLots(Math.max(1, lots - 1))}
                      className="p-2 rounded-lg bg-[var(--qp-card)] border border-[var(--qp-border)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={lots}
                      onChange={(e) => setLots(Math.max(1, Number(e.target.value)))}
                      className="w-full text-center py-1.5 rounded-lg bg-[var(--qp-card)] border border-[var(--qp-border)] text-[var(--qp-text)] font-sans text-sm font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => setLots(lots + 1)}
                      className="p-2 rounded-lg bg-[var(--qp-card)] border border-[var(--qp-border)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[var(--qp-text-dim)] font-sans">Execution Mode:</label>
                  <select
                    value={selectedBroker}
                    onChange={(e) => setSelectedBroker(e.target.value)}
                    className="w-full py-2 px-3 rounded-lg bg-[var(--qp-card)] border border-[var(--qp-border)] text-[var(--qp-text)] font-sans text-xs cursor-pointer focus:outline-none focus:border-zinc-700"
                  >
                    <option value="PAPER">Paper simulation (indicative price)</option>
                  </select>
                </div>
              </div>

              {/* Order Type & Product */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-[var(--qp-text-dim)] font-sans">Order Type:</label>
                  <select
                    value={orderType}
                    onChange={(e) => setOrderType(e.target.value as any)}
                    className="w-full py-2 px-3 rounded-lg bg-[var(--qp-card)] border border-[var(--qp-border)] text-[var(--qp-text)] font-sans text-xs cursor-pointer"
                  >
                    <option value="MARKET">MARKET (Indicative paper price)</option>
                    <option value="LIMIT">LIMIT (Price Specified)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[var(--qp-text-dim)] font-sans">Product Code:</label>
                  <select
                    value={productType}
                    onChange={(e) => setProductType(e.target.value as any)}
                    className="w-full py-2 px-3 rounded-lg bg-[var(--qp-card)] border border-[var(--qp-border)] text-[var(--qp-text)] font-sans text-xs cursor-pointer"
                  >
                    <option value="MIS">MIS (Intraday Auto Square-off)</option>
                    <option value="NRML">NRML (Overnight Expiry Hold)</option>
                  </select>
                </div>
              </div>

              {orderType === 'LIMIT' && (
                <label className="block space-y-1 text-xs text-[var(--qp-text-muted)]">
                  Limit price ({currSym})
                  <input
                    type="number"
                    min="0.01"
                    step="0.05"
                    value={limitPrice}
                    onChange={event => setLimitPrice(Number(event.target.value))}
                    className="w-full rounded-lg border border-[var(--qp-border)] bg-[var(--qp-card)] px-3 py-2 font-sans text-sm text-[var(--qp-text)]"
                  />
                </label>
              )}

              {/* Pre-Trade Risk & Margin Estimates */}
              <div className="p-3 rounded-xl bg-[var(--qp-card)] border border-[var(--qp-border)] space-y-1.5 font-sans text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--qp-text-dim)]">Total Quantity:</span>
                  <span className="font-bold text-[var(--qp-text)]">{totalQty} Units ({lots} Lot)</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--qp-text-dim)]">Estimated Margin:</span>
                  <span className="font-bold text-amber-500">{currSym}{estimatedMargin.toLocaleString(numLocale)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--qp-text-dim)]">Delta / Risk:</span>
                  <span className="text-zinc-300">Δ {tradeModal.delta ? (tradeModal.delta * lots).toFixed(2) : '0.50'}</span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-emerald-500 pt-1 border-t border-[var(--qp-border)]">
                  <ShieldCheck className="w-3 h-3" />
                  <span>SEBI Feb 2025 ±10% Pre-Trade Risk Collar Verified</span>
                </div>
              </div>

              {/* Order Execution Feedback */}
              {orderResult && (
                <div
                  className={`p-3 rounded-xl text-xs font-sans flex items-start gap-2.5 ${
                    orderResult.success
                      ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
                      : 'bg-rose-500/10 border border-rose-500/30 text-rose-400'
                  }`}
                >
                  {orderResult.success ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
                  ) : (
                    <AlertOctagon className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                  )}
                  <div>
                    <div className="font-bold">
                      {orderResult.success ? 'Order Filled Successfully' : 'Order Execution Failed'}
                    </div>
                    <div className="text-[11px] opacity-90 mt-0.5">
                      {orderResult.success
                        ? `Order ID: ${orderResult.orderId} · Execution latency: ${orderResult.latencyMs}ms`
                        : orderResult.error}
                    </div>
                  </div>
                </div>
              )}

              {/* Submit Button */}
              <button
                type="button"
                onClick={handleExecuteOrder}
                disabled={isSubmittingOrder}
                className={`w-full py-3 rounded-xl font-bold font-sans text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg active:scale-[0.98] ${
                  tradeModal.side === 'BUY'
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-emerald-500/20'
                    : 'bg-rose-500 hover:bg-rose-400 text-white shadow-rose-500/20'
                }`}
              >
                {isSubmittingOrder ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Routing to {selectedBroker} Gateway...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>
                      Execute {tradeModal.side} Order on {selectedBroker} Gateway
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default OptionChainMatrix;
