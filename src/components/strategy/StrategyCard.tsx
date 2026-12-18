'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  TrendingUp,
  BarChart3,
  Play,
  ShieldCheck,
  Eye,
  Lock,
  Share2,
  FileCode2,
} from 'lucide-react';
import { WhiteBoxASTInspectorDrawer } from './WhiteBoxASTInspectorDrawer';

export interface StrategyCardData {
  id: string;
  name: string;
  symbol: string;
  timeframe: string;
  sharpeRatio: number | string;
  cagr: string;
  winRate?: string;
  maxDrawdown?: string;
  description?: string;
  riskProfile?: 'Low' | 'Medium' | 'High' | null;
  auditHash?: string;
  audit_hash?: string;
  workspace?: any;
  tearsheet?: any;
  sessionId?: string;
  canonical_revision?: any;
  certification_status?: string;
  evidence?: any;
  revision_evidence?: any;
}

export interface StrategyCardProps {
  strategy: StrategyCardData;
  onDeploy?: (strategy: StrategyCardData) => void;
  onViewTearsheet?: (strategy: StrategyCardData) => void;
  onViewDetails?: (strategy: StrategyCardData) => void;
  onShare?: (strategy: StrategyCardData) => void;
}

export function StrategyCard({ strategy, onDeploy, onViewTearsheet, onViewDetails, onShare }: StrategyCardProps) {
  const [isAstOpen, setIsAstOpen] = useState(false);
  const hash = strategy.auditHash || strategy.audit_hash || '';

  return (
    <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)]/20 rounded-2xl p-5 hover:border-[var(--qp-border)] transition-all group flex flex-col justify-between space-y-4 shadow-xl select-none">
      <div className="space-y-3">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2 py-0.5 rounded bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-[10px] font-sans font-semibold">
                {strategy.symbol}
              </span>
              <span className="px-2 py-0.5 rounded bg-qp-bg border border-qp-border text-qp-text-dim text-[10px] font-sans">
                {strategy.timeframe}
              </span>
            </div>
            <h3 className="text-sm font-bold text-qp-text group-hover:text-[var(--qp-text)] transition-colors">
              {strategy.name}
            </h3>
          </div>

          {/* SEBI / SEC Audit Hash Badge & White-Box Inspector Trigger */}
          <div className="flex flex-col items-end gap-1">
            <button
              type="button"
              onClick={() => setIsAstOpen(true)}
              className="px-2.5 py-0.5 rounded-full bg-qp-emerald/10 border border-qp-emerald/30 text-qp-emerald hover:bg-qp-emerald/20 transition text-[10px] font-sans font-semibold flex items-center gap-1 cursor-pointer"
              title="Inspect Deterministic AST Logic (White-Box)"
            >
              <FileCode2 className="w-3 h-3" />
              White-Box AST
            </button>
            <span className="text-[9px] font-sans text-[var(--qp-text)]/80 flex items-center gap-0.5" title={hash}>
              <Lock className="w-2.5 h-2.5 text-qp-emerald" />
              {hash ? (hash.length > 16 ? `${hash.substring(0, 14)}...` : hash) : 'No execution hash'}
            </span>
          </div>
        </div>

        {strategy.description && (
          <p className="text-xs text-qp-text-dim line-clamp-2 leading-relaxed">
            {strategy.description}
          </p>
        )}

        {/* Metrics Grid */}
        <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-[var(--qp-surface)] border border-qp-border/60">
          <div>
            <span className="text-[9px] text-qp-text-dim uppercase tracking-wider block">CAGR</span>
            <span className="text-xs font-bold font-sans text-qp-emerald flex items-center gap-0.5 mt-0.5">
              <TrendingUp className="w-3 h-3" />
              {strategy.cagr}
            </span>
          </div>

          <div>
            <span className="text-[9px] text-qp-text-dim uppercase tracking-wider block">Sharpe</span>
            <span className="text-xs font-bold font-sans text-[var(--qp-text)] mt-0.5 block">
              {strategy.sharpeRatio}
            </span>
          </div>

          <div>
            <span className="text-[9px] text-qp-text-dim uppercase tracking-wider block">Win Rate</span>
            <span className="text-xs font-bold font-sans text-qp-text mt-0.5 block">
              {strategy.winRate || 'Unbacktested'}
            </span>
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-2 pt-2 border-t border-qp-border/40">
        <button
          type="button"
          onClick={() => setIsAstOpen(true)}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-zinc-300 hover:border-zinc-700/40 text-xs font-semibold transition-all cursor-pointer"
          title="Inspect Deterministic AST Logic (White-Box)"
        >
          <FileCode2 className="w-3.5 h-3.5" />
          <span>AST Logic</span>
        </button>

        <button
          type="button"
          onClick={() => onViewTearsheet?.(strategy)}
          className="p-2 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-[var(--qp-text)] hover:border-[var(--qp-border)] text-xs font-semibold transition-all cursor-pointer"
          title="View Tearsheet Analytics"
        >
          <BarChart3 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onShare?.(strategy)}
          className="p-2 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-sky-400 hover:border-sky-500/40 text-xs font-semibold transition-all cursor-pointer"
          title="Share Public Strategy Scorecard"
        >
          <Share2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onDeploy?.(strategy)}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] hover:bg-zinc-800/60 text-xs font-semibold transition-all cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          Deploy
        </button>
      </div>

      {/* White-Box Deterministic AST Inspector Drawer */}
      <WhiteBoxASTInspectorDrawer
        isOpen={isAstOpen}
        onClose={() => setIsAstOpen(false)}
        strategyData={strategy}
      />
    </div>
  );
}

export default StrategyCard;
