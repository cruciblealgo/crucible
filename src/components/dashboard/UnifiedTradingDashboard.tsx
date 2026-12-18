'use client';

import React, { useEffect, useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ShieldCheck,
  RefreshCw,
  BarChart3,
  CheckCircle2,
  ShieldAlert,
  X,
  Play,
  Pause,
  Square,
  Trash2,
  RotateCcw,
  SlidersHorizontal,
  Clock,
  Activity,
  FileText,
  ChevronRight,
  Wallet,
  Layers,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useApp } from '@/context/AppContext';
import { useBroker } from '@/context/BrokerContext';
import {
  formatMarketMoney,
  formatPaperPresetShort,
  getDefaultPaperBalance,
  getMarketSessionStatus,
  getMarketUniverseMeta,
  getPaperBalancePresets,
  type MarketSessionBadgeInfo,
} from '@/lib/market-currency';
import { SlideToConfirm } from '@/components/ui/SlideToConfirm';
import { BacktestEvidencePanel } from '@/components/execution/BacktestEvidencePanel';
import { BrokerPaperOrderPanel } from '@/components/execution/BrokerPaperOrderPanel';
import { readLocalPaperDeployments, writeLocalPaperDeployments } from '@/lib/account-workspace-client';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';

interface StarterStrategyPreset {
  id: string;
  name: string;
  symbol: string;
  exchange: 'NSE' | 'NASDAQ' | 'NYSE_ARCA';
  timeframe: string;
  style: string;
  summary: string;
  stopLossPct: number;
  targetPct: number;
}

const INDIA_STARTER_BOTS: StarterStrategyPreset[] = [
  {
    id: 'niftybees-trend',
    name: 'NIFTYBEES 200-DMA Trend',
    symbol: 'NIFTYBEES',
    exchange: 'NSE',
    timeframe: '15m',
    style: 'NSE ETF · Trend',
    summary: 'Long NIFTYBEES when price > SMA(200) and RSI(14) > 50 with defined stop & target.',
    stopLossPct: 2.0,
    targetPct: 5.0,
  },
  {
    id: 'reliance-swing',
    name: 'RELIANCE EMA Swing',
    symbol: 'RELIANCE',
    exchange: 'NSE',
    timeframe: '1h',
    style: 'NSE Cash · Swing',
    summary: 'Long RELIANCE when 9 EMA crosses above 21 EMA on volume confirmation.',
    stopLossPct: 2.0,
    targetPct: 5.5,
  },
  {
    id: 'tcs-reversion',
    name: 'TCS RSI(14) Pullback',
    symbol: 'TCS',
    exchange: 'NSE',
    timeframe: '15m',
    style: 'NSE Cash · Mean Rev',
    summary: 'Long TCS when RSI(14) < 35 above SMA(100) with strict stop loss.',
    stopLossPct: 1.8,
    targetPct: 4.2,
  },
];

const US_STARTER_BOTS: StarterStrategyPreset[] = [
  {
    id: 'spy-momentum',
    name: 'SPY Momentum Filter',
    symbol: 'SPY',
    exchange: 'NYSE_ARCA',
    timeframe: '15m',
    style: 'US ETF · Trend',
    summary: 'Long SPY when price > SMA(200) and RSI(14) > 50 with defined stop & profit target.',
    stopLossPct: 2.0,
    targetPct: 5.0,
  },
  {
    id: 'qqq-mean-reversion',
    name: 'QQQ Mean Reversion',
    symbol: 'QQQ',
    exchange: 'NASDAQ',
    timeframe: '15m',
    style: 'US ETF · Mean Rev',
    summary: 'Long QQQ when RSI(14) < 30 near lower VWAP band with strict stop loss.',
    stopLossPct: 1.8,
    targetPct: 3.6,
  },
  {
    id: 'nvda-breakout',
    name: 'NVDA Volatility Breakout',
    symbol: 'NVDA',
    exchange: 'NASDAQ',
    timeframe: '1h',
    style: 'US Cash · Momentum',
    summary: 'Long NVDA when 20 EMA crosses above 50 EMA with volume surge filter.',
    stopLossPct: 2.5,
    targetPct: 6.5,
  },
];

function buildCanonicalStarterIR(preset: StarterStrategyPreset) {
  return {
    meta: {
      name: preset.name,
      version: '1.0.0',
      author: 'crucible-paper',
      description: preset.summary,
      tags: [preset.exchange === 'NSE' ? 'nse-equities' : 'us-equities', 'paper-simulation'],
      archetype: 'EQUITY_INTRADAY_RSI',
    },
    market: {
      exchange: preset.exchange,
      asset_class: 'EQUITY',
      symbols: [preset.symbol],
    },
    timeframe: {
      candle_interval: preset.timeframe,
      mandatory_square_off: null,
    },
    regime_filters: [],
    entry_conditions: [
      {
        logic: 'AND',
        direction: 'LONG',
        conditions: [
          {
            indicator: 'RSI',
            params: { period: 14 },
            field: 'value',
            operator: 'GREATER_THAN',
            compare_to: 50,
          },
        ],
      },
    ],
    exit_conditions: [
      {
        logic: 'OR',
        conditions: [
          {
            indicator: 'RSI',
            params: { period: 14 },
            field: 'value',
            operator: 'LESS_THAN',
            compare_to: 35,
          },
        ],
      },
    ],
    exit_rules: [],
    execution_legs: [
      {
        leg_id: 'L1',
        instrument_type: 'EQUITY',
        action: 'BUY',
        lot_multiplier: 1,
        order_type: 'MARKET',
        margin_sequence_priority: 1,
      },
    ],
    risk_management: {
      target_profit: { mode: 'PERCENTAGE', value: preset.targetPct },
      stop_loss: { mode: 'PERCENTAGE', value: preset.stopLossPct },
      position_sizing: 'FIXED_QTY',
      position_size_value: 1,
    },
    supervisor_limits: {
      max_strategy_drawdown_pct: 12,
      auto_kill_switch_drawdown_pct: 20,
      max_open_positions: 2,
      cooldown_after_sl_minutes: 15,
    },
  };
}

function deploymentEvidence(bot: any) {
  const manifest =
    bot.execution_manifest && typeof bot.execution_manifest === 'object'
      ? bot.execution_manifest
      : null;
  return {
    task_id: bot.task_id ?? manifest?.task_id,
    status: bot.status,
    engine: bot.execution_engine ?? manifest?.engine,
    ir_hash: manifest?.ir_hash ?? bot.ir_hash,
    strategy_id: bot.strategy_id ?? manifest?.strategy_id ?? null,
    strategy_revision: bot.strategy_revision ?? manifest?.strategy_revision ?? null,
    period: bot.backtest_period ?? manifest?.period,
    data_reference: bot.data_reference ?? manifest?.data_reference,
  };
}

function extractStrategyRulesSummary(bot: any) {
  const ir =
    bot.execution_manifest?.strategy_ir ||
    bot.runner_state?.strategy_ir ||
    bot.strategy_ir ||
    null;

  const formatCond = (c: any) => {
    const ind = c.indicator || 'Signal';
    const op = String(c.operator || '').toLowerCase().replace(/_/g, ' ');
    const cmp =
      typeof c.compare_to === 'object' && c.compare_to !== null
        ? `${c.compare_to.indicator || 'Ref'}`
        : String(c.compare_to ?? '');
    return `${ind} ${op} ${cmp}`.trim();
  };

  const entries: string[] = [];
  if (Array.isArray(ir?.entry_conditions)) {
    ir.entry_conditions.forEach((blk: any) => {
      if (Array.isArray(blk?.conditions)) {
        entries.push(blk.conditions.map(formatCond).join(` ${blk.logic || 'AND'} `));
      }
    });
  }

  const exits: string[] = [];
  if (Array.isArray(ir?.exit_conditions)) {
    ir.exit_conditions.forEach((blk: any) => {
      if (Array.isArray(blk?.conditions)) {
        exits.push(blk.conditions.map(formatCond).join(` ${blk.logic || 'OR'} `));
      }
    });
  }

  const rm = ir?.risk_management;
  const sup = ir?.supervisor_limits;

  return {
    entries: entries.length ? entries : [bot.summary || 'Systematic cash equity signal evaluation'],
    exits: exits.length ? exits : ['Target / stop exit evaluation on active bars'],
    stopLoss: rm?.stop_loss?.value != null ? `${rm.stop_loss.value}%` : '2.0%',
    targetProfit: rm?.target_profit?.value != null ? `${rm.target_profit.value}%` : '5.0%',
    maxDdPct: Number(sup?.max_strategy_drawdown_pct ?? 15),
    maxPositions: Number(sup?.max_open_positions ?? 3),
  };
}

type InspectorTab = 'overview' | 'orders' | 'risk' | 'logs';

export function UnifiedTradingDashboard() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');

  const { user, isLoading: isAuthLoading } = useAuth();
  const { marketRegime } = useApp();
  const {
    connectedBrokers,
    activeBrokers,
    primaryBroker,
    activeBrokerSession,
    validateBrokerSession,
  } = useBroker();

  const marketMeta = getMarketUniverseMeta(marketRegime);
  const starterBots = marketRegime === 'INDIA' ? INDIA_STARTER_BOTS : US_STARTER_BOTS;
  const balancePresets = getPaperBalancePresets(marketRegime);
  const defaultBalance = getDefaultPaperBalance(marketRegime);
  const ownerId = user?.id || 'guest';

  const [deployments, setDeployments] = useState<any[]>([]);
  const [brokerPortfolio, setBrokerPortfolio] = useState<{
    holdings: any[];
    positions: any[];
    orders: any[];
    syncedAt?: string;
  }>({ holdings: [], positions: [], orders: [] });
  const [liveQuotes, setLiveQuotes] = useState<
    Record<string, { price: number; change: number; changePct: number }>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [marketBadge, setMarketBadge] = useState<MarketSessionBadgeInfo>(() =>
    getMarketSessionStatus(marketRegime)
  );

  // Main Left Panel Tabs (Live Trades Taken | Live Portfolio & Positions)
  const [liveMainTab, setLiveMainTab] = useState<'trades' | 'portfolio'>(
    tabParam === 'portfolio' ? 'portfolio' : 'trades'
  );
  // Right Compact Paper Board Tabs
  const [paperBoardTab, setPaperBoardTab] = useState<'bots' | 'orders'>(
    tabParam === 'orders' ? 'orders' : 'bots'
  );

  // Paper Balance & Reset Modal
  const [paperBalance, setPaperBalance] = useState<number>(defaultBalance);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [pendingBalance, setPendingBalance] = useState<number>(defaultBalance);

  // Paper Starter State
  const [selectedStarterId, setSelectedStarterId] = useState<string>(starterBots[0].id);
  const [isDeployingStarter, setIsDeployingStarter] = useState(false);

  // Bot Inspector Drawer
  const [inspectedBotId, setInspectedBotId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('overview');
  const [botNoteDraft, setBotNoteDraft] = useState('');
  const [botNotes, setBotNotes] = useState<Array<{ id: string; text: string; createdAt: string }>>([]);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedStarterId(starterBots[0].id);
    setMarketBadge(getMarketSessionStatus(marketRegime));
  }, [marketRegime]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem(`crucible_paper_balance:${ownerId}:${marketRegime}`);
      if (saved && Number.isFinite(Number(saved)) && Number(saved) > 0) {
        const val = Number(saved);
        setPaperBalance(val);
        setPendingBalance(val);
      } else {
        const fallback = getDefaultPaperBalance(marketRegime);
        setPaperBalance(fallback);
        setPendingBalance(fallback);
      }
    } catch {}
  }, [ownerId, marketRegime]);

  const fetchDeployments = useCallback(async () => {
    try {
      let data: any[] | null = null;
      try {
        const signal =
          typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
            ? AbortSignal.timeout(8000)
            : undefined;
        const res = await fetch('/api/deployments', { cache: 'no-store', signal });
        if (res.ok) {
          const json = await res.json();
          if (json.deployments && Array.isArray(json.deployments)) {
            data = json.deployments;
          }
        }
      } catch {}

      const localBots = readLocalPaperDeployments(user?.id || null).filter(
        (bot) => bot.ownerId === ownerId
      );

      const seen = new Set<string>();
      const finalBots: any[] = [];
      for (const b of data || []) {
        const key = String(b.id || b.deployment_id || '').trim();
        if (key && !seen.has(key)) {
          seen.add(key);
          finalBots.push(b);
        }
      }
      for (const b of localBots) {
        const key = String(b.id || b.deployment_id || '').trim();
        if (key && !seen.has(key)) {
          seen.add(key);
          finalBots.push(b);
        }
      }

      setDeployments(finalBots);
      setError(null);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setError(err?.message || 'Failed to load execution state.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [user?.id, ownerId]);

  useEffect(() => {
    if (isAuthLoading) return;
    fetchDeployments();
    const interval = setInterval(() => {
      fetchDeployments();
      setMarketBadge(getMarketSessionStatus(marketRegime));
    }, 8000);

    const paperSyncInterval = setInterval(() => {
      if (user?.id) {
        fetch('/api/deployments/paper-sync', { method: 'POST' })
          .then((r) => (r.ok ? fetchDeployments() : null))
          .catch(() => {});
      }
    }, 60000);

    const onAdded = () => fetchDeployments();
    window.addEventListener('crucible_deployment_added', onAdded);
    return () => {
      clearInterval(interval);
      clearInterval(paperSyncInterval);
      window.removeEventListener('crucible_deployment_added', onAdded);
    };
  }, [ownerId, isAuthLoading, fetchDeployments, marketRegime]);

  useEffect(() => {
    if (deployments.length === 0) return;
    const symbols = Array.from(new Set(deployments.map((b) => b.asset || b.symbol || marketMeta.defaultSymbol)));
    let mounted = true;
    const pollTicks = async () => {
      const updates: Record<string, { price: number; change: number; changePct: number }> = {};
      await Promise.all(
        symbols.map(async (sym) => {
          try {
            const res = await fetch(`/api/chart/live-tick?symbol=${encodeURIComponent(sym)}`);
            if (res.ok) {
              const tick = await res.json();
              if (tick?.price) {
                updates[sym] = {
                  price: tick.price,
                  change: tick.change || 0,
                  changePct: tick.changePct || 0,
                };
              }
            }
          } catch {}
        })
      );
      if (mounted && Object.keys(updates).length > 0) {
        setLiveQuotes((prev) => ({ ...prev, ...updates }));
      }
    };
    pollTicks();
    const t = setInterval(pollTicks, 4000);
    return () => {
      mounted = false;
      clearInterval(t);
    };
  }, [deployments, marketMeta.defaultSymbol]);

  // Partition deployments: LIVE vs PAPER
  const liveBots = useMemo(
    () =>
      deployments.filter((b) => {
        const m = String(b.mode || '').toUpperCase();
        return m === 'LIVE' || m === 'LIVE_AUTO' || m === 'LIVE_DIRECT';
      }),
    [deployments]
  );

  const paperBots = useMemo(
    () =>
      deployments.filter((b) => {
        const m = String(b.mode || 'PAPER').toUpperCase();
        return m !== 'LIVE' && m !== 'LIVE_AUTO' && m !== 'LIVE_DIRECT';
      }),
    [deployments]
  );

  const extractTrades = useCallback((bots: any[]) => {
    const list: any[] = [];
    bots.forEach((bot) => {
      const trades = Array.isArray(bot.trades)
        ? bot.trades
        : Array.isArray(bot.paper_trades)
        ? bot.paper_trades
        : [];
      trades.forEach((t: any) => {
        list.push({
          id: t.id ? String(t.id).substring(0, 10) : `${bot.id || 'BOT'}-${list.length + 1}`,
          botId: bot.id,
          strategyName: bot.strategy_name || 'Equity Strategy',
          symbol: t.symbol || bot.asset || bot.symbol || marketMeta.defaultSymbol,
          side: String(t.side || 'BUY').toUpperCase(),
          type: String(t.order_type || 'MARKET').toUpperCase(),
          qty: t.qty ?? t.quantity ?? null,
          price: t.entry_price ?? t.price ?? null,
          pnl: t.pnl ?? t.net_pnl_after_fees ?? null,
          status:
            t.status === 'CLOSED'
              ? 'FILLED'
              : t.status === 'OPEN'
              ? 'OPEN'
              : t.status === 'FILLED'
              ? 'FILLED'
              : t.status === 'PENDING'
              ? 'PENDING'
              : 'EXECUTED',
          broker: bot.broker || 'BROKER',
          orderId: t.order_id || null,
          clientOrderId: t.client_order_id || null,
          createdAt: t.created_at || null,
          time: t.created_at
            ? new Intl.DateTimeFormat('en-US', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              }).format(new Date(t.created_at))
            : 'Session',
        });
      });
    });
    return list;
  }, [marketMeta.defaultSymbol]);

  const liveOrders = useMemo(() => extractTrades(liveBots), [liveBots, extractTrades]);
  const paperOrders = useMemo(() => extractTrades(paperBots), [paperBots, extractTrades]);
  const allOrders = useMemo(() => [...liveOrders, ...paperOrders], [liveOrders, paperOrders]);

  const liveMetrics = useMemo(() => {
    let allocated = 0;
    let totalPnl = 0;
    let runningCount = 0;
    let openPositions = 0;
    liveBots.forEach((bot) => {
      const st = String(bot.status || '').toUpperCase();
      if (st === 'ACTIVE' || st === 'RUNNING') runningCount++;
      allocated += Number(bot.capital || bot.allocated_capital || 0);
      totalPnl += Number(bot.live_pnl ?? 0);
      openPositions += Number(bot.open_positions ?? 0);
    });
    return { allocated, totalPnl, runningCount, openPositions };
  }, [liveBots]);

  const paperMetrics = useMemo(() => {
    let totalPnl = 0;
    let runningCount = 0;
    paperBots.forEach((bot) => {
      const st = String(bot.status || '').toUpperCase();
      if (st === 'ACTIVE' || st === 'RUNNING') runningCount++;
      totalPnl += Number(bot.live_pnl ?? 0);
    });
    return {
      totalEquity: paperBalance + totalPnl,
      totalPnl,
      runningCount,
    };
  }, [paperBots, paperBalance]);

  const totalActiveRunning = useMemo(
    () =>
      deployments.filter((b) => {
        const st = String(b.status || '').toUpperCase();
        return st === 'ACTIVE' || st === 'RUNNING';
      }).length,
    [deployments]
  );

  const inspectedBot = useMemo(
    () => deployments.find((b) => String(b.id) === String(inspectedBotId)) || null,
    [deployments, inspectedBotId]
  );

  useEffect(() => {
    if (!inspectedBot || typeof window === 'undefined') {
      setBotNotes([]);
      return;
    }
    try {
      const raw = localStorage.getItem(`crucible_bot_notes:${inspectedBot.id}`);
      setBotNotes(raw ? JSON.parse(raw) : []);
    } catch {
      setBotNotes([]);
    }
  }, [inspectedBot?.id]);

  useEffect(() => {
    if (!inspectedBot) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectedBotId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspectedBot]);

  // Broker status summary
  const hasBrokers = connectedBrokers.length > 0;
  const primaryBrokerName = primaryBroker || activeBrokers[0]?.broker_name || connectedBrokers[0]?.broker_name || null;
  const isBrokerLiveValid = activeBrokerSession ? validateBrokerSession(activeBrokerSession).isValid : false;

  // Trading mode toggle — default to 'paper' when no broker is connected
  const [tradingMode, setTradingMode] = useState<'live' | 'paper'>(() =>
    hasBrokers ? 'live' : 'paper'
  );

  // Fetch examined client broker holdings, open positions & live orders when signed-in + broker active
  useEffect(() => {
    if (!user?.id || !hasBrokers || !primaryBrokerName || !isBrokerLiveValid) {
      setBrokerPortfolio({ holdings: [], positions: [], orders: [] });
      return;
    }
    let cancelled = false;
    fetch(`/api/broker/holdings?broker=${encodeURIComponent(primaryBrokerName)}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const h = Array.isArray(data.holdings) ? data.holdings : Array.isArray(data.holdings?.data) ? data.holdings.data : [];
        const p = Array.isArray(data.positions) ? data.positions : Array.isArray(data.positions?.data) ? data.positions.data : [];
        const o = Array.isArray(data.orders) ? data.orders : Array.isArray(data.orders?.data) ? data.orders.data : [];
        setBrokerPortfolio({ holdings: h, positions: p, orders: o, syncedAt: data.synced_at });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user?.id, hasBrokers, primaryBrokerName, isBrokerLiveValid]);

  // Lifecycle Actions
  const handleStatusChange = async (id: string, nextStatus: 'PAUSED' | 'ACTIVE') => {
    setActionBusyId(id);
    try {
      const res = await fetch('/api/deployments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deployment_id: id, status: nextStatus }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || payload?.success !== true) {
        throw new Error(payload?.error || `Could not update status to ${nextStatus}.`);
      }
      if (typeof window !== 'undefined') {
        const stored = readLocalPaperDeployments(user?.id || null);
        writeLocalPaperDeployments(
          user?.id || null,
          stored.map((b: any) => (b.id === id ? { ...b, status: payload.status || nextStatus } : b))
        );
      }
      setNotice(nextStatus === 'PAUSED' ? 'Strategy paused.' : 'Strategy resumed.');
      setTimeout(() => setNotice(null), 3500);
      await fetchDeployments();
    } catch (e: any) {
      setError(e?.message || `Failed to update status.`);
    } finally {
      setActionBusyId(null);
    }
  };

  const handleStopDeployment = async (id: string) => {
    setActionBusyId(id);
    try {
      const res = await fetch('/api/deployments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deployment_id: id, action: 'STOP' }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || payload?.success !== true || payload?.status === 'ACTIVE' || payload?.status === 'RUNNING') {
        throw new Error(payload?.error || 'Could not confirm stop.');
      }
      if (typeof window !== 'undefined') {
        const stored = readLocalPaperDeployments(user?.id || null);
        writeLocalPaperDeployments(
          user?.id || null,
          stored.map((b: any) => (b.id === id ? { ...b, status: payload.status || 'STOPPED' } : b))
        );
      }
      setNotice('Strategy stopped.');
      setTimeout(() => setNotice(null), 3500);
      await fetchDeployments();
    } catch (e: any) {
      setError(e?.message || 'Stop failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleArchiveDeployment = async (id: string) => {
    setActionBusyId(id);
    try {
      const res = await fetch(`/api/deployments?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const payload = await res.json().catch(() => null);
      if (!res.ok || payload?.success !== true) {
        throw new Error(payload?.error || 'Archive could not be confirmed.');
      }
      if (typeof window !== 'undefined') {
        const stored = readLocalPaperDeployments(user?.id || null);
        writeLocalPaperDeployments(user?.id || null, stored.filter((b: any) => b.id !== id));
      }
      if (inspectedBotId === id) setInspectedBotId(null);
      setDeployments((prev) => prev.filter((b) => b.id !== id));
      setNotice('Strategy removed from board.');
      setTimeout(() => setNotice(null), 3500);
    } catch (e: any) {
      setError(e?.message || 'Archive failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleEmergencyKillAll = async () => {
    const activeBots = deployments.filter((b) => {
      const s = String(b.status || '').toUpperCase();
      return s === 'ACTIVE' || s === 'RUNNING';
    });
    const failures: string[] = [];
    for (const bot of activeBots) {
      try {
        const res = await fetch('/api/deployments', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deployment_id: bot.id, action: 'STOP' }),
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok || payload?.success !== true) {
          failures.push(bot.strategy_name || bot.id);
        }
      } catch {
        failures.push(bot.strategy_name || bot.id);
      }
    }
    if (failures.length) {
      setError(`Some bots could not confirm stop: ${failures.join(', ')}`);
      await fetchDeployments();
      throw new Error('Emergency stop incomplete.');
    }
    await fetchDeployments();
  };

  const handleDeployPaperStarter = async () => {
    if (isDeployingStarter) return;
    const preset = starterBots.find((p) => p.id === selectedStarterId) || starterBots[0];
    setIsDeployingStarter(true);
    setError(null);
    try {
      const starterIR = buildCanonicalStarterIR(preset);
      const res = await fetch('/api/deploy/paper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          strategy_name: preset.name,
          asset: preset.symbol,
          symbol: preset.symbol,
          timeframe: preset.timeframe,
          capital: paperBalance,
          allocated_capital: paperBalance,
          strategy_ir: starterIR,
          strategy_spec: starterIR,
          mode: 'PAPER',
          broker: 'CRUCIBLE_SANDBOX',
          market_regime: marketMeta.apiMarketRegime,
          byob_consent: true,
        }),
      });
      const payload = await res.json().catch(() => null);
      if (res.ok && payload?.success === true && (payload?.status === 'ACTIVE' || payload?.dispatch_status === 'ACTIVE')) {
        const depRecord = payload.data || {
          id: payload.deploymentId || `PAPER-${Date.now()}`,
          strategy_name: preset.name,
          asset: preset.symbol,
          symbol: preset.symbol,
          timeframe: preset.timeframe,
          capital: paperBalance,
          allocated_capital: paperBalance,
          mode: 'PAPER',
          status: 'ACTIVE',
          broker: 'CRUCIBLE_SANDBOX',
          execution_manifest: { strategy_ir: starterIR },
          created_at: new Date().toISOString(),
        };
        const stored = readLocalPaperDeployments(user?.id || null);
        writeLocalPaperDeployments(user?.id || null, [depRecord, ...stored]);
        await fetchDeployments();
        setNotice(`${preset.name} (${preset.symbol}) added to Paper Board.`);
        setTimeout(() => setNotice(null), 4000);
      } else {
        setError(payload?.error || payload?.message || 'Sign in or configure a backtest in Studio before activating a paper runner.');
      }
    } catch {
      setError('Unable to reach paper deployment runner.');
    } finally {
      setIsDeployingStarter(false);
    }
  };

  const handleConfirmBalanceUpdate = (nextBalance: number) => {
    const safeBalance = Math.max(1000, Math.round(nextBalance));
    setPaperBalance(safeBalance);
    setPendingBalance(safeBalance);
    try {
      localStorage.setItem(`crucible_paper_balance:${ownerId}:${marketRegime}`, String(safeBalance));
    } catch {}
    setIsResetModalOpen(false);
    setNotice(`Paper balance updated to ${formatMarketMoney(safeBalance, marketRegime, { decimals: 0 })}.`);
    setTimeout(() => setNotice(null), 3500);
  };

  const handleSaveBotNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedBot || !botNoteDraft.trim()) return;
    const next = [{ id: `note-${Date.now()}`, text: botNoteDraft.trim(), createdAt: new Date().toISOString() }, ...botNotes];
    setBotNotes(next);
    setBotNoteDraft('');
    try {
      localStorage.setItem(`crucible_bot_notes:${inspectedBot.id}`, JSON.stringify(next));
    } catch {}
  };

  return (
    <div className="w-full max-w-screen-2xl mx-auto px-3 lg:px-8 py-3 lg:py-6 font-sans">
      {/* ── HEADER BAR ───────────────────────────────────────────── */}
      <div className="flex items-center justify-between pb-2.5 lg:pb-4 border-b border-[var(--qp-border)] mb-3 lg:mb-5 gap-2 lg:gap-3">
        <div className="flex items-center gap-2 lg:gap-3 min-w-0">
          <h1 className="text-base sm:text-xl font-bold text-[var(--qp-text)] tracking-tight shrink-0">
            Dashboard
          </h1>
          <span
            className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] px-2 py-0.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[var(--qp-text-muted)] shrink-0"
            title={marketBadge.detail}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                marketBadge.isOpen ? 'bg-emerald-500' : 'bg-[var(--qp-text-dim)]'
              }`}
            />
            <span className="hidden sm:inline">{marketBadge.label}</span>
          </span>
          <Link
            href="/settings"
            className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[11px] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition-colors"
            title="Configured globally in Settings"
          >
            {marketMeta.exchangeLabel} · {marketMeta.currencyCode}
          </Link>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Live | Paper segmented mode toggle */}
          <div
            className="flex items-center p-0.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)]"
            role="tablist"
            aria-label="Trading mode"
          >
            {(
              [
                { id: 'live' as const, label: 'Live' },
                { id: 'paper' as const, label: 'Paper' },
              ]
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={tradingMode === m.id}
                onClick={() => setTradingMode(m.id)}
                className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  tradingMode === m.id
                    ? 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-xs'
                    : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text-muted)] border border-transparent'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setIsLoading(true);
              fetchDeployments();
            }}
            className="terminal-btn-secondary px-2 sm:px-2.5 py-1.5 sm:py-2 text-xs"
            title="Refresh execution data"
            aria-label="Refresh execution data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          {/* Single broker status pill → /brokers (desktop/tablet; mobile accesses Brokers via More) */}
          <div className="hidden sm:flex items-center gap-2">
            <Link
              href="/brokers"
              className="terminal-btn-secondary text-xs inline-flex items-center gap-1.5"
              title={
                isBrokerLiveValid && primaryBrokerName
                  ? `${primaryBrokerName} connected — manage in Brokers`
                  : 'No broker linked — connect in Brokers'
              }
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isBrokerLiveValid && primaryBrokerName ? 'bg-emerald-500' : 'bg-[var(--qp-text-dim)]'
                }`}
              />
              <span>{isBrokerLiveValid && primaryBrokerName ? `${primaryBrokerName} Connected` : 'Broker: Disconnected'}</span>
            </Link>
            <Link
              href="/builder"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#ff6a00] hover:bg-[#e85d00] text-white font-semibold text-xs transition-colors shadow-xs"
            >
              <FurnaceIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Strategy Studio</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Notices & Alerts */}
      {notice && (
        <div
          role="status"
          className="mb-4 px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer p-0.5">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 px-4 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer p-0.5">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {totalActiveRunning > 0 && (
        <div className="mb-5 px-4 py-3 border border-rose-500/30 bg-rose-500/5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-rose-500 font-semibold">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              Emergency Kill Switch — {totalActiveRunning} active {totalActiveRunning === 1 ? 'bot running' : 'bots running'}
            </span>
          </div>
          <div className="sm:w-72">
            <SlideToConfirm
              onConfirm={handleEmergencyKillAll}
              label="Slide to halt all bots"
              confirmedLabel="All bots stopped"
              variant="danger"
            />
          </div>
        </div>
      )}

      {/* ── MAIN WORKSPACE: full-width in both modes — Live desk in Live mode, Paper Board in Paper mode ── */}
      <div className="grid grid-cols-1 gap-5 items-start">
        {/* ══ PRIMARY COLUMN ══ */}
        <div className="space-y-5 min-w-0">
          {/* 3-Metric strip (mode-aware: Live desk vs Paper board) */}
          <div className="terminal-card">
            <div className="grid grid-cols-3 divide-x divide-[var(--qp-border)]">
              <div className="px-2.5 py-2.5 sm:px-5 sm:py-4 min-w-0">
                <div className="text-[9px] sm:text-[10px] uppercase tracking-wider sm:tracking-widest text-[var(--qp-text-dim)] font-semibold mb-0.5 sm:mb-1 truncate">
                  {tradingMode === 'paper' ? 'Paper Equity' : 'Equity'}
                </div>
                <div className="text-sm sm:text-xl font-bold tabular-nums text-[var(--qp-text)] truncate">
                  {tradingMode === 'paper'
                    ? formatMarketMoney(paperMetrics.totalEquity, marketRegime)
                    : formatMarketMoney(liveMetrics.allocated + liveMetrics.totalPnl, marketRegime)}
                </div>
                <div className="hidden sm:block text-[11px] text-[var(--qp-text-dim)] mt-0.5 truncate">
                  {tradingMode === 'paper'
                    ? `Paper · Base ${formatMarketMoney(paperBalance, marketRegime, { decimals: 0 })}`
                    : liveBots.length > 0
                    ? `${liveBots.length} live ${liveBots.length === 1 ? 'allocation' : 'allocations'}`
                    : 'Live desk · awaiting deployment'}
                </div>
              </div>

              <div className="px-2.5 py-2.5 sm:px-5 sm:py-4 min-w-0">
                <div className="text-[9px] sm:text-[10px] uppercase tracking-wider sm:tracking-widest text-[var(--qp-text-dim)] font-semibold mb-0.5 sm:mb-1 truncate">
                  Today&apos;s P&amp;L
                </div>
                <div
                  className={`text-sm sm:text-xl font-bold tabular-nums truncate ${
                    (tradingMode === 'paper' ? paperMetrics.totalPnl : liveMetrics.totalPnl) > 0
                      ? 'text-emerald-500'
                      : (tradingMode === 'paper' ? paperMetrics.totalPnl : liveMetrics.totalPnl) < 0
                      ? 'text-rose-500'
                      : 'text-[var(--qp-text)]'
                  }`}
                >
                  {formatMarketMoney(
                    tradingMode === 'paper' ? paperMetrics.totalPnl : liveMetrics.totalPnl,
                    marketRegime,
                    { signed: true }
                  )}
                </div>
                <div className="hidden sm:block text-[11px] text-[var(--qp-text-dim)] mt-0.5 tabular-nums">
                  {tradingMode === 'paper'
                    ? `${paperOrders.length} sim ${paperOrders.length === 1 ? 'fill' : 'fills'} recorded`
                    : `${liveOrders.length} live ${liveOrders.length === 1 ? 'trade' : 'trades'} recorded`}
                </div>
              </div>

              <div className="px-2.5 py-2.5 sm:px-5 sm:py-4 min-w-0">
                <div className="text-[9px] sm:text-[10px] uppercase tracking-wider sm:tracking-widest text-[var(--qp-text-dim)] font-semibold mb-0.5 sm:mb-1 truncate">
                  Active Bots
                </div>
                <div className="text-sm sm:text-xl font-bold tabular-nums text-[var(--qp-text)]">
                  {tradingMode === 'paper' ? paperMetrics.runningCount : liveMetrics.runningCount}
                  <span className="text-[11px] sm:text-xs font-normal text-[var(--qp-text-dim)] ml-1">
                    / {tradingMode === 'paper' ? paperBots.length : liveBots.length}
                  </span>
                </div>
                <div className="hidden sm:block text-[11px] text-[var(--qp-text-dim)] mt-0.5 tabular-nums">
                  {tradingMode === 'paper'
                    ? `${paperBots.length} paper ${paperBots.length === 1 ? 'bot' : 'bots'} on board`
                    : `${liveMetrics.openPositions} open ${liveMetrics.openPositions === 1 ? 'position' : 'positions'}`}
                </div>
              </div>
            </div>
          </div>

          {/* Primary Ledger (live mode only) — in Paper mode the Paper Board below takes the full width */}
          {tradingMode === 'live' && (
          <div className="terminal-card">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-3.5 pb-0 border-b border-[var(--qp-border)] bg-[var(--qp-surface)]">
              <div className="flex items-center gap-6">
                {[
                  { id: 'trades' as const, label: `Live Trades Taken (${liveOrders.length})` },
                  { id: 'portfolio' as const, label: `Live Portfolio & Bots (${liveBots.length})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLiveMainTab(tab.id)}
                    className={`relative pb-3 text-xs font-semibold transition-colors cursor-pointer ${
                      liveMainTab === tab.id
                        ? 'text-[var(--qp-text)]'
                        : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text-muted)]'
                    }`}
                  >
                    {tab.label}
                    {liveMainTab === tab.id && (
                      <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[var(--qp-text)] rounded-t" />
                    )}
                  </button>
                ))}
              </div>

            </div>

            {liveMainTab === 'trades' ? (
              isLoading ? (
                <div className="px-4 py-12 flex items-center justify-center gap-2 text-xs text-[var(--qp-text-dim)]">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Loading live executions...</span>
                </div>
              ) : liveOrders.length === 0 ? (
                <div className="p-8 sm:p-10 text-center space-y-3">
                  <div className="w-10 h-10 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] flex items-center justify-center mx-auto">
                    <BarChart3 className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 max-w-md mx-auto">
                    <h3 className="text-sm font-semibold text-[var(--qp-text)]">No Live Trades Taken Yet</h3>
                    <p className="text-xs text-[var(--qp-text-dim)] leading-relaxed">
                      Real-money broker fills from active strategies will stream into this ledger with exact entry price, quantity, and realized P&amp;L.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <Link
                      href="/builder"
                      className="terminal-btn-secondary text-xs inline-flex items-center gap-1.5"
                    >
                      <FurnaceIcon className="w-3.5 h-3.5" />
                      <span>Open Strategy Studio</span>
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  {/* Mobile cards */}
                  <div className="md:hidden divide-y divide-[var(--qp-border)]">
                    {liveOrders.map((ord) => (
                      <div key={ord.id} className="p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                ord.side === 'BUY'
                                  ? 'border-emerald-500/30 text-emerald-500 bg-emerald-500/10'
                                  : 'border-rose-500/30 text-rose-500 bg-rose-500/10'
                              }`}
                            >
                              {ord.side}
                            </span>
                            <span className="font-bold text-xs text-[var(--qp-text)]">{ord.symbol}</span>
                          </div>
                          <span className="text-[11px] text-[var(--qp-text-dim)] tabular-nums">{ord.time}</span>
                        </div>
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="text-[var(--qp-text-muted)] truncate max-w-[180px]">{ord.strategyName}</span>
                          <span className="font-semibold text-[var(--qp-text)]">
                            {ord.qty ?? 1} @ {ord.price != null ? formatMarketMoney(Number(ord.price), marketRegime) : '—'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                  {/* Desktop table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] border-b border-[var(--qp-border)] bg-[var(--qp-bg)]/40">
                        <tr>
                          <th className="px-4 py-2.5">Side</th>
                          <th className="px-4 py-2.5">Symbol</th>
                          <th className="px-4 py-2.5">Strategy</th>
                          <th className="px-4 py-2.5 text-right">Qty</th>
                          <th className="px-4 py-2.5 text-right">Fill Price</th>
                          <th className="px-4 py-2.5 text-right">P&amp;L</th>
                          <th className="px-4 py-2.5 text-right">Status</th>
                          <th className="px-4 py-2.5 text-right">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--qp-border)]/70">
                        {liveOrders.map((ord) => (
                          <tr key={ord.id} className="hover:bg-[var(--qp-surface-hover)] transition-colors">
                            <td className="px-4 py-3">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                  ord.side === 'BUY'
                                    ? 'border-emerald-500/30 text-emerald-500 bg-emerald-500/10'
                                    : 'border-rose-500/30 text-rose-500 bg-rose-500/10'
                                }`}
                              >
                                {ord.side}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-semibold text-[var(--qp-text)]">{ord.symbol}</td>
                            <td className="px-4 py-3 text-[var(--qp-text-muted)] truncate max-w-[180px]">{ord.strategyName}</td>
                            <td className="px-4 py-3 text-right tabular-nums text-[var(--qp-text)]">{ord.qty ?? '—'}</td>
                            <td className="px-4 py-3 text-right tabular-nums text-[var(--qp-text)]">
                              {ord.price != null ? formatMarketMoney(Number(ord.price), marketRegime) : '—'}
                            </td>
                            <td
                              className={`px-4 py-3 text-right tabular-nums font-semibold ${
                                ord.pnl == null
                                  ? 'text-[var(--qp-text-muted)]'
                                  : Number(ord.pnl) >= 0
                                  ? 'text-emerald-500'
                                  : 'text-rose-500'
                              }`}
                            >
                              {ord.pnl != null ? formatMarketMoney(Number(ord.pnl), marketRegime, { signed: true }) : '—'}
                            </td>
                            <td className="px-4 py-3 text-right text-[11px] text-emerald-500">{ord.status}</td>
                            <td className="px-4 py-3 text-right text-[11px] text-[var(--qp-text-dim)] tabular-nums">{ord.time}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )
            ) : liveBots.length === 0 && brokerPortfolio.holdings.length === 0 && brokerPortfolio.positions.length === 0 ? (
              <div className="p-8 sm:p-10 text-center space-y-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] flex items-center justify-center mx-auto">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="space-y-1 max-w-md mx-auto">
                  <h3 className="text-sm font-semibold text-[var(--qp-text)]">No Examined Live Portfolio</h3>
                  <p className="text-xs text-[var(--qp-text-dim)] leading-relaxed">
                    Once you link a broker API or promote a strategy, your examined client holdings, open positions, and live risk guardrails appear here.
                  </p>
                </div>
              </div>
            ) : (
              <>
              {(brokerPortfolio.holdings.length > 0 || brokerPortfolio.positions.length > 0) && (
                <div className="p-4 border-b border-[var(--qp-border)] bg-[var(--qp-bg)]/30 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--qp-text)]">
                      Examined Client Holdings &amp; Positions ({brokerPortfolio.holdings.length + brokerPortfolio.positions.length})
                    </span>
                    <span className="text-[11px] text-[var(--qp-text-dim)]">
                      {primaryBrokerName}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {[...brokerPortfolio.positions, ...brokerPortfolio.holdings].slice(0, 6).map((item: any, idx: number) => {
                      const sym = item.tradingSymbol || item.tradingsymbol || item.symbol || `Asset ${idx + 1}`;
                      const qty = Number(item.netQty ?? item.quantity ?? item.totalQty ?? 0);
                      const pnl = Number(item.unrealizedProfit ?? item.pnl ?? item.realizedProfit ?? 0);
                      return (
                        <div key={`${sym}-${idx}`} className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--qp-text)] truncate">{sym}</div>
                            <div className="text-[11px] text-[var(--qp-text-dim)] tabular-nums">Qty {qty}</div>
                          </div>
                          <div className={`font-semibold tabular-nums ${pnl >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                            {formatMarketMoney(pnl, marketRegime, { signed: true })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="divide-y divide-[var(--qp-border)]">
                {liveBots.map((bot) => {
                  const sym = bot.asset || bot.symbol || marketMeta.defaultSymbol;
                  const cap = Number(bot.capital || bot.allocated_capital || 0);
                  const livePnl = bot.live_pnl == null ? 0 : Number(bot.live_pnl);
                  const st = String(bot.status || 'PAUSED').toUpperCase();
                  const isActive = st === 'ACTIVE' || st === 'RUNNING';
                  const isPaused = st === 'PAUSED';
                  const busy = actionBusyId === bot.id;

                  return (
                    <div
                      key={bot.id}
                      onClick={() => {
                        setInspectorTab('overview');
                        setInspectedBotId(String(bot.id));
                      }}
                      className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[var(--qp-text)] truncate">
                            {bot.strategy_name || 'Live Strategy'}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]">
                            {sym} · {bot.timeframe || '15m'}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--qp-text-dim)] tabular-nums">
                          Allocated {formatMarketMoney(cap, marketRegime, { decimals: 0 })}
                          {liveQuotes[sym] ? ` · LTP ${formatMarketMoney(liveQuotes[sym].price, marketRegime)}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="text-right tabular-nums">
                          <div
                            className={`text-sm font-bold ${
                              livePnl > 0 ? 'text-emerald-500' : livePnl < 0 ? 'text-rose-500' : 'text-[var(--qp-text)]'
                            }`}
                          >
                            {formatMarketMoney(livePnl, marketRegime, { signed: true })}
                          </div>
                          <div className="text-[11px] text-[var(--qp-text-dim)]">{st}</div>
                        </div>
                        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                          {isActive && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleStatusChange(bot.id, 'PAUSED')}
                              className="px-2.5 py-1 rounded-md border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer"
                            >
                              Pause
                            </button>
                          )}
                          {isPaused && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleStatusChange(bot.id, 'ACTIVE')}
                              className="px-2.5 py-1 rounded-md border border-[var(--qp-border)] text-xs text-[var(--qp-text)] cursor-pointer"
                            >
                              Resume
                            </button>
                          )}
                          {(isActive || isPaused) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleStopDeployment(bot.id)}
                              className="px-2.5 py-1 rounded-md border border-rose-500/30 text-xs text-rose-500 cursor-pointer"
                            >
                              Stop
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              </>
            )}
          </div>
          )}
        </div>

        {/* ══ PAPER TRADING BOARD — Paper mode only; hidden in Live mode so the live desk goes full-width ══ */}
        {tradingMode === 'paper' && (
        <aside className="terminal-card">
          <div className="px-4 py-3.5 border-b border-[var(--qp-border)] bg-[var(--qp-surface)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Activity className="w-4 h-4 text-[var(--qp-text-muted)] shrink-0" />
              <div className="min-w-0">
                <h2 className="text-xs font-semibold text-[var(--qp-text)] truncate">Paper Trading Board</h2>
                <p className="text-[10px] text-[var(--qp-text-dim)] truncate">
                  Simulated fills · virtual cash
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setPendingBalance(paperBalance);
                setIsResetModalOpen(true);
              }}
              className="text-[11px] font-medium px-2 py-1 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer shrink-0 inline-flex items-center gap-1"
              title="Reset virtual paper balance"
            >
              <Wallet className="w-3 h-3" />
              <span>Balance</span>
            </button>
          </div>

          {/* Compact 2-Col Paper Metrics (desktop/tablet; mobile already shows Equity & P&L in the top 3-metric strip) */}
          <div className="hidden sm:grid grid-cols-2 divide-x divide-[var(--qp-border)] border-b border-[var(--qp-border)]">
            <div className="px-4 py-3">
              <div className="text-[10px] uppercase tracking-wider text-[var(--qp-text-dim)] font-semibold">
                Paper Equity
              </div>
              <div className="text-base font-bold tabular-nums text-[var(--qp-text)] mt-0.5">
                {formatMarketMoney(paperMetrics.totalEquity, marketRegime)}
              </div>
              <div className="text-[10px] text-[var(--qp-text-dim)] tabular-nums">
                Base {formatMarketMoney(paperBalance, marketRegime, { decimals: 0 })}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[10px] uppercase tracking-wider text-[var(--qp-text-dim)] font-semibold">
                Paper P&amp;L
              </div>
              <div
                className={`text-base font-bold tabular-nums mt-0.5 ${
                  paperMetrics.totalPnl > 0
                    ? 'text-emerald-500'
                    : paperMetrics.totalPnl < 0
                    ? 'text-rose-500'
                    : 'text-[var(--qp-text)]'
                }`}
              >
                {formatMarketMoney(paperMetrics.totalPnl, marketRegime, { signed: true })}
              </div>
              <div className="text-[10px] text-[var(--qp-text-dim)] tabular-nums">
                {paperMetrics.runningCount} active · {paperBots.length} total
              </div>
            </div>
          </div>

          {/* Compact Paper Sub-Tabs */}
          <div className="flex items-center gap-4 px-4 pt-2.5 border-b border-[var(--qp-border)]/70">
            {[
              { id: 'bots' as const, label: `Bots (${paperBots.length})` },
              { id: 'orders' as const, label: `Sim Fills (${paperOrders.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setPaperBoardTab(t.id)}
                className={`relative pb-2 text-[11px] font-semibold transition-colors cursor-pointer ${
                  paperBoardTab === t.id
                    ? 'text-[var(--qp-text)]'
                    : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text-muted)]'
                }`}
              >
                {t.label}
                {paperBoardTab === t.id && (
                  <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[var(--qp-text)] rounded-t" />
                )}
              </button>
            ))}
          </div>

          {/* Paper Board Body */}
          <div className={`divide-y divide-[var(--qp-border)]/70 overflow-y-auto custom-scrollbar ${tradingMode === 'paper' ? 'max-h-[560px]' : 'max-h-[420px]'}`}>
            {paperBoardTab === 'bots' ? (
              paperBots.length === 0 ? (
                <div className="p-4 space-y-3">
                  <p className="text-xs text-[var(--qp-text-dim)] leading-relaxed">
                    Forward-test rules risk-free with virtual {marketMeta.currencyCode}. Launch a starter or deploy from Strategy Studio tearsheets.
                  </p>

                  <div className={tradingMode === 'paper' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5' : 'space-y-1.5'}>
                    {starterBots.map((preset) => {
                      const selected = selectedStarterId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setSelectedStarterId(preset.id)}
                          className={`w-full p-2.5 rounded-lg border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                            selected
                              ? 'border-[var(--qp-text)] bg-[var(--qp-bg-secondary)]'
                              : 'border-[var(--qp-border)] bg-[var(--qp-bg)] hover:border-[var(--qp-border-hover)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[var(--qp-text)] truncate">{preset.name}</div>
                            <div className="text-[10px] text-[var(--qp-text-dim)]">
                              {preset.symbol} · {preset.timeframe} · {preset.style}
                            </div>
                          </div>
                          <span className="text-[10px] font-semibold text-[var(--qp-text-muted)] shrink-0">
                            {preset.symbol}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={handleDeployPaperStarter}
                    disabled={isDeployingStarter}
                    className="w-full py-2 px-3 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] hover:border-[var(--qp-border-hover)] text-xs font-semibold text-[var(--qp-text)] transition cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {isDeployingStarter ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3 h-3 fill-current" />
                    )}
                    <span>
                      Start {starterBots.find((p) => p.id === selectedStarterId)?.symbol || marketMeta.defaultSymbol} Paper Bot
                    </span>
                  </button>
                </div>
              ) : (
                paperBots.map((bot) => {
                  const sym = bot.asset || bot.symbol || marketMeta.defaultSymbol;
                  const pnl = Number(bot.live_pnl ?? 0);
                  const st = String(bot.status || 'PAUSED').toUpperCase();
                  const isActive = st === 'ACTIVE' || st === 'RUNNING';
                  const isPaused = st === 'PAUSED';
                  const busy = actionBusyId === bot.id;

                  return (
                    <div
                      key={bot.id}
                      onClick={() => {
                        setInspectorTab('overview');
                        setInspectedBotId(String(bot.id));
                      }}
                      className="p-3.5 hover:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--qp-text)] truncate">
                            {bot.strategy_name || 'Paper Strategy'}
                          </div>
                          <div className="text-[10px] text-[var(--qp-text-dim)] flex items-center gap-1.5 mt-0.5">
                            <span className="font-semibold text-[var(--qp-text-muted)]">{sym}</span>
                            <span>·</span>
                            <span>{bot.timeframe || '15m'}</span>
                            <span>·</span>
                            <span className={isActive ? 'text-emerald-500' : 'text-[var(--qp-text-dim)]'}>{st}</span>
                          </div>
                        </div>
                        <div
                          className={`text-xs font-bold tabular-nums shrink-0 ${
                            pnl > 0 ? 'text-emerald-500' : pnl < 0 ? 'text-rose-500' : 'text-[var(--qp-text)]'
                          }`}
                        >
                          {formatMarketMoney(pnl, marketRegime, { signed: true })}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => {
                            setInspectorTab('overview');
                            setInspectedBotId(String(bot.id));
                          }}
                          className="text-[10px] font-medium px-2 py-1 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer"
                        >
                          Inspect
                        </button>
                        <div className="flex items-center gap-1">
                          {isActive && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleStatusChange(bot.id, 'PAUSED')}
                              className="p-1 rounded border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer"
                              title="Pause"
                            >
                              <Pause className="w-3 h-3" />
                            </button>
                          )}
                          {isPaused && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleStatusChange(bot.id, 'ACTIVE')}
                              className="p-1 rounded border border-[var(--qp-border)] text-emerald-500 cursor-pointer"
                              title="Resume"
                            >
                              <Play className="w-3 h-3" />
                            </button>
                          )}
                          {(isActive || isPaused) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleStopDeployment(bot.id)}
                              className="p-1 rounded border border-[var(--qp-border)] text-rose-500 cursor-pointer"
                              title="Stop"
                            >
                              <Square className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleArchiveDeployment(bot.id)}
                            className="p-1 rounded border border-[var(--qp-border)] text-[var(--qp-text-dim)] hover:text-rose-500 cursor-pointer"
                            title="Archive"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )
            ) : paperOrders.length === 0 ? (
              <div className="p-5 text-center text-xs text-[var(--qp-text-dim)]">
                No simulated fills yet. Orders trigger here during active paper runs.
              </div>
            ) : (
              paperOrders.map((ord) => (
                <div key={ord.id} className="p-3.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className={`text-[10px] font-bold ${ord.side === 'BUY' ? 'text-emerald-500' : 'text-rose-500'}`}>
                        {ord.side}
                      </span>
                      <span className="font-semibold text-[var(--qp-text)]">{ord.symbol}</span>
                    </div>
                    <div className="text-[10px] text-[var(--qp-text-dim)] truncate">{ord.time} · {ord.status}</div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <div className="font-semibold text-[var(--qp-text)]">
                      {ord.qty ?? 1} @ {ord.price != null ? formatMarketMoney(Number(ord.price), marketRegime) : '—'}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>
        )}
      </div>

      {/* ── PAPER BALANCE RESET MODAL ──────────────────────────────── */}
      {isResetModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setIsResetModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Reset paper trading balance"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--qp-border)]">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[var(--qp-text-muted)]" />
                <h3 className="text-sm font-semibold text-[var(--qp-text)]">Paper Simulation Balance</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsResetModalOpen(false)}
                className="p-1 text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] cursor-pointer"
                aria-label="Close balance modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                Select a virtual {marketMeta.currencyCode} equity baseline for your Paper Trading Board.
              </p>

              <div className="grid grid-cols-4 gap-2">
                {balancePresets.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setPendingBalance(amt)}
                    className={`py-2 px-2 rounded-lg tabular-nums text-xs font-semibold border transition cursor-pointer ${
                      pendingBalance === amt
                        ? 'border-[var(--qp-text)] bg-[var(--qp-bg-secondary)] text-[var(--qp-text)]'
                        : 'border-[var(--qp-border)] bg-[var(--qp-bg)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    {formatPaperPresetShort(amt, marketRegime)}
                  </button>
                ))}
              </div>

              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--qp-text-muted)]">
                  {marketMeta.currencySymbol}
                </span>
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  value={pendingBalance}
                  onChange={(e) => setPendingBalance(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] pl-7 pr-12 py-2 text-xs tabular-nums font-semibold text-[var(--qp-text)] focus:border-[var(--qp-border-hover)] focus:outline-none"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-[var(--qp-text-dim)]">
                  {marketMeta.currencyCode}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[11px] text-[var(--qp-text-muted)] flex items-center justify-between">
                <span>New Baseline</span>
                <span className="tabular-nums font-semibold text-[var(--qp-text)]">
                  {formatMarketMoney(Math.max(1000, pendingBalance), marketRegime, { decimals: 0 })} {marketMeta.currencyCode}
                </span>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[var(--qp-border)] flex items-center justify-end gap-2 bg-[var(--qp-bg)]/40">
              <button
                type="button"
                onClick={() => setIsResetModalOpen(false)}
                className="terminal-btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleConfirmBalanceUpdate(pendingBalance)}
                className="px-4 py-2 rounded-lg bg-[#ff6a00] hover:bg-[#e85d00] text-white text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Confirm Balance</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── BOT INSPECTOR SLIDE-OVER DRAWER ────────────────────────── */}
      {inspectedBot && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/65"
          onClick={() => setInspectedBotId(null)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Inspect ${inspectedBot.strategy_name || 'Bot'}`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl h-full bg-[var(--qp-surface)] border-l border-[var(--qp-border)] shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[var(--qp-border)] flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-[var(--qp-text)] truncate">
                    {inspectedBot.strategy_name || 'Cash Equity Strategy'}
                  </h3>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text)]">
                    {inspectedBot.asset || inspectedBot.symbol || marketMeta.defaultSymbol} · {inspectedBot.timeframe || '15m'}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--qp-text-dim)] mt-0.5 truncate">
                  ID: {inspectedBot.id} · Mode: {inspectedBot.mode || 'PAPER'} · Status: {String(inspectedBot.status || 'PAUSED').toUpperCase()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedBotId(null)}
                className="p-1.5 rounded-lg text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] cursor-pointer shrink-0"
                aria-label="Close bot inspector"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 pt-2 border-b border-[var(--qp-border)] flex items-center gap-5 overflow-x-auto no-scrollbar shrink-0 bg-[var(--qp-bg)]/40">
              {[
                { id: 'overview', label: 'Overview', icon: Activity },
                { id: 'orders', label: 'Orders / Fills', icon: Layers },
                { id: 'risk', label: 'Risk Guardrails', icon: SlidersHorizontal },
                { id: 'logs', label: 'Timeline Logs', icon: FileText },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = inspectorTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setInspectorTab(tab.id as InspectorTab)}
                    className={`relative pb-2.5 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                      active ? 'text-[var(--qp-text)] font-semibold' : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text-muted)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                    {active && <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[var(--qp-text)] rounded-t" />}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4 bg-[var(--qp-bg)]/30">
              {inspectorTab === 'overview' && (() => {
                const rules = extractStrategyRulesSummary(inspectedBot);
                const botPnl = Number(inspectedBot.live_pnl ?? 0);
                const botCap = Number(inspectedBot.capital || inspectedBot.allocated_capital || paperBalance);
                return (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                        <div className="text-[10px] uppercase text-[var(--qp-text-dim)]">Forward P&amp;L</div>
                        <div className={`text-base font-bold tabular-nums mt-1 ${botPnl < 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                          {formatMarketMoney(botPnl, marketRegime, { signed: true })}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                        <div className="text-[10px] uppercase text-[var(--qp-text-dim)]">Allocated Equity</div>
                        <div className="text-base font-bold tabular-nums text-[var(--qp-text)] mt-1">
                          {formatMarketMoney(botCap, marketRegime, { decimals: 0 })}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] col-span-2 sm:col-span-1">
                        <div className="text-[10px] uppercase text-[var(--qp-text-dim)]">Gateway</div>
                        <div className="text-xs font-semibold text-[var(--qp-text)] mt-1.5 truncate">
                          {inspectedBot.broker || 'CRUCIBLE_SANDBOX'}
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-3">
                      <div className="text-xs font-semibold text-[var(--qp-text)]">Strategy Rules Snapshot</div>
                      <div className="space-y-2 text-xs">
                        <div>
                          <span className="text-[10px] uppercase text-emerald-500 font-semibold">Entry Conditions</span>
                          <ul className="mt-1 space-y-1 text-[var(--qp-text-muted)]">
                            {rules.entries.map((r, i) => (
                              <li key={i} className="text-[11px] bg-[var(--qp-bg)] px-2.5 py-1.5 rounded-lg border border-[var(--qp-border)]">
                                {r}
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase text-rose-500 font-semibold">Exit &amp; Risk Rules</span>
                          <ul className="mt-1 space-y-1 text-[var(--qp-text-muted)]">
                            {rules.exits.map((r, i) => (
                              <li key={i} className="text-[11px] bg-[var(--qp-bg)] px-2.5 py-1.5 rounded-lg border border-[var(--qp-border)]">
                                {r}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  </>
                );
              })()}

              {inspectorTab === 'orders' && (() => {
                const botOrders = allOrders.filter((o) => String(o.botId) === String(inspectedBot.id));
                const brokerOrder = botOrders.find((o) => o.orderId && o.clientOrderId);
                return (
                  <div className="space-y-4">
                    {brokerOrder && (
                      <BrokerPaperOrderPanel orderId={brokerOrder.orderId} clientOrderId={brokerOrder.clientOrderId} />
                    )}
                    {botOrders.length === 0 ? (
                      <div className="p-8 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-center text-xs text-[var(--qp-text-dim)]">
                        No fills recorded for this strategy yet.
                      </div>
                    ) : (
                      <div className="rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] divide-y divide-[var(--qp-border)]">
                        {botOrders.map((o) => (
                          <div key={o.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                            <div>
                              <span className={`font-bold mr-2 ${o.side === 'BUY' ? 'text-emerald-500' : 'text-rose-500'}`}>{o.side}</span>
                              <span className="font-semibold text-[var(--qp-text)]">{o.symbol}</span>
                              <div className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">{o.time} · {o.status}</div>
                            </div>
                            <div className="text-right tabular-nums">
                              <div className="font-semibold text-[var(--qp-text)]">
                                {o.qty ?? 1} @ {o.price != null ? formatMarketMoney(Number(o.price), marketRegime) : '—'}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {inspectorTab === 'risk' && (() => {
                const rules = extractStrategyRulesSummary(inspectedBot);
                return (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                        <div className="text-[10px] uppercase text-[var(--qp-text-dim)]">Stop Loss</div>
                        <div className="font-semibold text-rose-500 mt-1 tabular-nums">{rules.stopLoss}</div>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                        <div className="text-[10px] uppercase text-[var(--qp-text-dim)]">Take Profit</div>
                        <div className="font-semibold text-emerald-500 mt-1 tabular-nums">{rules.targetProfit}</div>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                        <div className="text-[10px] uppercase text-[var(--qp-text-dim)]">Max Drawdown Cap</div>
                        <div className="font-semibold text-[var(--qp-text)] mt-1 tabular-nums">{rules.maxDdPct}%</div>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                        <div className="text-[10px] uppercase text-[var(--qp-text-dim)]">Max Positions</div>
                        <div className="font-semibold text-[var(--qp-text)] mt-1 tabular-nums">{rules.maxPositions}</div>
                      </div>
                    </div>
                    <BacktestEvidencePanel evidence={deploymentEvidence(inspectedBot)} compact />
                  </div>
                );
              })()}

              {inspectorTab === 'logs' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-3">
                    <div className="text-xs font-semibold text-[var(--qp-text)]">Strategy Notes</div>
                    <form onSubmit={handleSaveBotNote} className="flex gap-2">
                      <input
                        type="text"
                        value={botNoteDraft}
                        onChange={(e) => setBotNoteDraft(e.target.value)}
                        placeholder="Log an execution observation..."
                        className="flex-1 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] px-3 py-1.5 text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)] focus:border-[var(--qp-border-hover)] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!botNoteDraft.trim()}
                        className="px-3 py-1.5 rounded-lg bg-[#ff6a00] text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
                      >
                        Save
                      </button>
                    </form>
                    {botNotes.length > 0 && (
                      <ul className="space-y-2">
                        {botNotes.map((n) => (
                          <li key={n.id} className="p-2.5 rounded-lg bg-[var(--qp-bg)] border border-[var(--qp-border)] text-xs space-y-1">
                            <p className="text-[var(--qp-text)]">{n.text}</p>
                            <p className="text-[10px] text-[var(--qp-text-dim)] tabular-nums">
                              {new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(n.createdAt))}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export default UnifiedTradingDashboard;
