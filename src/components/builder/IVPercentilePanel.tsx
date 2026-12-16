'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Activity, AlertTriangle, RefreshCw, TrendingUp } from 'lucide-react';

interface IVPercentileData {
  symbol: string;
  spot_price: number;
  realized_vol_30d: number;
  iv_percentile: number;
  iv_rank: number;
  expected_move_7d: number;
  expected_move_30d: number;
  upper_strike_7d: number;
  lower_strike_7d: number;
  upper_strike_30d: number;
  lower_strike_30d: number;
  data_source: 'realized_vol_proxy' | 'broker_iv';
}

interface IVPercentilePanelProps {
  symbol?: string;
  onStrikeSelected?: (strike: number, side: 'CE' | 'PE') => void;
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

async function fetchIVData(symbol: string): Promise<IVPercentileData | null> {
  try {
    const res = await fetch(`${API_BASE}/options/iv-percentile?symbol=${encodeURIComponent(symbol)}`);
    if (res.ok) return res.json();
  } catch {
    // Backend unavailable — compute client-side from YF data proxy
  }
  // Compute synthetic realized vol proxy
  return computeRealizedVolProxy(symbol);
}

async function computeRealizedVolProxy(symbol: string): Promise<IVPercentileData> {
  let spotPrice = 24000;
  let realizedVol30d = 0.15;
  let ivPercentile = 50;
  let ivRank = 50;

  try {
    const res = await fetch(`/api/chart/candles?symbol=${encodeURIComponent(symbol)}&timeframe=1d&days=365`);
    if (res.ok) {
      const data = await res.json();
      const candles = data.candles || [];
      if (typeof data.currentPrice === 'number' && data.currentPrice > 0) {
        spotPrice = data.currentPrice;
      } else if (candles.length > 0) {
        spotPrice = candles[candles.length - 1].close;
      }

      if (candles.length >= 35) {
        const closes = candles.map((c: any) => c.close);
        const rets: number[] = [];
        for (let i = 1; i < closes.length; i++) {
          rets.push(Math.log(closes[i] / closes[i - 1]));
        }

        const rolling30: number[] = [];
        for (let i = 30; i <= rets.length; i++) {
          const window = rets.slice(i - 30, i);
          const mean = window.reduce((a, b) => a + b, 0) / 30;
          const variance = window.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / 29;
          const annualizedVol = Math.sqrt(variance) * Math.sqrt(252);
          rolling30.push(annualizedVol);
        }

        if (rolling30.length > 0) {
          const currentVol = rolling30[rolling30.length - 1];
          const minVol = Math.min(...rolling30);
          const maxVol = Math.max(...rolling30);
          const countBelow = rolling30.filter((v) => v < currentVol).length;

          realizedVol30d = Math.round(currentVol * 1000) / 1000;
          ivPercentile = Math.round((countBelow / rolling30.length) * 100);
          ivRank = maxVol > minVol ? Math.round(((currentVol - minVol) / (maxVol - minVol)) * 100) : 50;
        }
      }
    }
  } catch {}

  const isBankNifty = symbol.toUpperCase().includes('BANKNIFTY');
  const isCrypto = symbol.toUpperCase().includes('BTC') || symbol.toUpperCase().includes('ETH') || symbol.toUpperCase().includes('SOL');
  const strikeInterval = isCrypto ? 100 : isBankNifty ? 100 : 50;

  // Expected move = spot * realized_vol * sqrt(DTE / 365)
  const expectedMove7d = spotPrice * realizedVol30d * Math.sqrt(7 / 365);
  const expectedMove30d = spotPrice * realizedVol30d * Math.sqrt(30 / 365);

  return {
    symbol,
    spot_price: Math.round(spotPrice * 100) / 100,
    realized_vol_30d: realizedVol30d,
    iv_percentile: ivPercentile,
    iv_rank: ivRank,
    expected_move_7d: Math.round(expectedMove7d),
    expected_move_30d: Math.round(expectedMove30d),
    upper_strike_7d: Math.round((spotPrice + expectedMove7d) / strikeInterval) * strikeInterval,
    lower_strike_7d: Math.round((spotPrice - expectedMove7d) / strikeInterval) * strikeInterval,
    upper_strike_30d: Math.round((spotPrice + expectedMove30d) / strikeInterval) * strikeInterval,
    lower_strike_30d: Math.round((spotPrice - expectedMove30d) / strikeInterval) * strikeInterval,
    data_source: 'realized_vol_proxy',
  };
}

export default function IVPercentilePanel({ symbol = 'NIFTY50', onStrikeSelected }: IVPercentilePanelProps) {
  const [data, setData] = useState<IVPercentileData | null>(null);
  const [loading, setLoading] = useState(false);
  const [dte, setDte] = useState<7 | 30>(7);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await fetchIVData(symbol);
    setData(result);
    setLoading(false);
  }, [symbol]);

  useEffect(() => { load(); }, [load]);

  const expectedMove = dte === 7 ? data?.expected_move_7d : data?.expected_move_30d;
  const upperStrike = dte === 7 ? data?.upper_strike_7d : data?.upper_strike_30d;
  const lowerStrike = dte === 7 ? data?.lower_strike_7d : data?.lower_strike_30d;

  const ivPct = data?.iv_percentile ?? 0;
  const ivColor = ivPct >= 70 ? 'text-rose-400' : ivPct >= 40 ? 'text-amber-400' : 'text-emerald-400';
  const ivBg = ivPct >= 70 ? 'bg-rose-950/40 border-rose-500/30' : ivPct >= 40 ? 'bg-amber-950/40 border-amber-500/30' : 'bg-emerald-950/40 border-emerald-500/30';
  const ivLabel = ivPct >= 70 ? 'HIGH — sell premium' : ivPct >= 40 ? 'NEUTRAL — balanced' : 'LOW — buy premium';

  return (
    <div className="bg-[var(--qp-surface)] border border-qp-border/60 rounded-2xl p-4 space-y-4 font-sans select-none">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-qp-border/40 pb-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[var(--qp-text)]" />
          <span className="text-xs font-bold text-qp-text">IV Percentile &amp; Expected Move</span>
          <span className="text-[10px] px-2 py-0.5 rounded border bg-qp-border/40 border-qp-border text-qp-text-dim">
            {symbol}
          </span>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="p-1.5 rounded-lg text-qp-text-dim hover:text-[var(--qp-text)] transition-all cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Realized Vol Proxy Notice */}
      {data?.data_source === 'realized_vol_proxy' && (
        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/20 text-[10px] text-amber-300">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>
            Using <strong>Realized Vol proxy</strong> — approximate until real broker option chain IV data is wired in.
            Connect a broker in Settings to get live IV from the option chain.
          </span>
        </div>
      )}

      {loading && !data ? (
        <div className="text-xs text-qp-text-dim text-center py-4">Computing realized vol proxy...</div>
      ) : data ? (
        <>
          {/* KPI Row */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-[var(--qp-surface)] rounded-xl p-3 border border-qp-border/40 space-y-1">
              <div className="text-[10px] text-qp-text-dim uppercase tracking-wider">IV Percentile</div>
              <div className={`text-2xl font-bold ${ivColor}`}>{ivPct}%</div>
              <div className={`text-[10px] px-2 py-0.5 rounded border ${ivBg} ${ivColor} font-bold`}>{ivLabel}</div>
            </div>

            <div className="bg-[var(--qp-surface)] rounded-xl p-3 border border-qp-border/40 space-y-1">
              <div className="text-[10px] text-qp-text-dim uppercase tracking-wider">Realized Vol (30d)</div>
              <div className="text-2xl font-bold text-[var(--qp-text)]">{((data.realized_vol_30d) * 100).toFixed(1)}%</div>
              <div className="text-[10px] text-qp-text-dim">Annualized HV</div>
            </div>

            <div className="bg-[var(--qp-surface)] rounded-xl p-3 border border-qp-border/40 space-y-1">
              <div className="text-[10px] text-qp-text-dim uppercase tracking-wider">Spot Price</div>
              <div className="text-2xl font-bold text-qp-text">₹{data.spot_price.toLocaleString('en-IN')}</div>
              <div className="text-[10px] text-qp-text-dim">LTP</div>
            </div>
          </div>

          {/* DTE Toggle */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-qp-text-dim uppercase tracking-wider">Expected Move for DTE:</span>
            <div className="flex gap-1 p-1 bg-black/40 rounded-xl border border-qp-border/30">
              {([7, 30] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDte(d)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    dte === d
                      ? 'bg-zinc-800/60 text-[var(--qp-text)] border border-[var(--qp-border)]'
                      : 'text-qp-text-dim hover:text-qp-text border border-transparent'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>

          {/* Expected Move Bands */}
          <div className="space-y-2">
            <div className="text-[10px] text-qp-text-dim uppercase tracking-wider flex items-center gap-1">
              <TrendingUp className="w-3 h-3" />
              ±1σ Expected Move ({dte}d DTE) = ±₹{expectedMove?.toLocaleString('en-IN')}
            </div>

            {/* Visual strike band */}
            <div className="relative h-12 bg-[var(--qp-surface)] rounded-xl border border-qp-border/40 overflow-hidden">
              <div className="absolute inset-0 flex items-center justify-between px-4">
                {/* Lower bound */}
                <button
                  type="button"
                  onClick={() => onStrikeSelected?.(lowerStrike!, 'PE')}
                  className="group flex flex-col items-center cursor-pointer"
                >
                  <span className="text-[10px] text-rose-400 font-bold group-hover:text-rose-300">
                    ₹{lowerStrike?.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[9px] text-rose-400/60 group-hover:text-rose-400">PE Strike</span>
                </button>

                {/* Center — spot */}
                <div className="flex flex-col items-center">
                  <span className="text-[10px] text-[var(--qp-text)] font-bold">
                    ₹{data.spot_price.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[9px] text-qp-text-dim">ATM Spot</span>
                </div>

                {/* Upper bound */}
                <button
                  type="button"
                  onClick={() => onStrikeSelected?.(upperStrike!, 'CE')}
                  className="group flex flex-col items-center cursor-pointer"
                >
                  <span className="text-[10px] text-emerald-400 font-bold group-hover:text-emerald-300">
                    ₹{upperStrike?.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[9px] text-emerald-400/60 group-hover:text-emerald-400">CE Strike</span>
                </button>
              </div>

              {/* Center line */}
              <div className="absolute left-1/2 top-2 bottom-2 w-px bg-[var(--qp-text)] text-[var(--qp-surface)]/30" />
            </div>

            <p className="text-[10px] text-qp-text-dim">
              Click a strike to use it in your strategy. Strikes rounded to nearest 50 point.
            </p>
          </div>
        </>
      ) : null}
    </div>
  );
}
