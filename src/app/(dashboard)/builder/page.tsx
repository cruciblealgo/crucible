"use client";

export const dynamic = 'force-dynamic';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import PromptInput, { type PromptInputAttachment } from '@/components/strategy/PromptInput';
import AnalyticsTearsheetView, { type AnalyticsTier } from '@/components/analytics/TearsheetView';
import { AnimatePresence, motion } from 'framer-motion';
import { Drawer } from 'vaul';
import {
  Sparkles,
  Brain,
  Loader2,
  Rocket,
  CheckCircle2,
  ShieldCheck,
  Play,
  MessageSquare,
  FileCode,
  BarChart3,
  Activity,
  Check,
  Copy,
  RotateCcw,
  Workflow,
  BookOpen,
  FileDown,
  LineChart,
  ArrowRight,
  Share2,
  Zap,
  MoreHorizontal,
  X,
  PanelLeft,
  Plus,
  PieChart,
  Square,
  History,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Menu,
  User,
  Layers,
} from 'lucide-react';
import { STRATEGY_ZOO_CATALOG, getStrategyAssetClass, type StrategyArchetypeMetadata } from '@/lib/strategy-zoo';
import { isStrategyOptionsType } from '@/lib/strategyTypeHelper';
import { BlueprintLauncherGate, type LauncherCategory } from '@/components/builder/BlueprintLauncherGate';
import { StrategyHistorySidebar, type StrategySessionItem } from '@/components/builder/StrategyHistorySidebar';
import { QuantArtifactPane, type QuantArtifactTab } from '@/components/builder/QuantArtifactPane';
import { ClaudeStrategyDrawer } from '@/components/builder/ClaudeStrategyDrawer';
import { ShareStrategyModal } from '@/components/strategy/ShareStrategyModal';
import { useRouter } from 'next/navigation';
import { UserManualModal } from '@/components/manual/UserManualModal';
import DeploymentModal from '@/components/DeploymentModal';
import { AuthModal } from '@/components/auth/AuthModal';
import { UpgradeModal } from '@/components/pricing/UpgradeModal';
import { DeployBrokerModal } from '@/components/deploy/DeployBrokerModal';
import TearsheetDownloadModal from '@/components/analytics/TearsheetDownloadModal';
import AnimatedPanel from '@/components/ui/AnimatedPanel';
import { UniversalSearchTrigger } from '@/components/ui/UniversalSearchTrigger';
import StrategyConfirmationCard from '@/components/builder/StrategyConfirmationCard';
import StrategyVisualCanvas from '@/components/builder/StrategyVisualCanvas';
import { SafeErrorBoundary } from '@/components/ui/SafeErrorBoundary';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/AuthProvider';
import { getUnsetFieldsFromStrategy } from '@/lib/compliance/requiredFields';
import { useBroker } from '@/context/BrokerContext';
import { classifyStrategyTier, isPaperTradingActive } from '@/lib/strategy-tier';
import { SmartConversionModal } from '@/components/auth/SmartConversionModal';
import { useApp, type StrategyJSON } from '@/context/AppContext';
import { FurnaceMarketBar, type FurnaceMarketType, MARKET_CONFIG } from '@/components/builder/FurnaceMarketBar';
import { detectMarketFromPrompt } from '@/lib/market-detector';
import { triggerHaptic } from '@/lib/haptics';
import { isUsMarketSymbol } from '@/lib/market-hours';
import { trackBacktestExecution } from '@/lib/analytics';
import { mergeAccountWorkspaceSessions, readLocalPaperDeployments, writeLocalPaperDeployments } from '@/lib/account-workspace-client';
import { isLegacyFnoOrBrokenSession } from '@/lib/workspace-session-filter';
import { canonicalRevisionIR, canonicalBlueprintEnvelope, revisionFromSaveResponse, revisionExecutionFields, revisionParentFields, type CanonicalRevisionReference } from '@/lib/execution/client-revision';
import { runAsyncBacktest, runUsLeanBacktest, cancelBacktestTask, useExecutionPreflight, fetchExecutionPreflight, validRestoredTearsheet, type BacktestRunEvidence, type ExecutionCapabilities } from '@/lib/execution/client';
import { usLeanControlledCandidate, isUsEquityVenue } from '@/lib/market-data/us-instruments';
import { usAdapterRegistration } from '@/lib/execution/us-adapter-registry';

async function runStudioOptionsBacktest(options: {
  strategyIR: Record<string, any>;
  period: string;
  signal?: AbortSignal;
}): Promise<any> {
  const { strategyIR, period, signal } = options;
  const underlying = String(strategyIR?.market?.symbols?.[0] || strategyIR?.symbol || 'SPY').toUpperCase();
  const exchange = String(strategyIR?.market?.exchange || '').toUpperCase();
  const market = exchange.startsWith('US') || ['NASDAQ', 'NYSE', 'ARCA'].includes(exchange) ? 'US' : 'INDIA';
  const structure = String(strategyIR?.meta?.structure || 'IRON_CONDOR').toUpperCase();
  const dteMode = String(strategyIR?.market?.dte_mode || 'WEEKLY').toUpperCase();
  const daysMap: Record<string, number> = { '3M': 92, '1Y': 365, '3Y': 1095, '5Y': 1825, '10Y': 3650 };
  const lookbackDays = daysMap[period.toUpperCase()] || 365;
  const endDate = new Date().toISOString().slice(0, 10);
  const startDate = new Date(Date.now() - lookbackDays * 86_400_000).toISOString().slice(0, 10);

  const callApi = async (allowModelledFallback: boolean) => {
    const res = await fetch('/api/options/backtest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        underlying,
        market,
        structure,
        dteMode,
        startDate,
        endDate,
        timeframe: '15Min',
        initialCapital: market === 'US' ? 25000 : 500000,
        lots: Number(strategyIR?.execution?.legs?.[0]?.lots || 1),
        combinedTargetProfitPct: strategyIR?.risk?.combined_target_profit_pct,
        combinedStopLossPct: strategyIR?.risk?.combined_stop_loss_pct,
        maxNetDelta: strategyIR?.risk?.max_net_delta,
        allowModelledFallback: true,
      }),
    });
    return { res, json: await res.json().catch(() => null) };
  };

  const { res, json } = await callApi(true);
  if (!res.ok || !json?.ok) {
    throw new Error(json?.error || `Options backtest failed (${res.status}).`);
  }

  const m = json.metrics || {};
  return {
    data: {
      strategyName: strategyIR?.meta?.name || `${underlying} ${structure}`,
      symbol: json.symbol,
      currency: json.currency,
      initial_capital: m.initialCapital ?? 0,
      data_provenance: json.dataProvenance,
      dataProvenance: json.dataProvenance,
      metrics: {
        cagr: m.cagrPct ?? m.totalReturnPct ?? 0,
        total_return_pct: m.totalReturnPct ?? 0,
        sharpe_ratio: m.sharpeRatio ?? 0,
        calmar_ratio: m.calmarRatio ?? 0,
        max_drawdown: m.maxDrawdownPct ?? 0,
        max_drawdown_pct: m.maxDrawdownPct ?? 0,
        win_rate: m.winRatePct ?? 0,
        win_rate_pct: m.winRatePct ?? 0,
        profit_factor: m.profitFactor ?? 0,
        total_trades: m.totalTrades ?? 0,
        net_profit: m.netPnl ?? 0,
        gross_profit: m.grossPnl ?? 0,
        total_fees: m.totalStatutoryFees ?? 0,
        total_slippage: m.totalSlippage ?? 0,
        final_equity: m.finalEquity ?? m.initialCapital ?? 0,
        initial_capital: m.initialCapital ?? 0,
      },
      equityCurve: (json.equityCurve || []).map((pt: any) => ({
        date: String(pt.timestamp || '').slice(0, 10),
        equity: pt.equity,
      })),
      trades: (json.trades || []).map((t: any) => ({
        id: `OPT-${t.tradeId}`,
        symbol: t.legsSummary || json.symbol,
        contract: t.legsSummary || json.symbol,
        type: 'SHORT',
        entryDate: String(t.entryTimestamp || '').slice(0, 10),
        entryTime: t.entryTimestamp,
        exitDate: String(t.exitTimestamp || '').slice(0, 10),
        exitTime: t.exitTimestamp,
        pnl: t.netPnl,
        fees: t.statutoryFees,
        exitReason: t.exitReason,
      })),
    },
  };
}
import { ExecutionSupportBadge, ExecutionPreflightPanel } from '@/components/execution/ExecutionSupportBadge';
import { BacktestEvidencePanel } from '@/components/execution/BacktestEvidencePanel';
import {
  ChatMessage,
  isStrategyRebalanceType,
  buildPlainEnglishStrategyMessage,
  FormattedChatContent,
} from '@/components/builder/strategy-chat-utils';

import {
  buildGuestWorkspaceSnapshot,
  clearPendingGuestWorkspace,
  getGuestJourneyId,
  clearPendingAuthAction,
  linkGuestWorkspace,
  readPendingAuthAction,
  readPendingGuestWorkspace,
  stashGuestWorkspace,
  stashPendingAuthAction,
  type GuestWorkspaceSnapshot,
  trackGuestFunnel,
} from '@/lib/guest-work-client';

export interface QuantArchetype {
  title: string;
  badge: string;
  badgeColor: string;
  asset: string;
  summary: string;
  prompt: string;
}

const MARKET_ARCHETYPES: Record<FurnaceMarketType, QuantArchetype[]> = {
  us_equities: [
    {
      title: 'SPY 5m VWAP Mean Reversion',
      badge: 'STATISTICAL ARB',
      badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
      asset: 'SPY · 5m',
      summary: 'Institutional mean reversion fading 2.0σ VWAP band deviations during US Regular Trading Hours.',
      prompt: 'Trade SPY 5m candles buying at 2.0 sigma below VWAP with 0.5% stop loss and 1.2% target during 09:30-16:00 EST with Alpaca bracket order.',
    },
    {
      title: 'NVDA 15m Opening Range Breakout',
      badge: 'US TECH MOMENTUM',
      badgeColor: 'bg-zinc-800/50 text-zinc-300 border-zinc-700/50',
      asset: 'NVDA · 15m',
      summary: 'High-beta semiconductor breakout after the 09:30 EST New York open with dynamic ATR trailing stop.',
      prompt: 'Trade NVDA 15-min Opening Range Breakout after 09:30 EST US market open with 1.5% trailing stop and 16:00 EST square-off.',
    },
    {
      title: 'QQQ 9/21 EMA Trend Rider',
      badge: 'NASDAQ TREND',
      badgeColor: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
      asset: 'QQQ · 15m',
      summary: 'Nasdaq 100 trend-following system with Supertrend (10, 3) confirmation and FINRA Rule 4210 shield.',
      prompt: 'Buy QQQ when 9 EMA crosses above 21 EMA on 15m candles with Supertrend confirmation, 1% stop loss and 2.5% target.',
    },
    {
      title: 'Apple (AAPL) 15m Trend Rider',
      badge: 'US CASH EQUITY',
      badgeColor: 'bg-zinc-800/50 text-zinc-300 border-zinc-700/50',
      asset: 'AAPL · 15m',
      summary: 'Clean equity momentum ride with 9/21 EMA crossover and dynamic trailing stop.',
      prompt: 'Buy AAPL when 9 EMA crosses above 21 EMA on 15m candles with 1% stop loss and 2.5% target.',
    },
  ],
  etfs: [
    {
      title: 'GLD Gold ETF Trend Rider',
      badge: 'GOLD ETF',
      badgeColor: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
      asset: 'GLD · 1h',
      summary: 'Direct gold ETF exposure via SPDR Gold Shares with automated trend & stop controls.',
      prompt: 'Trade GLD Gold ETF on 1h candles with 21/55 EMA trend filter and 2% trailing stop on Alpaca Markets.',
    },
    {
      title: 'VOO S&P 500 Core Trend',
      badge: 'CORE EQUITY ETF',
      badgeColor: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
      asset: 'VOO · Daily',
      summary: 'Long-only index ETF trend allocation above 200-day moving average with disciplined stop loss.',
      prompt: 'Buy VOO ETF when daily close is above 200-day SMA with 3% stop loss and 10% trailing target.',
    },
    {
      title: 'TLT Treasury Duration Mean Reversion',
      badge: 'FIXED INCOME ETF',
      badgeColor: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
      asset: 'TLT · 30m',
      summary: 'Bond yield mean-reversion with RSI momentum on 20+ Year Treasury Bond ETF.',
      prompt: 'Trade TLT 30m candles buying when RSI < 30 and selling when RSI > 70 with 1% stop loss during US market hours.',
    },
    {
      title: 'IWM Small-Cap Mean Reversion',
      badge: 'RUSSELL 2000',
      badgeColor: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
      asset: 'IWM · 5m',
      summary: 'Small-cap ETF mean reversion on Bollinger Band (20, 2.0) bounces.',
      prompt: 'Buy IWM Russell 2000 ETF when 5m candle touches lower Bollinger Band (20, 2.0) and exit at middle band with 0.8% stop loss.',
    },
  ],
  stocks: [
    {
      title: 'Reliance 52-Week High Breakout',
      badge: 'FACTOR MOMENTUM',
      badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
      asset: 'RELIANCE · Daily',
      summary: 'Buys Reliance when 52-week high is breached with volume 1.5x 20-day average.',
      prompt: 'Buy Reliance when 52-week high is breached on above-average volume with 1.5% trailing stop and target 5%.',
    },
    {
      title: 'TCS Post-Earnings Quality Drift',
      badge: 'POST-EARNINGS DRIFT',
      badgeColor: 'bg-zinc-800/50 text-zinc-300 border-zinc-700/50',
      asset: 'TCS · Daily',
      summary: 'Buys large-cap quality equities on positive quarterly earnings surprise above 20-day SMA.',
      prompt: 'Buy TCS cash shares on positive quarterly earnings surprise when price trades above 20-day SMA with 2% trailing stop.',
    },
    {
      title: 'Nifty 50 Core Trend Rider',
      badge: 'TREND DISCIPLINE',
      badgeColor: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
      asset: 'NIFTYBEES · Daily',
      summary: 'Systematic core equity momentum riding price above 50-day and 200-day moving averages.',
      prompt: 'Buy NIFTYBEES ETF when daily price closes above 50-day and 200-day moving averages with 2% trailing stop.',
    },
    {
      title: 'Tata Motors Quality Pullback',
      badge: 'SWING QUALITY',
      badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
      asset: 'TATAMOTORS · Daily',
      summary: 'Buys high-delivery pullbacks at 20-day SMA support with disciplined risk-reward.',
      prompt: 'Buy Tata Motors cash shares on 20-day SMA pullback when RSI is between 40 and 50 with 1.5% stop loss and 3% target.',
    },
  ],
};



const AGENTIC_REASONING_PILLS = [
  "Parsing strategy logic & market rules...",
  "Compiling signal functions...",
  "Querying historical exchange candles...",
  "Running Monte Carlo bootstrap (1,000 paths)...",
  "Validating risk parameters & simulated execution...",
];

// ChatMessage, isStrategyRebalanceType, buildPlainEnglishStrategyMessage, and FormattedChatContent
// are modularized into @/components/builder/strategy-chat-utils

export default function BuilderWorkspacePage() {
  const router = useRouter();
  const { currentStrategy, setBacktestResults, setCurrentStrategy, marketRegime } = useApp();

  const isMinimal = true;
  const [isGenerating, setIsGenerating] = useState(false);
  const [isExecutingBacktest, setIsExecutingBacktest] = useState(false);
  const [reasoningStepIdx, setReasoningStepIdx] = useState(0);
  const [strategyConfig, setStrategyConfig] = useState<any>(null);
  const [strategyData, setStrategyData] = useState<any>(null);
  const [generatedCode, setGeneratedCode] = useState<string>('');

  // AbortController and Run/Session Isolation refs to prevent cross-chat boundary pollution
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeRunIdRef = useRef<string>('');

  // Single Source of Truth for all active backtest metrics
  const [tearsheetData, setTearsheetData] = useState<any>(null);
  const [backtestError, setBacktestError] = useState<string | null>(null);
  const [rightPanelTab, setRightPanelTab] = useState<QuantArtifactTab>('nodes');
  // Header tab highlight ('ast' is an alias of the code view)
  const headerTab: QuantArtifactTab = rightPanelTab === 'ast' ? 'code' : rightPanelTab;
  const [analyticsTier, setAnalyticsTier] = useState<AnalyticsTier>('standard');
  const [studioViewMode, setStudioViewMode] = useState<'chat' | 'canvas' | 'split'>('chat');
  const [currentSessionId, setCurrentSessionId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        const savedId = localStorage.getItem('crucible_selected_session_id');
        if (savedId && savedId.trim()) return savedId;
      } catch {}
    }
    return `sess-${Date.now()}`;
  });
  const activeSessionIdRef = useRef<string>(currentSessionId);

  useEffect(() => {
    activeSessionIdRef.current = currentSessionId;
  }, [currentSessionId]);
  const [isHistoryCollapsed, setIsHistoryCollapsed] = useState<boolean>(true);
  const [studioObjective, setStudioObjective] = useState<'trade' | 'invest' | null>('invest');
  const [isAssistantOpen, setIsAssistantOpen] = useState(true);
  const [isMobileAssistantSheetOpen, setIsMobileAssistantSheetOpen] = useState(false);
  const [isMobileHistoryOpen, setIsMobileHistoryOpen] = useState(false);
  const [studioAiDesk, setStudioAiDesk] = useState<'strategy' | 'portfolio' | 'advisor'>('strategy');
  const [assistantWidth, setAssistantWidth] = useState(390);
  const [isDraggingPartition, setIsDraggingPartition] = useState(false);
  const [launcherCategory, setLauncherCategory] = useState<LauncherCategory | null>(null);
  const [showPromptGuide, setShowPromptGuide] = useState<boolean>(false);
  const [isRevisionDropdownOpen, setIsRevisionDropdownOpen] = useState(false);
  const revisionDropdownRef = useRef<HTMLDivElement>(null);

  const hasActiveWorkspace = Boolean(strategyConfig || strategyData || isGenerating);

  // Auto-collapse the left navigation sidebar when Nodes or Tearsheet opens on the right
  const prevActiveWorkspaceRef = useRef(false);
  useEffect(() => {
    if (hasActiveWorkspace && !prevActiveWorkspaceRef.current) {
      setIsAssistantOpen(true);
    }
    prevActiveWorkspaceRef.current = hasActiveWorkspace;

    if (hasActiveWorkspace && (rightPanelTab === 'nodes' || rightPanelTab === 'tearsheet')) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('crucible-sidebar-collapse', { detail: { collapsed: true } }));
      }
    }
  }, [hasActiveWorkspace, rightPanelTab]);

  const handlePartitionPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingPartition(true);
    const startX = e.clientX;
    const startWidth = isAssistantOpen ? assistantWidth : 0;

    const onPointerMove = (moveEvent: PointerEvent) => {
      const nextWidth = startWidth + (moveEvent.clientX - startX);
      if (nextWidth < 180) {
        setIsAssistantOpen(false);
      } else {
        setIsAssistantOpen(true);
        setAssistantWidth(Math.min(560, Math.max(260, nextWidth)));
      }
    };

    const onPointerUp = () => {
      setIsDraggingPartition(false);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  }, [assistantWidth, isAssistantOpen]);
  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsHistoryCollapsed(window.innerWidth < 1440);
      const handleResize = () => {
        if (window.innerWidth < 1440) {
          setIsHistoryCollapsed(true);
        }
      };
      window.addEventListener('resize', handleResize);
      return () => window.removeEventListener('resize', handleResize);
    }
  }, []);

  // Modals & User state (Bug #7 Fix: Modal conflict prevention)
  const [isDeployModalOpen, setIsDeployModalOpen] = useState(false);
  const [isDeployBrokerModalOpen, setIsDeployBrokerModalOpen] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [isTearsheetModalOpen, setIsTearsheetModalOpen] = useState(false);
  const [isMobileHistoryDrawerOpen, setIsMobileHistoryDrawerOpen] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState<'3mo' | '1y' | '3y' | '5y' | '10y'>('1y');
  const [isRecomputing, setIsRecomputing] = useState(false);
  const [lastRecomputeStatus, setLastRecomputeStatus] = useState<string | null>(null);
  const isRecomputingRef = useRef(false);
  const periodRunRef = useRef(0);
  const strategyRevisionRef = useRef(0);
  const periodStrategyRevisionRef = useRef(0);
  const paperDeployInFlightRef = useRef(false);
  const [canonicalRevision, setCanonicalRevision] = useState<CanonicalRevisionReference | null>(null);
  const [usSnapshotId, setUsSnapshotId] = useState('');
  const [activeBacktest, setActiveBacktest] = useState<BacktestRunEvidence | null>(null);
  const [isCancellingBacktest, setIsCancellingBacktest] = useState(false);
  const [blueprintExecution, setBlueprintExecution] = useState<ExecutionCapabilities | null>(null);
  const [usInstrumentResults, setUsInstrumentResults] = useState<any[]>([]);
  const [usInstrumentQuery, setUsInstrumentQuery] = useState('');
  const [usInstrumentSearching, setUsInstrumentSearching] = useState(false);
  const [usSnapshots, setUsSnapshots] = useState<any[]>([]);
  const { capabilities: executionCapabilities, error: executionPreflightError } = useExecutionPreflight(strategyConfig || null, canonicalRevision, undefined, selectedPeriod, usSnapshotId);
  const [usSnapshotsLoading, setUsSnapshotsLoading] = useState(false);
  const [usPaperOrder, setUsPaperOrder] = useState<{ order_id: string; client_order_id: string } | null>(null);
  const isPortfolioRebalance = isStrategyRebalanceType(strategyConfig || strategyData);
  const isUsLeanStrategy = Boolean(
    !isPortfolioRebalance &&
    usSnapshotId &&
    usLeanControlledCandidate(strategyConfig?.market?.symbols?.[0]) &&
    isUsEquityVenue(strategyConfig?.market?.exchange) &&
    usAdapterRegistration(strategyConfig?.market?.symbols?.[0])
  );
  const usInstrumentSymbol = isUsLeanStrategy ? String(strategyConfig?.market?.symbols?.[0] || '').trim().toUpperCase() : undefined;
  const [revisionHistory, setRevisionHistory] = useState<any[]>([]);
  const [revisionHistoryLoading, setRevisionHistoryLoading] = useState(false);
  const [isRevisionBoxDismissed, setIsRevisionBoxDismissed] = useState(false);
  const canonicalRevisionRef = useRef<CanonicalRevisionReference | null>(null);
  canonicalRevisionRef.current = canonicalRevision;
  const activeBacktestRef = useRef<BacktestRunEvidence | null>(null);
  activeBacktestRef.current = activeBacktest;
  const { tier, user } = useAuth();
  const isUserPro = tier === 'pro' || tier === 'institutional';
  const isUserInstitutional = tier === 'institutional';

  // Bug #7 Fix: Helper function to close all modals before opening a new one
  const closeAllModals = useCallback(() => {
    setIsDeployModalOpen(false);
    setIsDeployBrokerModalOpen(false);
    setIsUpgradeModalOpen(false);
    setIsTearsheetModalOpen(false);
    setIsAuthModalOpen(false);
    setIsConversionModalOpen(false);
    setIsShareModalOpen(false);
    setIsManualOpen(false);
  }, []);

  // Bug #7 Fix: Safe modal opener that closes all other modals first
  const safeOpenModal = useCallback((modalSetter: (value: boolean) => void) => {
    closeAllModals();
    // Use setTimeout to ensure all modals are closed before opening new one
    setTimeout(() => modalSetter(true), 0);
  }, [closeAllModals]);

  useEffect(() => {
    if (tier === 'institutional') {
      setAnalyticsTier('institutional');
    } else if (tier === 'pro') {
      setAnalyticsTier('pro');
    } else {
      setAnalyticsTier('all');
    }
  }, [tier]);

  const [unsetRequiredFields, setUnsetRequiredFields] = useState<string[]>([]);
  const [isDeploying, setIsDeploying] = useState(false);
  const [deployToast, setDeployToast] = useState<string | null>(null);
  const [draftToast, setDraftToast] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const handleCopyMessage = (content: string, id: string) => {
    if (!content) return;
    try {
      navigator.clipboard.writeText(content);
      setCopiedMsgId(id);
      setTimeout(() => setCopiedMsgId(null), 2000);
    } catch (e) {
      console.warn('Failed to copy to clipboard:', e);
    }
  };

  const handleReusePrompt = (content: string) => {
    if (!content) return;
    try {
      localStorage.setItem('crucible_draft_prompt', content);
    } catch {}
    window.dispatchEvent(new CustomEvent('insert-crucible-prompt', { detail: { prompt: content } }));
  };



  // 3-Tier Frictionless Execution & BYOB Broker State
  const { isBrokerConnected } = useBroker();
  const [isConversionModalOpen, setIsConversionModalOpen] = useState(false);
  const [conversionContext, setConversionContext] = useState<'OPTION_EXECUTION' | 'STRATEGY_CUSTOMIZE' | 'CUSTOM_BACKTEST'>('CUSTOM_BACKTEST');
  const [conversionTitle, setConversionTitle] = useState('Connect Your Broker API');
  const [conversionSubtitle, setConversionSubtitle] = useState('Connect your broker via zero-storage BYOB or trade risk-free with ₹10 Lakh virtual capital.');
  const [hasRunInitialBacktest, setHasRunInitialBacktest] = useState(false);
  const [pendingBacktestStrategy, setPendingBacktestStrategy] = useState<any>(null);
  const [isArchetypeExpanded, setIsArchetypeExpanded] = useState(false);

  // Analytical Draft Thread
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-msg',
      role: 'assistant',
      content: 'Describe a Cash Equity or ETF strategy across NSE/BSE or US Equities (NYSE/NASDAQ) to compile structured rules, backtest historically, and deploy to Paper Trading.',
      timestamp: 'Just now',
      hasSummaryCard: true,
    },
  ]);

  // Only the most recent assistant message should show the active StrategyConfirmationCard & Run Backtest
  const latestAssistantMsgWithSpecId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant' && (messages[i].synthesis_spec || strategyConfig)) {
        return messages[i].id;
      }
    }
    return null;
  }, [messages, strategyConfig]);

  // Auth Gating State
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup'>('signup');
  const [isGuestNudgeDismissed, setIsGuestNudgeDismissed] = useState(false);

  const previousUserIdRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (previousUserIdRef.current === user?.id) return;
    const previousUserId = previousUserIdRef.current;
    previousUserIdRef.current = user?.id || null;
    // Initial guest -> signup keeps the visible work for Save Free. Only a
    // verified change to a different existing account clears in-memory state.
    if (!previousUserId || !user?.id) return;
    // Account switches must not display or execute the previous account's work.
    invalidateEditedStrategy();
    periodRunRef.current += 1;
    strategyRevisionRef.current += 1;
    isRecomputingRef.current = false;
    setIsRecomputing(false);
    setStrategyConfig(null);
    setStrategyData(null);
    setTearsheetData(null);
    setGeneratedCode('');
    setMessages([{
      id: `welcome-${user?.id || 'guest'}-${Date.now()}`,
      role: 'assistant',
      content: 'Describe a Cash Equity or ETF strategy across NSE/BSE or US Equities (NYSE/NASDAQ) to compile structured rules, backtest historically, and deploy to Paper Trading.',
      timestamp: 'Just now', hasSummaryCard: true,
    }]);
    setCurrentSessionId(`sess-${Date.now()}`);
    setPendingSaveOperationId(null);
    setGuestSaveState('idle');
  }, [user?.id]);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [pendingAuthAction, setPendingAuthAction] = useState<'save' | 'generate' | null>(null);
  const [pendingSaveOperationId, setPendingSaveOperationId] = useState<string | null>(null);
  const [guestSaveState, setGuestSaveState] = useState<'idle' | 'saving' | 'failed' | 'saved'>('idle');
  const [guestSaveError, setGuestSaveError] = useState<string | null>(null);
  const [accountSwitchSnapshot, setAccountSwitchSnapshot] = useState<GuestWorkspaceSnapshot | null>(null);
  const [isLinkingGuestWork, setIsLinkingGuestWork] = useState(false);
  const userRef = useRef(user);
  userRef.current = user;
  const currentSessionIdRef = useRef(currentSessionId);
  currentSessionIdRef.current = currentSessionId;
  const strategyConfigRef = useRef(strategyConfig);
  strategyConfigRef.current = strategyConfig;
  const strategyDataRef = useRef<any>(null);
  const tearsheetDataRef = useRef<any>(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const generatedCodeRef = useRef(generatedCode);
  generatedCodeRef.current = generatedCode;
  const selectedSymbolRef = useRef<string>('NIFTY50');
  const selectedPeriodRef = useRef<'3mo' | '1y' | '3y' | '5y' | '10y'>('1y');
  const activeMarketRef = useRef<FurnaceMarketType>('stocks');
  const generationActionRef = useRef<(prompt: string, attachment?: PromptInputAttachment | null) => Promise<void>>(async () => {});
  useEffect(() => {
    strategyDataRef.current = strategyData;
    tearsheetDataRef.current = tearsheetData;
    selectedSymbolRef.current = selectedSymbol;
    selectedPeriodRef.current = selectedPeriod;
    activeMarketRef.current = activeMarket;
    generationActionRef.current = executeStrategyGeneration;
  });
  const authActionInFlightRef = useRef<string | null>(null);
  const guestLinkInFlightRef = useRef<string | null>(null);
  const saveContinuationRef = useRef<(snapshot?: GuestWorkspaceSnapshot) => Promise<boolean>>(async () => false);
  const postAuthHandledOperationsRef = useRef(new Set<string>());
  const activeGenerationAttemptRef = useRef<string | null>(null);
  const generationRunAttemptsRef = useRef(new Map<string, string>());
  const promptRetryAttemptsRef = useRef(new Map<string, string>());
  const backtestLifecycleRunRef = useRef<string | null>(null);
  const backtestAbortRef = useRef<AbortController | null>(null);
  const invalidateBacktest = useCallback((cancelDurable = true, preserveEvidence = false) => {
    activeRunIdRef.current = '';
    backtestLifecycleRunRef.current = null;
    backtestAbortRef.current?.abort();
    backtestAbortRef.current = null;
    const task = activeBacktestRef.current;
    if (cancelDurable && userRef.current?.id && task && ['PENDING', 'STARTED', 'RETRY'].includes(task.status)) {
      void cancelBacktestTask(task.task_id).catch(error => {
        // A rejected cancellation belongs to the previous run. Do not install it
        // as a new run's result or claim that the worker cancelled the task.
        console.warn('[Backtest cancellation]', error instanceof Error ? error.message : error);
      });
    }
    if (!preserveEvidence) setActiveBacktest(null);
    setIsExecutingBacktest(false);
  }, []);
  useEffect(() => {
    if (!isUsLeanStrategy || !usInstrumentSymbol || !user?.id) {
      setUsSnapshots([]);
      setUsSnapshotId('');
      return;
    }
    const controller = new AbortController();
    setUsSnapshotsLoading(true);
    void fetch(`/api/market-data/us/snapshots?symbol=${encodeURIComponent(usInstrumentSymbol)}`, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.success) throw new Error(data?.error || 'Verified US snapshots could not be loaded.');
        setUsSnapshots(data.snapshots || []);
        setUsSnapshotId(current => data.snapshots?.some((snapshot: any) => snapshot.snapshot_id === current) ? current : data.snapshots?.[0]?.snapshot_id || '');
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setUsSnapshots([]);
          setUsSnapshotId('');
          setBacktestError(error instanceof Error ? error.message : 'Verified US snapshots could not be loaded.');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setUsSnapshotsLoading(false); });
    return () => controller.abort();
  }, [isUsLeanStrategy, usInstrumentSymbol, user?.id]);

  useEffect(() => {
    if (!isUsLeanStrategy || !user?.id || usInstrumentQuery.trim().length < 2) {
      setUsInstrumentResults([]);
      setUsInstrumentSearching(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setUsInstrumentSearching(true);
      void fetch(`/api/market-data/us/instruments?q=${encodeURIComponent(usInstrumentQuery.trim())}`, { cache: 'no-store', signal: controller.signal })
        .then(async response => {
          const data = await response.json().catch(() => null);
          if (!response.ok || !data?.success) throw new Error(data?.error || 'US instrument search failed.');
          setUsInstrumentResults(data.instruments || []);
        })
        .catch(error => { if (!controller.signal.aborted) { setUsInstrumentResults([]); setDraftToast(error instanceof Error ? error.message : 'US instrument search failed.'); } })
        .finally(() => { if (!controller.signal.aborted) setUsInstrumentSearching(false); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [isUsLeanStrategy, usInstrumentQuery, user?.id]);

  const invalidateEditedStrategy = useCallback(() => {
    invalidateBacktest();
    setCanonicalRevision(null);
    setTearsheetData(null);
    setBacktestError(null);
    setRevisionHistory([]);
    setBlueprintExecution(null);
    setUsPaperOrder(null);
  }, [invalidateBacktest]);
  const initialContinuationHandledRef = useRef(false);
  const pendingActionRef = useRef(pendingAuthAction);
  pendingActionRef.current = pendingAuthAction;
  const pendingPromptRef = useRef(pendingPrompt);
  pendingPromptRef.current = pendingPrompt;
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setIsMoreMenuOpen(false);
      }
      if (revisionDropdownRef.current && !revisionDropdownRef.current.contains(event.target as Node)) {
        setIsRevisionDropdownOpen(false);
      }
    }
    if (isMoreMenuOpen || isRevisionDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isMoreMenuOpen, isRevisionDropdownOpen]);

  // Market Segment State (Stocks | US Equities | ETFs)
  const [activeMarket, setActiveMarket] = useState<FurnaceMarketType>('stocks');
  const [selectedSymbol, setSelectedSymbol] = useState<string>('NIFTY50');
  const [mobileActiveTab, setMobileActiveTab] = useState<'chat' | 'artifact'>('artifact');

  // Active Strategy Detection: true when user has generated or loaded a strategy, backtested, or sent a message
  const isStrategyActive = useMemo(() => {
    if (strategyConfig || strategyData) return true;
    if (tearsheetData && tearsheetData.execution_engine && tearsheetData.total_return_pct !== 866.34) return true;
    if (messages && messages.length > 1) return true;
    return false;
  }, [strategyConfig, strategyData, tearsheetData, messages]);

  // Synchronize active market and symbol when user toggles regime
  useEffect(() => {
    if (marketRegime === 'US') {
      if (activeMarket === 'stocks') {
        setActiveMarket('us_equities');
        setSelectedSymbol('SPY');
      }
    } else if (marketRegime === 'INDIA') {
      if (activeMarket === 'us_equities') {
        setActiveMarket('stocks');
        setSelectedSymbol('NIFTY50');
      }
    }
  }, [marketRegime]);

  // Note: Ambient synchronization of selectedSymbol -> strategyConfig was removed to prevent
  // accidental corruption of active multi-leg or index strategies when the user asks analytical
  // questions mentioning other tickers (e.g. "Compare SPY and NIFTY risk"). Strategy symbols
  // are updated strictly via explicit strategy synthesis, blueprint loading, or direct node configuration.

  const chatContainerRef = useRef<HTMLDivElement>(null);

  // ── Resizable Layout State (Studio Panel vs Performance Analytics Tearsheet) ──
  const [topSectionHeightPx, setTopSectionHeightPx] = useState<number>(860);
  const [isDraggingV, setIsDraggingV] = useState(false);

  const topSectionHeightPxRef = useRef(860);

  const topStudioPanelRef = useRef<HTMLDivElement>(null);

  // Restore saved pane sizes and capture incoming prompt from Landing Page
  useEffect(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const incomingTier = urlParams.get('tier');
      if (incomingTier === 'institutional' || incomingTier === 'pro') {
        setAnalyticsTier(incomingTier);
      }
      const incomingPrompt = urlParams.get('prompt') || sessionStorage.getItem('qp_initial_prompt');
      const isAutoGenerate = urlParams.get('autogenerate') === 'true' || urlParams.get('generate') === 'true';

      // Purge any legacy poisoned state caches (v1 and v2) containing fabricated backtest curves
      try {
        localStorage.removeItem('crucible_builder_active_state_v2');
        sessionStorage.removeItem('crucible_builder_active_state_v2');
        localStorage.removeItem('crucible_builder_active_state');
        sessionStorage.removeItem('crucible_builder_active_state');
      } catch {}

      if (incomingPrompt && incomingPrompt.trim()) {
        const cleanPrompt = incomingPrompt.trim();
        localStorage.setItem('crucible_draft_prompt', cleanPrompt);
        sessionStorage.removeItem('qp_initial_prompt');

        // Auto-detect market segment from initial prompt
        const detected = detectMarketFromPrompt(cleanPrompt);
        if (detected) {
          setActiveMarket(detected.market);
          if (detected.suggestedSymbol) {
            setSelectedSymbol(detected.suggestedSymbol);
          }
        }

        setDraftToast('Strategy prompt loaded into Studio');
        setTimeout(() => setDraftToast(null), 5000);

        if (isAutoGenerate) {
          localStorage.setItem('crucible_pending_strategy_prompt', cleanPrompt);
          setPendingPrompt(cleanPrompt);
        }
      } else {
        // No new external prompt: restore active builder session so going back from charts never blanks the page!
        const savedDraft = sessionStorage.getItem('crucible_builder_active_state_v3') || localStorage.getItem('crucible_builder_active_state_v3');
        if (savedDraft) {
          try {
            const parsed = JSON.parse(savedDraft);
            if (isLegacyFnoOrBrokenSession({
              id: parsed.sessionId,
              symbol: parsed.selectedSymbol,
              strategyConfig: parsed.strategyConfig || parsed.strategyData,
              messages: parsed.messages,
            })) {
              sessionStorage.removeItem('crucible_builder_active_state_v3');
              localStorage.removeItem('crucible_builder_active_state_v3');
            } else {
              if (parsed.sessionId) {
                setCurrentSessionId(parsed.sessionId);
                activeSessionIdRef.current = parsed.sessionId;
              }
              if (parsed.strategyConfig) setStrategyConfig(parsed.strategyConfig);
              if (parsed.strategyData) setStrategyData(parsed.strategyData);
              if (parsed.canonicalRevision) setCanonicalRevision(parsed.canonicalRevision);

              // Restore only completed task evidence bound to the exact saved revision.
              if (validRestoredTearsheet(parsed.tearsheetData, parsed.canonicalRevision?.ir_hash)) {
                setTearsheetData(parsed.tearsheetData);
                setActiveBacktest(parsed.tearsheetData.evidence);
                if (parsed.selectedPeriod) setSelectedPeriod(parsed.selectedPeriod);
                else if (parsed.tearsheetData?.period) {
                  const p = String(parsed.tearsheetData.period).toLowerCase();
                  setSelectedPeriod(p.includes('3y') ? '3y' : p.includes('1y') ? '1y' : '3mo');
                }
              } else {
                setTearsheetData(null);
              }
              if (parsed.generatedCode) setGeneratedCode(parsed.generatedCode);
              if (Array.isArray(parsed.messages) && parsed.messages.length > 0) setMessages(parsed.messages);
              if (parsed.activeMarket) setActiveMarket(parsed.activeMarket);
              if (parsed.selectedSymbol) setSelectedSymbol(parsed.selectedSymbol);
              if (parsed.analyticsTier) setAnalyticsTier(parsed.analyticsTier);
            }
          } catch (e) {
            console.warn('[Builder draft restore notice]:', e);
          }
        } else {
          // Cold visitor: keep workspace clean with zero fabricated data. Tearsheet and strategy await authentic prompt compilation.
          const isUs = urlParams.get('market') === 'US' || urlParams.get('market') === 'us_equities';
          if (isUs) {
            setActiveMarket('us_equities');
            setSelectedSymbol('SPY');
          }
        }
      }

      const defaultStudioH = typeof window !== 'undefined' ? Math.max(760, window.innerHeight - 72) : 860;
      const savedTop = localStorage.getItem('quant_builder_top_height');
      if (savedTop) {
        const num = parseFloat(savedTop);
        if (!isNaN(num) && num >= 720 && num <= 1600) {
          setTopSectionHeightPx(num);
          topSectionHeightPxRef.current = num;
        } else {
          setTopSectionHeightPx(defaultStudioH);
          topSectionHeightPxRef.current = defaultStudioH;
        }
      } else {
        setTopSectionHeightPx(defaultStudioH);
        topSectionHeightPxRef.current = defaultStudioH;
      }
      const incomingTab = urlParams.get('tab');
      if (incomingTab === 'nodes' || incomingTab === 'canvas') {
        setRightPanelTab('nodes');
      }

      const incomingTemplateId = urlParams.get('template_id') || urlParams.get('template') || urlParams.get('id');
      if (incomingTemplateId) {
        fetch(`/api/strategies/templates?id=${encodeURIComponent(incomingTemplateId)}&market=${encodeURIComponent(marketRegime || 'INDIA')}`)
          .then((r) => r.json())
          .then((data) => {
            if (data?.template) {
              const tmpl = data.template;
              invalidateEditedStrategy();
              setBlueprintExecution(data.preflight || null);
              setStrategyConfig(tmpl);
              setStrategyData(tmpl);
              setUnsetRequiredFields(getUnsetFieldsFromStrategy(tmpl));
              setStudioViewMode('canvas');
              setRightPanelTab('nodes');

              const isOptions = isStrategyOptionsType(tmpl);
              const isRebalance = isStrategyRebalanceType(tmpl);

              if (isRebalance) {
                setActiveMarket('etfs');
              } else if (tmpl.market_regime?.includes('US') || tmpl.universe?.asset_class?.includes('US')) {
                setActiveMarket('us_equities');
              } else {
                setActiveMarket('stocks');
              }

              const templateMsg: ChatMessage = {
                id: `tmpl-${Date.now()}`,
                role: 'assistant',
                content: buildPlainEnglishStrategyMessage(tmpl, { isTemplate: true }),
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                tabActions: [
                  { label: isRebalance ? 'View Portfolio Nodes' : 'View Nodes', tab: 'nodes' },
                  { label: 'View Tearsheet', tab: 'tearsheet' },
                  ...(isOptions ? [{ label: 'View Payoff', tab: 'payoff' as const }] : []),
                ],
                suggestedRefinements: isRebalance
                  ? [
                      'Run 5-Year Backtest',
                      'Switch to Quarterly Cadence',
                      'Tighten Corridor to ±3%',
                      'Equal Weight (1/N)',
                    ]
                  : [
                      'Run 1-Year Backtest',
                      ...(isOptions ? ['Set Stop Loss to 20%', 'Square-off at 15:00'] : ['Set Stop Loss to 1.5%', 'Change Timeframe to 5m']),
                      'Change Lot Size to 2',
                    ],
              };
              setMessages((prev) => {
                if (prev.some((m) => m.content.includes(tmpl.strategyName || tmpl.meta?.name || ''))) {
                  return prev;
                }
                return [...prev, templateMsg];
              });

              setDraftToast(`Loaded "${tmpl.strategyName || tmpl.meta?.name}" into Nodes`);
              setTimeout(() => setDraftToast(null), 4000);
            }
          })
          .catch(() => {});
      }

      const targetSessionId = urlParams.get('session');
      if (targetSessionId) {
        try {
          const rawSessions = localStorage.getItem(`crucible_strategy_sessions:${user?.id || 'guest'}`);
          if (rawSessions) {
            const parsed = JSON.parse(rawSessions);
            if (Array.isArray(parsed)) {
              const found = parsed.find((s: any) => s.id === targetSessionId);
              if (found) {
                handleSelectSession(found);
                setMobileActiveTab('artifact');
              } else if (user?.id) {
                void fetch(`/api/guest-work/link?sessionId=${encodeURIComponent(targetSessionId)}`, { credentials: 'same-origin', cache: 'no-store' })
                  .then(async (response) => {
                    if (!response.ok) return;
                    const data = await response.json();
                    const restored = mergeAccountWorkspaceSessions([], data.workspaces || (data.workspace ? [data.workspace] : []), user.id)[0];
                    if (restored) {
                      handleSelectSession(restored as StrategySessionItem);
                      setMobileActiveTab('artifact');
                    }
                  })
                  .catch(() => {});
              }
            }
          }
        } catch {}
      }

      const savedMode = localStorage.getItem('crucible_studio_view_mode');
      if (savedMode === 'chat' || savedMode === 'split' || savedMode === 'canvas') {
        setStudioViewMode(savedMode as any);
      } else {
        setStudioViewMode('chat');
      }
    } catch {}
  }, []);

  useEffect(() => {
    topSectionHeightPxRef.current = topSectionHeightPx;
  }, [topSectionHeightPx]);

  // Prevent empty canvas dead-end: if there is no strategy spec loaded, auto-revert to chat mode
  useEffect(() => {
    if (!strategyConfig && !strategyData && studioViewMode === 'canvas') {
      setStudioViewMode('chat');
    }
  }, [strategyConfig, strategyData, studioViewMode]);

  // Auto-save active builder state so navigating to charts or refreshing never loses user's strategy or backtest
  useEffect(() => {
    try {
      if (strategyConfig || tearsheetData || (messages && messages.length > 1)) {
        const payload = {
          sessionId: currentSessionId,
          strategyConfig,
          strategyData,
          tearsheetData: validRestoredTearsheet(tearsheetData, canonicalRevision?.ir_hash) ? tearsheetData : null,
          generatedCode,
          messages,
          activeMarket,
          selectedSymbol,
          analyticsTier,
          selectedPeriod,
          canonicalRevision,
          updatedAt: Date.now(),
        };
        sessionStorage.setItem('crucible_builder_active_state_v3', JSON.stringify(payload));
        localStorage.setItem('crucible_builder_active_state_v3', JSON.stringify(payload));
      }
    } catch (e) {}
  }, [strategyConfig, strategyData, tearsheetData, generatedCode, messages, activeMarket, selectedSymbol, analyticsTier, selectedPeriod, currentSessionId, canonicalRevision]);

  // Auto-save active chat session into crucible_strategy_sessions (Recent Chats in left sidebar)
  useEffect(() => {
    if (!messages || messages.length <= 1) return;
    try {
      const firstUserMsg = messages.find((m) => m.role === 'user');
      if (!firstUserMsg && !strategyConfig && !strategyData) return;

      const stratName = strategyConfig?.strategy_name || strategyConfig?.strategyName || strategyData?.strategy_name || strategyData?.strategyName;
      let title = stratName;
      if (!title && firstUserMsg?.content) {
        const cleaned = firstUserMsg.content.trim().replace(/^["']|["']$/g, '');
        title = cleaned.length > 36 ? cleaned.slice(0, 33) + '...' : cleaned;
      }
      if (!title) {
        title = 'Quant Strategy Chat';
      }

      const sym = strategyConfig?.symbol || strategyData?.symbol || selectedSymbol || (activeMarket === 'us_equities' ? 'SPY' : 'NIFTY50');
      const tf = strategyConfig?.timeframeDisplay || (typeof strategyConfig?.timeframe === 'string' ? strategyConfig?.timeframe : '15m');
      const isUs = activeMarket === 'us_equities' || sym.startsWith('US:') || isUsMarketSymbol(sym);

      const returnPct = tearsheetData?.metrics?.total_return_pct ?? tearsheetData?.total_return_pct;
      const sharpe = tearsheetData?.metrics?.sharpe_ratio ?? tearsheetData?.sharpe_ratio;
      const survivalGrade = undefined;

      const rawSessions = localStorage.getItem(`crucible_strategy_sessions:${user?.id || 'guest'}`);
      let sessionList: StrategySessionItem[] = [];
      if (rawSessions) {
        try {
          const parsed = JSON.parse(rawSessions);
          if (Array.isArray(parsed)) {
            sessionList = parsed.filter((s) => !s.id.startsWith('seed-') && !isLegacyFnoOrBrokenSession(s));
          }
        } catch {}
      }

      const existingIdx = sessionList.findIndex((s) => s.id === currentSessionId);
      const sessionItem: StrategySessionItem & { ownerId?: string } = {
        ownerId: user?.id || 'guest',
        id: currentSessionId,
        title,
        symbol: sym,
        timeframe: tf,
        market: isUs ? 'US' : 'NSE',
        createdAt: existingIdx >= 0 ? sessionList[existingIdx].createdAt : Date.now(),
        returnPct: typeof returnPct === 'number' ? returnPct : undefined,
        sharpe: typeof sharpe === 'number' ? sharpe : undefined,
        survivalGrade,
        summary: strategyConfig?.description || (firstUserMsg?.content ? firstUserMsg.content.slice(0, 80) : 'Conversational Quant Chat'),
        strategyConfig: strategyConfig || strategyData || undefined,
        messages: messages,
        tearsheetData: validRestoredTearsheet(tearsheetData, canonicalRevision?.ir_hash) ? tearsheetData : undefined,
        generatedCode: generatedCode || undefined,
        canonicalRevision,
        selectedPeriod,
        selectedSymbol,
        activeMarket,
      } as any;

      if (existingIdx >= 0) {
        sessionList[existingIdx] = sessionItem;
      } else {
        sessionList = [sessionItem, ...sessionList.slice(0, 49)];
      }

      localStorage.setItem(`crucible_strategy_sessions:${user?.id || 'guest'}`, JSON.stringify(sessionList.map((item) => ({ ...item, ownerId: user?.id || 'guest' }))));
      localStorage.setItem('crucible_selected_session_id', currentSessionId);
      window.dispatchEvent(new CustomEvent('crucible-sessions-updated'));
    } catch (e) {
      console.warn('Failed to auto-save chat session:', e);
    }
  }, [messages, strategyConfig, strategyData, tearsheetData, selectedSymbol, activeMarket, currentSessionId, user?.id, generatedCode, selectedPeriod, canonicalRevision]);

  // Vertical Splitter Drag Listener (Studio Panel vs Performance Analytics Tearsheet)
  useEffect(() => {
    if (!isDraggingV) return;

    const handleMouseMove = (e: MouseEvent | TouchEvent) => {
      if (!topStudioPanelRef.current) return;
      const rect = topStudioPanelRef.current.getBoundingClientRect();
      const clientY = 'touches' in e ? e.touches[0].clientY : (e as MouseEvent).clientY;
      const newHeight = Math.max(420, Math.min(950, clientY - rect.top));
      setTopSectionHeightPx(newHeight);
    };

    const handleMouseUp = () => {
      setIsDraggingV(false);
      try {
        localStorage.setItem('quant_builder_top_height', String(topSectionHeightPxRef.current));
      } catch {}
    };

    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingV]);

  const handleResetLayout = () => {
    const defaultH = typeof window !== 'undefined' ? Math.max(760, window.innerHeight - 72) : 860;
    setTopSectionHeightPx(defaultH);
    topSectionHeightPxRef.current = defaultH;
    try {
      localStorage.setItem('quant_builder_top_height', String(defaultH));
    } catch {}
    setDraftToast('Studio layout reset to full workspace height');
    setTimeout(() => setDraftToast(null), 3500);
  };

  const startVerticalDrag = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    setIsDraggingV(true);
  };

  // Auto-scroll chat thread to bottom on new messages or generation start
  useEffect(() => {
    if (chatContainerRef.current && (studioViewMode === 'chat' || studioViewMode === 'split')) {
      chatContainerRef.current.scrollTo({
        top: chatContainerRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [messages.length, isGenerating, studioViewMode]);

  const persistGuestWorkspace = useCallback(async (
    snapshot: GuestWorkspaceSnapshot,
    expectedUserId?: string,
  ): Promise<boolean> => {
    const activeUserId = userRef.current?.id;
    if (!activeUserId) return false;
    setPendingSaveOperationId(snapshot.operationId);
    if (expectedUserId && expectedUserId !== activeUserId) {
      setAccountSwitchSnapshot(snapshot);
      setGuestSaveState('failed');
      setGuestSaveError('This account is different from the one that initiated Save Free. Confirm before adding the guest workspace here.');
      return false;
    }
    if (guestLinkInFlightRef.current === snapshot.operationId) return false;

    guestLinkInFlightRef.current = snapshot.operationId;
    setPendingSaveOperationId(snapshot.operationId);
    setGuestSaveState('saving');
    setGuestSaveError(null);
    setIsLinkingGuestWork(true);
    try {
      const result = await linkGuestWorkspace(snapshot);
      const { data: verifiedAfterSave } = await createClient().auth.getUser();
      if (verifiedAfterSave.user?.id !== activeUserId) {
        setGuestSaveState('failed');
        setGuestSaveError('Your account changed during save. The guest snapshot is preserved; confirm before linking it to this account.');
        return false;
      }
      clearPendingGuestWorkspace(snapshot.operationId);
      clearPendingAuthAction(snapshot.operationId);
      postAuthHandledOperationsRef.current.add(snapshot.operationId);
      setPendingAuthAction(null);
      setPendingSaveOperationId(null);
      setAccountSwitchSnapshot(null);
      setGuestSaveState('saved');
      window.dispatchEvent(new CustomEvent('crucible-account-workspace-saved', {
        detail: { workspaceId: result.workspaceId },
      }));
      const savedStrategy = snapshot.strategy as any;
      setDeployToast(`"${savedStrategy.strategyName || savedStrategy.strategy_name || 'Strategy'}" saved to your account.`);
      setTimeout(() => setDeployToast(null), 6000);
      return true;
    } catch (error: any) {
      const message = error?.message || 'Save failed. Your guest work is preserved for retry.';
      setGuestSaveState('failed');
      setGuestSaveError(message);
      setDeployToast(message);
      setTimeout(() => setDeployToast(null), 8000);
      return false;
    } finally {
      guestLinkInFlightRef.current = null;
      setIsLinkingGuestWork(false);
    }
  }, []);
  saveContinuationRef.current = (snapshot?: GuestWorkspaceSnapshot) =>
    snapshot ? persistGuestWorkspace(snapshot) : Promise.resolve(false);

  const releaseActiveGeneration = useCallback((outcome: 'cancelled' | 'failed' = 'cancelled') => {
    const attemptId = activeGenerationAttemptRef.current;
    activeGenerationAttemptRef.current = null;
    if (!attemptId) return;
    const journeyId = readPendingGuestWorkspace()?.journeyId || getGuestJourneyId();
    void fetch('/api/ai-builder/outcome', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-generation-attempt-id': attemptId,
        'x-guest-journey-id': journeyId,
      },
      credentials: 'same-origin',
      body: JSON.stringify({ attemptId, outcome }),
      keepalive: true,
    }).catch(() => {});
  }, []);

  const saveCurrentGuestWorkspace = useCallback(async (requestedSnapshot?: GuestWorkspaceSnapshot): Promise<boolean> => {
    const pending = requestedSnapshot || null;
    const activeStrategy = strategyConfigRef.current || strategyDataRef.current;
    const snapshot = pending || (activeStrategy ? buildGuestWorkspaceSnapshot({
      sessionId: currentSessionIdRef.current,
      strategy: activeStrategy,
      session: {
        messages: messagesRef.current,
        tearsheetData: tearsheetDataRef.current,
        generatedCode: generatedCodeRef.current,
        activeMarket: activeMarketRef.current,
        selectedSymbol: selectedSymbolRef.current,
        selectedPeriod: selectedPeriodRef.current,
        canonicalRevision: canonicalRevisionRef.current,
      },
      appVersion: process.env.NEXT_PUBLIC_APP_VERSION || 'local-dev',
    }) : null);
    if (!snapshot) return false;

    stashGuestWorkspace(snapshot);
    const currentUserId = userRef.current?.id;
    const existingAction = readPendingAuthAction();
    stashPendingAuthAction({
      action: 'save',
      operationId: snapshot.operationId,
      snapshot,
      initiatorId: existingAction?.initiatorId || currentUserId || snapshot.initiatorId || snapshot.accountId,
      destination: '/builder',
    });
    setPendingSaveOperationId(snapshot.operationId);
    setPendingAuthAction('save');
    setPendingPrompt(null);

    if (!currentUserId) {
      setAuthModalMode('signup');
      safeOpenModal(setIsAuthModalOpen);
      return false;
    }

    return persistGuestWorkspace(snapshot, currentUserId);
  }, [persistGuestWorkspace, safeOpenModal]);

  const handlePostAuth = useCallback(async () => {
    setIsAuthModalOpen(false);
    let currentUserId = userRef.current?.id;
    if (!currentUserId) {
      const { data } = await createClient().auth.getUser();
      if (data.user) {
        userRef.current = data.user;
        currentUserId = data.user.id;
      }
    }
    if (!currentUserId) return;

    const storedAction = readPendingAuthAction();
    const action = pendingActionRef.current || storedAction?.action || null;
    if (!action) return;
    const operationId = storedAction?.operationId || pendingSaveOperationId || `generate:${pendingPromptRef.current}`;
    if (!operationId || postAuthHandledOperationsRef.current.has(operationId)) return;
    // A failed operation remains pending for explicit Retry, not background auth retries.
    postAuthHandledOperationsRef.current.add(operationId);

    if (action === 'save') {
      const snapshot = storedAction?.snapshot || readPendingGuestWorkspace();
      if (!snapshot) {
        setGuestSaveError('The saved workspace snapshot is unavailable. Your local chat is still preserved.');
        setGuestSaveState('failed');
        return;
      }
      await persistGuestWorkspace(snapshot, storedAction?.initiatorId || snapshot.initiatorId || snapshot.accountId);
      return;
    }

    const promptToRun = pendingPromptRef.current || storedAction?.prompt;
    if (action === 'generate' && promptToRun) {
      setPendingPrompt(null);
      setPendingAuthAction(null);
      clearPendingAuthAction(operationId);
      try { localStorage.removeItem('crucible_pending_strategy_prompt'); } catch {}
      await generationActionRef.current(promptToRun, storedAction?.attachment);
    }
  }, [pendingSaveOperationId, persistGuestWorkspace]);

  const continuePostAuthRef = useRef(handlePostAuth);
  continuePostAuthRef.current = handlePostAuth;

  // One mounted-provider continuation coordinator. OAuth reloads may not emit a
  // fresh SIGNED_IN event, so the verified user ID drives recovery as well.
  useEffect(() => {
    if (!user?.id || authActionInFlightRef.current) return;
    const storedAction = readPendingAuthAction();
    const action = pendingActionRef.current || storedAction?.action;
    if (action !== 'save' && action !== 'generate') return;
    authActionInFlightRef.current = 'post-auth';
    setIsAuthModalOpen(false);
    void continuePostAuthRef.current().finally(() => {
      authActionInFlightRef.current = null;
    });
  }, [user?.id]);

  // Supabase Auth & Draft restoration
  useEffect(() => {
    const supabase = createClient();
    let isSubscribed = true;


    const checkAndTriggerPending = (currentUser: any) => {
      if (!isSubscribed) return;
      if (!currentUser) {
        if (initialContinuationHandledRef.current) return;
        initialContinuationHandledRef.current = true;
        const urlParams = new URLSearchParams(window.location.search);
        const isAuto = urlParams.get('autogenerate') === 'true' || urlParams.get('generate') === 'true';
        const urlPrompt = urlParams.get('prompt');
        const pendingPrompt =
          readPendingAuthAction()?.action === 'generate' ? null :
          localStorage.getItem('crucible_pending_strategy_prompt') ||
          (isAuto && urlPrompt ? urlPrompt : null) ||
          (isAuto ? localStorage.getItem('crucible_draft_prompt') : null);

        if (pendingPrompt && pendingPrompt.trim().length >= 3) {
          const promptToRun = pendingPrompt.trim();
          localStorage.removeItem('crucible_pending_strategy_prompt');
          if (window.location.search.includes('autogenerate') || window.location.search.includes('generate')) {
            const cleanUrl = window.location.pathname + (urlPrompt ? `?prompt=${encodeURIComponent(urlPrompt)}` : '');
            window.history.replaceState({}, '', cleanUrl);
          }
          setDraftToast('Compiling preview specification...');
          setTimeout(() => setDraftToast(null), 5000);
          generationActionRef.current(promptToRun);
        }
        return;
      }

          const storedAction = readPendingAuthAction();
      const action = pendingActionRef.current || storedAction?.action || null;
      if ((action === 'save' || action === 'generate') && !authActionInFlightRef.current) {
        if (action === 'save') setPendingAuthAction('save');
        authActionInFlightRef.current = 'post-auth';
        setIsAuthModalOpen(false);
        void continuePostAuthRef.current().finally(() => {
          authActionInFlightRef.current = null;
        });
      }
    };

    // 1. Initial user check via Supabase
    supabase.auth.getUser().then(({ data }) => {
      if (!isSubscribed) return;
      const currentUser = data?.user || null;

      // Check for forked strategy from public shareable scorecard ("The Figma/Notion Play")
      if (typeof window !== 'undefined') {
        try {
          const forkRaw = localStorage.getItem('crucible_fork_strategy');
          if (forkRaw) {
            const forkData = JSON.parse(forkRaw);
            localStorage.removeItem('crucible_fork_strategy');
            if (forkData?.strategyName || forkData?.strategy_name) {
              setStrategyConfig((prev: any) => ({
                ...(prev || {}),
                ...forkData,
                strategyName: forkData.strategyName || forkData.strategy_name,
                symbol: forkData.symbol || forkData.asset || 'NIFTY50',
                timeframe: forkData.timeframe || '15m',
              }));
              if (forkData.pythonCode) {
                setGeneratedCode(forkData.pythonCode);
              }
              setDeployToast(`Duplicated "${forkData.strategyName || forkData.strategy_name}" — ready to test.`);
              setTimeout(() => setDeployToast(null), 6000);
            }
          }
        } catch (e) {
          console.warn('Fork load error:', e);
        }
      }

      checkAndTriggerPending(currentUser);
    });

    // 2. Auth State Listener
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isSubscribed) return;
      const currentUser = session?.user || null;

      if (currentUser && (event === 'SIGNED_IN' || event === 'USER_UPDATED')) {
        setIsAuthModalOpen(false);
        checkAndTriggerPending(currentUser);
      }
    });

    // 4. LocalStorage Draft Toast on mount
    if (typeof window !== 'undefined') {
      try {
        const savedDraft =
          localStorage.getItem('crucible_pending_strategy_prompt') ||
          localStorage.getItem('crucible_draft_prompt');
        if (savedDraft && savedDraft.trim().length > 0) {
          setDraftToast('Draft strategy restored from local storage');
          setTimeout(() => setDraftToast(null), 5000);
        }
      } catch (err) {}
    }

    return () => {
      isSubscribed = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  // Step-by-step reasoning cycle during generation
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isGenerating) {
      setReasoningStepIdx(0);
      interval = setInterval(() => {
        setReasoningStepIdx((prev) => (prev < AGENTIC_REASONING_PILLS.length - 1 ? prev + 1 : prev));
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isGenerating]);

  // Cleanup: Abort any pending strategy generation requests on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, []);

  // Reactive Single Source of Truth Metrics Calculation
  const activeMetrics = useMemo(() => {
    const data = tearsheetData || {};
    const metrics = data.metrics || {};

    // For sub-year backtests (e.g. 3M / 3mo), display total return for the period.
    // For >= 1Y backtests, display annualized CAGR.
    const isSubYear = (selectedPeriod as string) === '3mo' || (selectedPeriod as string) === '3M';
    const rawReturn = isSubYear
      ? (metrics.totalReturn ?? metrics.total_return_pct ?? data.total_return_pct ?? 0)
      : (metrics.cagr ?? metrics.totalReturn ?? data.total_return_pct ?? 0);
    const returnNum = Number(rawReturn) || 0;
    const cagrDisplay = `${returnNum >= 0 ? '+' : ''}${returnNum.toFixed(1)}%`;

    // Sanity clamp Sharpe to [-5.0, 5.0] — anything beyond is computational artifact
    let sharpeNum = Number(metrics.sharpeRatio !== undefined ? metrics.sharpeRatio : (data.sharpe_ratio ?? 0)) || 0;
    sharpeNum = Math.max(-5.0, Math.min(sharpeNum, 5.0));

    const winRateNum = Number(metrics.winRate !== undefined ? metrics.winRate : (data.win_rate_pct ?? 0)) || 0;
    const maxDdNum = Number(metrics.maxDrawdown !== undefined ? metrics.maxDrawdown : (data.max_drawdown_pct ?? 0)) || 0;

    const rawAlgoId = String(data.sebi_algo_id || metrics.sebiAlgoId || '');
    const cleanHash = rawAlgoId.replace(/^(AUDIT-|SEBI-RR-|SEBI-WB-|AUDIT-|TAG-)/i, '').replace(/^#/, '');
    const auditTag = cleanHash ? `#${cleanHash.toUpperCase()}` : '';

    const isUsMarket = activeMarket === 'us_equities' || activeMarket === 'etfs';
    const fallbackSym = isUsMarket ? 'SPY' : 'NIFTY50';
    let resolvedSym = data.symbol || strategyConfig?.symbol || selectedSymbol || fallbackSym;
    if (isUsMarket && (resolvedSym === 'NIFTY50' || resolvedSym.startsWith('NIFTY') || resolvedSym.startsWith('BANKNIFTY') || resolvedSym.includes('NIFTY') || resolvedSym.includes('BANKNIFTY') || resolvedSym.includes('SENSEX'))) {
      resolvedSym = (selectedSymbol && !selectedSymbol.includes('NIFTY') && !selectedSymbol.includes('BANKNIFTY')) ? selectedSymbol : 'SPY';
    }

    return {
      strategyName: data.strategy_name || data.strategyName || strategyConfig?.strategy_name || 'AI Quantitative Strategy',
      symbol: resolvedSym,
      timeframe: data.timeframe || strategyConfig?.timeframe || '15m',
      period: selectedPeriod.toUpperCase(),
      cagr: cagrDisplay,
      sharpe: sharpeNum.toFixed(2),
      winRate: winRateNum.toFixed(1),
      maxDrawdown: maxDdNum.toFixed(1),
      auditTag: auditTag,
    };
  }, [tearsheetData, strategyConfig, selectedPeriod, selectedSymbol, activeMarket]);

  const handleSelectSession = (sess: StrategySessionItem) => {
    // Invalidate every period response before installing the selected workspace.
    periodRunRef.current += 1;
    strategyRevisionRef.current += 1;
    isRecomputingRef.current = false;
    setIsRecomputing(false);
    // 1. Cancel in-flight compiler or backtest requests to prevent cross-session leakage
    invalidateEditedStrategy();
    releaseActiveGeneration('cancelled');
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    activeRunIdRef.current = '';
    setIsGenerating(false);
    setIsExecutingBacktest(false);

    setCurrentSessionId(sess.id);
    activeSessionIdRef.current = sess.id;
    try {
      localStorage.setItem('crucible_selected_session_id', sess.id);
      window.dispatchEvent(new CustomEvent('crucible-session-changed', { detail: { id: sess.id } }));
    } catch {}
    if (sess.strategyConfig) {
      setStrategyConfig(sess.strategyConfig);
      setStrategyData(sess.strategyConfig);
      setUnsetRequiredFields(getUnsetFieldsFromStrategy(sess.strategyConfig));
    } else {
      setStrategyConfig(null);
      setStrategyData(null);
      setUnsetRequiredFields([]);
    }

    // Cleanly restore or clear task-bound evidence and revision identity for this session.
    const restoredRevision = (sess as any).canonicalRevision || (sess.strategyConfig as any)?.canonicalRevision || null;
    setCanonicalRevision(restoredRevision);
    const restoredTearsheet = (sess as any).tearsheetData;
    setTearsheetData(validRestoredTearsheet(restoredTearsheet, restoredRevision?.ir_hash) ? restoredTearsheet : null);
    if (validRestoredTearsheet(restoredTearsheet, restoredRevision?.ir_hash)) setActiveBacktest(restoredTearsheet.evidence);
    setGeneratedCode((sess as any).generatedCode || '');

    if (sess.messages && sess.messages.length > 0) {
      setMessages(sess.messages);
    } else {
      setMessages([
        {
          id: `welcome-${Date.now()}`,
          role: 'assistant',
          content: 'Chat loaded. Describe any strategy modifications or ask questions about this strategy.',
          timestamp: 'Just now',
          hasSummaryCard: true,
        },
      ]);
    }
    const restoredMarket = (sess as any).activeMarket;
    if (restoredMarket === 'stocks' || restoredMarket === 'us_equities' || restoredMarket === 'etfs') {
      setActiveMarket(restoredMarket);
    } else {
      setActiveMarket(sess.market === 'US' ? 'us_equities' : 'stocks');
    }
    const restoredSymbol = (sess as any).selectedSymbol || sess.symbol;
    if (restoredSymbol) setSelectedSymbol(restoredSymbol);
    const restoredPeriod = (sess as any).selectedPeriod;
    if (['3mo', '1y', '3y', '5y', '10y'].includes(restoredPeriod)) {
      setSelectedPeriod(restoredPeriod);
    } else {
      setSelectedPeriod('1y');
    }
    setDraftToast(`Opened strategy: "${sess.title}"`);
    setTimeout(() => setDraftToast(null), 3500);
    triggerHaptic('selection');
  };

  const handleRunPaperTest = async () => {
    if (paperDeployInFlightRef.current) return;
    paperDeployInFlightRef.current = true;
    triggerHaptic('heavy');
    setIsDeploying(true);
    setDeployToast(null);
    try {
      if (isUsLeanStrategy) {
        const revision = canonicalRevisionRef.current;
        if (!revision) throw new Error('Save this exact SPY strategy revision before requesting a broker-paper order.');
        if (!usSnapshotId) throw new Error('Select a verified SPY data snapshot before requesting broker paper execution.');
        const operationId = crypto.randomUUID().replaceAll('-', '');
        const symbol = String(strategyConfig.market.symbols[0] || '').trim().toUpperCase();
        if (!symbol) throw new Error('This instrument is not eligible for the private US paper path.');
        const response = await fetch('/api/us/paper/orders', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': operationId },
          body: JSON.stringify({ strategy_ir: canonicalRevisionIR(strategyConfig), data_snapshot_id: usSnapshotId, strategy_id: revision.strategy_id, strategy_revision: revision.strategy_revision, symbol, qty: 1, signal: { id: `studio-${revision.strategy_revision}-${operationId}`, side: 'buy', timestamp: new Date().toISOString() } }),
        });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.success || !result.evidence) throw new Error(result?.error || 'Broker paper order was not confirmed.');
        setUsPaperOrder({ order_id: result.evidence.order_id, client_order_id: result.evidence.client_order_id });
        setDeployToast(`Alpaca PAPER order ${result.evidence.order_id} accepted (${result.evidence.status}). Acceptance is not a fill; broker status must be reconciled.`);
        return;
      }
      const activeStrat = strategyConfig || strategyData;
      if (!activeStrat) {
        throw new Error('Please compile or select a strategy before starting paper testing.');
      }
      const stratName = activeStrat?.strategyName || activeStrat?.strategy_name || 'Quantitative Strategy';
      const sym = activeStrat?.symbol || selectedSymbol || 'NIFTY50';
      const tf = activeStrat?.timeframeDisplay || (typeof activeStrat?.timeframe === 'string' ? activeStrat?.timeframe : '15m');
      const isUs = activeMarket === 'us_equities' || isUsMarketSymbol(sym);

      // StrategyMasterSchema JSON is the only deployment artifact. Research
      // exports may contain Python, but they are never sent to the execution API.
      const strategyIr = activeStrat?.strategy_ir || activeStrat?.resolved_strategy || activeStrat?.strategy_schema || activeStrat;

      const brokerChoice = isUs ? 'ALPACA' : 'DHAN';

      const res = await fetch('/api/deploy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          strategy_name: stratName,
          symbol: sym,
          asset: sym,
          timeframe: tf,
          capital: 100000,
          mode: 'PAPER',
          byob_consent: true,
          broker: brokerChoice,
          strategy_ir: canonicalRevisionIR(strategyIr),
          ...revisionExecutionFields(canonicalRevision),
          ...canonicalBlueprintEnvelope(strategyIr, canonicalRevisionIR(strategyIr)),
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success !== true || !json.data || typeof json.data !== 'object') {
        throw new Error(json.error || json.message || `Deployment service returned HTTP ${res.status}`);
      }

      const dispatchStatus = String(json.status || json.data?.status || '').toUpperCase();
      const validStatuses = new Set(['ACTIVE', 'QUEUED', 'FAILED', 'ERROR']);
      if (!validStatuses.has(dispatchStatus) || (dispatchStatus === 'ACTIVE' && json.gcp_dispatched !== true)) {
        throw new Error('Paper deployment returned an unverifiable engine status. No bot was activated.');
      }
      if ((dispatchStatus === 'QUEUED' || dispatchStatus === 'FAILED' || dispatchStatus === 'ERROR') && json.gcp_dispatched === true) {
        throw new Error('Paper deployment returned conflicting dispatch states. No bot was activated.');
      }

      const depId = json.deploymentId || json.data?.id;
      if (typeof depId !== 'string' || !depId.trim()) {
        throw new Error('Paper deployment response was missing a deployment ID. No bot was activated.');
      }
      const depRecord = {
        ...json.data,
        ownerId: user?.id || 'guest',
        id: depId,
        strategy_name: json.data.strategy_name || stratName,
        asset: json.data.asset || sym,
        symbol: json.data.symbol || sym,
        timeframe: json.data.timeframe || tf,
        capital: json.data.capital ?? 100000,
        allocated_capital: json.data.allocated_capital ?? 100000,
        mode: 'PAPER',
        status: dispatchStatus,
        gcp_dispatched: json.gcp_dispatched === true,
        broker: json.data.broker || brokerChoice,
      };

      try {
        const stored: any[] = readLocalPaperDeployments(userRef.current?.id || null);
        const updated = [depRecord, ...stored.filter((x: any) => x.id !== depRecord.id)];
        writeLocalPaperDeployments(userRef.current?.id || null, updated as any[]);
        window.dispatchEvent(new CustomEvent('crucible_deployment_added', { detail: depRecord }));
      } catch {}

      if (dispatchStatus === 'ACTIVE') {
        setDeployToast(`Paper bot ACTIVE for ${sym}. The execution engine confirmed dispatch; virtual capital only.`);
        triggerHaptic('success');
      } else {
        const reason = json.gcp_error || json.message || 'The execution engine has not confirmed activation.';
        setDeployToast(`Paper bot ${dispatchStatus}, not ACTIVE: ${reason}`);
        triggerHaptic('error');
      }
      setTimeout(() => setDeployToast(null), 6000);
    } catch (err: any) {
      console.error('[Paper Test Deployment Failed]:', err);
      // Strictly fail-closed: Never show synthetic active bot on backend failure!
      setDeployToast(`Paper deployment failed: ${err.message || 'Service unavailable'}`);
      triggerHaptic('error');
      setTimeout(() => setDeployToast(null), 6000);
    } finally {
      paperDeployInFlightRef.current = false;
      setIsDeploying(false);
    }
  };

  const handleDeployStrategy = async () => {
    // Stash active strategy payload so guest user never loses their work
    const stratName = strategyConfig?.strategyName || strategyConfig?.strategy_name || 'Quantitative Strategy';
    const sym = strategyConfig?.symbol || selectedSymbol || 'NIFTY50';
    const tf = strategyConfig?.timeframeDisplay || (typeof strategyConfig?.timeframe === 'string' ? strategyConfig?.timeframe : '15m');

    const payload = {
      strategy_ir: canonicalRevisionIR(strategyConfig),
      strategy_name: stratName,
      authoring_provenance: { source: 'STRATEGY_STUDIO' },
      ...revisionParentFields(canonicalRevision),
      ...canonicalBlueprintEnvelope(strategyConfig, canonicalRevisionIR(strategyConfig)),
    };

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('crucible_pending_strategy_title', stratName);
        localStorage.setItem('crucible_guest_paper_strategy', JSON.stringify(payload));
        localStorage.setItem('crucible_auth_return_url', '/builder?restored=true');
      } catch {}
    }

    if (!user) {
      // Create guest paper sandbox deployment locally so prospects get immediate value!
      const guestDepRecord = {
        ownerId: 'guest',
        user_id: `guest_${crypto.randomUUID()}`,
        id: `DEP-GUEST-${crypto.randomUUID()}`,
        strategy_name: stratName,
        asset: sym,
        symbol: sym,
        timeframe: tf,
        capital: 100000,
        allocated_capital: 100000,
        mode: 'PAPER',
        status: 'LOCAL_PREVIEW',
        broker: 'LOCAL_PREVIEW',
        live_pnl: null,
        created_at: new Date().toISOString(),
      };
      try {
        const stored: any[] = readLocalPaperDeployments(userRef.current?.id || null);
        const updated = [guestDepRecord, ...stored.filter((x: any) => x.id !== (guestDepRecord as any).id)];
        writeLocalPaperDeployments(userRef.current?.id || null, updated as any[]);
        window.dispatchEvent(new CustomEvent('crucible_deployment_added', { detail: guestDepRecord }));
      } catch {}

      setDeployToast(`Local preview saved for ${sym}. No paper bot is active; sign in to request engine deployment.`);
      triggerHaptic('success');
      setTimeout(() => setDeployToast(null), 7000);
      setAuthModalMode('signup');
      setIsAuthModalOpen(true);
      return;
    }

    triggerHaptic('heavy');
    setIsDeploying(true);
    setDeployToast(null);
    const targetSessionId = activeSessionIdRef.current;
    const targetRevision = strategyRevisionRef.current;
    const isCurrentDeployment = () => activeSessionIdRef.current === targetSessionId && strategyRevisionRef.current === targetRevision;
    try {
      const preflight = await fetchExecutionPreflight(strategyConfig, canonicalRevision, undefined, selectedPeriod, usSnapshotId);
      if (!isCurrentDeployment()) return;
      if (preflight.PAPER.status !== 'SUPPORTED') throw new Error(preflight.PAPER.issues.map(issue => `${issue.path}: ${issue.message}`).join(' ') || 'Paper deployment is not supported for this strategy.');
      if (canonicalRevision) {
        setIsDeployBrokerModalOpen(true);
        return;
      }
      const saveResponse = await fetch('/api/strategies/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const saveData = await saveResponse.json().catch(() => ({}));
      if (!isCurrentDeployment()) return;
      if (!saveResponse.ok || saveData.success !== true) {
        throw new Error(saveData.error || 'Strategy could not be saved. Your guest work is preserved.');
      }
      setCanonicalRevision(revisionFromSaveResponse(saveData));
      localStorage.removeItem('crucible_guest_paper_strategy');

      setDeployToast('Strategy saved successfully to Strategy Vault');
      triggerHaptic('success');
      setIsDeployBrokerModalOpen(true);
      setTimeout(() => setDeployToast(null), 6000);
    } catch (err) {
      console.error('[Deploy Strategy Error]:', err);
      triggerHaptic('error');
      setDeployToast(err instanceof Error ? err.message : 'Strategy could not be saved. Your guest work is preserved.');
      triggerHaptic('error');
    } finally {
      setIsDeploying(false);
    }
  };

  const handleConfirmStrategy = async (resolvedStrategy: any, requestedPeriod?: '3mo' | '1y' | '3y' | '5y' | '10y') => {
    // Compliance pre-check — dynamically evaluated against the strategy specification
    const freshUnset = getUnsetFieldsFromStrategy(resolvedStrategy);
    if (freshUnset.length > 0) {
      console.warn('[Compliance] Backtest blocked — unset required fields:', freshUnset);
      setDraftToast(`Missing required parameters: ${freshUnset.join(', ')}`);
      triggerHaptic('error');
      setRightPanelTab('nodes');
      return;
    }

    if (!userRef.current?.id) {
      setAuthModalMode('signin');
      setIsAuthModalOpen(true);
      setDraftToast('Sign in to run a durable backtest. Your strategy is preserved.');
      return;
    }
    invalidateBacktest();
    const backtestRunId = `bt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    activeRunIdRef.current = backtestRunId;
    backtestLifecycleRunRef.current = backtestRunId;
    const targetSessionId = currentSessionId;
    setIsExecutingBacktest(true);
    try {
      const preflight = await fetchExecutionPreflight(resolvedStrategy, canonicalRevisionRef.current, undefined, requestedPeriod || selectedPeriod, usSnapshotId);
      if (activeRunIdRef.current !== backtestRunId || activeSessionIdRef.current !== targetSessionId) return;
      if (preflight.BACKTEST.status !== 'SUPPORTED') throw new Error(preflight.BACKTEST.issues.map(issue => `${issue.path}: ${issue.message}`).join(' ') || 'This strategy is not supported for backtesting.');
    } catch (error) {
      if (activeRunIdRef.current !== backtestRunId || activeSessionIdRef.current !== targetSessionId) return;
      setBacktestError(error instanceof Error ? error.message : 'Execution preflight is unavailable.');
      setIsExecutingBacktest(false);
      setRightPanelTab('tearsheet');
      return;
    }

    setHasRunInitialBacktest(true);
    triggerHaptic('heavy');
    setBacktestError(null);
    setTearsheetData(null);
    setIsExecutingBacktest(true);
    setRightPanelTab('tearsheet');
    setMobileActiveTab('artifact');
    setStudioViewMode('canvas');
    try {
      const backtestPeriod = requestedPeriod || selectedPeriod;
    const normPeriod = backtestPeriod === '3mo' ? '3M' : backtestPeriod.toUpperCase() as '1Y' | '3Y' | '5Y' | '10Y';
      const backtestController = new AbortController();
      backtestAbortRef.current = backtestController;
      const isOptionsIR = String(resolvedStrategy?.market?.asset_class || '').toUpperCase() === 'OPTIONS';
      const json = isOptionsIR
        ? await runStudioOptionsBacktest({
            strategyIR: resolvedStrategy,
            period: normPeriod,
            signal: backtestController.signal,
          })
        : isUsLeanStrategy ? await runUsLeanBacktest({
        strategyIR: resolvedStrategy,
        snapshotId: usSnapshotId,
        period: normPeriod,
        revision: canonicalRevisionRef.current,
        signal: backtestController.signal,
      }) : await runAsyncBacktest({
        strategyIR: resolvedStrategy,
        period: normPeriod,
        revision: canonicalRevisionRef.current,
        signal: backtestController.signal,
        onStatus: evidence => {
          if (activeRunIdRef.current === backtestRunId) setActiveBacktest(evidence);
        },
      });

      if (!userRef.current) {
        void trackGuestFunnel('guest_backtest_succeeded', {
          symbol: resolvedStrategy?.symbol || resolvedStrategy?.market?.symbol,
          timeframe: resolvedStrategy?.timeframe?.candle_interval || resolvedStrategy?.timeframeDisplay,
        });
      }

      // Verify that this backtest response still belongs to the active session and run
      if (activeRunIdRef.current !== backtestRunId || activeSessionIdRef.current !== targetSessionId) {
        console.log('[Backtest Ignored]: session or run changed during execution');
        return;
      }

      const result = json.data || json.strategy || {};
      const strategyName = result.strategyName || resolvedStrategy.meta?.name || 'Quantitative Strategy';
      const symbol = result.symbol || resolvedStrategy.market?.symbols?.[0] || 'NIFTY50';
      const timeframeDisplay = result.timeframe || resolvedStrategy.timeframe?.candle_interval || '15m';

      const normalizedStrategy = {
        ...resolvedStrategy,
        strategyName,
        strategy_name: strategyName,
        symbol,
        timeframeDisplay,
        metrics: result.metrics,
        equityCurve: result.equityCurve,
        drawdownCurve: result.drawdownCurve,
        trades: result.trades,
      };

      periodStrategyRevisionRef.current = strategyRevisionRef.current;
      setStrategyConfig(normalizedStrategy);
      setStrategyData(normalizedStrategy);

      // Apply tearsheet
      const metrics = result.metrics || {};
      const sharpe = Number(metrics.sharpeRatio ?? (metrics.sharpe_ratio ?? 0));
      const sortino = Number(metrics.sortinoRatio ?? (metrics.sortino_ratio ?? metrics.sortino ?? 0));
      const calmar = Number(metrics.calmarRatio ?? (metrics.calmar_ratio ?? metrics.calmar ?? 0));
      const _rawCagr = Number(metrics.cagr ?? metrics.totalReturn ?? 0);
      const cagrVal = isFinite(_rawCagr) ? _rawCagr : Number(metrics.totalReturn ?? metrics.total_return_pct ?? 0);
      const _rawReturn = Number(metrics.totalReturn ?? metrics.total_return_pct ?? cagrVal);
      const totalReturnVal = isFinite(_rawReturn) ? _rawReturn : cagrVal;
      const maxDrawdown = Number(metrics.maxDrawdown ?? (metrics.max_drawdown_pct ?? 0));
      const winRate = Number(metrics.winRate ?? (metrics.win_rate_pct ?? 0));
      const profitFactor = Number(metrics.profitFactor ?? (metrics.profit_factor ?? 0));
      const totalTrades = Number(metrics.totalTrades ?? (metrics.total_trades ?? result.trades?.length ?? 0));
      const auditTag = result.sebi_algo_id || '';

      setTearsheetData({
        engine: json.execution_engine || result.engine || null,
        execution_engine: json.execution_engine || result.engine || null,
        evidence: json.evidence,
        strategy_name: strategyName,
        strategyName: strategyName,
        symbol,
        timeframe: timeframeDisplay,
        total_return_pct: totalReturnVal,
        cagr: `${cagrVal >= 0 ? '+' : ''}${cagrVal}%`,
        sharpe_ratio: sharpe,
        sortino_ratio: sortino,
        calmar_ratio: calmar,
        max_drawdown_pct: maxDrawdown,
        final_value: metrics.finalEquity ?? metrics.initialCapital ?? null,
        win_rate_pct: winRate,
        profit_factor: profitFactor,
        total_trades: totalTrades,
        sebi_algo_id: auditTag,
        metrics: {
          sharpeRatio: sharpe,
          sharpe_ratio: sharpe,
          sortinoRatio: sortino,
          sortino_ratio: sortino,
          sortino: sortino,
          calmarRatio: calmar,
          calmar_ratio: calmar,
          calmar: calmar,
          cagr: cagrVal,
          totalReturn: totalReturnVal,
          total_return_pct: totalReturnVal,
          maxDrawdown: maxDrawdown,
          max_drawdown_pct: maxDrawdown,
          winRate: winRate,
          win_rate_pct: winRate,
          totalTrades: totalTrades,
          total_trades: totalTrades,
          profitFactor: profitFactor,
          profit_factor: profitFactor,
          avgPnlPerLot: metrics.avgPnlPerLot ?? metrics.avg_pnl_per_lot,
          avg_pnl_per_lot: metrics.avgPnlPerLot ?? metrics.avg_pnl_per_lot,
          usSessionShare: metrics.usSessionShare ?? metrics.us_session_share,
          us_session_share: metrics.usSessionShare ?? metrics.us_session_share,
          totalPnl: metrics.totalPnl ?? metrics.total_pnl ?? metrics.net_profit,
          total_pnl: metrics.totalPnl ?? metrics.total_pnl ?? metrics.net_profit,
          initialCapital: metrics.initialCapital ?? 200000,
          sebiAlgoId: auditTag,
          ...result.investor_metrics,
          avg_trade_return_pct: result.quantstats_metrics?.avg_trade_return_pct ?? metrics.avg_trade_return_pct,
        },
        quantstats_metrics: result.quantstats_metrics || result.data?.quantstats_metrics || {
          sortino_ratio: sortino,
          calmar_ratio: calmar,
        },
        investor_metrics: result.investor_metrics || result.data?.investor_metrics || metrics,
        regime_warnings: result.regime_warnings || result.data?.regime_warnings || [],
        avg_trade_duration: result.investor_metrics?.avg_trade_duration || result.data?.investor_metrics?.avg_trade_duration || metrics.avg_trade_duration,
        equity_curve: result.equityCurve || [],
        equityCurve: result.equityCurve || [],
        drawdown_profile: result.drawdownCurve || [],
        drawdownCurve: result.drawdownCurve || [],
        underwater_curve: result.drawdownCurve || [],
        monteCarlo: result.monteCarlo,
        monte_carlo: result.monteCarlo,
        regimes: result.regimes,
        trade_logs: result.trades || [],
        trades: result.trades || [],
        trade_log: result.trade_log || [],
        benchmarks: json.benchmarks || result.benchmarks || null,
        candles: json.candles || json.data?.candles || result.candles || [],
        period: normPeriod,
        selectedPeriod: backtestPeriod,
      });

      // Definitively ensure tearsheet tab is active
      setRightPanelTab('tearsheet');
      setMobileActiveTab('artifact');
      setStudioViewMode('canvas');

      if (typeof window !== 'undefined') {
        setTimeout(() => {
          const el = document.getElementById('performance-analytics-section');
          if (el) {
            el.scrollIntoView({ behavior: 'smooth' });
          }
        }, 120);
      }

      trackBacktestExecution(strategyName, symbol, timeframeDisplay, 'HISTORICAL_BACKTEST');

      const isOptionsStrategy = isStrategyOptionsType(normalizedStrategy);

      const pnlPrefix = totalReturnVal >= 0 ? '+' : '';
      const returnFormatted = `${pnlPrefix}${typeof totalReturnVal === 'number' ? totalReturnVal.toFixed(1) : totalReturnVal}%`;
      const winRateFormatted = `${typeof winRate === 'number' ? winRate.toFixed(1) : winRate}%`;
      const ddFormatted = `${typeof maxDrawdown === 'number' ? Math.abs(maxDrawdown).toFixed(1) : maxDrawdown}%`;

      const completionMsg: ChatMessage = {
        id: `ai-exec-${Date.now()}`,
        role: 'assistant',
        content: `**Backtest Complete for ${strategyName}** (${symbol})

• **Net Return**: **${returnFormatted}**
• **Win Rate**: **${winRateFormatted}**
• **Max Drawdown**: **-${ddFormatted}**
• **Total Trades**: ${totalTrades} simulated

Open the **Tearsheet** tab to inspect the equity path, drawdown profile, and trade ledger, or switch to **Notes** to record your findings.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        hasSummaryCard: true,
        tabActions: [
          { label: 'View Tearsheet', tab: 'tearsheet' },
          { label: 'Edit in Nodes', tab: 'nodes' },
          ...(isOptionsStrategy ? [{ label: 'View Payoff', tab: 'payoff' as const }] : []),
        ],
      };
      setMessages((prev) => [...prev, completionMsg]);
      triggerHaptic('success');

      // Saving is explicit. A backtest never creates or replaces a revision
      // implicitly, and a late save cannot overwrite a newer editing session.
    } catch (err: any) {
      if (activeRunIdRef.current !== backtestRunId || activeSessionIdRef.current !== targetSessionId) {
        return;
      }
      console.error('[Confirm Strategy Error]:', err);
      triggerHaptic('error');
      setBacktestError(err instanceof Error ? err.message : 'Backtest execution failed.');
      const errMsg: ChatMessage = {
        id: `ai-err-${Date.now()}`,
        role: 'assistant',
        content: `Backtest Error: ${err.message}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      if (backtestLifecycleRunRef.current === backtestRunId) {
        backtestLifecycleRunRef.current = null;
        backtestAbortRef.current = null;
        setIsExecutingBacktest(false);
      }
      if (activeRunIdRef.current === backtestRunId) activeRunIdRef.current = '';
    }
  };

  const loadRevisionHistory = async () => {
    const revision = canonicalRevisionRef.current;
    if (!revision || !userRef.current?.id) {
      setDraftToast('Save a canonical revision before opening its history.');
      return;
    }
    setRevisionHistoryLoading(true);
    try {
      const response = await fetch(`/api/strategies/${encodeURIComponent(revision.strategy_id)}/revisions`, { cache: 'no-store' });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) throw new Error(data?.error || 'Revision history could not be loaded.');
      setRevisionHistory(data.revisions || []);
    } catch (error) {
      setDraftToast(error instanceof Error ? error.message : 'Revision history could not be loaded.');
    } finally {
      setRevisionHistoryLoading(false);
    }
  };

  const restoreRevision = async (revision: any) => {
    invalidateEditedStrategy();
    periodRunRef.current += 1;
    const targetRevision = ++strategyRevisionRef.current;
    const targetSessionId = activeSessionIdRef.current;
    isRecomputingRef.current = false;
    setIsRecomputing(false);
    try {
      const response = await fetch(`/api/strategies/${encodeURIComponent(revision.strategy_id)}/revisions/${revision.revision}`, { cache: 'no-store' });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.revision) throw new Error(data?.error || 'The exact revision could not be loaded.');
      const restored = data.revision;
      if (activeSessionIdRef.current !== targetSessionId || strategyRevisionRef.current !== targetRevision) return;
      if (restored.strategy_id !== revision.strategy_id || Number(restored.revision) !== Number(revision.revision) || !restored.ir_hash) throw new Error('Revision identity changed during restoration.');
      setStrategyConfig(restored.canonical_ir);
      setStrategyData(restored.canonical_ir);
      setCanonicalRevision({ strategy_id: restored.strategy_id, strategy_revision: restored.revision, ir_hash: restored.ir_hash });
      setBlueprintExecution(null);
      setTearsheetData(null);
      setBacktestError(null);
      setRevisionHistory([]);
      setDraftToast(`Restored canonical revision v${restored.revision}. Run a new backtest to create fresh evidence.`);
    } catch (error) {
      if (activeSessionIdRef.current === targetSessionId && strategyRevisionRef.current === targetRevision) setDraftToast(error instanceof Error ? error.message : 'Revision restoration failed.');
    }
  };

  const handleRunInstitutionalBacktest = (stratOverride?: any) => {
    setRightPanelTab('tearsheet');
    setAnalyticsTier('institutional');
    const stratToRun = stratOverride || strategyConfig || strategyData;
    if (stratToRun) {
      handleConfirmStrategy(stratToRun);
    }
    if (typeof window !== 'undefined') {
      setTimeout(() => {
        const el = document.getElementById('performance-analytics-section');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      }, 100);
    }
  };

  const handleSelectBlueprint = async (template: StrategyArchetypeMetadata) => {
    triggerHaptic('heavy');
    setDraftToast(`Loading "${template.name}" into Nodes...`);
    try {
      let t: any = template.resolved_strategy || null;
      if (!t) {
        try {
          const res = await fetch(`/api/strategies/templates?id=${encodeURIComponent(template.strategy_id)}`);
          const data = await res.json();
          if (!res.ok || !data.template) {
            throw new Error(data.error || 'The blueprint could not be loaded as canonical IR.');
          }
          t = data.template;
        } catch (err) {
          console.error('[Blueprint Load Error]:', err);
          setDraftToast(`Could not load "${template.name}". Please retry.`);
          setTimeout(() => setDraftToast(null), 6000);
          return;
        }
      }

      strategyRevisionRef.current += 1;
                                invalidateEditedStrategy();
      periodRunRef.current += 1;
      isRecomputingRef.current = false;
      setIsRecomputing(false);
      setStrategyConfig(t);
      setStrategyData(t);
      setUnsetRequiredFields(getUnsetFieldsFromStrategy(t));

      const isUs =
        template.market === 'us_equities' ||
        (t.market && typeof t.market === 'string' && t.market.includes('us')) ||
        ['NYSE', 'NASDAQ', 'ARCA', 'US_OPTIONS', 'CME', 'CBOT', 'NYMEX'].includes(String(t.market?.exchange || '').toUpperCase());
      const targetSym = t.symbol || t.market?.symbols?.[0] || (isUs ? 'SPY' : 'NIFTY50');
      setSelectedSymbol(targetSym);

      const assetClass = getStrategyAssetClass(template);
      const isOptions = assetClass === 'options' || isStrategyOptionsType(t);
      const isRebalance = isStrategyRebalanceType(t);

      if (isRebalance) setActiveMarket('etfs');
      else if (isUs) setActiveMarket('us_equities');
      else setActiveMarket('stocks');

      // Archetype loaded into node canvas; tearsheet awaits authentic user backtest compilation
      setTearsheetData(null);
      setStudioViewMode('canvas');
      setRightPanelTab('nodes');

      const proactiveMsg: ChatMessage = {
        id: `blueprint-${Date.now()}`,
        role: 'assistant',
        content: buildPlainEnglishStrategyMessage(t, { isTemplate: true }),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        tabActions: [
          { label: isRebalance ? 'View Portfolio Nodes' : 'View Nodes', tab: 'nodes' },
          { label: 'View Tearsheet', tab: 'tearsheet' },
          ...(isOptions ? [{ label: 'View Payoff', tab: 'payoff' as const }] : []),
        ],
        suggestedRefinements: isRebalance
          ? [
              'Run 10-Year Backtest',
              'Switch to Quarterly Cadence',
              'Tighten Corridor to ±3%',
              'Equal Weight (1/N)',
            ]
          : [
              'Run 1-Year Backtest',
              'Set Stop Loss to 20%',
              'Change Lot Size to 2',
              'Square-off at 15:00',
            ],
      };

      setMessages((prev) => [...prev, proactiveMsg]);
      setDraftToast(`"${template.name}" loaded in Nodes`);
      setTimeout(() => setDraftToast(null), 4000);
    } catch (e) {
      console.error('[Blueprint Selection Error]:', e);
    }
  };

  const handleLoadArchetypeTemplate = handleSelectBlueprint;

  const executeStrategyGeneration = async (promptText: string, attachment?: PromptInputAttachment | null) => {
    if (!promptText || promptText.trim().length < 3) return;
    const normalizedPrompt = promptText.trim();
    const maxPromptChars = tier === 'institutional' ? 8000 : tier === 'pro' ? 4000 : 2000;
    if (normalizedPrompt.length > maxPromptChars) {
      setDraftToast(`Prompt exceeds the ${maxPromptChars.toLocaleString()}-character limit for your plan.`);
      setTimeout(() => setDraftToast(null), 6000);
      return;
    }
    const retryKey = `${currentSessionId}:${normalizedPrompt}`;
    const attemptId = promptRetryAttemptsRef.current.get(retryKey) ||
      (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `attempt-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    promptRetryAttemptsRef.current.set(retryKey, attemptId);

    // Isolate this specific run to prevent cross-session / cross-chat boundary pollution
    const genRunId = `gen-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    generationRunAttemptsRef.current.set(genRunId, attemptId);
    activeGenerationAttemptRef.current = attemptId;
    activeRunIdRef.current = genRunId;
    invalidateBacktest();
    activeRunIdRef.current = genRunId;
    const targetSessionId = currentSessionId;

    // Add user message to conversation
    const userMsgId = `usr-${Date.now()}`;
    const userMsg: ChatMessage = {
      id: userMsgId,
      role: 'user',
      content: promptText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      attachment: attachment ? { type: 'image', base64: attachment.base64, name: attachment.name } : undefined,
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsGenerating(true);

    try {
      localStorage.removeItem('crucible_draft_prompt');
      localStorage.removeItem('crucible_pending_strategy_prompt');
    } catch {}

    try {
      const activeStrategy = strategyConfig || strategyData;

      // Cancel any previous pending request
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      abortControllerRef.current = new AbortController();

      const response = await fetch('/api/ai-builder', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-generation-attempt-id': attemptId,
          'x-guest-journey-id': readPendingGuestWorkspace()?.journeyId || getGuestJourneyId(),
          'x-prompt-intent': 'auto',
        },
        body: JSON.stringify({
          prompt: normalizedPrompt,
          messages: (() => {
            const withCurrentMessage = [...messages, userMsg];
            if (withCurrentMessage.length <= 24) return withCurrentMessage;
            const latestSpec = withCurrentMessage.findLast((message) => Boolean(message.synthesis_spec));
            const recent = withCurrentMessage.slice(-24);
            if (latestSpec && !recent.some((message) => message.id === latestSpec.id)) {
              return [latestSpec, ...recent.slice(1)];
            }
            return recent;
          })(),
          previousStrategy: activeStrategy,
          period: selectedPeriod,
          attachment: attachment ? { type: 'image', base64: attachment.base64, name: attachment.name } : undefined,
        }),
        signal: abortControllerRef.current.signal,
      });

      const rawText = await response.text();

      // Verify that this response still belongs to the active run and session
      if (activeRunIdRef.current !== genRunId || activeSessionIdRef.current !== targetSessionId) {
        console.log('[AI Generation Ignored]: session or run changed during generation');
        return;
      }

      let data;
      try {
        data = JSON.parse(rawText);
      } catch (e) {
        throw new Error('Invalid JSON response from AI Builder API');
      }

      if (!response.ok) {
        const error = new Error(data?.error || data?.message || `API error (${response.status})`) as Error & {
          code?: string; guestCapReached?: boolean;
        };
        error.code = data?.code;
        error.guestCapReached = data?.code === 'guest_cap_reached' || data?.guestCapReached === true;
        throw error;
      }

      if (data?.is_qna) {
        // Analytical/Educational Q&A Response — preserve active strategy on canvas & attach clickable action pills
        const qnaMsg: ChatMessage = {
          id: `qna-${Date.now()}`,
          role: 'assistant',
          content: data.explanation || data.answer || "Here is the quantitative analysis for your query.",
          explanation: data.explanation || data.answer,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          hasSummaryCard: false,
          isQnA: true,
          suggestedRefinements: data.suggested_refinements || [],
          disclaimer: typeof data.disclaimer === 'string' ? data.disclaimer : undefined,
          suggestedAction: data.suggested_action && typeof data.suggested_action.label === 'string' && typeof data.suggested_action.promptToGenerate === 'string'
            ? { label: data.suggested_action.label, promptToGenerate: data.suggested_action.promptToGenerate }
            : undefined,
        };
        setMessages((prev) => [...prev, qnaMsg]);
        return;
      }

      if (data?.needs_clarification) {
        // Prompt was too vague or unrecognized — show clarification message, no strategy rendered
        const clarifyMsg: ChatMessage = {
          id: `clarify-${Date.now()}`,
          role: 'assistant',
          content: data.explanation || data.message || "I couldn't identify a valid strategy from that prompt. Could you be more specific?",
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, clarifyMsg]);
        return;
      }

      if (data) {
        const spec = data.synthesis_spec || data.synthesisSpec || null;
        let safeStrategy = spec?.resolved_strategy || data.data || data.strategy || null;
        if (!safeStrategy && !spec) {
          throw new Error(data.error || data.message || 'No strategy generated from the engine.');
        }
        if (typeof safeStrategy === 'string') {
          try {
            safeStrategy = JSON.parse(safeStrategy);
          } catch (e) {}
        }
        safeStrategy = safeStrategy || {};

        const strategyName = safeStrategy.strategyName || safeStrategy.strategy_name || safeStrategy.meta?.name || 'AI Quantitative Strategy';
        const symbol = safeStrategy.symbol || safeStrategy.market?.symbols?.[0] || 'NIFTY50';
        // Extract display string WITHOUT overwriting the full timeframe object in the strategy
        const timeframeStr = safeStrategy.timeframe?.candle_interval || (typeof safeStrategy.timeframe === 'string' ? safeStrategy.timeframe : null) || '15m';
        const explanation = data.explanation || spec?.plain_english_summary || safeStrategy.description || 'Compiled strategy specification and prepared execution parameters.';

        // Preserve safeStrategy.timeframe as the full object — do NOT replace it with a string.
        const normalizedStrategy = {
          ...safeStrategy,
          strategyName,
          strategy_name: strategyName,
          symbol,
          timeframeDisplay: timeframeStr, // display string only; safeStrategy.timeframe object is kept via spread
        };

        strategyRevisionRef.current += 1;
                                invalidateEditedStrategy();
        periodRunRef.current += 1;
        isRecomputingRef.current = false;
        setIsRecomputing(false);
        setTearsheetData(null);
        setStrategyConfig(normalizedStrategy);
        setStrategyData(normalizedStrategy);
        setSelectedSymbol(symbol);
        const isUs = isUsMarketSymbol(symbol);
        setActiveMarket(isUs ? 'us_equities' : 'stocks');

        // Compliance: track which required fields are unset based on normalizedStrategy ground truth
        const strategyUnset = getUnsetFieldsFromStrategy(normalizedStrategy);
        setUnsetRequiredFields(strategyUnset);
        const mergedUnset = strategyUnset;

        // Ambiguity & required parameters clarification
        const ambiguities: any[] = data.ambiguities_detected || data.assumptions_and_clarifications || [];
        const suggestedPills: string[] = Array.isArray(data.suggested_refinements)
          ? data.suggested_refinements.filter((pill: unknown): pill is string => typeof pill === 'string' && pill.trim().length > 0)
          : [];
        const isOptions = isStrategyOptionsType(normalizedStrategy);

        if (mergedUnset.includes('risk_management.stop_loss')) {
          if (isOptions) {
            suggestedPills.push('Set 25% Stop Loss', 'Set 30% Stop Loss', 'Set 30 pts Stop Loss', 'Hold till 15:15 (No SL)');
          } else {
            suggestedPills.push('Set 1.0% Stop Loss', 'Set 1.5% Stop Loss', 'Set 2.0% Stop Loss', 'Trailing SL 1.5 ATR');
          }
        }

        const serverExplanation = data.explanation || spec?.plain_english_summary;
        let messageText = (serverExplanation && typeof serverExplanation === 'string' && serverExplanation.trim().length > 15)
          ? serverExplanation.trim()
          : buildPlainEnglishStrategyMessage(normalizedStrategy, { userPrompt: promptText });

        if (mergedUnset.includes('risk_management.stop_loss') && !messageText.includes('Stop Loss Not Specified') && !messageText.includes('Stop Loss Needed')) {
          messageText += `\n\n---\n**Stop Loss Not Specified**: Set a Stop Loss below or in the Nodes tab to protect against unexpected volatility.`;
        } else if (mergedUnset.length > 0 && !messageText.includes('Parameters Needed')) {
          const questionsText = ambiguities.slice(0, 3)
            .map((a: any, i: number) => `• ${a.question || a}${a.suggestion ? ` *(${a.suggestion})*` : ''}`)
            .join('\n');
          messageText += `\n\n---\n*Parameters Needed*:\n${questionsText}\n\nYou can refine parameters directly in chat or switch to the **Nodes** tab.`;
        }

        // Add Assistant reply in chat thread with tab navigation actions
        const aiMsg: ChatMessage = {
          id: `ai-${Date.now()}`,
          role: 'assistant',
          content: messageText,
          explanation: messageText,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          hasSummaryCard: true,
          synthesis_spec: spec,
          tabActions: [
            { label: 'View Nodes', tab: 'nodes' },
            { label: 'View Tearsheet', tab: 'tearsheet' },
            ...(isOptions ? [{ label: 'View Payoff', tab: 'payoff' as const }] : []),
          ],
          suggestedRefinements: suggestedPills.length > 0
            ? Array.from(new Map(suggestedPills.map((pill) => [pill.trim().toLowerCase(), pill.trim()])).values())
            : undefined,
        };

        promptRetryAttemptsRef.current.delete(retryKey);
        setMessages((prev) => [...prev, aiMsg]);
        if (!userRef.current) {
          try {
            const count = Number(sessionStorage.getItem('crucible_guest_prompt_count') || '0');
            sessionStorage.setItem('crucible_guest_prompt_count', String(Math.min(3, count + 1)));
          } catch {}
          void trackGuestFunnel('guest_prompt_succeeded', {
            archetype: normalizedStrategy.meta?.archetype,
          });
        }
        setMobileActiveTab('artifact');

        // Automatically trigger backtest simulation if all required parameters are resolved
        if (strategyUnset.length === 0) {
          await handleConfirmStrategy(normalizedStrategy);
        }
      }
    } catch (err: any) {
      // Silently ignore AbortError - this is expected when component unmounts or new request starts
      if (err.name === 'AbortError') {
        return;
      }
      if (activeRunIdRef.current !== genRunId || activeSessionIdRef.current !== targetSessionId) {
        return;
      }
      console.error('[AI Generation Error]:', err);
      try {
        localStorage.setItem('crucible_draft_prompt', promptText);
      } catch {}
      if (err.guestCapReached && !userRef.current) {
        setPendingPrompt(promptText);
        setPendingAuthAction('generate');
        stashPendingAuthAction({
          action: 'generate',
          operationId: `generate:${attemptId}`,
          prompt: promptText,
          attachment,
          destination: '/builder',
        });
        setAuthModalMode('signup');
        safeOpenModal(setIsAuthModalOpen);
      }
      const errMsg: ChatMessage = {
        id: `err-${Date.now()}`,
        role: 'assistant',
        content: `Error synthesizing strategy: ${err.message || 'Unknown compiler error'}. You can tap Retry or rephrase in chat.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        failedPrompt: promptText,
        canRetry: true,
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      generationRunAttemptsRef.current.delete(genRunId);
      if (activeGenerationAttemptRef.current === attemptId) activeGenerationAttemptRef.current = null;
      setIsGenerating(false);
      abortControllerRef.current = null;
    }
  };

  const handlePeriodChange = async (period: '3mo' | '1y' | '3y' | '5y' | '10y') => {
    if (isRecomputingRef.current) return;
    const activeStrategy = strategyConfig || strategyData;
    if (!activeStrategy) {
      setDraftToast('Compile or select a strategy before changing the backtest period.');
      return;
    }
    if (period !== selectedPeriod && periodStrategyRevisionRef.current !== strategyRevisionRef.current) {
      setDraftToast('The strategy changed. Run a new backtest before switching its period.');
      return;
    }

    if (!userRef.current?.id) {
      setAuthModalMode('signin');
      setIsAuthModalOpen(true);
      return;
    }
    isRecomputingRef.current = true;
    const previousPeriod = selectedPeriod;
    const run = ++periodRunRef.current;
    const targetSessionId = activeSessionIdRef.current;
    const targetRevision = strategyRevisionRef.current;
    const isCurrent = () =>
      periodRunRef.current === run &&
      activeSessionIdRef.current === targetSessionId &&
      strategyRevisionRef.current === targetRevision;

    setSelectedPeriod(period);
    setLastRecomputeStatus(null);
    setIsRecomputing(true);

    try {
      const normPeriod = period === '3mo' ? '3M' : (period === '3y' ? '3Y' : (period === '5y' ? '5Y' : (period === '10y' ? '10Y' : '1Y')));

      const preflight = await fetchExecutionPreflight(activeStrategy, canonicalRevisionRef.current, undefined, period, usSnapshotId);
      if (!isCurrent()) return;
      if (preflight.BACKTEST.status !== 'SUPPORTED') throw new Error(preflight.BACKTEST.issues.map(issue => `${issue.path}: ${issue.message}`).join(' ') || 'This strategy is not supported for backtesting.');
      invalidateBacktest();
      setTearsheetData(null);
      const controller = new AbortController();
      backtestAbortRef.current = controller;
      const isOptionsIR = String(activeStrategy?.market?.asset_class || '').toUpperCase() === 'OPTIONS';
      const json = isOptionsIR
        ? await runStudioOptionsBacktest({
            strategyIR: activeStrategy,
            period: normPeriod,
            signal: controller.signal,
          })
        : isUsLeanStrategy ? await runUsLeanBacktest({
        strategyIR: activeStrategy,
        snapshotId: usSnapshotId,
        period: normPeriod,
        revision: canonicalRevisionRef.current,
        signal: controller.signal,
      }) : await runAsyncBacktest({
        strategyIR: activeStrategy,
        period: normPeriod,
        revision: canonicalRevisionRef.current,
        signal: controller.signal,
        onStatus: evidence => { if (isCurrent()) setActiveBacktest(evidence); },
      });
      if (!isCurrent()) return;

      const recomputeData = json.data || json.strategy;
      if (!recomputeData || typeof recomputeData !== 'object') {
        throw new Error('The backtest service returned no result for this period.');
      }
      if (recomputeData) {
        const rawTrades = recomputeData.trades || recomputeData.trade_logs || [];
        const formattedTrades = rawTrades.map((t: any, idx: number) => ({
          ...t,
          id: String(t.id || `TRD-${idx + 1}`),
          symbol: String(t.symbol || t.contract || ''),
          contract: String(t.contract || t.symbol || ''),
          type: (t.type || t.side || 'LONG') as 'LONG' | 'SHORT',
          entryDate: String(t.entryDate || t.entry_date || ''),
          entryTime: String(t.entryTime || t.entry_time || t.entryDate || ''),
          entry_time: String(t.entry_time || t.entryTime || t.entryDate || ''),
          exitDate: String(t.exitDate || t.exit_date || ''),
          exitTime: String(t.exitTime || t.exit_time || t.exitDate || ''),
          exit_time: String(t.exit_time || t.exitTime || t.exitDate || ''),
          entryPrice: Number(t.entryPrice ?? t.entry_price ?? t.price ?? 0),
          exitPrice: Number(t.exitPrice ?? t.exit_price ?? 0),
          qty: Number(t.qty ?? t.quantity ?? 1),
          pnl: Number(t.pnl ?? 0),
          returnPct: Number(t.returnPct ?? t.pnl_pct ?? 0),
          exitReason: String(t.exitReason || t.exit_reason || 'SQUARE_OFF'),
          exit_reason: String(t.exit_reason || t.exitReason || 'SQUARE_OFF'),
        }));

        const metrics = recomputeData.metrics || {};
        const rawTotalReturn = metrics.totalReturn !== undefined ? metrics.totalReturn : (metrics.total_return_pct !== undefined ? metrics.total_return_pct : recomputeData.total_return_pct);
        const totalReturnVal = Number(isFinite(rawTotalReturn) ? rawTotalReturn : 0);
        const rawCagr = metrics.cagr !== undefined ? metrics.cagr : (metrics.annualized_return !== undefined ? metrics.annualized_return : totalReturnVal);
        const cagrVal = Number(isFinite(rawCagr) ? rawCagr : totalReturnVal);
        const sharpeVal = Number(metrics.sharpeRatio !== undefined ? metrics.sharpeRatio : (metrics.sharpe_ratio ?? 0));
        const sortinoVal = Number(metrics.sortinoRatio !== undefined ? metrics.sortinoRatio : (metrics.sortino_ratio ?? metrics.sortino ?? 0));
        const calmarVal = Number(metrics.calmarRatio !== undefined ? metrics.calmarRatio : (metrics.calmar_ratio ?? metrics.calmar ?? 0));
        const maxDdVal = Number(metrics.maxDrawdown !== undefined ? metrics.maxDrawdown : (metrics.max_drawdown_pct ?? 0));
        const winRateVal = Number(metrics.winRate !== undefined ? metrics.winRate : (metrics.win_rate_pct ?? 0));
        const profitFactorVal = Number(metrics.profitFactor !== undefined ? metrics.profitFactor : (metrics.profit_factor ?? 0));
        const totalTradesVal = Number(metrics.totalTrades !== undefined ? metrics.totalTrades : (metrics.total_trades ?? formattedTrades.length));
        const auditTag = recomputeData.sebi_algo_id || recomputeData.audit_tag || '';

        const normalizedEquityCurve = (recomputeData.equityCurve || recomputeData.equity_curve || []).map((e: any) => ({
          date: e.date || e.time || '2026-01-01',
          time: e.date || e.time || '2026-01-01',
          equity: Number(e.equity ?? e.value ?? 100000),
          value: Number(e.equity ?? e.value ?? 100000),
          nifty50: e.nifty50,
          nifty500: e.nifty500,
          benchmark: e.benchmark,
          benchmarkLabel: e.benchmarkLabel,
        }));

        const normalizedDrawdownCurve = (recomputeData.drawdownCurve || recomputeData.drawdown_profile || []).map((d: any) => ({
          date: d.date || d.time || '2026-01-01',
          time: d.date || d.time || '2026-01-01',
          drawdown: Number(d.drawdown ?? d.drawdown_pct ?? 0),
          drawdown_pct: Number(d.drawdown ?? d.drawdown_pct ?? 0),
          value: Number(d.drawdown ?? d.drawdown_pct ?? 0),
        }));

        const monteCarlo = recomputeData.monteCarlo || recomputeData.monte_carlo || null;
        const regimes = recomputeData.regimes || recomputeData.regime_data || null;

        // Synchronize state into Single Source of Truth
        if (!isCurrent()) return;
        setLastRecomputeStatus(`Backtest recalculation complete for ${normPeriod}.`);
        setTearsheetData((prev: any) => ({
          ...prev,
          execution_engine: json.execution_engine || recomputeData.engine,
          evidence: json.evidence,
          strategy_name: recomputeData.strategyName || prev?.strategy_name,
          symbol: recomputeData.symbol || prev?.symbol,
          timeframe: recomputeData.timeframe || prev?.timeframe,
          total_return_pct: totalReturnVal,
          cagr: `${cagrVal >= 0 ? '+' : ''}${cagrVal}%`,
          sharpe_ratio: sharpeVal,
          sortino_ratio: sortinoVal,
          calmar_ratio: calmarVal,
          max_drawdown_pct: maxDdVal,
          final_value: metrics.finalEquity ?? prev?.final_value ?? null,
          win_rate_pct: winRateVal,
          profit_factor: profitFactorVal,
          total_trades: totalTradesVal,
          sebi_algo_id: auditTag,
          metrics: {
            ...prev?.metrics,
            totalReturn: totalReturnVal,
            total_return_pct: totalReturnVal,
            cagr: cagrVal,
            sharpeRatio: sharpeVal,
            sharpe_ratio: sharpeVal,
            sortinoRatio: sortinoVal,
            sortino_ratio: sortinoVal,
            sortino: sortinoVal,
            calmarRatio: calmarVal,
            calmar_ratio: calmarVal,
            calmar: calmarVal,
            maxDrawdown: maxDdVal,
            max_drawdown_pct: maxDdVal,
            winRate: winRateVal,
            win_rate_pct: winRateVal,
            totalTrades: totalTradesVal,
            total_trades: totalTradesVal,
            profitFactor: profitFactorVal,
            profit_factor: profitFactorVal,
            avgPnlPerLot: metrics.avgPnlPerLot ?? metrics.avg_pnl_per_lot,
            avg_pnl_per_lot: metrics.avgPnlPerLot ?? metrics.avg_pnl_per_lot,
            usSessionShare: metrics.usSessionShare ?? metrics.us_session_share,
            us_session_share: metrics.usSessionShare ?? metrics.us_session_share,
            totalPnl: metrics.totalPnl ?? metrics.total_pnl ?? metrics.net_profit,
            total_pnl: metrics.totalPnl ?? metrics.total_pnl ?? metrics.net_profit,
            fundingCarry: metrics.fundingCarry ?? metrics.funding_carry,
            funding_carry: metrics.fundingCarry ?? metrics.funding_carry,
            liquidationBuffer: metrics.liquidationBuffer ?? metrics.liquidation_buffer,
            liquidation_buffer: metrics.liquidationBuffer ?? metrics.liquidation_buffer,
            initialCapital: metrics.initialCapital ?? prev?.metrics?.initialCapital ?? 200000,
            sebiAlgoId: auditTag,
            ...recomputeData.investor_metrics,
            avg_trade_return_pct: recomputeData.quantstats_metrics?.avg_trade_return_pct ?? metrics.avg_trade_return_pct,
          },
          quantstats_metrics: recomputeData.quantstats_metrics || recomputeData.data?.quantstats_metrics || {
            ...prev?.quantstats_metrics,
            sortino_ratio: sortinoVal,
            calmar_ratio: calmarVal,
          },
          investor_metrics: recomputeData.investor_metrics || recomputeData.data?.investor_metrics || prev?.investor_metrics,
          regime_warnings: recomputeData.regime_warnings || recomputeData.data?.regime_warnings || prev?.regime_warnings || [],
          avg_trade_duration: recomputeData.investor_metrics?.avg_trade_duration || recomputeData.data?.investor_metrics?.avg_trade_duration || prev?.avg_trade_duration,
          equity_curve: normalizedEquityCurve,
          equityCurve: normalizedEquityCurve,
          drawdown_profile: normalizedDrawdownCurve,
          drawdownCurve: normalizedDrawdownCurve,
          underwater_curve: normalizedDrawdownCurve,
          monteCarlo: monteCarlo || prev?.monteCarlo,
          monte_carlo: monteCarlo || prev?.monte_carlo,
          regimes: regimes || prev?.regimes,
          trade_logs: formattedTrades,
          trades: formattedTrades,
          trade_log: recomputeData.trade_log || [],
          benchmarks: json.benchmarks || recomputeData.benchmarks || prev?.benchmarks || null,
          candles: json.candles || recomputeData.candles || prev?.candles || [],
          period: normPeriod,
          selectedPeriod: period,
        }));
      }
    } catch (err: any) {
      if (!isCurrent()) return;
      console.error('Failed to recompute backtest:', err);
      setSelectedPeriod(previousPeriod);
      const message = err?.message || 'Backtest recompute failed. Please try again.';
      setLastRecomputeStatus(`Backtest recalculation failed for ${period.toUpperCase()}: ${message}`);
      setDraftToast(`Backtest recalculation failed for ${period.toUpperCase()}: ${message}`);
      setMessages((prev) => [...prev, {
        id: `period-error-${Date.now()}`,
        role: 'assistant',
        content: `Period recompute failed: ${message}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      }]);
      setTimeout(() => setDraftToast(null), 6000);
    } finally {
      if (periodRunRef.current === run) {
        isRecomputingRef.current = false;
        setIsRecomputing(false);
      }
    }
  };



  const handleCancelBacktest = async () => {
    const task = activeBacktestRef.current;
    const targetSessionId = activeSessionIdRef.current;
    const targetRunId = activeRunIdRef.current;
    if (!task || isCancellingBacktest) return;
    setIsCancellingBacktest(true);
    try {
      await cancelBacktestTask(task.task_id);
      if (activeSessionIdRef.current !== targetSessionId || activeRunIdRef.current !== targetRunId || activeBacktestRef.current?.task_id !== task.task_id) return;
      invalidateBacktest(false, true);
      setActiveBacktest({ ...task, status: 'CANCELLED' });
      setIsExecutingBacktest(false);
      setDraftToast('Backtest task cancelled by the execution worker.');
    } catch (error) {
      if (activeSessionIdRef.current === targetSessionId && activeRunIdRef.current === targetRunId) setBacktestError(error instanceof Error ? error.message : 'The durable task could not be cancelled.');
    } finally {
      setIsCancellingBacktest(false);
    }
  };

  const handleStopGeneration = () => {
    releaseActiveGeneration('cancelled');
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    activeRunIdRef.current = '';
    backtestLifecycleRunRef.current = null;
    invalidateBacktest();

    setIsGenerating(false);
    setDraftToast('Generation stopped');
    setTimeout(() => setDraftToast(null), 2500);
    setMessages((prev) => [
      ...prev,
      {
        id: `stop-${Date.now()}`,
        role: 'assistant',
        content: 'Generation stopped by user. Your active strategy parameters were preserved.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  const handleSubmitPrompt = async (promptText: string, attachment?: PromptInputAttachment | null) => {
    if (!promptText || promptText.trim().length < 3) return;
    const maxPromptChars = tier === 'institutional' ? 8000 : tier === 'pro' ? 4000 : 2000;
    if (promptText.trim().length > maxPromptChars) {
      setDraftToast(`Prompt exceeds the ${maxPromptChars.toLocaleString()}-character limit for your plan.`);
      setTimeout(() => setDraftToast(null), 6000);
      return;
    }

    // Direct Handling for Portfolio Rebalancer
    if (studioObjective === 'invest') {
      const lower = promptText.toLowerCase();

      // Check for Tax-Loss Harvesting intent (require explicit tax-loss / harvesting keywords, never bare "loss" which matches "stop loss")
      const isQuestion = /[?]|^(what|why|how|when|where|which|can|could|should|would|does|do|is|are|explain|tell me)\b/i.test(lower.trim());
      const isTaxLossCommand = /\b(tax[-\s]*loss|tax[-\s]*harvest|harvesting\s*(?:losses|tax)|stcg\s*harvest|loss\s*harvest)\b/i.test(lower);
      const isImperativeTaxCommand = /^(enable|activate|turn on|open|start|run|execute|apply|prepare|generate|harvest|rebalance)\b/i.test(lower.trim());
      if (isTaxLossCommand && isImperativeTaxCommand && !isQuestion) {
        triggerHaptic('selection');
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('crucible-toggle-tlh', {
              detail: { enable: true },
            })
          );
        }
        const userMsg: ChatMessage = {
          id: `msg-${Date.now()}`,
          role: 'user',
          content: promptText,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        const assistantMsg: ChatMessage = {
          id: `msg-${Date.now() + 1}`,
          role: 'assistant',
          content: 'Tax-loss harvesting analysis was enabled in the Investing Studio. Review any computed lots, tax assumptions, and proposed rebalance before authorizing execution. No tax savings have been calculated here and no orders have been created or submitted.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, userMsg, assistantMsg]);
        return;
      }
    }

    // Preserve draft to localStorage unconditionally so work is never lost
    try {
      localStorage.setItem('crucible_draft_prompt', promptText);
      localStorage.setItem('crucible_pending_strategy_prompt', promptText);
      localStorage.setItem('crucible_pending_strategy_title', promptText.slice(0, 45) + (promptText.length > 45 ? '...' : ''));
      localStorage.setItem('crucible_auth_return_url', `/builder?prompt=${encodeURIComponent(promptText)}&autogenerate=true`);
      if (typeof document !== 'undefined') {
        document.cookie = `crucible_auth_redirect=${encodeURIComponent(`/builder?prompt=${encodeURIComponent(promptText)}&autogenerate=true`)}; path=/; max-age=3600`;
      }
    } catch {}

    // Mounted verified provider state is the only browser auth source.
    const authenticatedUser = user;

    // The server charges only a validated strategy outcome using x-generation-attempt-id.
    // Q&A, clarification, failures, cancellation, and retries never pre-consume quota.
    const currentGuestCount = typeof window !== 'undefined'
      ? Number(sessionStorage.getItem('crucible_guest_prompt_count') || '0')
      : 0;
    if (!authenticatedUser && currentGuestCount >= 3) {
      setPendingPrompt(promptText);
      setPendingAuthAction('generate');
      stashPendingAuthAction({
        action: 'generate',
        operationId: `generate:${Date.now()}-${Math.random().toString(36).slice(2)}`,
        prompt: promptText,
        attachment,
        destination: '/builder',
      });
      setAuthModalMode('signup');
      setIsAuthModalOpen(true);
      return { authRequired: true };
    }

    await executeStrategyGeneration(promptText, attachment);
  };

  const handleResetThread = () => {
    invalidateEditedStrategy();
    periodRunRef.current += 1;
    strategyRevisionRef.current += 1;
    isRecomputingRef.current = false;
    setIsRecomputing(false);
    releaseActiveGeneration('cancelled');
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    activeRunIdRef.current = '';
    const newSessionId = `sess-${Date.now()}`;
    activeSessionIdRef.current = newSessionId;
    setCurrentSessionId(newSessionId);
    setActiveMarket('stocks');
    setSelectedSymbol('NIFTY50');
    setStrategyConfig(null);
    setStrategyData(null);
    setGeneratedCode('');
    setTearsheetData(null);
    setStudioObjective('invest');
    setSelectedPeriod('3mo');
    setUnsetRequiredFields([]);
    setIsExecutingBacktest(false);
    setIsGenerating(false);
    setStudioViewMode('chat');
    try {
      localStorage.setItem('crucible_selected_session_id', newSessionId);
      window.dispatchEvent(new CustomEvent('crucible-session-changed', { detail: { id: newSessionId } }));
      localStorage.setItem('crucible_studio_view_mode', 'chat');
      localStorage.removeItem('crucible_draft_prompt');
      localStorage.removeItem('crucible_pending_strategy_prompt');
      localStorage.removeItem('quantpulse_draft_prompt');
      sessionStorage.removeItem('crucible_builder_active_state_v3');
      localStorage.removeItem('crucible_builder_active_state_v3');
      sessionStorage.removeItem('crucible_builder_active_state_v2');
      localStorage.removeItem('crucible_builder_active_state_v2');
    } catch {}
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('clear-crucible-prompt'));
    }
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        content: 'New strategy workspace started. Describe your cash equity or ETF entry, exit, and risk rules below.',
        timestamp: 'Just now',
        hasSummaryCard: true,
      },
    ]);
    setDraftToast('New strategy workspace started');
    setTimeout(() => setDraftToast(null), 3500);
  };

  // Listen for strategy selection or new session events from unified AppSidebar
  // Store handlers in refs to avoid stale closures while keeping stable event listener registration
  const handleSelectSessionRef = useRef(handleSelectSession);
  const handleResetThreadRef = useRef(handleResetThread);

  useEffect(() => {
    handleSelectSessionRef.current = handleSelectSession;
  }, [handleSelectSession]);

  useEffect(() => {
    handleResetThreadRef.current = handleResetThread;
  }, [handleResetThread]);

  useEffect(() => {
    const handleSelectStrategyEvent = (e: any) => {
      if (e.detail) {
        handleSelectSessionRef.current(e.detail);
        setMobileActiveTab('artifact');
      }
    };
    const handleNewStrategyEvent = () => {
      handleResetThreadRef.current();
      setStudioObjective('trade');
      setMobileActiveTab('artifact');
    };
    window.addEventListener('crucible-select-strategy', handleSelectStrategyEvent);
    window.addEventListener('crucible-new-strategy', handleNewStrategyEvent);
    return () => {
      window.removeEventListener('crucible-select-strategy', handleSelectStrategyEvent);
      window.removeEventListener('crucible-new-strategy', handleNewStrategyEvent);
    };
  }, []);

  const handleViewInChart = () => {
    const rawSym = tearsheetData?.symbol || strategyConfig?.symbol || (marketRegime === 'US' ? 'US:SPY' : 'NSE:NIFTY');
    const upperRaw = String(rawSym || '').toUpperCase();
    const isUs = isUsMarketSymbol(rawSym) || upperRaw.startsWith('US:') || upperRaw.startsWith('NASDAQ:') || upperRaw.startsWith('NYSE:');
    let sym = rawSym;
    if (isUs && !upperRaw.startsWith('US:')) {
      sym = `US:${rawSym.replace(/^(NASDAQ:|NYSE:)/i, '')}`;
    }

    const stratName = strategyConfig?.strategy_name || tearsheetData?.strategy_name || 'Furnace Strategy';
    const rawTrades = tearsheetData?.trades || tearsheetData?.trade_logs || tearsheetData?.trade_log || [];
    const stratTf = tearsheetData?.timeframe || strategyConfig?.timeframeDisplay || (typeof strategyConfig?.timeframe === 'string' ? strategyConfig?.timeframe : '15m');

    const payload: any = {
      strategy_name: stratName,
      symbol: sym,
      total_return_pct: tearsheetData?.metrics?.total_return_pct ?? tearsheetData?.total_return_pct ?? 0,
      win_rate_pct: tearsheetData?.metrics?.win_rate_pct ?? tearsheetData?.win_rate_pct ?? 0,
      max_drawdown_pct: tearsheetData?.metrics?.max_drawdown_pct ?? tearsheetData?.max_drawdown_pct ?? 0,
      sharpe_ratio: tearsheetData?.metrics?.sharpe_ratio ?? tearsheetData?.sharpe_ratio ?? 0,
      sortino_ratio: tearsheetData?.metrics?.sortino_ratio ?? tearsheetData?.sortino_ratio ?? 0,
      profit_factor: tearsheetData?.metrics?.profit_factor ?? tearsheetData?.profit_factor ?? 0,
      total_trades: tearsheetData?.metrics?.total_trades ?? rawTrades.length,
      avg_trade_duration: tearsheetData?.avg_trade_duration || '—',
      equity_curve: tearsheetData?.equity_curve || [],
      trade_log: rawTrades,
      trades: rawTrades,
      metrics: tearsheetData?.metrics,
    };

    const fullStrategy: StrategyJSON = {
      strategy_name: stratName,
      symbol: sym,
      timeframe: stratTf,
      indicators: currentStrategy?.indicators || [],
      entry_rules: currentStrategy?.entry_rules || 'EMA Crossover',
      exit_rules: currentStrategy?.exit_rules || 'EMA Crossunder / Target',
      stop_loss_pct: currentStrategy?.stop_loss_pct || 1.0,
      target_pct: currentStrategy?.target_pct || 2.5,
      pinescript_code: generatedCode || strategyConfig?.pinescript_code || currentStrategy?.pinescript_code || '',
      python_code: generatedCode || currentStrategy?.python_code || '',
      description: strategyConfig?.description || currentStrategy?.description || '',
    };

    setBacktestResults(payload);
    setCurrentStrategy(fullStrategy);

    const candlesToPass = tearsheetData?.candles || tearsheetData?.realCandles || [];

    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem('crucible_chart_strategy', JSON.stringify({
          strategy: fullStrategy,
          backtestResults: payload,
          candles: candlesToPass,
          timestamp: Date.now(),
        }));
      } catch {}
    }

    router.push(`/chart?symbol=${encodeURIComponent(sym)}&inspect=1`);
  };

  const isChatEmpty = !messages.some((m) => m.role === 'user') && !strategyConfig && !tearsheetData;

  const renderChatContent = () => (
    <div className="flex flex-col h-full min-h-0 bg-[var(--qp-surface)]">
      {/* Strategy Assistant Header */}
      <div className="px-3.5 py-2 border-b border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-1.5 h-1.5 rounded-full bg-[#ff6a00] shrink-0" />
          <span className="text-[11px] font-semibold tracking-tight text-[var(--qp-text)] truncate">
            Strategy Assistant
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowPromptGuide((prev) => !prev)}
            aria-expanded={showPromptGuide}
            title="Prompt syntax guide"
            aria-label="Prompt syntax guide"
            className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              showPromptGuide
                ? 'bg-[#ff6a00]/15 text-[#ff6a00]'
                : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsAssistantOpen(false)}
            title="Close Strategy Assistant"
            aria-label="Close Strategy Assistant"
            className="hidden md:inline-flex w-7 h-7 rounded-md items-center justify-center text-[var(--qp-text-dim)] transition-colors hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {showPromptGuide && (
        <div className="px-3.5 py-2 border-b border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] text-[11px] text-[var(--qp-text-muted)] shrink-0">
          <span>
            {studioObjective === 'invest' ? (
              <>
                Include: <strong className="text-[var(--qp-text)]">Assets &amp; weights</strong> +{' '}
                <strong className="text-[var(--qp-text)]">Cadence</strong> +{' '}
                <strong className="text-[var(--qp-text)]">Drift band</strong>
              </>
            ) : (
              <>
                Include: <strong className="text-[var(--qp-text)]">Symbol</strong> +{' '}
                <strong className="text-[var(--qp-text)]">Entry trigger</strong> +{' '}
                <strong className="text-[var(--qp-text)]">Stop loss %</strong> +{' '}
                <strong className="text-[var(--qp-text)]">Timeframe</strong>
              </>
            )}
          </span>
        </div>
      )}

      {/* Scrollable Strategy Assistant Thread */}
      <div
        ref={chatContainerRef}
        role="log"
        aria-label="Strategy draft log"
        aria-live="polite"
        aria-relevant="additions"
        className="flex-1 overflow-y-auto space-y-3 p-3 custom-scrollbar text-xs font-sans overscroll-contain flex flex-col"
      >
        {isChatEmpty ? (
          <div className="flex-1 flex flex-col items-center justify-center px-6 py-8 animate-fadeIn">
            <div className="w-full max-w-sm space-y-6">
              <div className="text-center space-y-2.5">
                <div className="flex justify-center">
                  <FurnaceIcon className="w-8 h-8 text-[#ff6a00]" />
                </div>
                <h3 className="text-base font-semibold tracking-tight text-[var(--qp-text)] font-sans">
                  {studioObjective === 'invest' ? 'Describe your portfolio rules' : 'Describe your equity setup'}
                </h3>
                <p className="text-xs leading-relaxed text-[var(--qp-text-muted)]">
                  {studioObjective === 'invest'
                    ? 'Describe your target weights, schedule, or trigger to build a rule.'
                    : 'Describe your entry trigger, stop loss, and timeframe to build a setup.'}
                </p>
                <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] p-1 text-[11px]" aria-label="Assistant strategy type">
                  <button
                    type="button"
                    onClick={() => setStudioObjective('invest')}
                    aria-pressed={studioObjective === 'invest'}
                    className={`rounded-md px-3 py-1.5 font-semibold transition cursor-pointer ${
                      studioObjective === 'invest'
                        ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-xs'
                        : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
                    }`}
                  >
                    Rebalance Rules
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioObjective('trade')}
                    aria-pressed={studioObjective === 'trade'}
                    className={`rounded-md px-3 py-1.5 font-semibold transition cursor-pointer ${
                      studioObjective === 'trade'
                        ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-xs'
                        : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
                    }`}
                  >
                    Stock Setups
                  </button>
                </div>
              </div>

              <div className="divide-y divide-[var(--qp-border)]/70 border-y border-[var(--qp-border)]/70">
                {(studioObjective === 'invest'
                  ? [
                      {
                        title: marketRegime === 'US' ? 'SPY / TLT 60-40 All-Weather' : 'All-Weather 60 / 25 / 15 Mix',
                        subtitle: marketRegime === 'US' ? 'Quarterly · ±5% drift' : 'NIFTYBEES · GOLDBEES · LIQUIDBEES',
                        prompt: marketRegime === 'US'
                          ? 'Allocate 60% SPY and 40% TLT. Rebalance quarterly or when asset drift exceeds 5%.'
                          : 'Allocate 60% NIFTYBEES, 25% GOLDBEES, 15% LIQUIDBEES. Rebalance quarterly or when asset drift exceeds 5%.',
                      },
                      {
                        title: marketRegime === 'US' ? 'US Top-3 Sector Rotation' : 'NSE Sector Momentum',
                        subtitle: '3-month relative strength',
                        prompt: marketRegime === 'US'
                          ? 'Allocate across top 3 SPDR sector ETFs by 3-month momentum. Rotate monthly with 5% drift tolerance.'
                          : 'Allocate across top 3 NSE sector ETFs by 3-month momentum. Rotate quarterly with 5% max drift tolerance.',
                      },
                      {
                        title: marketRegime === 'US' ? 'SPY 200-DMA Trend Shield' : '200-DMA Trend Shield',
                        subtitle: 'Shift defensive below trend',
                        prompt: marketRegime === 'US'
                          ? 'Hold 70% SPY and 30% GLD. When SPY closes below 200-day SMA, rebalance 50% into BIL cash.'
                          : 'Hold 70% Nifty ETF and 30% Gold ETF. When NIFTY closes below 200 EMA, rebalance 50% into Liquid ETF for risk control.',
                      },
                    ]
                  : [
                      {
                        title: marketRegime === 'US' ? 'NVDA 52W High Breakout' : 'Reliance 52W High Breakout',
                        subtitle: '1.5x volume · trailing stop',
                        prompt: marketRegime === 'US'
                          ? 'Buy NVDA when 52-week high is breached on 1.5x average volume with 2% trailing stop.'
                          : 'Buy Reliance when 52-week high is breached on above-average volume with 1.5% trailing stop and target 5%.',
                      },
                      {
                        title: marketRegime === 'US' ? 'AAPL Earnings Drift' : 'TCS Earnings Drift',
                        subtitle: 'Post-earnings above 20 SMA',
                        prompt: marketRegime === 'US'
                          ? 'Buy Apple cash shares on positive quarterly earnings surprise when trading above 20-day SMA with 2% trailing stop.'
                          : 'Buy TCS cash shares on positive quarterly earnings surprise when price trades above 20-day SMA with 2% trailing stop.',
                      },
                      {
                        title: marketRegime === 'US' ? 'SPY 200-DMA Trend' : 'NIFTYBEES 50/200 Trend',
                        subtitle: 'Daily close crossover',
                        prompt: marketRegime === 'US'
                          ? 'Buy SPY when daily close crosses above 200-day moving average with 3% stop loss.'
                          : 'Buy NIFTYBEES ETF when daily price closes above 50-day and 200-day moving averages with 2% trailing stop.',
                      },
                    ]
                ).map((item, i) => (
                  <button
                    key={i}
                    type="button"
                    title={item.prompt}
                    onClick={() => {
                      triggerHaptic('light');
                      handleSubmitPrompt(item.prompt);
                    }}
                    className="w-full py-2.5 px-1 flex items-center justify-between gap-3 text-left transition-colors hover:bg-[var(--qp-surface-hover)]/40 cursor-pointer group"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--qp-text)] group-hover:text-[#ff6a00] transition-colors truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-[var(--qp-text-dim)] truncate">
                        {item.subtitle}
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[var(--qp-text-dim)] group-hover:text-[#ff6a00] group-hover:translate-x-0.5 transition-all" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isAi = msg.role === 'assistant';
            const showSpecCard =
              isAi &&
              msg.id === latestAssistantMsgWithSpecId &&
              Boolean(msg.synthesis_spec);

            return (
              <div
                key={msg.id}
                className={`rounded-xl p-3 space-y-2 text-xs leading-relaxed border select-text ${
                  isAi
                    ? 'bg-[var(--qp-bg-secondary)]/55 border-[var(--qp-border)] text-[var(--qp-text)]'
                    : 'bg-[var(--qp-surface)] border-[var(--qp-border)] border-l-2 border-l-[#ff6a00] text-[var(--qp-text)]'
                }`}
              >
                <div className="flex items-center justify-between gap-3 text-[10px] text-[var(--qp-text-muted)] font-sans pb-1.5 border-b border-[var(--qp-border)]/70 select-none">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isAi ? 'bg-emerald-500' : 'bg-[#ff6a00]'
                      }`}
                    />
                    <span className="font-semibold text-[var(--qp-text)]">
                      {isAi ? 'Specification Analysis' : 'Strategy Prompt'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span>{msg.timestamp}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyMessage(msg.content, msg.id)}
                      title="Copy text to clipboard"
                      className="px-1.5 py-0.5 rounded hover:bg-[var(--qp-surface)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer flex items-center gap-1 border border-transparent hover:border-[var(--qp-border)]"
                    >
                      {copiedMsgId === msg.id ? (
                        <>
                          <Check className="w-2.5 h-2.5 text-emerald-500" />
                          <span className="text-[9px] text-emerald-500 font-sans">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-2.5 h-2.5" />
                          <span className="text-[9px] font-sans">Copy</span>
                        </>
                      )}
                    </button>
                    {!isAi && (
                      <button
                        type="button"
                        onClick={() => handleReusePrompt(msg.content)}
                        title="Load this prompt back into input"
                        className="px-1.5 py-0.5 rounded hover:bg-[var(--qp-surface)] text-[#ff6a00] transition cursor-pointer flex items-center gap-1 border border-transparent hover:border-[#ff6a00]/30 text-[9px] font-sans"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>Reuse</span>
                      </button>
                    )}
                  </div>
                </div>

                <FormattedChatContent
                  content={
                    msg.id === 'welcome-msg' || msg.id.startsWith('welcome-')
                      ? activeMarket === 'us_equities'
                        ? 'Describe a US cash equity (SPY, QQQ, NVDA) or ETF strategy to compile structured rules, run a backtest, and deploy to Paper Trading.'
                        : 'Describe an NSE/BSE cash equity or ETF strategy (NIFTYBEES, RELIANCE, TCS) to compile structured rules, run a backtest, and deploy to Paper Trading.'
                      : msg.content
                  }
                />

                {msg.disclaimer && (
                  <p className="text-[10px] leading-relaxed text-[var(--qp-text-muted)] border-l-2 border-amber-500/40 pl-2">
                    {msg.disclaimer}
                  </p>
                )}

                {showSpecCard && (
                  <StrategyConfirmationCard
                    spec={msg.synthesis_spec}
                    onConfirm={handleConfirmStrategy}
                    isRunning={isExecutingBacktest}
                    unsetFields={unsetRequiredFields}
                    onViewCanvas={() => {
                      setRightPanelTab('nodes');
                      setMobileActiveTab('artifact');
                    }}
                    onStrategyUpdated={(updated) => {
                      const target = updated?.resolved_strategy || updated;
                      strategyRevisionRef.current += 1;
                      invalidateEditedStrategy();
                      setStrategyConfig(target);
                      setStrategyData(target);
                      setUnsetRequiredFields(getUnsetFieldsFromStrategy(target));
                    }}
                  />
                )}

                {msg.suggestedAction?.promptToGenerate && (
                  <button
                    type="button"
                    onClick={() => { void handleSubmitPrompt(msg.suggestedAction!.promptToGenerate); }}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/30 hover:bg-emerald-500/20 transition cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{msg.suggestedAction.label}</span>
                  </button>
                )}

                {/* Quick Navigation to Nodes / Tearsheet / Notes */}
                {isAi && msg.tabActions && msg.tabActions.length > 0 && (
                  <div className="pt-2 flex flex-wrap items-center gap-1.5 border-t border-[var(--qp-border)]/60">
                    {msg.tabActions.map((action: any, actionIdx: number) => (
                      <button
                        key={actionIdx}
                        type="button"
                        onClick={() => {
                          triggerHaptic('medium');
                          setRightPanelTab(action.tab);
                          setMobileActiveTab('artifact');
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] transition cursor-pointer flex items-center gap-1.5"
                      >
                        {action.tab === 'nodes' && <Workflow className="w-3.5 h-3.5 text-[#ff6a00]" />}
                        {action.tab === 'tearsheet' && <BarChart3 className="w-3.5 h-3.5 text-emerald-500" />}
                        {action.tab === 'payoff' && <Zap className="w-3.5 h-3.5 text-amber-500" />}
                        <span>{action.label}</span>
                        <ArrowRight className="w-2.5 h-2.5 text-[var(--qp-text-muted)]" />
                      </button>
                    ))}
                  </div>
                )}

                {/* Suggested Action Mutation Pills */}
                {isAi && msg.suggestedRefinements && msg.suggestedRefinements.length > 0 && (
                  <div className="pt-2 flex flex-wrap items-center gap-1.5 border-t border-[var(--qp-border)]/60">
                    <span className="text-[10px] font-sans text-[var(--qp-text-muted)] flex items-center gap-1 mr-1">
                      <Zap className="w-3 h-3 text-[#ff6a00]" />
                      <span>Adjust:</span>
                    </span>
                    {msg.suggestedRefinements.map((pill: any, pillIdx: number) => (
                      <button
                        key={pillIdx}
                        type="button"
                        onClick={() => {
                          const activeStrat = strategyConfig || strategyData;
                          const pLower = pill.toLowerCase();
                          if (activeStrat && /^run\s+(?:3-month|1-year|3-year|5-year|10-year)\s+backtest$/i.test(pill.trim())) {
                            const period = pLower.includes('5-year') || pLower.includes('5y')
                              ? '5y'
                              : pLower.includes('10-year') || pLower.includes('10y')
                              ? '10y'
                              : pLower.includes('3-year') || pLower.includes('3y')
                              ? '3y'
                              : pLower.includes('3-month') || pLower.includes('3mo')
                              ? '3mo'
                              : '1y';
                            void handlePeriodChange(period);
                          } else {
                            void handleSubmitPrompt(pill);
                          }
                        }}
                        className="px-2 py-0.5 rounded-md text-[10px] font-sans bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] hover:border-[#ff6a00]/50 hover:text-[#ff6a00] transition cursor-pointer flex items-center gap-1 group"
                      >
                        <span>{pill}</span>
                        <ArrowRight className="w-2.5 h-2.5 opacity-60 group-hover:translate-x-0.5 group-hover:opacity-100 transition-all" />
                      </button>
                    ))}
                  </div>
                )}

                {/* Failed Prompt Retry Action */}
                {isAi && msg.canRetry && msg.failedPrompt && (
                  <div className="pt-2 flex items-center gap-2 border-t border-[var(--qp-border)]/60">
                    <button
                      type="button"
                      onClick={() => handleSubmitPrompt(msg.failedPrompt!)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 border border-rose-500/30 transition cursor-pointer flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Retry Synthesis</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* Thinking State */}
        {(isGenerating || isExecutingBacktest) && (
          <div className="rounded-xl px-3.5 py-2.5 bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-between gap-3 text-xs text-[var(--qp-text-muted)] animate-fadeIn">
            <div className="flex items-center gap-2.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff6a00] shrink-0" />
              <span>
                {isGenerating
                  ? 'Synthesizing structured strategy specification...'
                  : 'Running historical backtest simulation...'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleStopGeneration}
              className="px-2.5 py-1 rounded-md text-[10px] font-sans font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 border border-rose-500/30 transition cursor-pointer flex items-center gap-1"
              title="Stop generation"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              <span>Stop</span>
            </button>
          </div>
        )}
      </div>

      {/* Pinned Bottom Input */}
      <div data-tour="prompt-bar" className="p-2 sm:p-2.5 border-t border-[var(--qp-border)] bg-[var(--qp-surface)] shrink-0 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <PromptInput
          onSubmit={handleSubmitPrompt}
          onGenerate={handleSubmitPrompt}
          loading={isGenerating || isExecutingBacktest}
          onStop={handleStopGeneration}
          showChips={false}
          placeholder={
            isChatEmpty
              ? studioObjective === 'invest'
                ? marketRegime === 'US'
                  ? "Describe your allocation (e.g. 60% SPY, 40% TLT rebalanced quarterly or at 5% drift)..."
                  : "Describe your allocation (e.g. 60% NIFTYBEES, 25% GOLDBEES, 15% LIQUIDBEES rebalanced quarterly)..."
                : marketRegime === 'US'
                ? "Describe your US cash equity or ETF rules (e.g. Buy SPY on VWAP pullback with 0.8% stop)..."
                : "Describe your NSE/BSE cash equity or ETF rules (e.g. Buy NIFTYBEES above 50/200 SMA with 2% trailing stop)..."
              : studioObjective === 'invest'
              ? "Adjust target weights, rebalance frequency, or drift tolerance..."
              : "Refine entry rules, stop loss %, or timeframe..."
          }
          market={activeMarket}
          onMarketChange={(m) => {
            setActiveMarket(m);
            if (!strategyConfig && !strategyData) {
              setSelectedSymbol(MARKET_CONFIG[m].instruments[0].symbol);
            }
          }}
        />
      </div>
    </div>
  );

  return (
    <>
      {/* Global Drag Shield during resizing */}
      {isDraggingV && (
        <div className="fixed inset-0 z-[99999] cursor-row-resize select-none bg-transparent" />
      )}

      <div className="relative h-full w-full flex flex-col text-[var(--qp-text)] overflow-hidden font-sans bg-[var(--qp-bg)]">
        {/* Subtle grid background layer */}
        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none dark:block hidden opacity-30">
          <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:4rem_4rem]"></div>
        </div>

        {/* Non-overlapping Toast Notifications */}
        {(draftToast || deployToast) && (
          <div className="fixed bottom-20 left-1/2 -translate-x-1/2 md:left-auto md:translate-x-0 md:bottom-auto md:top-14 md:right-4 z-[99999] animate-fadeIn max-w-[90vw]">
            <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[var(--qp-surface)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-xl text-xs font-sans">
              <Activity className="w-3.5 h-3.5 text-[#ff6a00] shrink-0" />
              <span className="truncate">{draftToast || deployToast}</span>
            </div>
          </div>
        )}

        {/* MAIN STUDIO WORKSPACE */}
        <div className="relative z-10 w-full max-w-[1920px] mx-auto p-0 flex-1 min-h-0 flex flex-col h-full">
          <div className="flex-1 min-h-0 flex flex-col h-full w-full">
            <div
              ref={topStudioPanelRef}
              suppressHydrationWarning
              className="flex-1 min-h-0 flex flex-col bg-[var(--qp-surface)] h-full w-full overflow-hidden"
            >
              <div className="flex flex-col h-full w-full min-h-0 overflow-hidden">
                {/* Mobile Top Bar (< md): Hamburger (History + Account) · 3-Mode AI Desk Toggle · Profile */}
                <div className="flex md:hidden items-center justify-between gap-2 px-3 py-2 border-b border-[var(--qp-border)] bg-[var(--qp-bg)] shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setIsMobileHistoryOpen(true);
                    }}
                    aria-label="Open recent chats and workspace history"
                    className="p-2 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] active:scale-95 transition cursor-pointer shrink-0"
                  >
                    <Menu className="w-4 h-4" />
                  </button>

                  {!hasActiveWorkspace ? (
                    <div className="flex items-center p-0.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] min-w-0 overflow-x-auto no-scrollbar">
                      {(
                        [
                          { id: 'goal_rebalance', label: 'Rebalance', objective: 'invest' },
                          { id: 'rebalance_strategies', label: 'Portfolio', objective: 'invest' },
                          { id: 'equity_setups', label: 'Trade', objective: 'trade' },
                          { id: 'derivatives_setups', label: 'F&O', objective: 'trade' },
                        ] as Array<{ id: LauncherCategory; label: string; objective: 'trade' | 'invest' }>
                      ).map((cat) => {
                        const activeCat =
                          launcherCategory ??
                          (studioObjective === 'trade' ? 'equity_setups' : 'rebalance_strategies');
                        const active = activeCat === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic('selection');
                              setLauncherCategory(cat.id);
                              setStudioObjective(cat.objective);
                            }}
                            className={`px-2.5 py-1 rounded-[10px] text-[11px] transition cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-[var(--qp-bg)] text-[var(--qp-text)] font-semibold border border-[var(--qp-border)] shadow-2xs'
                                : 'text-[var(--qp-text-muted)] font-medium'
                            }`}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 min-w-0">
                      <FurnaceIcon className="w-4 h-4 text-[#ff6a00] shrink-0" />
                      <span className="text-xs font-bold text-[var(--qp-text)] truncate font-sans">
                        {strategyConfig?.strategyName || strategyConfig?.strategy_name || tearsheetData?.strategy_name || 'Strategy Studio'}
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      handleResetThread();
                    }}
                    aria-label="Start new conversation"
                    title="New conversation"
                    className="p-2 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] active:scale-95 transition cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {/* Unified Desktop Workbench Header Bar (>= md) */}
                <div className="hidden md:flex items-center justify-between border-b border-[var(--qp-border)] py-2 px-3 bg-[var(--qp-surface)] shrink-0 gap-3 flex-nowrap w-full">
                  <h1 className="sr-only">Furnace AI Strategy Studio</h1>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FurnaceIcon className="w-4 h-4 text-[#ff6a00] shrink-0" />
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-xs sm:text-sm font-bold text-[var(--qp-text)] truncate font-sans">
                        {strategyConfig?.strategyName || strategyConfig?.strategy_name || tearsheetData?.strategy_name || 'Strategy Studio'}
                      </span>
                      {strategyConfig && (
                        <>
                          <span className="text-[10px] font-sans px-2 py-0.5 rounded-md bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] shrink-0">
                            {selectedSymbol} · {strategyConfig?.timeframeDisplay || (typeof strategyConfig?.timeframe === 'string' ? strategyConfig.timeframe : strategyConfig?.timeframe?.candle_interval) || '15m'}
                          </span>
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block shrink-0" title="Workspace Active" />
                        </>
                      )}

                      {/* Docked Revision History Dropdown (no overlapping floating box) */}
                      {canonicalRevision && (
                        <div className="relative shrink-0" ref={revisionDropdownRef}>
                          <button
                            type="button"
                            onClick={() => {
                              const next = !isRevisionDropdownOpen;
                              setIsRevisionDropdownOpen(next);
                              if (next && revisionHistory.length === 0) {
                                void loadRevisionHistory();
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[11px] font-sans text-[var(--qp-text)] transition cursor-pointer"
                            title="View and restore saved strategy revisions"
                          >
                            <History className="w-3 h-3 text-[var(--qp-text-muted)]" />
                            <span>v{canonicalRevision.strategy_revision}</span>
                            <ChevronDown className="w-3 h-3 text-[var(--qp-text-muted)]" />
                          </button>

                          {isRevisionDropdownOpen && (
                            <div className="absolute left-0 top-full mt-1.5 w-72 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3 shadow-xl z-50">
                              <div className="flex items-center justify-between pb-2 border-b border-[var(--qp-border)]">
                                <span className="text-xs font-semibold text-[var(--qp-text)]">
                                  Saved Revisions
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void loadRevisionHistory()}
                                  className="text-[10px] font-sans text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:underline cursor-pointer"
                                >
                                  Refresh
                                </button>
                              </div>
                              {revisionHistoryLoading ? (
                                <p className="mt-2 text-xs text-[var(--qp-text-muted)]">
                                  Loading saved revisions…
                                </p>
                              ) : revisionHistory.length === 0 ? (
                                <p className="mt-2 text-xs text-[var(--qp-text-muted)]">
                                  Current revision v{canonicalRevision.strategy_revision} active.
                                </p>
                              ) : (
                                <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto">
                                  {revisionHistory.map((revision) => (
                                    <li
                                      key={`${revision.strategy_id}-${revision.revision}`}
                                      className="flex items-center justify-between gap-2 text-xs py-1 px-1.5 rounded-md hover:bg-[var(--qp-bg-secondary)]"
                                    >
                                      <span className="font-sans text-[11px]">
                                        v{revision.revision} · {revision.certification_status}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setIsRevisionDropdownOpen(false);
                                          void restoreRevision(revision);
                                        }}
                                        className="text-[11px] font-semibold text-[var(--qp-text)] hover:underline cursor-pointer"
                                      >
                                        Restore
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* View Tabs docked in the header (desktop) — Nodes | Tearsheet | Notes | Code */}
                  {(strategyConfig || strategyData) && (
                    <div className="hidden lg:flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] shrink-0">
                      <button
                        type="button"
                        onClick={() => { triggerHaptic('light'); setRightPanelTab('nodes'); }}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans transition-all cursor-pointer shrink-0 ${headerTab === 'nodes'
                          ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-xs border border-[var(--qp-border)]'
                          : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                          }`}
                      >
                        <Workflow className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                        <span>{isStrategyRebalanceType(strategyConfig || strategyData) ? 'Portfolio' : 'Nodes'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { triggerHaptic('light'); setRightPanelTab('tearsheet'); }}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans transition-all cursor-pointer shrink-0 ${headerTab === 'tearsheet'
                          ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-xs border border-[var(--qp-border)]'
                          : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                          }`}
                      >
                        <BarChart3 className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                        <span>Tearsheet</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { triggerHaptic('light'); setRightPanelTab('notes'); }}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans transition-all cursor-pointer shrink-0 ${headerTab === 'notes'
                          ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-xs border border-[var(--qp-border)]'
                          : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                          }`}
                      >
                        <BookOpen className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                        <span>Notes</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { triggerHaptic('light'); setRightPanelTab('code'); }}
                        title="Inspect generated Python 3.11 & LEAN QCAlgorithm Code"
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans transition-all cursor-pointer shrink-0 ${headerTab === 'code'
                          ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-xs border border-[var(--qp-border)]'
                          : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                          }`}
                      >
                        <FileCode className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                        <span>Code</span>
                      </button>
                    </div>
                  )}

                  {/* Right Unified Action Cluster */}
                  <div className="flex items-center gap-3 shrink-0">
                    {/* Docked Guest Save Free CTA (neutral ghost — orange is reserved for Run Backtest) */}
                    {!user && (strategyConfig || tearsheetData) && (
                      <button
                        type="button"
                        disabled={isLinkingGuestWork}
                        onClick={() => {
                          void saveCurrentGuestWorkspace();
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] font-semibold text-xs transition cursor-pointer disabled:opacity-50"
                        title="Create a free account to save this strategy and backtest history"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
                        <span>Save Free</span>
                      </button>
                    )}

                    {/* Neutral workspace actions (Blueprints / Chart / Deploy to Paper) */}
                    {(strategyConfig || strategyData) && (
                      <>
                        {blueprintExecution || strategyConfig?.blueprint_id ? (
                          <button
                            type="button"
                            onClick={() => {
                              invalidateEditedStrategy();
                              setStrategyConfig(null);
                              setStrategyData(null);
                            }}
                            title="Browse starter blueprints"
                            aria-label="Browse starter blueprints"
                            className="p-1.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer flex items-center justify-center"
                          >
                            <Layers className="w-3.5 h-3.5" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={handleViewInChart}
                          title="Inspect strategy in Trading Chart"
                          aria-label="Inspect strategy in Trading Chart"
                          className="p-1.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer flex items-center justify-center"
                        >
                          <LineChart className="w-3.5 h-3.5" />
                        </button>
                        {isStrategyRebalanceType(strategyConfig || strategyData) ? (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              setRightPanelTab('nodes');
                              if (typeof window !== 'undefined') {
                                setTimeout(() => {
                                  window.dispatchEvent(new CustomEvent('crucible_open_portfolio_basket'));
                                }, 80);
                              }
                            }}
                            title="Configure & execute non-custodial broker basket"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold transition cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span className="hidden xl:inline">1-Click Basket</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('heavy');
                              handleDeployStrategy();
                            }}
                            disabled={isDeploying}
                            title="Deploy strategy (Live or Paper)"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-medium transition cursor-pointer disabled:opacity-45"
                          >
                            {isDeploying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Rocket className="w-3.5 h-3.5" />}
                            <span className="hidden sm:inline">Deploy</span>
                          </button>
                        )}
                      </>
                    )}

                    {/* Single Unmistakable Primary Backtest CTA (#ff6a00) */}
                    {(strategyConfig || strategyData) && (
                      <button
                        type="button"
                        onClick={() => handleConfirmStrategy(strategyConfig || strategyData)}
                        disabled={isExecutingBacktest || unsetRequiredFields.length > 0 || executionCapabilities?.BACKTEST?.status !== 'SUPPORTED'}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#ff6a00] hover:bg-[#e55f00] text-white font-semibold text-xs transition cursor-pointer shadow-xs active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed"
                        title={
                          unsetRequiredFields.length > 0
                            ? `Set required parameters first: ${unsetRequiredFields.join(', ')}`
                            : 'Run Historical Backtest'
                        }
                      >
                        {isExecutingBacktest ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Simulating…</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>{tearsheetData ? 'Re-run Backtest' : 'Run Backtest'}</span>
                          </>
                        )}
                      </button>
                    )}

                    {/* More Options Menu */}
                    <div className="relative shrink-0" ref={moreMenuRef}>
                      <button
                        type="button"
                        onClick={() => setIsMoreMenuOpen((prev) => !prev)}
                        className={`p-1.5 rounded-lg border transition cursor-pointer flex items-center justify-center ${
                          isMoreMenuOpen
                            ? "bg-[var(--qp-surface-hover)] border-[var(--qp-text-muted)] text-[var(--qp-text)]"
                            : "border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]"
                        }`}
                        title="More options"
                        aria-label="More options"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>

                      {isMoreMenuOpen && (
                        <div className="absolute right-0 top-full mt-1.5 w-52 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xl py-1 z-50 animate-fade-in font-sans text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setIsMoreMenuOpen(false);
                              handleResetThread();
                            }}
                            className="w-full text-left px-3 py-2 text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] flex items-center gap-2.5 transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 text-[var(--qp-text-muted)] shrink-0" />
                            <span>New Strategy Workspace</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsMoreMenuOpen(false);
                              safeOpenModal(setIsDeployBrokerModalOpen);
                            }}
                            className="w-full text-left px-3 py-2 text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] flex items-center gap-2.5 transition-colors cursor-pointer"
                          >
                            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                            <span>Broker Connection Setup</span>
                          </button>
                          {tearsheetData && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsMoreMenuOpen(false);
                                safeOpenModal(setIsTearsheetModalOpen);
                              }}
                              className="w-full text-left px-3 py-2 text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] flex items-center gap-2.5 transition-colors cursor-pointer"
                            >
                              <FileDown className="w-3.5 h-3.5 text-[var(--qp-text-muted)] shrink-0" />
                              <span>Download Tearsheet (PDF)</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setIsMoreMenuOpen(false);
                              safeOpenModal(setIsShareModalOpen);
                            }}
                            className="w-full text-left px-3 py-2 text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] flex items-center gap-2.5 transition-colors cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            <span>Share Strategy</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsMoreMenuOpen(false);
                              setIsManualOpen(true);
                            }}
                            className="w-full text-left px-3 py-2 text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] flex items-center gap-2.5 transition-colors cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5 text-[var(--qp-text-muted)] shrink-0" />
                            <span>User Manual &amp; Docs</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsMoreMenuOpen(false);
                              handleResetLayout();
                            }}
                            className="w-full text-left px-3 py-2 text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] flex items-center gap-2.5 transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5 text-[var(--qp-text-muted)] shrink-0" />
                            <span>Reset Layout</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Inline Workspace Save Banner (Docked below header — never overlaps PromptInput) */}
                {user && (pendingSaveOperationId || guestSaveState === 'saved' || guestSaveState === 'failed') && (
                  <section
                    aria-live="polite"
                    aria-label="Workspace save status"
                    className="border-b border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0"
                  >
                    <div className="min-w-0 flex-1 text-xs">
                      <span className="font-semibold text-[var(--qp-text)] mr-2">
                        {guestSaveState === 'saving'
                          ? 'Saving workspace…'
                          : guestSaveState === 'saved'
                          ? 'Workspace saved to your account'
                          : 'Your guest workspace is preserved'}
                      </span>
                      <span className="text-[var(--qp-text-muted)]">
                        {guestSaveState === 'failed'
                          ? guestSaveError
                          : guestSaveState === 'saved'
                          ? 'Draft, rules, code, and tearsheet are synced.'
                          : 'Verifying save...'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {guestSaveState === 'saved' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => router.push(`/builder?session=${encodeURIComponent(currentSessionIdRef.current)}`)}
                            className="px-2.5 py-1 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] text-xs font-medium cursor-pointer"
                          >
                            Open workspace
                          </button>
                          <button
                            type="button"
                            onClick={() => router.push('/strategies?tab=my_strategies')}
                            className="px-2.5 py-1 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] text-xs font-semibold cursor-pointer"
                          >
                            Strategy Library
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={isLinkingGuestWork}
                          onClick={() => {
                            void saveCurrentGuestWorkspace(
                              accountSwitchSnapshot || readPendingGuestWorkspace() || undefined
                            );
                          }}
                          className="px-2.5 py-1 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] text-xs font-semibold disabled:opacity-60 cursor-pointer"
                        >
                          {guestSaveState === 'saving'
                            ? 'Saving…'
                            : accountSwitchSnapshot
                            ? 'Add guest work to this account'
                            : 'Retry save'}
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Dismiss save status"
                        onClick={() => {
                          if (guestSaveState === 'saved') {
                            setPendingSaveOperationId(null);
                            setGuestSaveState('idle');
                          }
                          setGuestSaveError(null);
                        }}
                        className="p-1 text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </section>
                )}

                {/* Progress Bar Shimmer */}
                {(isExecutingBacktest || isDeploying) && (
                  <div className="h-px w-full bg-[var(--qp-border)] overflow-hidden relative">
                    <div className="absolute inset-y-0 w-1/3 bg-[#ff6a00]/60 animate-shimmer-sweep" />
                  </div>
                )}

                {/* Desktop Workspace: Antigravity-style centered launcher -> smooth left-to-right split */}
                <div className="hidden md:flex flex-1 min-h-0 relative w-full overflow-hidden">
                  {!hasActiveWorkspace ? (
                    <motion.div
                      key="studio-launcher-view"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                      className="flex flex-col flex-1 min-h-0 w-full max-w-4xl mx-auto px-6 pt-8 pb-6 gap-5 overflow-y-auto"
                    >
                      <div className="w-full max-w-3xl mx-auto">
                        <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-[var(--qp-text)]">
                          Select a blueprint or rule setup
                        </h1>
                      </div>

                      {/* 1. Templates & Rules First (default-open) */}
                      <SafeErrorBoundary fallbackTitle="Blueprint Launcher Gate Notice">
                        <BlueprintLauncherGate
                          startCollapsed
                          selectedCategory={launcherCategory ?? (studioObjective === 'trade' ? 'equity_setups' : 'rebalance_strategies')}
                          onCategoryChange={setLauncherCategory}
                          activeMarket={activeMarket}
                          objective={studioObjective}
                          onObjectiveChange={setStudioObjective}
                          onMarketChange={(market) => {
                            if (market === 'us') {
                              setActiveMarket('us_equities');
                              setSelectedSymbol('SPY');
                            } else {
                              setActiveMarket('stocks');
                              setSelectedSymbol('NIFTYBEES');
                            }
                          }}
                          onSelectStrategy={handleSelectBlueprint}
                        />
                      </SafeErrorBoundary>

                      {/* 2. Compact Custom Rule Input Anchored Lower */}
                      <div data-tour="prompt-bar" className="w-full max-w-3xl mx-auto mt-auto pt-4 space-y-1.5">
                        <div className="text-[11px] font-medium text-[var(--qp-text-muted)] px-1">
                          Or enter a custom rule
                        </div>
                        <PromptInput
                          onSubmit={handleSubmitPrompt}
                          onGenerate={handleSubmitPrompt}
                          loading={isGenerating || isExecutingBacktest}
                          onStop={handleStopGeneration}
                          showChips={false}
                          placeholder={
                            studioObjective === 'invest'
                              ? 'e.g. 60% SPY, 40% TLT with monthly rebalance...'
                              : 'e.g. Buy SPY when 20 EMA > 50 EMA with 3% stop loss...'
                          }
                          market={activeMarket}
                          onMarketChange={(m) => {
                            setActiveMarket(m);
                            if (!strategyConfig && !strategyData) {
                              setSelectedSymbol(MARKET_CONFIG[m].instruments[0].symbol);
                            }
                          }}
                        />
                      </div>
                    </motion.div>
                  ) : (
                    <div className="flex flex-1 min-h-0 w-full overflow-hidden">
                      {/* Left Compressed Strategy Assistant Chat Column */}
                      <AnimatePresence initial={false}>
                        {isAssistantOpen && (
                          <motion.aside
                            id="strategy-assistant-pane"
                            aria-label="Strategy Assistant"
                            initial={{ width: 0, opacity: 0 }}
                            animate={{ width: assistantWidth, opacity: 1 }}
                            exit={{ width: 0, opacity: 0 }}
                            transition={
                              isDraggingPartition
                                ? { duration: 0 }
                                : { type: 'spring', stiffness: 320, damping: 32 }
                            }
                            className="h-full min-h-0 shrink-0 bg-[var(--qp-surface)] flex flex-col overflow-hidden"
                          >
                            <div style={{ width: assistantWidth }} className="h-full min-h-0 flex flex-col">
                              {renderChatContent()}
                            </div>
                          </motion.aside>
                        )}
                      </AnimatePresence>

                      {/* Draggable Partition Handle (drag left < 180px to close, drag right or click when closed to reopen) */}
                      <div
                        role="separator"
                        aria-orientation="vertical"
                        aria-label="Resize or toggle Strategy Assistant"
                        onPointerDown={handlePartitionPointerDown}
                        onClick={() => {
                          if (!isAssistantOpen) {
                            setIsAssistantOpen(true);
                            setAssistantWidth(390);
                          }
                        }}
                        title={isAssistantOpen ? 'Drag to resize or collapse assistant' : 'Drag or click to open assistant'}
                        className={`group relative shrink-0 cursor-col-resize select-none flex items-center justify-center border-r border-[var(--qp-border)] transition-colors ${
                          isAssistantOpen ? 'w-1.5 hover:bg-[#ff6a00]/30' : 'w-3 bg-[var(--qp-surface)] hover:bg-[#ff6a00]/20'
                        } ${isDraggingPartition ? 'bg-[#ff6a00]/50' : ''}`}
                      >
                        <span
                          className={`rounded-full transition-all ${
                            isAssistantOpen
                              ? 'w-0.5 h-8 bg-[var(--qp-border)] group-hover:bg-[#ff6a00]'
                              : 'w-1 h-10 bg-[var(--qp-text-dim)] group-hover:bg-[#ff6a00]'
                          }`}
                        />
                      </div>

                      {/* Right Animated Artifact Panel: Node Graph, Tearsheet, Diagrams & Next Steps */}
                      <motion.div
                        key="studio-artifact-view"
                        data-tour="backtest-panel"
                        initial={{ opacity: 0, x: 40 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                        className="flex flex-1 min-w-0 h-full min-h-0 flex-col overflow-hidden pt-1"
                      >
                        {strategyConfig || strategyData ? (
                          <SafeErrorBoundary fallbackTitle="Quant Artifact Pane Notice">
                            <QuantArtifactPane
                              strategy={strategyConfig || strategyData}
                              backtestError={backtestError}
                              tearsheetData={tearsheetData}
                              generatedCode={generatedCode}
                              activeMarket={activeMarket}
                              selectedPeriod={selectedPeriod}
                              onPeriodChange={handlePeriodChange}
                              isExecutingBacktest={isExecutingBacktest}
                              isRecomputing={isRecomputing}
                              recomputeStatus={lastRecomputeStatus}
                              executionCapabilities={executionCapabilities}
                              preflightError={executionPreflightError}
                              activeBacktest={activeBacktest}
                              onCancelBacktest={handleCancelBacktest}
                              isCancellingBacktest={isCancellingBacktest}
                              blueprintDraft={Boolean(blueprintExecution || strategyConfig?.blueprint_id)}
                              isUsLeanStrategy={isUsLeanStrategy}
                              usInstrumentResults={usInstrumentResults}
                              usInstrumentQuery={usInstrumentQuery}
                              usInstrumentSearching={usInstrumentSearching}
                              onUsInstrumentQueryChange={setUsInstrumentQuery}
                              onUsInstrumentSelect={(symbol: string, venue?: string) => {
                                invalidateEditedStrategy();
                                setStrategyConfig((current: any) =>
                                  current
                                    ? {
                                        ...current,
                                        market: {
                                          ...current.market,
                                          symbols: [symbol],
                                          exchange: venue || current.market.exchange,
                                        },
                                      }
                                    : current
                                );
                                setUsInstrumentQuery('');
                                setUsInstrumentResults([]);
                              }}
                              usSnapshots={usSnapshots}
                              usSnapshotId={usSnapshotId}
                              onUsSnapshotChange={setUsSnapshotId}
                              usSnapshotsLoading={usSnapshotsLoading}
                              usPaperOrder={usPaperOrder}
                              isDeploying={isDeploying}
                              onRunPaperTest={handleRunPaperTest}
                              onDeployStrategy={handleDeployStrategy}
                              onConfirmStrategy={handleConfirmStrategy}
                              onViewInChart={handleViewInChart}
                              unsetRequiredFields={unsetRequiredFields}
                              activeTier={analyticsTier}
                              onTierChange={setAnalyticsTier}
                              isUserPro={isUserPro}
                              isUserInstitutional={isUserInstitutional}
                              onUpgradeClick={() => safeOpenModal(setIsUpgradeModalOpen)}
                              onStrategyUpdated={(updated) => {
                                const target = updated?.resolved_strategy || updated;
                                strategyRevisionRef.current += 1;
                                invalidateEditedStrategy();
                                periodRunRef.current += 1;
                                isRecomputingRef.current = false;
                                setIsRecomputing(false);
                                setStrategyConfig(target);
                                setStrategyData(target);
                                setUnsetRequiredFields(getUnsetFieldsFromStrategy(target));
                                const newSym = target?.market?.symbol || target?.symbol || target?.asset;
                                if (newSym && newSym !== selectedSymbol) {
                                  setSelectedSymbol(newSym);
                                }
                              }}
                              activeTab={rightPanelTab}
                              onTabChange={setRightPanelTab}
                              sessionId={currentSessionId}
                              revisionLabel={
                                canonicalRevision
                                  ? `v${canonicalRevision.strategy_revision}`
                                  : 'Draft'
                              }
                              onBackToBlueprints={() => {
                                invalidateEditedStrategy();
                                setStrategyConfig(null);
                                setStrategyData(null);
                              }}
                            />
                          </SafeErrorBoundary>
                        ) : (
                          <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center">
                            <Loader2 className="w-6 h-6 animate-spin text-[#ff6a00]" />
                            <p className="text-sm font-medium text-[var(--qp-text)]">
                              Building your live strategy node graph...
                            </p>
                            <p className="text-xs text-[var(--qp-text-muted)]">
                              Your rules, tearsheet, and execution controls will appear here.
                            </p>
                          </div>
                        )}
                      </motion.div>
                    </div>
                  )}
                </div>

                {/* Mobile Antigravity Studio (< md): Centered Launcher -> Active Nodes/Tearsheet + Docked Swipe-Up Assistant */}
                <div className="flex md:hidden flex-1 min-h-0 w-full flex-col overflow-hidden relative">
                  {/* Mobile Left-Side History & Account Drawer (Hamburger) */}
                  <Drawer.Root
                    direction="left"
                    open={isMobileHistoryOpen}
                    onOpenChange={setIsMobileHistoryOpen}
                  >
                    <Drawer.Portal>
                      <Drawer.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs" />
                      <Drawer.Content className="fixed inset-y-0 left-0 z-50 flex w-[82vw] max-w-[320px] flex-col border-r border-[var(--qp-border)] bg-[var(--qp-surface)] outline-none">
                        <Drawer.Title className="sr-only">Recent Chats and Account</Drawer.Title>
                        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                          <StrategyHistorySidebar
                            currentSessionId={currentSessionId}
                            onSelectSession={(sess) => {
                              handleSelectSession(sess);
                              setIsMobileHistoryOpen(false);
                            }}
                            onNewSession={() => {
                              handleResetThread();
                              setIsMobileHistoryOpen(false);
                            }}
                            activeStrategyConfig={strategyConfig}
                            activeMessages={messages}
                            activeTearsheetData={tearsheetData}
                            isCollapsed={false}
                            onToggleCollapse={() => setIsMobileHistoryOpen(false)}
                          />
                        </div>
                        <div className="p-3 border-t border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                          <button
                            type="button"
                            onClick={() => {
                              setIsMobileHistoryOpen(false);
                              window.dispatchEvent(new CustomEvent('open-mobile-profile-sheet'));
                            }}
                            className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] text-xs font-medium text-[var(--qp-text)]"
                          >
                            <span className="flex items-center gap-2">
                              <User className="w-4 h-4 text-[#ff6a00]" />
                              <span>Account, Plan &amp; Settings</span>
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-[var(--qp-text-dim)]" />
                          </button>
                        </div>
                      </Drawer.Content>
                    </Drawer.Portal>
                  </Drawer.Root>

                  {!hasActiveWorkspace ? (
                    <div className="flex-1 min-h-0 flex flex-col px-4 pt-3 pb-4 gap-3 overflow-y-auto">
                      <SafeErrorBoundary fallbackTitle="Blueprint Launcher Gate Notice">
                        <BlueprintLauncherGate
                          startCollapsed
                          hidePills
                          selectedCategory={launcherCategory ?? (studioObjective === 'trade' ? 'equity_setups' : 'rebalance_strategies')}
                          onCategoryChange={setLauncherCategory}
                          activeMarket={activeMarket}
                          objective={studioObjective}
                          onObjectiveChange={setStudioObjective}
                          onMarketChange={(market) => {
                            if (market === 'us') {
                              setActiveMarket('us_equities');
                              setSelectedSymbol('SPY');
                            } else {
                              setActiveMarket('stocks');
                              setSelectedSymbol('NIFTYBEES');
                            }
                          }}
                          onSelectStrategy={(strat) => {
                            handleSelectBlueprint(strat);
                            setMobileActiveTab('artifact');
                          }}
                        />
                      </SafeErrorBoundary>

                      <div className="w-full mt-auto pt-3 space-y-1.5">
                        <div className="text-[11px] font-medium text-[var(--qp-text-muted)] px-1">
                          Or enter a custom rule
                        </div>
                        <PromptInput
                          onSubmit={handleSubmitPrompt}
                          onGenerate={handleSubmitPrompt}
                          loading={isGenerating || isExecutingBacktest}
                          onStop={handleStopGeneration}
                          showChips={false}
                          placeholder={
                            studioAiDesk === 'advisor'
                              ? 'Describe a client mandate, consent link, or multi-account rebalance...'
                              : studioAiDesk === 'portfolio'
                              ? 'e.g. 60% SPY, 40% TLT with monthly rebalance...'
                              : 'e.g. Buy SPY when 20 EMA > 50 EMA with 3% stop loss...'
                          }
                          market={activeMarket}
                          onMarketChange={(m) => {
                            setActiveMarket(m);
                            if (!strategyConfig && !strategyData) {
                              setSelectedSymbol(MARKET_CONFIG[m].instruments[0].symbol);
                            }
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex-1 min-h-0 overflow-hidden p-1 pb-14">
                        {strategyConfig || strategyData ? (
                          <SafeErrorBoundary fallbackTitle="Quant Artifact Pane Notice">
                            <QuantArtifactPane
                              strategy={strategyConfig || strategyData}
                              backtestError={backtestError}
                              tearsheetData={tearsheetData}
                              generatedCode={generatedCode}
                              activeMarket={activeMarket}
                              selectedPeriod={selectedPeriod}
                              onPeriodChange={handlePeriodChange}
                              isExecutingBacktest={isExecutingBacktest}
                              isRecomputing={isRecomputing}
                              recomputeStatus={lastRecomputeStatus}
                              executionCapabilities={executionCapabilities}
                              preflightError={executionPreflightError}
                              activeBacktest={activeBacktest}
                              onCancelBacktest={handleCancelBacktest}
                              isCancellingBacktest={isCancellingBacktest}
                              blueprintDraft={Boolean(blueprintExecution || strategyConfig?.blueprint_id)}
                              isUsLeanStrategy={isUsLeanStrategy}
                              usInstrumentResults={usInstrumentResults}
                              usInstrumentQuery={usInstrumentQuery}
                              usInstrumentSearching={usInstrumentSearching}
                              onUsInstrumentQueryChange={setUsInstrumentQuery}
                              onUsInstrumentSelect={(symbol: string, venue?: string) => {
                                invalidateEditedStrategy();
                                setStrategyConfig((current: any) =>
                                  current
                                    ? {
                                        ...current,
                                        market: {
                                          ...current.market,
                                          symbols: [symbol],
                                          exchange: venue || current.market.exchange,
                                        },
                                      }
                                    : current
                                );
                                setUsInstrumentQuery('');
                                setUsInstrumentResults([]);
                              }}
                              usSnapshots={usSnapshots}
                              usSnapshotId={usSnapshotId}
                              onUsSnapshotChange={setUsSnapshotId}
                              usSnapshotsLoading={usSnapshotsLoading}
                              usPaperOrder={usPaperOrder}
                              isDeploying={isDeploying}
                              onRunPaperTest={handleRunPaperTest}
                              onDeployStrategy={handleDeployStrategy}
                              onConfirmStrategy={handleConfirmStrategy}
                              onViewInChart={handleViewInChart}
                              unsetRequiredFields={unsetRequiredFields}
                              activeTier={analyticsTier}
                              onTierChange={setAnalyticsTier}
                              isUserPro={isUserPro}
                              isUserInstitutional={isUserInstitutional}
                              onUpgradeClick={() => safeOpenModal(setIsUpgradeModalOpen)}
                              onStrategyUpdated={(updated) => {
                                const target = updated?.resolved_strategy || updated;
                                strategyRevisionRef.current += 1;
                                invalidateEditedStrategy();
                                periodRunRef.current += 1;
                                isRecomputingRef.current = false;
                                setIsRecomputing(false);
                                setStrategyConfig(target);
                                setStrategyData(target);
                                setUnsetRequiredFields(getUnsetFieldsFromStrategy(target));
                                const newSym = target?.market?.symbol || target?.symbol || target?.asset;
                                if (newSym && newSym !== selectedSymbol) {
                                  setSelectedSymbol(newSym);
                                }
                              }}
                              activeTab={rightPanelTab}
                              onTabChange={setRightPanelTab}
                              sessionId={currentSessionId}
                              revisionLabel={
                                canonicalRevision
                                  ? `v${canonicalRevision.strategy_revision}`
                                  : 'Draft'
                              }
                              onBackToBlueprints={() => {
                                invalidateEditedStrategy();
                                setStrategyConfig(null);
                                setStrategyData(null);
                              }}
                            />
                          </SafeErrorBoundary>
                        ) : (
                          <div className="flex-1 h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
                            <Loader2 className="w-6 h-6 animate-spin text-[#ff6a00]" />
                            <p className="text-sm font-medium text-[var(--qp-text)]">
                              Building your live strategy node graph...
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Docked Collapsed Strategy Assistant Bar */}
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setIsMobileAssistantSheetOpen(true);
                        }}
                        className="absolute inset-x-2 bottom-2 z-20 flex items-center justify-between gap-2 rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)]/95 backdrop-blur-md px-3.5 py-2.5 shadow-lg active:scale-[0.99] transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2 h-2 rounded-full bg-[#ff6a00] shrink-0" />
                          <span className="text-xs text-[var(--qp-text-muted)] truncate">
                            Ask Strategy Assistant to adjust rules...
                          </span>
                        </div>
                        <ChevronUp className="w-4 h-4 text-[var(--qp-text-dim)] shrink-0" />
                      </button>

                      {/* Swipe-Up Strategy Assistant Sheet (vaul) */}
                      <Drawer.Root
                        open={isMobileAssistantSheetOpen}
                        onOpenChange={setIsMobileAssistantSheetOpen}
                      >
                        <Drawer.Portal>
                          <Drawer.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs" />
                          <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 flex h-[82dvh] flex-col rounded-t-3xl border-t border-[var(--qp-border)] bg-[var(--qp-surface)] outline-none overflow-hidden">
                            <div className="mx-auto mt-3 mb-1 h-1 w-10 rounded-full bg-[var(--qp-border)] shrink-0" />
                            <Drawer.Title className="sr-only">Strategy Assistant</Drawer.Title>
                            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                              {renderChatContent()}
                            </div>
                          </Drawer.Content>
                        </Drawer.Portal>
                      </Drawer.Root>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Modal Components */}
          <DeploymentModal
            isOpen={isDeployModalOpen}
            onClose={() => setIsDeployModalOpen(false)}
            strategyName={strategyConfig?.strategy_name || tearsheetData?.strategy_name || "Custom Strategy"}
            symbol={tearsheetData?.symbol || strategyConfig?.symbol || "NIFTYBEES"}
            strategyIR={strategyConfig?.strategy_ir || strategyConfig?.resolved_strategy || strategyConfig}
            canonicalRevision={canonicalRevision}
            executionCapabilities={executionCapabilities}
          />

          <DeployBrokerModal
            isOpen={isDeployBrokerModalOpen}
            onClose={() => setIsDeployBrokerModalOpen(false)}
            strategyData={strategyConfig || strategyData}
            canonicalRevision={canonicalRevision}
            executionCapabilities={executionCapabilities}
          />

          <UpgradeModal
            isOpen={isUpgradeModalOpen}
            onClose={() => setIsUpgradeModalOpen(false)}
          />

          <AuthModal
            isOpen={isAuthModalOpen}
            onClose={() => setIsAuthModalOpen(false)}
            initialMode={authModalMode}
            strategyDraftTitle={pendingPrompt ? (pendingPrompt.slice(0, 45) + (pendingPrompt.length > 45 ? '...' : '')) : undefined}
            onSuccess={() => {
              void createClient().auth.getUser().then(({ data }) => {
                userRef.current = data.user || userRef.current;
                if (authActionInFlightRef.current) return;
                authActionInFlightRef.current = 'post-auth';
                void handlePostAuth().finally(() => {
                  authActionInFlightRef.current = null;
                });
              });
            }}
            onModeChange={setAuthModalMode}
          />

          <UserManualModal
            isOpen={isManualOpen}
            onClose={() => setIsManualOpen(false)}
            initialSection="builder"
          />

          <TearsheetDownloadModal
            isOpen={isTearsheetModalOpen}
            onClose={() => setIsTearsheetModalOpen(false)}
            tearsheetData={tearsheetData}
            strategyConfig={strategyConfig}
            selectedPeriod={selectedPeriod}
          />

          <SmartConversionModal
            isOpen={isConversionModalOpen}
            onClose={() => setIsConversionModalOpen(false)}
            hookContext={conversionContext}
            title={conversionTitle}
            subtitle={conversionSubtitle}
            onSuccess={() => {
              setIsConversionModalOpen(false);
              if (pendingBacktestStrategy) {
                const strat = pendingBacktestStrategy;
                setPendingBacktestStrategy(null);
                handleConfirmStrategy(strat);
              }
            }}
          />

          <ShareStrategyModal
            isOpen={isShareModalOpen}
            onClose={() => setIsShareModalOpen(false)}
            strategy={{
              id: strategyConfig?.id || strategyConfig?.strategy_id,
              slug: strategyConfig?.slug,
              strategyName: strategyConfig?.strategyName || strategyConfig?.strategy_name || 'AI Quant Strategy',
              asset: strategyConfig?.symbol || strategyConfig?.asset || 'NSE:NIFTY50',
              timeframe: strategyConfig?.timeframe || '15m',
              cagr: (() => {
                const value = tearsheetData?.metrics?.cagr ?? tearsheetData?.metrics?.total_return_pct ?? tearsheetData?.cagr;
                const numeric = typeof value === 'string' ? Number(value.replace('%', '').replace('+', '')) : value;
                return typeof numeric === 'number' && Number.isFinite(numeric) ? `${numeric}%` : 'Unavailable';
              })(),
              sharpeRatio: tearsheetData?.metrics?.sharpe_ratio ?? tearsheetData?.metrics?.sharpeRatio ?? tearsheetData?.sharpe_ratio ?? 'Unavailable',
              maxDrawdown: typeof (tearsheetData?.metrics?.max_drawdown_pct ?? tearsheetData?.metrics?.maxDrawdown ?? tearsheetData?.max_drawdown_pct) === 'number'
                ? `${tearsheetData.metrics?.max_drawdown_pct ?? tearsheetData.metrics?.maxDrawdown ?? tearsheetData.max_drawdown_pct}%`
                : 'Unavailable',
              winRate: typeof (tearsheetData?.metrics?.win_rate_pct ?? tearsheetData?.metrics?.winRate ?? tearsheetData?.win_rate_pct) === 'number'
                ? `${tearsheetData.metrics?.win_rate_pct ?? tearsheetData.metrics?.winRate ?? tearsheetData.win_rate_pct}%`
                : 'Unavailable',
              description: strategyConfig?.description || 'Institutional quantitative strategy built on Crucible.',
              rules: {
                entryRules: strategyConfig?.entryRules || [],
                exitRules: strategyConfig?.exitRules || [],
                riskManagement: strategyConfig?.riskManagement || {},
              },
              pythonCode: generatedCode || strategyConfig?.pythonCode,
            }}
          />

          {/* 📱 Claude-Style Slide-In Strategy Drawer (< lg) */}
          <ClaudeStrategyDrawer
            isOpen={isMobileHistoryDrawerOpen}
            onClose={() => setIsMobileHistoryDrawerOpen(false)}
            currentSessionId={currentSessionId}
            onSelectSession={(session) => {
              handleSelectSession(session);
              setIsMobileHistoryDrawerOpen(false);
            }}
            onNewSession={() => {
              handleResetThread();
              setIsMobileHistoryDrawerOpen(false);
            }}
            onOpenBlueprints={() => {
              setIsMobileHistoryDrawerOpen(false);
              setIsArchetypeExpanded(true);
            }}
            onOpenBrokerModal={() => {
              setIsMobileHistoryDrawerOpen(false);
              setIsDeployBrokerModalOpen(true);
            }}
            onOpenTearsheet={() => {
              setIsMobileHistoryDrawerOpen(false);
              setTimeout(() => {
                document.getElementById('performance-analytics-section')?.scrollIntoView({ behavior: 'smooth' });
              }, 150);
            }}
            onOpenManual={() => {
              setIsMobileHistoryDrawerOpen(false);
              setIsManualOpen(true);
            }}
          />
        </div>
      </div>
    </>
  );
}
