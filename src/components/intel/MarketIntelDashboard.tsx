'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Activity,
  Zap,
  Layers,
  TrendingUp,
  BarChart3,
  RefreshCw,
  TrendingDown,
  AlertTriangle,
  Clock,
  AlertOctagon,
  BookOpen,
  Radar,
} from 'lucide-react';
import Link from 'next/link';
import { UserManualModal } from '@/components/manual/UserManualModal';
import { OptionChainMatrix } from './OptionChainMatrix';
import { MarketScreener } from './MarketScreener';
import { OIBuildupHeatmap } from './OIBuildupHeatmap';
import { FIIDIIFlowChart } from './FIIDIIFlowChart';
import { PCRGauge } from './PCRGauge';
import { StrategyAlertsFeed } from './StrategyAlertsFeed';
import { getAllIndianEquities } from '@/lib/stockDictionary';

import { useBroker } from '@/context/BrokerContext';
import { useApp } from '@/context/AppContext';
import { CountryFlag } from '@/components/ui/CountryFlag';
import { SmartConversionModal } from '@/components/auth/SmartConversionModal';
import {
  getCachedSnapshot,
  setCachedSnapshot,
  type MarketSnapshot as Snapshot,
} from '@/lib/marketDataCache';

interface Alert {
  id: string;
  created_at: string;
  alert_type: string;
  severity: string;
  symbol: string;
  title: string;
  message: string;
  metric_value: number | null;
  is_read: boolean;
}

interface BrokerConnection {
  broker_name: string;
  account_id: string;
}

type TabId = 'overview' | 'options' | 'screener' | 'context';
type OptionsView = 'chain' | 'oi';
type ContextView = 'flows' | 'volatility';

const INDIAN_INDICES = [
  { value: 'NIFTY', label: 'NIFTY 50' },
  { value: 'BANKNIFTY', label: 'BANK NIFTY' },
  { value: 'FINNIFTY', label: 'FIN NIFTY' },
  { value: 'MIDCPNIFTY', label: 'MIDCAP NIFTY' },
  { value: 'SENSEX', label: 'BSE SENSEX' },
];

const INDIAN_EQUITIES = getAllIndianEquities();

const US_EQUITIES = [
  { value: 'SPY', label: 'SPY (S&P 500 ETF)' },
  { value: 'QQQ', label: 'QQQ (Nasdaq 100 ETF)' },
  { value: 'DIA', label: 'DIA (Dow Jones ETF)' },
  { value: 'NVDA', label: 'NVDA (NVIDIA Corporation)' },
  { value: 'AAPL', label: 'AAPL (Apple Inc.)' },
  { value: 'TSLA', label: 'TSLA (Tesla, Inc.)' },
  { value: 'MSFT', label: 'MSFT (Microsoft Corporation)' },
  { value: 'AMZN', label: 'AMZN (Amazon.com)' },
  { value: 'META', label: 'META (Meta Platforms)' },
  { value: 'GLD', label: 'GLD (SPDR Gold Shares)' },
  { value: 'USO', label: 'USO (United States Oil)' },
];

export function MarketIntelDashboard({ userId }: { userId: string }) {
  const searchParams = useSearchParams();
  const urlTab = searchParams?.get('tab') as TabId | null;
  const { marketRegime, setMarketRegime } = useApp();
  const { connectedBrokers: brokerAccounts, isBrokerConnected, isSessionActive, isLoadingBrokers } = useBroker();
  const connectedBrokers: BrokerConnection[] = React.useMemo(() => {
    return brokerAccounts.map(b => ({
      broker_name: b.broker_name,
      account_id: b.account_id,
    }));
  }, [brokerAccounts]);

  const hasBrokerSession = isBrokerConnected && isSessionActive;

  const [activeTab, setActiveTab] = useState<TabId>(
    urlTab === 'screener' || urlTab === 'options' || urlTab === 'context' || urlTab === 'overview'
      ? urlTab
      : 'overview'
  );

  useEffect(() => {
    if (urlTab === 'screener' || urlTab === 'options' || urlTab === 'context' || urlTab === 'overview') {
      setActiveTab(urlTab);
    }
  }, [urlTab]);
  const [optionsView, setOptionsView] = useState<OptionsView>('chain');
  const [contextView, setContextView] = useState<ContextView>('flows');
  const [showAlerts, setShowAlerts] = useState(false);
  const [marketSegment, setMarketSegment] = useState<'US' | 'INDIAN'>(
    marketRegime === 'US' ? 'US' : 'INDIAN'
  );
  const [symbol, setSymbol] = useState(marketRegime === 'US' ? 'SPY' : 'NIFTY');

  // Initialize snapshot synchronously from persistent client cache if present
  const [snapshot, setSnapshot] = useState<Snapshot | null>(() => getCachedSnapshot(marketRegime === 'US' ? 'US' : 'INDIAN', marketRegime === 'US' ? 'SPY' : 'NIFTY'));
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState<boolean>(() => !getCachedSnapshot(marketRegime === 'US' ? 'US' : 'INDIAN', marketRegime === 'US' ? 'SPY' : 'NIFTY'));
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);
  const [tickerSearchInput, setTickerSearchInput] = useState('');

  // Sync segment if marketRegime updates (e.g. from geo-IP resolution or sidebar toggle)
  useEffect(() => {
    if (marketRegime === 'US') {
      setMarketSegment('US');
      if (!US_EQUITIES.some(i => i.value === symbol)) {
        setSymbol('SPY');
      }
    } else if (marketRegime === 'INDIA') {
      if (marketSegment === 'US') {
        setMarketSegment('INDIAN');
        setSymbol('NIFTY');
      }
    }
  }, [marketRegime]);

  // Request sequencing and abort controller to prevent async race conditions & stale data overwrites
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef<number>(0);
  
  // Bug #5 Fix: Rate limiting for broker API calls (max 5 calls per 10 seconds)
  const rateLimitWindowRef = useRef<number[]>([]);
  const RATE_LIMIT_MAX_CALLS = 5;
  const RATE_LIMIT_WINDOW_MS = 10000;
  
  const checkRateLimit = useCallback(() => {
    const now = Date.now();
    // Remove timestamps older than the window
    rateLimitWindowRef.current = rateLimitWindowRef.current.filter(
      timestamp => now - timestamp < RATE_LIMIT_WINDOW_MS
    );
    
    // Check if we're at the limit
    if (rateLimitWindowRef.current.length >= RATE_LIMIT_MAX_CALLS) {
      return false;
    }
    
    // Add current timestamp
    rateLimitWindowRef.current.push(now);
    return true;
  }, []);

  const symbolRef = useRef(symbol);
  const segmentRef = useRef(marketSegment);
  symbolRef.current = symbol;
  segmentRef.current = marketSegment;

  // Pre-fetch default benchmarks across US and Indian segments into cache on mount
  useEffect(() => {
    async function prefetchBenchmarks() {
      try {
        const benchmarks = [
          { seg: 'US', sym: 'SPY' },
          { seg: 'INDIAN', sym: 'NIFTY' },
        ];
        for (const b of benchmarks) {
          if (!getCachedSnapshot(b.seg, b.sym)) {
            fetch(`/api/market-intelligence?symbol=${encodeURIComponent(b.sym)}&segment=${b.seg}`)
              .then(r => r.json())
              .then(d => {
                if (d?.snapshot) {
                  setCachedSnapshot(b.seg, b.sym, d.snapshot);
                }
              })
              .catch(() => {});
          }
        }
      } catch (_) {}
    }
    prefetchBenchmarks();
  }, []);

  // Wrapped in useCallback to stabilize effect dependencies and prevent stale closures
  const fetchData = useCallback(async (
    targetSymbol: string = symbol,
    targetSegment: 'INDIAN' | 'US' | string = marketSegment,
    isManual = false,
    isSilentPolling = false,
  ) => {
    // Bug #5 Fix: Check rate limit before making API call
    if (!checkRateLimit() && !isManual) {
      // Skip this request if rate limited (silently for polling)
      return;
    }
    
    if (isManual) {
      setIsManualRefreshing(true);
    } else if (!isSilentPolling && !getCachedSnapshot(targetSegment, targetSymbol)) {
      setLoading(true);
    }

    if (!isSilentPolling) {
      setError(null);
    }

    if (!isSilentPolling) abortControllerRef.current?.abort();
    const abortController = new AbortController();
    if (!isSilentPolling) abortControllerRef.current = abortController;
    // Background polls must not supersede the foreground request's loading/error lifecycle.
    const currentRequestId = isSilentPolling ? requestIdRef.current : ++requestIdRef.current;
    const signal = abortController.signal;

    try {
      const snapRes = await fetch(
        `/api/market-intelligence?symbol=${encodeURIComponent(targetSymbol)}&segment=${targetSegment}`,
        { signal },
      );
      const snapData = await snapRes.json();
      // Alerts are ancillary and must never block a live market snapshot.
      void fetch(`/api/intel?endpoint=alerts&limit=10&user_id=${encodeURIComponent(userId)}`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
      }).then(async response => {
        if (!response.ok) return;
        const alertsData = await response.json();
        if (currentRequestId === requestIdRef.current && !signal.aborted) setAlerts(alertsData.alerts || []);
      }).catch(() => {});

      // Guard: If another request started after this one, discard stale response
      if (currentRequestId !== requestIdRef.current || signal.aborted || symbolRef.current !== targetSymbol || segmentRef.current !== targetSegment) {
        return;
      }

      if (!snapRes.ok || !snapData.snapshot) {
        if (!isSilentPolling) {
          setError(snapData.error || `Failed to fetch live market snapshot (${snapRes.status})`);
        }
      } else {
        if (snapData.credential_error) {
          setError(`CREDENTIAL_ERROR:${snapData.credential_error}`);
        } else if (snapData.snapshot?.data_source === 'NO_BROKER' && targetSegment === 'INDIAN' && connectedBrokers.length === 0) {
          setError('NO_BROKER_CONNECTED');
        } else if (snapData.snapshot?.data_source === 'INVALID_CREDENTIALS') {
          setError(`CREDENTIAL_ERROR:${snapData.credential_error || 'Invalid broker API credentials'}`);
        } else {
          setError(null);
        }

        if (snapData.snapshot) {
          // Strictly verify snapshot matches current target symbol & segment before updating state
          const returnedSymbol = (snapData.snapshot.selected_symbol || '').toUpperCase().trim();
          const targetSymUpper = targetSymbol.toUpperCase().trim().replace(/^(NSE:|BSE:|NFO:|BFO:)/i, '').trim();
          const returnedSeg = (snapData.snapshot.market_segment || targetSegment).toUpperCase();
          const targetSegUpper = targetSegment.toUpperCase();

          if (returnedSymbol === targetSymUpper && returnedSeg === targetSegUpper) {
            setSnapshot(snapData.snapshot);
            setCachedSnapshot(targetSegment, targetSymbol, snapData.snapshot);
          }
        }
      }

    } catch (err: any) {
      if (err.name === 'AbortError') {
        // Ignored: request aborted due to symbol or segment switch
        return;
      }
      if (currentRequestId === requestIdRef.current && !isSilentPolling && !signal.aborted && symbolRef.current === targetSymbol && segmentRef.current === targetSegment) {
        setError(err.message || 'Market Data Feed unreachable. Please check backend connection.');
      }
    } finally {
      if (currentRequestId === requestIdRef.current && !signal.aborted) {
        if (!isSilentPolling) {
          setLoading(false);
          setIsTransitioning(false);
        }
        setIsManualRefreshing(false);
      }
    }
  }, [symbol, marketSegment, userId, getCachedSnapshot]);

  const handleSelectSegment = (nextSeg: 'US' | 'INDIAN') => {
    if (nextSeg === marketSegment) return;

    let nextSymbol = 'SPY';
    if (nextSeg === 'US') {
      const isUs = US_EQUITIES.some(i => i.value === symbol);
      nextSymbol = isUs ? symbol : 'SPY';
    } else if (nextSeg === 'INDIAN') {
      const isIndian = [...INDIAN_INDICES, ...INDIAN_EQUITIES].some(i => i.value === symbol);
      nextSymbol = isIndian ? symbol : 'NIFTY';
    }

    setMarketRegime(nextSeg === 'US' ? 'US' : 'INDIA');
    setMarketSegment(nextSeg);
    setSymbol(nextSymbol);

    // Synchronously check cache for the target segment & symbol
    const cached = getCachedSnapshot(nextSeg, nextSymbol);
    if (cached) {
      setSnapshot(cached);
      setIsTransitioning(false);
    } else {
      setSnapshot(null);
      setIsTransitioning(true);
    }
  };

  const handleSelectSymbol = (newSym: string) => {
    if (newSym === symbol) return;
    setSymbol(newSym);

    // Synchronously check cache for the target segment & symbol
    const cached = getCachedSnapshot(marketSegment, newSym);
    if (cached) {
      setSnapshot(cached);
      setIsTransitioning(false);
    } else {
      setSnapshot(null);
      setIsTransitioning(true);
    }
  };

  // Initial load or symbol/segment change
  useEffect(() => {
    if (!isLoadingBrokers) {
      const cached = getCachedSnapshot(marketSegment, symbol);
      if (cached) {
        setSnapshot(cached);
        setIsTransitioning(false);
      } else {
        setIsTransitioning(true);
      }

      fetchData(symbol, marketSegment, false);

      // Live tick refresh (10s) with tab visibility check to respect broker rate limits
      const interval = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
          fetchData(symbol, marketSegment, false, true);
        }
      }, 10000);
      return () => {
        clearInterval(interval);
        if (abortControllerRef.current) {
          abortControllerRef.current.abort();
        }
      };
    }
  }, [userId, symbol, marketSegment, isLoadingBrokers, connectedBrokers.length, hasBrokerSession, fetchData, getCachedSnapshot]);

  const tabs: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <Activity className="h-4 w-4" /> },
    { id: 'screener', label: 'Screener', icon: <Radar className="h-4 w-4" /> },
    { id: 'options', label: 'Options', icon: <Layers className="h-4 w-4" /> },
    { id: 'context', label: 'Market context', icon: <BarChart3 className="h-4 w-4" /> },
  ];

  const unreadAlerts = alerts.filter(a => !a.is_read).length;
  const isLiveFeed = connectedBrokers.length > 0 || (
    snapshot?.data_source === 'ANGEL_ONE_LIVE' ||
    snapshot?.data_source === 'FYERS_API_V3' ||
    snapshot?.data_source === 'FYERS_LIVE' ||
    snapshot?.data_source === 'DHAN_HQ_API' ||
    snapshot?.data_source === 'BROKER_LIVE' ||
    snapshot?.data_source === 'EXCHANGE_LIVE_QUOTE' ||
    snapshot?.data_source === 'SPOT_ONLY'
  );
  const hasBroker = connectedBrokers.length > 0 || Boolean(snapshot && snapshot.data_source !== 'NO_BROKER' && snapshot.data_source !== 'INVALID_CREDENTIALS');

  return (
    <div className="space-y-0 font-sans">
      {/* ── PAGE HEADER & SYMBOL CONTROLS (Compact on mobile screener) ───────────────────────── */}
      <div className={`${activeTab === 'screener' ? 'hidden md:flex' : 'flex'} flex-col gap-3 pb-4 border-b border-[var(--qp-border)] mb-5 lg:flex-row lg:items-center lg:justify-between`}>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-sm font-semibold text-[var(--qp-text)] tracking-tight">Market Screener</h1>
          {(isSessionActive && isLiveFeed) || (isBrokerConnected && !isSessionActive) ? (
            <span className="text-[11px] font-sans text-[var(--qp-text-dim)]">
              {isSessionActive && isLiveFeed ? (
                <>
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 mr-1 align-middle" />
                  live stream
                </>
              ) : (
                <>
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 mr-1 align-middle" />
                  session reconnect required
                </>
              )}
            </span>
          ) : null}
          <span className="hidden sm:inline text-[var(--qp-border)]">|</span>
          <div className="flex items-center gap-1.5 text-xs text-[var(--qp-text-muted)]">
            <CountryFlag country={marketSegment === 'US' ? 'US' : 'IN'} className="h-3 w-4 rounded-2xs" />
            <button
              type="button"
              onClick={() => handleSelectSegment(marketSegment === 'US' ? 'INDIAN' : 'US')}
              className="rounded px-1.5 py-0.5 hover:bg-[var(--qp-surface)] hover:text-[var(--qp-text)] transition-colors cursor-pointer"
              title="Switch market"
            >
              {marketSegment === 'US' ? 'US markets' : 'Indian markets'}
            </button>
            <span className="text-[var(--qp-border)]">/</span>
            <strong className="font-semibold text-[var(--qp-text)]">{symbol}</strong>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (tickerSearchInput.trim()) {
                handleSelectSymbol(tickerSearchInput.trim().toUpperCase());
                setTickerSearchInput('');
              }
            }}
            className="flex h-8 overflow-hidden rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] focus-within:border-[var(--qp-border-hover)]"
          >
            <label htmlFor="market-symbol-search" className="sr-only">Find a market symbol</label>
            <input
              id="market-symbol-search"
              type="text"
              value={tickerSearchInput}
              onChange={event => setTickerSearchInput(event.target.value)}
              placeholder={marketSegment === 'US' ? 'Ticker, e.g. NVDA' : 'Symbol, e.g. RELIANCE'}
              className="min-w-0 w-36 sm:w-44 bg-transparent px-2.5 text-xs text-[var(--qp-text)] outline-none placeholder:text-[var(--qp-text-dim)] font-sans"
            />
            <button type="submit" className="px-2.5 text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] border-l border-[var(--qp-border)] cursor-pointer transition-colors">
              Load
            </button>
          </form>
          <label className="sr-only" htmlFor="market-symbol-select">Choose a market symbol</label>
          <select
            id="market-symbol-select"
            value={symbol}
            onChange={event => handleSelectSymbol(event.target.value)}
            className="h-8 max-w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] px-2.5 text-xs text-[var(--qp-text)] sm:max-w-[210px] focus:outline-none focus:border-[var(--qp-border-hover)]"
          >
            {marketSegment === 'US' ? (
              <>
                {!US_EQUITIES.some(item => item.value === symbol) && <option value={symbol}>{symbol}</option>}
                {US_EQUITIES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
              </>
            ) : (
              <>
                {!INDIAN_INDICES.some(item => item.value === symbol) && !INDIAN_EQUITIES.some(item => item.value === symbol) && <option value={symbol}>{symbol}</option>}
                <optgroup label="Indices">
                  {INDIAN_INDICES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
                </optgroup>
                <optgroup label="NSE equities">
                  {INDIAN_EQUITIES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
                </optgroup>
              </>
            )}
          </select>
          <button
            type="button"
            onClick={() => fetchData(symbol, marketSegment, true)}
            disabled={isManualRefreshing}
            className="p-1.5 rounded-md border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-[var(--qp-border-hover)] transition cursor-pointer disabled:opacity-50"
            title="Refresh Intelligence Data"
          >
            <RefreshCw className={`w-3.5 h-3.5 transition-transform duration-500 ${isManualRefreshing ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setIsManualOpen(true)}
            className="px-2.5 py-1.5 rounded-md border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-[var(--qp-border-hover)] transition cursor-pointer flex items-center gap-1.5"
            title="Open User Manual"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Docs</span>
          </button>
        </div>
      </div>

      {/* ── Error Banner (genuine errors only; no-broker state is handled by the header broker pill) ── */}
      {error && error !== 'NO_BROKER_CONNECTED' && (
        <div className={`p-4 rounded-xl border flex items-center justify-between gap-4 transition-all duration-300 ${
          error === 'SESSION_EXPIRED' || error.startsWith('CREDENTIAL_ERROR:')
            ? 'border-amber-500/30 bg-amber-500/5'
            : 'border-rose-500/30 bg-rose-500/5 mb-4'
        }`}>
          {error === 'SESSION_EXPIRED' ? (
            <>
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
                <div>
                  <h4 className="text-xs font-bold text-amber-600 dark:text-amber-400">Broker Session Expired</h4>
                  <p className="text-xs text-[var(--qp-text-muted)] font-sans">
                    {marketSegment === 'US'
                      ? 'Your broker connection session has expired. Please re-authenticate to stream live data and execute orders.'
                      : 'Per SEBI exchange rules, your broker session token reset at 06:00 AM IST. Re-authenticate to stream today\'s live market data.'}
                  </p>
                </div>
              </div>
              <Link
                href="/brokers"
                className="px-3 py-1.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-xs font-medium text-[var(--qp-text)] transition shrink-0"
              >
                Reconnect Morning Session
              </Link>
            </>
          ) : error.startsWith('CREDENTIAL_ERROR:') ? (
            <>
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
                <div>
                  <h4 className="text-xs font-bold text-amber-600 dark:text-amber-400">Broker Session Invalid</h4>
                  <p className="text-xs text-[var(--qp-text-muted)] font-sans">
                    {error.replace('CREDENTIAL_ERROR:', '')}
                  </p>
                </div>
              </div>
              <Link
                href="/brokers"
                className="px-3 py-1.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-xs font-medium text-[var(--qp-text)] transition shrink-0"
              >
                Reconnect Broker
              </Link>
            </>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <AlertOctagon className="w-5 h-5 text-rose-500 shrink-0" />
                <div>
                  <h4 className="text-xs font-bold text-rose-500">Live Snapshot Feed Alert</h4>
                  <p className="text-xs text-[var(--qp-text-muted)] font-sans">{error}</p>
                </div>
              </div>
              <button
                onClick={() => fetchData(symbol, marketSegment, true)}
                className="px-3 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-bold hover:bg-rose-600 transition inline-flex items-center gap-1.5 shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Atomic Snapshot Validation */}
      {(() => {
        const isSnapshotValid = Boolean(
          snapshot &&
          snapshot.selected_symbol.toUpperCase().trim() === symbol.toUpperCase().trim() &&
          (snapshot.market_segment || marketSegment).toUpperCase() === marketSegment.toUpperCase()
        );
        const displaySnapshot: Snapshot | null = isSnapshotValid
          ? snapshot
          : (getCachedSnapshot(marketSegment, symbol) || null);
        const isDataReady = Boolean(displaySnapshot);

        return (
          <>
            <div className={`${activeTab === 'screener' ? 'hidden md:block' : 'block'} transition-opacity duration-200 ${isTransitioning && !isDataReady ? 'opacity-70' : 'opacity-100'}`}>
              {marketSegment === 'US' ? (
                <div className="grid grid-cols-3 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 sm:gap-2.5">
                  <StatTile
                    label={`${symbol} Spot`}
                    value={isDataReady && displaySnapshot?.spot_price ? `$${displaySnapshot.spot_price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}
                    color="emerald"
                    icon={<Zap className="w-3.5 h-3.5" />}
                    subtitle="Live Mark (USD)"
                    isLoading={!isDataReady}
                  />
                  <StatTile
                    label="24h Volume"
                    value={isDataReady && displaySnapshot?.volume_24h_usd != null ? (displaySnapshot.volume_24h_usd >= 1e9 ? `$${(displaySnapshot.volume_24h_usd / 1e9).toFixed(2)}B` : `$${(displaySnapshot.volume_24h_usd / 1e6).toFixed(1)}M`) : '—'}
                    color="zinc"
                    icon={<BarChart3 className="w-3.5 h-3.5" />}
                    subtitle="US Turnover"
                    isLoading={!isDataReady}
                  />
                  <StatTile
                    label="Day Range"
                    value={
                      isDataReady && displaySnapshot?.day_high != null && displaySnapshot?.day_low != null
                        ? `$${displaySnapshot.day_low.toFixed(2)} - $${displaySnapshot.day_high.toFixed(2)}`
                        : '—'
                    }
                    color="emerald"
                    icon={<Activity className="w-3.5 h-3.5" />}
                    subtitle="Low - High"
                    isLoading={!isDataReady}
                  />
                  <StatTile
                    label="CBOE VIX"
                    value={isDataReady && displaySnapshot?.cboe_vix != null ? `${displaySnapshot.cboe_vix.toFixed(2)}` : '—'}
                    color={displaySnapshot?.cboe_vix != null && displaySnapshot.cboe_vix > 20 ? 'rose' : 'emerald'}
                    icon={<TrendingUp className="w-3.5 h-3.5" />}
                    subtitle={displaySnapshot?.cboe_vix != null ? 'Index level' : 'VIX unavailable'}
                    isLoading={!isDataReady}
                  />
                  <StatTile
                    label="S&P PCR"
                    value={isDataReady && displaySnapshot?.option_chain_pcr != null ? displaySnapshot.option_chain_pcr.toFixed(2) : '—'}
                    color="emerald"
                    icon={<Activity className="w-3.5 h-3.5" />}
                    subtitle="CBOE Put/Call"
                    isLoading={!isDataReady}
                  />
                  <StatTile
                    label="Trading Hours"
                    value="09:30-16:00"
                    color="amber"
                    icon={<Clock className="w-3.5 h-3.5" />}
                    subtitle="EST Regular Hours"
                    isLoading={!isDataReady}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2.5">
                  <StatTile
                    label={`${symbol} Spot`}
                    value={isDataReady && displaySnapshot?.spot_price ? `₹${displaySnapshot.spot_price.toLocaleString('en-IN')}` : '—'}
                    color="zinc"
                    icon={<Zap className="w-3.5 h-3.5" />}
                    subtitle="Live Spot"
                    isLoading={!isDataReady}
                  />
                  <StatTile
                    label="FII Net"
                    value={isDataReady && displaySnapshot?.fii_net_buy_crores != null ? `${displaySnapshot.fii_net_buy_crores < 0 ? '−' : '+'}₹${Math.abs(displaySnapshot.fii_net_buy_crores).toFixed(0)} Cr` : '—'}
                    color={displaySnapshot?.fii_net_buy_crores != null && displaySnapshot.fii_net_buy_crores >= 0 ? 'emerald' : 'rose'}
                    icon={displaySnapshot?.fii_net_buy_crores != null && displaySnapshot.fii_net_buy_crores >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                    subtitle={displaySnapshot?.fii_net_buy_crores != null && displaySnapshot.fii_net_buy_crores >= 0 ? 'Inst. Buying' : 'Inst. Selling'}
                    isLoading={!isDataReady}
                  />
                  <StatTile
                    label="DII Net"
                    value={isDataReady && displaySnapshot?.dii_net_buy_crores != null ? `${displaySnapshot.dii_net_buy_crores < 0 ? '−' : '+'}₹${Math.abs(displaySnapshot.dii_net_buy_crores).toFixed(0)} Cr` : '—'}
                    color={displaySnapshot?.dii_net_buy_crores != null && displaySnapshot.dii_net_buy_crores >= 0 ? 'emerald' : 'rose'}
                    icon={displaySnapshot?.dii_net_buy_crores != null && displaySnapshot.dii_net_buy_crores >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                    subtitle={displaySnapshot?.dii_net_buy_crores != null && displaySnapshot.dii_net_buy_crores >= 0 ? 'Domestic Buy' : 'Domestic Sell'}
                    isLoading={!isDataReady}
                  />
                  <StatTile
                    label="India VIX"
                    value={isDataReady && displaySnapshot?.india_vix_spot ? displaySnapshot.india_vix_spot.toFixed(2) : '—'}
                    color={displaySnapshot?.india_vix_spot != null && displaySnapshot.india_vix_spot > 18 ? 'rose' : 'emerald'}
                    icon={<TrendingUp className="w-3.5 h-3.5" />}
                    subtitle={displaySnapshot?.india_vix_spot != null ? (displaySnapshot.india_vix_spot > 18 ? 'Elevated volatility' : 'Index level') : 'VIX unavailable'}
                    isLoading={!isDataReady}
                  />
                </div>
              )}
            </div>

            <div className="mt-6 flex flex-col gap-3 border-b border-[var(--qp-border)] pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div role="tablist" aria-label="Market workspaces" className="flex flex-wrap gap-2">
                {tabs.map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex min-h-11 items-center gap-2 rounded-lg border px-4 text-sm font-medium transition ${
                      activeTab === tab.id
                        ? 'border-[var(--qp-border-hover)] bg-[var(--qp-surface)] text-[var(--qp-text)]'
                        : 'border-transparent text-[var(--qp-text-muted)] hover:bg-[var(--qp-surface)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    {tab.icon}
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-4 text-xs text-[var(--qp-text-muted)]">
                {displaySnapshot && <span>Updated {displaySnapshot.snapshot_time || 'recently'} · {displaySnapshot.data_source?.replaceAll('_', ' ')}</span>}
                <button
                  type="button"
                  onClick={() => setShowAlerts(!showAlerts)}
                  aria-expanded={showAlerts}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-medium text-[var(--qp-text-muted)] hover:bg-[var(--qp-surface)] hover:text-[var(--qp-text)]"
                >
                  <Activity className="h-4 w-4" /> Alerts{unreadAlerts > 0 ? ` (${unreadAlerts})` : ''}
                </button>
              </div>
            </div>

            <div className={`pt-6 transition-opacity duration-150 ${isTransitioning && !isDataReady ? 'opacity-60' : 'opacity-100'}`}>
              {activeTab === 'overview' && (
                <div className="space-y-8">
                  <div>
                    <h2 className="text-lg font-semibold text-[var(--qp-text)]">Market overview</h2>
                    <p className="mt-1 text-sm text-[var(--qp-text-muted)]">A quick read on the selected market. Use the other workspaces to investigate.</p>
                  </div>
                  {marketSegment === 'US' ? (
                    <USOverviewCard symbol={symbol} snapshot={displaySnapshot} />
                  ) : (
                    <FIIDIIFlowChart hasBroker={hasBroker} />
                  )}
                </div>
              )}

              {activeTab === 'screener' && (
                <MarketScreener
                  key={marketSegment}
                  hasBroker={hasBroker || marketSegment === 'US'}
                  marketSegment={marketSegment}
                  selectedSymbol={symbol}
                  onSelectSymbol={handleSelectSymbol}
                  
                  onSelectSymbolForOptionChain={nextSymbol => {
                    handleSelectSymbol(nextSymbol);
                    setOptionsView('chain');
                    setActiveTab('options');
                  }}
                />
              )}

              {activeTab === 'options' && (
                <div className="space-y-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="text-lg font-semibold text-[var(--qp-text)]">Options workspace</h2>
                      <p className="mt-1 text-sm text-[var(--qp-text-muted)]">Inspect prices and positioning for {symbol}.</p>
                    </div>
                    <div className="flex gap-2" aria-label="Options view">
                      <button type="button" aria-pressed={optionsView === 'chain'} onClick={() => setOptionsView('chain')} disabled={marketSegment === 'US'} title={marketSegment === 'US' ? 'A supported US options provider is not connected.' : undefined} className={`min-h-10 rounded-lg border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${optionsView === 'chain' ? 'border-[var(--qp-border-hover)] bg-[var(--qp-surface)] text-[var(--qp-text)]' : 'border-transparent text-[var(--qp-text-muted)]'}`}>Option chain</button>
                      <button type="button" aria-pressed={optionsView === 'oi'} onClick={() => setOptionsView('oi')} className={`min-h-10 rounded-lg border px-3 text-sm ${optionsView === 'oi' ? 'border-[var(--qp-border-hover)] bg-[var(--qp-surface)] text-[var(--qp-text)]' : 'border-transparent text-[var(--qp-text-muted)]'}`}>OI buildup</button>
                    </div>
                  </div>
                  {marketSegment === 'INDIAN' && (
                    <div className="space-y-6">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2.5">
                        <StatTile
                          label="PCR"
                          value={isDataReady && displaySnapshot?.option_chain_pcr ? displaySnapshot.option_chain_pcr.toFixed(2) : '—'}
                          color={displaySnapshot?.option_chain_pcr ? (displaySnapshot.option_chain_pcr > 1.2 ? 'emerald' : displaySnapshot.option_chain_pcr < 0.8 ? 'rose' : 'amber') : 'amber'}
                          icon={<Activity className="w-3.5 h-3.5" />}
                          subtitle={displaySnapshot?.option_chain_pcr ? (displaySnapshot.option_chain_pcr > 1.2 ? 'Bullish' : displaySnapshot.option_chain_pcr < 0.8 ? 'Bearish' : 'Neutral') : 'Broker Req.'}
                          isLoading={!isDataReady}
                        />
                        <StatTile
                          label="Max Pain"
                          value={isDataReady && displaySnapshot?.option_chain_max_pain ? `₹${displaySnapshot.option_chain_max_pain.toLocaleString('en-IN')}` : '—'}
                          color="amber"
                          icon={<AlertTriangle className="w-3.5 h-3.5" />}
                          subtitle={displaySnapshot?.option_chain_max_pain ? `Strike (${symbol})` : 'Broker Req.'}
                          isLoading={!isDataReady}
                        />
                      </div>
                      <PCRGauge symbol={symbol} pcr={displaySnapshot?.option_chain_pcr ?? null} hasBroker={hasBroker} onConnectBroker={() => setIsConnectModalOpen(true)} />
                    </div>
                  )}
                  {marketSegment === 'US' && optionsView === 'oi' ? (
                    <UnavailableMarketData title="US open interest is unavailable" description="Connect a supported US options and open-interest provider to inspect positioning. No modeled or estimated OI is shown." />
                  ) : optionsView === 'chain' ? <OptionChainMatrix symbol={symbol} hasBroker={hasBroker || marketSegment === 'US'} marketSegment={marketSegment}  /> : <OIBuildupHeatmap symbol={symbol} hasBroker={hasBroker || marketSegment === 'US'} marketSegment={marketSegment}  />}
                </div>
              )}

              {activeTab === 'context' && (
                <div className="space-y-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="text-lg font-semibold text-[var(--qp-text)]">Market context</h2>
                      <p className="mt-1 text-sm text-[var(--qp-text-muted)]">Institutional flows and volatility, kept separate from trade signals.</p>
                    </div>
                    <div className="flex gap-2" aria-label="Market context view">
                      <button type="button" aria-pressed={contextView === 'flows'} onClick={() => setContextView('flows')} className={`min-h-10 rounded-lg border px-3 text-sm ${contextView === 'flows' ? 'border-[var(--qp-border-hover)] bg-[var(--qp-surface)] text-[var(--qp-text)]' : 'border-transparent text-[var(--qp-text-muted)]'}`}>Flows</button>
                      <button type="button" aria-pressed={contextView === 'volatility'} onClick={() => setContextView('volatility')} className={`min-h-10 rounded-lg border px-3 text-sm ${contextView === 'volatility' ? 'border-[var(--qp-border-hover)] bg-[var(--qp-surface)] text-[var(--qp-text)]' : 'border-transparent text-[var(--qp-text-muted)]'}`}>Volatility</button>
                    </div>
                  </div>
                  {contextView === 'flows' ? (
                    marketSegment === 'INDIAN' ? <FIIDIIFlowChart hasBroker={hasBroker} /> : <UnavailableMarketData title="US institutional flow data is not connected" description="Dark-pool, 13F, and dealer-gamma feeds are unavailable in this workspace. No estimates are shown." />
                  ) : (
                    marketSegment === 'US' ? <USVolatilityPanel snapshot={displaySnapshot} /> : <VIXStructurePanel snapshot={displaySnapshot} />
                  )}
                </div>
              )}
            </div>

            {showAlerts && (
              <aside className="mt-8 border-t border-[var(--qp-border)] pt-5" aria-label="Strategy and market alerts">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[var(--qp-text)]">Strategy &amp; market alerts</h3>
                  <button type="button" onClick={() => setShowAlerts(false)} className="min-h-10 px-2 text-sm text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]">Hide alerts</button>
                </div>
                <StrategyAlertsFeed alerts={alerts} onRefresh={() => fetchData(symbol, marketSegment, true)} />
              </aside>
            )}
          </>
        );
      })()}

      {/* Smart In-App Conversion & Broker Connect Modal */}
      <SmartConversionModal
        isOpen={isConnectModalOpen}
        onClose={() => setIsConnectModalOpen(false)}
        triggerContext="GENERAL"
        onSuccess={() => fetchData(symbol, marketSegment, true)}
      />

      {/* User Manual Modal */}
      <UserManualModal
        isOpen={isManualOpen}
        onClose={() => setIsManualOpen(false)}
        initialTopic="market-intelligence"
      />
    </div>
  );
}

// ───────────────────── Sub-Components ─────────────────────

function StatTile({
  label,
  value,
  color,
  icon,
  subtitle,
  isLoading = false,
}: {
  label: string;
  value: string;
  color: 'zinc' | 'cyan' | 'emerald' | 'rose' | 'amber';
  icon: React.ReactNode;
  subtitle: string;
  isLoading?: boolean;
}) {
  const colorStyles: Record<string, string> = {
    zinc: 'text-[var(--qp-text-muted)]',
    cyan: 'text-[var(--qp-text-muted)]',
    emerald: 'text-emerald-500',
    rose: 'text-rose-500',
    amber: 'text-amber-500',
  };

  return (
    <div className="p-3 rounded-md bg-[var(--qp-surface)] border border-[var(--qp-border)] flex flex-col justify-between hover:border-[var(--qp-border-hover)] transition-colors min-h-[64px]">
      <div className="flex items-center justify-between text-[var(--qp-text-dim)] gap-1">
        <span className="text-[9px] sm:text-[10px] font-sans font-bold uppercase tracking-wider truncate">{label}</span>
        <span className={`shrink-0 ${colorStyles[color]} scale-90 sm:scale-100`}>{icon}</span>
      </div>
      <div className="text-xs sm:text-lg font-bold font-sans tabular-nums tracking-tight text-[var(--qp-text)] my-0.5 truncate flex items-center">
        {isLoading ? (
          <span className="inline-block w-12 sm:w-20 h-4 sm:h-5 rounded bg-[var(--qp-bg-secondary)]" />
        ) : (
          value
        )}
      </div>
      <div className="text-[8px] sm:text-[10px] text-[var(--qp-text-muted)] font-sans truncate leading-none">
        {subtitle}
      </div>
    </div>
  );
}

function VIXStructurePanel({ snapshot }: { snapshot: Snapshot | null }) {
  const spot = snapshot?.india_vix_spot;
  if (spot == null) return <UnavailableMarketData title="India VIX is unavailable" description="Connect a live data provider to view the current volatility index." />;
  return (
    <div className="max-w-2xl border-y border-[var(--qp-border)] py-5">
      <h3 className="text-lg font-semibold text-[var(--qp-text)]">India VIX</h3>
      <p className="mt-4 text-4xl font-semibold text-[var(--qp-text)]">{spot.toFixed(2)}</p>
      <p className="mt-3 max-w-[65ch] text-sm leading-6 text-[var(--qp-text-muted)]">Latest index level. A futures term structure requires actual VIX futures quotes, so no forward curve is estimated here.</p>
      <p className="mt-3 text-xs text-[var(--qp-text-muted)]">Source: {snapshot?.data_source?.replaceAll('_', ' ') || 'Unavailable'}</p>
    </div>
  );
}

function UnavailableMarketData({ title, description }: { title: string; description: string }) {
  return (
    <div className="max-w-xl border-y border-[var(--qp-border)] py-8">
      <AlertTriangle className="h-5 w-5 text-amber-400" />
      <h3 className="mt-4 text-base font-semibold text-[var(--qp-text)]">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-[var(--qp-text-muted)]">{description}</p>
    </div>
  );
}

function USOverviewCard({ symbol, snapshot }: { symbol: string; snapshot: Snapshot | null }) {
  const isValid = Boolean(snapshot && snapshot.selected_symbol.toUpperCase().trim() === symbol.toUpperCase().trim());
  const spot = isValid ? snapshot?.spot_price ?? null : null;
  const vol24h = isValid ? snapshot?.volume_24h_usd ?? null : null;
  const vix = isValid ? snapshot?.cboe_vix ?? null : null;

  return (
    <div className="p-5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
      <div>
        <h2 className="text-lg font-semibold text-[var(--qp-text)]">{symbol}</h2>
        <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--qp-text)]">{spot != null && spot > 0 ? `$${spot.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}</p>
        <p className="mt-1 text-xs text-[var(--qp-text-muted)]">Latest available quote · {snapshot?.data_source?.replaceAll('_', ' ') || 'Source unavailable'}</p>
      </div>

      <div className="flex items-center gap-4">
        <div className="text-right">
          <div className="text-[10px] text-[var(--qp-text-dim)] uppercase">24h USD Turnover</div>
          <div className="text-sm font-bold font-metric tabular-nums text-[var(--qp-text)]">
            {vol24h == null ? '—' : vol24h >= 1e9 ? `$${(vol24h / 1e9).toFixed(2)}B` : `$${(vol24h / 1e6).toFixed(1)}M`}
          </div>
        </div>
        <div className="hidden sm:block h-8 w-px bg-[var(--qp-border)]" />
        <div className="text-right">
          <div className="text-[10px] text-[var(--qp-text-dim)] uppercase">CBOE VIX 30D</div>
          <div className="text-sm font-bold font-metric tabular-nums text-emerald-500">
            {vix != null ? vix.toFixed(2) : '—'}
          </div>
        </div>
      </div>
    </div>
  );
}


function USVolatilityPanel({ snapshot }: { snapshot: Snapshot | null }) {
  const vix = snapshot?.cboe_vix;
  if (vix == null) return <UnavailableMarketData title="CBOE VIX is unavailable" description="Connect a supported US volatility data provider to view the current index. No estimated futures curve is shown." />;
  return (
    <div className="max-w-2xl border-y border-[var(--qp-border)] py-5">
      <h3 className="text-lg font-semibold text-[var(--qp-text)]">CBOE VIX</h3>
      <p className="mt-4 text-4xl font-semibold text-[var(--qp-text)]">{vix.toFixed(2)}</p>
      <p className="mt-3 text-sm leading-6 text-[var(--qp-text-muted)]">Latest index level. A futures term structure requires actual VIX futures quotes, so no forward curve is estimated here.</p>
    </div>
  );
}



