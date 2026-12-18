'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  TrendingUp,
  TrendingDown,
  BarChart3,
  Activity,
  ShieldCheck,
  Search,
  Layers,
  Cpu,
  FileSpreadsheet,
  FileCode,
  FileDown,
  AlertTriangle,
  LineChart as LineChartIcon,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Rocket,
  Calendar,
} from 'lucide-react';
import ExecutionFrictionSection from './ExecutionFrictionSection';
import { MarketMicrostructureCard } from './MarketMicrostructureCard';
import { FurnaceMarketType } from '@/components/builder/FurnaceMarketBar';
import WhiteBoxPanel from '@/components/strategy/WhiteBoxPanel';
import { getBenchmarkDailyMap } from '@/lib/benchmark-daily-data';
import IVPercentilePanel from '@/components/builder/IVPercentilePanel';
import InstitutionalTearsheet from '@/components/dashboard/InstitutionalTearsheet';
import TearsheetDownloadModal from './TearsheetDownloadModal';
import { useAuth } from '@/components/providers/AuthProvider';
import type { BacktestResults } from '@/context/AppContext';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import { computeMonteCarloSimulation, computeRegimeAnalysis } from '@/lib/analytics';
import { computeExtendedQuantMetrics } from '@/lib/execution/quant-metrics';

export interface Trade {
  id: string;
  type: 'LONG' | 'SHORT';
  entryDate: string;
  exitDate: string;
  entryPrice: number;
  exitPrice: number;
  qty: number;
  pnl: number;
  returnPct: number;
}

export interface TradeItem {
  id?: string | number;
  entry_time?: string;
  exit_time?: string;
  entryTime?: string;
  exitTime?: string;
  entry_date?: string;
  exit_date?: string;
  entryDate?: string;
  exitDate?: string;
  side?: 'BUY' | 'SELL' | 'LONG' | 'SHORT';
  type?: 'LONG' | 'SHORT' | string;
  symbol?: string;
  contract?: string;
  qty?: number;
  entry_price?: number;
  exit_price?: number;
  entryPrice?: number;
  exitPrice?: number;
  price?: number;
  pnl?: number;
  pnl_pct?: number;
  returnPct?: number;
  duration?: string;
  exit_reason?: string;
  exitReason?: string;
  data_source?: string;
  holdingBars?: number;
  holding_bars?: number;
  holdingDays?: number;
  holding_days?: number;
  fees?: number;
  cost_fees?: number;
}

export interface MonteCarloConePoint {
  tradeIndex: number;
  p5: number;
  median: number;
  p95: number;
  [key: string]: any;
}

export interface MonteCarloData {
  riskOfRuin?: number;
  p5MaxDrawdown?: number;
  p50MaxDrawdown?: number;
  p95MaxDrawdown?: number;
  p5_return_pct?: number;
  median_return_pct?: number;
  p95_return_pct?: number;
  simulationCones?: MonteCarloConePoint[];
  samplePathKeys?: string[];
  labels?: {
    p5: string;
    median: string;
    p95: string;
  };
}

export interface RegimeAnalysisItem {
  regime: 'BULL_TREND' | 'BEAR_TREND' | 'SIDEWAYS_CHOP' | string;
  tradeCount: number;
  netPnl: number;
  winRate: number;
}

export interface MonthlyReturnEntry {
  year: number;
  month: string;
  return_pct: number;
}

export interface TearsheetDataPayload {
  data_provenance?: string;
  strategy_name?: string;
  strategyName?: string;
  symbol?: string;
  timeframe?: string;
  period?: string;
  selectedPeriod?: string;
  total_return_pct?: number;
  cagr?: number | string;
  sharpe_ratio?: number;
  sortino_ratio?: number;
  max_drawdown_pct?: number;
  win_rate_pct?: number;
  profit_factor?: number;
  total_trades?: number;
  avg_trade_duration?: string;
  monthly_heatmap_matrix?: MonthlyReturnEntry[];
  monthlyReturns?: MonthlyReturnEntry[];
  metrics?: {
    sharpeRatio?: number;
    sharpe_ratio?: number;
    cagr?: number;
    annualized_return?: number;
    totalReturn?: number;
    total_return_pct?: number;
    maxDrawdown?: number;
    max_drawdown_pct?: number;
    winRate?: number;
    win_rate_pct?: number;
    totalTrades?: number;
    total_trades?: number;
    profitFactor?: number;
    profit_factor?: number;
    sortinoRatio?: number;
    sortino_ratio?: number;
    sortino?: number;
    calmarRatio?: number;
    calmar_ratio?: number;
    calmar?: number;
    max_dd_duration_trades?: number;
    avg_trade_return_pct?: number;
    std_trade_return_pct?: number;
    initialCapital?: number;
    finalEquity?: number;
    sebiAlgoId?: string;
    alphaVsNifty50?: number;
    alphaVsNifty500?: number;
    alphaVsBenchmark?: number;
    nifty50Return?: number;
    nifty500Return?: number;
    benchmarkReturn?: number;
    benchmarkLabel?: string;
    benchmark_beta?: number | null;
    benchmark_alpha_pct?: number | null;
  };
  benchmarks?: {
    nifty50?: Array<{ time?: string; date?: string; value: number }>;
    nifty500?: Array<{ time?: string; date?: string; value: number }>;
    assetBenchmark?: Array<{ time?: string; date?: string; value: number; name?: string }>;
    benchmarkLabel?: string;
    nifty50_return_pct?: number;
    nifty500_return_pct?: number;
    benchmark_return_pct?: number;
    alpha_vs_nifty50?: number;
    alpha_vs_nifty500?: number;
    alpha_vs_benchmark?: number;
  };
  equity_curve?: Array<{
    time?: string;
    date?: string;
    value?: number;
    equity?: number;
    highWaterMark?: number;
    nifty50?: number;
    nifty500?: number;
    benchmark?: number;
    benchmarkLabel?: string;
  }>;
  equityCurve?: Array<{
    time?: string;
    date?: string;
    value?: number;
    equity?: number;
    highWaterMark?: number;
    nifty50?: number;
    nifty500?: number;
    benchmark?: number;
    benchmarkLabel?: string;
  }>;
  drawdownCurve?: Array<{ time?: string; date?: string; value?: number; drawdown?: number; drawdown_pct?: number }>;
  underwater_curve?: Array<{ time?: string; date?: string; value?: number; drawdown_pct?: number }>;
  drawdown_profile?: Array<{ time?: string; date?: string; value?: number; drawdown_pct?: number }>;
  monteCarlo?: MonteCarloData | null;
  monte_carlo?: MonteCarloData | null;
  regimes?: RegimeAnalysisItem[] | null;
  trades?: TradeItem[];
  trade_log?: TradeItem[];
  trade_logs?: TradeItem[];
  sebi_algo_id?: string;
  quantstats_metrics?: {
    sortino_ratio?: number;
    sortino?: number;
    calmar_ratio?: number;
    calmar?: number;
    omega_ratio?: number;
    tail_ratio?: number;
    gain_pain_ratio?: number;
    cvar_95?: number;
    var_95?: number;
    skew?: number;
    kurtosis?: number;
    max_dd_duration_trades?: number;
    avg_trade_return_pct?: number;
    std_trade_return_pct?: number;
  };
  investor_metrics?: Record<string, any>;
  regime_warnings?: string[];
}

export type AnalyticsTier = 'all' | 'standard' | 'pro' | 'institutional';
type TearsheetSectionTab = 'overview' | 'trades' | 'risk';

export interface AnalyticsTearsheetViewProps {
  tearsheetData?: TearsheetDataPayload | null;
  loading?: boolean;
  className?: string;
  selectedPeriod?: '3mo' | '1y' | '3y' | '5y' | '10y';
  onPeriodChange?: (period: '3mo' | '1y' | '3y' | '5y' | '10y') => void;
  isRecomputing?: boolean;
  isPro?: boolean;
  isInstitutional?: boolean;
  onUpgradeClick?: () => void;
  activeTier?: AnalyticsTier;
  onTierChange?: (tier: AnalyticsTier) => void;
  hideTierSwitcher?: boolean;
  initialProSubTab?: 'monte_carlo' | 'regimes' | 'whitebox' | 'options';
  strategyConfig?: any;
  generatedCode?: string;
  onStrikeSelected?: (strike: number, side: 'CE' | 'PE') => void;
  marketSegment?: FurnaceMarketType;
  onViewInChart?: () => void;
  onDeployPaper?: () => void;
}

const DEFAULT_EQUITY_CURVE: Array<{
  time?: string;
  date?: string;
  value?: number;
  equity?: number;
  nifty50?: number;
  nifty500?: number;
  benchmark?: number;
  benchmarkLabel?: string;
}> = [];

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const finiteNumber = (value: unknown): number | null => {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const formatMetric = (value: unknown, decimals = 2, suffix = '', signed = false, locale = 'en-IN'): string => {
  const number = finiteNumber(value);
  return number === null
    ? 'N/A'
    : `${signed && number > 0 ? '+' : ''}${number.toLocaleString(locale, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}${suffix}`;
};

const METRIC_FONT = "var(--font-inter), Inter, sans-serif";

const panelClass =
  'min-w-0 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-4 sm:p-5';

const tooltipStyle: React.CSSProperties = {
  backgroundColor: 'var(--qp-surface)',
  border: '1px solid var(--qp-border)',
  borderRadius: '8px',
  color: 'var(--qp-text)',
  boxShadow: '0 4px 20px -4px rgba(0, 0, 0, 0.14)',
  fontFamily: METRIC_FONT,
  fontVariantNumeric: 'tabular-nums',
  fontSize: 11,
};

const axisTick = {
  fontFamily: METRIC_FONT,
  fontVariantNumeric: 'tabular-nums',
  fill: 'var(--qp-text-muted)',
};

const safeString = (val: any, fallback: string = ''): string => {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'object') {
    try {
      return JSON.stringify(val);
    } catch {
      return fallback;
    }
  }
  return String(val);
};

function parseMonthIndex(rawMonth: string | number): number | null {
  if (typeof rawMonth === 'number' && rawMonth >= 1 && rawMonth <= 12) return rawMonth - 1;
  const s = String(rawMonth).trim();
  if (/^\d{1,2}$/.test(s)) {
    const n = parseInt(s, 10);
    if (n >= 1 && n <= 12) return n - 1;
  }
  const idx = MONTH_LABELS.findIndex((m) => s.toLowerCase().startsWith(m.toLowerCase()));
  return idx >= 0 ? idx : null;
}

export function AnalyticsTearsheetView({
  tearsheetData,
  loading = false,
  className = '',
  selectedPeriod = '3mo',
  onPeriodChange,
  isRecomputing = false,
  isPro = false,
  isInstitutional = false,
  onUpgradeClick: _onUpgradeClick,
  activeTier = 'standard',
  onTierChange,
  hideTierSwitcher = false,
  initialProSubTab,
  strategyConfig,
  generatedCode,
  onStrikeSelected,
  marketSegment,
  onViewInChart,
  onDeployPaper,
}: AnalyticsTearsheetViewProps) {
  const [activeSection, setActiveSection] = useState<TearsheetSectionTab>(
    activeTier === 'pro' || activeTier === 'institutional' ? 'risk' : 'overview'
  );
  const [proSubTab, setProSubTab] = useState<'monte_carlo' | 'regimes' | 'whitebox' | 'options'>(
    initialProSubTab || 'monte_carlo'
  );
  const [equityScale, setEquityScale] = useState<'linear' | 'log'>('linear');
  const [searchTerm, setSearchTerm] = useState('');
  const [tradeFilter, setTradeFilter] = useState<'ALL' | 'WINNERS' | 'LOSERS'>('ALL');
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [showAllMobileKpis, setShowAllMobileKpis] = useState(false);

  // Cumulative Equity Path Reference Line Toggles
  const [showPortfolioEquity, setShowPortfolioEquity] = useState(true);
  const [showNifty50, setShowNifty50] = useState(true);
  const [showNifty500, setShowNifty500] = useState(true);
  const [showBenchmark, setShowBenchmark] = useState(true);
  const [showHighWaterMark, setShowHighWaterMark] = useState(false);

  const { user, tier } = useAuth();
  const effectiveIsInstitutional = true;
  const userName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Crucible Researcher';
  const userContact = user?.email || user?.phone || user?.user_metadata?.phone || 'trader@crucible.quant';

  useEffect(() => {
    if (initialProSubTab) {
      setProSubTab(initialProSubTab);
      setActiveSection('risk');
    }
  }, [initialProSubTab]);

  useEffect(() => {
    if (activeTier === 'pro' || activeTier === 'institutional') {
      setActiveSection('risk');
    } else if (activeTier === 'standard') {
      setActiveSection('overview');
    }
  }, [activeTier]);

  const handleSectionChange = (section: TearsheetSectionTab) => {
    setActiveSection(section);
    if (section === 'overview') {
      onTierChange?.('standard');
    } else if (section === 'risk') {
      onTierChange?.(effectiveIsInstitutional ? 'institutional' : 'pro');
    }
  };

  const data = tearsheetData || {};

  const tradeList: TradeItem[] = useMemo(() => {
    if (Array.isArray(data.trades) && data.trades.length > 0) return data.trades;
    if (Array.isArray(data.trade_logs) && data.trade_logs.length > 0) return data.trade_logs;
    if (Array.isArray(data.trade_log) && data.trade_log.length > 0) return data.trade_log;
    return [];
  }, [data.trades, data.trade_logs, data.trade_log]);

  const metrics = data.metrics || {};

  const strategyName = safeString(data.strategyName || data.strategy_name, 'Quantitative Strategy');

  // Derive Effective Market (Indian Cash Equities vs US Equities / ETFs)
  const effectiveMarket: FurnaceMarketType = useMemo(() => {
    if (marketSegment && (marketSegment === 'us_equities' || marketSegment === 'etfs' || marketSegment === 'stocks')) {
      return marketSegment;
    }
    const sym = String(data.symbol || strategyConfig?.symbol || '').toUpperCase();
    const isUsSym = ['SPY', 'QQQ', 'NVDA', 'AAPL', 'TSLA', 'MSFT', 'AMZN', 'META', 'GOOGL', 'GLD', 'USO', 'UNG', 'TLT', 'IWM'].includes(
      sym
    );
    if (isUsSym) {
      return ['GLD', 'USO', 'UNG', 'TLT', 'IWM'].includes(sym) ? 'etfs' : 'us_equities';
    }
    return 'stocks';
  }, [marketSegment, data.symbol, strategyConfig]);

  const isUsMarket = effectiveMarket === 'us_equities' || effectiveMarket === 'etfs';
  const locale = isUsMarket ? 'en-US' : 'en-IN';
  const defaultFallbackSym = isUsMarket ? 'SPY' : 'NIFTYBEES';
  const rawSymbol = safeString(data.symbol || strategyConfig?.symbol, defaultFallbackSym);
  const symbol =
    isUsMarket &&
    (rawSymbol === 'NIFTY50' ||
      rawSymbol.startsWith('NIFTY') ||
      rawSymbol.startsWith('BANKNIFTY') ||
      rawSymbol.includes('NIFTY') ||
      rawSymbol.includes('BANKNIFTY') ||
      rawSymbol.includes('SENSEX') ||
      rawSymbol.includes('RELIANCE') ||
      rawSymbol.includes('HDFC') ||
      rawSymbol.includes('TCS'))
      ? 'SPY'
      : rawSymbol;
  const timeframe = safeString(
    typeof data.timeframe === 'object' && data.timeframe !== null
      ? (data.timeframe as any).candle_interval || (data.timeframe as any).base_timeframe
      : data.timeframe,
    '15m'
  );

  const currencySymbol = isUsMarket ? '$' : '₹';

  const formatMoney = (value: unknown): string => {
    const number = finiteNumber(value);
    if (number === null) return 'N/A';
    const sign = number < 0 ? '-' : '';
    return `${sign}${currencySymbol}${formatMetric(Math.abs(number), 2, '', false, locale)}`;
  };

  const hasIntradayTimestamps = tradeList.some((t: any) => {
    const s = String(t.entry_time || t.entryTime || t.entryDate || t.entry_date || '');
    return s.includes(':');
  });
  const entryColLabel = hasIntradayTimestamps ? 'Entry Time' : 'Entry Date';
  const exitColLabel = hasIntradayTimestamps ? 'Exit Time' : 'Exit Date';

  const normSelectedPeriod = useMemo((): '3mo' | '1y' | '3y' | '5y' | '10y' => {
    const p = String(selectedPeriod || data?.period || data?.selectedPeriod || '3mo').toLowerCase();
    if (p.includes('10y') || p.includes('10 year')) return '10y';
    if (p.includes('5y') || p.includes('5 year')) return '5y';
    if (p.includes('3y') || p.includes('3 year')) return '3y';
    if (p.includes('1y') || p.includes('1 year')) return '1y';
    return '3mo';
  }, [selectedPeriod, data?.period, data?.selectedPeriod]);

  const getPointTs = (pt: any): number => {
    if (!pt) return NaN;
    const raw = pt.date ?? pt.time ?? pt.timestamp;
    if (raw == null) return NaN;
    if (typeof raw === 'number') {
      return raw < 20000000000 ? raw * 1000 : raw;
    }
    const s = String(raw).trim();
    if (!s) return NaN;
    if (/^\d{10,13}$/.test(s)) {
      const n = Number(s);
      return n < 20000000000 ? n * 1000 : n;
    }
    const direct = new Date(s).getTime();
    if (!isNaN(direct)) return direct;
    const match = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (match) {
      return new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10)).getTime();
    }
    return NaN;
  };

  // Core Metrics
  const totalReturnVal = finiteNumber(metrics.totalReturn ?? metrics.total_return_pct ?? data.total_return_pct);
  const isSubYear = normSelectedPeriod === '3mo';
  const cagrVal = finiteNumber(metrics.cagr ?? metrics.annualized_return ?? data.cagr);
  const showCagr = !isSubYear && cagrVal !== null;

  const sharpeVal = finiteNumber(metrics.sharpeRatio ?? metrics.sharpe_ratio ?? data.sharpe_ratio);
  const rawMaxDrawdown = finiteNumber(metrics.maxDrawdown ?? metrics.max_drawdown_pct ?? data.max_drawdown_pct);
  const maxDrawdownVal = rawMaxDrawdown === null ? null : Math.abs(rawMaxDrawdown);
  const winRateVal = finiteNumber(metrics.winRate ?? metrics.win_rate_pct ?? data.win_rate_pct);
  const totalTradesVal = finiteNumber(
    metrics.totalTrades ?? metrics.total_trades ?? data.total_trades ?? (tradeList.length ? tradeList.length : undefined)
  );
  const profitFactorVal = finiteNumber(metrics.profitFactor ?? metrics.profit_factor ?? data.profit_factor);

  const qsMetrics = data.quantstats_metrics || {};
  const sortinoVal = finiteNumber(
    metrics.sortinoRatio ?? metrics.sortino_ratio ?? metrics.sortino ?? qsMetrics.sortino_ratio ?? qsMetrics.sortino ?? data.sortino_ratio
  );
  const calmarVal = finiteNumber(
    metrics.calmarRatio ??
      metrics.calmar_ratio ??
      metrics.calmar ??
      qsMetrics.calmar_ratio ??
      qsMetrics.calmar ??
      (data as any)?.calmar_ratio ??
      (maxDrawdownVal && maxDrawdownVal > 0 && cagrVal !== null ? cagrVal / maxDrawdownVal : null)
  );

  const isBacktested = totalTradesVal !== null && totalTradesVal > 0;
  const initialCap = finiteNumber(metrics.initialCapital) ?? 100000;

  const kpiCards = useMemo(() => {
    return [
      { label: 'Total Return', detail: 'Actual P&L', value: totalReturnVal, suffix: '%', signed: true },
      { label: 'CAGR', detail: isSubYear ? 'Sub-1Y (Use 1Y+)' : 'Annual return', value: showCagr ? cagrVal : null, suffix: '%', signed: true },
      { label: 'Sharpe', detail: 'Per unit risk', value: sharpeVal },
      { label: 'Sortino', detail: 'Downside risk', value: sortinoVal },
      { label: 'Calmar', detail: 'CAGR / Max DD', value: calmarVal },
      { label: 'Max DD', detail: 'Peak-to-trough', value: maxDrawdownVal, suffix: '%', loss: true },
      { label: 'Win Rate', detail: 'Profitable fills', value: winRateVal, suffix: '%' },
      { label: 'Profit Factor', detail: 'Wins / losses', value: profitFactorVal },
      { label: 'Trades', detail: 'Closed orders', value: totalTradesVal, isInt: true },
    ];
  }, [totalReturnVal, isSubYear, showCagr, cagrVal, sharpeVal, sortinoVal, calmarVal, maxDrawdownVal, winRateVal, profitFactorVal, totalTradesVal]);

  const rawEquity =
    Array.isArray(data.equityCurve) && data.equityCurve.length > 0
      ? data.equityCurve
      : Array.isArray(data.equity_curve) && data.equity_curve.length > 0
      ? data.equity_curve
      : DEFAULT_EQUITY_CURVE;

  const rawDrawdown =
    Array.isArray(data.drawdownCurve) && data.drawdownCurve.length > 0
      ? data.drawdownCurve
      : Array.isArray(data.drawdown_profile) && data.drawdown_profile.length > 0
      ? data.drawdown_profile
      : Array.isArray(data.underwater_curve) && data.underwater_curve.length > 0
      ? data.underwater_curve
      : [];

  const scopeSeriesByPeriod = <T,>(series: T[]): T[] => {
    if (!series || series.length === 0) return [];
    if (normSelectedPeriod === '10y') return series;

    const lastItem = series[series.length - 1];
    const lastTs = getPointTs(lastItem);
    const lookbackDays =
      normSelectedPeriod === '3mo' ? 90 : normSelectedPeriod === '1y' ? 365 : normSelectedPeriod === '3y' ? 1095 : 1825;

    if (isNaN(lastTs)) {
      const pointsToKeep =
        normSelectedPeriod === '3mo' ? 64 : normSelectedPeriod === '1y' ? 252 : normSelectedPeriod === '3y' ? 756 : 1260;
      return series.slice(-Math.min(series.length, pointsToKeep));
    }

    const cutoffTs = lastTs - lookbackDays * 24 * 60 * 60 * 1000;
    const filtered = series.filter((pt: any) => {
      const t = getPointTs(pt);
      return !isNaN(t) && t >= cutoffTs;
    });

    if (filtered.length >= 2) return filtered;
    const pointsToKeep =
      normSelectedPeriod === '3mo' ? 64 : normSelectedPeriod === '1y' ? 252 : normSelectedPeriod === '3y' ? 756 : 1260;
    return series.slice(-Math.min(series.length, pointsToKeep));
  };

  const scopedEquity = useMemo(() => scopeSeriesByPeriod(rawEquity), [rawEquity, normSelectedPeriod]);
  const scopedDrawdown = useMemo(() => scopeSeriesByPeriod(rawDrawdown), [rawDrawdown, normSelectedPeriod]);

  const filteredTrades = useMemo(() => {
    return tradeList.filter((trade) => {
      const matchSearch =
        !searchTerm ||
        (trade.id && String(trade.id).toLowerCase().includes(searchTerm.toLowerCase())) ||
        (trade.symbol && String(trade.symbol).toLowerCase().includes(searchTerm.toLowerCase())) ||
        (trade.side && String(trade.side).toLowerCase().includes(searchTerm.toLowerCase())) ||
        (trade.type && String(trade.type).toLowerCase().includes(searchTerm.toLowerCase())) ||
        (trade.exit_reason && String(trade.exit_reason).toLowerCase().includes(searchTerm.toLowerCase()));

      const pnl = finiteNumber(trade.pnl);
      const matchFilter =
        tradeFilter === 'ALL' ||
        (tradeFilter === 'WINNERS' && pnl !== null && pnl > 0) ||
        (tradeFilter === 'LOSERS' && pnl !== null && pnl < 0);

      return matchSearch && matchFilter;
    });
  }, [tradeList, searchTerm, tradeFilter]);

  const benchmarksData = useMemo(() => data.benchmarks || null, [data.benchmarks]);

  const equityChartData = useMemo(() => {
    let peak: number | null = null;
    const cap = finiteNumber(metrics.initialCapital ?? (scopedEquity[0] as any)?.equity ?? (scopedEquity[0] as any)?.value ?? 100000) || 100000;

    const n50Map = new Map<string, number>();
    const n500Map = new Map<string, number>();
    const assetBenchMap = new Map<string, number>();

    if (benchmarksData?.nifty50 && benchmarksData.nifty50.length > 0) {
      benchmarksData.nifty50.forEach((pt: any) => {
        const k = String(pt.date || pt.time || '').slice(0, 10);
        if (k) n50Map.set(k, Number(pt.value));
      });
    } else {
      getBenchmarkDailyMap('NIFTY50').forEach((val, k) => n50Map.set(k, val));
    }

    if (benchmarksData?.nifty500 && benchmarksData.nifty500.length > 0) {
      benchmarksData.nifty500.forEach((pt: any) => {
        const k = String(pt.date || pt.time || '').slice(0, 10);
        if (k) n500Map.set(k, Number(pt.value));
      });
    } else {
      getBenchmarkDailyMap('NIFTY500').forEach((val, k) => n500Map.set(k, val));
    }

    if (benchmarksData?.assetBenchmark && benchmarksData.assetBenchmark.length > 0) {
      benchmarksData.assetBenchmark.forEach((pt: any) => {
        const k = String(pt.date || pt.time || '').slice(0, 10);
        if (k) assetBenchMap.set(k, Number(pt.value));
      });
    } else if (effectiveMarket === 'us_equities' || effectiveMarket === 'etfs') {
      getBenchmarkDailyMap('SPY').forEach((val, k) => assetBenchMap.set(k, val));
    }

    let startN50 = 19736.1;
    let startN500 = 17415.36;
    let startAsset = effectiveMarket === 'us_equities' || effectiveMarket === 'etfs' ? 540.0 : 100;

    for (const d of scopedEquity) {
      const k = String(d.date || d.time || '').slice(0, 10);
      if (k && n50Map.has(k)) {
        startN50 = n50Map.get(k)!;
        break;
      }
    }
    for (const d of scopedEquity) {
      const k = String(d.date || d.time || '').slice(0, 10);
      if (k && n500Map.has(k)) {
        startN500 = n500Map.get(k)!;
        break;
      }
    }
    for (const d of scopedEquity) {
      const k = String(d.date || d.time || '').slice(0, 10);
      if (k && assetBenchMap.has(k)) {
        startAsset = assetBenchMap.get(k)!;
        break;
      }
    }

    let lastN50 = startN50;
    let lastN500 = startN500;
    let lastAsset = startAsset;

    const firstScoped = scopedEquity[0];
    const baseEquity = finiteNumber(firstScoped?.equity ?? firstScoped?.value ?? cap) || cap;

    return scopedEquity.map((d: any, idx: number) => {
      const rawEq = finiteNumber(d.equity ?? d.value ?? d.close);
      const eq = rawEq !== null && baseEquity > 0 ? Math.round(cap * (rawEq / baseEquity) * 100) / 100 : null;

      if (eq !== null && (peak === null || eq > peak)) {
        peak = eq;
      }
      const rawDate = d.date || d.time || `T-${idx + 1}`;
      const dayKey = String(rawDate).slice(0, 10);

      if (n50Map.has(dayKey)) lastN50 = n50Map.get(dayKey)!;
      const n50 = Math.round(cap * (lastN50 / Math.max(1, startN50)) * 100) / 100;

      if (n500Map.has(dayKey)) lastN500 = n500Map.get(dayKey)!;
      const n500 = Math.round(cap * (lastN500 / Math.max(1, startN500)) * 100) / 100;

      if (assetBenchMap.has(dayKey)) lastAsset = assetBenchMap.get(dayKey)!;
      const assetBench = Math.round(cap * (lastAsset / Math.max(1, startAsset)) * 100) / 100;

      return {
        date: rawDate,
        equity: eq,
        highWaterMark: eq === null ? null : peak,
        nifty50: n50,
        nifty500: n500,
        benchmark: effectiveMarket === 'stocks' ? n50 : assetBench,
        benchmarkLabel:
          d.benchmarkLabel ||
          benchmarksData?.benchmarkLabel ||
          (effectiveMarket === 'us_equities' || effectiveMarket === 'etfs' ? 'S&P 500 (SPY)' : 'NIFTY 50'),
      };
    });
  }, [scopedEquity, benchmarksData, metrics.initialCapital, effectiveMarket]);

  const canUseLogScale = useMemo(() => {
    const vals = equityChartData.map((d) => d.equity).filter((v): v is number => v !== null);
    return vals.length > 0 && vals.every((v) => v > 0);
  }, [equityChartData]);

  const effectiveEquityScale = equityScale === 'log' && canUseLogScale ? 'log' : 'linear';

  const benchmarkStats = useMemo(() => {
    if (equityChartData.length === 0) return null;
    const firstPt = equityChartData[0];
    const lastPt = equityChartData[equityChartData.length - 1];

    const initCap = finiteNumber(firstPt.equity) || 100000;
    const finalCap = finiteNumber(lastPt.equity) || initCap;
    const portRet = Math.round(((finalCap - initCap) / initCap) * 10000) / 100;

    let n50Ret: number | null = null;
    let n500Ret: number | null = null;
    let assetBenchRet: number | null = null;

    if (firstPt.nifty50 != null && lastPt.nifty50 != null && firstPt.nifty50 > 0) {
      n50Ret = Math.round(((lastPt.nifty50 - firstPt.nifty50) / firstPt.nifty50) * 10000) / 100;
    }
    if (firstPt.nifty500 != null && lastPt.nifty500 != null && firstPt.nifty500 > 0) {
      n500Ret = Math.round(((lastPt.nifty500 - firstPt.nifty500) / firstPt.nifty500) * 10000) / 100;
    }
    if (firstPt.benchmark != null && lastPt.benchmark != null && firstPt.benchmark > 0) {
      assetBenchRet = Math.round(((lastPt.benchmark - firstPt.benchmark) / firstPt.benchmark) * 10000) / 100;
    }

    return {
      portfolioReturn: portRet,
      nifty50Return: n50Ret,
      nifty500Return: n500Ret,
      benchmarkReturn: assetBenchRet,
      alphaVsNifty50: n50Ret !== null ? Math.round((portRet - n50Ret) * 100) / 100 : null,
      alphaVsNifty500: n500Ret !== null ? Math.round((portRet - n500Ret) * 100) / 100 : null,
      alphaVsBenchmark: assetBenchRet !== null ? Math.round((portRet - assetBenchRet) * 100) / 100 : null,
      benchmarkLabel:
        lastPt.benchmarkLabel ||
        (effectiveMarket === 'us_equities' || effectiveMarket === 'etfs' ? 'S&P 500 (SPY)' : 'NIFTY 50'),
    };
  }, [equityChartData, effectiveMarket]);

  const drawdownChartData = useMemo(() => {
    if (scopedDrawdown && scopedDrawdown.length > 0) {
      return scopedDrawdown.map((d: any, idx: number) => ({
        date: d.date || d.time || `T-${idx + 1}`,
        drawdown: finiteNumber(d.drawdown ?? d.drawdown_pct ?? d.value),
      }));
    }
    return equityChartData.map((d: any) => {
      const eq = d.equity;
      const hwm = d.highWaterMark;
      let dd = 0;
      if (eq != null && hwm != null && hwm > 0) {
        dd = Math.round(((eq - hwm) / hwm) * 10000) / 100;
      }
      return {
        date: d.date,
        drawdown: dd,
      };
    });
  }, [scopedDrawdown, equityChartData]);

  // Monthly Returns Matrix / Heatmap (Year x Month + YTD)
  const monthlyHeatmapRows = useMemo(() => {
    const yearMap = new Map<number, (number | null)[]>();

    const ensureYear = (y: number) => {
      if (!yearMap.has(y)) {
        yearMap.set(y, Array(12).fill(null));
      }
      return yearMap.get(y)!;
    };

    const providedMatrix = data.monthly_heatmap_matrix || data.monthlyReturns;
    if (Array.isArray(providedMatrix) && providedMatrix.length > 0) {
      providedMatrix.forEach((entry) => {
        const yr = Number(entry?.year);
        const mIdx = parseMonthIndex(entry?.month);
        const ret = finiteNumber(entry?.return_pct);
        if (Number.isFinite(yr) && mIdx !== null && ret !== null) {
          ensureYear(yr)[mIdx] = ret;
        }
      });
    } else if (rawEquity && rawEquity.length >= 2) {
      const monthBuckets = new Map<string, { year: number; month: number; first: number; last: number }>();
      for (const pt of rawEquity) {
        const ts = getPointTs(pt);
        const val = finiteNumber(pt.equity ?? pt.value);
        if (isNaN(ts) || val === null || val <= 0) continue;
        const d = new Date(ts);
        const y = d.getFullYear();
        const m = d.getMonth();
        const key = `${y}-${String(m).padStart(2, '0')}`;
        const existing = monthBuckets.get(key);
        if (!existing) {
          monthBuckets.set(key, { year: y, month: m, first: val, last: val });
        } else {
          existing.last = val;
        }
      }
      const sortedKeys = Array.from(monthBuckets.keys()).sort();
      let prevEndEquity: number | null = null;
      for (const key of sortedKeys) {
        const b = monthBuckets.get(key)!;
        const base = prevEndEquity ?? b.first;
        if (base > 0) {
          const pct = ((b.last - base) / base) * 100;
          ensureYear(b.year)[b.month] = Math.round(pct * 100) / 100;
        }
        prevEndEquity = b.last;
      }
    } else if (tradeList.length > 0) {
      const monthPnl = new Map<string, { year: number; month: number; pnl: number }>();
      for (const t of tradeList) {
        const rawDate = t.exit_time || t.exitTime || t.exitDate || t.exit_date || t.entry_time || t.entryDate;
        const ts = getPointTs({ date: rawDate });
        const pnl = finiteNumber(t.pnl);
        if (isNaN(ts) || pnl === null) continue;
        const d = new Date(ts);
        const y = d.getFullYear();
        const m = d.getMonth();
        const key = `${y}-${String(m).padStart(2, '0')}`;
        const existing = monthPnl.get(key);
        if (!existing) {
          monthPnl.set(key, { year: y, month: m, pnl });
        } else {
          existing.pnl += pnl;
        }
      }
      for (const b of monthPnl.values()) {
        if (initialCap > 0) {
          ensureYear(b.year)[b.month] = Math.round((b.pnl / initialCap) * 10000) / 100;
        }
      }
    }

    const years = Array.from(yearMap.keys()).sort((a, b) => b - a);
    return years.map((year) => {
      const months = yearMap.get(year)!;
      const populated = months.filter((v): v is number => v !== null);
      let ytd: number | null = null;
      if (populated.length > 0) {
        const compounded = populated.reduce((acc, r) => acc * (1 + r / 100), 1) - 1;
        ytd = Math.round(compounded * 10000) / 100;
      }
      return { year, months, ytd };
    });
  }, [data.monthly_heatmap_matrix, data.monthlyReturns, rawEquity, tradeList, initialCap]);

  const formatXAxisDate = (val: any) => {
    if (!val) return '';
    const ts = getPointTs({ date: val });
    if (isNaN(ts)) return String(val).slice(0, 10);
    const d = new Date(ts);
    const month = MONTH_LABELS[d.getMonth()];
    const day = d.getDate();
    const year = String(d.getFullYear()).slice(2);
    if (normSelectedPeriod === '3y' || normSelectedPeriod === '5y' || normSelectedPeriod === '10y') {
      return `${month} '${year}`;
    }
    return `${day} ${month}`;
  };

  // Monte Carlo Data Resolution (always unlocked, never paywall-stubbed)
  const monteCarloData: MonteCarloData = useMemo(() => {
    const backendMC = data.monteCarlo || data.monte_carlo;
    if (backendMC && Array.isArray(backendMC.simulationCones) && backendMC.simulationCones.length > 0) {
      return backendMC;
    }

    if (tradeList.length >= 2) {
      const cap = finiteNumber(metrics.initialCapital ?? 100000);
      if (cap !== null && cap > 0) return computeMonteCarloSimulation(tradeList, cap, 1000);
    }

    return {
      riskOfRuin: undefined,
      p5MaxDrawdown: undefined,
      p50MaxDrawdown: undefined,
      p95MaxDrawdown: undefined,
      simulationCones: [],
      samplePathKeys: [],
    };
  }, [data.monteCarlo, data.monte_carlo, tradeList, metrics.initialCapital]);

  // Market Regimes Data Resolution
  const regimesData: RegimeAnalysisItem[] = useMemo(() => {
    if (Array.isArray(data.regimes) && data.regimes.length > 0) {
      return data.regimes;
    }
    if (tradeList.length > 0) {
      return computeRegimeAnalysis(tradeList);
    }
    return [];
  }, [data.regimes, tradeList]);

  // Extended Quantitative Risk Metrics & Investor/Swing Analytics (real math only, zero fabrication)
  const clientQuantBundle = useMemo(() => {
    const eqPts = equityChartData
      .filter((pt: any) => pt.equity !== null && Number.isFinite(pt.equity))
      .map((pt: any) => ({
        date: String(pt.date || ''),
        equity: Number(pt.equity),
        benchmark: pt.benchmark !== null && Number.isFinite(pt.benchmark) ? Number(pt.benchmark) : undefined,
      }));
    if (eqPts.length < 2 && tradeList.length === 0) return null;
    const isIntradayTf = typeof timeframe === 'string' && /^(1m|5m|15m|30m|1h|60m)$/i.test(timeframe);
    const barsPerYear =
      timeframe === '1h' || timeframe === '60m'
        ? 252 * 6.5
        : timeframe === '15m'
        ? 252 * 26
        : timeframe === '5m'
        ? 252 * 78
        : isIntradayTf
        ? 252 * 6.5
        : 252;
    return computeExtendedQuantMetrics({
      equityCurve: eqPts,
      trades: tradeList.map((t: any) => ({
        pnl: Number(t.pnl ?? 0),
        pnlPct: finiteNumber(t.returnPct ?? t.pnl_pct ?? t.pnlPct) ?? undefined,
        returnPct: finiteNumber(t.returnPct ?? t.pnl_pct ?? t.pnlPct) ?? undefined,
        grossPnl: finiteNumber(t.grossPnl ?? t.gross_pnl) ?? undefined,
        fees: finiteNumber(t.cost_fees ?? t.fees) ?? undefined,
        entryDate: String(t.entryDate ?? t.entry_date ?? t.entry_time ?? ''),
        exitDate: String(t.exitDate ?? t.exit_date ?? t.exit_time ?? ''),
        holdingBars: finiteNumber(t.holdingBars ?? t.holding_bars) ?? undefined,
        holdingDays: finiteNumber(t.holdingDays ?? t.holding_days) ?? undefined,
      })),
      initialCapital: initialCap,
      cagrPct: cagrVal ?? totalReturnVal ?? 0,
      maxDrawdownPct: maxDrawdownVal ?? 0,
      barsPerYear,
    });
  }, [equityChartData, tradeList, initialCap, cagrVal, totalReturnVal, maxDrawdownVal, timeframe]);

  const resolvedQuantStats = useMemo(() => {
    const q = data.quantstats_metrics || {};
    const cq = clientQuantBundle?.quantstats_metrics;
    const hasData = totalTradesVal !== null && totalTradesVal > 0;
    if (!hasData) {
      return {
        sortino_ratio: null as number | null,
        calmar_ratio: null as number | null,
        omega_ratio: null as number | null,
        tail_ratio: null as number | null,
        gain_pain_ratio: null as number | null,
        cvar_95: null as number | null,
        var_95: null as number | null,
        max_dd_duration_trades: null as number | null,
        avg_trade_return_pct: null as number | null,
        skew: null as number | null,
        kurtosis: null as number | null,
      };
    }
    return {
      sortino_ratio: sortinoVal ?? finiteNumber(q.sortino_ratio ?? q.sortino) ?? cq?.sortino_ratio ?? null,
      calmar_ratio: calmarVal ?? finiteNumber(metrics.calmarRatio ?? metrics.calmar_ratio ?? q.calmar_ratio) ?? cq?.calmar_ratio ?? null,
      omega_ratio: finiteNumber(q.omega_ratio) ?? cq?.omega_ratio ?? null,
      tail_ratio: finiteNumber(q.tail_ratio) ?? cq?.tail_ratio ?? null,
      gain_pain_ratio: finiteNumber(q.gain_pain_ratio) ?? cq?.gain_pain_ratio ?? null,
      cvar_95: finiteNumber(q.cvar_95) ?? cq?.cvar_95 ?? null,
      var_95: finiteNumber(q.var_95) ?? cq?.var_95 ?? null,
      max_dd_duration_trades: finiteNumber(q.max_dd_duration_trades) ?? cq?.max_dd_duration_trades ?? null,
      avg_trade_return_pct: finiteNumber(metrics.avg_trade_return_pct ?? q.avg_trade_return_pct) ?? cq?.avg_trade_return_pct ?? null,
      skew: finiteNumber(q.skew) ?? cq?.skew ?? null,
      kurtosis: finiteNumber(q.kurtosis) ?? cq?.kurtosis ?? null,
    };
  }, [data.quantstats_metrics, clientQuantBundle, sortinoVal, calmarVal, metrics, totalTradesVal]);

  const resolvedInvestorStats = useMemo(() => {
    const inv = (data as any).investor_metrics || metrics || {};
    const ci = clientQuantBundle?.investor_metrics;
    const hasData = totalTradesVal !== null && totalTradesVal > 0;
    if (!hasData) {
      return {
        expectancy_usd: null as number | null,
        expectancy_pct: null as number | null,
        payoff_ratio: null as number | null,
        avg_win_pct: null as number | null,
        avg_loss_pct: null as number | null,
        exposure_pct: null as number | null,
        avg_holding_days: null as number | null,
        avg_holding_bars: null as number | null,
        avg_trade_duration: null as string | null,
        max_dd_duration_days: null as number | null,
        ulcer_index: null as number | null,
        benchmark_beta: null as number | null,
        benchmark_alpha_pct: null as number | null,
        information_ratio: null as number | null,
        tracking_error_pct: null as number | null,
        annualized_turnover_pct: null as number | null,
      };
    }
    return {
      expectancy_usd: finiteNumber(inv.expectancy_usd) ?? ci?.expectancy_usd ?? null,
      expectancy_pct: finiteNumber(inv.expectancy_pct) ?? ci?.expectancy_pct ?? null,
      payoff_ratio: finiteNumber(inv.payoff_ratio) ?? ci?.payoff_ratio ?? null,
      avg_win_pct: finiteNumber(inv.avg_win_pct) ?? ci?.avg_win_pct ?? null,
      avg_loss_pct: finiteNumber(inv.avg_loss_pct) ?? ci?.avg_loss_pct ?? null,
      exposure_pct: finiteNumber(inv.exposure_pct) ?? ci?.exposure_pct ?? null,
      avg_holding_days: finiteNumber(inv.avg_holding_days) ?? ci?.avg_holding_days ?? null,
      avg_holding_bars: finiteNumber(inv.avg_holding_bars) ?? ci?.avg_holding_bars ?? null,
      avg_trade_duration: (inv.avg_trade_duration as string | null) ?? ci?.avg_trade_duration ?? null,
      max_dd_duration_days: finiteNumber(inv.max_dd_duration_days) ?? ci?.max_dd_duration_days ?? null,
      ulcer_index: finiteNumber(inv.ulcer_index) ?? ci?.ulcer_index ?? null,
      benchmark_beta: finiteNumber(inv.benchmark_beta ?? inv.beta) ?? ci?.benchmark_beta ?? null,
      benchmark_alpha_pct: finiteNumber(inv.benchmark_alpha_pct ?? inv.alpha) ?? ci?.benchmark_alpha_pct ?? null,
      information_ratio: finiteNumber(inv.information_ratio) ?? ci?.information_ratio ?? null,
      tracking_error_pct: finiteNumber(inv.tracking_error_pct) ?? ci?.tracking_error_pct ?? null,
      annualized_turnover_pct: finiteNumber(inv.annualized_turnover_pct) ?? ci?.annualized_turnover_pct ?? null,
    };
  }, [data, metrics, clientQuantBundle, totalTradesVal]);

  // Plain-English Performance Verdict Banner (2-sentence diagnostic)
  const performanceVerdict = useMemo(() => {
    if (!isBacktested) {
      return {
        tone: 'neutral' as const,
        headline: 'Awaiting Backtest Simulation',
        body: 'No simulated trades have been executed for this strategy yet. Run a backtest to diagnose risk-adjusted edge, drawdown resilience, and statistical sample depth.',
      };
    }

    const sr = sharpeVal ?? 0;
    const dd = maxDrawdownVal ?? 0;
    const tr = totalTradesVal ?? tradeList.length;
    const wr = winRateVal ?? 0;
    const pf = profitFactorVal ?? 0;
    const ret = totalReturnVal ?? 0;
    const kurt = resolvedQuantStats.kurtosis;

    const edgePhrase =
      sr >= 1.75
        ? 'Strong risk-adjusted edge'
        : sr >= 1.0
        ? 'Solid risk-adjusted edge'
        : sr >= 0.4
        ? 'Modest positive edge'
        : 'Weak or negative risk-adjusted edge';

    const riskDetails = [
      sharpeVal !== null ? `Sharpe ${sharpeVal.toFixed(2)}` : null,
      sortinoVal !== null ? `Sortino ${sortinoVal.toFixed(2)}` : null,
    ]
      .filter(Boolean)
      .join(', ');

    const ddPhrase = maxDrawdownVal !== null ? `with -${dd.toFixed(1)}% max drawdown` : '';
    const samplePhrase =
      tr < 30
        ? `across a small sample of ${tr} trades (low statistical significance)`
        : `across ${tr} simulated trades`;

    const sentence1 = `${edgePhrase}${riskDetails ? ` (${riskDetails})` : ''} ${ddPhrase} ${samplePhrase}.`.replace(/\s+/g, ' ');

    const chopRegime = regimesData.find((r) => r.regime === 'SIDEWAYS_CHOP');
    let sentence2 = 'Controlled downside profile with balanced expectancy across sampled market conditions.';

    if (dd > 22) {
      sentence2 = `Elevated -${dd.toFixed(1)}% peak-to-trough drawdown warrants tighter position sizing or stop-loss calibration before paper allocation.`;
    } else if (chopRegime && chopRegime.tradeCount >= 5 && chopRegime.netPnl < 0) {
      sentence2 = `Watch win-rate sensitivity in choppy regimes (${chopRegime.winRate.toFixed(0)}% win rate across ${chopRegime.tradeCount} sideways trades).`;
    } else if (kurt !== null && kurt > 3.5) {
      sentence2 = `Watch ${kurt.toFixed(1)} tail kurtosis on overnight gap moves; consider hard per-trade risk caps.`;
    } else if (wr > 0 && wr < 45 && pf >= 1.2) {
      sentence2 = `Trend-following payoff relies on larger winners (${wr.toFixed(0)}% win rate, ${pf.toFixed(2)} PF); expect intermittent drawdown streaks in range-bound markets.`;
    } else if (ret < 0 || sr < 0.4) {
      sentence2 = 'Return does not adequately compensate for realized volatility; tighten entry confirmation or rebalance frequency.';
    }

    const tone =
      sr >= 1.0 && ret >= 0 ? ('positive' as const) : sr < 0.4 || ret < 0 ? ('negative' as const) : ('caution' as const);

    return {
      tone,
      headline: tone === 'positive' ? 'Favorable Risk-Adjusted Profile' : tone === 'negative' ? 'Needs Risk Calibration' : 'Moderate Expectancy Profile',
      body: `${sentence1} ${sentence2}`,
    };
  }, [
    isBacktested,
    sharpeVal,
    sortinoVal,
    maxDrawdownVal,
    totalTradesVal,
    tradeList.length,
    winRateVal,
    profitFactorVal,
    totalReturnVal,
    resolvedQuantStats.kurtosis,
    regimesData,
  ]);

  const auditHash = safeString(
    (data as any).evidence?.ir_hash || data.sebi_algo_id || (data.metrics as any)?.sebiAlgoId,
    'No retained execution hash'
  );

  const handleExportCSV = () => {
    const timestamp = new Date().toISOString();
    const tradeRows = filteredTrades.length > 0 ? filteredTrades : tradeList;
    if (tradeRows.length === 0) {
      return;
    }

    const metadataHeader = [
      '# ==============================================================================',
      '# CRUCIBLE - RESEARCH TRADE LEDGER',
      `# ACCOUNT NAME: ${userName}`,
      `# ACCOUNT CONTACT: ${userContact}`,
      `# EXPORT TIMESTAMP: ${timestamp}`,
      `# STRATEGY: ${strategyName} | SYMBOL: ${symbol} | TIMEFRAME: ${timeframe}`,
      `# AUDIT HASH: ${auditHash}`,
      '# ==============================================================================',
      '',
    ].join('\n');

    const headers = [
      'Entry Time',
      'Asset',
      'Side',
      'Qty',
      'Entry Price',
      'Exit Price',
      'Exit Time',
      'Exit Trigger',
      `Net PnL (${isUsMarket ? 'USD' : 'INR'})`,
      'Return %',
    ];
    const rows = tradeRows.map((t: any) => {
      const sym = t.symbol || t.contract || (symbol !== 'NIFTY500' ? symbol : 'NSE Stock');
      const side = t.type || t.side || 'LONG';
      const entryTime = t.entry_time || t.entryTime || t.entryDate || t.entry_date || '-';
      const exitTime = t.exit_time || t.exitTime || t.exitDate || t.exit_date || '-';
      const exitReason = t.exit_reason || t.exitReason || 'SQUARE_OFF';
      return [
        `"${entryTime}"`,
        `"${sym}"`,
        `"${side}"`,
        t.qty ?? (t as any).quantity ?? 1,
        t.entryPrice ?? t.entry_price ?? t.price ?? 0,
        t.exitPrice ?? t.exit_price ?? t.price ?? 0,
        `"${exitTime}"`,
        `"${exitReason}"`,
        t.pnl ?? 0,
        t.returnPct ?? t.pnl_pct ?? 0,
      ];
    });

    const csvContent = metadataHeader + [headers.join(','), ...rows.map((r: any) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Crucible_${symbol.toLowerCase()}_trades_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportJSON = () => {
    const tradeRows = filteredTrades.length > 0 ? filteredTrades : tradeList;
    if (tradeRows.length === 0) {
      return;
    }

    const timestamp = new Date().toISOString();
    const payload = {
      execution_ir_hash: auditHash,
      export_timestamp: timestamp,
      account_holder: {
        name: userName,
        contact: userContact,
      },
      strategy: {
        name: strategyName,
        symbol,
        timeframe,
        market_segment: effectiveMarket,
      },
      summary_metrics: {
        total_return_pct: totalReturnVal,
        win_rate_pct: winRateVal,
        max_drawdown_pct: maxDrawdownVal,
        sharpe_ratio: sharpeVal,
        profit_factor: profitFactorVal,
        total_trades: totalTradesVal,
      },
      trades: tradeRows,
    };

    const jsonContent = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonContent], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Crucible_${symbol.toLowerCase()}_trades_${Date.now()}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const backtestResultsForInstitutional: BacktestResults | null = useMemo(() => {
    if (!data) return null;
    const totalTrades = totalTradesVal ?? tradeList.length;
    const totalReturn = totalReturnVal ?? 0;
    const winRate = winRateVal ?? 0;
    const maxDd = maxDrawdownVal ?? 0;
    const sharpe = sharpeVal ?? 0;
    const sortino = sortinoVal ?? sharpe;
    const profitFactor = profitFactorVal ?? 0;

    const eqCurve = equityChartData.map((pt: any) => ({
      time: String(pt.date || pt.time || ''),
      value: Number(pt.equity ?? 0),
      nifty50: Number(pt.nifty50 ?? 0),
      nifty500: Number(pt.nifty500 ?? 0),
      benchmark: Number(pt.benchmark ?? 0),
    }));

    const n50Points = equityChartData
      .filter((pt: any) => pt.nifty50 != null && pt.nifty50 > 0)
      .map((pt: any) => ({ time: String(pt.date || pt.time || ''), value: Number(pt.nifty50) }));

    const n500Points = equityChartData
      .filter((pt: any) => pt.nifty500 != null && pt.nifty500 > 0)
      .map((pt: any) => ({ time: String(pt.date || pt.time || ''), value: Number(pt.nifty500) }));

    const assetBenchPoints = equityChartData
      .filter((pt: any) => pt.benchmark != null && pt.benchmark > 0)
      .map((pt: any) => ({ time: String(pt.date || pt.time || ''), value: Number(pt.benchmark) }));

    const benchLabel = benchmarksData?.benchmarkLabel || (symbol !== 'NIFTY50' ? symbol : 'NIFTY 50');

    const trLog = tradeList.map((t, idx) => ({
      trade_id: Number(String(t.id || '').replace(/\D/g, '') || idx + 1),
      symbol: t.symbol || symbol || 'EQUITY',
      type: ((t.type || t.side || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY') as 'BUY' | 'SELL',
      entry_time: String(t.entryDate || t.entry_date || t.entry_time || ''),
      exit_time: String(t.exitDate || t.exit_date || t.exit_time || ''),
      entry_price: Number(t.entryPrice || t.entry_price || 0),
      exit_price: Number(t.exitPrice || t.exit_price || 0),
      pnl: Number(t.pnl || 0),
      net_pnl_after_fees: Number(t.pnl || 0),
      holding_period_bars: Number(t.holdingBars ?? t.holding_bars ?? 0),
      data_source: t.data_source || data.data_provenance || 'simulated',
    }));

    const ddDurationLabel =
      resolvedInvestorStats.max_dd_duration_days !== null
        ? `${resolvedInvestorStats.max_dd_duration_days} days`
        : resolvedQuantStats.max_dd_duration_trades !== null
        ? `${resolvedQuantStats.max_dd_duration_trades} trades`
        : '—';

    return {
      strategy_name: strategyName,
      symbol,
      initial_capital: initialCap,
      avg_trade_duration: data.avg_trade_duration || resolvedInvestorStats.avg_trade_duration || '—',
      total_return_pct: totalReturn,
      win_rate_pct: winRate,
      max_drawdown_pct: maxDd,
      sharpe_ratio: sharpe,
      sortino_ratio: sortino,
      profit_factor: profitFactor,
      total_trades: totalTrades,
      metrics: {
        total_return_pct: totalReturn,
        win_rate_pct: winRate,
        max_drawdown_pct: maxDd,
        sharpe_ratio: sharpe,
        sortino_ratio: sortino,
        profit_factor: profitFactor,
        max_drawdown_duration: ddDurationLabel,
        expectancy: resolvedInvestorStats.expectancy_usd ?? 0,
        total_trades: totalTrades,
      },
      equity_curve: eqCurve,
      trade_log: trLog,
      benchmarks: {
        nifty50: n50Points,
        nifty500: n500Points,
        assetBenchmark: assetBenchPoints,
        benchmarkLabel: benchLabel,
      },
      time_series: {
        equity_curve: eqCurve,
        underwater_chart: [],
        benchmarks: {
          nifty50: n50Points,
          nifty500: n500Points,
          assetBenchmark: assetBenchPoints,
          benchmarkLabel: benchLabel,
        },
      },
    };
  }, [
    data,
    strategyName,
    symbol,
    totalTradesVal,
    tradeList,
    totalReturnVal,
    winRateVal,
    maxDrawdownVal,
    sharpeVal,
    sortinoVal,
    profitFactorVal,
    equityChartData,
    benchmarksData,
  ]);

  const getHeatmapCellClass = (val: number | null) => {
    if (val === null) return 'bg-transparent text-[var(--qp-text-dim)]';
    if (val > 5) return 'bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-semibold';
    if (val > 2) return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    if (val > 0) return 'bg-emerald-500/8 text-emerald-600 dark:text-emerald-400';
    if (val < -5) return 'bg-rose-500/25 text-rose-700 dark:text-rose-300 font-semibold';
    if (val < -2) return 'bg-rose-500/15 text-rose-700 dark:text-rose-300';
    if (val < 0) return 'bg-rose-500/8 text-rose-600 dark:text-rose-400';
    return 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)]';
  };

  // ── Render Overview Section (Verdict + KPIs + Equity + Drawdown + Monthly Heatmap) ──
  const renderOverviewSection = () => {
    const netPnlInCap = totalReturnVal !== null ? Math.round((totalReturnVal / 100) * initialCap) : null;
    const totalTr = totalTradesVal ?? tradeList.length;
    const winsCount = tradeList.filter((t: any) => Number(t.pnl ?? t.pnl_pct ?? 0) > 0).length;
    const lossesCount = Math.max(0, totalTr - winsCount);
    const cagrCard = kpiCards.find((c) => c.label === 'CAGR');
    const sortinoCard = kpiCards.find((c) => c.label === 'Sortino');
    const calmarCard = kpiCards.find((c) => c.label === 'Calmar');
    const pfCard = kpiCards.find((c) => c.label === 'Profit Factor');
    const secondaryRatios = [
      { label: 'CAGR', hint: 'Annualized', val: cagrCard?.value != null ? formatMetric(cagrCard.value, 2, '%', true, locale) : 'N/A' },
      { label: 'Sortino', hint: 'Downside risk', val: sortinoCard?.value != null ? formatMetric(sortinoCard.value, 2, '', false, locale) : 'N/A' },
      { label: 'Calmar', hint: 'Return / Max DD', val: calmarCard?.value != null ? formatMetric(calmarCard.value, 2, '', false, locale) : 'N/A' },
      {
        label: 'Profit Factor',
        hint: `Won per ${currencySymbol}1 lost`,
        val: pfCard?.value != null ? formatMetric(pfCard.value, 2, '', false, locale) : 'N/A',
      },
    ];

    const periodOptions =
      effectiveMarket === 'etfs' ||
      (data as any)?.portfolio_assets ||
      (data as any)?.market_segment === 'etfs' ||
      strategyName.toLowerCase().includes('rebal')
        ? [
            { id: '1y', label: '1Y' },
            { id: '3y', label: '3Y' },
            { id: '5y', label: '5Y' },
            { id: '10y', label: '10Y' },
          ]
        : [
            { id: '3mo', label: '3M' },
            { id: '1y', label: '1Y' },
            { id: '3y', label: '3Y' },
            { id: '5y', label: '5Y' },
            { id: '10y', label: '10Y' },
          ];

    return (
      <div className="space-y-4">
        {Array.isArray((data as any).regime_warnings) && (data as any).regime_warnings.length > 0 && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <div className="space-y-0.5">
              {(data as any).regime_warnings.map((w: string, i: number) => (
                <p key={i} className="leading-relaxed">{w}</p>
              ))}
            </div>
          </div>
        )}
        {/* Plain-English Performance Verdict Banner */}
        <div
          className={`rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3.5 sm:p-4 border-l-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            performanceVerdict.tone === 'positive'
              ? 'border-l-emerald-500'
              : performanceVerdict.tone === 'negative'
              ? 'border-l-rose-500'
              : performanceVerdict.tone === 'caution'
              ? 'border-l-amber-500'
              : 'border-l-[var(--qp-border-hover)]'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            {performanceVerdict.tone === 'positive' ? (
              <ShieldCheck className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
            ) : (
              <AlertTriangle
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  performanceVerdict.tone === 'negative' ? 'text-rose-500' : 'text-amber-500'
                }`}
              />
            )}
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-sans uppercase tracking-wider font-semibold text-[var(--qp-text-muted)]">
                  Performance Verdict
                </span>
                <span className="text-[11px] font-semibold text-[var(--qp-text)]">
                  · {performanceVerdict.headline}
                </span>
              </div>
              <p className="text-xs sm:text-[13px] text-[var(--qp-text)] leading-relaxed">
                {performanceVerdict.body}
              </p>
            </div>
          </div>

          {(onDeployPaper || onViewInChart) && (
            <div className="flex items-center gap-2 shrink-0">
              {onDeployPaper && (
                <button
                  type="button"
                  onClick={onDeployPaper}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ff6a00] hover:bg-[#e55f00] text-white text-xs font-semibold transition cursor-pointer"
                >
                  <Rocket className="w-3.5 h-3.5" />
                  <span>Deploy to Paper</span>
                </button>
              )}
              {!onDeployPaper && onViewInChart && (
                <button
                  type="button"
                  onClick={onViewInChart}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-medium transition cursor-pointer"
                >
                  <LineChartIcon className="w-3.5 h-3.5 text-[#ff6a00]" />
                  <span>Inspect on Chart</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Mobile Overview Strip (< sm) */}
        <div className="sm:hidden p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--qp-text-muted)]">
              Performance Overview
            </span>
            <button
              type="button"
              onClick={() => setShowAllMobileKpis(!showAllMobileKpis)}
              className="text-[11px] font-semibold text-[#ff6a00] hover:opacity-80 flex items-center gap-1 cursor-pointer"
            >
              <span>{showAllMobileKpis ? 'Show Less' : 'All Metrics (9)'}</span>
              {showAllMobileKpis ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5 text-center py-1">
            <div>
              <span className="text-[10px] text-[var(--qp-text-muted)] block font-medium">Total Return</span>
              <span
                className={`text-xs font-bold font-sans tabular-nums block ${
                  totalReturnVal !== null && totalReturnVal >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-500 dark:text-rose-400'
                }`}
              >
                {totalReturnVal !== null ? `${totalReturnVal >= 0 ? '+' : ''}${totalReturnVal.toFixed(1)}%` : '—'}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-[var(--qp-text-muted)] block font-medium">Max DD</span>
              <span className="text-xs font-bold font-sans tabular-nums text-rose-500 dark:text-rose-400 block">
                {maxDrawdownVal !== null ? `-${maxDrawdownVal.toFixed(1)}%` : '—'}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-[var(--qp-text-muted)] block font-medium">Sharpe</span>
              <span className="text-xs font-bold font-sans tabular-nums text-[var(--qp-text)] block">
                {sharpeVal !== null ? sharpeVal.toFixed(2) : '—'}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-[var(--qp-text-muted)] block font-medium">Win Rate</span>
              <span className="text-xs font-bold font-sans tabular-nums text-[var(--qp-text)] block">
                {winRateVal !== null ? `${winRateVal.toFixed(0)}%` : '—'}
              </span>
            </div>
          </div>

          {showAllMobileKpis && (
            <div className="pt-2 border-t border-[var(--qp-border)] grid grid-cols-2 gap-2">
              {kpiCards.slice(4).map(({ label, value, suffix, signed, loss, isInt }: any) => {
                const isNeutral = value === null || value === undefined;
                const isNegative = !isNeutral && (loss || value < 0);
                const formattedVal = isNeutral
                  ? 'N/A'
                  : formatMetric(value, isInt ? 0 : 2, suffix || '', signed, locale);

                return (
                  <div key={label} className="p-2 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-0.5">
                    <span className="text-[9.5px] uppercase tracking-wider text-[var(--qp-text-muted)] font-semibold block truncate">
                      {label}
                    </span>
                    <div
                      className={`font-sans tabular-nums text-xs font-bold truncate ${
                        isNeutral ? 'text-[var(--qp-text-muted)]' : isNegative ? 'text-rose-500 dark:text-rose-400' : 'text-[var(--qp-text)]'
                      }`}
                    >
                      {formattedVal}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Desktop/Tablet 2-Tier Hairline KPI Ledger */}
        <div className="hidden sm:block rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] overflow-hidden">
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--qp-border)]">
            <div className="p-4 space-y-1">
              <span className="text-[11px] font-medium text-[var(--qp-text-muted)] block">Net Return</span>
              <div
                className={`font-sans tabular-nums text-xl font-bold tracking-tight ${
                  totalReturnVal === null
                    ? 'text-[var(--qp-text-muted)]'
                    : totalReturnVal >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-500 dark:text-rose-400'
                }`}
              >
                {totalReturnVal !== null ? `${totalReturnVal >= 0 ? '+' : ''}${totalReturnVal.toFixed(2)}%` : '—'}
              </div>
              <p className="text-[11px] font-sans text-[var(--qp-text-dim)]">
                {netPnlInCap !== null
                  ? `${netPnlInCap >= 0 ? '+' : '-'}${currencySymbol}${Math.abs(netPnlInCap).toLocaleString(locale)} on ${currencySymbol}${initialCap.toLocaleString(locale)}`
                  : 'Simulated P&L'}
              </p>
            </div>

            <div className="p-4 space-y-1">
              <span className="text-[11px] font-medium text-[var(--qp-text-muted)] block">Max Drawdown</span>
              <div className="font-sans tabular-nums text-xl font-bold tracking-tight text-rose-500 dark:text-rose-400">
                {maxDrawdownVal !== null ? `-${Math.abs(maxDrawdownVal).toFixed(2)}%` : '—'}
              </div>
              <p className="text-[11px] text-[var(--qp-text-dim)]">Worst peak-to-trough drop</p>
            </div>

            <div className="p-4 space-y-1">
              <span className="text-[11px] font-medium text-[var(--qp-text-muted)] block">Win Rate</span>
              <div className="font-sans tabular-nums text-xl font-bold tracking-tight text-[var(--qp-text)]">
                {winRateVal !== null ? `${winRateVal.toFixed(1)}%` : '—'}
              </div>
              <p className="text-[11px] font-sans text-[var(--qp-text-dim)]">
                {totalTr > 0 ? `${winsCount}W · ${lossesCount}L (${totalTr} trades)` : '0 closed trades'}
              </p>
            </div>

            <div className="p-4 space-y-1">
              <span className="text-[11px] font-medium text-[var(--qp-text-muted)] block">Sharpe Ratio</span>
              <div
                className={`font-sans tabular-nums text-xl font-bold tracking-tight ${
                  sharpeVal === null
                    ? 'text-[var(--qp-text-muted)]'
                    : sharpeVal >= 1
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : sharpeVal < 0
                    ? 'text-rose-500 dark:text-rose-400'
                    : 'text-[var(--qp-text)]'
                }`}
              >
                {sharpeVal !== null ? sharpeVal.toFixed(2) : '—'}
              </div>
              <p className="text-[11px] text-[var(--qp-text-dim)]">Return per unit of risk</p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/50 divide-x divide-[var(--qp-border)]">
            {secondaryRatios.map((item) => (
              <div key={item.label} className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--qp-text-muted)] block">
                    {item.label}
                  </span>
                  <span className="text-[10px] text-[var(--qp-text-dim)]">{item.hint}</span>
                </div>
                <span className="font-sans tabular-nums text-xs font-bold text-[var(--qp-text)]">{item.val}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Cumulative Equity Curve */}
        <div className={`${panelClass} relative overflow-hidden space-y-3`}>
          {isRecomputing && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[var(--qp-bg)]/80 backdrop-blur-xs transition-all">
              <div className="px-4 py-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-lg flex items-center gap-3">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#ff6a00] border-t-transparent" />
                <span className="text-xs font-sans text-[var(--qp-text)] font-semibold">
                  Recomputing {normSelectedPeriod === '3mo' ? '3M' : normSelectedPeriod.toUpperCase()} Historical Walk...
                </span>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--qp-border)] pb-3 mb-2">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#ff6a00]" />
              <h4 className="text-sm font-bold text-[var(--qp-text)] tracking-wide">Cumulative Equity Path</h4>
              <span className="rounded bg-[var(--qp-bg-secondary)] px-2 py-0.5 text-[10px] font-sans text-[var(--qp-text-muted)] border border-[var(--qp-border)]">
                {isUsMarket ? 'USD Scale' : 'INR Scale'}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Log / Linear Toggle */}
              {canUseLogScale && (
                <div className="flex items-center gap-0.5 rounded-lg bg-[var(--qp-bg-secondary)] p-0.5 border border-[var(--qp-border)] text-[10px] font-sans">
                  <button
                    type="button"
                    onClick={() => setEquityScale('linear')}
                    className={`px-2 py-1 rounded-md transition cursor-pointer ${
                      effectiveEquityScale === 'linear'
                        ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-2xs'
                        : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    Linear
                  </button>
                  <button
                    type="button"
                    onClick={() => setEquityScale('log')}
                    className={`px-2 py-1 rounded-md transition cursor-pointer ${
                      effectiveEquityScale === 'log'
                        ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-2xs'
                        : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    Log
                  </button>
                </div>
              )}

              {/* Period Switcher (Unlocked) */}
              {onPeriodChange && (
                <div className="flex items-center gap-1 rounded-lg bg-[var(--qp-bg-secondary)] p-0.5 border border-[var(--qp-border)]">
                  {periodOptions.map((p) => {
                    const active = normSelectedPeriod === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onPeriodChange(p.id as any)}
                        disabled={isRecomputing}
                        aria-pressed={active}
                        className={`rounded-md px-2.5 py-1 text-xs font-sans font-semibold transition cursor-pointer disabled:opacity-50 ${
                          active
                            ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-2xs'
                            : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Interactive Benchmark Reference Toggles */}
          <div className="flex items-center gap-1.5 pb-1 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setShowPortfolioEquity(!showPortfolioEquity)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border cursor-pointer shrink-0 ${
                showPortfolioEquity
                  ? 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] border-[var(--qp-border-hover)]'
                  : 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border-transparent opacity-50'
              }`}
              title="Toggle Strategy Equity"
            >
              <span className="w-2 h-2 rounded-full bg-[#ff6a00]" />
              <span>Strategy Equity</span>
            </button>

            {effectiveMarket === 'stocks' && (
              <>
                <button
                  type="button"
                  onClick={() => setShowNifty50(!showNifty50)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border cursor-pointer shrink-0 ${
                    showNifty50
                      ? 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] border-[var(--qp-border)]'
                      : 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border-transparent opacity-50'
                  }`}
                >
                  <span className="w-3 border-b-2 border-dashed border-[#6366f1]" />
                  <span>NIFTY 50</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowNifty500(!showNifty500)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border cursor-pointer shrink-0 ${
                    showNifty500
                      ? 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] border-[var(--qp-border)]'
                      : 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border-transparent opacity-50'
                  }`}
                >
                  <span className="w-3 border-b-2 border-dashed border-[#d97706]" />
                  <span>NIFTY 500</span>
                </button>
              </>
            )}

            {(effectiveMarket === 'us_equities' || effectiveMarket === 'etfs') && (
              <button
                type="button"
                onClick={() => setShowBenchmark(!showBenchmark)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border cursor-pointer shrink-0 ${
                  showBenchmark
                    ? 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] border-[var(--qp-border)]'
                    : 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border-transparent opacity-50'
                }`}
              >
                <span className="w-3 border-b-2 border-dashed border-[#6366f1]" />
                <span>{benchmarkStats?.benchmarkLabel || 'S&P 500 (SPY)'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowHighWaterMark(!showHighWaterMark)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border cursor-pointer shrink-0 ${
                showHighWaterMark
                  ? 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] border-[var(--qp-border)]'
                  : 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border-transparent opacity-50'
              }`}
              title="Toggle Peak High-Water Mark"
            >
              <span className="w-3 border-b border-dotted border-[var(--qp-text-muted)]" />
              <span className="hidden sm:inline">High-Water Mark</span>
              <span className="sm:hidden">HWM</span>
            </button>
          </div>

          {!equityChartData.some((point) => point.equity !== null) ? (
            <div className="w-full h-[260px] flex flex-col items-center justify-center rounded-xl bg-[var(--qp-bg-secondary)]/50 border border-dashed border-[var(--qp-border)] p-6 text-center space-y-2">
              <div className="p-3 rounded-full bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]">
                <BarChart3 className="w-6 h-6" />
              </div>
              <div className="text-sm font-bold text-[var(--qp-text)]">No Historical Backtest Run Yet</div>
              <p className="text-xs text-[var(--qp-text-muted)] max-w-md">
                Compile a strategy and run a backtest to plot the cumulative equity curve and benchmark walk.
              </p>
            </div>
          ) : (
            <div className="w-full h-[290px] sm:h-[310px] rounded-xl overflow-hidden pt-1">
              <ResponsiveContainer width="100%" height={290}>
                <AreaChart data={equityChartData} margin={{ top: 10, right: 10, left: -5, bottom: 0 }}>
                  <defs>
                    <linearGradient id="crucibleEquityGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#ff6a00" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="#ff6a00" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--qp-border)" vertical={false} />
                  <XAxis
                    dataKey="date"
                    stroke="var(--qp-text-muted)"
                    fontSize={10}
                    tick={axisTick}
                    tickLine={false}
                    axisLine={{ stroke: 'var(--qp-border)' }}
                    tickFormatter={formatXAxisDate}
                    minTickGap={20}
                  />
                  <YAxis
                    scale={effectiveEquityScale}
                    domain={['auto', 'auto']}
                    stroke="var(--qp-text-muted)"
                    fontSize={10}
                    width={48}
                    tick={axisTick}
                    tickFormatter={(val) => `${currencySymbol}${(Number(val) / 1000).toFixed(0)}k`}
                    tickLine={false}
                    axisLine={{ stroke: 'var(--qp-border)' }}
                  />
                  <Tooltip
                    content={({ active, payload, label }: any) => {
                      if (!active || !payload || !payload.length) return null;
                      const initVal = finiteNumber(equityChartData[0]?.equity) || 100000;
                      return (
                        <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3 shadow-xl space-y-2 min-w-[230px] text-xs font-sans tabular-nums">
                          <div className="text-[11px] text-[var(--qp-text-muted)] border-b border-[var(--qp-border)] pb-1.5 flex items-center justify-between">
                            <span className="font-semibold text-[var(--qp-text)]">{label}</span>
                            <span className="text-[10px] text-[var(--qp-text-dim)] uppercase">{isUsMarket ? 'USD' : 'INR'}</span>
                          </div>
                          <div className="space-y-1.5">
                            {payload.map((entry: any) => {
                              const val = Number(entry.value);
                              const retPct = initVal > 0 ? ((val - initVal) / initVal) * 100 : 0;
                              const isPos = retPct >= 0;
                              let labelName = 'Strategy Equity';
                              let dotBg = '#ff6a00';

                              if (entry.dataKey === 'equity') {
                                labelName = 'Strategy Equity';
                                dotBg = '#ff6a00';
                              } else if (entry.dataKey === 'nifty50') {
                                labelName = 'NIFTY 50';
                                dotBg = '#6366f1';
                              } else if (entry.dataKey === 'nifty500') {
                                labelName = 'NIFTY 500';
                                dotBg = '#d97706';
                              } else if (entry.dataKey === 'benchmark') {
                                labelName = entry.payload?.benchmarkLabel || 'S&P 500 (SPY)';
                                dotBg = '#6366f1';
                              } else if (entry.dataKey === 'highWaterMark') {
                                labelName = 'Peak Watermark';
                                dotBg = '#94a3b8';
                              }

                              return (
                                <div key={entry.dataKey} className="flex items-center justify-between gap-3 text-[11px]">
                                  <div className="flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: dotBg }} />
                                    <span className="text-[var(--qp-text-muted)]">{labelName}:</span>
                                  </div>
                                  <div className="flex items-center gap-1 text-right">
                                    <span className="font-bold text-[var(--qp-text)]">{formatMoney(val)}</span>
                                    {entry.dataKey !== 'highWaterMark' && (
                                      <span
                                        className={`text-[10px] font-bold ${
                                          isPos ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'
                                        }`}
                                      >
                                        ({isPos ? '+' : ''}
                                        {retPct.toFixed(1)}%)
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }}
                  />
                  {showHighWaterMark && (
                    <Line
                      type="stepAfter"
                      dataKey="highWaterMark"
                      stroke="var(--qp-text-dim)"
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      dot={false}
                      isAnimationActive={false}
                      name="highWaterMark"
                    />
                  )}
                  {effectiveMarket === 'stocks' && showNifty50 && (
                    <Line
                      type="monotone"
                      dataKey="nifty50"
                      stroke="#6366f1"
                      strokeWidth={1.6}
                      strokeDasharray="4 3"
                      dot={false}
                      isAnimationActive={false}
                      name="nifty50"
                    />
                  )}
                  {effectiveMarket === 'stocks' && showNifty500 && (
                    <Line
                      type="monotone"
                      dataKey="nifty500"
                      stroke="#d97706"
                      strokeWidth={1.6}
                      strokeDasharray="3 3"
                      dot={false}
                      isAnimationActive={false}
                      name="nifty500"
                    />
                  )}
                  {effectiveMarket !== 'stocks' && showBenchmark && (
                    <Line
                      type="monotone"
                      dataKey="benchmark"
                      stroke="#6366f1"
                      strokeWidth={1.6}
                      strokeDasharray="3 3"
                      dot={false}
                      isAnimationActive={false}
                      name="benchmark"
                    />
                  )}
                  {showPortfolioEquity && (
                    <Area
                      type="linear"
                      dataKey="equity"
                      stroke="#ff6a00"
                      strokeWidth={2.2}
                      fill="url(#crucibleEquityGradient)"
                      dot={false}
                      name="equity"
                      isAnimationActive={false}
                    />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}

          {benchmarkStats && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-2.5 border-t border-[var(--qp-border)] text-xs font-sans tabular-nums">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#ff6a00]" />
                <span className="text-[var(--qp-text-muted)]">Strategy</span>
                <span
                  className={`font-bold ${
                    benchmarkStats.portfolioReturn >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-500 dark:text-rose-400'
                  }`}
                >
                  {benchmarkStats.portfolioReturn >= 0 ? '+' : ''}
                  {benchmarkStats.portfolioReturn}%
                </span>
              </div>

              {effectiveMarket === 'stocks' && benchmarkStats.nifty50Return !== null && (
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#6366f1]" />
                  <span className="text-[var(--qp-text-muted)]">NIFTY 50</span>
                  <span className="font-semibold text-[var(--qp-text)]">
                    {benchmarkStats.nifty50Return >= 0 ? '+' : ''}
                    {benchmarkStats.nifty50Return}%
                  </span>
                  {benchmarkStats.alphaVsNifty50 !== null && (
                    <span
                      className={`text-[11px] ${
                        benchmarkStats.alphaVsNifty50 >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-500 dark:text-rose-400'
                      }`}
                    >
                      ({benchmarkStats.alphaVsNifty50 >= 0 ? '+' : ''}
                      {benchmarkStats.alphaVsNifty50}% alpha)
                    </span>
                  )}
                </div>
              )}

              {effectiveMarket === 'stocks' && benchmarkStats.nifty500Return !== null && (
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#d97706]" />
                  <span className="text-[var(--qp-text-muted)]">NIFTY 500</span>
                  <span className="font-semibold text-[var(--qp-text)]">
                    {benchmarkStats.nifty500Return >= 0 ? '+' : ''}
                    {benchmarkStats.nifty500Return}%
                  </span>
                  {benchmarkStats.alphaVsNifty500 !== null && (
                    <span
                      className={`text-[11px] ${
                        benchmarkStats.alphaVsNifty500 >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-500 dark:text-rose-400'
                      }`}
                    >
                      ({benchmarkStats.alphaVsNifty500 >= 0 ? '+' : ''}
                      {benchmarkStats.alphaVsNifty500}% alpha)
                    </span>
                  )}
                </div>
              )}

              {effectiveMarket !== 'stocks' && benchmarkStats.benchmarkReturn !== null && (
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#6366f1]" />
                  <span className="text-[var(--qp-text-muted)]">{benchmarkStats.benchmarkLabel}</span>
                  <span className="font-semibold text-[var(--qp-text)]">
                    {benchmarkStats.benchmarkReturn >= 0 ? '+' : ''}
                    {benchmarkStats.benchmarkReturn}%
                  </span>
                  {benchmarkStats.alphaVsBenchmark !== null && (
                    <span
                      className={`text-[11px] ${
                        benchmarkStats.alphaVsBenchmark >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-500 dark:text-rose-400'
                      }`}
                    >
                      ({benchmarkStats.alphaVsBenchmark >= 0 ? '+' : ''}
                      {benchmarkStats.alphaVsBenchmark}% alpha)
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          <p className="mt-2 text-[11px] text-[var(--qp-text-dim)]">
            Hypothetical historical simulation; live results depend on slippage, statutory taxes, and liquidity.
          </p>
        </div>

        {/* Underwater Drawdown Profile */}
        <div className={`${panelClass} space-y-3`}>
          <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-2.5 mb-2">
            <span className="text-xs font-semibold text-[var(--qp-text)]">Underwater Drawdown</span>
            <span className="text-[11px] font-sans text-[var(--qp-text-dim)]">Peak-to-trough %</span>
          </div>
          {!drawdownChartData.some((point) => point.drawdown !== null) ? (
            <div className="w-full h-[180px] flex flex-col items-center justify-center rounded-xl bg-[var(--qp-bg-secondary)]/50 border border-dashed border-[var(--qp-border)] p-4 text-center">
              <span className="text-xs text-[var(--qp-text-muted)] font-sans">
                Run a backtest to view peak-to-trough underwater drawdown depth.
              </span>
            </div>
          ) : (
            <div className="w-full h-[200px] sm:h-[215px] rounded-xl overflow-hidden pt-2">
              <ResponsiveContainer width="100%" height={200}>
                <AreaChart data={drawdownChartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="crucibleDrawdownGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f43f5e" stopOpacity={0.05} />
                      <stop offset="100%" stopColor="#f43f5e" stopOpacity={0.25} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--qp-border)" vertical={false} />
                  <XAxis
                    dataKey="date"
                    stroke="var(--qp-text-muted)"
                    fontSize={10}
                    tick={axisTick}
                    tickLine={false}
                    axisLine={{ stroke: 'var(--qp-border)' }}
                    tickFormatter={formatXAxisDate}
                    minTickGap={20}
                  />
                  <YAxis
                    domain={[(dataMin: number) => Math.min(-1, Math.floor(dataMin - 0.5)), 0]}
                    stroke="var(--qp-text-muted)"
                    fontSize={10}
                    width={44}
                    tick={axisTick}
                    tickFormatter={(val) => `${Number(val).toFixed(0)}%`}
                    tickLine={false}
                    axisLine={{ stroke: 'var(--qp-border)' }}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    labelStyle={{ color: 'var(--qp-text-muted)' }}
                    formatter={(val: any) => [formatMetric(val, 2, '%', false, locale), 'Drawdown Depth']}
                  />
                  <ReferenceLine y={0} stroke="#f43f5e" strokeDasharray="2 2" />
                  <Area
                    type="linear"
                    dataKey="drawdown"
                    stroke="#f43f5e"
                    strokeWidth={2}
                    fill="url(#crucibleDrawdownGradient)"
                    baseValue={0}
                    isAnimationActive={false}
                    dot={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Monthly Returns Matrix / Heatmap */}
        <div className={`${panelClass} space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--qp-border)] pb-2.5">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#ff6a00]" />
              <h4 className="text-xs sm:text-sm font-bold text-[var(--qp-text)]">Monthly Returns Matrix</h4>
            </div>
            <span className="text-[11px] font-sans text-[var(--qp-text-dim)]">Compounded Monthly % &amp; YTD</span>
          </div>

          {monthlyHeatmapRows.length === 0 ? (
            <div className="w-full py-8 flex flex-col items-center justify-center rounded-xl bg-[var(--qp-bg-secondary)]/50 border border-dashed border-[var(--qp-border)] p-4 text-center">
              <span className="text-xs text-[var(--qp-text-muted)]">
                Insufficient dated history to build a monthly returns grid. Run a multi-month backtest to inspect calendar consistency.
              </span>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[var(--qp-border)]">
              <div className="min-w-[680px] text-[11px] font-sans tabular-nums">
                {/* Header Row */}
                <div className="grid grid-cols-[64px_repeat(12,minmax(0,1fr))_72px] bg-[var(--qp-bg-secondary)] border-b border-[var(--qp-border)] text-[10px] text-[var(--qp-text-muted)] uppercase tracking-wider font-semibold">
                  <div className="px-2.5 py-2">Year</div>
                  {MONTH_LABELS.map((m) => (
                    <div key={m} className="px-1 py-2 text-center">
                      {m}
                    </div>
                  ))}
                  <div className="px-2.5 py-2 text-right border-l border-[var(--qp-border)]">YTD</div>
                </div>

                {/* Year Rows */}
                <div className="divide-y divide-[var(--qp-border)]">
                  {monthlyHeatmapRows.map((row) => (
                    <div
                      key={row.year}
                      className="grid grid-cols-[64px_repeat(12,minmax(0,1fr))_72px] items-center"
                    >
                      <div className="px-2.5 py-2 font-bold text-[var(--qp-text)] bg-[var(--qp-bg-secondary)]/40">
                        {row.year}
                      </div>
                      {row.months.map((val, mIdx) => (
                        <div
                          key={mIdx}
                          className={`px-1 py-2 text-center border-l border-[var(--qp-border)]/50 ${getHeatmapCellClass(val)}`}
                          title={val !== null ? `${MONTH_LABELS[mIdx]} ${row.year}: ${val >= 0 ? '+' : ''}${val.toFixed(2)}%` : 'No data'}
                        >
                          {val === null ? '—' : `${val > 0 ? '+' : ''}${val.toFixed(1)}%`}
                        </div>
                      ))}
                      <div
                        className={`px-2.5 py-2 text-right border-l border-[var(--qp-border)] font-bold ${
                          row.ytd === null
                            ? 'text-[var(--qp-text-dim)]'
                            : row.ytd >= 0
                            ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                            : 'text-rose-500 dark:text-rose-400 bg-rose-500/10'
                        }`}
                      >
                        {row.ytd === null ? '—' : `${row.ytd > 0 ? '+' : ''}${row.ytd.toFixed(1)}%`}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  // ── Render Responsive Trade Log (Desktop Table + Mobile Trade Cards) ──
  const renderTradesSection = () => (
    <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 border-b border-[var(--qp-border)] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-[var(--qp-text)]">Trade Execution Ledger</h3>
            <span className="px-2 py-0.5 rounded-md bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[10px] font-sans tabular-nums text-[var(--qp-text-muted)]">
              {filteredTrades.length} {filteredTrades.length === 1 ? 'Trade' : 'Trades'}
            </span>
          </div>
          <p className="text-xs text-[var(--qp-text-muted)] mt-0.5">
            Simulated fills with {isUsMarket ? 'SEC/TAF fees & NBBO slippage modeled' : 'STT, GST & spread slippage modeled'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-[var(--qp-text-dim)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search symbol or trigger..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 pr-3 py-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-xs text-[var(--qp-text)] w-full sm:w-44 focus:outline-hidden focus:border-[var(--qp-border-hover)]"
            />
          </div>

          <div className="flex items-center gap-0.5 bg-[var(--qp-bg-secondary)] p-0.5 rounded-lg border border-[var(--qp-border)]">
            {(['ALL', 'WINNERS', 'LOSERS'] as const).map((ft) => (
              <button
                key={ft}
                type="button"
                onClick={() => setTradeFilter(ft)}
                className={`px-2 py-1 rounded-md text-[10px] font-sans font-semibold transition cursor-pointer ${
                  tradeFilter === ft
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-2xs border border-[var(--qp-border)]'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
                }`}
              >
                {ft}
              </button>
            ))}
          </div>

          {onViewInChart && (
            <button
              type="button"
              onClick={onViewInChart}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-medium text-[var(--qp-text)] transition cursor-pointer"
              title="Inspect all trades on Candlestick Chart"
            >
              <LineChartIcon className="w-3.5 h-3.5 text-[#ff6a00]" />
              <span>Chart</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCSV}
            disabled={tradeList.length === 0}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-sans font-semibold text-[var(--qp-text)] transition cursor-pointer disabled:opacity-40"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportJSON}
            disabled={tradeList.length === 0}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-sans font-semibold text-[var(--qp-text)] transition cursor-pointer disabled:opacity-40"
          >
            <FileCode className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
            <span>JSON</span>
          </button>
        </div>
      </div>

      {filteredTrades.length === 0 ? (
        <div className="p-8 text-center rounded-xl bg-[var(--qp-bg-secondary)]/50 border border-dashed border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] font-sans">
          {tradeList.length === 0
            ? 'No simulated trades recorded yet. Run a strategy backtest to populate the execution ledger.'
            : 'No trades match the current search or filter.'}
        </div>
      ) : (
        <>
          {/* Mobile Trade Cards (< md) — Zero horizontal table scroll */}
          <div className="md:hidden space-y-2.5 max-h-[520px] overflow-y-auto pr-0.5">
            {filteredTrades.map((trade, idx) => {
              const pnl = finiteNumber(trade.pnl);
              const pnlColor =
                pnl === null
                  ? 'text-[var(--qp-text-muted)]'
                  : pnl >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-500 dark:text-rose-400';
              const tradeSide = safeString(trade.type || trade.side, 'LONG');
              const isBuy = tradeSide === 'BUY' || tradeSide === 'LONG';
              const tradeSymbol = trade.symbol || trade.contract || (symbol !== 'NIFTY500' ? symbol : 'Equity');
              const entryPrice = trade.entryPrice ?? trade.entry_price ?? trade.price;
              const exitPrice = trade.exitPrice ?? trade.exit_price;
              const qty = trade.qty ?? (trade as any).quantity ?? 1;
              const rawPct = finiteNumber(trade.returnPct ?? trade.pnl_pct);
              const exitReason = safeString(trade.exit_reason || trade.exitReason, 'SQUARE_OFF');
              const entryTimeFormatted = safeString(trade.entry_time || trade.entryTime || trade.entryDate || trade.entry_date, '-');
              const exitTimeFormatted = safeString(trade.exit_time || trade.exitTime || trade.exitDate || trade.exit_date, '-');

              return (
                <div
                  key={trade.id ?? idx}
                  className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2 tabular-nums"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)] font-sans font-bold text-xs text-[var(--qp-text)]">
                        {tradeSymbol}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                          isBuy
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                            : 'bg-rose-500/10 text-rose-500 dark:text-rose-400 border-rose-500/25'
                        }`}
                      >
                        {tradeSide}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[9.5px] font-sans bg-[var(--qp-surface)] text-[var(--qp-text-muted)] border border-[var(--qp-border)]">
                        {exitReason}
                      </span>
                    </div>
                    <div className="text-right shrink-0">
                      <div className={`text-xs font-bold font-sans ${pnlColor}`}>{formatMoney(pnl)}</div>
                      <div
                        className={`text-[10px] font-sans font-semibold ${
                          rawPct === null
                            ? 'text-[var(--qp-text-muted)]'
                            : rawPct >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-500 dark:text-rose-400'
                        }`}
                      >
                        {formatMetric(rawPct, 2, '%', true, locale)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-sans text-[var(--qp-text-muted)] pt-1.5 border-t border-[var(--qp-border)]/70">
                    <span>
                      {formatMoney(entryPrice)} → {formatMoney(exitPrice)}
                    </span>
                    <span>Qty: {qty}</span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-sans text-[var(--qp-text-dim)]">
                    <span>In: {entryTimeFormatted}</span>
                    <span>Out: {exitTimeFormatted}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Dense Tabular Table (>= md) */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-[var(--qp-border)] max-h-[480px] overflow-y-auto">
            <table className="w-full text-left text-xs font-sans tabular-nums whitespace-nowrap">
              <thead className="bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] uppercase text-[10px] tracking-wider border-b border-[var(--qp-border)] sticky top-0 z-10">
                <tr>
                  <th className="p-3">{entryColLabel}</th>
                  <th className="p-3">Asset</th>
                  <th className="p-3">Side</th>
                  <th className="p-3 text-right">Qty</th>
                  <th className="p-3">Execution Price</th>
                  <th className="p-3">{exitColLabel}</th>
                  <th className="p-3">Exit Trigger</th>
                  <th className="p-3 text-right">Net P&amp;L ({currencySymbol})</th>
                  <th className="p-3 text-right">Return %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qp-border)]">
                {filteredTrades.map((trade, idx) => {
                  const pnl = finiteNumber(trade.pnl);
                  const pnlColor =
                    pnl === null
                      ? 'text-[var(--qp-text-muted)]'
                      : pnl >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-500 dark:text-rose-400';
                  const tradeSide = safeString(trade.type || trade.side, 'LONG');
                  const isBuy = tradeSide === 'BUY' || tradeSide === 'LONG';
                  const tradeSymbol = trade.symbol || trade.contract || (symbol !== 'NIFTY500' ? symbol : 'Equity');
                  const entryPrice = trade.entryPrice ?? trade.entry_price ?? trade.price;
                  const exitPrice = trade.exitPrice ?? trade.exit_price;
                  const qty = trade.qty ?? (trade as any).quantity ?? 1;
                  const rawPct = finiteNumber(trade.returnPct ?? trade.pnl_pct);
                  const exitReason = safeString(trade.exit_reason || trade.exitReason, 'SQUARE_OFF');
                  const entryTimeFormatted = safeString(trade.entry_time || trade.entryTime || trade.entryDate || trade.entry_date, '-');
                  const exitTimeFormatted = safeString(trade.exit_time || trade.exitTime || trade.exitDate || trade.exit_date, '-');
                  return (
                    <tr key={trade.id ?? idx} className="hover:bg-[var(--qp-surface-hover)] transition-colors">
                      <td className="p-3 text-[var(--qp-text-muted)] text-[11px]">{entryTimeFormatted}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] font-bold text-xs text-[var(--qp-text)]">
                          {tradeSymbol}
                        </span>
                      </td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                            isBuy
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                              : 'bg-rose-500/10 text-rose-500 dark:text-rose-400 border-rose-500/25'
                          }`}
                        >
                          {tradeSide}
                        </span>
                      </td>
                      <td className="p-3 text-right text-[11px] text-[var(--qp-text-muted)]">{qty}</td>
                      <td className="p-3 text-[var(--qp-text)]">
                        {formatMoney(entryPrice)} → {formatMoney(exitPrice)}
                      </td>
                      <td className="p-3 text-[var(--qp-text-muted)] text-[11px]">{exitTimeFormatted}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[9.5px] font-semibold border ${
                            exitReason.includes('PROFIT')
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                              : exitReason.includes('STOP')
                              ? 'bg-rose-500/10 text-rose-500 dark:text-rose-400 border-rose-500/25'
                              : exitReason.includes('TIMEOUT') || exitReason.includes('STAGNATION')
                              ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
                              : 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border-[var(--qp-border)]'
                          }`}
                        >
                          {exitReason}
                        </span>
                      </td>
                      <td className={`p-3 text-right font-bold ${pnlColor}`}>{formatMoney(pnl)}</td>
                      <td
                        className={`p-3 text-right font-bold ${
                          rawPct === null
                            ? 'text-[var(--qp-text-muted)]'
                            : rawPct >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-500 dark:text-rose-400'
                        }`}
                      >
                        {formatMetric(rawPct, 2, '%', true, locale)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );

  // ── Render Risk & Friction Section ──
  const renderRiskAndFrictionSection = () => (
    <div className="space-y-4">
      {/* Execution Friction & Statutory Taxes */}
      {totalTradesVal !== null && totalTradesVal > 0 && (
        <ExecutionFrictionSection
          symbol={symbol}
          market={effectiveMarket === 'stocks' ? 'equity' : 'us_equity'}
          totalTrades={totalTradesVal ?? tradeList.length}
          initialCapital={initialCap}
          netReturnPct={totalReturnVal}
          netPnl={
            data.metrics?.finalEquity
              ? Number(data.metrics.finalEquity) - initialCap
              : (initialCap * (totalReturnVal ?? 0)) / 100
          }
          trades={tradeList}
        />
      )}

      {/* Market Microstructure Card */}
      <MarketMicrostructureCard
        market={effectiveMarket}
        symbol={symbol}
        metrics={{
          ...metrics,
          benchmark_beta: resolvedInvestorStats.benchmark_beta ?? metrics?.benchmark_beta,
          benchmark_alpha_pct: resolvedInvestorStats.benchmark_alpha_pct ?? metrics?.benchmark_alpha_pct,
        }}
        trades={tradeList}
        strategyConfig={strategyConfig}
        totalReturn={totalReturnVal}
        maxDrawdown={maxDrawdownVal}
        totalTrades={totalTradesVal}
      />

      {/* Swing Trading & Investor Rebalancing Profile */}
      <div className={`${panelClass} space-y-4`}>
        <div className="flex flex-wrap gap-2 items-center justify-between border-b border-[var(--qp-border)] pb-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#ff6a00]" />
            <h4 className="text-sm font-bold text-[var(--qp-text)]">Stock &amp; ETF Investor / Swing Profile</h4>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-sans bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border border-[var(--qp-border)]">
            Capital Efficiency &amp; Benchmark Attribution
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {[
            { label: 'Expectancy / Trade', val: resolvedInvestorStats.expectancy_pct, desc: 'Edge per trade', good: (v: number) => v > 0, suffix: '%' },
            { label: 'Payoff Ratio', val: resolvedInvestorStats.payoff_ratio, desc: 'Avg Win / |Avg Loss|', good: (v: number) => v >= 1.5 },
            { label: 'Market Exposure', val: resolvedInvestorStats.exposure_pct, desc: 'Time capital deployed', good: (v: number) => v > 0, suffix: '%' },
            { label: 'Recovery Span', val: resolvedInvestorStats.max_dd_duration_days, desc: 'Max calendar days underwater', good: (v: number) => v <= 60, isInt: true, suffix: 'd' },
            { label: 'Benchmark Beta', val: resolvedInvestorStats.benchmark_beta, desc: `vs ${isUsMarket ? 'SPY' : 'NIFTY 50'}`, good: (v: number) => v <= 1.1 },
            { label: 'Jensen Alpha', val: resolvedInvestorStats.benchmark_alpha_pct, desc: 'Annualized excess return', good: (v: number) => v > 0, suffix: '%' },
            { label: 'Information Ratio', val: resolvedInvestorStats.information_ratio, desc: 'Active return / tracking err', good: (v: number) => v >= 0.5 },
            resolvedInvestorStats.annualized_turnover_pct !== null
              ? { label: 'Annual Turnover', val: resolvedInvestorStats.annualized_turnover_pct, desc: 'Rebalance churn / yr', good: (v: number) => v <= 100, suffix: '%' }
              : { label: 'Ulcer Index', val: resolvedInvestorStats.ulcer_index, desc: 'Drawdown stress RMS', good: (v: number) => v < 5 },
          ].map(({ label, val, desc, good, isInt, suffix }) => {
            const hasVal = val !== null && val !== undefined;
            const isGood = hasVal && good(val as number);
            const isNegative = hasVal && (val as number) < 0;
            const displayVal = !hasVal
              ? '—'
              : formatMetric(val, isInt ? 0 : 2, suffix || '', false, locale);
            return (
              <div
                key={label}
                className="min-w-0 bg-[var(--qp-bg-secondary)] rounded-xl p-2.5 border border-[var(--qp-border)] flex flex-col justify-between h-[82px] hover:border-[var(--qp-border-hover)] transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="text-[10px] text-[var(--qp-text-muted)] uppercase tracking-wider font-bold truncate">
                    {label}
                  </div>
                  <div className="text-[9px] text-[var(--qp-text-dim)] truncate">{desc}</div>
                </div>
                <div
                  className={`pt-0.5 text-sm font-bold font-sans tabular-nums truncate ${
                    !hasVal
                      ? 'text-[var(--qp-text-dim)]'
                      : isGood
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : isNegative
                      ? 'text-rose-500 dark:text-rose-400'
                      : 'text-[var(--qp-text)]'
                  }`}
                >
                  {displayVal}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Extended Risk Analytics */}
      <div className={`${panelClass} space-y-4`}>
        <div className="flex flex-wrap gap-2 items-center justify-between border-b border-[var(--qp-border)] pb-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#ff6a00]" />
            <h4 className="text-sm font-bold text-[var(--qp-text)]">Extended Risk &amp; Tail Analytics</h4>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-sans bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border border-[var(--qp-border)]">
            11-Factor Distribution Profile
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {[
            { label: 'Sortino Ratio', val: resolvedQuantStats.sortino_ratio, desc: 'Downside risk', good: (v: number) => v >= 1 },
            { label: 'Calmar Ratio', val: resolvedQuantStats.calmar_ratio, desc: 'CAGR / Max DD', good: (v: number) => v >= 1 },
            { label: 'Omega Ratio', val: resolvedQuantStats.omega_ratio, desc: 'Gains / Losses', good: (v: number) => v >= 1 },
            { label: 'Tail Ratio', val: resolvedQuantStats.tail_ratio, desc: '|p95| / |p5|', good: (v: number) => v >= 1 },
            { label: 'Gain/Pain', val: resolvedQuantStats.gain_pain_ratio, desc: 'Sum+ / Sum|-|', good: (v: number) => v >= 1 },
            { label: 'CVaR 95%', val: resolvedQuantStats.cvar_95, desc: 'Loss past VaR', good: (v: number) => v > -0.05, isPct: true },
            { label: 'VaR 95%', val: resolvedQuantStats.var_95, desc: '95% daily loss', good: (v: number) => v > -0.05, isPct: true },
            { label: 'DD Duration', val: resolvedQuantStats.max_dd_duration_trades, desc: 'Trades underwater', good: (v: number) => v < 10, isInt: true },
            { label: 'Avg Trade %', val: resolvedQuantStats.avg_trade_return_pct, desc: 'Mean return', good: (v: number) => v > 0, suffix: '%' },
            { label: 'Skewness', val: resolvedQuantStats.skew, desc: 'Return lean', good: (v: number) => v >= 0 },
            { label: 'Kurtosis', val: resolvedQuantStats.kurtosis, desc: 'Tail thickness', good: (v: number) => v < 3 },
          ].map(({ label, val, desc, good, isPct, isInt, suffix }) => {
            const hasVal = val !== null && val !== undefined;
            const isGood = hasVal && good(val as number);
            const isNegative = hasVal && (val as number) < 0;
            const displayVal = !hasVal
              ? '—'
              : isPct
              ? formatMetric((val as number) * 100, 2, '%', false, locale)
              : formatMetric(val, isInt ? 0 : 2, suffix || '', false, locale);
            return (
              <div
                key={label}
                className="min-w-0 bg-[var(--qp-bg-secondary)] rounded-xl p-2.5 border border-[var(--qp-border)] flex flex-col justify-between h-[82px] hover:border-[var(--qp-border-hover)] transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="text-[10px] text-[var(--qp-text-muted)] uppercase tracking-wider font-bold truncate">
                    {label}
                  </div>
                  <div className="text-[9px] text-[var(--qp-text-dim)] truncate">{desc}</div>
                </div>
                <div
                  className={`pt-0.5 text-sm font-bold font-sans tabular-nums truncate ${
                    !hasVal
                      ? 'text-[var(--qp-text-dim)]'
                      : isGood
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : isNegative
                      ? 'text-rose-500 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {displayVal}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Diagnostic Sub-tabs: Monte Carlo | Market Regimes | WhiteBox Code */}
      <div className="space-y-4">
        <div className="flex items-center gap-1 p-1 bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] rounded-xl overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setProSubTab('monte_carlo')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
              proSubTab === 'monte_carlo'
                ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-2xs'
                : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
            }`}
          >
            <Activity className="w-3.5 h-3.5 text-[#ff6a00]" />
            <span>Monte Carlo (1,000 Paths)</span>
          </button>

          <button
            type="button"
            onClick={() => setProSubTab('regimes')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
              proSubTab === 'regimes'
                ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-2xs'
                : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-emerald-500" />
            <span>Market Regimes</span>
          </button>

          <button
            type="button"
            onClick={() => setProSubTab('whitebox')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
              proSubTab === 'whitebox'
                ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-2xs'
                : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
            }`}
          >
            <FileCode className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
            <span>WhiteBox Code</span>
          </button>

          {initialProSubTab === 'options' && (
            <button
              type="button"
              onClick={() => setProSubTab('options')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                proSubTab === 'options'
                  ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-2xs'
                  : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
              }`}
            >
              <Activity className="w-3.5 h-3.5 text-amber-500" />
              <span>IV Surface</span>
            </button>
          )}
        </div>

        {/* Monte Carlo */}
        {proSubTab === 'monte_carlo' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { label: 'Risk of Ruin', value: monteCarloData.riskOfRuin ?? null, detail: 'Paths losing >=30% capital', suffix: '%' },
                { label: 'P95 Max Drawdown', value: monteCarloData.p95MaxDrawdown ?? null, detail: '95th percentile loss', suffix: '%' },
                { label: 'Median Max DD', value: monteCarloData.p50MaxDrawdown ?? null, detail: '50th percentile loss', suffix: '%' },
                { label: 'P5 Max Drawdown', value: monteCarloData.p5MaxDrawdown ?? null, detail: '5th percentile loss', suffix: '%' },
              ].map(({ label, value, detail, suffix }) => (
                <div
                  key={label}
                  className="min-w-0 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3 flex flex-col justify-between h-[108px]"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--qp-text-muted)] font-bold truncate">
                      {label}
                    </div>
                    <p className="text-[10px] leading-tight text-[var(--qp-text-dim)] line-clamp-2">{detail}</p>
                  </div>
                  <div className="text-lg font-bold font-sans tabular-nums text-[var(--qp-text)] truncate">
                    {value !== null && value !== undefined ? (
                      formatMetric(value, 2, suffix, false, locale)
                    ) : (
                      <span className="text-[var(--qp-text-dim)] text-sm">—</span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className={`${panelClass} space-y-4`}>
              <div className="flex flex-wrap items-center justify-between border-b border-[var(--qp-border)] pb-3 gap-3">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#ff6a00]" />
                  <h4 className="text-sm font-bold text-[var(--qp-text)]">Monte Carlo Pointwise Equity Percentiles</h4>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs font-sans">
                  <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                    <span className="w-3 h-0.5 bg-emerald-500 rounded-full inline-block" /> P95 Optimistic
                  </span>
                  <span className="flex items-center gap-1.5 text-[#ff6a00] font-medium">
                    <span className="w-3 h-0.5 bg-[#ff6a00] rounded-full inline-block" /> Median
                  </span>
                  <span className="flex items-center gap-1.5 text-rose-500 dark:text-rose-400 font-medium">
                    <span className="w-3 h-0.5 bg-rose-500 rounded-full inline-block" /> P5 Pessimistic
                  </span>
                </div>
              </div>

              {monteCarloData.simulationCones && monteCarloData.simulationCones.length > 0 ? (
                <div className="w-full h-[300px] pt-2">
                  <ResponsiveContainer width="100%" height={300}>
                    <LineChart data={monteCarloData.simulationCones} margin={{ top: 10, right: 20, left: 10, bottom: 10 }}>
                      <CartesianGrid strokeDasharray="2 2" stroke="var(--qp-border)" />
                      <XAxis
                        dataKey="tradeIndex"
                        stroke="var(--qp-text-muted)"
                        fontSize={11}
                        tick={axisTick}
                        axisLine={{ stroke: 'var(--qp-border)' }}
                      />
                      <YAxis
                        stroke="var(--qp-text-muted)"
                        fontSize={11}
                        tick={axisTick}
                        axisLine={{ stroke: 'var(--qp-border)' }}
                        tickFormatter={(val) => `${currencySymbol}${(Number(val) / 1000).toFixed(0)}k`}
                      />
                      <Tooltip contentStyle={tooltipStyle} formatter={(val: any) => formatMoney(val)} />
                      <Line type="linear" dataKey="p95" stroke="#10b981" strokeWidth={2} dot={false} isAnimationActive={false} name="P95 Optimistic" />
                      <Line type="linear" dataKey="median" stroke="#ff6a00" strokeWidth={2.4} dot={false} isAnimationActive={false} name="Median Path" />
                      <Line type="linear" dataKey="p5" stroke="#f43f5e" strokeWidth={2} dot={false} isAnimationActive={false} name="P5 Pessimistic" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="w-full h-[220px] flex flex-col items-center justify-center rounded-xl bg-[var(--qp-bg-secondary)]/50 border border-dashed border-[var(--qp-border)] p-6 text-center space-y-2">
                  <Activity className="w-6 h-6 text-[var(--qp-text-muted)]" />
                  <div className="text-sm font-bold text-[var(--qp-text)]">Awaiting Backtest Execution</div>
                  <p className="text-xs text-[var(--qp-text-muted)] max-w-sm">
                    Run a strategy backtest with at least 2 closed trades to bootstrap 1,000 Monte Carlo return paths.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Market Regimes */}
        {proSubTab === 'regimes' && (
          <div className="space-y-4">
            {regimesData.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {regimesData.map((reg) => {
                  const isBull = reg.regime === 'BULL_TREND';
                  const isBear = reg.regime === 'BEAR_TREND';
                  const title = isBull ? 'BULL TRENDING' : isBear ? 'BEAR TRENDING' : 'SIDEWAYS CHOP';
                  const badgeColor = isBull
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-400'
                    : isBear
                    ? 'bg-rose-500/10 border-rose-500/25 text-rose-500 dark:text-rose-400'
                    : 'bg-amber-500/10 border-amber-500/25 text-amber-600 dark:text-amber-400';
                  return (
                    <div key={reg.regime} className={`${panelClass} space-y-3`}>
                      <div className="flex items-center justify-between">
                        <span className={`px-2.5 py-1 rounded-lg text-xs font-sans font-bold border ${badgeColor} flex items-center gap-1.5`}>
                          {isBull && <TrendingUp className="w-3.5 h-3.5" />}
                          {isBear && <TrendingDown className="w-3.5 h-3.5" />}
                          {!isBull && !isBear && <Activity className="w-3.5 h-3.5" />}
                          {title}
                        </span>
                        <span className="text-xs font-sans tabular-nums text-[var(--qp-text-muted)]">
                          {formatMetric(reg.tradeCount, 0, '', false, locale)} Trades
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--qp-border)]">
                        <div>
                          <div className="text-[10px] font-sans text-[var(--qp-text-dim)] uppercase">Win Rate</div>
                          <div className="text-lg font-semibold font-sans tabular-nums text-[var(--qp-text)]">
                            {formatMetric(reg.winRate, 1, '%', false, locale)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-sans text-[var(--qp-text-dim)] uppercase">Net P&amp;L</div>
                          <div
                            className={`text-lg font-semibold font-sans tabular-nums ${
                              reg.netPnl >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500 dark:text-rose-400'
                            }`}
                          >
                            {formatMoney(reg.netPnl)}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="w-full h-[180px] flex flex-col items-center justify-center rounded-xl bg-[var(--qp-bg-secondary)]/50 border border-dashed border-[var(--qp-border)] p-6 text-center space-y-2">
                <Layers className="w-6 h-6 text-emerald-500" />
                <div className="text-sm font-bold text-[var(--qp-text)]">No Regime Data Yet</div>
                <p className="text-xs text-[var(--qp-text-muted)] max-w-sm">
                  Run a backtest to classify trades into Bull Trend, Bear Trend, and Sideways Chop regimes.
                </p>
              </div>
            )}
          </div>
        )}

        {/* WhiteBox Python Code */}
        {proSubTab === 'whitebox' && <WhiteBoxPanel strategyConfig={strategyConfig} generatedCode={generatedCode} />}

        {/* Optional IV Surface */}
        {proSubTab === 'options' && <IVPercentilePanel symbol={symbol} onStrikeSelected={onStrikeSelected} />}
      </div>

      {/* Institutional Desk Telemetry (when available) */}
      {effectiveIsInstitutional && backtestResultsForInstitutional && (
        <InstitutionalTearsheet
          results={backtestResultsForInstitutional}
          isLocked={false}
          loading={loading}
          hideTradeLog={true}
        />
      )}
    </div>
  );

  return (
    <div
      className={`min-w-0 ${
        className?.includes('border-0') ? '' : 'bg-[var(--qp-surface)] border border-[var(--qp-border)]'
      } rounded-xl sm:rounded-2xl p-1.5 sm:p-4 space-y-4 tabular-nums ${className}`}
    >
      {/* Sticky Summary Header */}
      <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 pb-2.5 pt-1 bg-[var(--qp-surface)]/95 backdrop-blur-xs border-b border-[var(--qp-border)]">
        {/* Left: Run Summary */}
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-2 h-2 rounded-full shrink-0 ${isBacktested ? 'bg-emerald-500' : 'bg-amber-500'}`} />
          <span className="text-xs font-semibold text-[var(--qp-text)] truncate">
            {normSelectedPeriod === '3mo' ? '3M' : normSelectedPeriod.toUpperCase()} Backtest · {symbol}
          </span>
          <span className="text-[11px] font-sans text-[var(--qp-text-dim)] hidden sm:inline">
            · {currencySymbol}
            {initialCap.toLocaleString(locale)} capital
          </span>
          {(data as any)?.data_provenance || (data as any)?.dataProvenance ? (
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                String((data as any).data_provenance || (data as any).dataProvenance).includes('MODELLED')
                  ? 'bg-amber-500/10 text-amber-500 border-amber-500/30'
                  : 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'
              }`}
            >
              {String((data as any).data_provenance || (data as any).dataProvenance).replace(/_/g, ' ')}
            </span>
          ) : null}
        </div>

        {/* Right: Clean Analytical Section Tabs + Primary & Export Actions */}
        <div className="flex items-center gap-1.5 flex-wrap ml-auto">
          {!hideTierSwitcher && (
            <div
              role="tablist"
              aria-label="Tearsheet Sections"
              className="inline-flex items-center p-0.5 bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] rounded-lg gap-0.5 text-xs"
            >
              {(
                [
                  { id: 'overview', label: 'Overview' },
                  { id: 'trades', label: `Trades${tradeList.length > 0 ? ` (${tradeList.length})` : ''}` },
                  { id: 'risk', label: 'Risk & Friction' },
                ] as const
              ).map((tab) => {
                const active = activeSection === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSectionChange(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                      active
                        ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-2xs'
                        : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}

          {onDeployPaper && (
            <button
              type="button"
              onClick={onDeployPaper}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer bg-[#ff6a00] hover:bg-[#e55f00] text-white shrink-0"
            >
              <Rocket className="w-3.5 h-3.5" />
              <span>Deploy to Paper</span>
            </button>
          )}

          {onViewInChart && (
            <button
              type="button"
              onClick={onViewInChart}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] border border-[var(--qp-border)] shrink-0"
              title="Inspect trades on Candlestick Chart"
            >
              <LineChartIcon className="w-3.5 h-3.5 text-[#ff6a00]" />
              <span className="hidden sm:inline">View on Chart</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsDownloadModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] border border-[var(--qp-border)] shrink-0"
            title="Export Research Tearsheet PDF"
          >
            <FileDown className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Section Content */}
      {hideTierSwitcher ? (
        <div className="space-y-5">
          {renderOverviewSection()}
          {renderRiskAndFrictionSection()}
          {renderTradesSection()}
        </div>
      ) : (
        <>
          {activeSection === 'overview' && <div className="space-y-4">{renderOverviewSection()}</div>}
          {activeSection === 'trades' && <div className="space-y-4">{renderTradesSection()}</div>}
          {activeSection === 'risk' && <div className="space-y-4">{renderRiskAndFrictionSection()}</div>}
        </>
      )}

      {/* PDF / HTML Export Modal */}
      <TearsheetDownloadModal
        isOpen={isDownloadModalOpen}
        onClose={() => setIsDownloadModalOpen(false)}
        tearsheetData={tearsheetData}
        strategyConfig={strategyConfig}
        selectedPeriod={selectedPeriod}
      />
    </div>
  );
}

export default AnalyticsTearsheetView;
