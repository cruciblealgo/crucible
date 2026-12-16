'use client';

import React from 'react';

interface Betas {
  market: number;
  momentum: number;
  mean_reversion: number;
  volatility: number;
}

export function FactorLoadingRadar({ betas }: { betas: Betas | null }) {
  if (!betas) {
    return <div className="flex items-center justify-center h-48 text-[var(--qp-text-muted)] text-sm">No data</div>;
  }

  const factors = [
    { key: 'market', label: 'Market β', value: betas.market },
    { key: 'momentum', label: 'Momentum', value: betas.momentum },
    { key: 'mean_reversion', label: 'Mean Rev', value: betas.mean_reversion },
    { key: 'volatility', label: 'Volatility', value: betas.volatility },
  ];

  const maxAbsVal = Math.max(...factors.map(f => Math.abs(f.value)), 1.5);
  const cx = 130;
  const cy = 130;
  const maxR = 100;
  const levels = [0.25, 0.5, 0.75, 1.0];
  const n = factors.length;

  function getPoint(index: number, radius: number): { x: number; y: number } {
    const angle = (Math.PI * 2 * index) / n - Math.PI / 2;
    return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
  }

  const dataPoints = factors.map((f, i) => {
    // Bi-directional mapping: center (radius 0) = -maxAbsVal, mid-ring (0.5 * maxR) = 0.0 neutral, outer ring = +maxAbsVal
    const normalizedRadius = ((f.value + maxAbsVal) / (2 * maxAbsVal)) * maxR;
    return getPoint(i, Math.max(8, Math.min(maxR, normalizedRadius)));
  });

  const polygonPath = dataPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + ' Z';

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold text-[var(--qp-text)]">Factor Exposures</h3>
      <div className="flex justify-center">
        <svg width={260} height={260} viewBox="0 0 260 260">
          {/* Grid levels */}
          {levels.map((level) => {
            const points = Array.from({ length: n }, (_, i) => getPoint(i, maxR * level));
            const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + ' Z';
            const isNeutral = level === 0.5;
            return (
              <path
                key={level}
                d={path}
                fill="none"
                stroke={isNeutral ? 'rgba(255, 255, 255, 0.25)' : 'var(--qp-border)'}
                strokeWidth={isNeutral ? '1' : '0.5'}
                strokeDasharray={isNeutral ? '2 2' : undefined}
                opacity={isNeutral ? 0.9 : 0.6}
              />
            );
          })}

          {/* Axes */}
          {factors.map((_, i) => {
            const end = getPoint(i, maxR);
            return <line key={i} x1={cx} y1={cy} x2={end.x} y2={end.y} stroke="var(--qp-border)" strokeWidth="0.5" />;
          })}

          {/* Data polygon */}
          <path d={polygonPath} fill="rgba(139, 92, 246, 0.15)" stroke="rgb(139, 92, 246)" strokeWidth="2" />

          {/* Data points */}
          {dataPoints.map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r="4" fill="rgb(139, 92, 246)" />
          ))}

          {/* Labels */}
          {factors.map((f, i) => {
            const labelPos = getPoint(i, maxR + 22);
            return (
              <text
                key={i}
                x={labelPos.x}
                y={labelPos.y}
                textAnchor="middle"
                dominantBaseline="middle"
                className="text-[10px] fill-[var(--qp-text-muted)]"
                style={{ fontSize: '10px' }}
              >
                {f.label}
              </text>
            );
          })}
        </svg>
      </div>

      {/* Values row */}
      <div className="grid grid-cols-4 gap-2">
        {factors.map((f) => (
          <div key={f.key} className="text-center">
            <div className="text-[9px] font-sans uppercase text-[var(--qp-text-dim)]">{f.label}</div>
            <div className={`text-sm font-bold ${
              f.value > 0.5 ? 'text-emerald-600 dark:text-emerald-400' :
              f.value < -0.3 ? 'text-rose-600 dark:text-rose-400' :
              'text-[var(--qp-text)]'
            }`}>
              {f.value > 0 ? '+' : ''}{f.value.toFixed(3)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
