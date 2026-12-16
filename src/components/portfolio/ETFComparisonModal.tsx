'use client';

import React, { useMemo } from 'react';
import { Plus, AlertTriangle, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ModalDialog } from '@/components/ui/ModalDialog';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import type { DetailedAssetItem } from '@/lib/portfolio/etf-catalog-data';
import type { ETF } from '@/lib/portfolio/types';

type AnyAsset = DetailedAssetItem | ETF;

function toGenericAsset(a: AnyAsset) {
  const isDetailed = 'expenseRatioPct' in a;
  return {
    id: a.id,
    symbol: a.symbol,
    name: a.name,
    assetClass: isDetailed ? (a as DetailedAssetItem).assetClass : (a as ETF).assetClass,
    expenseRatio: isDetailed ? (a as DetailedAssetItem).expenseRatioPct : (a as ETF).expenseRatio,
    aum: isDetailed ? (a as DetailedAssetItem).aumCr : (a as ETF).aum,
    volatility: isDetailed ? (a as DetailedAssetItem).volatilityPct : (a as ETF).volatility,
    cagr5y: isDetailed ? (a as DetailedAssetItem).cagr5yPct : (a as ETF).cagr5y,
    riskLevel: isDetailed ? (a as DetailedAssetItem).riskLevel : (a as ETF).riskLevel,
    benchmark: a.benchmark || 'Market Benchmark',
    sharpeRatio: a.sharpeRatio,
    maxDrawdown: isDetailed ? (a as DetailedAssetItem).maxDrawdownPct : (a as ETF).maxDrawdown,
    peRatio: a.peRatio,
    isUS: isDetailed ? (a as DetailedAssetItem).isUS : false,
    price: isDetailed ? (a as DetailedAssetItem).price : 100,
  };
}

/** Metric row in comparison table */
function MetricRow({
  label,
  tooltip,
  values,
  format,
  unit,
  highlight,
}: {
  label: string;
  tooltip: string;
  values: (number | string | undefined)[];
  format?: (value: number | string) => string;
  unit?: string;
  highlight?: 'highest' | 'lowest';
}) {
  const numericValues = values.filter((v) => typeof v === 'number') as number[];

  const getHighlightClass = (value: number | string | undefined) => {
    if (typeof value !== 'number' || !highlight) return 'text-[var(--qp-text)]';

    if (highlight === 'highest') {
      const max = Math.max(...numericValues);
      if (value === max && numericValues.filter((v) => v === max).length === 1) {
        return 'text-emerald-400 font-bold';
      }
    } else if (highlight === 'lowest') {
      const min = Math.min(...numericValues);
      if (value === min && numericValues.filter((v) => v === min).length === 1) {
        return 'text-emerald-400 font-bold';
      }
    }
    return 'text-[var(--qp-text)]';
  };

  return (
    <tr className="border-b border-[var(--qp-border)]/50 last:border-b-0 hover:bg-[var(--qp-surface-hover)]/30 transition-colors">
      <td className="py-2.5 px-3">
        <div className="flex items-center gap-1.5 text-xs text-[var(--qp-text-muted)]">
          <InfoTooltip term={label} explanation={tooltip} />
        </div>
      </td>
      {values.map((value, idx) => (
        <td key={idx} className="py-2.5 px-3 text-center">
          <span className={cn('font-sans text-xs', getHighlightClass(value))}>
            {value === undefined || value === null
              ? '—'
              : format
                ? format(value)
                : String(value)}
            {unit && value !== undefined && value !== null && (
              <span className="text-[var(--qp-text-dim)] ml-0.5">{unit}</span>
            )}
          </span>
        </td>
      ))}
    </tr>
  );
}

/** Risk level badge */
function RiskBadge({ level }: { level: string }) {
  const l = (level || 'medium').toLowerCase();
  const config: Record<string, { bg: string; text: string; border: string }> = {
    low: { bg: 'bg-emerald-500/10', text: 'text-emerald-400', border: 'border-emerald-500/20' },
    very_low: { bg: 'bg-emerald-500/10', text: 'text-emerald-400', border: 'border-emerald-500/20' },
    medium: { bg: 'bg-amber-500/10', text: 'text-amber-400', border: 'border-amber-500/20' },
    high: { bg: 'bg-red-500/10', text: 'text-red-400', border: 'border-red-500/20' },
    very_high: { bg: 'bg-red-500/10', text: 'text-red-400', border: 'border-red-500/20' },
  };

  const c = config[l] || config.medium;

  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded text-[10px] font-sans font-semibold border',
        c.bg,
        c.text,
        c.border
      )}
    >
      {level.replace('_', ' ').toUpperCase()}
    </span>
  );
}

export interface ETFComparisonModalProps {
  isOpen: boolean;
  onClose: () => void;
  etfs: AnyAsset[];
  onAddToPortfolio?: (asset: any) => void;
}

export default function ETFComparisonModal({
  isOpen,
  onClose,
  etfs,
  onAddToPortfolio,
}: ETFComparisonModalProps) {
  const validETFs = useMemo(() => etfs.filter(Boolean).map(toGenericAsset).slice(0, 3), [etfs]);

  if (validETFs.length < 2) {
    return null;
  }

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="Side-by-Side Asset Comparison"
      description="Quantitative factor comparison across fees, liquidity, volatility, and historical compounding."
      size="xl"
      footer={
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 w-full">
          <div className="flex items-center gap-2 text-[var(--qp-text-dim)]">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="text-[11px] leading-tight">
              Educational non-advisory data for direct investor comparison. Not investment recommendations.
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-xs font-semibold text-[var(--qp-text)] transition cursor-pointer"
          >
            Close Window
          </button>
        </div>
      }
    >
      <div className="overflow-x-auto scrollbar-none">
        <table className="w-full min-w-[550px] border-collapse">
          <thead>
            <tr className="border-b border-[var(--qp-border)] bg-[var(--qp-surface)]">
              <th className="py-3 px-3 text-left text-[11px] font-sans font-semibold text-[var(--qp-text-dim)] uppercase tracking-wider">
                Specification
              </th>
              {validETFs.map((etf) => (
                <th key={etf.id} className="py-3 px-3 text-center">
                  <div className="flex flex-col items-center gap-1">
                    <span className="px-2 py-0.5 rounded bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-sans font-bold">
                      {etf.symbol}
                    </span>
                    <span className="text-xs font-semibold text-[var(--qp-text)] truncate max-w-[140px]" title={etf.name}>
                      {etf.name}
                    </span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--qp-border)]/40 text-xs">
            {/* Header: Basic Info */}
            <tr className="bg-[var(--qp-bg-secondary)]/50">
              <td colSpan={validETFs.length + 1} className="py-1.5 px-3">
                <span className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] font-bold">
                  Basic Structure &amp; Risk
                </span>
              </td>
            </tr>

            <tr className="border-b border-[var(--qp-border)]/40">
              <td className="py-2.5 px-3 text-xs text-[var(--qp-text-muted)] font-medium">Asset Class</td>
              {validETFs.map((etf) => (
                <td key={etf.id} className="py-2.5 px-3 text-center">
                  <span className="px-2 py-0.5 rounded-full bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[10px] font-sans font-medium text-[var(--qp-text)]">
                    {etf.assetClass.toUpperCase()}
                  </span>
                </td>
              ))}
            </tr>

            <tr className="border-b border-[var(--qp-border)]/40">
              <td className="py-2.5 px-3 text-xs text-[var(--qp-text-muted)] font-medium">Risk Level</td>
              {validETFs.map((etf) => (
                <td key={etf.id} className="py-2.5 px-3 text-center">
                  <RiskBadge level={String(etf.riskLevel)} />
                </td>
              ))}
            </tr>

            <tr className="border-b border-[var(--qp-border)]/40">
              <td className="py-2.5 px-3 text-xs text-[var(--qp-text-muted)] font-medium">Benchmark Index</td>
              {validETFs.map((etf) => (
                <td key={etf.id} className="py-2.5 px-3 text-center">
                  <span className="text-[11px] text-[var(--qp-text-dim)] font-sans truncate max-w-[150px] inline-block">
                    {etf.benchmark}
                  </span>
                </td>
              ))}
            </tr>

            {/* Header: Cost & Size */}
            <tr className="bg-[var(--qp-bg-secondary)]/50">
              <td colSpan={validETFs.length + 1} className="py-1.5 px-3">
                <span className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] font-bold">
                  Fee Drag &amp; Fund Size
                </span>
              </td>
            </tr>

            <MetricRow
              label="Expense Ratio (TER)"
              tooltip="Annual fund management fee as % of assets. Lower expense ratio significantly preserves compounding alpha."
              values={validETFs.map((e) => e.expenseRatio)}
              format={(v) => `${Number(v).toFixed(2)}%`}
              highlight="lowest"
            />

            <MetricRow
              label="Fund Size (AUM)"
              tooltip="Total Assets Under Management. Higher AUM guarantees tighter bid-ask spreads and liquidity on exchange."
              values={validETFs.map((e) => e.aum)}
              format={(v) => `₹${Number(v).toLocaleString('en-IN')} Cr`}
              highlight="highest"
            />

            {/* Header: Historical Compounding */}
            <tr className="bg-[var(--qp-bg-secondary)]/50">
              <td colSpan={validETFs.length + 1} className="py-1.5 px-3">
                <span className="text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)] font-bold">
                  Historical Return &amp; Risk Metrics
                </span>
              </td>
            </tr>

            <MetricRow
              label="5-Year CAGR"
              tooltip="5-year Compound Annual Growth Rate. Annualized compounding return over trailing 5-year window."
              values={validETFs.map((e) => e.cagr5y)}
              format={(v) => `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(1)}%`}
              highlight="highest"
            />

            <MetricRow
              label="Annualized Volatility"
              tooltip="Standard deviation of daily price returns. Lower indicates higher price stability."
              values={validETFs.map((e) => e.volatility)}
              format={(v) => `${Number(v).toFixed(1)}%`}
              highlight="lowest"
            />

            {validETFs.some((e) => e.sharpeRatio !== undefined) && (
              <MetricRow
                label="Sharpe Ratio"
                tooltip="Risk-adjusted return above risk-free rate. Higher indicates superior risk compensation."
                values={validETFs.map((e) => e.sharpeRatio)}
                format={(v) => (typeof v === 'number' ? v.toFixed(2) : '—')}
                highlight="highest"
              />
            )}

            {validETFs.some((e) => e.maxDrawdown !== undefined) && (
              <MetricRow
                label="Historical Max Drawdown"
                tooltip="Deepest peak-to-trough decline during market crashes (e.g. March 2020 COVID shock)."
                values={validETFs.map((e) => e.maxDrawdown)}
                format={(v) => (typeof v === 'number' ? `${Math.abs(Number(v)).toFixed(1)}%` : '—')}
              />
            )}

            {validETFs.some((e) => e.peRatio !== undefined) && (
              <MetricRow
                label="P/E Valuation Ratio"
                tooltip="Trailing price-to-earnings ratio of underlying holdings. Lower indicates more value-oriented pricing."
                values={validETFs.map((e) => e.peRatio)}
                format={(v) => (typeof v === 'number' ? v.toFixed(1) : '—')}
                highlight="lowest"
              />
            )}

            {/* Actions Row */}
            <tr className="bg-[var(--qp-surface)] border-t border-[var(--qp-border)]">
              <td className="py-3 px-3 text-xs font-semibold text-[var(--qp-text)]">
                Add to Basket
              </td>
              {validETFs.map((etf) => (
                <td key={etf.id} className="py-3 px-3 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      onAddToPortfolio?.(etf);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition shadow-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Select for Basket</span>
                  </button>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </ModalDialog>
  );
}
