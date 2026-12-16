'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  Lock,
  Sparkles,
  Share2,
  Copy,
  Check,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Activity,
  Layers,
  Zap,
  Info,
  Clock,
  ChevronRight,
  Award,
  Terminal,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { AuthModal } from '@/components/auth/AuthModal';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';
import type { SharedStrategyData } from '@/lib/shared-strategies-store';

export interface PublicStrategyScorecardProps {
  strategy: SharedStrategyData;
}

export function PublicStrategyScorecard({ strategy }: PublicStrategyScorecardProps) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'chart' | 'rules' | 'code'>('chart');
  const [hoveredPoint, setHoveredPoint] = useState<number | null>(null);

  const formatMetric = (value: number | null, suffix = '') =>
    value === null || value === undefined ? 'Unavailable' : `${value}${suffix}`;
  const hasCurve = (strategy.equityCurve || []).length > 1;
  const hasBenchmark = (strategy.equityCurve || []).every(point => point.benchmark !== null);

  const shareUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/s/${strategy.slug}`
    : `https://www.cruciblealgo.com/s/${strategy.slug}`;

  const sourceDescription = strategy.provenance
    ? `${strategy.provenance.source} result supplied by the author`
    : 'Author-supplied legacy result; provenance unavailable';
  const viralMsg = `Check out "${strategy.strategyName}" on Crucible.
CAGR: ${formatMetric(strategy.metrics.cagrPct, '%')} | Sharpe: ${formatMetric(strategy.metrics.sharpeRatio)} | Max DD: ${formatMetric(strategy.metrics.maxDrawdownPct, '%')}
Source: ${sourceDescription}. No independent verification is implied. Duplicate and independently backtest it:`;

  const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(`${viralMsg} ${shareUrl}`)}`;
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(viralMsg)}`;
  const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(viralMsg)}&url=${encodeURIComponent(shareUrl)}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 3000);
    } catch (err) {
      console.warn('Copy failed:', err);
    }
  };

  // "The Figma/Notion Play" — Duplication Flow
  const handleDuplicate = () => {
    try {
      localStorage.setItem('crucible_fork_strategy', JSON.stringify({
        strategy_name: `${strategy.strategyName} (Fork)`,
        strategyName: `${strategy.strategyName} (Fork)`,
        symbol: strategy.asset,
        asset: strategy.asset,
        timeframe: strategy.timeframe,
        description: strategy.description,
        metrics: strategy.metrics,
        entryRules: strategy.rules.entryRules,
        exitRules: strategy.rules.exitRules,
        riskManagement: strategy.rules.riskManagement,
        pythonCode: strategy.pythonCode,
        pinescriptCode: strategy.pinescriptCode,
        forkedFromSlug: strategy.slug,
        forkedAt: new Date().toISOString(),
      }));
    } catch (e) {
      console.warn('Storage save failed:', e);
    }

    if (isLoading) return;

    if (!user) {
      // 10-second frictionless sign up
      setIsAuthModalOpen(true);
    } else {
      router.push('/builder?fork=true');
    }
  };

  // Chart data normalization
  const curve = strategy.equityCurve || [];
  const maxEq = Math.max(...curve.map(c => Math.max(c.equity, c.benchmark ?? c.equity)), 1);
  const minEq = Math.min(...curve.map(c => Math.min(c.equity, c.benchmark ?? c.equity)), 0);
  const eqRange = maxEq - minEq || 1;

  const currentHovered = hoveredPoint !== null ? curve[hoveredPoint] : curve[curve.length - 1];

  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-[var(--qp-text)] selection:bg-sky-500/30 selection:text-sky-300">
      {/* ── Top Navigation Bar ── */}
      <header className="sticky top-0 z-40 w-full border-b border-[var(--qp-border)] bg-[var(--qp-surface)]/90 backdrop-blur-md px-4 sm:px-8 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2 group">
            <div className="p-1.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-400 group-hover:scale-105 transition-transform">
              <FurnaceIcon className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-sm tracking-tight text-[var(--qp-text)] font-sans">Crucible</span>
              <span className="hidden sm:inline text-[11px] font-sans text-[var(--qp-text-muted)] ml-2 border-l border-[var(--qp-border)] pl-2">
                Quantitative Strategy Scorecard
              </span>
            </div>
          </Link>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--qp-bg)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-sans text-[var(--qp-text)] transition cursor-pointer shadow-xs"
            title="Copy clean shareable link"
          >
            {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />}
            <span className="hidden sm:inline">{isCopied ? 'Link Copied!' : 'Copy Link'}</span>
          </button>

          <button
            type="button"
            onClick={handleDuplicate}
            className="inline-flex items-center gap-2 px-4 sm:px-5 py-2 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs transition cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>Duplicate &amp; Test in Crucible</span>
          </button>
        </div>
      </header>

      {/* ── Hero Strategy Header ── */}
      <div className="max-w-6xl mx-auto px-4 sm:px-8 pt-8 pb-6 space-y-6">
        <div className="p-6 sm:p-8 rounded-3xl border border-[var(--qp-border)] bg-[var(--qp-surface)] shadow-xl relative overflow-hidden">
          {/* Subtle glow background */}
          <div className="absolute top-0 right-0 w-96 h-96 bg-sky-500/5 rounded-full blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              {/* Badges strip */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-400 font-sans text-xs font-bold">
                  {strategy.asset}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] font-sans text-xs font-semibold">
                  {strategy.timeframe} Candlestick
                </span>
                {strategy.strategyType && (
                  <span className="px-2.5 py-1 rounded-lg bg-[var(--qp-bg)] border border-[var(--qp-border)] text-xs font-sans font-medium text-[var(--qp-text-muted)]">
                    {strategy.strategyType}
                  </span>
                )}
                <div className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] text-xs font-sans font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{strategy.auditHash ? 'Author-supplied audit hash (not independently verified)' : 'Audit hash unavailable'}</span>
                </div>
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--qp-text)] tracking-tight">
                {strategy.strategyName}
              </h1>

              <p className="text-xs sm:text-sm text-[var(--qp-text-muted)] leading-relaxed">
                {strategy.description}
              </p>

              <div className="flex items-center gap-4 text-xs font-sans text-[var(--qp-text-dim)] pt-1">
                <span>By: <span className="text-[var(--qp-text)] font-semibold">{strategy.authorAlias || 'Author not supplied'}</span></span>
                <span>•</span>
                <span>Audit: <span className="text-sky-400" title={strategy.auditHash || undefined}>{strategy.auditHash ? `${strategy.auditHash.substring(0, 12)}...` : 'Unavailable'}</span></span>
                <span>•</span>
                <span>Source: {strategy.provenance ? `${strategy.provenance.source} · ${strategy.provenance.dataSource}` : 'Provenance unavailable'}</span>
              </div>
            </div>

            {/* Prominent Duplicate Hero Button */}
            <div className="flex flex-col items-stretch sm:items-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleDuplicate}
                className="inline-flex items-center justify-center gap-2.5 px-6 sm:px-8 py-3.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-sm transition cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Duplicate &amp; Test in Crucible</span>
                <ArrowRight className="w-4 h-4 ml-1" />
              </button>
              <p className="text-[11px] font-sans text-[var(--qp-text-dim)] text-center sm:text-right">
                10-second sign up • No broker required to paper-trade
              </p>
            </div>
          </div>
        </div>

        {/* ── Key Metrics Scorecard Grid ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 sm:gap-3">
          {/* Tile 1: Net of Tax Return */}
          <div className="col-span-2 sm:col-span-2 p-4 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
            <span className="text-[11px] font-sans text-[var(--qp-text-muted)] font-semibold uppercase tracking-wider block">
              Net-of-Tax Return
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-bold font-sans text-[var(--qp-text)]">
                {formatMetric(strategy.metrics.netOfTaxReturnPct, '%')}
              </span>
              <span className="text-[11px] font-sans text-[var(--qp-text-muted)]">
                Gross {formatMetric(strategy.metrics.totalReturnPct, '%')}
              </span>
            </div>
            <p className="text-[10px] text-[var(--qp-text-dim)]">
              {strategy.metrics.netOfTaxReturnPct === null ? 'No supplied net-of-tax calculation' : 'Author-supplied result; tax treatment not independently verified'}
            </p>
          </div>

          {/* Tile 2: CAGR */}
          <div className="p-3.5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
            <span className="text-[10px] font-sans text-[var(--qp-text-muted)] uppercase block">CAGR</span>
            <span className="text-lg font-bold font-sans text-[var(--qp-text)] block">
              {formatMetric(strategy.metrics.cagrPct, '%')}
            </span>
            <span className="text-[10px] text-[var(--qp-text-dim)]">Annualized</span>
          </div>

          {/* Tile 3: Sharpe Ratio */}
          <div className="p-3.5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
            <span className="text-[10px] font-sans text-[var(--qp-text-muted)] uppercase block">Sharpe</span>
            <span className="text-lg font-bold font-sans text-sky-400 block">
              {formatMetric(strategy.metrics.sharpeRatio)}
            </span>
            <span className="text-[10px] text-[var(--qp-text-dim)]">Author-supplied calculation</span>
          </div>

          {/* Tile 4: Max Drawdown */}
          <div className="p-3.5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
            <span className="text-[10px] font-sans text-[var(--qp-text-muted)] uppercase block">Max DD</span>
            <span className="text-lg font-bold font-sans text-rose-400 block">
              {formatMetric(strategy.metrics.maxDrawdownPct, '%')}
            </span>
            <span className="text-[10px] text-[var(--qp-text-dim)]">Peak-to-Trough</span>
          </div>

          {/* Tile 5: Win Rate */}
          <div className="p-3.5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
            <span className="text-[10px] font-sans text-[var(--qp-text-muted)] uppercase block">Win Rate</span>
            <span className="text-lg font-bold font-sans text-[var(--qp-text)] block">
              {formatMetric(strategy.metrics.winRatePct, '%')}
            </span>
            <span className="text-[10px] text-[var(--qp-text-dim)]">Hit Ratio</span>
          </div>

          {/* Tile 6: Profit Factor */}
          <div className="p-3.5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
            <span className="text-[10px] font-sans text-[var(--qp-text-muted)] uppercase block">Profit Factor</span>
            <span className="text-lg font-bold font-sans text-sky-400 block">
              {formatMetric(strategy.metrics.profitFactor)}
            </span>
            <span className="text-[10px] text-[var(--qp-text-dim)]">Gross W/L</span>
          </div>

          {/* Tile 7: Total Trades */}
          <div className="p-3.5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
            <span className="text-[10px] font-sans text-[var(--qp-text-muted)] uppercase block">Trades</span>
            <span className="text-lg font-bold font-sans text-[var(--qp-text)] block">
              {strategy.metrics.totalTrades}
            </span>
            <span className="text-[10px] text-[var(--qp-text-dim)]">Executions</span>
          </div>
        </div>

        {/* ── Tabbed View: Interactive Equity Curve vs Rule Logic vs Python Code ── */}
        <div className="p-6 rounded-3xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-6 shadow-md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--qp-border)] pb-4">
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
              <button
                type="button"
                onClick={() => setActiveTab('chart')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  activeTab === 'chart'
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-xs border border-[var(--qp-border)]'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
              >
                Supplied Equity Curve
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('rules')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  activeTab === 'rules'
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-xs border border-[var(--qp-border)]'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
              >
                Rule Logic ({strategy.rules.entryRules.length + strategy.rules.exitRules.length} Conditions)
              </button>
              {strategy.pythonCode && (
                <button
                  type="button"
                  onClick={() => setActiveTab('code')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    activeTab === 'code'
                      ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-xs border border-[var(--qp-border)]'
                      : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                  }`}
                >
                  Execution Logic Code
                </button>
              )}
            </div>

            {/* Dynamic Cursor Inspector readout */}
            {activeTab === 'chart' && currentHovered && (
              <div className="flex items-center gap-4 text-xs font-sans">
                <span className="text-[var(--qp-text-dim)]">{currentHovered.date}</span>
                <span className="text-emerald-400 font-bold">
                  Strategy: ₹{(currentHovered.equity / 100000).toFixed(2)}L
                </span>
                <span className="text-[var(--qp-text-muted)]">
                  Benchmark: {currentHovered.benchmark === null ? 'Unavailable' : `₹${(currentHovered.benchmark / 100000).toFixed(2)}L`}
                </span>
                <span className="text-rose-400">
                  DD: {currentHovered.drawdown === null ? 'Unavailable' : `${currentHovered.drawdown}%`}
                </span>
              </div>
            )}
          </div>

          {/* TAB 1: Equity Curve Visualization */}
          {activeTab === 'chart' && (
            hasCurve ? <div className="space-y-4">
              {/* Interactive SVG Chart */}
              <div className="relative w-full h-72 sm:h-80 select-none">
                <svg
                  className="w-full h-full overflow-visible"
                  viewBox="0 0 1000 300"
                  preserveAspectRatio="none"
                >
                  <defs>
                    <linearGradient id="eqGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="#10b981" stopOpacity="0.25" />
                      <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                    </linearGradient>
                    <linearGradient id="ddGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.2" />
                      <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.0" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal Gridlines */}
                  {[0.25, 0.5, 0.75].map((p, idx) => (
                    <line
                      key={idx}
                      x1="0"
                      y1={300 * p}
                      x2="1000"
                      y2={300 * p}
                      stroke="currentColor"
                      className="text-[var(--qp-border)]"
                      strokeDasharray="4 4"
                      strokeWidth="1"
                    />
                  ))}

                  {/* Benchmark Line (Nifty Buy & Hold) */}
                  {hasBenchmark && curve.length > 1 && (
                    <path
                      d={curve
                        .map((pt, i) => {
                          const x = (i / (curve.length - 1)) * 1000;
                          const y = 300 - (((pt.benchmark as number) - minEq) / eqRange) * 260 - 20;
                          return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
                        })
                        .join(' ')}
                      fill="none"
                      stroke="currentColor"
                      className="text-[var(--qp-text-dim)] opacity-40"
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                    />
                  )}

                  {/* Strategy Equity Area Fill */}
                  {curve.length > 1 && (
                    <path
                      d={`M 0 300 ${curve
                        .map((pt, i) => {
                          const x = (i / (curve.length - 1)) * 1000;
                          const y = 300 - ((pt.equity - minEq) / eqRange) * 260 - 20;
                          return `L ${x} ${y}`;
                        })
                        .join(' ')} L 1000 300 Z`}
                      fill="url(#eqGrad)"
                    />
                  )}

                  {/* Strategy Equity Main Line */}
                  {curve.length > 1 && (
                    <path
                      d={curve
                        .map((pt, i) => {
                          const x = (i / (curve.length - 1)) * 1000;
                          const y = 300 - ((pt.equity - minEq) / eqRange) * 260 - 20;
                          return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
                        })
                        .join(' ')}
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="2.5"
                    />
                  )}

                  {/* Hover Vertical Inspection Line & Nodes */}
                  {hoveredPoint !== null && (
                    <line
                      x1={(hoveredPoint / (curve.length - 1)) * 1000}
                      y1="0"
                      x2={(hoveredPoint / (curve.length - 1)) * 1000}
                      y2="300"
                      stroke="#38bdf8"
                      strokeWidth="1.5"
                      strokeDasharray="2 2"
                    />
                  )}
                </svg>

                {/* Invisible Hover Overlay Columns for Interactivity */}
                <div className="absolute inset-0 flex">
                  {curve.map((_, idx) => (
                    <div
                      key={idx}
                      className="flex-1 h-full cursor-crosshair"
                      onMouseEnter={() => setHoveredPoint(idx)}
                      onMouseLeave={() => setHoveredPoint(null)}
                    />
                  ))}
                </div>
              </div>

              {/* Chart Legend */}
              <div className="flex flex-wrap items-center justify-between text-xs font-sans text-[var(--qp-text-muted)] pt-2 border-t border-[var(--qp-border)]">
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-emerald-400 rounded-full" />
                    <span>Crucible Strategy Equity</span>
                  </div>
                  {hasBenchmark && <div className="flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[var(--qp-text-dim)] border-dashed border-t" />
                    <span>Supplied Benchmark</span>
                  </div>}
                </div>

                <div className="text-[11px] text-[var(--qp-text-dim)]">
                  {strategy.provenance
                    ? `Result ID: ${strategy.provenance.resultId} • Generated ${new Date(strategy.provenance.generatedAt).toLocaleDateString('en-IN')} • Author-supplied metadata`
                    : 'Result provenance unavailable • No independent verification implied'}
                </div>
              </div>
            </div> : <div className="p-10 rounded-2xl border border-dashed border-[var(--qp-border)] text-center text-sm text-[var(--qp-text-muted)]">
              No equity curve was supplied. The curve is unavailable rather than reconstructed; any displayed metrics remain author-supplied.
            </div>
          )}

          {/* TAB 2: Rule Logic Breakdown */}
          {activeTab === 'rules' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Entry Conditions */}
              <div className="p-4 rounded-2xl bg-[var(--qp-bg)] border border-[var(--qp-border)] space-y-3">
                <div className="flex items-center gap-2 text-sky-400 font-bold text-xs uppercase tracking-wider font-sans">
                  <span className="w-2 h-2 rounded-full bg-sky-400" />
                  <span>Entry Rules</span>
                </div>
                <ul className="space-y-2">
                  {strategy.rules.entryRules.map((rule, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs text-[var(--qp-text)] leading-relaxed">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Exit Conditions */}
              <div className="p-4 rounded-2xl bg-[var(--qp-bg)] border border-[var(--qp-border)] space-y-3">
                <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider font-sans">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  <span>Exit &amp; Stop Loss Rules</span>
                </div>
                <ul className="space-y-2">
                  {strategy.rules.exitRules.map((rule, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs text-[var(--qp-text)] leading-relaxed">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0 mt-1.5" />
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Risk Management */}
              <div className="p-4 rounded-2xl bg-[var(--qp-bg)] border border-[var(--qp-border)] space-y-3">
                <div className="flex items-center gap-2 text-purple-400 font-bold text-xs uppercase tracking-wider font-sans">
                  <ShieldCheck className="w-4 h-4 text-purple-400" />
                  <span>Risk Management</span>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                    <span className="text-[10px] font-sans text-[var(--qp-text-dim)] uppercase block">Max Risk / Trade</span>
                    <span className="font-sans font-semibold text-[var(--qp-text)] mt-0.5 block">
                      {strategy.rules.riskManagement.maxRiskPerTrade || 'Unavailable'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                    <span className="text-[10px] font-sans text-[var(--qp-text-dim)] uppercase block">Sizing Model</span>
                    <span className="font-sans font-semibold text-[var(--qp-text)] mt-0.5 block">
                      {strategy.rules.riskManagement.positionSizing || 'Unavailable'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                    <span className="text-[10px] font-sans text-[var(--qp-text-dim)] uppercase block">Daily Kill Switch</span>
                    <span className="font-sans font-semibold text-rose-400 mt-0.5 block">
                      {strategy.rules.riskManagement.maxDailyDrawdown || 'Unavailable'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Execution Logic Code */}
          {activeTab === 'code' && strategy.pythonCode && (
            <div className="rounded-2xl border border-[var(--qp-border)] bg-[#090d16] p-4 overflow-x-auto">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800 text-xs font-sans text-slate-400">
                <span>execution_engine.py</span>
                <span>Python 3.11 • Vectorized Event Engine</span>
              </div>
              <pre className="text-xs font-mono text-sky-300 pt-3 leading-relaxed">
                <code>{strategy.pythonCode}</code>
              </pre>
            </div>
          )}
        </div>

        {/* ── Viral Social Distribution Strip ── */}
        <div className="p-5 sm:p-6 rounded-3xl border border-[var(--qp-border)] bg-[var(--qp-surface)] flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <h4 className="text-sm font-bold text-[var(--qp-text)]">
              Share this Strategy with your Trading Group
            </h4>
            <p className="text-xs text-[var(--qp-text-muted)] mt-0.5">
              Let fellow traders inspect the rules, backtest results, and duplicate it into their own workspace.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-xs font-semibold transition cursor-pointer"
            >
              <span>WhatsApp</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <a
              href={telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 border border-sky-500/30 text-xs font-semibold transition cursor-pointer"
            >
              <span>Telegram</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <a
              href={twitterUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-500/10 hover:bg-slate-500/20 text-[var(--qp-text)] border border-[var(--qp-border)] text-xs font-semibold transition cursor-pointer"
            >
              <span>X / Twitter</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--qp-bg)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-sans text-[var(--qp-text)] transition cursor-pointer"
            >
              {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{isCopied ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>
        </div>

        {/* ── Compliance & Risk Disclaimer ── */}
        <div className="p-4 rounded-2xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[11px] text-[var(--qp-text-dim)] leading-relaxed space-y-1">
          <p className="font-semibold text-[var(--qp-text-muted)]">
            SEBI Regulatory &amp; Algorithmic Trading Disclaimer:
          </p>
          <p>
            Past performance in historical simulations is no guarantee of future returns. Algorithmic strategies are subject to market risks, execution slippage, latency, and exchange tick volatility. Crucible provides quantitative backtesting software infrastructure and is not a SEBI registered investment adviser (RIA) or research analyst (RA).
          </p>
        </div>
      </div>

      {/* ── Mobile Sticky Duplication Footer ── */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-40 p-3 bg-[var(--qp-surface)]/95 backdrop-blur-md border-t border-[var(--qp-border)] shadow-2xl flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <span className="text-[10px] font-sans text-emerald-400 font-bold block">
            CAGR {formatMetric(strategy.metrics.cagrPct, '%')} • Sharpe {formatMetric(strategy.metrics.sharpeRatio)}
          </span>
          <span className="text-xs font-bold truncate block text-[var(--qp-text)]">
            {strategy.strategyName}
          </span>
        </div>

        <button
          type="button"
          onClick={handleDuplicate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs cursor-pointer shrink-0"
        >
          <Sparkles className="w-4 h-4" />
          <span>Duplicate</span>
        </button>
      </div>

      {/* ── Unified 10-Second Auth Modal ── */}
      {isAuthModalOpen && (
        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          initialMode="signup"
          title="Sign Up to Duplicate Strategy"
          subtitle={`Create a free account in 10 seconds to duplicate "${strategy.strategyName}" and backtest or paper-trade with ₹10 Lakh virtual capital.`}
          redirectTo="/builder?fork=true"
          onSuccess={() => {
            setIsAuthModalOpen(false);
            router.push('/builder?fork=true');
          }}
        />
      )}
    </div>
  );
}

export default PublicStrategyScorecard;
