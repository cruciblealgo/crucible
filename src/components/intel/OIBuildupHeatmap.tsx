'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { AlertOctagon, RefreshCw, ShieldCheck } from 'lucide-react';
import { ConnectBrokerButton } from '@/components/broker/ConnectBrokerButton';

interface StrikeData {
  strike: number;
  ce_oi: number;
  pe_oi: number;
  ce_oi_change: number;
  pe_oi_change: number;
  ce_iv: number | null;
  pe_iv: number | null;
}

export function OIBuildupHeatmap({
  symbol,
  hasBroker,
  marketSegment = 'INDIAN',
  userId,
}: {
  symbol: string;
  hasBroker: boolean;
  marketSegment?: 'INDIAN' | 'US';
  userId?: string;
}) {
  const [strikes, setStrikes] = useState<StrikeData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState('');

  const cacheRef = React.useRef<Record<string, StrikeData[]>>({});
  const abortControllerRef = React.useRef<AbortController | null>(null);
  const requestIdRef = React.useRef<number>(0);

  const isUS = marketSegment === 'US';

  useEffect(() => {
    const cacheKey = `${marketSegment}:${symbol}`;
    const cached = cacheRef.current[cacheKey];
    if (cached && cached.length > 0) {
      setStrikes(cached);
      setLoading(false);
    } else {
      setStrikes([]);
      setLoading(true);
    }
    fetchOI(Boolean(cached));
    const interval = setInterval(() => fetchOI(true), 15000);
    return () => {
      clearInterval(interval);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [symbol, hasBroker, marketSegment, isUS, userId]);

  async function fetchOI(isSilent = false) {
    if (!isSilent && strikes.length === 0) {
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
      let url = `/api/market-intelligence?endpoint=oi-buildup&symbol=${encodeURIComponent(symbol)}&segment=${marketSegment}`;
      if (userId) {
        url += `&`;
      }
      const resp = await fetch(url, { signal: abortController.signal });
      const data = await resp.json();

      if (currentRequestId !== requestIdRef.current) return;

      if (!resp.ok) {
        if (strikes.length === 0 && !isSilent) {
          setError(data.error || `Failed to fetch live OI buildup for ${symbol} (${resp.status})`);
          setStrikes([]);
        }
      } else {
        if (data.data_source === 'NO_BROKER' && (!data.strikes || data.strikes.length === 0)) {
          setError('NO_BROKER_CONNECTED');
          setStrikes([]);
        } else if (data.data_source === 'INVALID_CREDENTIALS') {
          setError(data.credential_error || 'Invalid broker API credentials');
          setStrikes([]);
        } else {
          const list = data.strikes || [];
          setDataSource(data.data_source || '');
          setStrikes(list);
          cacheRef.current[`${marketSegment}:${symbol}`] = list;
          setError(null);
        }
      }
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      if (currentRequestId === requestIdRef.current && strikes.length === 0 && !isSilent) {
        setError(err.message || `OI data provider connection timed out for ${symbol}.`);
        setStrikes([]);
      }
    } finally {
      if (currentRequestId === requestIdRef.current && !isSilent) {
        setLoading(false);
      }
    }
  }

  const formatOI = (val: number) => {
    if (!val || val <= 0) return '';
    if (val >= 10000000) return `${(val / 10000000).toFixed(2)}Cr`;
    if (val >= 100000) return `${(val / 100000).toFixed(1)}L`;
    if (val >= 1000) return `${(val / 1000).toFixed(1)}k`;
    if (val >= 10) return `${Math.round(val)}`;
    return `${val.toFixed(1)}`;
  };

  const maxOI = useMemo(() => {
    if (!strikes.length) return 1;
    return Math.max(...strikes.map(s => Math.max(s.ce_oi || 0, s.pe_oi || 0)), 1);
  }, [strikes]);

  const maxChange = useMemo(() => {
    if (!strikes.length) return 1;
    return Math.max(...strikes.map(s => Math.max(Math.abs(s.ce_oi_change || 0), Math.abs(s.pe_oi_change || 0))), 1);
  }, [strikes]);

  if (loading) {
    return <div className="text-[var(--qp-text-muted)] text-center py-8">Loading live OI data...</div>;
  }

  if (error) {
    if (error === 'NO_BROKER_CONNECTED') {
      return (
        <div className="p-8 rounded-2xl border border-zinc-700/60 bg-zinc-200 text-zinc-900/5 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-zinc-800/50 border border-zinc-700/50 text-zinc-400 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[var(--qp-text)]">
              Broker Connection Required
            </h3>
            <p className="text-xs text-[var(--qp-text-muted)] font-sans max-w-lg mx-auto mt-1">
              Connect your broker API keys to access live OI buildup and strike-wise analytics.
            </p>
          </div>
          <div className="pt-2">
            <ConnectBrokerButton
              href="/brokers"
              size="lg"
              variant="primary"
              showAuthStatus
            />
          </div>
        </div>
      );
    }
    return (
      <div className="p-6 rounded-xl bg-rose-500/10 border border-rose-500/30 text-center space-y-3">
        <div className="flex items-center justify-center gap-2 text-rose-500 font-bold">
          <AlertOctagon className="w-5 h-5" />
          <span>OI Buildup Feed Error</span>
        </div>
        <p className="text-xs text-[var(--qp-text-muted)] font-sans max-w-lg mx-auto">
          {error}
        </p>
        <button
          onClick={() => fetchOI()}
          className="px-4 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-bold hover:bg-rose-600 transition inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry Live Fetch</span>
        </button>
      </div>
    );
  }

  if (!strikes.length) {
    return <div className="text-[var(--qp-text-muted)] text-center py-8">No OI records returned for {symbol}</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-[var(--qp-text)]">
            {symbol} OI by Strike
          </h3>
          <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
            {dataSource.replaceAll('_', ' ') || 'Source unavailable'}
          </span>
        </div>
        <div className="flex items-center gap-4 text-[10px] font-sans">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded bg-rose-500/60" /> CE OI
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded bg-emerald-500/60" /> PE OI
          </span>
        </div>
      </div>

      {/* Heatmap Grid */}
      <div className="space-y-1.5 max-h-80 overflow-y-auto pr-2">
        {strikes.map(s => {
          const ceRatio = s.ce_oi / maxOI;
          const peRatio = s.pe_oi / maxOI;

          return (
            <div
              key={s.strike}
              className="flex items-center gap-2 text-xs font-sans py-1 px-2 rounded hover:bg-[var(--qp-bg)] transition"
            >
              {/* CE Bar (grows left) */}
              <div className="flex-1 flex justify-end">
                <div
                  className="h-5 rounded-l bg-gradient-to-l from-rose-500/80 to-rose-500/30 flex items-center justify-end pr-1.5 text-[10px] text-rose-200 transition-all font-sans"
                  style={{ width: `${ceRatio > 0 ? Math.max(ceRatio * 100, 4) : 0}%` }}
                >
                  {formatOI(s.ce_oi)}
                </div>
              </div>

              {/* Strike Price */}
              <div className="w-16 text-center font-bold text-[var(--qp-text)] bg-[var(--qp-bg)] py-0.5 rounded text-[11px] border border-[var(--qp-border)]">
                {s.strike}
              </div>

              {/* PE Bar (grows right) */}
              <div className="flex-1 flex justify-start">
                <div
                  className="h-5 rounded-r bg-gradient-to-r from-emerald-500/80 to-emerald-500/30 flex items-center justify-start pl-1.5 text-[10px] text-emerald-200 transition-all font-sans"
                  style={{ width: `${peRatio > 0 ? Math.max(peRatio * 100, 4) : 0}%` }}
                >
                  {formatOI(s.pe_oi)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
