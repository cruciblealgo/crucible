'use client';

import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  FileDown,
  X,
  Award,
  Check,
  Copy,
  FileCode,
} from 'lucide-react';
import {
  triggerTearsheetPdfDownload,
  triggerTearsheetHtmlDownload,
  type ExportTearsheetOptions,
} from '@/lib/export-tearsheet';
import { useAuth } from '@/components/providers/AuthProvider';

export interface TearsheetDownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  tearsheetData: any;
  strategyConfig?: any;
  defaultInitials?: string;
  defaultName?: string;
  selectedPeriod?: string;
}

export function TearsheetDownloadModal({
  isOpen,
  onClose,
  tearsheetData,
  strategyConfig,
  defaultInitials,
  defaultName,
  selectedPeriod,
}: TearsheetDownloadModalProps) {
  const { user, tier } = useAuth();

  const resolvedEmail = user?.email || '';
  const resolvedDisplayName =
    defaultName ||
    user?.user_metadata?.full_name ||
    (resolvedEmail ? resolvedEmail.split('@')[0] : 'Research participant');

  const derivedInitials =
    defaultInitials ||
    (user?.user_metadata?.full_name
      ? user.user_metadata.full_name
          .split(' ')
          .map((n: string) => n[0])
          .join('')
          .toUpperCase()
          .slice(0, 3)
      : resolvedDisplayName.slice(0, 2).toUpperCase() || 'CR');

  const [participantName, setParticipantName] = useState(resolvedDisplayName);
  const [participantInitials, setParticipantInitials] = useState(derivedInitials);
  const [userEmail, setUserEmail] = useState(resolvedEmail);
  const [userPhone, setUserPhone] = useState(user?.phone || user?.user_metadata?.phone || '');
  const [competitionTag, setCompetitionTag] = useState('Crucible Research Report');
  const [copiedHash, setCopiedHash] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  const finiteMetric = (...values: unknown[]): number | null => {
    for (const value of values) {
      if (value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))) return Number(value);
    }
    return null;
  };

  useEffect(() => {
    if (defaultName) setParticipantName(defaultName);
    if (defaultInitials) setParticipantInitials(defaultInitials);
    if (user?.email) setUserEmail(user.email);
    if (user?.phone || user?.user_metadata?.phone) setUserPhone(user.phone || user.user_metadata.phone);
  }, [defaultName, defaultInitials, user]);

  if (!isOpen) return null;

  const data = tearsheetData || {};
  const metrics = data.metrics || {};
  const strategyName = strategyConfig?.strategy_name || strategyConfig?.strategyName || data.strategy_name || data.strategyName || 'Quantitative Strategy';
  const rawSymbol = strategyConfig?.symbol || data.symbol || 'NIFTYBEES';
  const symbol = Array.isArray(rawSymbol) ? rawSymbol[0] : (typeof rawSymbol === 'string' ? rawSymbol : 'NIFTYBEES');
  const rawTimeframe = strategyConfig?.timeframe || data.timeframe;
  const timeframe = typeof rawTimeframe === 'object' && rawTimeframe !== null
    ? (rawTimeframe.candle_interval || rawTimeframe.base_timeframe || '15m')
    : (typeof rawTimeframe === 'string' && rawTimeframe ? rawTimeframe : '15m');
  const auditHash = data.evidence?.ir_hash || data.sebi_algo_id || (metrics as any)?.sebiAlgoId || 'No retained execution hash';

  const rawTrades = Array.isArray(data.trades) ? data.trades : Array.isArray(data.trade_logs) ? data.trade_logs : Array.isArray(data.trade_log) ? data.trade_log : [];
  const totalTradesCount = finiteMetric(metrics.totalTrades, metrics.total_trades, data.total_trades, data.totalTrades, rawTrades.length);
  const hasBacktestData = totalTradesCount !== null && totalTradesCount > 0;

  const totalReturnVal = finiteMetric(metrics.totalReturn, metrics.total_return_pct, data.total_return_pct, data.totalReturn);
  const cagrVal = finiteMetric(metrics.cagr, metrics.annualized_return, data.cagr);
  const sharpeVal = finiteMetric(metrics.sharpeRatio, metrics.sharpe_ratio, data.sharpe_ratio);
  const sortinoVal = finiteMetric(metrics.sortinoRatio, metrics.sortino_ratio, data.sortino_ratio);
  const maxDdVal = finiteMetric(metrics.maxDrawdown, metrics.max_drawdown_pct, data.max_drawdown_pct);
  const calmarVal = finiteMetric(metrics.calmarRatio, metrics.calmar_ratio, data.calmar_ratio);
  const winRateVal = finiteMetric(metrics.winRate, metrics.win_rate_pct, data.win_rate_pct);
  const profitFactorVal = finiteMetric(metrics.profitFactor, metrics.profit_factor, data.profit_factor);

  const hasScoreInputs = hasBacktestData && winRateVal !== null && sharpeVal !== null && profitFactorVal !== null;
  const computedScore = hasScoreInputs
    ? Math.min(100, Math.max(0, Math.round((winRateVal * 0.4) + (sharpeVal * 15) + (profitFactorVal * 10))))
    : null;
  const computedGrade = !hasScoreInputs
    ? 'UNAVAILABLE'
    : computedScore! >= 80 ? 'A' : computedScore! >= 65 ? 'B' : computedScore! >= 50 ? 'C' : 'D';

  const resolvedPeriod = data.period || data.selectedPeriod || selectedPeriod;
  const exportCurve = data.equityCurve || data.equity_curve || [];
  const firstCurveDate = exportCurve[0]?.date || exportCurve[0]?.time;
  const lastCurveDate = exportCurve.length > 0 ? (exportCurve[exportCurve.length - 1]?.date || exportCurve[exportCurve.length - 1]?.time) : undefined;
  const startDate = data.startDate || data.start_date || data.backtest_start_date || firstCurveDate;
  const endDate = data.endDate || data.end_date || data.backtest_end_date || lastCurveDate;
  const tradingDaysCount = finiteMetric(data.tradingDaysCount, data.trading_days_count, data.trading_days, metrics.tradingDays, metrics.trading_days);
  const calendarDaysCount = finiteMetric(data.calendarDaysCount, data.calendar_days_count, data.calendar_days);
  const avgTradeDuration = data.avg_trade_duration || data.avgTradeDuration || metrics.avg_trade_duration || metrics.avgTradeDuration;

  const exportOptions: ExportTearsheetOptions = {
    strategyName,
    symbol,
    timeframe,
    period: hasBacktestData && resolvedPeriod
      ? `${String(resolvedPeriod).toUpperCase()} Backtest`
      : hasBacktestData ? 'Backtest period unavailable' : 'Unbacktested Configuration',
    participantName: participantName.trim() || 'Verified Trader',
    participantInitials: (participantInitials.trim() || 'CR').toUpperCase().slice(0, 3),
    userEmail: userEmail.trim(),
    userPhone: userPhone.trim(),
    competitionTag: competitionTag.trim() || 'Crucible Research Report',
    auditHash,
    metrics: {
      totalReturnPct: totalReturnVal,
      cagr: cagrVal,
      sharpeRatio: sharpeVal,
      sortinoRatio: sortinoVal,
      maxDrawdownPct: maxDdVal,
      calmarRatio: calmarVal,
      winRatePct: winRateVal,
      profitFactor: profitFactorVal,
      totalTrades: totalTradesCount,
      avgTradeDuration: avgTradeDuration ? String(avgTradeDuration) : 'Unavailable',
      strategyScore: computedScore ?? undefined,
      strategyGrade: computedGrade,
      initialCapital: finiteMetric(metrics.initialCapital, metrics.initial_capital, data.initial_capital) ?? undefined,
      finalCapital: finiteMetric(metrics.finalCapital, metrics.finalEquity, data.final_value, data.final_equity) ?? undefined,
      netPnl: finiteMetric(metrics.netPnl, metrics.totalPnl, metrics.total_pnl, data.net_pnl) ?? undefined,
    },
    equityCurve: data.equityCurve || data.equity_curve || [],
    drawdownCurve: data.drawdownCurve || data.drawdown_profile || [],
    trades: rawTrades,
    userTier: (tier as any) || 'institutional',
    startDate: startDate ? String(startDate).slice(0, 10) : undefined,
    endDate: endDate ? String(endDate).slice(0, 10) : undefined,
    tradingDaysCount: tradingDaysCount ?? undefined,
    calendarDaysCount: calendarDaysCount ?? undefined,
    monthlyReturns: data.monthly_heatmap_matrix || data.monthlyReturns,
    multiPeriodBreakdown: data.multi_period_breakdown || data.multiPeriodBreakdown,
    quantRisk: data.quant_risk || data.risk_metrics || data.quantRisk,
  };

  const handleDownloadPdf = () => {
    setIsDownloading(true);
    try {
      triggerTearsheetPdfDownload(exportOptions);
      setTimeout(() => {
        setIsDownloading(false);
        onClose();
      }, 1000);
    } catch (e) {
      console.error(e);
      setIsDownloading(false);
    }
  };

  const handleDownloadHtml = () => {
    try {
      triggerTearsheetHtmlDownload(exportOptions);
    } catch (e) {
      console.error(e);
    }
  };

  const handleCopyHash = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(auditHash);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 2000);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs animate-fade-in tabular-nums"
      role="dialog"
      aria-modal="true"
      aria-label="Export Research Tearsheet"
    >
      <div className="relative w-full max-w-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5 overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-start justify-between border-b border-[var(--qp-border)] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[#ff6a00] flex items-center justify-center shrink-0">
              <FileDown className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-[var(--qp-text)] flex items-center gap-2 flex-wrap">
                <span>Export Research Tearsheet</span>
                <span className="text-[10px] font-sans px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                  RESEARCH EXPORT
                </span>
              </h3>
              <p className="text-xs text-[var(--qp-text-muted)] font-sans mt-0.5">
                A4 print-ready PDF or standalone HTML report with your attribution stamp
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Stamped Preview Card */}
        <div className="bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-full bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] flex items-center justify-center font-bold font-sans text-sm shrink-0">
                {(participantInitials || 'CR').toUpperCase().slice(0, 3)}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--qp-text)] flex items-center gap-1.5 truncate">
                  <span className="truncate">{participantName || 'Verified Researcher'}</span>
                  <Award className="w-3.5 h-3.5 text-[#ff6a00] shrink-0" />
                </div>
                <div className="text-[11px] text-[var(--qp-text-muted)] font-sans font-medium truncate">
                  {competitionTag}
                </div>
                <div className="text-[10px] text-[var(--qp-text-dim)] font-sans truncate">
                  Deterministic Simulation · {symbol} · {timeframe}
                </div>
              </div>
            </div>

            <div className="text-right shrink-0">
              <span
                className={`text-[11px] font-sans font-bold px-2 py-1 rounded-lg border ${
                  computedGrade === 'A'
                    ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25'
                    : computedGrade === 'B'
                    ? 'text-[var(--qp-text)] bg-[var(--qp-surface)] border-[var(--qp-border)]'
                    : computedGrade === 'UNAVAILABLE'
                    ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/25'
                    : 'text-[var(--qp-text-muted)] bg-[var(--qp-surface)] border-[var(--qp-border)]'
                }`}
              >
                {computedGrade === 'UNAVAILABLE' ? 'NO RUN YET' : `Grade ${computedGrade} (${computedScore}/100)`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[var(--qp-text-dim)] pt-2 border-t border-[var(--qp-border)]">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>Includes watermark, metric table, equity SVG, and execution IR hash.</span>
          </div>
        </div>

        {/* Personalization Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[var(--qp-text)] mb-1">
              Initials (Stamped on Sheet)
            </label>
            <input
              type="text"
              maxLength={3}
              value={participantInitials}
              onChange={(e) => setParticipantInitials(e.target.value.toUpperCase())}
              placeholder="e.g. PR"
              className="w-full px-3 py-2 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-xs font-sans font-bold text-[var(--qp-text)] uppercase tracking-wider focus:outline-hidden focus:border-[var(--qp-border-hover)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--qp-text)] mb-1">
              Researcher / Trader Name
            </label>
            <input
              type="text"
              value={participantName}
              onChange={(e) => setParticipantName(e.target.value)}
              placeholder="e.g. Quant Researcher"
              className="w-full px-3 py-2 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-xs text-[var(--qp-text)] focus:outline-hidden focus:border-[var(--qp-border-hover)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--qp-text)] mb-1">
              Account Contact (Stamped on Sheet)
            </label>
            <input
              type="text"
              value={userEmail || userPhone}
              onChange={(e) => {
                if (e.target.value.includes('@')) {
                  setUserEmail(e.target.value);
                } else {
                  setUserPhone(e.target.value);
                }
              }}
              placeholder="e.g. trader@crucible.quant"
              className="w-full px-3 py-2 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-xs font-sans text-[var(--qp-text)] focus:outline-hidden focus:border-[var(--qp-border-hover)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--qp-text)] mb-1">
              Report Label / Desk Tag
            </label>
            <input
              type="text"
              value={competitionTag}
              onChange={(e) => setCompetitionTag(e.target.value)}
              placeholder="e.g. Crucible Research Report"
              className="w-full px-3 py-2 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-xs text-[var(--qp-text)] focus:outline-hidden focus:border-[var(--qp-border-hover)]"
            />
          </div>
        </div>

        {/* Audit Hash Strip */}
        <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[10px] font-sans text-[var(--qp-text-dim)]">
          <span>Crucible Research Export</span>
          <span className="text-[var(--qp-text-muted)] font-semibold truncate max-w-[220px]">
            IR: {auditHash}
          </span>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isDownloading}
            className="w-full py-2.5 px-4 rounded-lg font-semibold font-sans text-xs transition-colors flex items-center justify-center gap-2 bg-[#ff6a00] hover:bg-[#e55f00] text-white cursor-pointer disabled:opacity-50"
          >
            <FileDown className="w-4 h-4" />
            <span>{isDownloading ? 'Opening PDF Print Engine...' : 'Download Research Tearsheet (PDF)'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="flex-1 py-2 px-3 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] text-xs font-medium transition cursor-pointer flex items-center justify-center gap-1.5"
            >
              <FileCode className="w-3.5 h-3.5 text-[#ff6a00]" />
              <span>Download HTML Report</span>
            </button>

            <button
              type="button"
              onClick={handleCopyHash}
              className="py-2 px-3 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] text-xs font-sans transition cursor-pointer flex items-center gap-1.5"
              title="Copy execution IR hash"
            >
              {copiedHash ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />}
              <span>{copiedHash ? 'Copied' : 'Copy IR Hash'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default TearsheetDownloadModal;
