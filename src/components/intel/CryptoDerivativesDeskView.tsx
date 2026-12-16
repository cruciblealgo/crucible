'use client';

import React, { useState, useEffect } from 'react';
import {
  Zap,
  TrendingUp,
  TrendingDown,
  Activity,
  Layers,
  Clock,
  RefreshCw,
  AlertTriangle,
  Flame,
  ShieldCheck,
  Compass,
  ArrowUpRight,
  ArrowDownRight,
  Target,
  BarChart3,
  Percent,
} from 'lucide-react';
import type { CryptoDerivativesIntelligence } from '@/lib/commodity-market-data';

interface CryptoDerivativesDeskViewProps {
  symbol: string;
  viewMode: 'funding' | 'liquidations';
}

export function CryptoDerivativesDeskView({ symbol, viewMode }: CryptoDerivativesDeskViewProps) {
  const [data, setData] = useState<CryptoDerivativesIntelligence | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [countdownSeconds, setCountdownSeconds] = useState<number>(0);

  const fetchDeskData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/market-intelligence?endpoint=crypto-derivatives&symbol=${encodeURIComponent(symbol)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to fetch crypto derivatives data`);
      const result = await res.json();
      setData(result);
      if (result?.funding_matrix?.[0]?.time_remaining_seconds) {
        setCountdownSeconds(result.funding_matrix[0].time_remaining_seconds);
      }
    } catch (err: any) {
      setError(err.message || 'Could not load Crypto Derivatives Desk data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDeskData();
  }, [symbol]);

  // Real-time ticking countdown to next UTC settlement
  useEffect(() => {
    if (countdownSeconds <= 0) return;
    const interval = setInterval(() => {
      setCountdownSeconds(prev => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [countdownSeconds]);

  const formatCountdown = (totalSec: number) => {
    const hours = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  if (loading && !data) {
    return (
      <div className="p-8 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex flex-col items-center justify-center gap-3 min-h-[320px]">
        <RefreshCw className="w-6 h-6 text-zinc-400 animate-spin" />
        <span className="text-xs font-sans text-[var(--qp-text-muted)]">
          Streaming Global Perpetual Derivatives & Funding Matrix ({symbol})...
        </span>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="p-6 rounded-2xl bg-rose-500/5 border border-rose-500/20 text-center space-y-3">
        <AlertTriangle className="w-6 h-6 text-rose-500 mx-auto" />
        <p className="text-xs font-sans text-rose-500">{error}</p>
        <button
          onClick={fetchDeskData}
          className="px-4 py-1.5 rounded-lg text-xs font-sans font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30 hover:bg-rose-500/30 transition cursor-pointer"
        >
          Retry Feed
        </button>
      </div>
    );
  }

  if (!data) return null;

  // ─────────────────────────────────────────────────────────────────────────────
  // VIEW MODE 1: FUNDING MATRIX & 4-QUADRANT POSITIONING
  // ─────────────────────────────────────────────────────────────────────────────
  if (viewMode === 'funding') {
    const quad = data.oi_trend_quadrant;
    const pos = data.positioning;
    const nextUTC = data.funding_matrix[0]?.next_settlement_utc || '00:00 UTC';

    return (
      <div className="space-y-6">
        {/* Top Header Card */}
        <div className="p-4 sm:p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-bold bg-zinc-800/50 text-zinc-400 dark:text-zinc-300 border border-zinc-700/50">
                COINGLASS & DERIBIT STANDARD
              </span>
              <span className="text-xs font-sans text-[var(--qp-text-muted)]">Global Perpetual Swaps</span>
            </div>
            <h2 className="text-lg font-bold text-[var(--qp-text)] mt-1 font-sans">
              Funding Rate Matrix & OI Positioning Desk
            </h2>
            <p className="text-xs text-[var(--qp-text-muted)] mt-0.5">
              Multi-asset 8h funding rates, countdown settlement clock & institutional positioning quadrant
            </p>
          </div>

          <div className="flex items-center gap-3">
            {/* UTC Countdown Pill */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] font-sans text-xs">
              <Clock className="w-3.5 h-3.5 text-zinc-300" />
              <span className="text-[var(--qp-text-dim)]">Settlement:</span>
              <span className="font-bold font-metric tabular-nums text-zinc-300">{formatCountdown(countdownSeconds)}</span>
              <span className="text-[10px] font-metric tabular-nums text-[var(--qp-text-dim)]">({nextUTC})</span>
            </div>

            <button
              type="button"
              onClick={fetchDeskData}
              disabled={loading}
              className="p-2 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
              title="Refresh funding feed"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-zinc-400' : ''}`} />
            </button>
          </div>
        </div>

        {/* 1. Multi-Coin 8-Hour Funding Rate Matrix */}
        <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Percent className="w-4 h-4 text-zinc-400" />
              <h3 className="text-sm font-bold text-[var(--qp-text)]">Multi-Asset 8h Funding Rate Matrix</h3>
            </div>
            <span className="text-xs font-metric tabular-nums text-[var(--qp-text-dim)]">Settles every 8h (00:00, 08:00, 16:00 UTC)</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {data.funding_matrix.map(item => {
              const isOverheated = item.sentiment === 'BULLISH_OVERHEATED';
              const isNegative = item.sentiment === 'BEARISH_NEGATIVE';
              const ratePct = item.funding_rate_8h * 100;

              return (
                <div
                  key={item.symbol}
                  className={`p-3.5 rounded-xl bg-[var(--qp-bg)] border transition-all ${
                    item.symbol === symbol
                      ? 'border-zinc-700/50 shadow-sm'
                      : 'border-[var(--qp-border)] hover:border-[var(--qp-border-hover)]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--qp-text)]">{item.symbol}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-sans font-bold ${
                        isOverheated
                          ? 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
                          : isNegative
                          ? 'bg-purple-500/10 text-purple-400 border border-purple-500/20'
                          : 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                      }`}
                    >
                      {isOverheated ? 'OVERHEATED' : isNegative ? 'NEGATIVE' : 'NEUTRAL'}
                    </span>
                  </div>

                  <div className="mt-2 space-y-0.5">
                    <div className="text-base font-bold font-metric tabular-nums text-[var(--qp-text)]">
                      {ratePct >= 0 ? '+' : ''}{ratePct.toFixed(4)}%
                    </div>
                    <div className="text-[10px] text-[var(--qp-text-dim)]">
                      APR: <span className="font-bold font-metric tabular-nums text-[var(--qp-text-muted)]">{item.annualized_apr >= 0 ? '+' : ''}{item.annualized_apr.toFixed(2)}%</span>
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-[var(--qp-border)] flex items-center justify-between text-[9px] text-[var(--qp-text-dim)]">
                    <span className="font-metric tabular-nums">Next: {item.next_settlement_utc}</span>
                    <span>{item.name}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 2-Column Grid: 4-Quadrant Positioning Matrix & Long/Short Account Dominance */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Panel A: 4-Quadrant OI Positioning Matrix */}
          <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-zinc-400" />
                <h3 className="text-sm font-bold text-[var(--qp-text)]">4-Quadrant Institutional Matrix</h3>
              </div>
              <span className="text-xs text-[var(--qp-text-dim)]">Price vs OI Dynamics</span>
            </div>

            {/* 2x2 Visual Quadrant Grid */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              {/* Q1: Long Buildup */}
              <div
                className={`p-3 rounded-xl border transition-all ${
                  quad.quadrant === 'LONG_BUILDUP'
                    ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400 shadow-sm ring-1 ring-emerald-500/30'
                    : 'bg-[var(--qp-bg)] border-[var(--qp-border)] text-[var(--qp-text-dim)]'
                }`}
              >
                <div className="flex items-center justify-between font-bold">
                  <span>Long Buildup</span>
                  <span className="text-[10px] font-metric tabular-nums">Price ▲ | OI ▲</span>
                </div>
                <p className="text-[10px] mt-1 text-[var(--qp-text-muted)]">
                  Organic institutional buying & leverage accumulation
                </p>
              </div>

              {/* Q2: Short Squeeze */}
              <div
                className={`p-3 rounded-xl border transition-all ${
                  quad.quadrant === 'SHORT_SQUEEZE'
                    ? 'bg-zinc-800/50 border-zinc-700 text-zinc-300 shadow-sm ring-1 ring-zinc-600/30'
                    : 'bg-[var(--qp-bg)] border-[var(--qp-border)] text-[var(--qp-text-dim)]'
                }`}
              >
                <div className="flex items-center justify-between font-bold">
                  <span>Short Squeeze</span>
                  <span className="text-[10px] font-metric tabular-nums">Price ▲ | OI ▼</span>
                </div>
                <p className="text-[10px] mt-1 text-[var(--qp-text-muted)]">
                  Forced short stop runs & liquidations driving rally
                </p>
              </div>

              {/* Q3: Short Buildup */}
              <div
                className={`p-3 rounded-xl border transition-all ${
                  quad.quadrant === 'SHORT_BUILDUP'
                    ? 'bg-rose-500/10 border-rose-500 text-rose-400 shadow-sm ring-1 ring-rose-500/30'
                    : 'bg-[var(--qp-bg)] border-[var(--qp-border)] text-[var(--qp-text-dim)]'
                }`}
              >
                <div className="flex items-center justify-between font-bold">
                  <span>Short Buildup</span>
                  <span className="text-[10px] font-metric tabular-nums">Price ▼ | OI ▲</span>
                </div>
                <p className="text-[10px] mt-1 text-[var(--qp-text-muted)]">
                  Aggressive short leverage suppressing price
                </p>
              </div>

              {/* Q4: Long Liquidation */}
              <div
                className={`p-3 rounded-xl border transition-all ${
                  quad.quadrant === 'LONG_LIQUIDATION'
                    ? 'bg-amber-500/10 border-amber-500 text-amber-400 shadow-sm ring-1 ring-amber-500/30'
                    : 'bg-[var(--qp-bg)] border-[var(--qp-border)] text-[var(--qp-text-dim)]'
                }`}
              >
                <div className="flex items-center justify-between font-bold">
                  <span>Long Liquidation</span>
                  <span className="text-[10px] font-metric tabular-nums">Price ▼ | OI ▼</span>
                </div>
                <p className="text-[10px] mt-1 text-[var(--qp-text-muted)]">
                  Forced long cascade flush & margin de-risking
                </p>
              </div>
            </div>

            {/* Active Quadrant Details */}
            <div className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--qp-text-dim)]">Detected Regime:</span>
                <span className="font-bold text-zinc-300">{quad.label}</span>
              </div>
              <div className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                <strong className="text-[var(--qp-text)] block mb-0.5">Institutional Bias:</strong>
                {quad.institutional_bias}
              </div>
              <div className="pt-2 border-t border-[var(--qp-border)] text-xs text-amber-500/90 leading-relaxed font-sans">
                <strong className="text-amber-400 block mb-0.5 uppercase text-[10px]">Algorithmic Execution Rule:</strong>
                {quad.actionable_insight}
              </div>
            </div>
          </div>

          {/* Panel B: Long / Short Ratio & Taker Dominance */}
          <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-emerald-500" />
                <h3 className="text-sm font-bold text-[var(--qp-text)]">Account Positioning & Taker Volume</h3>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-sans font-bold ${
                  pos.taker_dominance === 'BUYERS'
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                    : pos.taker_dominance === 'SELLERS'
                    ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                    : 'bg-zinc-500/10 text-zinc-400 border border-zinc-500/20'
                }`}
              >
                {pos.taker_dominance} DOMINANT
              </span>
            </div>

            {/* Long / Short Hero Number */}
            <div className="flex items-baseline justify-between">
              <div>
                <span className="text-3xl font-bold font-metric tabular-nums text-[var(--qp-text)] tracking-tight">
                  {pos.long_short_ratio.toFixed(2)}
                </span>
                <span className="text-xs font-sans text-[var(--qp-text-muted)] ml-2">Long / Short Ratio</span>
              </div>
              <div className="text-right text-xs">
                <span className="text-emerald-400 font-bold font-metric tabular-nums">{pos.long_account_pct}% Long</span>
                <span className="text-[var(--qp-text-dim)] mx-1.5">/</span>
                <span className="text-rose-400 font-bold font-metric tabular-nums">{pos.short_account_pct}% Short</span>
              </div>
            </div>

            {/* Ratio Split Bar */}
            <div className="h-3 w-full rounded-full bg-zinc-800 overflow-hidden flex">
              <div className="h-full bg-emerald-500 transition-all duration-500" style={{ width: `${pos.long_account_pct}%` }} />
              <div className="h-full bg-rose-500 transition-all duration-500" style={{ width: `${pos.short_account_pct}%` }} />
            </div>

            {/* Taker Buy vs Sell Volume */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Taker Buy (Market Ask)</span>
                <span className="text-sm font-bold font-metric tabular-nums text-emerald-400">
                  ${(pos.taker_buy_volume_usd / 1e9).toFixed(2)}B
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Taker Sell (Market Bid)</span>
                <span className="text-sm font-bold font-metric tabular-nums text-rose-400">
                  ${(pos.taker_sell_volume_usd / 1e9).toFixed(2)}B
                </span>
              </div>
            </div>

            {/* Positioning Commentary */}
            <div className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] space-y-1.5">
              <p className="font-semibold text-[var(--qp-text)]">Market Maker Inventory Implication</p>
              <p className="text-[11px] leading-relaxed">
                When Long/Short account ratio reaches extremes (&gt;1.50 or &lt;0.70), market makers hold inverse delta and price frequently mean-reverts to cascade liquidations against the crowded retail side.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // VIEW MODE 2: LIQUIDATION MAGNETS & DERIBIT DVOL
  // ─────────────────────────────────────────────────────────────────────────────
  const liq = data.liquidation_clusters;
  const dvol = data.dvol;
  const spot = data.spot_price;

  const totalLiq = liq.total_24h_liquidations_usd || 1;
  const longLiqPct = Math.round((liq.longs_liquidated_usd / totalLiq) * 100);
  const shortLiqPct = 100 - longLiqPct;

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
              DERIBIT & LIQUIDITY MAP
            </span>
            <span className="text-xs font-sans text-[var(--qp-text-muted)]">Orderbook Stops & Volatility</span>
          </div>
          <h2 className="text-lg font-bold text-[var(--qp-text)] mt-1 font-sans">
            Liquidation Magnets & Deribit DVOL Desk
          </h2>
          <p className="text-xs text-[var(--qp-text-muted)] mt-0.5">
            Institutional stop hunt clusters, 24h leverage liquidations & Deribit 30-day implied volatility
          </p>
        </div>

        <button
          type="button"
          onClick={fetchDeskData}
          disabled={loading}
          className="p-2 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
          title="Refresh liquidation feed"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-500' : ''}`} />
        </button>
      </div>

      {/* 2-Column Grid: Liquidation Magnet Levels & Deribit DVOL Structure */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Panel A: Estimated Liquidation Magnet Clusters */}
        <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-amber-500" />
              <h3 className="text-sm font-bold text-[var(--qp-text)]">Liquidation Heatmap Magnets</h3>
            </div>
            <span className="text-xs font-metric tabular-nums text-zinc-300 font-bold">
              Spot: ${spot.toLocaleString('en-US')}
            </span>
          </div>

          {/* Upper Short Pool & Lower Long Pool Cards */}
          <div className="space-y-3">
            {/* Upper Short Liquidation Pool */}
            <div className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-rose-500/30 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-rose-400 font-bold flex items-center gap-1.5">
                  <ArrowUpRight className="w-4 h-4" /> Upper Short Liquidation Pool
                </span>
                <span className="text-base font-bold font-metric tabular-nums text-rose-400">
                  ${liq.upper_short_liquidation_level.toLocaleString('en-US')}
                </span>
              </div>
              <div className="flex justify-between text-[10px] text-[var(--qp-text-dim)]">
                <span>Estimated Short Stops Clustered</span>
                <span className="font-bold font-metric tabular-nums text-[var(--qp-text-muted)]">
                  ~${(liq.upper_short_volume_est_usd / 1e6).toFixed(0)}M Liquidity Pool
                </span>
              </div>
            </div>

            {/* Lower Long Liquidation Pool */}
            <div className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-emerald-500/30 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-emerald-400 font-bold flex items-center gap-1.5">
                  <ArrowDownRight className="w-4 h-4" /> Lower Long Liquidation Pool
                </span>
                <span className="text-base font-bold font-metric tabular-nums text-emerald-400">
                  ${liq.lower_long_liquidation_level.toLocaleString('en-US')}
                </span>
              </div>
              <div className="flex justify-between text-[10px] text-[var(--qp-text-dim)]">
                <span>Estimated Long Stops Clustered</span>
                <span className="font-bold font-metric tabular-nums text-[var(--qp-text-muted)]">
                  ~${(liq.lower_long_volume_est_usd / 1e6).toFixed(0)}M Liquidity Pool
                </span>
              </div>
            </div>
          </div>

          {/* Dominant Magnet Callout */}
          <div className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/20 text-xs text-[var(--qp-text-muted)] space-y-1">
            <span className="font-bold text-amber-500 uppercase text-[10px] block">
              Market Maker Liquidity Magnet Target:
            </span>
            <p className="text-xs text-[var(--qp-text)] font-semibold font-metric tabular-nums">
              {liq.dominant_liquidation_magnet}
            </p>
          </div>

          {/* 24h Liquidations Breakdown */}
          <div className="pt-2 border-t border-[var(--qp-border)] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--qp-text-dim)]">24h Liquidations Volume:</span>
              <span className="font-bold font-metric tabular-nums text-[var(--qp-text)]">
                ${(liq.total_24h_liquidations_usd / 1e6).toFixed(1)}M Total
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-zinc-800 overflow-hidden flex">
              <div className="h-full bg-emerald-500" style={{ width: `${longLiqPct}%` }} title={`Longs: ${longLiqPct}%`} />
              <div className="h-full bg-rose-500" style={{ width: `${shortLiqPct}%` }} title={`Shorts: ${shortLiqPct}%`} />
            </div>
            <div className="flex justify-between text-[10px]">
              <span className="text-emerald-400 font-metric tabular-nums">Longs Liquidated: ${(liq.longs_liquidated_usd / 1e6).toFixed(1)}M</span>
              <span className="text-rose-400 font-metric tabular-nums">Shorts Liquidated: ${(liq.shorts_liquidated_usd / 1e6).toFixed(1)}M</span>
            </div>
          </div>
        </div>

        {/* Panel B: Deribit DVOL 30-Day Volatility Regime */}
        <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-zinc-400" />
              <h3 className="text-sm font-bold text-[var(--qp-text)]">Deribit DVOL 30D Volatility Index</h3>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-sans font-bold ${
                dvol.regime === 'HIGH_VOLATILITY' || dvol.regime === 'EXTREME_PANIC'
                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
              }`}
            >
              {dvol.regime.replace(/_/g, ' ')} VOL REGIME
            </span>
          </div>

          {/* DVOL Value */}
          <div className="flex items-baseline gap-3">
            <span className="text-3xl font-bold font-metric tabular-nums text-zinc-300 tracking-tight">
              {dvol.value.toFixed(1)}%
            </span>
            <span className="text-xs text-[var(--qp-text-muted)]">
              Forward 30D Annualized Crypto IV
            </span>
          </div>

          {/* Forward Vol Term Bars */}
          <div className="grid grid-cols-3 gap-3 text-center pt-2">
            <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
              <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Spot DVOL</span>
              <span className="text-base font-bold font-metric tabular-nums text-zinc-300">{dvol.value.toFixed(1)}%</span>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
              <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">1W Forward</span>
              <span className="text-base font-bold font-metric tabular-nums text-[var(--qp-text)]">{(dvol.value * 1.05).toFixed(1)}%</span>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
              <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">1M Forward</span>
              <span className="text-base font-bold font-metric tabular-nums text-[var(--qp-text-muted)]">{(dvol.value * 1.12).toFixed(1)}%</span>
            </div>
          </div>

          {/* Volatility Regime Advisory */}
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] space-y-1.5">
            <p className="font-semibold text-zinc-300">Options Desk Strategy Synthesis</p>
            <p className="text-[11px] leading-relaxed">{dvol.advisory}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
