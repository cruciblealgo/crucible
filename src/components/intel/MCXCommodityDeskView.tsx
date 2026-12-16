'use client';

import React, { useState, useEffect } from 'react';
import {
  Scale,
  TrendingUp,
  TrendingDown,
  Layers,
  Calendar,
  AlertTriangle,
  RefreshCw,
  Zap,
  ShieldAlert,
  DollarSign,
  BarChart3,
  Clock,
  ArrowRight,
  Info,
} from 'lucide-react';
import type { MCXCommodityIntelligence } from '@/lib/commodity-market-data';

interface MCXCommodityDeskViewProps {
  symbol: string;
  viewMode: 'basis' | 'eia';
}

export function MCXCommodityDeskView({ symbol, viewMode }: MCXCommodityDeskViewProps) {
  const [data, setData] = useState<MCXCommodityIntelligence | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDeskData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/market-intelligence?endpoint=mcx-desk&symbol=${encodeURIComponent(symbol)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to fetch MCX desk data`);
      const result = await res.json();
      setData(result);
    } catch (err: any) {
      setError(err.message || 'Could not load MCX Commodity Desk data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDeskData();
  }, [symbol]);

  if (loading && !data) {
    return (
      <div className="p-8 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex flex-col items-center justify-center gap-3 min-h-[320px]">
        <RefreshCw className="w-6 h-6 text-amber-500 animate-spin" />
        <span className="text-xs font-sans text-[var(--qp-text-muted)]">
          Streaming MCX Parity & Institutional Fundamentals ({symbol})...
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
  // VIEW MODE 1: BASIS & GOLD-SILVER RATIO (GSR)
  // ─────────────────────────────────────────────────────────────────────────────
  if (viewMode === 'basis') {
    const gsr = data.gold_silver_ratio;
    const term = data.term_structure;
    const macro = data.macro_parity;

    // GSR Gauge calculation: typical band 60 to 100
    const gsrRatio = gsr.ratio || 84.5;
    const gsrMin = 60;
    const gsrMax = 100;
    const gsrPct = Math.min(100, Math.max(0, ((gsrRatio - gsrMin) / (gsrMax - gsrMin)) * 100));

    return (
      <div className="space-y-6">
        {/* Top Header Card */}
        <div className="p-4 sm:p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                MCX INSTITUTIONAL DESK
              </span>
              <span className="text-xs font-sans text-[var(--qp-text-muted)]">Term Structure & Parity</span>
            </div>
            <h2 className="text-lg font-bold text-[var(--qp-text)] mt-1 font-sans">
              Commodity Basis, GSR & Parity Desk
            </h2>
            <p className="text-xs text-[var(--qp-text-muted)] mt-0.5">
              Physical cash vs futures basis, COMEX/NYMEX import parity & calendar roll structure
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={fetchDeskData}
              disabled={loading}
              className="p-2 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
              title="Refresh desk data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-500' : ''}`} />
            </button>
          </div>
        </div>

        {/* 2-Column Primary Grid: GSR Gauge & Term Structure */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Panel A: Gold-Silver Ratio (GSR) */}
          <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-[var(--qp-text)]">Gold-Silver Ratio (GSR)</h3>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-sans font-bold ${
                  gsr.status === 'GOLD_OVERVALUED'
                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                    : gsr.status === 'SILVER_OVERVALUED'
                    ? 'bg-zinc-800/50 text-zinc-400 dark:text-zinc-300 border border-zinc-700/50'
                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                }`}
              >
                {gsr.status.replace('_', ' ')}
              </span>
            </div>

            {/* Ratio Hero Number */}
            <div className="flex items-baseline gap-3">
              <span className="text-3xl font-bold font-metric tabular-nums text-[var(--qp-text)] tracking-tight">
                {gsrRatio.toFixed(1)}
              </span>
              <span className="text-xs text-[var(--qp-text-muted)]">
                Historical Mean: <strong className="text-[var(--qp-text)] font-metric tabular-nums">{gsr.historical_mean.toFixed(1)}</strong>
              </span>
            </div>

            {/* Visual Gauge Bar */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-[10px] text-[var(--qp-text-dim)]">
                <span>60.0 (Silver Expensive)</span>
                <span className="text-amber-500 font-bold">68 - 85 Normal Band</span>
                <span>100.0 (Gold Expensive)</span>
              </div>
              <div className="h-3 w-full rounded-full bg-zinc-800 relative overflow-hidden">
                {/* 68-85 equilibrium zone */}
                <div
                  className="absolute top-0 bottom-0 bg-amber-500/20 border-x border-amber-500/30"
                  style={{ left: '20%', width: '42.5%' }}
                />
                {/* Current Ratio Marker */}
                <div
                  className="absolute top-0 bottom-0 w-2.5 bg-amber-500 rounded-full shadow-md transition-all duration-500 -ml-1.25"
                  style={{ left: `${gsrPct}%` }}
                />
              </div>
            </div>

            {/* Underlying Spot Prices */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Gold 10g Spot</span>
                <span className="text-sm font-bold font-metric tabular-nums text-amber-500">₹{gsr.gold_price.toLocaleString('en-IN')}</span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Silver 1kg Spot</span>
                <span className="text-sm font-bold font-metric tabular-nums text-zinc-300">₹{gsr.silver_price.toLocaleString('en-IN')}</span>
              </div>
            </div>

            {/* Signal Commentary */}
            <div className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] flex items-start gap-2.5">
              <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <p className="text-[11px] leading-relaxed">{gsr.signal}</p>
            </div>
          </div>

          {/* Panel B: Calendar Spread & Term Structure */}
          <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-zinc-400" />
                <h3 className="text-sm font-bold text-[var(--qp-text)]">Term Structure & Roll Yield</h3>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-sans font-bold ${
                  term.regime === 'CONTANGO'
                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                }`}
              >
                {term.regime}
              </span>
            </div>

            {/* Calendar Expiry Comparison */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] space-y-1">
                <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Near Expiry</span>
                <span className="text-xs font-bold text-zinc-400 block">{term.near_month_expiry}</span>
                <span className="text-base font-bold font-metric tabular-nums text-[var(--qp-text)]">₹{term.near_month_price.toLocaleString('en-IN')}</span>
              </div>
              <div className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] space-y-1">
                <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Far Expiry</span>
                <span className="text-xs font-bold text-zinc-400 block">{term.far_month_expiry}</span>
                <span className="text-base font-bold font-metric tabular-nums text-[var(--qp-text)]">₹{term.far_month_price.toLocaleString('en-IN')}</span>
              </div>
            </div>

            {/* Spread Stats */}
            <div className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] flex items-center justify-between">
              <div>
                <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Calendar Spread</span>
                <span className="text-sm font-bold font-metric tabular-nums text-[var(--qp-text)]">
                  {term.spread >= 0 ? '+' : ''}₹{term.spread.toFixed(1)} ({term.spread_pct >= 0 ? '+' : ''}{term.spread_pct.toFixed(2)}%)
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Curve Slope</span>
                <span className="text-xs font-bold font-metric tabular-nums text-amber-500">
                  {term.regime === 'CONTANGO' ? 'Upward Sloping (Carry)' : 'Downward Inverted (Scarcity)'}
                </span>
              </div>
            </div>

            {/* Institutional Interpretation */}
            <div className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] space-y-1.5">
              <p className="font-semibold text-[var(--qp-text)]">Calendar Spread Implication</p>
              <p className="text-[11px] leading-relaxed">{term.interpretation}</p>
            </div>
          </div>
        </div>

        {/* Bottom Banner: Macro Parity & Currency Factor */}
        <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-emerald-500" />
              <h3 className="text-sm font-bold text-[var(--qp-text)]">Macro Parity & India Import Formula</h3>
            </div>
            <span className="text-xs text-[var(--qp-text-dim)]">USD/INR Parity Matrix</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
              <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">USD/INR Reference</span>
              <span className="text-base font-bold font-metric tabular-nums text-emerald-500">₹{macro.usd_inr_rate.toFixed(2)}</span>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
              <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">DXY Dollar Index</span>
              <span className="text-base font-bold font-metric tabular-nums text-zinc-400">{macro.dxy_dollar_index.toFixed(1)}</span>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
              <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">India Customs Duty</span>
              <span className="text-base font-bold font-metric tabular-nums text-amber-500">{macro.customs_duty_pct > 0 ? `+${macro.customs_duty_pct.toFixed(2)}%` : '0.00% (Exempt)'}</span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] flex items-center gap-2 overflow-x-auto">
            <span className="text-[10px] uppercase font-bold text-amber-500 shrink-0">Parity Formula:</span>
            <span className="text-[11px] font-metric tabular-nums text-[var(--qp-text)] shrink-0">{macro.parity_formula}</span>
          </div>
        </div>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // VIEW MODE 2: EIA & MACRO INVENTORY
  // ─────────────────────────────────────────────────────────────────────────────
  const eia = data.eia_inventory;
  const delivery = data.delivery_notice;

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-bold bg-zinc-800/50 text-zinc-400 dark:text-zinc-300 border border-zinc-700/50">
              U.S. EIA & INVENTORY DESK
            </span>
            <span className="text-xs font-sans text-[var(--qp-text-muted)]">Official Weekly Fundamentals</span>
          </div>
          <h2 className="text-lg font-bold text-[var(--qp-text)] mt-1 font-sans">
            EIA Petroleum & Natural Gas Inventory Schedule
          </h2>
          <p className="text-xs text-[var(--qp-text-muted)] mt-0.5">
            Key catalyst driving NYMEX & MCX energy contracts: Crude Oil & Natural Gas
          </p>
        </div>

        <button
          type="button"
          onClick={fetchDeskData}
          disabled={loading}
          className="p-2 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
          title="Refresh inventory data"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-zinc-400' : ''}`} />
        </button>
      </div>

      {/* 2-Column Grid: EIA Report Card & Compulsory Delivery Tender Window */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Panel A: Official EIA Inventory Report */}
        <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-zinc-400" />
              <h3 className="text-sm font-bold text-[var(--qp-text)]">{eia.report_name}</h3>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-sans font-bold ${
                eia.impact_bias === 'BULLISH'
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                  : eia.impact_bias === 'BEARISH'
                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                  : 'bg-zinc-500/10 text-zinc-400 border border-zinc-500/20'
              }`}
            >
              {eia.impact_bias} IMPACT
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--qp-text-dim)]">Official Schedule</span>
              <span className="text-[var(--qp-text)] font-bold">{eia.release_schedule}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--qp-text-dim)]">Next Release Window</span>
              <span className="text-zinc-300 font-bold font-metric tabular-nums">{eia.next_release_time}</span>
            </div>
          </div>

          {/* 3-Column Delta Metric: Actual, Forecast, Previous */}
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
              <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Actual</span>
              <span className="text-sm font-bold font-metric tabular-nums text-emerald-500">{eia.actual_change}</span>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
              <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Forecast</span>
              <span className="text-sm font-bold font-metric tabular-nums text-amber-500">{eia.forecast_change}</span>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
              <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Previous</span>
              <span className="text-sm font-bold font-metric tabular-nums text-[var(--qp-text-muted)]">{eia.previous_change}</span>
            </div>
          </div>

          {/* Institutional Commentary */}
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] space-y-1.5">
            <p className="font-semibold text-[var(--qp-text)]">Market Analyst Synthesis</p>
            <p className="text-[11px] leading-relaxed">{eia.commentary}</p>
          </div>
        </div>

        {/* Panel B: Compulsory Delivery & Tender Period Risk */}
        <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-500" />
              <h3 className="text-sm font-bold text-[var(--qp-text)]">Compulsory Delivery Risk Alert</h3>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-sans font-bold ${
                delivery.tender_status === 'NORMAL_TRADING'
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
              }`}
            >
              {delivery.tender_status.replace(/_/g, ' ')}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
              <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Settlement Mechanism</span>
              <span className="text-sm font-bold text-[var(--qp-text)]">
                {delivery.is_compulsory_delivery ? 'Physical Delivery' : 'Cash Settled'}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
              <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Tender Period</span>
              <span className="text-sm font-bold font-metric tabular-nums text-amber-500">
                {delivery.tender_period_days > 0 ? `${delivery.tender_period_days} Trading Days` : 'None'}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] flex items-center justify-between text-xs">
            <div>
              <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Margin Escalation</span>
              <span className="text-sm font-bold font-metric tabular-nums text-rose-500">+{delivery.margin_escalation_pct}% Per Day</span>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase">Square-Off Mandate</span>
              <span className="text-xs font-bold text-amber-500">Before Tender Window</span>
            </div>
          </div>

          {/* Delivery Advisory */}
          <div className="p-3.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] space-y-1.5">
            <p className="font-semibold text-amber-500">SEBI & MCX Risk Advisory</p>
            <p className="text-[11px] leading-relaxed">{delivery.advisory}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
