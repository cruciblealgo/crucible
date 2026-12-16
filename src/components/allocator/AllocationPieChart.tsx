'use client';

import React from 'react';

interface Slot {
  strategy_id: string;
  strategy_name: string;
  trading_symbol?: string;
  current_weight_pct: number;
  allocated_capital: number;
}

const COLORS = [
  'rgb(99, 102, 241)',   // indigo
  'rgb(14, 165, 233)',   // sky
  'rgb(16, 185, 129)',   // emerald
  'rgb(245, 158, 11)',   // amber
  'rgb(236, 72, 153)',   // pink
  'rgb(139, 92, 246)',   // violet
  '#A1A1AA',    // cyan
];

export function AllocationPieChart({
  slots,
  totalCapital,
}: {
  slots: Slot[];
  totalCapital: number;
}) {
  if (!slots.length) {
    return (
      <div className="flex items-center justify-center h-64 text-[var(--qp-text-muted)] text-sm">
        No strategies allocated
      </div>
    );
  }

  const total = slots.reduce((sum, s) => sum + s.current_weight_pct, 0) || 1;
  let cumulativeAngle = 0;

  const segments = slots.map((slot, idx) => {
    const pct = slot.current_weight_pct / total;
    const startAngle = cumulativeAngle;
    cumulativeAngle += pct * 360;
    return { ...slot, pct, startAngle, endAngle: cumulativeAngle, color: COLORS[idx % COLORS.length] };
  });

  const size = 220;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = 100;
  const innerR = 60;

  function describeArc(startDeg: number, endDeg: number, outer: number, inner: number): string {
    const startRad = (startDeg - 90) * (Math.PI / 180);
    const endRad = (endDeg - 90) * (Math.PI / 180);
    const largeArc = endDeg - startDeg > 180 ? 1 : 0;

    const x1 = cx + outer * Math.cos(startRad);
    const y1 = cy + outer * Math.sin(startRad);
    const x2 = cx + outer * Math.cos(endRad);
    const y2 = cy + outer * Math.sin(endRad);
    const x3 = cx + inner * Math.cos(endRad);
    const y3 = cy + inner * Math.sin(endRad);
    const x4 = cx + inner * Math.cos(startRad);
    const y4 = cy + inner * Math.sin(startRad);

    return `M ${x1} ${y1} A ${outer} ${outer} 0 ${largeArc} 1 ${x2} ${y2} L ${x3} ${y3} A ${inner} ${inner} 0 ${largeArc} 0 ${x4} ${y4} Z`;
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {segments.map((seg, idx) => (
            <path
              key={idx}
              d={describeArc(seg.startAngle, seg.endAngle - 0.5, outerR, innerR)}
              fill={seg.color}
              className="opacity-80 hover:opacity-100 transition-opacity cursor-pointer"
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-bold text-[var(--qp-text)]">
            {totalCapital > 0 ? `₹${(totalCapital / 100000).toFixed(1)}L` : '—'}
          </span>
          <span className="text-[9px] text-[var(--qp-text-muted)]">Total Capital</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 w-full">
        {segments.map((seg, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: seg.color }} />
            <span className="text-[10px] text-[var(--qp-text)] truncate">{seg.strategy_name}</span>
            <span className="text-[10px] font-sans text-[var(--qp-text-muted)] ml-auto">
              {(seg.pct * 100).toFixed(0)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
