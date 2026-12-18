'use client';

import React from 'react';
import { Activity, Flame, TrendingUp } from 'lucide-react';

export interface SlippagePoint {
  time_slice: string;
  strike: string;
  slippage_inr: number;
  density: 'LOW' | 'MEDIUM' | 'HIGH';
}

interface SlippageHeatmapProps {
  data?: SlippagePoint[];
}

export default function SlippageHeatmap({ data }: SlippageHeatmapProps) {
  const points: SlippagePoint[] = data || [
    { time_slice: '09:15-09:30 AM', strike: 'NIFTY 22400 CE', slippage_inr: 85.0, density: 'HIGH' },
    { time_slice: '09:15-09:30 AM', strike: 'NIFTY 22450 PE', slippage_inr: 92.5, density: 'HIGH' },
    { time_slice: '09:30-10:00 AM', strike: 'NIFTY 22500 CE', slippage_inr: 24.0, density: 'LOW' },
    { time_slice: '10:00-11:00 AM', strike: 'BANKNIFTY 48000 CE', slippage_inr: 35.0, density: 'MEDIUM' },
    { time_slice: '11:00-01:00 PM', strike: 'BANKNIFTY 48100 PE', slippage_inr: 18.0, density: 'LOW' },
    { time_slice: '01:00-02:30 PM', strike: 'NIFTY 22450 CE', slippage_inr: 28.5, density: 'LOW' },
    { time_slice: '02:30-03:15 PM', strike: 'BANKNIFTY 48200 PE', slippage_inr: 58.0, density: 'HIGH' },
    { time_slice: '03:15-03:30 PM', strike: 'NIFTY 22500 PE', slippage_inr: 42.0, density: 'MEDIUM' },
  ];

  const getDensityBadge = (density: string) => {
    switch (density) {
      case 'HIGH':
        return 'bg-rose-950/80 text-rose-300 border-rose-500/50';
      case 'MEDIUM':
        return 'bg-amber-950/80 text-amber-300 border-amber-500/50';
      case 'LOW':
      default:
        return 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50';
    }
  };

  const getHeatColor = (slippage: number) => {
    if (slippage > 60) return 'bg-rose-500/20 border-rose-500/40 text-rose-200';
    if (slippage > 30) return 'bg-amber-500/20 border-amber-500/40 text-amber-200';
    return 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200';
  };

  return (
    <div className="p-5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <Flame className="w-5 h-5 text-rose-400" />
          <h3 className="text-sm font-semibold text-slate-200">Execution Slippage Heatmap (Intraday Spikes)</h3>
        </div>
        <div className="flex items-center space-x-3 text-xs">
          <span className="flex items-center space-x-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <span className="text-slate-400">Low (&lt; ₹30)</span>
          </span>
          <span className="flex items-center space-x-1">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            <span className="text-slate-400">Med (₹30-60)</span>
          </span>
          <span className="flex items-center space-x-1">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
            <span className="text-slate-400">High (&gt; ₹60)</span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        {points.map((pt, idx) => (
          <div
            key={idx}
            className={`p-3.5 rounded-xl border transition-transform hover:scale-[1.02] ${getHeatColor(pt.slippage_inr)}`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-sans font-medium">{pt.time_slice}</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${getDensityBadge(pt.density)}`}>
                {pt.density} SPIKE
              </span>
            </div>
            <div className="mt-2.5">
              <p className="text-xs font-semibold text-slate-100">{pt.strike}</p>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-[11px] text-slate-400">Avg Fill Slippage</span>
                <span className="text-sm font-bold font-sans text-white">₹{pt.slippage_inr.toFixed(2)}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
