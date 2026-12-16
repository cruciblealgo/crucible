'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowRight, RefreshCw, Search, SlidersHorizontal } from 'lucide-react';
import { filterAndSortStocks, getScreenerSectors, type ScreenerSort, type ScreenerStock } from '@/lib/market-screener';

export type { ScreenerStock } from '@/lib/market-screener';

const FILTERS = [
  { id: 'ALL', label: 'All stocks' },
  { id: 'GAINERS', label: 'Gainers' },
  { id: 'LOSERS', label: 'Decliners' },
  { id: 'MOVERS', label: 'Moves over 1%' },
  { id: 'NEAR_DAY_HIGH', label: 'Near day high' },
];

export function MarketScreener({
  marketSegment = 'INDIAN',
  onSelectSymbol,
  onSelectSymbolForOptionChain,
}: {
  hasBroker: boolean;
  marketSegment?: 'INDIAN' | 'US';
  selectedSymbol?: string;
  onSelectSymbol?: (symbol: string) => void;
  onSelectSymbolForOptionChain?: (symbol: string) => void;
  userId?: string;
}) {
  const router = useRouter();
  const [stocks, setStocks] = useState<ScreenerStock[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState('');
  const [unavailableCount, setUnavailableCount] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [filter, setFilter] = useState('ALL');
  const [sector, setSector] = useState('ALL');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<ScreenerSort>('MOVE_DESC');
  const [showAll, setShowAll] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lookupAbortRef = useRef<AbortController | null>(null);
  const requestRef = useRef(0);
  const lookupRequestRef = useRef(0);
  const customSymbolsRef = useRef(new Set<string>());

  const cancelLookup = () => {
    lookupAbortRef.current?.abort();
    ++lookupRequestRef.current;
    setIsLookingUp(false);
    setLookupError(null);
  };

  const load = React.useCallback(async () => {
    abortRef.current?.abort();
    lookupAbortRef.current?.abort();
    ++lookupRequestRef.current;
    setIsLookingUp(false);
    setLookupError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    const requestId = ++requestRef.current;
    setLoading(true);
    try {
      const params = new URLSearchParams({ endpoint: 'screener', filter: 'ALL', sector: 'ALL', segment: marketSegment });
      const customSymbols = [...customSymbolsRef.current];
      if (customSymbols.length > 0) params.set('symbols', customSymbols.join(','));
      const response = await fetch(`/api/market-intelligence?${params}`, { signal: controller.signal, cache: 'no-store' });
      const data = await response.json();
      if (requestId !== requestRef.current) return;
      if (!response.ok || data.error) throw new Error(data.error || `Unable to load market quotes (${response.status})`);
      const nextStocks = Array.isArray(data.stocks) ? data.stocks as ScreenerStock[] : [];
      if (nextStocks.length === 0) throw new Error('The quote provider returned no stocks. Please try again.');
      const refreshedSymbols = new Set(nextStocks.map(stock => stock.symbol));
      for (const symbol of customSymbols) {
        if (!refreshedSymbols.has(symbol)) customSymbolsRef.current.delete(symbol);
      }
      setStocks(nextStocks);
      setSource(data.data_source || '');
      setUnavailableCount(typeof data.unavailable_count === 'number' ? data.unavailable_count : 0);
      setUpdatedAt(typeof data.as_of === 'string' ? data.as_of : null);
      setError(null);
    } catch (loadError: unknown) {
      if ((loadError instanceof Error && loadError.name === 'AbortError') || requestId !== requestRef.current) return;
      setError(loadError instanceof Error ? loadError.message : 'The market quote service is unavailable.');
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [marketSegment]);

  useEffect(() => {
    const initialLoad = window.setTimeout(load, 0);
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 30000);
    return () => {
      clearTimeout(initialLoad);
      clearInterval(interval);
      abortRef.current?.abort();
      lookupAbortRef.current?.abort();
    };
  }, [load]);

  const results = useMemo(
    () => filterAndSortStocks(stocks, filter, sector, search, sort),
    [stocks, filter, sector, search, sort],
  );

  const lookupSymbol = React.useCallback(async () => {
    const query = search.trim();
    if (query.length < 2 || filter !== 'ALL' || sector !== 'ALL' || results.length > 0) return;

    lookupAbortRef.current?.abort();
    const controller = new AbortController();
    lookupAbortRef.current = controller;
    const requestId = ++lookupRequestRef.current;
    setIsLookingUp(true);
    setLookupError(null);
    try {
      const params = new URLSearchParams({ endpoint: 'screener', filter: 'ALL', sector: 'ALL', segment: marketSegment, search: query });
      const response = await fetch(`/api/market-intelligence?${params}`, { signal: controller.signal, cache: 'no-store' });
      const data = await response.json();
      if (requestId !== lookupRequestRef.current) return;
      if (!response.ok || data.error) throw new Error(data.error || 'Symbol lookup failed.');
      const matches = Array.isArray(data.stocks) ? data.stocks as ScreenerStock[] : [];
      const canonicalQuery = query.toUpperCase().replace(/^(NSE:|BSE:|US:|NASDAQ:|NYSE:|AMEX:)/i, '');
      const resolvedStock = matches.find(stock => stock.symbol.toUpperCase() === canonicalQuery);
      if (!resolvedStock) {
        setLookupError(`No quote was found for “${query}”. Check the symbol and try again.`);
        return;
      }
      customSymbolsRef.current.add(resolvedStock.symbol);
      setStocks(current => {
        const bySymbol = new Map(current.map(stock => [stock.symbol, stock]));
        for (const stock of matches) bySymbol.set(stock.symbol, stock);
        return [...bySymbol.values()];
      });
    } catch (lookupFailure: unknown) {
      if ((lookupFailure instanceof Error && lookupFailure.name === 'AbortError') || requestId !== lookupRequestRef.current) return;
      setLookupError(lookupFailure instanceof Error ? lookupFailure.message : 'Symbol lookup is temporarily unavailable.');
    } finally {
      if (requestId === lookupRequestRef.current) setIsLookingUp(false);
    }
  }, [search, marketSegment, filter, sector, results.length]);

  const visible = showAll ? results : results.slice(0, 15);
  const sectors = useMemo(() => getScreenerSectors(stocks), [stocks]);
  const currency = marketSegment === 'US' ? '$' : '₹';
  const quoteTime = updatedAt ? new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null;

  return (
    <section aria-labelledby="screener-title" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="screener-title" className="text-lg font-semibold text-[var(--qp-text)]">Find market movers</h2>
          <p className="mt-1 text-sm leading-6 text-[var(--qp-text-muted)]">Screen the latest quotes by price movement, sector, and day range.</p>
        </div>
        <button type="button" onClick={load} disabled={loading} className="inline-flex min-h-10 items-center gap-2 self-start rounded-lg px-2 text-sm text-[var(--qp-text-muted)] hover:bg-[var(--qp-surface)] hover:text-[var(--qp-text)] disabled:cursor-wait disabled:opacity-60">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Mobile-First Screener Controls: Search + Horizontal Filter Pills */}
      <div className="space-y-2.5 md:hidden">
        <div className="flex items-center gap-2">
          <label className="relative flex-1">
            <span className="sr-only">Search stocks</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--qp-text-muted)]" />
            <input
              type="search"
              value={search}
              onChange={event => { cancelLookup(); setSearch(event.target.value); setShowAll(false); }}
              onKeyDown={event => { if (event.key === 'Enter' && results.length === 0) { event.preventDefault(); lookupSymbol(); } }}
              placeholder={`Search ${marketSegment === 'US' ? 'US' : 'NSE'} symbol...`}
              className="h-10 w-full rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] pl-9 pr-3 text-sm text-[var(--qp-text)] outline-none placeholder:text-[var(--qp-text-muted)] focus:border-[#ff6a00]/60"
            />
          </label>
          <select
            aria-label="Sort results"
            value={sort}
            onChange={event => setSort(event.target.value as typeof sort)}
            className="h-10 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] px-2.5 text-xs font-medium text-[var(--qp-text)] focus:outline-none"
          >
            <option value="MOVE_DESC">Gainers</option>
            <option value="MOVE_ASC">Losers</option>
            <option value="PRICE_DESC">Price</option>
            <option value="SYMBOL">A–Z</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {FILTERS.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => { cancelLookup(); setFilter(item.id); setShowAll(false); }}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                filter === item.id
                  ? 'border-[#ff6a00]/60 bg-[#ff6a00]/15 text-[var(--qp-text)]'
                  : 'border-[var(--qp-border)] bg-[var(--qp-surface)] text-[var(--qp-text-muted)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Desktop Controls */}
      <div className="hidden md:grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1fr)_220px_200px_180px]">
        <label className="relative block">
          <span className="sr-only">Search stocks</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--qp-text-muted)]" />
          <input type="search" value={search} onChange={event => { cancelLookup(); setSearch(event.target.value); setShowAll(false); }} onKeyDown={event => { if (event.key === 'Enter' && results.length === 0) { event.preventDefault(); lookupSymbol(); } }} placeholder="Search symbol or company" className="min-h-11 w-full rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] pl-10 pr-3 text-sm text-[var(--qp-text)] outline-none placeholder:text-[var(--qp-text-muted)] focus:border-sky-500" />
        </label>
        <label>
          <span className="sr-only">Sector</span>
          <select value={sector} onChange={event => { cancelLookup(); setSector(event.target.value); setShowAll(false); }} className="min-h-11 w-full rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] px-3 text-sm text-[var(--qp-text)]">
            <option value="ALL">All sectors</option>
            {sectors.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label>
          <span className="sr-only">Movement filter</span>
          <select value={filter} onChange={event => { cancelLookup(); setFilter(event.target.value); setShowAll(false); }} className="min-h-11 w-full rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] px-3 text-sm text-[var(--qp-text)]">
            {FILTERS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label>
          <span className="sr-only">Sort results</span>
          <select value={sort} onChange={event => setSort(event.target.value as typeof sort)} className="min-h-11 w-full rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] px-3 text-sm text-[var(--qp-text)]">
            <option value="MOVE_DESC">Biggest gainers first</option>
            <option value="MOVE_ASC">Biggest decliners first</option>
            <option value="PRICE_DESC">Highest price first</option>
            <option value="SYMBOL">Symbol A–Z</option>
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--qp-border)] pb-3 text-sm">
        <p className="text-[var(--qp-text)]"><strong>{results.length}</strong> matches <span className="text-[var(--qp-text-muted)]">from {stocks.length} stocks</span></p>
        <p className="text-xs text-[var(--qp-text-muted)]">{quoteTime ? `Updated ${quoteTime} · ` : ''}{source.replaceAll('_', ' ') || 'Source unavailable'} · Quotes, not trade recommendations</p>
      </div>
      {unavailableCount > 0 && !error && <p role="status" className="text-xs text-amber-400">{unavailableCount} quotes are unavailable from the provider. Available quotes are shown.</p>}
      {error && stocks.length > 0 && (
        <div role="alert" className="flex flex-col gap-2 border-y border-amber-500/30 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-amber-400">Refresh failed; the last available quotes are shown. {error}</p>
          <button type="button" onClick={load} className="min-h-9 self-start px-2 text-sm font-medium text-sky-400 hover:underline">Try again</button>
        </div>
      )}

      {error && stocks.length === 0 ? (
        <div role="alert" className="py-8">
          <AlertTriangle className="h-5 w-5 text-amber-400" />
          <h3 className="mt-3 text-base font-semibold text-[var(--qp-text)]">Quotes could not be loaded</h3>
          <p className="mt-2 text-sm text-[var(--qp-text-muted)]">{error}</p>
          <button type="button" onClick={load} className="mt-4 min-h-11 rounded-lg bg-orange-500 px-4 text-sm font-medium text-white hover:bg-orange-600">Try again</button>
        </div>
      ) : loading && stocks.length === 0 ? (
        <div className="space-y-1" aria-label="Loading quotes">
          {[1, 2, 3, 4, 5].map(item => <div key={item} className="h-16 animate-pulse rounded bg-[var(--qp-surface)]" />)}
        </div>
      ) : results.length === 0 ? (
        <div className="py-8" aria-live="polite">
          <SlidersHorizontal className="h-5 w-5 text-[var(--qp-text-muted)]" />
          <h3 className="mt-3 text-base font-semibold text-[var(--qp-text)]">{isLookingUp ? 'Looking up symbol…' : lookupError || 'No stocks match these filters'}</h3>
          {!isLookingUp && <div className="mt-3 flex flex-wrap gap-4">{search.trim().length >= 2 && filter === 'ALL' && sector === 'ALL' && !lookupError && <button type="button" onClick={lookupSymbol} className="min-h-11 text-sm font-medium text-sky-400 hover:underline">Look up {marketSegment === 'US' ? 'US' : 'NSE'} symbol</button>}<button type="button" onClick={() => { setSearch(''); setSector('ALL'); setFilter('ALL'); setLookupError(null); }} className="min-h-11 text-sm font-medium text-sky-400 hover:underline">Clear filters</button></div>}
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)]">
                  <th className="py-3 pr-4 font-medium">Stock</th>
                  <th className="px-4 py-3 font-medium">Sector</th>
                  <th className="px-4 py-3 text-right font-medium">Price</th>
                  <th className="px-4 py-3 text-right font-medium">Day change</th>
                  <th className="px-4 py-3 text-right font-medium">Day range</th>
                  <th className="py-3 pl-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qp-border)]">
                {visible.map(stock => (
                  <tr key={stock.symbol} className="group">
                    <td className="py-4 pr-4"><strong className="text-[var(--qp-text)]">{stock.symbol}</strong><span className="mt-1 block max-w-[250px] truncate text-xs text-[var(--qp-text-muted)]">{stock.name}</span></td>
                    <td className="px-4 py-4 text-[var(--qp-text-muted)]">{stock.sector}</td>
                    <td className="px-4 py-4 text-right font-sans text-[var(--qp-text)]">{currency}{stock.base_price.toLocaleString(marketSegment === 'US' ? 'en-US' : 'en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className={`px-4 py-4 text-right font-sans ${stock.change_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{stock.change_pct >= 0 ? '+' : '−'}{Math.abs(stock.change_pct).toFixed(2)}%</td>
                    <td className="px-4 py-4 text-right font-sans text-xs text-[var(--qp-text-muted)]">{stock.day_low != null && stock.day_high != null ? `${stock.day_low.toFixed(2)} – ${stock.day_high.toFixed(2)}` : '—'}</td>
                    <td className="py-4 pl-4">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const sym = marketSegment === 'US' && !stock.symbol.startsWith('US:') ? `US:${stock.symbol}` : stock.symbol;
                            router.push(`/chart?symbol=${encodeURIComponent(sym)}`);
                          }}
                          className="min-h-9 rounded-lg px-2 text-xs font-medium text-[var(--qp-text-muted)] hover:bg-[var(--qp-surface)] hover:text-[var(--qp-text)]"
                        >
                          View
                        </button>
                        {marketSegment === 'INDIAN' && onSelectSymbolForOptionChain && <button type="button" onClick={() => onSelectSymbolForOptionChain(stock.symbol)} className="min-h-9 rounded-lg px-2 text-xs font-medium text-sky-400 hover:bg-sky-500/10">Options</button>}
                        <button type="button" onClick={() => router.push(`/builder?prompt=${encodeURIComponent(stock.strategy_prompt || `Build a rule-based strategy for ${stock.symbol}. I will configure the entry, exit, and risk controls.`)}`)} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-orange-400 hover:bg-orange-500/10">Build <ArrowRight className="h-3.5 w-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-2 md:hidden">
            {visible.map(stock => (
              <div key={stock.symbol} className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-[var(--qp-text)]">{stock.symbol}</h3>
                    <p className="mt-0.5 truncate text-xs text-[var(--qp-text-muted)]">{stock.name} · {stock.sector}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-sans text-sm font-semibold text-[var(--qp-text)]">{currency}{stock.base_price.toFixed(2)}</p>
                    <span className={`mt-1 inline-block rounded-md px-1.5 py-0.5 font-sans text-[11px] font-medium ${stock.change_pct >= 0 ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'}`}>
                      {stock.change_pct >= 0 ? '+' : '−'}{Math.abs(stock.change_pct).toFixed(2)}%
                    </span>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2 pt-2.5 border-t border-[var(--qp-border)]/60">
                  <button
                    type="button"
                    onClick={() => {
                      const sym = marketSegment === 'US' && !stock.symbol.startsWith('US:') ? `US:${stock.symbol}` : stock.symbol;
                      router.push(`/chart?symbol=${encodeURIComponent(sym)}`);
                    }}
                    className="flex-1 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] py-2 text-xs font-medium text-[var(--qp-text)] active:scale-[0.98]"
                  >
                    View Chart
                  </button>
                  {marketSegment === 'INDIAN' && onSelectSymbolForOptionChain && (
                    <button
                      type="button"
                      onClick={() => onSelectSymbolForOptionChain(stock.symbol)}
                      className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-400 active:scale-[0.98]"
                    >
                      Options
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => router.push(`/builder?prompt=${encodeURIComponent(stock.strategy_prompt || `Build a rule-based strategy for ${stock.symbol}.`)}`)}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#ff6a00]/15 border border-[#ff6a00]/30 py-2 text-xs font-semibold text-[#ff6a00] active:scale-[0.98]"
                  >
                    Build <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {results.length > 15 && <button type="button" onClick={() => setShowAll(!showAll)} className="min-h-11 rounded-lg px-3 text-sm font-medium text-sky-400 hover:bg-sky-500/10">{showAll ? 'Show fewer stocks' : `Show all ${results.length} stocks`}</button>}
    </section>
  );
}
