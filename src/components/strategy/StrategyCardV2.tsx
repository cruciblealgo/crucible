'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { TrendingUp, BarChart3, Play, ShieldCheck, Eye, Lock, FileCode2 } from 'lucide-react';
import { DeploymentStatusBadge } from '@/components/ui/DeploymentStatusBadge';
import { PerformanceMetricCards } from '@/components/ui/MetricTable';
import { cn } from '@/lib/utils';
import { triggerHaptic } from '@/lib/haptics';
import { WhiteBoxASTInspectorDrawer } from './WhiteBoxASTInspectorDrawer';

export interface StrategyCardData {
  id: string;
  name: string;
  symbol: string;
  timeframe: string;
  sharpeRatio: number | string;
  cagr: string | number;
  winRate?: string | number;
  maxDrawdown?: string | number;
  description?: string;
  riskProfile?: 'Low' | 'Medium' | 'High';
  auditHash?: string;
  audit_hash?: string;
  status?: 'PENDING' | 'ACTIVE' | 'PAUSED' | 'STOPPED' | 'ERROR' | 'COMPLETED';
  totalTrades?: number;
  profitFactor?: number;
  totalReturn?: number;
}

export interface StrategyCardV2Props {
  strategy: StrategyCardData;
  variant?: 'default' | 'compact' | 'detailed';
  onDeploy?: (strategy: StrategyCardData) => void;
  onViewTearsheet?: (strategy: StrategyCardData) => void;
  onViewDetails?: (strategy: StrategyCardData) => void;
  className?: string;
}

const riskProfileColors = {
  Low: 'bg-qp-emerald/10 border-qp-emerald/30 text-qp-emerald',
  Medium: 'bg-qp-amber/10 border-qp-amber/30 text-qp-amber',
  High: 'bg-qp-rose/10 border-qp-rose/30 text-qp-rose',
};

export function StrategyCardV2({
  strategy,
  variant = 'default',
  onDeploy,
  onViewTearsheet,
  onViewDetails,
  className = '',
}: StrategyCardV2Props) {
  const [isAstOpen, setIsAstOpen] = useState(false);
  const hash = strategy.auditHash || strategy.audit_hash || '';
  const cagrValue = typeof strategy.cagr === 'string' ? parseFloat(strategy.cagr.replace('%', '')) : strategy.cagr;
  const winRateValue = typeof strategy.winRate === 'string' ? parseFloat(strategy.winRate.replace('%', '')) : strategy.winRate;
  const maxDDValue = typeof strategy.maxDrawdown === 'string' ? parseFloat(strategy.maxDrawdown.replace('%', '')) : strategy.maxDrawdown;

  const metrics = {
    sharpeRatio: Number(strategy.sharpeRatio),
    cagr: cagrValue,
    winRate: winRateValue,
    maxDrawdown: maxDDValue,
    totalTrades: strategy.totalTrades,
    profitFactor: strategy.profitFactor,
    totalReturn: strategy.totalReturn,
  };

  if (variant === 'compact') {
    return (
      <div className={cn('bg-[var(--qp-surface)] border border-[var(--qp-border)]/20 rounded-xl p-4 hover:border-[var(--qp-border)] transition-all group', className)}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-[10px] font-sans font-semibold">
                {strategy.symbol}
              </span>
              <span className="px-2 py-0.5 rounded bg-qp-bg border border-qp-border text-qp-text-dim text-[10px] font-sans">
                {strategy.timeframe}
              </span>
              {strategy.status && (
                <DeploymentStatusBadge status={strategy.status} size="sm" />
              )}
            </div>
            <h3 className="text-sm font-bold text-qp-text group-hover:text-[var(--qp-text)] transition-colors truncate">
              {strategy.name}
            </h3>
          </div>
          {hash && (
            <span className="text-[9px] font-sans text-[var(--qp-text)]/80 flex items-center gap-0.5 flex-shrink-0" title={hash}>
              <Lock className="w-2.5 h-2.5 text-qp-emerald" />
              {hash.length > 16 ? `${hash.substring(0, 14)}...` : hash}
            </span>
          )}
        </div>

        {strategy.description && (
          <p className="text-xs text-qp-text-dim line-clamp-1 leading-relaxed mt-2">
            {strategy.description}
          </p>
        )}

        <PerformanceMetricCards metrics={metrics} />

        <div className="flex items-center gap-2 pt-3 border-t border-qp-border/40 mt-3">
          <Link
            href={`/strategies/${strategy.id}`}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-[var(--qp-text)] hover:border-[var(--qp-border)] text-xs font-semibold transition-all cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            View Details
          </Link>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onViewTearsheet?.(strategy);
            }}
            className="p-2 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-[var(--qp-text)] hover:border-[var(--qp-border)] active:scale-[0.96] text-xs font-semibold transition-all cursor-pointer"
            title="View Tearsheet Analytics"
          >
            <BarChart3 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('heavy');
              onDeploy?.(strategy);
            }}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] hover:bg-zinc-800/60 active:scale-[0.97] text-xs font-semibold transition-all cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Deploy
          </button>
        </div>
      </div>
    );
  }

  if (variant === 'detailed') {
    return (
      <div className={cn('bg-[var(--qp-surface)] border border-[var(--qp-border)]/20 rounded-2xl p-6 hover:border-[var(--qp-border)] transition-all group', className)}>
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <span className="px-3 py-1 rounded bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-sans font-semibold">
                {strategy.symbol}
              </span>
              <span className="px-3 py-1 rounded bg-qp-bg border border-qp-border text-qp-text-dim text-xs font-sans">
                {strategy.timeframe}
              </span>
              {strategy.riskProfile && (
                <span className={cn('px-3 py-1 rounded text-xs font-sans font-semibold', riskProfileColors[strategy.riskProfile])}>
                  {strategy.riskProfile} Risk
                </span>
              )}
              {strategy.status && (
                <DeploymentStatusBadge status={strategy.status} size="md" />
              )}
            </div>
            <h3 className="text-lg font-bold text-qp-text group-hover:text-[var(--qp-text)] transition-colors mb-2">
              {strategy.name}
            </h3>
            {strategy.description && (
              <p className="text-sm text-qp-text-dim line-clamp-3 leading-relaxed">
                {strategy.description}
              </p>
            )}
          </div>
          {hash && (
            <div className="flex flex-col items-end gap-1 flex-shrink-0">
              <span className="px-3 py-1 rounded-full bg-qp-emerald/10 border border-qp-emerald/30 text-qp-emerald text-xs font-sans font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                SEBI WB
              </span>
              <span className="text-[10px] font-sans text-[var(--qp-text)]/80 flex items-center gap-1" title={hash}>
                <Lock className="w-3 h-3 text-qp-emerald" />
                {hash.length > 16 ? `${hash.substring(0, 14)}...` : hash}
              </span>
            </div>
          )}
        </div>

        <PerformanceMetricCards metrics={metrics} />

        <div className="flex items-center gap-3 pt-4 border-t border-qp-border/40 mt-4">
          <Link
            href={`/strategies/${strategy.id}`}
            className="flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-[var(--qp-text)] hover:border-[var(--qp-border)] text-sm font-semibold transition-all cursor-pointer"
          >
            <Eye className="w-4 h-4" />
            View Details
          </Link>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onViewTearsheet?.(strategy);
            }}
            className="p-3 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-[var(--qp-text)] hover:border-[var(--qp-border)] active:scale-[0.96] text-sm font-semibold transition-all cursor-pointer"
            title="View Tearsheet Analytics"
          >
            <BarChart3 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('heavy');
              onDeploy?.(strategy);
            }}
            className="flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] hover:bg-zinc-800/60 active:scale-[0.97] text-sm font-semibold transition-all cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Deploy
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={cn('bg-[var(--qp-surface)] border border-[var(--qp-border)]/20 rounded-2xl p-5 hover:border-[var(--qp-border)] transition-all group flex flex-col justify-between space-y-4 shadow-xl select-none', className)}>
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2 py-0.5 rounded bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-[10px] font-sans font-semibold">
                {strategy.symbol}
              </span>
              <span className="px-2 py-0.5 rounded bg-qp-bg border border-qp-border text-qp-text-dim text-[10px] font-sans">
                {strategy.timeframe}
              </span>
              {strategy.status && (
                <DeploymentStatusBadge status={strategy.status} size="sm" />
              )}
            </div>
            <h3 className="text-sm font-bold text-qp-text group-hover:text-[var(--qp-text)] transition-colors">
              {strategy.name}
            </h3>
          </div>

          <div className="flex flex-col items-end gap-0.5 flex-shrink-0">
            <span className="px-2.5 py-0.5 rounded-full bg-qp-emerald/10 border border-qp-emerald/30 text-qp-emerald text-[10px] font-sans font-semibold flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" />
              SEBI WB
            </span>
            {hash && (
              <span className="text-[9px] font-sans text-[var(--qp-text)]/80 flex items-center gap-0.5" title={hash}>
                <Lock className="w-2.5 h-2.5 text-qp-emerald" />
                {hash.length > 16 ? `${hash.substring(0, 14)}...` : hash}
              </span>
            )}
          </div>
        </div>

        {strategy.description && (
          <p className="text-xs text-qp-text-dim line-clamp-2 leading-relaxed">
            {strategy.description}
          </p>
        )}

        <PerformanceMetricCards metrics={metrics} />
      </div>

      <div className="flex items-center gap-2 pt-2 border-t border-qp-border/40">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setIsAstOpen(true);
          }}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-zinc-300 hover:border-zinc-700/40 text-xs font-semibold transition-all cursor-pointer"
          title="Inspect Deterministic AST Logic (White-Box)"
        >
          <FileCode2 className="w-3.5 h-3.5" />
          <span>AST Logic</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onViewTearsheet?.(strategy);
          }}
          className="p-2 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-[var(--qp-text)] hover:border-[var(--qp-border)] active:scale-[0.96] text-xs font-semibold transition-all cursor-pointer"
          title="View Tearsheet Analytics"
        >
          <BarChart3 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('heavy');
            onDeploy?.(strategy);
          }}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] hover:bg-zinc-800/60 active:scale-[0.97] text-xs font-semibold transition-all cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          Deploy
        </button>
      </div>

      <WhiteBoxASTInspectorDrawer
        isOpen={isAstOpen}
        onClose={() => setIsAstOpen(false)}
        strategyData={strategy}
      />
    </div>
  );
}

export default StrategyCardV2;