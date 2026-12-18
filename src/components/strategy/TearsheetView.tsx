'use client';

import React, { useState, useMemo } from 'react';
import {
  BarChart3,
  CheckCircle2,
  FileDown,
  Flame,
  ChevronDown,
  ChevronUp,
  FileCode2,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import CountUp from 'react-countup';
import WhiteBoxPanel from './WhiteBoxPanel';
import { WhiteBoxASTInspectorDrawer } from './WhiteBoxASTInspectorDrawer';
import { ZeroLicenseDisclaimer } from '@/components/compliance/ZeroLicenseDisclaimer';
import TearsheetDownloadModal from '@/components/analytics/TearsheetDownloadModal';
import { MonteCarloSandbox, StrategyAssetClass } from '@/components/strategies/monte-carlo-sandbox';
import { triggerHaptic } from '@/lib/haptics';

function inferAssetClass(symbol?: string, name?: string): StrategyAssetClass {
  const combined = `${symbol || ''} ${name || ''}`.toUpperCase();
  if (
    combined.includes('BTC') ||
    combined.includes('ETH') ||
    combined.includes('USDT') ||
    combined.includes('CRYPTO')
  ) {
    return 'CRYPTO';
  }
  return 'EQUITY';
}

export interface StrategyDetails {
  strategy_name?: string;
  symbol?: string;
  timeframe?: string;
  indicators?: Array<{ name: string; period: number; params?: any }>;
  entry_rules?: string;
  exit_rules?: string;
  stop_loss_pct?: number;
  target_pct?: number;
  python_code?: string;
}

export interface TearsheetData {
  strategy?: StrategyDetails;
  strategy_name?: string;
  symbol?: string;
  timeframe?: string;
  entry_rules?: string;
  exit_rules?: string;
  stop_loss_pct?: number;
  target_pct?: number;
  total_return_pct?: number | null;
  win_rate_pct?: number | null;
  max_drawdown_pct?: number | null;
  sharpe_ratio?: number | null;
  profit_factor?: number | null;
  total_trades?: number | null;
  evidence_unavailable?: boolean;
  evidence?: any;
  canonical_revision?: any;
  certification_status?: string;
  avg_trade_duration?: string;
  equity_curve?: Array<{ time: string; value: number }>;
  python_code?: string;
  prompt?: string;
}

export interface TearsheetViewProps {
  data: TearsheetData;
  onReset?: () => void;
  onRunBacktest?: () => void;
}

export function TearsheetView({ data, onReset, onRunBacktest }: TearsheetViewProps) {
  const [isDownloadOpen, setIsDownloadOpen] = useState(false);
  const [showStressTest, setShowStressTest] = useState(false);
  const [isAstDrawerOpen, setIsAstDrawerOpen] = useState(false);

  const strat: StrategyDetails = data.strategy || {
    strategy_name: data.strategy_name,
    symbol: data.symbol,
    timeframe: data.timeframe,
    entry_rules: data.entry_rules,
    exit_rules: data.exit_rules,
    stop_loss_pct: data.stop_loss_pct,
    target_pct: data.target_pct,
    python_code: data.python_code,
  };

  const strategyName = strat.strategy_name || 'Quantitative Strategy';
  const symbol = strat.symbol || 'NIFTYBEES';
  const rawTf = strat.timeframe || data.timeframe;
  const timeframe =
    typeof rawTf === 'object' && rawTf !== null
      ? (rawTf as any).candle_interval || (rawTf as any).base_timeframe || '15m'
      : rawTf || '15m';
  const detectedAssetClass = inferAssetClass(symbol, strategyName);
  const totalReturnVal = Number(data.total_return_pct ?? 0);
  const isReturnPositive = totalReturnVal >= 0;
  const returnColor = isReturnPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
  const returnPrefix = isReturnPositive ? '+' : '-';
  const returnAbsVal = Math.abs(totalReturnVal);

  const winRate = data.win_rate_pct ?? 0;
  const maxDrawdown = data.max_drawdown_pct ?? 0;
  const sharpe = data.sharpe_ratio ?? 0;
  const profitFactor = data.profit_factor ?? 0;
  const totalTrades = data.total_trades;
  const pythonCode = strat.python_code || data.python_code || '';

  const verdict = useMemo(() => {
    if (totalTrades == null || totalTrades <= 0) {
      return {
        tone: 'neutral' as const,
        text: 'No backtest execution retained yet. Run a historical backtest to evaluate risk-adjusted return, drawdown resilience, and sample depth.',
      };
    }
    const edgeLabel =
      sharpe >= 1.75
        ? 'Strong risk-adjusted edge'
        : sharpe >= 1.0
        ? 'Solid risk-adjusted edge'
        : sharpe >= 0.4
        ? 'Modest positive edge'
        : 'Weak risk-adjusted edge';
    const sampleClause =
      totalTrades < 30
        ? `across a small sample of ${totalTrades} trades (interpret with caution)`
        : `across ${totalTrades} simulated trades`;
    const cautionClause =
      Math.abs(maxDrawdown) > 20
        ? 'Elevated peak-to-trough drawdown indicates tighter position sizing or stop limits may improve stability.'
        : winRate < 45 && profitFactor >= 1.2
        ? 'Payoff relies on asymmetric winners; watch win-rate sensitivity during sideways regimes.'
        : sharpe < 0.5
        ? 'Risk-adjusted return is thin relative to volatility; consider refining entry confirmation filters.'
        : 'Drawdown remains controlled relative to realized expectancy.';

    return {
      tone: sharpe >= 1.0 && totalReturnVal >= 0 ? ('positive' as const) : sharpe < 0.4 || totalReturnVal < 0 ? ('negative' as const) : ('caution' as const),
      text: `${edgeLabel} (Sharpe ${sharpe.toFixed(2)}) with -${Math.abs(maxDrawdown).toFixed(1)}% max drawdown ${sampleClause}. ${cautionClause}`,
    };
  }, [totalTrades, sharpe, maxDrawdown, winRate, profitFactor, totalReturnVal]);

  if (data.evidence_unavailable) {
    return (
      <div className="space-y-5 tabular-nums">
        <section className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-6">
          <div className="flex items-start gap-3">
            <BarChart3 className="mt-0.5 h-5 w-5 text-[#ff6a00] shrink-0" />
            <div>
              <h2 className="text-lg font-semibold text-[var(--qp-text)]">{strategyName}</h2>
              <p className="mt-1 text-sm text-[var(--qp-text-muted)]">
                No completed backtest evidence is retained for this strategy. Performance metrics and verified exports are unavailable.
              </p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {onRunBacktest && (
              <button
                type="button"
                onClick={onRunBacktest}
                className="rounded-lg bg-[#ff6a00] hover:bg-[#e55f00] px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
              >
                Open in Studio to Backtest
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsAstDrawerOpen(true)}
              className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] px-4 py-2 text-xs font-medium text-[var(--qp-text)] transition cursor-pointer"
            >
              Inspect Canonical IR
            </button>
            {onReset && (
              <button
                type="button"
                onClick={onReset}
                className="rounded-lg border border-[var(--qp-border)] px-4 py-2 text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
              >
                Back to Vault
              </button>
            )}
          </div>
        </section>
        <WhiteBoxASTInspectorDrawer isOpen={isAstDrawerOpen} onClose={() => setIsAstDrawerOpen(false)} strategyData={data} />
      </div>
    );
  }

  return (
    <div className="space-y-5 tabular-nums">
      {/* Header Banner */}
      <div className="p-5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
            <h2 className="text-lg font-bold text-[var(--qp-text)]">{strategyName}</h2>
            <span className="px-2 py-0.5 rounded bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] text-xs font-sans">
              {symbol} · {timeframe}
            </span>
          </div>
          <p className="text-xs text-[var(--qp-text-muted)]">
            Strategy configuration, historical performance verdict, and white-box audit inspection.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setIsDownloadOpen(true)}
            className="px-3.5 py-2 rounded-lg bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-medium transition cursor-pointer flex items-center gap-1.5"
            title="Download Research Tearsheet PDF"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
          {onReset && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onReset();
              }}
              className="px-3.5 py-2 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] text-xs font-medium transition cursor-pointer"
            >
              New Strategy
            </button>
          )}
          {onRunBacktest && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('heavy');
                onRunBacktest();
              }}
              className="px-4 py-2 rounded-lg bg-[#ff6a00] hover:bg-[#e55f00] text-white text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Run Full Backtest</span>
            </button>
          )}
        </div>
      </div>

      {/* Plain-English Performance Verdict Strip */}
      <div
        className={`p-3.5 sm:p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] border-l-2 flex items-start gap-3 ${
          verdict.tone === 'positive'
            ? 'border-l-emerald-500'
            : verdict.tone === 'negative'
            ? 'border-l-rose-500'
            : verdict.tone === 'caution'
            ? 'border-l-amber-500'
            : 'border-l-[var(--qp-border-hover)]'
        }`}
      >
        {verdict.tone === 'positive' ? (
          <ShieldCheck className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
        ) : (
          <AlertTriangle className={`w-4 h-4 mt-0.5 shrink-0 ${verdict.tone === 'negative' ? 'text-rose-500' : 'text-amber-500'}`} />
        )}
        <div className="space-y-0.5">
          <div className="text-[11px] font-sans uppercase tracking-wider font-semibold text-[var(--qp-text-muted)]">
            Performance Verdict
          </div>
          <p className="text-xs sm:text-[13px] text-[var(--qp-text)] leading-relaxed">{verdict.text}</p>
        </div>
      </div>

      {/* Metrics Summary Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] transition-colors rounded-xl p-4 space-y-1">
          <span className="text-[10px] font-sans uppercase tracking-widest text-[var(--qp-text-dim)]">TOTAL RETURN</span>
          {totalTrades != null && totalTrades > 0 ? (
            <p className={`font-sans tabular-nums text-2xl font-bold tracking-tight ${returnColor}`}>
              <CountUp end={returnAbsVal} decimals={1} duration={1.5} prefix={returnPrefix} suffix="%" preserveValue />
            </p>
          ) : (
            <p className="font-sans tabular-nums text-2xl font-bold tracking-tight text-[var(--qp-text-dim)]">—</p>
          )}
        </div>
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] transition-colors rounded-xl p-4 space-y-1">
          <span className="text-[10px] font-sans uppercase tracking-widest text-[var(--qp-text-dim)]">WIN RATE</span>
          {totalTrades != null && totalTrades > 0 ? (
            <p className="font-sans tabular-nums text-2xl font-bold tracking-tight text-[var(--qp-text)]">
              <CountUp end={Number(winRate)} decimals={1} duration={1.5} suffix="%" preserveValue />
            </p>
          ) : (
            <p className="font-sans tabular-nums text-2xl font-bold tracking-tight text-[var(--qp-text-dim)]">—</p>
          )}
        </div>
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] transition-colors rounded-xl p-4 space-y-1">
          <span className="text-[10px] font-sans uppercase tracking-widest text-[var(--qp-text-dim)]">MAX DRAWDOWN</span>
          {totalTrades != null && totalTrades > 0 ? (
            <p className="font-sans tabular-nums text-2xl font-bold tracking-tight text-rose-500">
              <CountUp end={Math.abs(Number(maxDrawdown))} decimals={1} duration={1.5} prefix="-" suffix="%" preserveValue />
            </p>
          ) : (
            <p className="font-sans tabular-nums text-2xl font-bold tracking-tight text-[var(--qp-text-dim)]">—</p>
          )}
        </div>
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] transition-colors rounded-xl p-4 space-y-1">
          <span className="text-[10px] font-sans uppercase tracking-widest text-[var(--qp-text-dim)]">SHARPE RATIO</span>
          {totalTrades != null && totalTrades > 0 ? (
            <p className="font-sans tabular-nums text-2xl font-bold tracking-tight text-[var(--qp-text)]">
              <CountUp end={Number(sharpe)} decimals={2} duration={1.5} preserveValue />
            </p>
          ) : (
            <p className="font-sans tabular-nums text-2xl font-bold tracking-tight text-[var(--qp-text-dim)]">—</p>
          )}
        </div>
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] transition-colors rounded-xl p-4 space-y-1">
          <span className="text-[10px] font-sans uppercase tracking-widest text-[var(--qp-text-dim)]">PROFIT FACTOR</span>
          {totalTrades != null && totalTrades > 0 ? (
            <p className="font-sans tabular-nums text-2xl font-bold tracking-tight text-[var(--qp-text)]">
              <CountUp end={Number(profitFactor)} decimals={2} duration={1.5} preserveValue />
            </p>
          ) : (
            <p className="font-sans tabular-nums text-2xl font-bold tracking-tight text-[var(--qp-text-dim)]">—</p>
          )}
        </div>
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] transition-colors rounded-xl p-4 space-y-1">
          <span className="text-[10px] font-sans uppercase tracking-widest text-[var(--qp-text-dim)]">TOTAL TRADES</span>
          <p className="font-sans tabular-nums text-2xl font-bold tracking-tight text-[var(--qp-text)]">
            {totalTrades != null && totalTrades > 0 ? (
              <CountUp end={Number(totalTrades)} duration={1.5} preserveValue />
            ) : (
              <span className="text-xs font-sans text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                Awaiting Backtest
              </span>
            )}
          </p>
        </div>
      </div>

      {/* Black-Swan Stress Audit Accordion */}
      <div className="p-4 sm:p-5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-rose-500/10 text-rose-500 border border-rose-500/20 shrink-0">
            <Flame className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-bold text-[var(--qp-text)] font-sans">
                Historical Stress Audit
              </h4>
              <span className="text-[10px] px-2 py-0.5 rounded-md bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] font-sans font-semibold border border-[var(--qp-border)] uppercase">
                {detectedAssetClass.replace('_', ' ')}
              </span>
            </div>
            <p className="text-xs text-[var(--qp-text-muted)] font-sans mt-0.5">
              Simulates drawdowns, slippage expansion, and gap shocks across historical market regimes.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowStressTest(!showStressTest)}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-500 hover:bg-rose-600 text-white font-semibold text-xs transition cursor-pointer shrink-0"
        >
          <span>{showStressTest ? 'Collapse Audit' : 'Run Stress Audit'}</span>
          {showStressTest ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {showStressTest && (
        <div className="animate-in fade-in slide-in-from-top-2 duration-200">
          <MonteCarloSandbox
            strategyId={strategyName}
            initialStrategyType={detectedAssetClass}
          />
        </div>
      )}

      {/* White-Box Deterministic AST Quick Action Bar */}
      <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] shrink-0">
            <FileCode2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-bold text-[var(--qp-text)] font-sans">
                Deterministic White-Box AST Specification
              </h4>
              <span className="text-[10px] px-2 py-0.5 rounded-md bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] font-sans font-semibold border border-[var(--qp-border)] uppercase">
                Zero-Black-Box
              </span>
            </div>
            <p className="text-xs text-[var(--qp-text-muted)] font-sans mt-0.5">
              Inspect the compiled Abstract Syntax Tree JSON, indicator thresholds, and execution rules.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setIsAstDrawerOpen(true);
          }}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text)] font-sans font-semibold text-xs transition cursor-pointer shrink-0"
        >
          <FileCode2 className="w-4 h-4 text-[#ff6a00]" />
          <span>Inspect Canonical IR</span>
        </button>
      </div>

      {/* White-Box Transparency Panel */}
      <WhiteBoxPanel
        strategyConfig={strat}
        generatedCode={pythonCode}
      />

      {/* Statutory Zero-License & Regulatory Disclaimer */}
      <ZeroLicenseDisclaimer />

      {/* Slide-over White-Box AST Inspector Drawer */}
      <WhiteBoxASTInspectorDrawer
        isOpen={isAstDrawerOpen}
        onClose={() => setIsAstDrawerOpen(false)}
        strategyData={{ ...strat, canonical_revision: data.canonical_revision, certification_status: data.certification_status }}
      />

      <TearsheetDownloadModal
        isOpen={isDownloadOpen}
        onClose={() => setIsDownloadOpen(false)}
        tearsheetData={data}
        strategyConfig={strat}
      />
    </div>
  );
}

export default TearsheetView;
