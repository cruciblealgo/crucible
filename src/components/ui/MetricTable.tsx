'use client';

import React from 'react';
import { TrendingUp, TrendingDown, Minus, Target, Shield, AlertTriangle } from 'lucide-react';

export interface MetricTableColumn {
  key: string;
  header: string;
  format?: (value: any) => React.ReactNode;
  align?: 'left' | 'center' | 'right';
  width?: string;
}

export interface MetricTableRow {
  id: string;
  [key: string]: any;
}

export interface MetricTableProps {
  columns: MetricTableColumn[];
  data: MetricTableRow[];
  keyExtractor?: (row: MetricTableRow) => string;
  striped?: boolean;
  hoverable?: boolean;
  compact?: boolean;
  className?: string;
  emptyMessage?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  onSort?: (key: string) => void;
  onRowClick?: (row: MetricTableRow) => void;
}

const formatNumber = (value: number, decimals = 2) => {
  if (value === null || value === undefined || isNaN(value)) return '—';
  return value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
};

const formatPercent = (value: number, decimals = 1) => {
  if (value === null || value === undefined || isNaN(value)) return '—';
  const formatted = value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${formatted}%`;
};

const formatCurrency = (value: number, decimals = 2) => {
  if (value === null || value === undefined || isNaN(value)) return '—';
  return `₹${value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
};

const defaultFormatters: Record<string, (value: any) => React.ReactNode> = {
  sharpeRatio: (value) => {
    const num = Number(value);
    if (isNaN(num)) return <span className="text-qp-text-dim">—</span>;
    const color = num >= 1.5 ? 'text-qp-emerald' : num >= 1 ? 'text-[var(--qp-text)]' : num >= 0 ? 'text-qp-amber' : 'text-qp-red';
    return (
      <span className={`font-sans font-bold ${color}`}>
        {num.toFixed(2)}
      </span>
    );
  },
  cagr: (value) => {
    const num = Number(value);
    if (isNaN(num)) return <span className="text-qp-text-dim">—</span>;
    const color = num >= 20 ? 'text-qp-emerald' : num >= 10 ? 'text-[var(--qp-text)]' : num >= 0 ? 'text-qp-amber' : 'text-qp-red';
    return (
      <span className={`font-sans font-bold ${color}`}>
        {formatPercent(num)}
      </span>
    );
  },
  winRate: (value) => {
    const num = Number(value);
    if (isNaN(num)) return <span className="text-qp-text-dim">—</span>;
    const color = num >= 60 ? 'text-qp-emerald' : num >= 50 ? 'text-[var(--qp-text)]' : num >= 40 ? 'text-qp-amber' : 'text-qp-red';
    return (
      <span className={`font-sans font-bold ${color}`}>
        {formatPercent(num)}
      </span>
    );
  },
  maxDrawdown: (value) => {
    const num = Number(value);
    if (isNaN(num)) return <span className="text-qp-text-dim">—</span>;
    const color = num <= 5 ? 'text-qp-emerald' : num <= 15 ? 'text-[var(--qp-text)]' : num <= 25 ? 'text-qp-amber' : 'text-qp-red';
    return (
      <span className={`font-sans font-bold ${color}`}>
        {formatPercent(Math.abs(num))}
      </span>
    );
  },
  pnl: (value) => {
    const num = Number(value);
    if (isNaN(num)) return <span className="text-qp-text-dim">—</span>;
    const color = num >= 0 ? 'text-qp-emerald' : 'text-qp-red';
    const prefix = num >= 0 ? '+' : '';
    return (
      <span className={`font-sans font-bold ${color}`}>
        {prefix}{formatCurrency(num)}
      </span>
    );
  },
  returnPct: (value) => {
    const num = Number(value);
    if (isNaN(num)) return <span className="text-qp-text-dim">—</span>;
    const color = num >= 0 ? 'text-qp-emerald' : 'text-qp-red';
    const prefix = num >= 0 ? '+' : '';
    return (
      <span className={`font-sans font-bold ${color}`}>
        {prefix}{formatPercent(num)}
      </span>
    );
  },
  totalTrades: (value) => <span className="font-sans font-bold text-qp-text">{formatNumber(value, 0)}</span>,
  profitFactor: (value) => {
    const num = Number(value);
    if (isNaN(num)) return <span className="text-qp-text-dim">—</span>;
    const color = num >= 1.5 ? 'text-qp-emerald' : num >= 1 ? 'text-[var(--qp-text)]' : 'text-qp-red';
    return <span className={`font-sans font-bold ${color}`}>{num.toFixed(2)}</span>;
  },
};

export function MetricTable({
  columns,
  data,
  keyExtractor = (row) => row.id,
  striped = true,
  hoverable = true,
  compact = false,
  className = '',
  emptyMessage = 'No data available',
  sortBy,
  sortOrder,
  onSort,
  onRowClick,
}: MetricTableProps) {
  const getCellContent = (row: MetricTableRow, column: MetricTableColumn) => {
    const value = row[column.key];
    
    if (column.format) {
      return column.format(value);
    }
    
    const formatter = defaultFormatters[column.key];
    if (formatter) {
      return formatter(value);
    }
    
    if (typeof value === 'number') {
      return <span className="font-sans text-qp-text">{formatNumber(value)}</span>;
    }
    
    if (typeof value === 'boolean') {
      return (
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${value ? 'bg-qp-emerald/10 text-qp-emerald' : 'bg-qp-rose/10 text-qp-rose'}`}>
          {value ? 'Yes' : 'No'}
        </span>
      );
    }
    
    return <span className="text-qp-text">{value ?? '—'}</span>;
  };

  const getSortIcon = (columnKey: string) => {
    if (sortBy !== columnKey) return null;
    return sortOrder === 'asc' ? (
      <TrendingUp className="w-3 h-3" />
    ) : (
      <TrendingDown className="w-3 h-3" />
    );
  };

  const handleHeaderClick = (columnKey: string) => {
    if (onSort) {
      onSort(columnKey);
    }
  };

  if (data.length === 0) {
    return (
      <div className={`rounded-xl border border-qp-border/60 bg-qp-bg/50 p-8 text-center ${className}`}>
        <Minus className="w-10 h-10 mx-auto text-qp-text-dim/50 mb-3" />
        <p className="text-qp-text-dim">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className={`rounded-xl border border-qp-border/60 overflow-hidden bg-qp-bg/50 ${className}`}>
      <div className="overflow-x-auto scrollbar-none overscroll-x-contain">
        <table className="w-full border-collapse min-w-[600px]">
          <thead>
            <tr className="bg-qp-border/30 border-b border-qp-border/60">
              {columns.map((column) => (
                <th
                  key={column.key}
                  className={`px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wider text-qp-text-dim font-sans ${column.align === 'center' ? 'text-center' : column.align === 'right' ? 'text-right' : ''} ${column.width ? `w-[${column.width}]` : ''} ${onSort ? 'cursor-pointer hover:text-[var(--qp-text)] transition-colors' : ''} whitespace-nowrap`}
                  style={{ width: column.width }}
                  onClick={() => handleHeaderClick(column.key)}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>{column.header}</span>
                    {onSort && getSortIcon(column.key)}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-qp-border/40">
            {data.map((row, rowIndex) => (
              <tr
                key={keyExtractor(row)}
                className={`${hoverable ? 'hover:bg-qp-border/20 transition-colors' : ''} ${striped && rowIndex % 2 === 1 ? 'bg-qp-border/20' : ''} ${onRowClick ? 'cursor-pointer' : ''}`}
                onClick={() => onRowClick?.(row)}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={`px-4 py-3 text-sm ${compact ? 'py-2' : ''} ${column.align === 'center' ? 'text-center' : column.align === 'right' ? 'text-right' : ''} whitespace-nowrap`}
                  >
                    {getCellContent(row, column)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export interface PerformanceMetrics {
  sharpeRatio?: number;
  cagr?: number;
  winRate?: number;
  maxDrawdown?: number;
  totalTrades?: number;
  profitFactor?: number;
  totalReturn?: number;
  avgTrade?: number;
  bestTrade?: number;
  worstTrade?: number;
}

export function PerformanceMetricCards({ metrics }: { metrics: PerformanceMetrics }) {
  const metricConfigs = [
    { key: 'sharpeRatio', label: 'Sharpe Ratio', icon: Target, format: (v: number) => v.toFixed(2) },
    { key: 'cagr', label: 'CAGR', icon: TrendingUp, format: (v: number) => formatPercent(v) },
    { key: 'winRate', label: 'Win Rate', icon: Shield, format: (v: number) => formatPercent(v) },
    { key: 'maxDrawdown', label: 'Max DD', icon: AlertTriangle, format: (v: number) => formatPercent(Math.abs(v)) },
    { key: 'totalTrades', label: 'Total Trades', icon: Minus, format: (v: number) => v.toString() },
    { key: 'profitFactor', label: 'Profit Factor', icon: Target, format: (v: number) => v.toFixed(2) },
  ].filter(m => metrics[m.key as keyof PerformanceMetrics] !== undefined);

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
      {metricConfigs.map((config) => {
        const value = metrics[config.key as keyof PerformanceMetrics] as number;
        const Icon = config.icon;
        return (
          <div
            key={config.key}
            className="p-3 sm:p-4 rounded-xl bg-qp-bg/50 border border-qp-border/60 hover:border-[var(--qp-border)] transition-colors"
          >
            <div className="flex items-center gap-2 mb-1">
              <Icon className="w-4 h-4 text-qp-text-dim" />
              <span className="text-[10px] font-medium uppercase tracking-wider text-qp-text-dim">
                {config.label}
              </span>
            </div>
            <div className="font-sans text-lg font-bold text-qp-text">
              {config.format(value)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default MetricTable;