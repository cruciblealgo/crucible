'use client';

import React, { useState, useMemo } from 'react';
import { Layers } from 'lucide-react';
import { black76, blackScholes } from '@/lib/options-payoff-calculator';
import { getContractMetadata } from '@/lib/options/contract-metadata';

interface PayoffChartProps {
  symbol?: string;
  spotPrice?: number;
  lotSize?: number;
  ivPct?: number;
  dteDays?: number;
}

export default function PayoffChart({
  symbol = 'NIFTY',
  spotPrice = 24000,
  lotSize,
  ivPct = 15,
  dteDays = 7,
}: PayoffChartProps) {
  const [strategyPreset, setStrategyPreset] = useState<'IRON_CONDOR' | 'BULL_CALL' | 'STRADDLE'>('IRON_CONDOR');
  const [timeDecayDays, setTimeDecayDays] = useState<number>(0);

  const meta = useMemo(() => getContractMetadata(symbol), [symbol]);
  const effectiveLotSize = lotSize ?? meta.lotSize;
  const roundStep = meta.strikeStep || 50;
  const roundToStrike = (px: number) => Math.round(px / roundStep) * roundStep;
  const atm = roundToStrike(spotPrice);

  const { points, maxProfit, maxLoss, breakevens } = useMemo(() => {
    const pts: { price: number; pnl: number }[] = [];
    const span = spotPrice * 0.08;
    const startPx = spotPrice - span;
    const step = (span * 2) / 40;
    const iv = Math.max(0.05, ivPct / 100);
    const totalYears = Math.max(1 / 365, dteDays / 365);
    const remainingYears = Math.max(1 / (365 * 24), (dteDays - Math.min(dteDays - 0.1, timeDecayDays)) / 365);

    const priceLeg = (px: number, strike: number, tYears: number, type: 'CALL' | 'PUT') => {
      if (meta.pricingModel === 'BLACK_76') {
        const fwd = px * Math.exp(meta.riskFreeRate * tYears);
        return black76(fwd, strike, tYears, iv, meta.riskFreeRate, type).price;
      }
      return blackScholes(px, strike, tYears, iv, meta.riskFreeRate, type).price;
    };

    let legConfig: { type: 'CALL' | 'PUT'; strike: number; side: 'BUY' | 'SELL'; entryPremium: number }[] = [];

    if (strategyPreset === 'IRON_CONDOR') {
      const lowerPutBuy = roundToStrike(spotPrice * 0.97);
      const lowerPutSell = roundToStrike(spotPrice * 0.985);
      const upperCallSell = roundToStrike(spotPrice * 1.015);
      const upperCallBuy = roundToStrike(spotPrice * 1.03);

      legConfig = [
        { type: 'PUT', strike: lowerPutBuy, side: 'BUY', entryPremium: priceLeg(spotPrice, lowerPutBuy, totalYears, 'PUT') },
        { type: 'PUT', strike: lowerPutSell, side: 'SELL', entryPremium: priceLeg(spotPrice, lowerPutSell, totalYears, 'PUT') },
        { type: 'CALL', strike: upperCallSell, side: 'SELL', entryPremium: priceLeg(spotPrice, upperCallSell, totalYears, 'CALL') },
        { type: 'CALL', strike: upperCallBuy, side: 'BUY', entryPremium: priceLeg(spotPrice, upperCallBuy, totalYears, 'CALL') },
      ];
    } else if (strategyPreset === 'BULL_CALL') {
      const lowerBuy = atm;
      const upperSell = roundToStrike(spotPrice * 1.02);
      legConfig = [
        { type: 'CALL', strike: lowerBuy, side: 'BUY', entryPremium: priceLeg(spotPrice, lowerBuy, totalYears, 'CALL') },
        { type: 'CALL', strike: upperSell, side: 'SELL', entryPremium: priceLeg(spotPrice, upperSell, totalYears, 'CALL') },
      ];
    } else {
      legConfig = [
        { type: 'CALL', strike: atm, side: 'BUY', entryPremium: priceLeg(spotPrice, atm, totalYears, 'CALL') },
        { type: 'PUT', strike: atm, side: 'BUY', entryPremium: priceLeg(spotPrice, atm, totalYears, 'PUT') },
      ];
    }

    for (let i = 0; i <= 40; i++) {
      const px = Math.round(startPx + i * step);
      let totalPnl = 0;

      for (const leg of legConfig) {
        const markPx = priceLeg(px, leg.strike, remainingYears, leg.type);
        const legPnl = leg.side === 'BUY'
          ? (markPx - leg.entryPremium) * effectiveLotSize
          : (leg.entryPremium - markPx) * effectiveLotSize;

        totalPnl += legPnl;
      }

      pts.push({ price: px, pnl: Math.round(totalPnl) });
    }

    const profits = pts.map((p) => p.pnl);
    const mxP = Math.max(...profits);
    const mxL = Math.min(...profits);

    const beList: number[] = [];
    for (let i = 1; i < pts.length; i++) {
      if ((pts[i - 1].pnl < 0 && pts[i].pnl >= 0) || (pts[i - 1].pnl >= 0 && pts[i].pnl < 0)) {
        beList.push(pts[i].price);
      }
    }

    return {
      points: pts,
      maxProfit: mxP,
      maxLoss: mxL,
      breakevens: beList,
    };
  }, [spotPrice, effectiveLotSize, strategyPreset, timeDecayDays, atm, ivPct, dteDays, meta]);

  const maxMagnitude = Math.max(Math.abs(maxProfit), Math.abs(maxLoss), 1);

  return (
    <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4">
      {/* Controls & Preset Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-center space-x-2">
          <Layers className="w-5 h-5 text-indigo-400" />
          <h3 className="text-sm font-bold text-slate-200">Multi-Leg Strategy Payoff Visualizer</h3>
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
            MODELLED_IV_SURFACE · {meta.pricingModel}
          </span>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={() => setStrategyPreset('IRON_CONDOR')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              strategyPreset === 'IRON_CONDOR'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-950 text-slate-400 hover:text-slate-200'
            }`}
          >
            Iron Condor
          </button>
          <button
            onClick={() => setStrategyPreset('BULL_CALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              strategyPreset === 'BULL_CALL'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-950 text-slate-400 hover:text-slate-200'
            }`}
          >
            Bull Call Spread
          </button>
          <button
            onClick={() => setStrategyPreset('STRADDLE')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              strategyPreset === 'STRADDLE'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-950 text-slate-400 hover:text-slate-200'
            }`}
          >
            Long Straddle
          </button>
        </div>
      </div>

      {/* Dynamic Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs">
          <span className="text-slate-400">Max Potential Profit</span>
          <p className="text-lg font-bold font-sans text-emerald-400 mt-0.5">
            {maxProfit > 500000 ? 'Unlimited' : `+₹${maxProfit.toLocaleString('en-IN')}`}
          </p>
        </div>
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs">
          <span className="text-slate-400">Max Risk / Loss</span>
          <p className="text-lg font-bold font-sans text-rose-400 mt-0.5">
            {maxLoss < -500000 ? 'Unlimited' : `-₹${Math.abs(maxLoss).toLocaleString('en-IN')}`}
          </p>
        </div>
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs">
          <span className="text-slate-400">Breakeven Points</span>
          <p className="text-sm font-bold font-sans text-zinc-300 mt-1">
            {breakevens.length > 0 ? breakevens.map((b) => b.toLocaleString('en-IN')).join(' & ') : '—'}
          </p>
        </div>
      </div>

      {/* Payoff Graph Visualization */}
      <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>Expiry Payoff Curve (Spot: ₹{spotPrice.toLocaleString('en-IN')})</span>
          <span className="font-sans text-zinc-300">Time-Decay Simulation: T-{timeDecayDays} Days</span>
        </div>

        {/* Payoff Bars Representation */}
        <div className="h-36 flex items-end justify-between space-x-1 pt-4 border-b border-slate-800 relative">
          {/* Zero PnL Baseline */}
          <div className="absolute inset-x-0 bottom-1/2 border-b border-dashed border-slate-700 pointer-events-none" />

          {points.map((pt, idx) => {
            const isProfit = pt.pnl >= 0;
            const barHeight = Math.min(100, (Math.abs(pt.pnl) / maxMagnitude) * 100);
            return (
              <div key={idx} className="flex-1 flex flex-col items-center group relative">
                <div
                  style={{ height: `${Math.max(barHeight, 4)}%` }}
                  title={`Price: ₹${pt.price.toLocaleString('en-IN')} | PnL: ₹${pt.pnl.toLocaleString('en-IN')}`}
                  className={`w-full rounded-t-xs transition-all ${
                    isProfit ? 'bg-emerald-500/70 group-hover:bg-emerald-400' : 'bg-rose-500/70 group-hover:bg-rose-400'
                  }`}
                />
              </div>
            );
          })}
        </div>

        {/* Time Decay Slider */}
        <div className="pt-2 space-y-1">
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>T-0 Today</span>
            <span>T-4 Expiration</span>
          </div>
          <input
            type="range"
            min="0"
            max="4"
            step="1"
            value={timeDecayDays}
            onChange={(e) => setTimeDecayDays(parseInt(e.target.value))}
            className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
          />
        </div>
      </div>
    </div>
  );
}
