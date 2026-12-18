'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Search,
  Plus,
  Check,
  RefreshCw,
  AlertCircle,
  ChevronDown,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { triggerHaptic } from '@/lib/haptics';
import type { DetailedAssetItem } from '@/lib/portfolio/etf-catalog-data';

export type UniverseIndexFilter =
  | 'NIFTY50'
  | 'NIFTY100'
  | 'NIFTY500'
  | 'MIDCAP150'
  | 'ETFS'
  | 'SP500'
  | 'NASDAQ100'
  | 'USETFS'
  | 'ALL';

export interface LiveUniverseInstrument {
  id: string;
  symbol: string;
  name: string;
  type: 'EQ' | 'ETF';
  sector?: string | null;
  ltp: number | null;
  lastClose?: number | null;
  changePct: number | null;
  volume: number | null;
  fiftyTwoWeekHigh?: number | null;
  fiftyTwoWeekLow?: number | null;
  peRatio?: number | null;
  pbRatio?: number | null;
  dividendYieldPct?: number | null;
  expenseRatioPct?: number | null;
  beta?: number | null;
  quoteSource?: string;
  updatedAt?: string | null;
  fundamentalsSource?: string;
  fundamentalsAsOf?: string | null;
}

export interface ETFCatalogProps {
  marketRegime?: 'IN' | 'US';
  onAddToPortfolio?: {
    bivarianceHack(asset: LiveUniverseInstrument & DetailedAssetItem): void;
  }['bivarianceHack'];
  selectedAssetIds?: string[];
  selectedSymbols?: string[];
  className?: string;
}

const IN_INDEX_PILLS: { id: UniverseIndexFilter; label: string }[] = [
  { id: 'NIFTY50', label: 'NIFTY 50' },
  { id: 'NIFTY100', label: 'NIFTY 100' },
  { id: 'NIFTY500', label: 'NIFTY 500' },
  { id: 'MIDCAP150', label: 'MIDCAP 150' },
  { id: 'ETFS', label: 'ETFs' },
  { id: 'ALL', label: 'All NSE' },
];

const US_INDEX_PILLS: { id: UniverseIndexFilter; label: string }[] = [
  { id: 'SP500', label: 'S&P 500' },
  { id: 'NASDAQ100', label: 'NASDAQ 100' },
  { id: 'USETFS', label: 'US ETFs' },
  { id: 'ALL', label: 'All US' },
];

function formatVolume(vol: number | null, isUS: boolean): string {
  if (vol === null || !Number.isFinite(vol) || vol < 0) return '—';
  if (isUS) {
    if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
    if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
    if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)}K`;
    return vol.toLocaleString('en-US');
  }
  if (vol >= 10_000_000) return `${(vol / 10_000_000).toFixed(2)}Cr`;
  if (vol >= 100_000) return `${(vol / 100_000).toFixed(2)}L`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)}K`;
  return vol.toLocaleString('en-IN');
}

function formatLtp(ltp: number | null, isUS: boolean): string {
  if (ltp === null || !Number.isFinite(ltp) || ltp <= 0) return '—';
  const symbol = isUS ? '$' : '₹';
  const locale = isUS ? 'en-US' : 'en-IN';
  return `${symbol}${ltp.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function toFiniteOrNull(val: unknown, positiveOnly = false): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  if (positiveOnly && val <= 0) return null;
  return val;
}

function formatSourceLabel(source?: string): string {
  if (!source || source === 'UNAVAILABLE') return 'Unavailable';
  if (source === 'NSE_OFFICIAL_MCP') return 'NSE MCP';
  if (source === 'ALPACA_SNAPSHOT') return 'Alpaca';
  if (source === 'VERIFIED_US_SNAPSHOT') return 'US Snapshot';
  return source;
}

function formatAsOfTime(iso: string | null | undefined, isUS: boolean): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString(isUS ? 'en-US' : 'en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function normalizeInstrument(raw: Record<string, unknown>): LiveUniverseInstrument {
  const symbol = String(raw.symbol ?? '').trim().toUpperCase();
  const name = String(raw.name ?? raw.companyName ?? symbol).trim();
  const rawType = String(raw.type ?? raw.instrumentType ?? 'EQ').toUpperCase();
  const type: 'EQ' | 'ETF' = rawType === 'ETF' ? 'ETF' : 'EQ';

  const rawLtp = raw.ltp ?? raw.lastTradedPrice ?? raw.price;
  const ltp =
    typeof rawLtp === 'number' && Number.isFinite(rawLtp) && rawLtp > 0 ? rawLtp : null;

  const rawLastClose = raw.lastClose ?? raw.last_close ?? raw.preClosePrice ?? raw.previousClose;
  const lastClose =
    typeof rawLastClose === 'number' && Number.isFinite(rawLastClose) && rawLastClose > 0
      ? rawLastClose
      : null;

  const rawChg = raw.changePct ?? raw.perChange ?? raw.pChange;
  const changePct =
    typeof rawChg === 'number' && Number.isFinite(rawChg) ? rawChg : null;

  const rawVol = raw.volume ?? raw.totalTradedVolume;
  const volume =
    typeof rawVol === 'number' && Number.isFinite(rawVol) && rawVol >= 0 ? rawVol : null;

  return {
    id: String(raw.id ?? symbol),
    symbol,
    name,
    type,
    sector: typeof raw.sector === 'string' && raw.sector.trim() ? raw.sector.trim() : null,
    ltp,
    lastClose,
    changePct,
    volume,
    fiftyTwoWeekHigh: toFiniteOrNull(raw.fiftyTwoWeekHigh, true),
    fiftyTwoWeekLow: toFiniteOrNull(raw.fiftyTwoWeekLow, true),
    peRatio: toFiniteOrNull(raw.peRatio, true),
    pbRatio: toFiniteOrNull(raw.pbRatio, true),
    dividendYieldPct: toFiniteOrNull(raw.dividendYieldPct),
    expenseRatioPct: toFiniteOrNull(raw.expenseRatioPct),
    beta: toFiniteOrNull(raw.beta),
    quoteSource: typeof raw.quoteSource === 'string' ? raw.quoteSource : undefined,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
    fundamentalsSource:
      typeof raw.fundamentalsSource === 'string' ? raw.fundamentalsSource : undefined,
    fundamentalsAsOf:
      typeof raw.fundamentalsAsOf === 'string' ? raw.fundamentalsAsOf : null,
  };
}

export function ETFCatalog({
  marketRegime = 'IN',
  onAddToPortfolio,
  selectedAssetIds = [],
  selectedSymbols = [],
  className,
}: ETFCatalogProps) {
  const isUS = marketRegime === 'US';
  const indexPills = isUS ? US_INDEX_PILLS : IN_INDEX_PILLS;
  const currencySymbol = isUS ? '$' : '₹';

  const [activeIndex, setActiveIndex] = useState<UniverseIndexFilter>(
    isUS ? 'SP500' : 'NIFTY50'
  );
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  const [instruments, setInstruments] = useState<LiveUniverseInstrument[]>([]);
  const [totalAvailable, setTotalAvailable] = useState<number | null>(null);

  // Reset active index when marketRegime switches between IN and US
  useEffect(() => {
    setActiveIndex(isUS ? 'SP500' : 'NIFTY50');
    setSearchInput('');
    setDebouncedQuery('');
    setInstruments([]);
  }, [isUS]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [justAddedSymbol, setJustAddedSymbol] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchUniverse = useCallback(
    async (
      indexFilter: UniverseIndexFilter,
      query: string,
      opts?: { offset?: number; limit?: number; append?: boolean }
    ) => {
      const append = Boolean(opts?.append);
      const offset = opts?.offset ?? 0;
      const limit = opts?.limit ?? (query ? 25 : 4);

      if (!append && abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      if (!append) {
        abortRef.current = controller;
        setIsLoading(true);
      } else {
        setIsLoadingMore(true);
      }
      setError(null);

      try {
        const params = new URLSearchParams({
          market: isUS ? 'US' : 'IN',
          index: indexFilter,
          limit: String(limit),
          offset: String(offset),
        });
        if (query) {
          params.set('q', query);
        }

        const res = await fetch(`/api/portfolio/live-universe?${params.toString()}`, {
          signal: controller.signal,
          cache: 'no-store',
        });

        if (!res.ok) {
          throw new Error(`${isUS ? 'US' : 'NSE'} universe request failed (${res.status})`);
        }

        const data = await res.json();
        const rawList: Record<string, unknown>[] = Array.isArray(data.instruments)
          ? data.instruments
          : Array.isArray(data.items)
            ? data.items
            : Array.isArray(data.data)
              ? data.data
              : [];

        const normalized = rawList
          .map(normalizeInstrument)
          .filter((item) => item.symbol.length > 0);

        setInstruments((prev) => {
          if (!append) return normalized;
          const seen = new Set(prev.map((p) => p.symbol));
          const merged = [...prev];
          for (const item of normalized) {
            if (!seen.has(item.symbol)) {
              seen.add(item.symbol);
              merged.push(item);
            }
          }
          return merged;
        });
        setTotalAvailable(
          typeof data.total === 'number'
            ? data.total
            : typeof data.totalCount === 'number'
              ? data.totalCount
              : normalized.length
        );
        setLastUpdated(
          new Date().toLocaleTimeString(isUS ? 'en-US' : 'en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          })
        );
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : `Unable to load ${isUS ? 'US' : 'NSE'} instruments`;
        setError(message);
      } finally {
        if (!controller.signal.aborted) {
          if (append) {
            setIsLoadingMore(false);
          } else {
            setIsLoading(false);
          }
        }
      }
    },
    [isUS]
  );

  useEffect(() => {
    fetchUniverse(activeIndex, debouncedQuery);
    return () => {
      abortRef.current?.abort();
    };
  }, [activeIndex, debouncedQuery, fetchUniverse]);

  const handleAdd = (asset: LiveUniverseInstrument) => {
    triggerHaptic('medium');
    setJustAddedSymbol(asset.symbol);
    setTimeout(() => setJustAddedSymbol(null), 1000);
    onAddToPortfolio?.(asset as LiveUniverseInstrument & DetailedAssetItem);
  };

  const selectedSet = new Set([
    ...selectedAssetIds.map((s) => s.toUpperCase()),
    ...selectedSymbols.map((s) => s.toUpperCase()),
  ]);

  // When no live ticks are available (weekends / after-hours), fall back to Last Close
  const anyLiveLtp = instruments.some((i) => i.ltp !== null);
  const anyLastClose = instruments.some((i) => (i.lastClose ?? null) !== null);
  const priceColumnIsLastClose = instruments.length > 0 && !anyLiveLtp && anyLastClose;

  return (
    <div className={cn('space-y-3 font-sans select-none', className)}>
      {/* ── Search & Refresh Bar ── */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--qp-text-dim)] pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={
              isUS
                ? 'Search US equities & ETFs (e.g. AAPL, NVDA, SPY, QQQ)...'
                : 'Search NSE equities & ETFs (e.g. RELIANCE, HDFCBANK, NIFTYBEES)...'
            }
            className="w-full pl-8 pr-8 py-1.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)] focus:outline-none focus:border-[var(--qp-border-hover)] transition-colors"
            aria-label={isUS ? 'Search US equities and ETFs' : 'Search NSE equities and ETFs'}
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] text-xs cursor-pointer"
              aria-label="Clear search"
            >
              ×
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            fetchUniverse(activeIndex, debouncedQuery);
          }}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-[var(--qp-border-hover)] transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          title="Refresh live NSE quotes"
        >
          <RefreshCw className={cn('w-3.5 h-3.5', isLoading && 'animate-spin')} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>

      {/* ── Index Filter Pills + Live Meta ── */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
          {indexPills.map((pill) => {
            const isActive = activeIndex === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setActiveIndex(pill.id);
                }}
                className={cn(
                  'px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border',
                  isActive
                    ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] border-[var(--qp-text)]'
                    : 'bg-[var(--qp-surface)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border-[var(--qp-border)] hover:border-[var(--qp-border-hover)]'
                )}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-[11px] font-sans text-[var(--qp-text-dim)] tabular-nums shrink-0">
          {totalAvailable !== null && (
            <span>
              {instruments.length}
              {totalAvailable > instruments.length
                ? ` of ${totalAvailable.toLocaleString(isUS ? 'en-US' : 'en-IN')}`
                : ''}{' '}
              {isUS ? 'US' : 'NSE'}
            </span>
          )}
          {lastUpdated && <span className="hidden md:inline">· {lastUpdated}</span>}
        </div>
      </div>

      {/* ── Error Banner ── */}
      {error && (
        <div className="px-3.5 py-2.5 rounded-md border border-rose-500/30 bg-rose-500/10 flex items-center justify-between gap-3 text-xs text-rose-400">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchUniverse(activeIndex, debouncedQuery)}
            className="px-2 py-1 rounded border border-rose-500/30 hover:bg-rose-500/20 text-[11px] font-medium shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* ── Broker-Style NSE Instrument Table ── */}
      <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/60 text-[11px] font-sans text-[var(--qp-text-dim)]">
                <th className="py-2.5 pl-3.5 pr-2 font-medium">Instrument</th>
                <th className="py-2.5 px-2 font-medium w-[56px] hidden sm:table-cell">Type</th>
                <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap">
                  {priceColumnIsLastClose ? `Last Close (${currencySymbol})` : `LTP (${currencySymbol})`}
                </th>
                <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap">Chg %</th>
                <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap hidden md:table-cell">
                  P/E · TER
                </th>
                <th className="py-2.5 px-2 font-medium whitespace-nowrap hidden lg:table-cell">
                  52W Range
                </th>
                <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap hidden sm:table-cell">
                  Volume
                </th>
                <th className="py-2.5 pl-2 pr-3.5 font-medium text-right whitespace-nowrap w-[86px]">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--qp-border)]">
              {isLoading && instruments.length === 0 ? (
                Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="py-2.5 pl-3.5 pr-2">
                      <div className="h-3.5 w-24 rounded bg-[var(--qp-bg-secondary)]" />
                      <div className="h-2.5 w-36 rounded bg-[var(--qp-bg-secondary)] mt-1.5" />
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="h-4 w-8 rounded bg-[var(--qp-bg-secondary)]" />
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="h-3.5 w-16 rounded bg-[var(--qp-bg-secondary)] ml-auto" />
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="h-3.5 w-12 rounded bg-[var(--qp-bg-secondary)] ml-auto" />
                    </td>
                    <td className="py-2.5 px-2 hidden md:table-cell">
                      <div className="h-3.5 w-12 rounded bg-[var(--qp-bg-secondary)] ml-auto" />
                    </td>
                    <td className="py-2.5 px-2 hidden lg:table-cell">
                      <div className="h-2.5 w-20 rounded bg-[var(--qp-bg-secondary)]" />
                    </td>
                    <td className="py-2.5 px-2 hidden sm:table-cell">
                      <div className="h-3.5 w-14 rounded bg-[var(--qp-bg-secondary)] ml-auto" />
                    </td>
                    <td className="py-2.5 pl-2 pr-3.5">
                      <div className="h-6 w-16 rounded bg-[var(--qp-bg-secondary)] ml-auto" />
                    </td>
                  </tr>
                ))
              ) : instruments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 px-6 text-center">
                    <p className="text-xs font-medium text-[var(--qp-text)]">
                      No matching {isUS ? 'US' : 'NSE'} equities or ETFs
                    </p>
                    <p className="text-[11px] text-[var(--qp-text-dim)] mt-1">
                      Try another search term or switch the index filter above.
                    </p>
                  </td>
                </tr>
              ) : (
                instruments.map((asset) => {
                  const isSelected = selectedSet.has(asset.symbol.toUpperCase());
                  const isJustAdded = justAddedSymbol === asset.symbol;
                  const isPositive = asset.changePct !== null && asset.changePct > 0;
                  const isNegative = asset.changePct !== null && asset.changePct < 0;
                  // Fall back to Last Close when live ticks are unavailable
                  const usingLastClose = asset.ltp === null && (asset.lastClose ?? null) !== null;
                  const displayLtp = asset.ltp ?? asset.lastClose ?? null;
                  const w52Low = asset.fiftyTwoWeekLow ?? null;
                  const w52High = asset.fiftyTwoWeekHigh ?? null;
                  const has52W =
                    w52Low !== null &&
                    w52High !== null &&
                    w52High > w52Low &&
                    displayLtp !== null;
                  const w52Pct = has52W
                    ? Math.max(0, Math.min(100, ((displayLtp! - w52Low!) / (w52High! - w52Low!)) * 100))
                    : null;
                  const asOfTime = formatAsOfTime(asset.updatedAt, isUS);
                  const fundamentalLabel =
                    asset.type === 'ETF'
                      ? asset.expenseRatioPct !== null && asset.expenseRatioPct !== undefined
                        ? `${asset.expenseRatioPct.toFixed(2)}%`
                        : '—'
                      : asset.peRatio !== null && asset.peRatio !== undefined
                        ? `${asset.peRatio.toFixed(1)}x`
                        : '—';

                  return (
                    <tr
                      key={asset.symbol}
                      className={cn(
                        'transition-colors hover:bg-[var(--qp-surface-hover)]',
                        isSelected && 'bg-[var(--qp-bg-secondary)]/40'
                      )}
                    >
                      <td className="py-2 pl-3.5 pr-2 align-middle min-w-[140px] max-w-[230px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-sans font-semibold text-xs text-[var(--qp-text)] tracking-tight truncate">
                            {asset.symbol}
                          </span>
                          {asset.sector && (
                            <span className="hidden xl:inline-flex items-center px-1.5 py-0.25 rounded bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[9px] text-[var(--qp-text-dim)] truncate max-w-[100px]">
                              {asset.sector}
                            </span>
                          )}
                        </div>
                        <div
                          className="text-[11px] text-[var(--qp-text-muted)] truncate"
                          title={asset.name}
                        >
                          {asset.name}
                        </div>
                        <div className="text-[9px] text-[var(--qp-text-dim)] tabular-nums truncate">
                          {formatSourceLabel(asset.quoteSource)}
                          {asOfTime ? ` · ${asOfTime}` : ''}
                        </div>
                      </td>

                      <td className="py-2.5 px-2 align-middle whitespace-nowrap hidden sm:table-cell">
                        <span
                          className={cn(
                            'inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-sans font-medium',
                            asset.type === 'ETF'
                              ? 'border-[var(--qp-accent-border)] bg-[var(--qp-accent-bg)] text-[var(--qp-accent)]'
                              : 'border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)]'
                          )}
                        >
                          {asset.type}
                        </span>
                      </td>

                      <td className="py-2 px-2 align-middle text-right whitespace-nowrap">
                        <span
                          className={cn(
                            'text-xs font-sans font-medium tabular-nums',
                            usingLastClose
                              ? 'text-[var(--qp-text-muted)]'
                              : displayLtp !== null
                                ? 'text-[var(--qp-text)]'
                                : 'text-[var(--qp-text-dim)]'
                          )}
                          title={usingLastClose ? 'Last close (live tick unavailable)' : undefined}
                        >
                          {formatLtp(displayLtp, isUS)}
                        </span>
                      </td>

                      <td className="py-2 px-2 align-middle text-right whitespace-nowrap">
                        <span
                          className={cn(
                            'text-xs font-sans font-medium tabular-nums',
                            isPositive
                              ? 'text-emerald-500'
                              : isNegative
                                ? 'text-rose-500'
                                : 'text-[var(--qp-text-dim)]'
                          )}
                        >
                          {asset.changePct === null
                            ? '—'
                            : `${isPositive ? '+' : ''}${asset.changePct.toFixed(2)}%`}
                        </span>
                      </td>

                      <td className="py-2 px-2 align-middle text-right whitespace-nowrap hidden md:table-cell">
                        <span
                          className="text-xs font-sans tabular-nums text-[var(--qp-text-muted)]"
                          title={
                            asset.type === 'ETF'
                              ? 'Expense Ratio (TER)'
                              : 'Trailing P/E Ratio'
                          }
                        >
                          {fundamentalLabel}
                        </span>
                      </td>

                      <td className="py-2 px-2 align-middle whitespace-nowrap hidden lg:table-cell">
                        {w52Pct !== null ? (
                          <div
                            className="w-20 space-y-0.5"
                            title={`52W: ${formatLtp(w52Low, isUS)} – ${formatLtp(w52High, isUS)}`}
                          >
                            <div className="relative h-1.5 rounded-full bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] overflow-hidden">
                              <div
                                className="absolute top-0 bottom-0 w-1.5 -ml-0.75 rounded-full bg-[var(--qp-accent)]"
                                style={{ left: `${w52Pct}%` }}
                              />
                            </div>
                            <div className="flex justify-between text-[9px] tabular-nums text-[var(--qp-text-dim)]">
                              <span>{Math.round(w52Low!)}</span>
                              <span>{Math.round(w52High!)}</span>
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-[var(--qp-text-dim)]">—</span>
                        )}
                      </td>

                      <td className="py-2 px-2 align-middle text-right whitespace-nowrap hidden sm:table-cell">
                        <span className="text-xs font-sans tabular-nums text-[var(--qp-text-muted)]">
                          {formatVolume(asset.volume, isUS)}
                        </span>
                      </td>

                      <td className="py-2 pl-2 pr-3.5 align-middle text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleAdd(asset)}
                          className={cn(
                            'inline-flex items-center justify-center gap-1 min-w-[68px] min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium transition-all active:scale-[0.97] cursor-pointer border',
                            isJustAdded
                              ? 'bg-emerald-500 text-zinc-950 border-emerald-500 font-semibold'
                              : isSelected
                                ? 'bg-[var(--qp-accent-bg)] text-[var(--qp-accent)] border-[var(--qp-accent-border)] hover:opacity-90'
                                : 'bg-[var(--qp-surface)] text-[var(--qp-text)] border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] hover:bg-[var(--qp-surface-hover)]'
                          )}
                          title={isSelected ? `${asset.symbol} is in basket (click to +5%)` : `Add ${asset.symbol} to basket`}
                        >
                          {isJustAdded || isSelected ? (
                            <>
                              <Check className="w-3 h-3 shrink-0" />
                              <span>Added</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3 h-3 shrink-0" />
                              <span>Add</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {((totalAvailable !== null && instruments.length < totalAvailable) || instruments.length > 4) && (
          <div className="flex items-center divide-x divide-[var(--qp-border)] border-t border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/40">
            {totalAvailable !== null && instruments.length < totalAvailable && (
              <button
                type="button"
                disabled={isLoadingMore}
                onClick={() => {
                  triggerHaptic('light');
                  fetchUniverse(activeIndex, debouncedQuery, {
                    offset: instruments.length,
                    limit: 20,
                    append: true,
                  });
                }}
                className="flex-1 py-2.5 px-3.5 hover:bg-[var(--qp-surface-hover)] text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] flex items-center justify-center gap-1.5 transition-colors active:scale-[0.99] cursor-pointer disabled:opacity-50"
              >
                {isLoadingMore ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Loading 20 more...</span>
                  </>
                ) : (
                  <>
                    <span>
                      Show {Math.min(20, totalAvailable - instruments.length)} more ({instruments.length} of{' '}
                      {totalAvailable.toLocaleString(isUS ? 'en-US' : 'en-IN')})
                    </span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            )}
            {instruments.length > 4 && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setInstruments((prev) => prev.slice(0, 4));
                }}
                className="py-2.5 px-3.5 hover:bg-[var(--qp-surface-hover)] text-xs font-medium text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition-colors active:scale-[0.99] cursor-pointer shrink-0"
              >
                Top 4
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default ETFCatalog;
