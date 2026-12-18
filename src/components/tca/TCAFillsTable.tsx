'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

interface TCAFill {
  id: string;
  strategy_id: string;
  broker_name: string;
  symbol: string;
  transaction_type: string;
  quantity: number;
  arrival_price: number;
  fill_price: number;
  slippage_bps: number;
  total_cost_inr: number;
  time_to_fill_ms: number | null;
  filled_at: string;
}

type SortKey = 'filled_at' | 'slippage_bps' | 'total_cost_inr' | 'time_to_fill_ms';

export function TCAFillsTable({ fills }: { fills: TCAFill[] }) {
  const [sortKey, setSortKey] = useState<SortKey>('filled_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [showAll, setShowAll] = useState(false);

  const sorted = [...fills].sort((a, b) => {
    const aVal = a[sortKey] ?? 0;
    const bVal = b[sortKey] ?? 0;
    if (sortDir === 'asc') return aVal < bVal ? -1 : aVal > bVal ? 1 : 0;
    return aVal > bVal ? -1 : aVal < bVal ? 1 : 0;
  });

  const displayed = showAll ? sorted : sorted.slice(0, 20);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  }

  function SortIcon({ column }: { column: SortKey }) {
    if (sortKey !== column) return null;
    return sortDir === 'asc' ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />;
  }

  return (
    <div className="bg-[var(--qp-surface)] rounded-xl border border-[var(--qp-border)] overflow-hidden">
      <div className="px-4 py-3 border-b border-[var(--qp-border)] flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[var(--qp-text)]">Recent Fills</h3>
        <span className="text-[10px] font-sans text-[var(--qp-text-muted)]">
          Showing {displayed.length} of {fills.length}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-[11px] font-sans">
          <thead>
            <tr className="border-b border-[var(--qp-border)] bg-[var(--qp-bg)]">
              <th className="px-3 py-2 text-left text-[var(--qp-text-muted)] font-medium cursor-pointer" onClick={() => toggleSort('filled_at')}>
                <span className="flex items-center gap-1">Time <SortIcon column="filled_at" /></span>
              </th>
              <th className="px-3 py-2 text-left text-[var(--qp-text-muted)] font-medium">Symbol</th>
              <th className="px-3 py-2 text-left text-[var(--qp-text-muted)] font-medium">Side</th>
              <th className="px-3 py-2 text-right text-[var(--qp-text-muted)] font-medium">Qty</th>
              <th className="px-3 py-2 text-right text-[var(--qp-text-muted)] font-medium">Arrival</th>
              <th className="px-3 py-2 text-right text-[var(--qp-text-muted)] font-medium">Fill</th>
              <th className="px-3 py-2 text-right text-[var(--qp-text-muted)] font-medium cursor-pointer" onClick={() => toggleSort('slippage_bps')}>
                <span className="flex items-center justify-end gap-1">Slippage <SortIcon column="slippage_bps" /></span>
              </th>
              <th className="px-3 py-2 text-right text-[var(--qp-text-muted)] font-medium cursor-pointer" onClick={() => toggleSort('total_cost_inr')}>
                <span className="flex items-center justify-end gap-1">Cost <SortIcon column="total_cost_inr" /></span>
              </th>
              <th className="px-3 py-2 text-right text-[var(--qp-text-muted)] font-medium cursor-pointer" onClick={() => toggleSort('time_to_fill_ms')}>
                <span className="flex items-center justify-end gap-1">Latency <SortIcon column="time_to_fill_ms" /></span>
              </th>
              <th className="px-3 py-2 text-left text-[var(--qp-text-muted)] font-medium">Broker</th>
            </tr>
          </thead>
          <tbody>
            {displayed.map((fill) => (
              <tr key={fill.id} className="border-b border-[var(--qp-border)] hover:bg-[var(--qp-bg-secondary)] transition-colors">
                <td className="px-3 py-2 text-[var(--qp-text-muted)]">
                  {new Date(fill.filled_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </td>
                <td className="px-3 py-2 text-[var(--qp-text)] font-semibold">{fill.symbol}</td>
                <td className="px-3 py-2">
                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                    fill.transaction_type === 'BUY'
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                  }`}>
                    {fill.transaction_type}
                  </span>
                </td>
                <td className="px-3 py-2 text-right text-[var(--qp-text)]">{fill.quantity}</td>
                <td className="px-3 py-2 text-right text-[var(--qp-text-muted)]">₹{fill.arrival_price.toFixed(2)}</td>
                <td className="px-3 py-2 text-right text-[var(--qp-text)]">₹{fill.fill_price.toFixed(2)}</td>
                <td className="px-3 py-2 text-right">
                  <span className={`font-semibold ${
                    fill.slippage_bps <= 0 ? 'text-emerald-600 dark:text-emerald-400' :
                    fill.slippage_bps <= 5 ? 'text-[var(--qp-text)]' :
                    fill.slippage_bps <= 10 ? 'text-amber-600 dark:text-amber-400' :
                    'text-rose-600 dark:text-rose-400'
                  }`}>
                    {fill.slippage_bps > 0 ? '+' : ''}{fill.slippage_bps.toFixed(1)}
                  </span>
                </td>
                <td className="px-3 py-2 text-right text-[var(--qp-text-muted)]">₹{fill.total_cost_inr.toFixed(0)}</td>
                <td className="px-3 py-2 text-right text-[var(--qp-text-muted)]">
                  {fill.time_to_fill_ms ? `${fill.time_to_fill_ms}ms` : '—'}
                </td>
                <td className="px-3 py-2 text-[var(--qp-text-muted)]">{fill.broker_name}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {fills.length > 20 && !showAll && (
        <div className="px-4 py-3 border-t border-[var(--qp-border)] text-center">
          <button
            onClick={() => setShowAll(true)}
            className="text-xs text-sky-600 dark:text-sky-400 font-medium hover:underline cursor-pointer"
          >
            Show all {fills.length} fills
          </button>
        </div>
      )}
    </div>
  );
}
