'use client';

import React from 'react';
import { Layers, Activity, TrendingUp, AlertCircle, Zap } from 'lucide-react';

export default function DepthMatrix() {
  const bids = [
    { price: 22449.5, quantity: 1250, orders: 12 },
    { price: 22449.0, quantity: 2100, orders: 24 },
    { price: 22448.5, quantity: 3400, orders: 38 },
    { price: 22448.0, quantity: 4200, orders: 45 },
    { price: 22447.5, quantity: 5100, orders: 60 },
  ];

  const asks = [
    { price: 22450.0, quantity: 950, orders: 8 },
    { price: 22450.5, quantity: 1800, orders: 16 },
    { price: 22451.0, quantity: 2400, orders: 28 },
    { price: 22451.5, quantity: 3100, orders: 35 },
    { price: 22452.0, quantity: 4800, orders: 52 },
  ];

  const totalBidQty = bids.reduce((acc, b) => acc + b.quantity, 0);
  const totalAskQty = asks.reduce((acc, a) => acc + a.quantity, 0);
  const obiRatio = ((totalBidQty - totalAskQty) / (totalBidQty + totalAskQty)).toFixed(2);

  return (
    <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <Layers className="w-5 h-5 text-zinc-300" />
          <h3 className="text-sm font-semibold text-slate-200">Level 2/3 Orderbook Depth &amp; OBI Matrix</h3>
        </div>
        <span className="px-2.5 py-0.5 rounded-full text-xs font-sans font-bold bg-emerald-950 text-emerald-300 border border-emerald-500/30">
          OBI: +{obiRatio} (BUY PRESSURE)
        </span>
      </div>

      {/* Depth Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-sans">
        {/* Bids Column */}
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
          <div className="flex justify-between text-slate-400 font-sans text-[11px] pb-1 border-b border-slate-800">
            <span>Orders / Qty</span>
            <span className="text-emerald-400">Bid Price (₹)</span>
          </div>

          {bids.map((b, idx) => (
            <div key={idx} className="flex justify-between items-center relative py-1">
              <span className="text-slate-400 text-[11px]">{b.orders} orders ({b.quantity})</span>
              <span className="font-bold text-emerald-400">₹{b.price.toFixed(2)}</span>
            </div>
          ))}
        </div>

        {/* Asks Column */}
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
          <div className="flex justify-between text-slate-400 font-sans text-[11px] pb-1 border-b border-slate-800">
            <span className="text-rose-400">Ask Price (₹)</span>
            <span>Qty / Orders</span>
          </div>

          {asks.map((a, idx) => (
            <div key={idx} className="flex justify-between items-center relative py-1">
              <span className="font-bold text-rose-400">₹{a.price.toFixed(2)}</span>
              <span className="text-slate-400 text-[11px]">({a.quantity}) {a.orders} orders</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
