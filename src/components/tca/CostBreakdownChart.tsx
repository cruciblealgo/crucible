'use client';

import React, { useMemo } from 'react';
import { useApp } from '@/context/AppContext';

interface Fill {
  brokerage_inr: number;
  stt_inr?: number;
  ctt_inr?: number;
  tds_inr?: number;
  exchange_charges_inr: number;
  gst_inr: number;
  stamp_duty_inr: number;
  total_cost_inr: number;
  filled_at: string;
}

interface CostCategory {
  label: string;
  value: number;
  color: string;
  pct: number;
}

export function CostBreakdownChart({ fills, usdInrRate = 86.5 }: { fills: Fill[]; usdInrRate?: number }) {
  const { marketRegime } = useApp();
  const isUS = marketRegime === 'US';

  const formatCost = (val: number) => {
    if (isUS) {
      const usd = val / usdInrRate;
      return `$${usd.toFixed(2)}`;
    }
    return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  };

  const categories = useMemo<CostCategory[]>(() => {
    if (!fills.length) return [];

    const totals = {
      brokerage: 0,
      stt: 0,
      ctt: 0,
      tds: 0,
      exchange: 0,
      gst: 0,
      stamp: 0,
    };

    for (const f of fills) {
      totals.brokerage += f.brokerage_inr || 0;
      totals.stt += f.stt_inr || 0;
      totals.ctt += f.ctt_inr || 0;
      totals.tds += f.tds_inr || 0;
      totals.exchange += f.exchange_charges_inr || 0;
      totals.gst += f.gst_inr || 0;
      totals.stamp += f.stamp_duty_inr || 0;
    }

    const grand = totals.brokerage + totals.stt + totals.ctt + totals.tds + totals.exchange + totals.gst + totals.stamp;
    if (grand === 0) return [];

    if (isUS) {
      const items: CostCategory[] = [
        { label: 'SEC Fee (Sec 31)', value: totals.stt, color: 'bg-slate-700 dark:bg-slate-300', pct: 0 },
        { label: 'FINRA TAF', value: totals.gst, color: 'bg-sky-600', pct: 0 },
        { label: 'Exchange Routing', value: totals.exchange, color: 'bg-sky-400', pct: 0 },
        { label: 'Broker Commission', value: totals.brokerage, color: 'bg-indigo-600', pct: 0 },
        { label: 'Clearing / OCC', value: totals.stamp, color: 'bg-slate-500', pct: 0 },
      ].map(c => ({ ...c, pct: (c.value / grand) * 100 }));
      return items.filter(c => c.value > 0).sort((a, b) => b.value - a.value);
    }

    const items: CostCategory[] = [
      ...(totals.stt > 0 ? [{ label: 'STT', value: totals.stt, color: 'bg-slate-700 dark:bg-slate-300', pct: (totals.stt / grand) * 100 }] : []),
      ...(totals.ctt > 0 ? [{ label: 'CTT (MCX)', value: totals.ctt, color: 'bg-emerald-600', pct: (totals.ctt / grand) * 100 }] : []),
      ...(totals.tds > 0 ? [{ label: '1% TDS (Sec 194S)', value: totals.tds, color: 'bg-amber-600', pct: (totals.tds / grand) * 100 }] : []),
      { label: 'Brokerage', value: totals.brokerage, color: 'bg-sky-600', pct: (totals.brokerage / grand) * 100 },
      { label: 'GST (18%)', value: totals.gst, color: 'bg-slate-500', pct: (totals.gst / grand) * 100 },
      { label: 'Exchange Levies', value: totals.exchange, color: 'bg-sky-400', pct: (totals.exchange / grand) * 100 },
      { label: 'Stamp Duty', value: totals.stamp, color: 'bg-slate-400', pct: (totals.stamp / grand) * 100 },
    ];
    return items.filter(c => c.value > 0).sort((a, b) => b.value - a.value);
  }, [fills, isUS]);

  if (!categories.length) {
    return <div className="text-[var(--qp-text-muted)] text-center py-8">No cost data</div>;
  }

  const grandTotal = categories.reduce((a, c) => a + c.value, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[var(--qp-text)]">Cost Breakdown</h3>
        <span className="text-xs font-sans text-[var(--qp-text-muted)]">
          Total: <strong className="text-[var(--qp-text)]">{formatCost(grandTotal)}</strong>
          {' '}across {fills.length} fills
        </span>
      </div>

      {/* Stacked horizontal bar */}
      <div className="h-10 rounded-lg overflow-hidden flex">
        {categories.map((cat) => (
          <div
            key={cat.label}
            className={`${cat.color} relative group transition-all hover:brightness-110`}
            style={{ width: `${cat.pct}%` }}
          >
            <div className="absolute inset-0 flex items-center justify-center">
              {cat.pct > 12 && (
                <span className="text-[10px] font-bold text-white drop-shadow">
                  {cat.pct.toFixed(0)}%
                </span>
              )}
            </div>
            <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 hidden group-hover:block z-10 bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-lg px-3 py-2 shadow-lg whitespace-nowrap">
              <div className="text-[11px] font-semibold text-[var(--qp-text)]">{cat.label}</div>
              <div className="text-[10px] text-[var(--qp-text-muted)]">{formatCost(cat.value)} ({cat.pct.toFixed(1)}%)</div>
            </div>
          </div>
        ))}
      </div>

      {/* Category detail cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {categories.map((cat) => (
          <div
            key={cat.label}
            className="p-3 rounded-lg bg-[var(--qp-bg)] border border-[var(--qp-border)]"
          >
            <div className="flex items-center gap-2 mb-1">
              <span className={`w-2.5 h-2.5 rounded-sm ${cat.color}`} />
              <span className="text-[10px] font-sans uppercase text-[var(--qp-text-muted)]">{cat.label}</span>
            </div>
            <div className="text-sm font-bold text-[var(--qp-text)]">
              {formatCost(cat.value)}
            </div>
            <div className="text-[10px] text-[var(--qp-text-dim)]">{cat.pct.toFixed(1)}% of total</div>
          </div>
        ))}
      </div>

      {/* Per-trade average */}
      <div className="p-4 rounded-lg bg-[var(--qp-bg)] border border-[var(--qp-border)]">
        <span className="text-[11px] font-sans text-[var(--qp-text-muted)]">Average cost per trade: </span>
        <span className="text-sm font-bold text-[var(--qp-text)]">
          {formatCost(grandTotal / fills.length)}
        </span>
      </div>
    </div>
  );
}
