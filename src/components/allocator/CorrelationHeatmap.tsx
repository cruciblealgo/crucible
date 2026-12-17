'use client';

import React from 'react';

interface CorrelationData {
  labels: string[];
  matrix: number[][];
  breaches: { pair: string[]; correlation: number }[];
}

export function CorrelationHeatmap({ data }: { data: CorrelationData | null }) {
  if (!data || !data.matrix.length) {
    return (
      <div className="flex items-center justify-center h-48 text-[var(--qp-text-muted)] text-sm">
        No correlation data
      </div>
    );
  }

  const { labels, matrix, breaches } = data;
  const n = labels.length;

  function getColor(val: number): string {
    if (val >= 0.7) return 'bg-rose-500/80';
    if (val >= 0.4) return 'bg-amber-500/60';
    if (val >= 0.1) return 'bg-emerald-500/30';
    if (val >= -0.1) return 'bg-[var(--qp-surface)]';
    if (val >= -0.4) return 'bg-blue-500/30';
    return 'bg-blue-500/60';
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[var(--qp-text)]">Correlation Matrix</h3>
        {breaches.length > 0 && (
          <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-500/20 text-amber-600 dark:text-amber-400">
            {breaches.length} breach{breaches.length > 1 ? 'es' : ''}
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              <th className="w-16" />
              {labels.map((label, i) => (
                <th key={i} className="text-[8px] font-sans text-[var(--qp-text-muted)] px-1 pb-1 text-center">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.map((row, i) => (
              <tr key={i}>
                <td className="text-[8px] font-sans text-[var(--qp-text-muted)] pr-2 text-right whitespace-nowrap">
                  {labels[i]}
                </td>
                {row.map((val, j) => (
                  <td key={j} className="p-0.5">
                    <div
                      className={`w-10 h-10 rounded-md flex items-center justify-center ${getColor(val)} ${
                        i === j ? 'opacity-40' : ''
                      }`}
                      title={`${labels[i]} × ${labels[j]}: ${val.toFixed(2)}`}
                    >
                      <span className="text-[9px] font-sans font-bold text-[var(--qp-text)]">
                        {i === j ? '—' : val.toFixed(2)}
                      </span>
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {breaches.length > 0 && (
        <div className="space-y-1">
          {breaches.map((b, i) => (
            <div key={i} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/5 border border-amber-500/20">
              <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                {b.pair[0]} ↔ {b.pair[1]}
              </span>
              <span className="text-[9px] font-sans text-[var(--qp-text-muted)] ml-auto">
                ρ = {b.correlation.toFixed(2)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-center gap-1 pt-2">
        <span className="text-[8px] text-[var(--qp-text-dim)]">−1</span>
        <div className="flex h-2 w-32 rounded-full overflow-hidden">
          <div className="flex-1 bg-blue-500/60" />
          <div className="flex-1 bg-blue-500/30" />
          <div className="flex-1 bg-[var(--qp-surface)]" />
          <div className="flex-1 bg-emerald-500/30" />
          <div className="flex-1 bg-amber-500/60" />
          <div className="flex-1 bg-rose-500/80" />
        </div>
        <span className="text-[8px] text-[var(--qp-text-dim)]">+1</span>
      </div>
    </div>
  );
}
