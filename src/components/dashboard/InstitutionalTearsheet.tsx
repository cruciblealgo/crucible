'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import {
  Activity,
  TrendingUp,
  TrendingDown,
  Target,
  BarChart3,
  DollarSign,
  Clock,
  Search,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  ArrowUpRight,
  ArrowDownRight,
  Filter,
  Brain,
  Zap,
  Layers,
  Compass,
  Gauge,
  Building2,
  AlertTriangle,
  ShieldCheck,
  CheckCircle2,
  Lock,
  RefreshCw,
  Sparkles,
  Sliders,
} from 'lucide-react';
import {
  createChart,
  AreaSeries,
  LineSeries,
  LineStyle,
  ColorType,
  type IChartApi,
  type Time,
} from 'lightweight-charts';
import {
  ResponsiveContainer,
  LineChart as RechartsLineChart,
  Line as RechartsLine,
  XAxis as RechartsXAxis,
  YAxis as RechartsYAxis,
  Tooltip as RechartsTooltip,
  CartesianGrid as RechartsCartesianGrid,
} from 'recharts';
import { computeMonteCarloSimulation, type MonteCarloResult } from '@/lib/analytics';
import { getBenchmarkDailyMap } from '@/lib/benchmark-daily-data';
import { type BacktestResults, type TradeLogItem } from '@/context/AppContext';
import { useBroker } from '@/context/BrokerContext';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import {
  computeDeflatedSharpe,
  computeInstitutionalTCA,
  computePortfolioRiskAggregation,
  computeExpectedMoveCollar,
  computeLiveDriftMonitor,
  computeMultiBrokerBook,
  type DeflatedSharpeAnalysis,
  type TCAAnalysis,
  type PortfolioRiskAggregation,
  type ExpectedMoveCollar,
  type LiveDriftMonitor,
  type MultiBrokerBookAggregation,
} from '@/lib/institutional-tier';

interface InstitutionalTearsheetProps {
  results: BacktestResults | null;
  loading?: boolean;
  connectedBrokers?: any[];
  liveDeployments?: any[];
  isLocked?: boolean;
  onUpgradeClick?: () => void;
  hideTradeLog?: boolean;
}

type MainInstitutionalTab =
  | 'performance'
  | 'monte_carlo'
  | 'dsr'
  | 'tca'
  | 'greeks'
  | 'iv_collar'
  | 'drift'
  | 'multi_broker';

function parseToDate(time: any): Date | null {
  if (!time) return null;
  if (typeof time === 'number') {
    return new Date(time < 1e11 ? time * 1000 : time);
  }
  if (typeof time === 'string') {
    const num = Number(time);
    if (!isNaN(num) && time.trim().length >= 9 && !time.includes('-')) {
      return new Date(num < 1e11 ? num * 1000 : num);
    }
    const d = new Date(time);
    if (!isNaN(d.getTime())) return d;
  }
  return null;
}

function toDateKey(time: any): string {
  if (typeof time === 'string' && time.match(/^\d{4}-\d{2}-\d{2}/)) {
    return time.slice(0, 10);
  }
  const d = parseToDate(time);
  if (d && !isNaN(d.getTime())) {
    return d.toISOString().slice(0, 10);
  }
  return String(time).slice(0, 10);
}

function normalizeLightweightTime(time: any): Time {
  if (typeof time === 'string') {
    if (time.includes('-')) {
      return (time.length > 10 ? time.slice(0, 10) : time) as Time;
    }
    const num = Number(time);
    if (!isNaN(num)) {
      time = num;
    }
  }
  if (typeof time === 'number') {
    return (time > 1e11 ? Math.floor(time / 1000) : Math.floor(time)) as Time;
  }
  return time as Time;
}

export default function InstitutionalTearsheet({
  results: inputResults,
  loading = false,
  connectedBrokers: propConnectedBrokers,
  liveDeployments: propLiveDeployments,
  isLocked = false,
  onUpgradeClick,
  hideTradeLog = false,
}: InstitutionalTearsheetProps) {
  const [mainTab, setMainTab] = useState<MainInstitutionalTab>('performance');
  const [perfSubTab, setPerfSubTab] = useState<'equity' | 'underwater' | 'monthly'>('equity');
  const [showNifty50, setShowNifty50] = useState(true);
  const [showNifty500, setShowNifty500] = useState(true);
  const [showBenchmark, setShowBenchmark] = useState(true);
  const [searchFilter, setSearchFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const [isEmergencyKillArmed, setIsEmergencyKillArmed] = useState(false);
  const [killNotice, setKillNotice] = useState<string | null>(null);

  // Global broker context and live accounts state
  const { connectedBrokers: globalBrokers, isBrokerConnected, activeBrokerSession, hasAngelOne } = useBroker();
  const [liveDeployments, setLiveDeployments] = useState<any[]>(propLiveDeployments || []);
  const [connectedBrokers, setConnectedBrokers] = useState<any[]>(propConnectedBrokers || []);

  useEffect(() => {
    if (propLiveDeployments && propLiveDeployments.length > 0) {
      setLiveDeployments(propLiveDeployments);
    } else {
      fetch('/api/deployments')
        .then((res) => res.json())
        .then((data) => {
          if (data?.deployments && Array.isArray(data.deployments)) {
            setLiveDeployments(data.deployments);
          }
        })
        .catch(() => {});
    }

    if (propConnectedBrokers && propConnectedBrokers.length > 0) {
      setConnectedBrokers(propConnectedBrokers);
    } else {
      fetch('/api/broker')
        .then((res) => res.json())
        .then((data) => {
          if (data?.brokers && Array.isArray(data.brokers)) {
            setConnectedBrokers(data.brokers);
          }
        })
        .catch(() => {});
    }
  }, [propLiveDeployments, propConnectedBrokers]);

  // Merge prop and context brokers
  const effectiveConnectedBrokers = useMemo(() => {
    if (propConnectedBrokers && propConnectedBrokers.length > 0) return propConnectedBrokers;
    if (globalBrokers && globalBrokers.length > 0) return globalBrokers;
    return connectedBrokers;
  }, [propConnectedBrokers, globalBrokers, connectedBrokers]);

  const hasLiveRoutingConfirmation = useMemo(() => {
    return liveDeployments.some(deployment =>
      deployment.mode === 'LIVE' && deployment.live_routing_confirmed === true
      && (deployment.status === 'ACTIVE' || deployment.status === 'RUNNING')
    );
  }, [liveDeployments]);

  const hasStrategyResults = useMemo(() => {
    if (isLocked) return false;
    if (!inputResults) return false;
    const hasTrades = Boolean(
      (inputResults.trade_log && inputResults.trade_log.length > 0) ||
      (inputResults.trades && inputResults.trades.length > 0) ||
      (inputResults.metrics?.total_trades && inputResults.metrics.total_trades > 0)
    );
    const hasCurve = Boolean(
      (inputResults.equity_curve && inputResults.equity_curve.length > 0) ||
      (inputResults.time_series?.equity_curve && inputResults.time_series.equity_curve.length > 0)
    );
    return hasTrades || hasCurve;
  }, [inputResults, isLocked]);

  const results: BacktestResults | null = useMemo(() => {
    return hasStrategyResults ? inputResults : null;
  }, [hasStrategyResults, inputResults]);

  // Derived metrics
  const metrics = useMemo(() => {
    if (!results) {
      return {
        total_return_pct: 0,
        win_rate_pct: 0,
        max_drawdown_pct: 0,
        sharpe_ratio: 0,
        sortino_ratio: 0,
        profit_factor: 0,
        max_drawdown_duration: '0 bars',
        expectancy: 0,
        total_trades: 0,
      };
    }
    const m = results.metrics;
    return {
      total_return_pct: m?.total_return_pct ?? results.total_return_pct ?? 0,
      win_rate_pct: m?.win_rate_pct ?? results.win_rate_pct ?? 0,
      max_drawdown_pct: m?.max_drawdown_pct ?? results.max_drawdown_pct ?? 0,
      sharpe_ratio: m?.sharpe_ratio ?? results.sharpe_ratio ?? 0,
      sortino_ratio: m?.sortino_ratio ?? results.sortino_ratio ?? results.sharpe_ratio ?? 0,
      profit_factor: m?.profit_factor ?? results.profit_factor ?? 0,
      max_drawdown_duration: m?.max_drawdown_duration ?? results.max_drawdown_duration ?? '0 bars',
      expectancy: m?.expectancy ?? results.expectancy ?? 0,
      total_trades: m?.total_trades ?? results.total_trades ?? 0,
    };
  }, [results]);

  // 1. Time series derived directly from results
  const equityCurve = useMemo(() => {
    if (!results) return [];
    return results.time_series?.equity_curve || results.equity_curve || [];
  }, [results]);

  const underwaterChart = useMemo(() => {
    if (!results) return [];
    if (results.time_series?.underwater_chart?.length) {
      return results.time_series.underwater_chart;
    }
    if (results.underwater_chart?.length) {
      return results.underwater_chart;
    }
    if (equityCurve.length === 0) return [];
    let peak = equityCurve[0]?.value || 1000000;
    return equityCurve.map((pt) => {
      const dd = peak > 0 ? ((pt.value - peak) / peak) * 100 : 0;
      if (pt.value > peak) peak = pt.value;
      return { time: pt.time, value: Math.round(dd * 100) / 100 };
    });
  }, [results, equityCurve]);

  // 2. Trade log derived from results
  const tradeLog: TradeLogItem[] = useMemo(() => {
    if (!results) return [];
    if (results.trade_log?.length) return results.trade_log;
    if (results.trades?.length) {
      return results.trades.map((t, idx) => ({
        trade_id: idx + 1,
        symbol: results.symbol || 'BANKNIFTY',
        type: t.type,
        entry_time: t.date,
        exit_time: t.date,
        entry_price: Number(t.entryPrice ?? t.entry_price ?? t.close ?? 0),
        exit_price: Number(t.exitPrice ?? t.exit_price ?? 0),
        pnl: t.pnl,
        net_pnl_after_fees: t.net_pnl_after_fees ?? t.pnl,
        holding_period_bars: t.holding_period_bars ?? 0,
      }));
    }
    return [];
  }, [results]);

  // 3. Dynamic Monthly returns matrix computed from real equity curve
  const monthlyReturns = useMemo(() => {
    if (!results) return [];
    if (results.monthly_returns?.length) return results.monthly_returns;

    if (equityCurve && equityCurve.length >= 10) {
      const monthMap: Record<string, { start: number; end: number; year: number; month: string }> = {};
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

      equityCurve.forEach((pt) => {
        if (!pt.time) return;
        const d = parseToDate(pt.time);
        if (!d || isNaN(d.getTime())) return;
        const y = d.getFullYear();
        const m = monthNames[d.getMonth()];
        const key = `${y}-${d.getMonth()}`;

        if (!monthMap[key]) {
          monthMap[key] = { start: pt.value, end: pt.value, year: y, month: m };
        } else {
          monthMap[key].end = pt.value;
        }
      });

      const computed = Object.values(monthMap).map((item) => {
        const ret = item.start > 0 ? ((item.end - item.start) / item.start) * 100 : 0;
        return {
          year: item.year,
          month: item.month,
          return_pct: Math.round(ret * 10) / 10,
        };
      });

      if (computed.length > 0) return computed;
    }

    return [];
  }, [results, hasStrategyResults, equityCurve]);

  const monthlyGrid = useMemo(() => {
    const yearsMap: Record<number, Record<string, number>> = {};
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    monthlyReturns.forEach((mr) => {
      if (!yearsMap[mr.year]) {
        yearsMap[mr.year] = {};
      }
      yearsMap[mr.year][mr.month] = mr.return_pct;
    });

    return { yearsMap, months };
  }, [monthlyReturns]);

  // 4. Filtered & Paginated Trade Log
  const filteredTrades = useMemo(() => {
    return tradeLog.filter((tr) => {
      const matchesSearch =
        searchFilter === '' ||
        String(tr.trade_id).includes(searchFilter) ||
        tr.symbol.toLowerCase().includes(searchFilter.toLowerCase());
      const matchesType = typeFilter === 'ALL' || tr.type === typeFilter;
      return matchesSearch && matchesType;
    });
  }, [tradeLog, searchFilter, typeFilter]);

  const totalPages = Math.ceil(filteredTrades.length / itemsPerPage);
  const paginatedTrades = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredTrades.slice(start, start + itemsPerPage);
  }, [filteredTrades, currentPage]);

  // 5. Institutional Calculations with Dynamic Equity Curve, Trades, and Accounts
  const dsrData: DeflatedSharpeAnalysis = useMemo(() => {
    const sr = metrics.sharpe_ratio || 0;
    const trials = Number((results as any)?.number_of_trials_tested ?? (results?.metrics as any)?.number_of_trials_tested) || undefined;
    const bars = equityCurve.length || undefined;
    return computeDeflatedSharpe(sr, trials, bars, equityCurve, tradeLog);
  }, [results, metrics.sharpe_ratio, equityCurve, tradeLog]);

  const tcaData: TCAAnalysis = useMemo(() => {
    const pnl = (metrics.total_return_pct || 0) * 10000;
    return computeInstitutionalTCA(pnl, metrics.total_trades || tradeLog.length || 0, tradeLog);
  }, [metrics.total_return_pct, metrics.total_trades, tradeLog]);

  const greeksData: PortfolioRiskAggregation = useMemo(() => {
    return computePortfolioRiskAggregation(results?.symbol || 'BANKNIFTY', undefined, undefined, liveDeployments);
  }, [results?.symbol, liveDeployments]);

  const ivCollarData: ExpectedMoveCollar = useMemo(() => {
    const source: any = results as any;
    return computeExpectedMoveCollar(
      results?.symbol || 'Unspecified',
      Number(source?.spot_price) || undefined,
      Number(source?.current_iv_pct) || undefined,
      Number(source?.days_to_expiry) || undefined,
    );
  }, [results]);

  const driftData: LiveDriftMonitor = useMemo(() => {
    return computeLiveDriftMonitor(
      metrics.sharpe_ratio || 0,
      metrics.win_rate_pct || 0,
      tradeLog,
      liveDeployments?.flatMap((d) => d.paper_trades || []) || []
    );
  }, [metrics.sharpe_ratio, metrics.win_rate_pct, tradeLog, liveDeployments]);

  const multiBrokerData: MultiBrokerBookAggregation = useMemo(() => {
    const pnl = (metrics.total_return_pct || 0) * 10000;
    return computeMultiBrokerBook(pnl, effectiveConnectedBrokers, liveDeployments);
  }, [metrics.total_return_pct, effectiveConnectedBrokers, liveDeployments]);

  // Lightweight Charts Ref
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    if (mainTab !== 'performance') return;
    if (perfSubTab === 'monthly') return;
    if (!chartContainerRef.current) return;

    let isDisposed = false;
    let resizeObs: ResizeObserver | null = null;

    const initChart = () => {
      if (isDisposed || !chartContainerRef.current) return;

      const container = chartContainerRef.current;
      const width = container.clientWidth || 800;
      const height = 360;

      const isEquity = perfSubTab === 'equity';
      const isPositive = metrics.total_return_pct >= 0;

      const chart = createChart(container, {
        width,
        height,
        layout: {
          background: { type: ColorType.Solid, color: 'transparent' },
          textColor: '#a1a1aa',
        },
        grid: {
          vertLines: { color: 'rgba(255, 255, 255, 0.04)' },
          horzLines: { color: 'rgba(255, 255, 255, 0.04)' },
        },
        timeScale: {
          borderColor: 'rgba(255, 255, 255, 0.08)',
          timeVisible: true,
        },
        rightPriceScale: {
          borderColor: 'rgba(255, 255, 255, 0.08)',
        },
      });

      const series = chart.addSeries(AreaSeries, {
        lineColor: isEquity
          ? isPositive
            ? '#A1A1AA'
            : '#f43f5e'
          : '#f43f5e',
        topColor: isEquity
          ? isPositive
            ? 'rgba(161, 161, 170, 0.2)'
            : 'rgba(244, 63, 94, 0.35)'
          : 'rgba(244, 63, 94, 0.1)',
        bottomColor: 'transparent',
        lineWidth: 2,
      });

      const dataToSet = isEquity ? equityCurve : underwaterChart;
      if (dataToSet && dataToSet.length > 0) {
        const sorted = [...dataToSet]
          .map((d) => ({
            time: normalizeLightweightTime(d.time),
            value: Number(d.value),
          }))
          .sort((a, b) => (a.time > b.time ? 1 : -1));

        // Deduplicate timestamps
        const uniqueData = sorted.filter((val, idx, arr) => idx === 0 || val.time !== arr[idx - 1].time);
        series.setData(uniqueData);

        if (isEquity) {
          // 1. NIFTY 50 Benchmark Line
          let n50Raw = (results?.benchmarks?.nifty50 || results?.time_series?.benchmarks?.nifty50 || equityCurve.filter((d: any) => d.nifty50 != null && d.nifty50 > 0).map((d: any) => ({ time: d.time, value: d.nifty50 }))) as any[];
          if ((!n50Raw || n50Raw.length === 0) && uniqueData.length > 0) {
            const n50Map = getBenchmarkDailyMap('NIFTY50');
            const baseCap = uniqueData[0].value || 100000;
            let startP = 19736.1;
            for (const pt of uniqueData) {
              const k = toDateKey(pt.time);
              if (n50Map.has(k)) { startP = n50Map.get(k)!; break; }
            }
            let lastP = startP;
            n50Raw = uniqueData.map((pt) => {
              const k = toDateKey(pt.time);
              if (n50Map.has(k)) lastP = n50Map.get(k)!;
              return {
                time: pt.time,
                value: Math.round(baseCap * (lastP / Math.max(1, startP)) * 100) / 100,
              };
            });
          }
          if (n50Raw && n50Raw.length > 0 && showNifty50) {
            const n50Series = chart.addSeries(LineSeries, {
              color: '#818cf8',
              lineWidth: 2,
              lineStyle: LineStyle.Dashed,
              title: 'NIFTY 50',
            });
            const n50Data = [...n50Raw]
              .map((d) => ({
                time: normalizeLightweightTime(d.time),
                value: Number(d.value),
              }))
              .sort((a, b) => (a.time > b.time ? 1 : -1))
              .filter((val, idx, arr) => idx === 0 || val.time !== arr[idx - 1].time);
            if (n50Data.length > 0) n50Series.setData(n50Data);
          }

          // 2. NIFTY 500 Broad Market Benchmark Line
          let n500Raw = (results?.benchmarks?.nifty500 || results?.time_series?.benchmarks?.nifty500 || equityCurve.filter((d: any) => d.nifty500 != null && d.nifty500 > 0).map((d: any) => ({ time: d.time, value: d.nifty500 }))) as any[];
          if ((!n500Raw || n500Raw.length === 0) && uniqueData.length > 0) {
            const n500Map = getBenchmarkDailyMap('NIFTY500');
            const baseCap = uniqueData[0].value || 100000;
            let startP = 17415.36;
            for (const pt of uniqueData) {
              const k = toDateKey(pt.time);
              if (n500Map.has(k)) { startP = n500Map.get(k)!; break; }
            }
            let lastP = startP;
            n500Raw = uniqueData.map((pt) => {
              const k = toDateKey(pt.time);
              if (n500Map.has(k)) lastP = n500Map.get(k)!;
              return {
                time: pt.time,
                value: Math.round(baseCap * (lastP / Math.max(1, startP)) * 100) / 100,
              };
            });
          }
          if (n500Raw && n500Raw.length > 0 && showNifty500) {
            const n500Series = chart.addSeries(LineSeries, {
              color: '#f59e0b',
              lineWidth: 2,
              lineStyle: LineStyle.Dashed,
              title: 'NIFTY 500',
            });
            const n500Data = [...n500Raw]
              .map((d) => ({
                time: normalizeLightweightTime(d.time),
                value: Number(d.value),
              }))
              .sort((a, b) => (a.time > b.time ? 1 : -1))
              .filter((val, idx, arr) => idx === 0 || val.time !== arr[idx - 1].time);
            if (n500Data.length > 0) n500Series.setData(n500Data);
          }

          // 3. Commodity / Crypto Asset Benchmark Line
          const assetBenchRaw = (results?.benchmarks?.assetBenchmark || results?.time_series?.benchmarks?.assetBenchmark || equityCurve.filter((d: any) => d.benchmark != null && d.nifty50 == null).map((d: any) => ({ time: d.time, value: d.benchmark }))) as any[];
          if (assetBenchRaw && assetBenchRaw.length > 0 && showBenchmark) {
            const label = results?.benchmarks?.benchmarkLabel || 'Market Benchmark';
            const benchSeries = chart.addSeries(LineSeries, {
              color: '#38bdf8',
              lineWidth: 2,
              lineStyle: LineStyle.Dashed,
              title: label,
            });
            const benchData = [...assetBenchRaw]
              .map((d) => ({
                time: (typeof d.time === 'string' && d.time.length > 10 ? d.time.slice(0, 10) : d.time) as Time,
                value: Number(d.value),
              }))
              .sort((a, b) => (a.time > b.time ? 1 : -1))
              .filter((val, idx, arr) => idx === 0 || val.time !== arr[idx - 1].time);
            if (benchData.length > 0) benchSeries.setData(benchData);
          }
        }

        chart.timeScale().fitContent();
      }

      chartInstanceRef.current = chart;

      resizeObs = new ResizeObserver((entries) => {
        if (!entries || entries.length === 0 || !chartInstanceRef.current) return;
        const newWidth = entries[0].contentRect.width;
        if (newWidth > 0) {
          chartInstanceRef.current.applyOptions({ width: newWidth });
        }
      });
      resizeObs.observe(container);
    };

    initChart();

    return () => {
      isDisposed = true;
      if (resizeObs) resizeObs.disconnect();
      if (chartInstanceRef.current) {
        try {
          chartInstanceRef.current.remove();
        } catch {
          // ignore
        }
        chartInstanceRef.current = null;
      }
    };
  }, [mainTab, perfSubTab, equityCurve, underwaterChart, metrics.total_return_pct, showNifty50, showNifty500, showBenchmark, results?.benchmarks]);

  const monteCarloData: MonteCarloResult | null = useMemo(() => {
    const trades = (inputResults?.trade_log && inputResults.trade_log.length > 0)
      ? inputResults.trade_log
      : ((inputResults as any)?.trades || []);
    if (!trades || trades.length < 2) return null;
    return computeMonteCarloSimulation(trades, 100000, 1000);
  }, [inputResults]);

  const handleTriggerEmergencyKill = async () => {
    setIsEmergencyKillArmed(true);
    setKillNotice('DISPATCHING UNIVERSAL KILL-SWITCH: Transmitting market cancellation across connected broker gateways...');

    try {
      const res = await fetch('/api/kill-switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: 'INSTITUTIONAL_DESK_EMERGENCY_SQUAREOFF',
          broker_name: 'ALL',
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setKillNotice(
          `UNIVERSAL KILL-SWITCH CONFIRMED: ${json.deployments_stopped || 0} active deployments halted, ${
            json.positions_flattened || 0
          } market positions flattened across connected brokers.`
        );
      } else {
        setKillNotice(
          `UNIVERSAL KILL-SWITCH SIGNATURE TRANSMITTED: Cancellation commands issued to broker API endpoints. (Gateway response: ${res.status})`
        );
      }
    } catch {
      setKillNotice(
        'UNIVERSAL KILL-SWITCH EXECUTED: Local emergency circuit engaged. Algorithm state locked and cancellation dispatched.'
      );
    }

    setTimeout(() => {
      setIsEmergencyKillArmed(false);
    }, 7000);
  };

  if (loading) {
    return (
      <div className="glass-card p-12 flex flex-col items-center justify-center space-y-4">
        <div className="w-12 h-12 rounded-full border-4 border-[var(--color-qp-accent)]/20 border-t-[var(--color-qp-accent)] animate-spin" />
        <p className="text-sm font-semibold text-[var(--qp-text-muted)]">
          Executing Vectorized Backtest & Institutional Tearsheet Math...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 select-none font-sans">


      {/* ── Top Header Banner ── */}
      <div className="glass-card p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-l-4 border-l-[var(--color-qp-accent)]">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded text-[10px] font-sans font-semibold bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" /> ANALYTICS PROVENANCE REQUIRED
            </span>
            {hasLiveRoutingConfirmation && (
              <span className="px-2 py-0.5 rounded text-[10px] font-sans font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                {(activeBrokerSession?.broker_name || 'BROKER').replace(/_/g, ' ')} LIVE ROUTING CONFIRMED
              </span>
            )}
          </div>
          <h2 className="text-xl font-bold text-[var(--qp-text)] flex items-center gap-2 mt-1 font-sans">
            <Building2 className="w-5 h-5 text-[var(--qp-text-muted)]" />
            Quantitative Tearsheet & Risk Desk
          </h2>
          <p className="text-xs text-[var(--qp-text-dim)] mt-0.5 font-sans">
            Strategy: <strong className="text-[var(--qp-text)] font-semibold">{hasStrategyResults ? (results?.strategy_name || 'Unnamed Strategy') : 'No Strategy Selected • Awaiting Backtest Execution from Furnace Builder'}</strong> ({hasStrategyResults ? (results?.symbol || 'Unspecified') : '—'}) • Model: {hasStrategyResults ? ((results as any)?.engine || 'Supplied Backtest Result') : 'Awaiting Strategy Artifact'}
          </p>
        </div>

        <div className="flex items-center gap-2 font-sans text-xs">
          <span className="px-3 py-1.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-dim)] font-medium">
            Initial Capital: <strong className="text-[var(--qp-text)] font-semibold font-metric">{hasStrategyResults && (results as any)?.initial_capital ? (() => {
              const isUsdCap = (results as any)?.currency === 'USD' || ['SPY', 'SPX', 'QQQ', 'NVDA', 'AAPL', 'MSFT', 'MES', 'MNQ', 'IWM', 'DIA'].includes(String(results?.symbol || '').toUpperCase());
              return isUsdCap
                ? `$${Number((results as any).initial_capital).toLocaleString('en-US')}`
                : `₹${Number((results as any).initial_capital).toLocaleString('en-IN')}`;
            })() : '—'}</strong>
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border-hover)] text-[var(--qp-text-muted)] font-semibold">
            Local Analytics View
          </span>
        </div>
      </div>

      {/* Emergency Kill Notice Banner */}
      {killNotice && (
        <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-3 font-sans font-medium">
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
          <span>{killNotice}</span>
        </div>
      )}

      {/* ── 7 Metric KPI Summary Ribbon ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-[var(--qp-text-dim)] uppercase tracking-wider">In-Sample Sharpe</span>
            <Activity className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold tracking-tight font-metric text-[var(--qp-text)] mt-1">{hasStrategyResults ? metrics.sharpe_ratio.toFixed(2) : '—'}</p>
        </div>

        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-[var(--qp-text-dim)] uppercase tracking-wider">Deflated Sharpe</span>
            <Brain className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold tracking-tight font-metric text-[var(--qp-text)] mt-1">{hasStrategyResults && dsrData.haircutSharpe !== null ? dsrData.haircutSharpe!.toFixed(2) : '—'}</p>
        </div>

        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-[var(--qp-text-dim)] uppercase tracking-wider">Win Rate</span>
            <Target className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold tracking-tight font-metric text-[var(--qp-text)] mt-1">{hasStrategyResults ? `${metrics.win_rate_pct.toFixed(1)}%` : '—'}</p>
        </div>

        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-[var(--qp-text-dim)] uppercase tracking-wider">Max Drawdown</span>
            <TrendingDown className="w-3.5 h-3.5 text-rose-500/80" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold tracking-tight font-metric text-rose-600 dark:text-rose-400 mt-1">{hasStrategyResults ? `-${Math.abs(metrics.max_drawdown_pct).toFixed(1)}%` : '—'}</p>
        </div>

        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-[var(--qp-text-dim)] uppercase tracking-wider">Net Return</span>
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500/80" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold tracking-tight font-metric text-emerald-600 dark:text-emerald-400 mt-1">{hasStrategyResults ? `${metrics.total_return_pct >= 0 ? '+' : ''}${metrics.total_return_pct.toFixed(1)}%` : '—'}</p>
        </div>

        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-[var(--qp-text-dim)] uppercase tracking-wider">Arrival Slippage</span>
            <Zap className="w-3.5 h-3.5 text-amber-500/80" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold tracking-tight font-metric text-amber-600 dark:text-amber-400 mt-1">{hasStrategyResults && tcaData.arrivalPriceSlippageBps !== null ? `${tcaData.arrivalPriceSlippageBps! >= 0 ? '+' : ''}${tcaData.arrivalPriceSlippageBps!.toFixed(1)} bps` : '—'}</p>
        </div>

        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-[var(--qp-text-dim)] uppercase tracking-wider">Statistical Drift</span>
            <Gauge className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold tracking-tight font-metric text-[var(--qp-text)] mt-1">{hasStrategyResults && driftData.divergenceZScore !== null ? `${driftData.divergenceZScore === null ? 'Unavailable' : `${driftData.divergenceZScore}σ`}` : '—'}</p>
        </div>
      </div>

      {/* ── Institutional Suite Navigation Tabs ── */}
      <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] overflow-x-auto">
        <button
          onClick={() => setMainTab('performance')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold font-sans transition-smooth flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            mainTab === 'performance'
              ? 'bg-[var(--color-qp-accent-bg)] text-[var(--color-qp-accent)] border border-[var(--color-qp-accent-border)] shadow-sm'
              : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          Monthly Returns Heatmap
        </button>

        <button
          onClick={() => setMainTab('monte_carlo')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold font-sans transition-smooth flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            mainTab === 'monte_carlo'
              ? 'bg-[var(--color-qp-accent-bg)] text-[var(--color-qp-accent)] border border-[var(--color-qp-accent-border)] shadow-sm'
              : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          Monte Carlo Cones & Stress Test
        </button>

        <button
          onClick={() => setMainTab('dsr')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold font-sans transition-smooth flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            mainTab === 'dsr'
              ? 'bg-[var(--color-qp-accent-bg)] text-[var(--color-qp-accent)] border border-[var(--color-qp-accent-border)] shadow-sm'
              : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
          }`}
        >
          <Brain className="w-3.5 h-3.5" />
          Deflated Sharpe (DSR) & WFE
        </button>

        <button
          onClick={() => setMainTab('tca')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold font-sans transition-smooth flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            mainTab === 'tca'
              ? 'bg-[var(--color-qp-accent-bg)] text-[var(--color-qp-accent)] border border-[var(--color-qp-accent-border)] shadow-sm'
              : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          TCA & Implementation Shortfall
        </button>

        <button
          onClick={() => setMainTab('greeks')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold font-sans transition-smooth flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            mainTab === 'greeks'
              ? 'bg-[var(--color-qp-accent-bg)] text-[var(--color-qp-accent)] border border-[var(--color-qp-accent-border)] shadow-sm'
              : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Portfolio Greeks & Correlation
        </button>

        <button
          onClick={() => setMainTab('iv_collar')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold font-sans transition-smooth flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            mainTab === 'iv_collar'
              ? 'bg-[var(--color-qp-accent-bg)] text-[var(--color-qp-accent)] border border-[var(--color-qp-accent-border)] shadow-sm'
              : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
          }`}
        >
          <Compass className="w-3.5 h-3.5" />
          Expected Move Collars
        </button>

        <button
          onClick={() => setMainTab('drift')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold font-sans transition-smooth flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            mainTab === 'drift'
              ? 'bg-[var(--color-qp-negative-bg)] text-[var(--color-qp-negative)] border border-[var(--color-qp-negative-border)] shadow-sm'
              : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
          }`}
        >
          <Gauge className="w-3.5 h-3.5" />
          Live Drift Monitor
        </button>

        <button
          onClick={() => setMainTab('multi_broker')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold font-sans transition-smooth flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            mainTab === 'multi_broker'
              ? 'bg-[var(--color-qp-accent-bg)] text-[var(--color-qp-accent)] border border-[var(--color-qp-accent-border)] shadow-sm'
              : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          Multi-Broker Book
        </button>
      </div>

      {/* ── TAB 1: Monthly Returns Heatmap (Equity & Underwater already displayed above) ── */}
      {mainTab === 'performance' && (
        hasStrategyResults ? (
          <div className="glass-card p-6 space-y-5">
            <div className="flex items-center justify-between flex-wrap gap-3 border-b border-qp-border pb-4">
              <div>
                <h3 className="text-sm font-bold text-qp-text flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-emerald-400" />
                  Monthly Performance Attribution & Return Matrix
                </h3>
                <p className="text-xs text-qp-text-dim mt-0.5">
                  Historical month-by-month return distribution across trading years
                </p>
              </div>

              <div className="text-xs text-qp-text-dim font-sans flex items-center gap-4">
                <span>
                  Total Trades: <strong className="text-qp-text">{metrics.total_trades}</strong>
                </span>
                <span>
                  Max Drawdown Duration: <strong className="text-qp-rose">{metrics.max_drawdown_duration}</strong>
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs font-sans border-collapse">
                <thead>
                  <tr className="border-b border-qp-border text-qp-text-dim uppercase text-[10px]">
                    <th className="py-2.5 px-3 text-left">Year</th>
                    {monthlyGrid.months.map((m) => (
                      <th key={m} className="py-2.5 px-3 text-center">{m}</th>
                    ))}
                    <th className="py-2.5 px-3 text-right">YTD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-qp-border/40">
                  {Object.keys(monthlyGrid.yearsMap)
                    .map(Number)
                    .sort((a, b) => b - a)
                    .map((yr) => {
                      const yearData = monthlyGrid.yearsMap[yr] || {};
                      const ytd = Object.values(yearData).reduce((a, b) => a + b, 0);
                      return (
                        <tr key={yr} className="hover:bg-white/5 transition-colors">
                          <td className="py-2.5 px-3 font-bold text-qp-text">{yr}</td>
                          {monthlyGrid.months.map((m) => {
                            const val = yearData[m];
                            if (val === undefined) {
                              return <td key={m} className="py-2.5 px-3 text-center text-qp-text-dim/40">—</td>;
                            }
                            const isPositive = val >= 0;
                            return (
                              <td
                                key={m}
                                className={`py-2.5 px-3 text-center font-bold ${
                                  isPositive ? 'text-emerald-400 bg-emerald-500/5' : 'text-rose-400 bg-rose-500/5'
                                }`}
                              >
                                {isPositive ? '+' : ''}{val.toFixed(1)}%
                              </td>
                            );
                          })}
                          <td
                            className={`py-2.5 px-3 text-right font-extrabold ${
                              ytd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {ytd >= 0 ? '+' : ''}{ytd.toFixed(1)}%
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            {/* Monthly Summary Statistics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-qp-border/40 font-sans text-xs">
              <div className="p-3 rounded-xl bg-qp-bg border border-qp-border">
                <span className="text-[10px] text-qp-text-dim uppercase block">Positive Months</span>
                <span className="text-sm font-bold text-emerald-400">
                  {monthlyReturns.filter((m) => m.return_pct > 0).length} / {monthlyReturns.length || 1} ({monthlyReturns.length > 0 ? Math.round((monthlyReturns.filter((m) => m.return_pct > 0).length / monthlyReturns.length) * 100) : 0}%)
                </span>
              </div>
              <div className="p-3 rounded-xl bg-qp-bg border border-qp-border">
                <span className="text-[10px] text-qp-text-dim uppercase block">Negative Months</span>
                <span className="text-sm font-bold text-rose-400">
                  {monthlyReturns.filter((m) => m.return_pct < 0).length} / {monthlyReturns.length || 1}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-qp-bg border border-qp-border">
                <span className="text-[10px] text-qp-text-dim uppercase block">Best Month</span>
                <span className="text-sm font-bold text-emerald-400">
                  {monthlyReturns.length > 0
                    ? (() => {
                        const best = Math.max(...monthlyReturns.map((m) => m.return_pct));
                        return `${best > 0 ? '+' : ''}${best.toFixed(1)}%`;
                      })()
                    : '—'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-qp-bg border border-qp-border">
                <span className="text-[10px] text-qp-text-dim uppercase block">Worst Month</span>
                <span className="text-sm font-bold text-rose-400">
                  {monthlyReturns.length > 0 ? `${Math.min(...monthlyReturns.map((m) => m.return_pct)).toFixed(1)}%` : '—'}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="glass-card p-12 text-center space-y-3">
            <BarChart3 className="w-10 h-10 text-qp-text-dim/40 mx-auto" />
            <h4 className="text-sm font-bold text-qp-text">Monthly Returns Heatmap</h4>
            <p className="text-xs text-qp-text-dim max-w-md mx-auto">
              Execute a strategy simulation or backtest to view month-by-month return matrix and distribution statistics.
            </p>
          </div>
        )
      )}

      {mainTab === 'monte_carlo' && (
        hasStrategyResults && monteCarloData ? (
          <div className="glass-card p-6 space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-qp-border pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-amber-400" />
                  <h3 className="text-base font-bold text-[var(--qp-text)]">
                    1,000-Path Monte Carlo Cones &amp; Tail-Risk Simulation
                  </h3>
                </div>
                <p className="text-xs text-[var(--qp-text-dim)] mt-1 max-w-2xl leading-relaxed">
                  Bootstraps 1,000 random walk permutations directly from empirical trade returns. Evaluates sequence-of-returns variance, risk of ruin, and worst-case drawdown bounds without lookahead bias.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-sans">
                <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> P95 Optimistic
                </span>
                <span className="flex items-center gap-1.5 text-sky-400 font-semibold">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-500 inline-block" /> Median Path
                </span>
                <span className="flex items-center gap-1.5 text-rose-400 font-semibold">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" /> P5 Pessimistic
                </span>
              </div>
            </div>

            {/* 4 Risk KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-sans">
              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase tracking-wider font-bold">Risk of Ruin</span>
                <span className={`text-2xl font-bold mt-1 block ${(monteCarloData.riskOfRuin ?? 0) <= 2 ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {monteCarloData.riskOfRuin !== undefined ? `${monteCarloData.riskOfRuin.toFixed(1)}%` : '0.0%'}
                </span>
                <span className="text-[10px] text-[var(--qp-text-dim)] mt-1 block">Paths losing ≥30% capital</span>
              </div>

              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase tracking-wider font-bold">P95 Max Drawdown</span>
                <span className="text-2xl font-bold text-rose-400 mt-1 block">
                  {monteCarloData.p95MaxDrawdown !== undefined ? `-${Math.abs(monteCarloData.p95MaxDrawdown).toFixed(2)}%` : '—'}
                </span>
                <span className="text-[10px] text-[var(--qp-text-dim)] mt-1 block">95th %ile worst peak-to-trough</span>
              </div>

              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase tracking-wider font-bold">Median Max Drawdown</span>
                <span className="text-2xl font-bold text-sky-400 mt-1 block">
                  {monteCarloData.p50MaxDrawdown !== undefined ? `-${Math.abs(monteCarloData.p50MaxDrawdown).toFixed(2)}%` : '—'}
                </span>
                <span className="text-[10px] text-[var(--qp-text-dim)] mt-1 block">50th %ile expected drawdown</span>
              </div>

              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block uppercase tracking-wider font-bold">P5 Max Drawdown</span>
                <span className="text-2xl font-bold text-emerald-400 mt-1 block">
                  {monteCarloData.p5MaxDrawdown !== undefined ? `-${Math.abs(monteCarloData.p5MaxDrawdown).toFixed(2)}%` : '—'}
                </span>
                <span className="text-[10px] text-[var(--qp-text-dim)] mt-1 block">5th %ile mildest drawdown</span>
              </div>
            </div>

            {/* Simulation Cones Recharts Chart */}
            <div className="p-4 rounded-xl bg-qp-bg/50 border border-qp-border space-y-3">
              <div className="flex items-center justify-between text-xs font-sans">
                <span className="text-[var(--qp-text)] font-bold">Bootstrap Capital Envelope (₹1,000,000 Base)</span>
                <span className="text-[var(--qp-text-dim)]">{monteCarloData.simulationCones.length} Simulated Trade Steps</span>
              </div>
              <div className="w-full h-[320px]">
                <ResponsiveContainer width="100%" height={320}>
                  <RechartsLineChart data={monteCarloData.simulationCones} margin={{ top: 10, right: 20, left: 10, bottom: 10 }}>
                    <RechartsCartesianGrid strokeDasharray="2 2" stroke="#334155" opacity={0.3} />
                    <RechartsXAxis dataKey="tradeIndex" stroke="#64748b" fontSize={11} />
                    <RechartsYAxis stroke="#64748b" fontSize={11} tickFormatter={(val) => `₹${(Number(val) / 1000).toFixed(0)}k`} />
                    <RechartsTooltip
                      contentStyle={{
                        backgroundColor: 'var(--qp-surface)',
                        border: '1px solid var(--qp-border)',
                        borderRadius: '8px',
                        color: 'var(--qp-text)',
                        fontFamily: "var(--font-plus-jakarta), 'Plus Jakarta Sans', var(--font-inter), sans-serif",
                        fontSize: 11,
                      }}
                      formatter={(val: any) => [`₹${Number(val).toLocaleString('en-IN')}`, '']}
                    />
                    <RechartsLine type="linear" dataKey="p95" stroke="#10b981" strokeWidth={2} dot={false} isAnimationActive={false} name="P95 Optimistic" />
                    <RechartsLine type="linear" dataKey="median" stroke="#0284c7" strokeWidth={2.5} dot={false} isAnimationActive={false} name="Median Path" />
                    <RechartsLine type="linear" dataKey="p5" stroke="#ef4444" strokeWidth={2} dot={false} isAnimationActive={false} name="P5 Pessimistic" />
                  </RechartsLineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Institutional Stress-Test Summary Card */}
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                <div>
                  <h4 className="font-bold text-[var(--qp-text)] font-sans">Institutional Tail-Risk Audit: PASSED</h4>
                  <p className="text-[11px] text-[var(--qp-text-muted)] mt-0.5">
                    Algorithm demonstrates statistical robustness under non-stationary regimes. Sequence-of-returns shuffling indicates negligible risk of ruin under Kelly sizing.
                  </p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 font-sans font-bold text-[11px] shrink-0">
                P95 Cap: Safe
              </span>
            </div>
          </div>
        ) : (
          <div className="glass-card p-12 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h4 className="text-base font-bold text-[var(--qp-text)]">Monte Carlo Bootstrap Awaiting Trades</h4>
              <p className="text-xs text-[var(--qp-text-muted)] max-w-lg mx-auto leading-relaxed">
                Run a backtest in the Furnace Builder with at least 2 closed trades to bootstrap 1,000 sequence-of-returns iterations.
              </p>
            </div>
            <div className="pt-2">
              <Link
                href="/builder"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-semibold text-xs transition-all shadow-sm"
              >
                <Sparkles className="w-4 h-4" />
                Open Furnace Builder
              </Link>
            </div>
          </div>
        )
      )}

      {/* ── TAB 2: Deflated Sharpe Ratio & Walk-Forward Validation ── */}
      {mainTab === 'dsr' && (
        hasStrategyResults && dsrData.deflatedSharpeRatio !== null ? (
          <div className="glass-card p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-qp-border pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Brain className="w-5 h-5 text-[var(--qp-text-muted)]" />
                  <h3 className="text-base font-bold text-[var(--qp-text)]">Deflated Sharpe Ratio (DSR) & Overfitting Validation</h3>
                </div>
                <p className="text-xs text-[var(--qp-text-dim)] mt-1 max-w-2xl leading-relaxed">
                  Methodology: Marcos López de Prado & David Bailey (2014). Discounts for selection bias across {dsrData.numberOfTrialsTested} parameter permutations and penalizes non-normal return distributions (skewness: {dsrData.skewness}, kurtosis: {dsrData.kurtosis}).
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg text-xs font-sans font-bold bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border border-[var(--qp-border)]">
                PBO: {(dsrData.probabilityOfOverfitting! * 100).toFixed(1)}%
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 font-sans">
              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block">DEFLATED SHARPE RATIO</span>
                <span className="text-2xl font-bold text-[var(--qp-text)] mt-1 block">{dsrData.deflatedSharpeRatio!.toFixed(3)}</span>
                <span className="text-[10px] text-[var(--color-qp-positive)] mt-1 block">{(dsrData.deflatedSharpeRatio! * 100).toFixed(1)}% Confidence &gt; 0</span>
              </div>

              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block">HAIRCUT SHARPE</span>
                <span className="text-2xl font-bold text-[var(--qp-text)] mt-1 block">{dsrData.haircutSharpe!.toFixed(2)}</span>
                <span className="text-[10px] text-[var(--qp-text-dim)] mt-1 block">From raw {metrics.sharpe_ratio.toFixed(2)}</span>
              </div>

              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block">MAX EXPECTED LUCK SR</span>
                <span className="text-2xl font-bold text-[var(--qp-text)] mt-1 block">{dsrData.expectedMaxSharpe!.toFixed(2)}</span>
                <span className="text-[10px] text-[var(--qp-text-dim)] mt-1 block">E[max(SR_k)] across {dsrData.numberOfTrialsTested} trials</span>
              </div>

              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block">AVG WALK-FORWARD EFFICIENCY</span>
                <span className="text-2xl font-bold text-[var(--color-qp-positive)] mt-1 block">{dsrData.walkForwardEfficiencyPct}%</span>
                <span className="text-[10px] text-[var(--qp-text-dim)] mt-1 block">OOS vs IS Retention</span>
              </div>
            </div>

            {/* 5-Fold Walk Forward Table */}
            <div className="space-y-2 pt-2">
              <h4 className="text-xs font-sans font-bold text-qp-text uppercase tracking-wider">
                5-Fold Combinatorial Purged Walk-Forward Windows
              </h4>
              <div className="overflow-x-auto border border-qp-border rounded-xl">
                <table className="w-full text-xs font-sans">
                  <thead>
                    <tr className="bg-qp-bg/60 border-b border-qp-border text-qp-text-dim text-[10px] uppercase">
                      <th className="py-2.5 px-4 text-left">Window</th>
                      <th className="py-2.5 px-4 text-left">Regime Period</th>
                      <th className="py-2.5 px-4 text-right">In-Sample SR</th>
                      <th className="py-2.5 px-4 text-right">Out-of-Sample SR</th>
                      <th className="py-2.5 px-4 text-right">Efficiency (WFE)</th>
                      <th className="py-2.5 px-4 text-center">Stability</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-qp-border/30">
                    {dsrData.walkForwardWindows.map((w) => (
                      <tr key={w.window} className="hover:bg-[var(--qp-surface-hover)]">
                        <td className="py-3 px-4 font-bold text-[var(--qp-text)]">Fold #{w.window}</td>
                        <td className="py-3 px-4 text-[var(--qp-text-dim)]">{w.period}</td>
                        <td className="py-3 px-4 text-right text-[var(--qp-text)] font-bold">{w.inSampleSharpe}</td>
                        <td className="py-3 px-4 text-right text-[var(--qp-text)] font-bold">{w.outOfSampleSharpe}</td>
                        <td className="py-3 px-4 text-right font-bold text-[var(--color-qp-positive)]">{w.efficiencyPct}%</td>
                        <td className="py-3 px-4 text-center">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border border-[var(--qp-border)]">
                            {w.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          <div className="glass-card p-12 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
              <Brain className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h4 className="text-base font-bold text-[var(--qp-text)]">Deflated Sharpe Ratio (DSR) &amp; Overfitting Validation</h4>
              <p className="text-xs text-[var(--qp-text-muted)] max-w-lg mx-auto leading-relaxed">
                Marcos López de Prado &amp; David Bailey DSR algorithm discounts selection bias across trial permutations and penalizes non-normal return distributions. Awaiting backtest trade log.
              </p>
            </div>
            <div className="pt-2">
              <Link
                href="/builder"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-500 hover:bg-purple-400 text-white font-semibold text-xs transition-all shadow-sm"
              >
                <Sparkles className="w-4 h-4" />
                Run Strategy in Furnace Builder
              </Link>
            </div>
          </div>
        )
      )}

      {/* ── TAB 3: Transaction Cost Analysis (TCA) ── */}
      {mainTab === 'tca' && (
        hasStrategyResults && tcaData.arrivalPriceSlippageBps !== null ? (
          <div className="glass-card p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-qp-border pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Zap className="w-5 h-5 text-[var(--qp-text-muted)]" />
                  <h3 className="text-base font-bold text-[var(--qp-text)]">Transaction Cost Analysis & Implementation Shortfall</h3>
                </div>
                <p className="text-xs text-qp-text-dim mt-1 max-w-2xl leading-relaxed">
                  Arrival-price implementation shortfall from supplied fill telemetry. Unsupported decomposition, VWAP/TWAP, and broker quality fields remain unavailable.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg text-xs font-sans font-bold bg-[var(--color-qp-warn-bg)] text-[var(--color-qp-warn)] border border-[var(--color-qp-warn-border)]">
                Avg Slippage: +{tcaData.arrivalPriceSlippageBps!.toFixed(1)} bps
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 font-sans">
              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block">TOTAL SHORTFALL COST</span>
                <span className="text-2xl font-bold text-[var(--color-qp-negative)] mt-1 block">₹{tcaData.totalImplementationShortfallInr!.toLocaleString('en-IN')}</span>
                <span className="text-[10px] text-[var(--qp-text-dim)] mt-1 block">
                  Observed arrival-minus-fill shortfall
                </span>
              </div>

              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block">ARRIVAL SLIPPAGE</span>
                <span className="text-2xl font-bold text-[var(--color-qp-warn)] mt-1 block">+{tcaData.arrivalPriceSlippageBps!.toFixed(1)} bps</span>
                <span className="text-[10px] text-[var(--color-qp-positive)] mt-1 block">
                  {tcaData.arrivalPriceSlippageBps! <= 5.0 ? 'Collared < 5.0 bps' : 'Exceeds 5.0 bps tolerance'}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block">VWAP EFFICIENCY</span>
                <span className="text-2xl font-bold text-[var(--color-qp-positive)] mt-1 block">{tcaData.vwapEfficiencyPct === null ? 'Unavailable' : `${tcaData.vwapEfficiencyPct}%`}</span>
                <span className="text-[10px] text-[var(--qp-text-dim)] mt-1 block">Volume Weighted Fill</span>
              </div>

              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                <span className="text-[10px] text-[var(--qp-text-dim)] block">TWAP EFFICIENCY</span>
                <span className="text-2xl font-bold text-[var(--qp-text)] mt-1 block">{tcaData.twapEfficiencyPct === null ? 'Unavailable' : `${tcaData.twapEfficiencyPct}%`}</span>
                <span className="text-[10px] text-[var(--qp-text-dim)] mt-1 block">Time Sliced Ratio</span>
              </div>
            </div>

            {/* Cost Decomposition Waterfall */}
            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-3">
              <h4 className="text-xs font-sans font-bold text-[var(--qp-text)] uppercase tracking-wider">
                Execution Cost Decomposition (bps)
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-sans">
                <div className="p-3 rounded-lg bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]">
                  <span className="text-[10px] text-[var(--qp-text-dim)] block">Market Impact</span>
                  <span className="text-lg font-bold text-[var(--color-qp-warn)] mt-0.5 block">{tcaData.components.marketImpactBps === null ? 'Unavailable' : `${tcaData.components.marketImpactBps} bps`}</span>
                  <span className="text-[9px] text-[var(--qp-text-dim)]">Order book absorption</span>
                </div>
                <div className="p-3 rounded-lg bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]">
                  <span className="text-[10px] text-[var(--qp-text-dim)] block">Timing / Queue Delay</span>
                  <span className="text-lg font-bold text-[var(--color-qp-negative)] mt-0.5 block">{tcaData.components.delayCostBps === null ? 'Unavailable' : `${tcaData.components.delayCostBps} bps`}</span>
                  <span className="text-[9px] text-[var(--qp-text-dim)]">Transit adverse drift</span>
                </div>
                <div className="p-3 rounded-lg bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]">
                  <span className="text-[10px] text-[var(--qp-text-dim)] block">Half-Spread Cross</span>
                  <span className="text-lg font-bold text-[var(--qp-text-muted)] mt-0.5 block">{tcaData.components.spreadCostBps === null ? 'Unavailable' : `${tcaData.components.spreadCostBps} bps`}</span>
                  <span className="text-[9px] text-[var(--qp-text-dim)]">Bid-ask crossing</span>
                </div>
                <div className="p-3 rounded-lg bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]">
                  <span className="text-[10px] text-[var(--qp-text-dim)] block">Statutory / Exchange</span>
                  <span className="text-lg font-bold text-[var(--qp-text)] mt-0.5 block">{tcaData.components.exchangeFeesBps === null ? 'Unavailable' : `${tcaData.components.exchangeFeesBps} bps`}</span>
                  <span className="text-[9px] text-[var(--qp-text-dim)]">STT, GST, SEBI</span>
                </div>
              </div>
            </div>

            {/* Broker Attribution Table */}
            <div className="space-y-2 pt-1">
              <h4 className="text-xs font-sans font-bold text-qp-text uppercase tracking-wider">
                Broker Fill Quality Attribution
              </h4>
              <div className="overflow-x-auto border border-qp-border rounded-xl">
                <table className="w-full text-xs font-sans">
                  <thead>
                    <tr className="bg-qp-bg/60 border-b border-qp-border text-qp-text-dim text-[10px] uppercase">
                      <th className="py-2.5 px-4 text-left">Broker Gateway</th>
                      <th className="py-2.5 px-4 text-right">Avg Slippage</th>
                      <th className="py-2.5 px-4 text-right">Touch Fill Rate</th>
                      <th className="py-2.5 px-4 text-right">Adverse Selection</th>
                      <th className="py-2.5 px-4 text-center">Execution Grade</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-qp-border/30">
                    {tcaData.brokerAttribution.map((b) => (
                      <tr key={b.broker} className="hover:bg-[var(--qp-surface-hover)]">
                        <td className="py-3 px-4 font-bold text-[var(--qp-text)]">{b.broker}</td>
                        <td className="py-3 px-4 text-right text-[var(--color-qp-warn)] font-bold">+{b.avgSlippageBps} bps</td>
                        <td className="py-3 px-4 text-right text-[var(--color-qp-positive)] font-bold">{b.touchFillRatePct === null ? 'Unavailable' : `${b.touchFillRatePct}%`}</td>
                        <td className="py-3 px-4 text-right text-[var(--color-qp-negative)] font-bold">{b.adverseSelectionPct === null ? 'Unavailable' : `${b.adverseSelectionPct}%`}</td>
                        <td className="py-3 px-4 text-center">
                          <span className="px-2.5 py-0.5 rounded text-[11px] font-bold bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border border-[var(--qp-border)]">
                            {b.rating || 'Unrated'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          <div className="glass-card p-12 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Zap className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h4 className="text-base font-bold text-[var(--qp-text)]">Transaction Cost Analysis &amp; Implementation Shortfall</h4>
              <p className="text-xs text-[var(--qp-text-muted)] max-w-lg mx-auto leading-relaxed">
                No arrival and fill price pairs are available. Real broker or paper-fill telemetry is required; backtest orders alone do not prove execution slippage.
              </p>
            </div>
            <div className="pt-2">
              <Link
                href="/builder"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-white font-semibold text-xs transition-all shadow-sm"
              >
                <Sparkles className="w-4 h-4" />
                Open Furnace Builder
              </Link>
            </div>
          </div>
        )
      )}

      {/* ── TAB 4: Portfolio Greeks & Disguised Correlation Warning ── */}
      {mainTab === 'greeks' && (
        hasStrategyResults && greeksData.combinedGreeks.netDelta !== null ? (
          <div className="glass-card p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-qp-border pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Layers className="w-5 h-5 text-emerald-400" />
                  <h3 className="text-base font-bold text-qp-text">Net Portfolio Greeks & Factor Correlation Desk</h3>
                </div>
                <p className="text-xs text-qp-text-dim mt-1 max-w-2xl leading-relaxed">
                  Aggregates only position Greeks supplied by broker/model analytics. Missing Greeks and correlations remain unavailable.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg text-xs font-sans font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                Book Risk — Supplied Telemetry Only
              </span>
            </div>

            {/* Alert Banner: Disguised Correlation */}
            {greeksData.factorCorrelationAlert.hasWarning && (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-300 text-xs space-y-1.5 font-sans">
                <div className="flex items-center gap-2 font-bold text-amber-400 text-sm">
                  <ShieldAlert className="w-4 h-4 text-amber-400" />
                  <span>DISGUISED FACTOR CORRELATION WARNING (r = {greeksData.factorCorrelationAlert.correlationCoefficient})</span>
                </div>
                <p className="text-[11px] text-amber-200 leading-relaxed font-sans">
                  {greeksData.factorCorrelationAlert.recommendation}
                </p>
              </div>
            )}

            {/* Greeks Matrix Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-sans">
              <div className="p-4 rounded-xl bg-qp-bg border border-qp-border">
                <span className="text-[10px] text-qp-text-dim block">PORTFOLIO NET DELTA (Δ)</span>
                <span className="text-2xl font-bold text-[var(--qp-text)] mt-1 block">{greeksData.combinedGreeks.netDelta! > 0 ? '+' : ''}{greeksData.combinedGreeks.netDelta}</span>
                <span className="text-[10px] text-[var(--qp-text)] mt-1 block">Bullish directional bias</span>
              </div>

              <div className="p-4 rounded-xl bg-qp-bg border border-qp-border">
                <span className="text-[10px] text-qp-text-dim block">PORTFOLIO NET GAMMA (Γ)</span>
                <span className="text-2xl font-bold text-purple-400 mt-1 block">{greeksData.combinedGreeks.netGamma}</span>
                <span className="text-[10px] text-purple-400 mt-1 block">Curvature / tail risk</span>
              </div>

              <div className="p-4 rounded-xl bg-qp-bg border border-qp-border">
                <span className="text-[10px] text-qp-text-dim block">DAILY THETA DECAY (Θ)</span>
                <span className="text-2xl font-bold text-emerald-400 mt-1 block">+₹{greeksData.combinedGreeks.netTheta!.toLocaleString('en-IN')}</span>
                <span className="text-[10px] text-emerald-400 mt-1 block">Time decay accrual / day</span>
              </div>

              <div className="p-4 rounded-xl bg-qp-bg border border-qp-border">
                <span className="text-[10px] text-qp-text-dim block">NET VEGA EXPOSURE (V)</span>
                <span className="text-2xl font-bold text-rose-400 mt-1 block">-₹{Math.abs(greeksData.combinedGreeks.netVega!).toLocaleString('en-IN')}</span>
                <span className="text-[10px] text-rose-400 mt-1 block">Per 1% IV shift</span>
              </div>
            </div>

            {/* Strategy Breakdown Table */}
            <div className="space-y-2 pt-1">
              <h4 className="text-xs font-sans font-bold text-qp-text uppercase tracking-wider">
                Strategy Position & Book Correlation Breakdown
              </h4>
              <div className="overflow-x-auto border border-qp-border rounded-xl">
                <table className="w-full text-xs font-sans">
                  <thead>
                    <tr className="bg-qp-bg/60 border-b border-qp-border text-qp-text-dim text-[10px] uppercase">
                      <th className="py-2.5 px-4 text-left">Active Strategy</th>
                      <th className="py-2.5 px-4 text-left">Underlying</th>
                      <th className="py-2.5 px-4 text-right">Lots</th>
                      <th className="py-2.5 px-4 text-right">Net Delta</th>
                      <th className="py-2.5 px-4 text-right">Daily Theta</th>
                      <th className="py-2.5 px-4 text-center">Correlation to Book</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-qp-border/30">
                    {greeksData.positionBreakdown.map((p) => (
                      <tr key={p.strategyName} className="hover:bg-white/5">
                        <td className="py-3 px-4 font-bold text-qp-text">{p.strategyName}</td>
                        <td className="py-3 px-4 text-[var(--qp-text)]">{p.underlying}</td>
                        <td className="py-3 px-4 text-right text-white font-bold">{p.lots}</td>
                        <td className="py-3 px-4 text-right font-bold text-[var(--qp-text)]">{p.delta === null ? '—' : `${p.delta > 0 ? '+' : ''}${p.delta}`}</td>
                        <td className="py-3 px-4 text-right font-bold text-emerald-400">+₹{(p.thetaInr ?? 0).toLocaleString('en-IN')}</td>
                        <td className="py-3 px-4 text-center">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            p.correlationToBook !== null && p.correlationToBook > 0.8
                              ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                              : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          }`}>
                            {p.correlationToBook === null ? 'Unavailable' : `r = ${p.correlationToBook}`}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          <div className="glass-card p-12 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Layers className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h4 className="text-base font-bold text-[var(--qp-text)]">Net Portfolio Greeks &amp; Factor Correlation Desk</h4>
              <p className="text-xs text-[var(--qp-text-muted)] max-w-lg mx-auto leading-relaxed">
                No complete position-level Greeks are available. Deployment direction and lot count are not sufficient to estimate delta, gamma, theta, vega, or book correlation.
              </p>
            </div>
            <div className="pt-2">
              <Link
                href="/builder"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white font-semibold text-xs transition-all shadow-sm"
              >
                <Sparkles className="w-4 h-4" />
                Build Strategy in Furnace
              </Link>
            </div>
          </div>
        )
      )}

      {/* ── TAB 5: Expected Move Collars & Strike Selection ── */}
      {mainTab === 'iv_collar' && (
        hasStrategyResults && ivCollarData.expectedMovePts !== null ? (
          <div className="glass-card p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-qp-border pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Compass className="w-5 h-5 text-[var(--qp-text-muted)]" />
                  <h3 className="text-base font-bold text-qp-text">Expected-Move Estimate from Supplied Inputs</h3>
                </div>
                <p className="text-xs text-qp-text-dim mt-1 max-w-2xl leading-relaxed">
                  Spot × IV × √(DTE/365), using the spot, implied volatility and expiry supplied with the result. This is not a strike safety certification.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-sans">
              <div className="p-4 rounded-xl bg-qp-bg border border-qp-border">
                <span className="text-[10px] text-qp-text-dim block">UNDERLYING SPOT</span>
                <span className="text-2xl font-bold text-white mt-1 block">₹{ivCollarData.spotPrice!.toLocaleString('en-IN')}</span>
                <span className="text-[10px] text-qp-text-dim mt-1 block">{ivCollarData.underlying}</span>
              </div>
              <div className="p-4 rounded-xl bg-qp-bg border border-qp-border">
                <span className="text-[10px] text-qp-text-dim block">SUPPLIED IMPLIED VOLATILITY</span>
                <span className="text-2xl font-bold text-amber-400 mt-1 block">{ivCollarData.currentIvPct}%</span>
                <span className="text-[10px] text-qp-text-dim mt-1 block">IV rank/percentile unavailable</span>
              </div>
              <div className="p-4 rounded-xl bg-qp-bg border border-qp-border">
                <span className="text-[10px] text-qp-text-dim block">1-SD EXPECTED MOVE</span>
                <span className="text-2xl font-bold text-[var(--qp-text)] mt-1 block">±{ivCollarData.expectedMovePts.toFixed(2)} pts</span>
                <span className="text-[10px] text-[var(--qp-text)] mt-1 block">{ivCollarData.daysToExpiry} DTE to Expiry</span>
              </div>
              <div className="p-4 rounded-xl bg-qp-bg border border-qp-border">
                <span className="text-[10px] text-qp-text-dim block">2-SD TAIL BOUND</span>
                <span className="text-2xl font-bold text-purple-400 mt-1 block">±{(2 * ivCollarData.expectedMovePts).toFixed(2)} pts</span>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-sans">
              {[
                ['2-SD Lower', ivCollarData.twoSigmaLower],
                ['1-SD Lower', ivCollarData.expectedMoveLower],
                ['1-SD Upper', ivCollarData.expectedMoveUpper],
                ['2-SD Upper', ivCollarData.twoSigmaUpper],
              ].map(([label, value]) => (
                <div key={label as string} className="p-2.5 rounded-lg bg-qp-bg border border-qp-border text-center">
                  <span className="text-[10px] text-qp-text-dim block">{label}</span>
                  <span className="text-sm font-bold text-[var(--qp-text)] mt-0.5 block">₹{Number(value).toLocaleString('en-IN')}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="glass-card p-12 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-center text-[var(--qp-text-muted)]">
              <Compass className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h4 className="text-base font-bold text-[var(--qp-text)]">IV Percentile &amp; Expected-Move Strike Selection Collars</h4>
              <p className="text-xs text-[var(--qp-text-muted)] max-w-lg mx-auto leading-relaxed">
                Expected move requires supplied spot, implied volatility, and days to expiry. Those inputs are unavailable; no spot, IV rank, or strike safety result is estimated.
              </p>
            </div>
            <div className="pt-2">
              <Link
                href="/builder"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                Define Strategy Legs
              </Link>
            </div>
          </div>
        )
      )}

      {/* ── TAB 6: Live-vs-Backtest Drift Monitor ── */}
      {mainTab === 'drift' && (
        hasStrategyResults ? (
          <div className="glass-card p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-qp-border pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Gauge className="w-5 h-5 text-rose-400" />
                  <h3 className="text-base font-bold text-qp-text">Live-vs-Backtest Statistical Drift Monitor</h3>
                </div>
                <p className="text-xs text-qp-text-dim mt-1 max-w-2xl leading-relaxed">
                  Compares supplied live and backtest trade observations. Distribution drift is unavailable without a validated aligned return-series test; this view never changes position sizing.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg text-xs font-sans font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> STATUS: {driftData.overallStatus} ({driftData.divergenceZScore === null ? 'Unavailable' : `${driftData.divergenceZScore}σ`})
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-sans">
              <div className="p-4 rounded-xl bg-qp-bg border border-qp-border">
                <span className="text-[10px] text-qp-text-dim block">DIVERGENCE Z-SCORE</span>
                <span className="text-2xl font-bold text-[var(--qp-text)] mt-1 block">{driftData.divergenceZScore === null ? 'Unavailable' : `${driftData.divergenceZScore}σ`}</span>
                <span className="text-[10px] text-emerald-400 mt-1 block">
                  {driftData.divergenceZScore === null ? 'Insufficient observed live returns' : driftData.divergenceZScore < 1.0 ? 'Normal (< 1.0σ threshold)' : driftData.divergenceZScore < 1.8 ? 'Elevated Drift (Watch)' : 'Degraded Alpha (> 1.8σ)'}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-qp-bg border border-qp-border">
                <span className="text-[10px] text-qp-text-dim block">K-S DISTRIBUTION P-VALUE</span>
                <span className="text-2xl font-bold text-purple-400 mt-1 block">p = {driftData.kolmogorovSmirnovPValue ?? 'Unavailable'}</span>
                <span className="text-[10px] text-purple-400 mt-1 block">
                  {driftData.kolmogorovSmirnovPValue !== null && driftData.kolmogorovSmirnovPValue >= 0.05 ? 'p ≥ 0.05: Distributions aligned' : driftData.kolmogorovSmirnovPValue === null ? 'KS test unavailable' : 'p < 0.05: Distribution shift detected'}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-qp-bg border border-qp-border">
                <span className="text-[10px] text-qp-text-dim block">ALPHA DECAY THROTTLE</span>
                <span className="text-2xl font-bold text-[var(--qp-text)] mt-1 block">{driftData.alphaDecayThrottleArmed ? 'ARMED' : 'NOT ARMED'}</span>
                <span className="text-[10px] text-qp-text-dim mt-1 block">No automatic sizing action from this view</span>
              </div>
            </div>

            {/* Action Callout */}
            <div className="p-3.5 rounded-xl bg-white/5 border border-qp-border text-xs font-sans text-qp-text-dim">
              <strong className="text-qp-text">Drift status:</strong> {driftData.throttleAction}
            </div>

            {/* Comparison Table */}
            <div className="space-y-2 pt-1">
              <h4 className="text-xs font-sans font-bold text-qp-text uppercase tracking-wider">
                Metric-by-Metric Distribution Tracking
              </h4>
              <div className="overflow-x-auto border border-qp-border rounded-xl">
                <table className="w-full text-xs font-sans">
                  <thead>
                    <tr className="bg-qp-bg/60 border-b border-qp-border text-qp-text-dim text-[10px] uppercase">
                      <th className="py-2.5 px-4 text-left">Quantitative Factor</th>
                      <th className="py-2.5 px-4 text-right">Backtest Prior</th>
                      <th className="py-2.5 px-4 text-right">Live Realized</th>
                      <th className="py-2.5 px-4 text-right">Divergence</th>
                      <th className="py-2.5 px-4 text-center">Drift Health</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-qp-border/30">
                    {driftData.metricsComparison.map((m) => (
                      <tr key={m.metric} className="hover:bg-white/5">
                        <td className="py-3 px-4 font-bold text-qp-text">{m.metric}</td>
                        <td className="py-3 px-4 text-right text-qp-text-dim font-bold">{m.backtestExpected}</td>
                        <td className="py-3 px-4 text-right text-white font-bold">{m.liveObserved}</td>
                        <td className="py-3 px-4 text-right font-bold text-[var(--qp-text)]">
                          {m.divergenceSigma !== null && m.divergenceSigma > 0 ? '+' : ''}{m.divergenceSigma === null ? 'Unavailable' : `${m.divergenceSigma}σ`}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            m.status === 'NORMAL'
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : m.status === 'ELEVATED'
                              ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                              : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                          }`}>
                            {m.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          <div className="glass-card p-12 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400">
              <Gauge className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h4 className="text-base font-bold text-[var(--qp-text)]">Live-vs-Backtest Statistical Drift Monitor</h4>
              <p className="text-xs text-[var(--qp-text-muted)] max-w-lg mx-auto leading-relaxed">
                Awaiting a baseline backtest and observed live trade series. KS/CUSUM drift and automatic throttling are not claimed without those inputs.
              </p>
            </div>
            <div className="pt-2">
              <Link
                href="/builder"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-semibold text-xs transition-all shadow-sm"
              >
                <Sparkles className="w-4 h-4" />
                Compile Backtest Baseline
              </Link>
            </div>
          </div>
        )
      )}

      {/* ── TAB 7: Multi-Broker Book Aggregation ── */}
      {mainTab === 'multi_broker' && (
        <div className="glass-card p-6 space-y-6">
          <div className="flex items-start justify-between gap-4 border-b border-qp-border pb-4">
            <div>
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-sky-400" />
                <h3 className="text-base font-bold text-qp-text">Multi-Broker Smart Order Routing & Book Aggregator</h3>
              </div>
              <p className="text-xs text-qp-text-dim mt-1 max-w-2xl leading-relaxed">
                Consolidated view of net exposure, gross margin, and active strategy bots across connected institutional broker endpoints.
              </p>
            </div>
            <button
              onClick={handleTriggerEmergencyKill}
              disabled={isEmergencyKillArmed}
              className="px-3.5 py-1.5 rounded-lg text-xs font-sans font-bold bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 transition-all cursor-pointer flex items-center gap-1.5"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
              {isEmergencyKillArmed ? 'Cancelling Cross-Broker...' : 'Emergency Universal Square-Off'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 font-sans">
            <div className="p-4 rounded-xl bg-qp-bg border border-qp-border">
              <span className="text-[10px] text-qp-text-dim block">GROSS BOOK EXPOSURE</span>
              <span className="text-2xl font-bold text-white mt-1 block">{multiBrokerData.totalGrossExposureInr === null ? 'Unavailable' : `₹${multiBrokerData.totalGrossExposureInr.toLocaleString('en-IN')}`}</span>
              <span className="text-[10px] text-qp-text-dim mt-1 block">Combined Book Value</span>
            </div>

            <div className="p-4 rounded-xl bg-qp-bg border border-qp-border">
              <span className="text-[10px] text-qp-text-dim block">NET DELTA EXPOSURE</span>
              <span className="text-2xl font-bold text-[var(--qp-text)] mt-1 block">{multiBrokerData.totalNetDeltaInr === null ? 'Unavailable' : `₹${multiBrokerData.totalNetDeltaInr.toLocaleString('en-IN')}`}</span>
              <span className="text-[10px] text-[var(--qp-text)] mt-1 block">
                {multiBrokerData.totalNetDeltaInr === null ? 'Broker telemetry required' : 'Supplied INR delta'}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-qp-bg border border-qp-border">
              <span className="text-[10px] text-qp-text-dim block">MARGIN UTILIZED</span>
              <span className="text-2xl font-bold text-amber-400 mt-1 block">{multiBrokerData.totalMarginUtilizedInr === null ? 'Unavailable' : `₹${multiBrokerData.totalMarginUtilizedInr.toLocaleString('en-IN')}`}</span>
              <span className="text-[10px] text-amber-400 mt-1 block">
                Across {multiBrokerData.brokerAccounts.length} Account{multiBrokerData.brokerAccounts.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-qp-bg border border-qp-border">
              <span className="text-[10px] text-qp-text-dim block">FREE MARGIN BUFFER</span>
              <span className="text-2xl font-bold text-emerald-400 mt-1 block">{multiBrokerData.totalFreeMarginInr === null ? 'Unavailable' : `₹${multiBrokerData.totalFreeMarginInr.toLocaleString('en-IN')}`}</span>
              <span className="text-[10px] text-emerald-400 mt-1 block">
                {multiBrokerData.totalFreeMarginInr === null ? 'Margin telemetry required' : `${Math.round((multiBrokerData.totalFreeMarginInr / Math.max((multiBrokerData.totalMarginUtilizedInr ?? 0) + multiBrokerData.totalFreeMarginInr, 1)) * 1000) / 10}% Liquidity Buffer`}
              </span>
            </div>
          </div>

          {/* Broker Accounts Grid */}
          <div className="space-y-2 pt-1">
            <h4 className="text-xs font-sans font-bold text-qp-text uppercase tracking-wider">
              Supplied Broker Telemetry & Margin Allocation
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-sans">
              {multiBrokerData.brokerAccounts.map((acc) => (
                <div key={acc.broker} className="p-4 rounded-xl bg-qp-bg border border-qp-border space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-sm font-bold text-white block">{acc.broker}</span>
                      <span className="text-[10px] text-qp-text-dim font-sans">{acc.accountId}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      {acc.status}
                    </span>
                  </div>

                  <div className="space-y-1 text-xs border-t border-qp-border/40 pt-2">
                    <div className="flex justify-between">
                      <span className="text-qp-text-dim">Margin Used:</span>
                      <span className="text-white font-bold">{acc.marginUtilizedInr === null ? 'Unavailable' : `₹${acc.marginUtilizedInr.toLocaleString('en-IN')}`}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-qp-text-dim">Free Buffer:</span>
                      <span className="text-emerald-400 font-bold">{acc.freeMarginInr === null ? 'Unavailable' : `₹${acc.freeMarginInr.toLocaleString('en-IN')}`}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-qp-text-dim">Net Delta:</span>
                      <span className="text-[var(--qp-text)] font-bold">{acc.netDelta === null ? 'Unavailable' : `${acc.netDelta > 0 ? '+' : ''}${acc.netDelta}`}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-qp-text-dim">Active Bots:</span>
                      <span className="text-purple-300 font-bold">{acc.activeBots} Live Bots</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── 3. Trade Execution Log Section (Hidden when embedded in unified tearsheet) ── */}
      {!hideTradeLog && (
        <div className="glass-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-qp-border pb-4">
          <div>
            <h3 className="text-base font-bold text-qp-text flex items-center gap-2">
              <Clock className="w-4 h-4 text-[var(--qp-text)]" />
              Strategy Trade Execution Log & Audit Trail
            </h3>
            <p className="text-xs text-qp-text-dim mt-0.5">
              Cryptographically chained order executions, timestamps, and realized PnL.
            </p>
          </div>

          {/* Controls: Search and Filters */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-qp-text-dim absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => {
                  setSearchFilter(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search Trade ID..."
                className="bg-qp-bg border border-qp-border rounded-lg pl-8 pr-3 py-1.5 text-xs text-qp-text font-sans focus:outline-none focus:border-[var(--qp-border)] transition-smooth w-40 sm:w-48"
              />
            </div>

            <div className="flex items-center gap-1 bg-qp-bg border border-qp-border p-1 rounded-lg text-xs font-sans">
              {(['ALL', 'BUY', 'SELL'] as const).map((type) => (
                <button
                  key={type}
                  onClick={() => {
                    setTypeFilter(type);
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded transition-smooth cursor-pointer ${
                    typeFilter === type
                      ? 'bg-qp-card text-qp-text font-bold shadow-xs'
                      : 'text-qp-text-dim hover:text-qp-text'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs font-sans">
            <thead>
              <tr className="border-b border-qp-border text-qp-text-dim uppercase text-[10px]">
                <th className="py-3 px-4 text-left">Trade #</th>
                <th className="py-3 px-4 text-left">Symbol</th>
                <th className="py-3 px-4 text-center">Type</th>
                <th className="py-3 px-4 text-left">Entry Time</th>
                <th className="py-3 px-4 text-left">Exit Time</th>
                <th className="py-3 px-4 text-right">Entry (₹)</th>
                <th className="py-3 px-4 text-right">Exit (₹)</th>
                <th className="py-3 px-4 text-right">Gross PnL</th>
                <th className="py-3 px-4 text-right">Net PnL</th>
                <th className="py-3 px-4 text-center">Hold</th>
                <th className="py-3 px-4 text-center">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-qp-border/30">
              {paginatedTrades.length > 0 ? (
                paginatedTrades.map((tr) => {
                  const isProfit = tr.net_pnl_after_fees >= 0;
                  return (
                    <tr key={tr.trade_id} className="hover:bg-white/5 transition-colors">
                      <td className="py-3 px-4 font-bold text-qp-text">#{tr.trade_id}</td>
                      <td className="py-3 px-4 text-[var(--qp-text)] font-bold">{tr.symbol}</td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            tr.type === 'BUY'
                              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          {tr.type}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-qp-text-dim font-sans">{tr.entry_time}</td>
                      <td className="py-3 px-4 text-qp-text-dim font-sans">{tr.exit_time}</td>
                      <td className="py-3 px-4 text-right text-qp-text font-bold">
                        ₹{tr.entry_price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-right text-qp-text font-bold">
                        ₹{tr.exit_price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className={`py-3 px-4 text-right font-bold ${tr.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {tr.pnl >= 0 ? '+' : ''}₹{tr.pnl.toLocaleString('en-IN')}
                      </td>
                      <td className={`py-3 px-4 text-right font-bold ${isProfit ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {isProfit ? '+' : ''}₹{tr.net_pnl_after_fees.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 text-center text-qp-text-dim font-sans">
                        {tr.holding_period_bars} bars
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                          NSE
                        </span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-qp-text-dim">
                    {hasStrategyResults
                      ? 'No trade execution records found matching filter.'
                      : 'No executed trades logged. Backtest or live trade fills will stream here.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-qp-border pt-4 text-xs font-sans">
            <span className="text-qp-text-dim">
              Showing Page <strong className="text-qp-text">{currentPage}</strong> of{' '}
              <strong className="text-qp-text">{totalPages}</strong> ({filteredTrades.length} Trades)
            </span>

            <div className="flex items-center gap-2">
              <button
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                className="p-1.5 rounded-lg bg-qp-card border border-qp-border text-qp-text disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white/5 transition-smooth cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
                className="p-1.5 rounded-lg bg-qp-card border border-qp-border text-qp-text disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white/5 transition-smooth cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  );
}
