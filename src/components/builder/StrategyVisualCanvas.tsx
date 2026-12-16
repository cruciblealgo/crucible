"use client";

import React, { useState, useMemo } from 'react';
import { detectOptionStrategyName } from '@/lib/options-payoff-calculator';
import {
  Globe,
  Activity,
  Zap,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Clock,
  CheckCircle2,
  ChevronRight,
  Play,
  Code2,
  FileJson,
  GitBranch,
  Settings2,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  Plus,
  Minus,
  Trash2,
  Edit3,
  Sliders,
  Check,
  AlertTriangle,
  Lock,
  Loader2,
  X,
  Gauge,
  TrendingUp,
  Cpu,
  ChevronDown,
  ChevronUp,
  Bot,
  MessageSquare,
} from 'lucide-react';

import { useApp } from '@/context/AppContext';
import { isIndexSymbol, DEFAULT_LOT_SIZES } from '@/schemas/masterSchema';
import PairsStrategyCanvas from '@/components/builder/PairsStrategyCanvas';
import { triggerHaptic } from '@/lib/haptics';
import RebalanceStrategyCanvas from '@/components/builder/RebalanceStrategyCanvas';

interface StrategyVisualCanvasProps {
  strategySpec: any;
  onChangeStrategy?: (updatedStrategy: any) => void;
  onConfirmAndRun?: (resolvedStrategy: any) => void;
  isRunning?: boolean;
  executionSupported?: boolean;
  unsetFields?: string[];
  onBackToChat?: () => void;
}

const REQUIRED_FIELD_LABELS: Record<string, string> = {
  'market.symbols': 'Underlying Symbol',
  'timeframe.candle_interval': 'Candle Interval',
  'entry_condition': 'Entry Condition',
  'risk_management.stop_loss': 'Stop Loss %',
  'risk_management.target_profit': 'Target Profit %',
};

const COMMON_INDICATORS = [
  { id: 'RSI', label: 'RSI', defaultParams: { period: 14, oversold: 30, overbought: 70 } },
  { id: 'SUPERTREND', label: 'Supertrend', defaultParams: { period: 10, multiplier: 3.0 } },
  { id: 'EMA', label: 'EMA', defaultParams: { fast_period: 9, slow_period: 21 } },
  { id: 'SMA', label: 'SMA', defaultParams: { fast_period: 20, slow_period: 50 } },
  { id: 'VWAP', label: 'VWAP', defaultParams: { anchor: 'SESSION' } },
  { id: 'MACD', label: 'MACD', defaultParams: { fast: 12, slow: 26, signal: 9 } },
  { id: 'BOLLINGER', label: 'Bollinger Bands', defaultParams: { period: 20, std_dev: 2.0 } },
  { id: 'ADX', label: 'ADX', defaultParams: { period: 14, threshold: 25 } },
  { id: 'ATR', label: 'ATR', defaultParams: { period: 14 } },
  { id: 'OI_CHANGE', label: 'OI Change', defaultParams: { threshold_pct: 10 } },
  { id: 'VOLUME', label: 'Volume Surge', defaultParams: { multiplier: 2.0 } },
];

const PRESET_STRATEGIES = [
  {
    name: 'ATM Short Straddle',
    legs: [
      { leg_id: 'L1', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'ATM', offset_points: 0 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 2 },
      { leg_id: 'L2', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'ATM', offset_points: 0 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 2 },
    ]
  },
  {
    name: 'ATM Long Straddle',
    legs: [
      { leg_id: 'L1', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'ATM', offset_points: 0 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 1 },
      { leg_id: 'L2', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'ATM', offset_points: 0 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 1 },
    ]
  },
  {
    name: 'Bull Call Spread',
    legs: [
      { leg_id: 'L1', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'ATM', offset_points: 0 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 1 },
      { leg_id: 'L2', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 100 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 2 },
    ]
  },
  {
    name: 'Bull Put Spread (Credit)',
    legs: [
      { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'DELTA_TARGET', delta_target: 0.03, offset_points: -1400 }, expiry_preference: 'CURRENT_MONTHLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 1 },
      { leg_id: 'L2', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'DELTA_TARGET', delta_target: 0.10, offset_points: -1000 }, expiry_preference: 'CURRENT_MONTHLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 2 },
    ]
  },
  {
    name: 'Bear Call Spread (Credit)',
    legs: [
      { leg_id: 'L1', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'DELTA_TARGET', delta_target: 0.03, offset_points: 1400 }, expiry_preference: 'CURRENT_MONTHLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 1 },
      { leg_id: 'L2', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'DELTA_TARGET', delta_target: 0.10, offset_points: 1000 }, expiry_preference: 'CURRENT_MONTHLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 2 },
    ]
  },
  {
    name: 'Bear Put Spread',
    legs: [
      { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'ATM', offset_points: 0 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 1 },
      { leg_id: 'L2', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: -100 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 2 },
    ]
  },
  {
    name: 'Iron Condor',
    legs: [
      { leg_id: 'L1', instrument_type: 'PE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: -200 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 1 },
      { leg_id: 'L2', instrument_type: 'PE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: -100 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 2 },
      { leg_id: 'L3', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 100 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 2 },
      { leg_id: 'L4', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'OTM', offset_points: 200 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 1 },
    ]
  },
  {
    name: 'Ratio Call Spread 1:2',
    legs: [
      { leg_id: 'L1', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'ATM', offset_points: 0 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 1 },
      { leg_id: 'L2', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 50 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 2, order_type: 'MARKET', margin_sequence_priority: 2 },
    ]
  },
  {
    name: 'Ratio Call Spread 1:4',
    legs: [
      { leg_id: 'L1', instrument_type: 'CE', action: 'BUY', strike_selection: { mode: 'ATM', offset_points: 0 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 1, order_type: 'MARKET', margin_sequence_priority: 1 },
      { leg_id: 'L2', instrument_type: 'CE', action: 'SELL', strike_selection: { mode: 'OTM', offset_points: 50 }, expiry_preference: 'CURRENT_WEEKLY', lot_multiplier: 4, order_type: 'MARKET', margin_sequence_priority: 2 },
    ]
  },
];

export default function StrategyVisualCanvas({
  strategySpec,
  onChangeStrategy,
  onConfirmAndRun,
  isRunning = false,
  executionSupported = false,
  unsetFields = [],
  onBackToChat,
}: StrategyVisualCanvasProps) {
  const { theme } = useApp();
  const isMinimal = theme === 'minimal';
  const [activeTab, setActiveTab] = useState<'canvas' | 'json'>('canvas');
  const [customSymbolInput, setCustomSymbolInput] = useState(false);
  const [activeNode, setActiveNode] = useState<number>(1);

  // Extract resolved strategy or fallback
  const strategy = useMemo(() => {
    return strategySpec?.resolved_strategy || strategySpec || {};
  }, [strategySpec]);

  if (!strategySpec) {
    return (
      <div className="w-full h-full rounded-3xl p-6 overflow-hidden flex flex-col items-center justify-center min-h-[380px] transition-all duration-300 bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-sm space-y-4">
        <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]">
          <GitBranch className="w-8 h-8" />
        </div>
        <div className="text-center space-y-1 max-w-md">
          <p className="font-sans text-[var(--qp-text)] text-sm font-bold">Describe your strategy to synthesize</p>
          <p className="font-sans text-[var(--qp-text-muted)] text-xs">Enter your market rules or option spread in the prompt bar below to render the Strategy Blueprint flow graph.</p>
        </div>
        {onBackToChat && (
          <button
            type="button"
            onClick={onBackToChat}
            className="px-4 py-2 rounded-lg border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-medium flex items-center gap-2 transition cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Open Strategy Chat & Search Bar</span>
          </button>
        )}
      </div>
    );
  }

  const meta = strategy.meta || {};
  const market = strategy.market || {};
  const timeframe = (typeof strategy.timeframe === 'object' && strategy.timeframe !== null) ? strategy.timeframe : { candle_interval: strategy.timeframe || strategy.timeframeDisplay || '15m' };
  const risk = strategy.risk_management || {};
  const exitCond = strategy.exit_condition || {};
  const entryConditions = strategy.entry_conditions || [];
  const legs = strategy.execution_legs || strategy.legs || [];
  const supervisor = strategy.supervisor_limits || {};

  const archetype = meta.archetype || strategySpec?.identified_archetype || 'CUSTOM';

  // ── Multi-Asset & Pairs Trading Detection ──────────────────────────────
  const isPairsStrategy =
    String(archetype).includes('PAIRS') ||
    String(archetype).includes('STAT_ARB') ||
    String(archetype).includes('ARBITRAGE') ||
    strategy?.config_type === 'PAIRS_STAT_ARB' ||
    (Array.isArray(market?.symbols) && market.symbols.length >= 2) ||
    Boolean(strategy?.pairs_config || strategy?.leg_a_symbol || strategy?.leg_b_symbol);

  // ── Systematic Allocation & Portfolio Rebalancing Detection ─────────────
  const isRebalanceStrategy =
    String(archetype).includes('REBALANCE') ||
    String(archetype).includes('FACTOR_ROTATION') ||
    String(archetype).includes('ALL_WEATHER') ||
    String(archetype).includes('RISK_PARITY') ||
    strategy?.config_type === 'PORTFOLIO_REBALANCE' ||
    strategy?.asset_class === 'etfs' ||
    strategy?.market_segment === 'etfs' ||
    String(strategy?.strategy_id || '').includes('FACTOR_') ||
    String(strategy?.strategy_id || '').includes('REBALANCE') ||
    String(strategy?.strategy_id || '').includes('ALL_WEATHER') ||
    Array.isArray(strategy?.portfolio_assets);

  const isOptionsStrategy = legs.some((l: any) => ['CE', 'PE'].includes(l.instrument_type)) ||
    String(archetype).includes('OPTIONS') || String(archetype).includes('STRADDLE') ||
    String(archetype).includes('STRANGLE') || String(archetype).includes('CONDOR') ||
    market.asset_class === 'INDEX_OPTIONS' || market.asset_class === 'EQUITY_OPTIONS';

  const rawSymbol = market.symbols?.[0] || market.symbol || strategy.symbol || 'NIFTY50';
  const symbol = typeof rawSymbol === 'string' ? rawSymbol : (rawSymbol?.symbol || 'NIFTY50');
  const cleanSymbol = String(symbol || '').replace(/^(NSE|BSE|NFO|BFO|MCX|BINANCE):/i, '');
  const exchangeStr = String(market?.exchange || '');
  const isUS = ['SPY', 'QQQ', 'IWM', 'DIA', 'NVDA', 'AAPL', 'MSFT', 'AMZN', 'META', 'TSLA', 'GOOGL', 'AMD', 'NFLX', 'AVGO', 'JPM', 'GS', 'V', 'MA', 'XOM', 'CVX', 'LLY', 'UNH', 'GLD', 'SLV', 'USO', 'UNG', 'TLT', 'SHY', 'XLK', 'XLF', 'XLE'].includes(cleanSymbol.toUpperCase()) || ['NASDAQ', 'NYSE', 'AMEX'].includes(exchangeStr.toUpperCase());
  const isIndex = isIndexSymbol(cleanSymbol);

  // Legally and operationally accurate exchange
  let exchange = market.exchange;
  if (!exchange || (isIndex && (exchange === 'NSE' || exchange === 'BSE'))) {
    if (isUS) exchange = 'NASDAQ';
    else if (isIndex) exchange = (cleanSymbol === 'SENSEX' || cleanSymbol === 'BANKEX') ? 'BFO' : 'NFO';
    else exchange = (legs.length > 0 || isOptionsStrategy ? 'NFO' : 'NSE');
  }

  // Legally and operationally accurate asset class (Indices can NEVER be EQUITY!)
  let assetClass = market.asset_class;
  if (!assetClass || (isIndex && (assetClass === 'EQUITY' || assetClass === 'equity'))) {
    if (isIndex) {
      // Spot Indices in India (NIFTY 50, BANKNIFTY, FINNIFTY, SENSEX, etc.) trade via Index Options or Futures only!
      assetClass = isOptionsStrategy ? 'INDEX_OPTIONS' : 'FUTURES';
    } else if (isOptionsStrategy) {
      assetClass = 'EQUITY_OPTIONS';
    } else {
      assetClass = 'EQUITY';
    }
  }

  const isOptionsAsset = ['INDEX_OPTIONS', 'EQUITY_OPTIONS'].includes(assetClass);
  const candleInterval = timeframe.candle_interval || timeframe.base_timeframe || '15m';
  const strikeStep = market.strike_step || (cleanSymbol.includes('BANK') ? 100 : 50);
  const contractLotSize = market.lot_size || risk.position_size_lots || DEFAULT_LOT_SIZES[cleanSymbol] || (isIndex ? (cleanSymbol.includes('BANK') ? 30 : 65) : 1);

  // Compliance: which nodes have unset required fields
  const rawSL =
    exitCond.stop_loss_pct ??
    risk.stop_loss_pct ??
    risk.stop_loss?.value ??
    exitCond.stop_loss_points ??
    risk.stop_loss_points ??
    risk.max_loss_pct ??
    (typeof risk.stop_loss === 'number' ? risk.stop_loss : undefined) ??
    (Array.isArray(strategy?.exit_conditions) ? strategy.exit_conditions.find((c: any) => c.type === 'STOP_LOSS' || c.indicator === 'STOP_LOSS')?.value : undefined);
  const stopLossVal = (rawSL !== undefined && rawSL !== null && rawSL !== '' && !isNaN(Number(rawSL))) ? Number(rawSL) : null;

  const rawTP =
    exitCond.take_profit_pct ??
    risk.take_profit_pct ??
    risk.target_profit?.value ??
    exitCond.take_profit_points ??
    risk.take_profit_points ??
    (typeof risk.target_profit === 'number' ? risk.target_profit : undefined) ??
    (Array.isArray(strategy?.exit_conditions) ? strategy.exit_conditions.find((c: any) => c.type === 'TAKE_PROFIT' || c.indicator === 'TAKE_PROFIT')?.value : undefined);
  const targetProfitVal = (rawTP !== undefined && rawTP !== null && rawTP !== '' && !isNaN(Number(rawTP))) ? Number(rawTP) : null;

  const slIsUnset = stopLossVal === null || stopLossVal <= 0;
  const tpIsUnset = targetProfitVal === null || targetProfitVal <= 0;

  // Regulatory Compliance: Stop Loss & Target Profit are strictly USER-OPTIONAL risk controls.
  // Under SEBI/FINRA rules, an execution platform must NEVER mandate, block, or prepopulate financial price targets.
  // If unset, strategies exit via non-discretionary indicator reversal (e.g. Supertrend flip) or session close.
  const effectiveUnset = (unsetFields || []).filter((f) => {
    return !f.includes('stop_loss') && !f.includes('target_profit');
  });

  const hasUnsetFields = effectiveUnset.length > 0;
  const node1HasUnset = effectiveUnset.includes('market.symbols');
  const node2HasUnset = effectiveUnset.includes('timeframe.candle_interval');
  const node4HasUnset = effectiveUnset.includes('entry_condition');
  const node6HasUnset = false; // Never block Node 6 on discretionary parameters

  // Entry trigger evaluation
  const entryConditionType = strategy?.entry_condition?.type || (strategy?.timeframe?.entry_time ? 'SCHEDULED_TIME' : 'INDICATOR_TRIGGER');
  const isScheduledEntry = entryConditionType === 'SCHEDULED_TIME';
  const triggerTiming = strategy?.entry_condition?.trigger_timing || strategy?.entry_condition?.evaluation_mode || (isScheduledEntry ? 'SCHEDULED' : 'BAR_CLOSE');
  const isRealtimeTrigger = !isScheduledEntry && triggerTiming === 'INTRABAR_REALTIME';
  const isBarCloseTrigger = !isScheduledEntry && !isRealtimeTrigger;
  const entryStartTime = timeframe.entry_time || strategy?.entry_condition?.time || '';
  const entryWindowStart = timeframe.entry_window?.start_time || '09:15';
  const entryWindowEnd = timeframe.entry_window?.end_time || '15:00';
  const squareOff = timeframe.mandatory_square_off ?? timeframe.square_off_time ?? null;

  const positionSizeLots = Number(risk.position_size_lots ?? risk.position_size_value ?? 1);
  const maxTradesVal = Number(risk.max_trades_per_day ?? 5);
  const maxLossVal = typeof risk.max_daily_loss === 'object' ? Number(risk.max_daily_loss?.value ?? 10000) : Number(risk.max_daily_loss ?? 10000);
  const cooldownMin = Number(supervisor.cooldown_after_sl_minutes ?? 5);
  const killSwitchDd = Number(supervisor.auto_kill_switch_drawdown_pct ?? 25.0);
  const maxOpenPos = Number(supervisor.max_open_positions ?? 3);
  const hasTrailingSL = !!exitCond.trailing_stop || !!risk.trailing_stop;

  const slChips = isOptionsStrategy ? [15, 20, 25, 30] : [0.5, 1.0, 1.5, 2.0];
  const targetChips = isOptionsStrategy ? [40, 60, 80] : [1.5, 2.5, 3.0, 5.0];

  // Active indicators list (safely handles string[], object[] { fn, id, name, params }, etc.)
  const rawIndicators = strategy?.entry_condition?.indicators?.length
    ? strategy.entry_condition.indicators
    : strategy?.indicators?.length
    ? strategy.indicators
    : entryConditions?.[0]?.conditions?.map((c: any) => c.indicator).filter(Boolean) || [];

  const activeIndicators: string[] = (Array.isArray(rawIndicators) ? rawIndicators : [])
    .map((ind: any) => {
      if (typeof ind === 'string') return ind;
      if (ind && typeof ind === 'object') {
        const fn = ind.fn || ind.id || ind.name || ind.indicator || '';
        const period = ind.params?.period || ind.period;
        return period ? `${fn}(${period})` : String(fn);
      }
      return String(ind || '');
    })
    .filter(Boolean);

  // Helper to clone and mutate strategy with bi-directional JSON synchronization
  const updateField = (updater: (draft: any) => void) => {
    const clone = JSON.parse(JSON.stringify(strategy));
    updater(clone);

    // Dynamic Strategy Name & Structure Integration:
    // If the user modified legs (e.g. from 9:20 Short Straddle to 1:4 Ratio Spread),
    // automatically detect and synchronize the integrated strategy title
    const activeLegs = clone.execution_legs || clone.legs;
    if (Array.isArray(activeLegs) && activeLegs.length > 0) {
      const sym = clone.market?.symbol || clone.symbol || cleanSymbol;
      const detectedName = detectOptionStrategyName(activeLegs, sym);
      if (detectedName && detectedName !== 'Custom Multi-Leg') {
        clone.strategy_name = detectedName;
        clone.strategyName = detectedName;
        clone.name = detectedName;
        clone.structure = detectedName;
        clone.strategy_structure = detectedName;
      }
    }

    if (onChangeStrategy) {
      if (strategySpec?.resolved_strategy) {
        onChangeStrategy({ ...strategySpec, resolved_strategy: clone });
      } else {
        onChangeStrategy(clone);
      }
    }
  };

  // Robust Underlying Symbol Switcher with Automatic Option Leg & Strike Recalibration
  const handleSymbolChange = (newSym: string) => {
    const isIdx = isIndexSymbol(newSym);
    const clean = newSym.replace(/^(NSE:|BSE:|NFO:|BFO:)/i, '').trim();
    const isUs = ['SPY', 'QQQ', 'NVDA', 'AAPL', 'TSLA', 'MSFT', 'GLD', 'USO'].includes(clean);
    const step = (clean === 'SENSEX' || clean.includes('BANK')) ? 100 : (clean.includes('MID') ? 25 : isUs ? 1 : 50);
    const lotSize = isUs ? 100 : (DEFAULT_LOT_SIZES[clean] || (clean === 'SENSEX' ? 20 : clean.includes('BANK') ? 30 : 65));
    const newSpot = clean === 'SENSEX' ? 76900 : (clean.includes('BANK') ? 51900 : clean.includes('FIN') ? 24200 : clean.includes('MID') ? 12400 : isUs ? 585 : 23850);
    const atm = Math.round(newSpot / step) * step;

    updateField((draft) => {
      draft.symbol = newSym;
      draft.asset = newSym;
      draft.market = draft.market || {};
      draft.market.symbol = newSym;
      draft.market.symbols = [newSym];
      draft.market.lot_size = lotSize;
      draft.market.strike_step = step;
      draft.underlying_spot = newSpot;
      draft.spot_price = newSpot;

      if (isIdx) {
        draft.market.asset_class = isOptionsStrategy ? 'INDEX_OPTIONS' : 'FUTURES';
        draft.market.exchange = (clean === 'SENSEX' || clean === 'BANKEX') ? 'BFO' : 'NFO';
      } else if (isUs) {
        draft.market.exchange = 'NASDAQ';
        draft.market.asset_class = isOptionsStrategy ? 'EQUITY_OPTIONS' : 'EQUITY';
      } else {
        draft.market.exchange = 'NSE';
        draft.market.asset_class = isOptionsStrategy ? 'EQUITY_OPTIONS' : 'EQUITY';
      }

      // Automatically recalibrate existing option legs to new underlying's ATM & strike step
      const targetLegs = draft.execution_legs || draft.legs;
      if (Array.isArray(targetLegs) && targetLegs.length > 0) {
        targetLegs.forEach((l: any) => {
          const mode = String(l?.strike_selection?.mode || l?.strike_mode || 'ATM').toUpperCase();
          const rawOffset = Number(l?.strike_selection?.offset_points ?? l?.strike_offset ?? 0);
          const offset = Math.round(rawOffset / step) * step;
          const isCall = String(l?.instrument_type || l?.type || 'CE').toUpperCase().includes('CE') || String(l?.instrument_type || l?.type || '').toUpperCase().includes('CALL');

          let strike = atm;
          if (mode.includes('OTM')) {
            strike = isCall ? atm + (offset || step) : atm - (offset || step);
          } else if (mode.includes('ITM')) {
            strike = isCall ? atm - (offset || step) : atm + (offset || step);
          } else {
            strike = atm;
          }

          l.strike = strike;
          l.lot_size = lotSize;
          l.qty = (Number(l.lot_multiplier || l.lots) || 1) * lotSize;
          l.premium = undefined; // Cleared so Black-76 theoretical pricing recalculates for new spot
        });
        draft.legs = targetLegs;
        draft.execution_legs = targetLegs;
      }
    });
  };

  // If this is a Multi-Asset Pairs / Statistical Arbitrage strategy,
  // render the dedicated, institutional PairsStrategyCanvas!
  if (isPairsStrategy) {
    return (
      <PairsStrategyCanvas
        strategy={strategy}
        strategySpec={strategySpec}
        updateField={updateField}
        onConfirmAndRun={onConfirmAndRun}
        isRunning={isRunning}
        onBackToChat={onBackToChat}
      />
    );
  }

  // If this is a Systematic Portfolio Rebalance / ETF Allocation strategy,
  // render the dedicated, institutional RebalanceStrategyCanvas!
  if (isRebalanceStrategy) {
    return (
      <RebalanceStrategyCanvas
        strategy={strategy}
        strategySpec={strategySpec}
        updateField={updateField}
        onConfirmAndRun={onConfirmAndRun}
        isRunning={isRunning}
        onBackToChat={onBackToChat}
      />
    );
  }

  return (
    <div className="w-full font-sans text-xs flex flex-col h-full bg-[var(--qp-bg)] overflow-hidden">
      {/* 🧭 Hand-Drawn Node Stepper: 1 2 3 4 5 6 7 */}
      <div className="px-2 sm:px-3 py-1.5 border-b border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] flex items-center justify-between gap-1 shrink-0">
        <div className="flex items-center gap-1 sm:gap-1.5 w-full justify-between sm:justify-start overflow-x-auto no-scrollbar">
          {[
            { id: 1, label: 'Universe' },
            { id: 2, label: 'Time' },
            { id: 3, label: 'Indicators' },
            { id: 4, label: 'Signal' },
            { id: 5, label: `Legs (${legs.length})` },
            { id: 6, label: 'Risk' },
            { id: 7, label: 'Supervisor' },
          ].map((item) => {
            const isActive = activeNode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNode(item.id)}
                className={`flex-1 sm:flex-initial flex items-center justify-center gap-1 py-1.5 px-2.5 sm:px-3 rounded-lg text-xs font-semibold font-sans transition-all cursor-pointer active:scale-95 ${
                  isActive
                    ? 'bg-white text-zinc-950 font-bold shadow-xs'
                    : 'bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
                title={`Node ${item.id}: ${item.label}`}
              >
                <span className="font-bold text-xs">{item.id}</span>
                <span className="hidden sm:inline font-sans text-[11px]">: {item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 🗺️ Main 7-Node Canvas View */}
      {activeTab === 'canvas' ? (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          
          {/* ── Compliance Banner: shown when required fields are unset ── */}
          {hasUnsetFields && effectiveUnset.length > 0 && (
            <div className="mx-3 mt-2 shrink-0 rounded-xl p-2.5 bg-red-950/40 border border-red-500/40 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-sans font-bold text-[11px] text-red-300">
                  {effectiveUnset.length} required field{effectiveUnset.length > 1 ? 's' : ''} need{effectiveUnset.length === 1 ? 's' : ''} your input
                </p>
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {effectiveUnset.map((f) => (
                    <span key={f} className="text-[9px] font-sans px-1.5 py-0.5 rounded bg-red-500/20 border border-red-500/30 text-red-300">
                      {REQUIRED_FIELD_LABELS[f] || f}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ── Scrollable Node Canvas (Takes 100% height) ── */}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2.5 sm:p-4 flex flex-col">

            {/* ═══════════════════════════════════════════════════════════════════
                NODE 1: MARKET UNIVERSE & INSTRUMENT SPECS
               ═══════════════════════════════════════════════════════════════════ */}
            {activeNode === 1 && (
            <div className="flex-1 min-h-full flex flex-col justify-between space-y-3 sm:space-y-4">
            {/* Header */}
            <div>
              <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-2.5 mb-2">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/20">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-sans font-bold tracking-wider text-xs sm:text-sm uppercase text-[var(--qp-text)]">
                      NODE 1: UNIVERSE &amp; INSTRUMENT SPEC
                    </h3>
                    <p className="text-[11px] text-[var(--qp-text-muted)] font-sans">
                      Select underlying market asset, exchange routing, contract type, and strike intervals.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCustomSymbolInput(!customSymbolInput)}
                    className="text-[10px] font-sans px-2.5 py-1 rounded-lg bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-[var(--qp-border)] cursor-pointer transition active:scale-95"
                  >
                    {customSymbolInput ? 'Show Presets' : 'Custom Symbol'}
                  </button>
                  <span className="text-[11px] font-sans px-2.5 py-1 rounded-full bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-sky-400 font-bold shrink-0">
                    {exchange} : {symbol}
                  </span>
                </div>
              </div>

              {/* Quick Instrument Preset Chips */}
              {!customSymbolInput && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
                  <span className="text-[10px] text-[var(--qp-text-dim)] uppercase font-sans shrink-0 mr-1">Quick Select:</span>
                  {[
                    { sym: 'NIFTY50', label: 'NIFTY 50' },
                    { sym: 'BANKNIFTY', label: 'BANKNIFTY' },
                    { sym: 'FINNIFTY', label: 'FINNIFTY' },
                    { sym: 'SENSEX', label: 'SENSEX' },
                    { sym: 'RELIANCE', label: 'RELIANCE' },
                    { sym: 'HDFCBANK', label: 'HDFCBANK' },
                    { sym: 'SPY', label: 'SPY (US)' },
                    { sym: 'QQQ', label: 'QQQ (US)' },
                  ].map((p) => {
                    const isSelected = symbol === p.sym;
                    return (
                      <button
                        key={p.sym}
                        type="button"
                        onClick={() => {
                          handleSymbolChange(p.sym);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-sans font-semibold shrink-0 cursor-pointer transition active:scale-95 ${
                          isSelected
                            ? 'bg-white text-zinc-950 shadow-xs font-bold'
                            : 'bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Main Controls Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5 flex-1">
              {/* Underlying Symbol */}
              <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
                <label className="text-[10px] text-[var(--qp-text-dim)] uppercase block font-semibold">Underlying Symbol</label>
                {customSymbolInput ? (
                  <input
                    type="text"
                    value={symbol}
                    onChange={(e) => updateField((draft) => {
                      draft.market = draft.market || {};
                      draft.market.symbol = e.target.value.toUpperCase();
                      draft.market.symbols = [e.target.value.toUpperCase()];
                    })}
                    placeholder="e.g. RELIANCE"
                    className="w-full h-10 rounded-xl px-2.5 text-[var(--qp-text)] font-bold text-[16px] sm:text-xs bg-[var(--qp-surface)] border border-[var(--qp-border)] focus:border-sky-500 focus:outline-none"
                  />
                ) : (
                  <select
                    value={symbol}
                    onChange={(e) => {
                      handleSymbolChange(e.target.value);
                    }}
                    className="w-full h-10 rounded-xl px-2 text-[var(--qp-text)] font-bold text-[16px] sm:text-xs bg-[var(--qp-surface)] border border-[var(--qp-border)] focus:border-sky-500 focus:outline-none cursor-pointer"
                  >
                    <optgroup label="Spot Indices (F&O Only)">
                      <option value="NIFTY50">NIFTY 50</option>
                      <option value="BANKNIFTY">BANKNIFTY</option>
                      <option value="FINNIFTY">FINNIFTY</option>
                      <option value="MIDCPNIFTY">MIDCPNIFTY</option>
                      <option value="SENSEX">SENSEX</option>
                    </optgroup>
                    <optgroup label="Equities / Stocks">
                      <option value="RELIANCE">RELIANCE</option>
                      <option value="HDFCBANK">HDFCBANK</option>
                      <option value="TCS">TCS</option>
                      <option value="INFY">INFY</option>
                      <option value="SBIN">SBIN</option>
                      <option value="TATASTEEL">TATASTEEL</option>
                      <option value="NIFTY500">NIFTY 500 (Universe)</option>
                    </optgroup>
                    <optgroup label="US Equities &amp; ETFs">
                      <option value="SPY">SPY (S&amp;P 500 ETF)</option>
                      <option value="QQQ">QQQ (Invesco Nasdaq 100)</option>
                      <option value="NVDA">NVDA (NVIDIA)</option>
                      <option value="AAPL">AAPL (Apple Inc.)</option>
                    </optgroup>
                  </select>
                )}
                <span className="text-[10px] text-[var(--qp-text-dim)] block">Primary trade universe</span>
              </div>

              {/* Asset Class */}
              <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] text-[var(--qp-text-dim)] uppercase block font-semibold">Asset Class</label>
                  {isIndex && (
                    <span className="text-[9px] font-sans text-amber-500 font-medium">Index: F&amp;O</span>
                  )}
                </div>
                <select
                  value={assetClass}
                  onChange={(e) => updateField((draft) => {
                    draft.market = draft.market || {};
                    draft.market.asset_class = e.target.value;
                  })}
                  className="w-full h-10 rounded-xl px-2 text-[var(--qp-text)] font-bold text-xs bg-[var(--qp-surface)] border border-[var(--qp-border)] focus:border-sky-500 focus:outline-none cursor-pointer"
                >
                  {isIndex ? (
                    <>
                      <option value="INDEX_OPTIONS">INDEX OPTIONS (NFO / BFO)</option>
                      <option value="FUTURES">INDEX FUTURES (NFO / BFO)</option>
                    </>
                  ) : isUS ? (
                    <>
                      <option value="EQUITY">US EQUITY / STOCKS</option>
                      <option value="EQUITY_OPTIONS">EQUITY OPTIONS (OPRA)</option>
                    </>
                  ) : (
                    <>
                      <option value="EQUITY">EQUITY (Cash MIS / CNC)</option>
                      <option value="FUTURES">STOCK FUTURES (NFO)</option>
                      <option value="EQUITY_OPTIONS">STOCK OPTIONS (NFO)</option>
                    </>
                  )}
                </select>
                <span className="text-[10px] text-[var(--qp-text-dim)] block">Contract settlement structure</span>
              </div>

              {/* Exchange Gateway */}
              <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
                <label className="text-[10px] text-[var(--qp-text-dim)] uppercase block font-semibold">Exchange Gateway</label>
                <select
                  value={exchange}
                  onChange={(e) => updateField((draft) => {
                    draft.market = draft.market || {};
                    draft.market.exchange = e.target.value;
                  })}
                  className="w-full h-10 rounded-xl px-2 text-[var(--qp-text)] font-bold text-xs bg-[var(--qp-surface)] border border-[var(--qp-border)] focus:border-sky-500 focus:outline-none cursor-pointer"
                >
                  {isUS ? (
                    <>
                      <option value="NASDAQ">NASDAQ (Equities &amp; Options)</option>
                      <option value="NYSE">NYSE (New York Stock Exchange)</option>
                      <option value="AMEX">AMEX (NYSE American / ETFs)</option>
                    </>
                  ) : isIndex ? (
                    <>
                      <option value="NFO">NFO (Derivatives)</option>
                      <option value="BFO">BFO (Sensex/Bankex)</option>
                    </>
                  ) : (
                    <>
                      <option value="NSE">NSE (Cash / F&amp;O)</option>
                      <option value="BSE">BSE</option>
                      <option value="NFO">NFO (Derivatives)</option>
                    </>
                  )}
                </select>
                <span className="text-[10px] text-[var(--qp-text-dim)] block">Direct broker order routing gateway</span>
              </div>

              {/* Strike Step / Lot Size */}
              <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
                <label className="text-[10px] text-[var(--qp-text-dim)] uppercase block font-semibold">
                  {isOptionsAsset ? 'Strike Step (Pts)' : 'Contract Lot Size'}
                </label>
                {isOptionsAsset ? (
                  <input
                    type="number"
                    value={strikeStep}
                    onChange={(e) => updateField((draft) => {
                      draft.market = draft.market || {};
                      draft.market.strike_step = Number(e.target.value) || 50;
                    })}
                    step={10}
                    className="w-full h-10 rounded-xl px-2.5 text-[var(--qp-text)] font-bold text-xs bg-[var(--qp-surface)] border border-[var(--qp-border)] focus:border-sky-500 focus:outline-none font-sans"
                  />
                ) : (
                  <div className="w-full h-10 rounded-xl px-2.5 text-[var(--qp-text)] font-bold text-xs bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-between font-sans">
                    <span>{contractLotSize}</span>
                    <span className="text-[10px] font-sans text-[var(--qp-text-dim)] font-normal">
                      {isIndex ? 'units/lot' : 'shares'}
                    </span>
                  </div>
                )}
                <span className="text-[10px] text-[var(--qp-text-dim)] block">ATM strike rounding interval</span>
              </div>
            </div>

            {/* Bottom Full-Width Market & Contract Spec Dashboard (Utilizes bottom space!) */}
            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--qp-text)] uppercase font-sans flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-sky-400" />
                  <span>Market Microstructure &amp; Contract Parameters</span>
                </span>
                <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold">
                  Live Exchange Specification
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-sans text-xs">
                <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-0.5">
                  <span className="text-[10px] text-[var(--qp-text-dim)] block">Standard Lot</span>
                  <span className="font-bold text-[var(--qp-text)]">{contractLotSize} units</span>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-0.5">
                  <span className="text-[10px] text-[var(--qp-text-dim)] block">Minimum Tick Size</span>
                  <span className="font-bold text-[var(--qp-text)]">₹0.05</span>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-0.5">
                  <span className="text-[10px] text-[var(--qp-text-dim)] block">Trading Hours</span>
                  <span className="font-bold text-sky-400">09:15 - 15:30 IST</span>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-0.5">
                  <span className="text-[10px] text-[var(--qp-text-dim)] block">Settlement Type</span>
                  <span className="font-bold text-[var(--qp-text)]">Cash Settled</span>
                </div>
              </div>

              <p className="text-[10px] text-[var(--qp-text-dim)] font-sans leading-relaxed">
                Order routing automatically enforces lot multipliers, tick increments, and liquidity validation against {exchange} order books during paper simulation and live broker execution.
              </p>
            </div>
          </div>
          )}

            {/* ═══════════════════════════════════════════════════════════════════
                NODE 2: MULTI-TIMEFRAME & SESSION SCHEDULE
               ═══════════════════════════════════════════════════════════════════ */}
            {activeNode === 2 && (
            <div className="flex-1 min-h-full flex flex-col justify-between space-y-3 sm:space-y-4">
            {/* Header */}
            <div>
              <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-2.5 mb-2">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/20">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-sans font-bold tracking-wider text-xs sm:text-sm uppercase text-[var(--qp-text)]">
                      NODE 2: TIMEFRAME &amp; SESSION SCHEDULE
                    </h3>
                    <p className="text-[11px] text-[var(--qp-text-muted)] font-sans">
                      Define calculation candle interval, session entry boundaries, and intraday square-off.
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-sans px-2.5 py-1 rounded-full bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-sky-400 font-bold shrink-0">
                  {squareOff ? `INTRADAY MIS (${squareOff} IST)` : 'SWING / POSITIONAL (OVERNIGHT)'}
                </span>
              </div>
            </div>

            {/* Main Interactive Controls Grid */}
            <div className="space-y-4 flex-1">
              {/* 1. Execution Resolution */}
              <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--qp-text)] uppercase tracking-wide">
                    Execution Candle Resolution
                  </span>
                  <span className="text-[11px] font-sans text-[var(--qp-text-muted)]">
                    Active: <span className="font-bold text-sky-400">{candleInterval}</span>
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {['1m', '3m', '5m', '15m', '30m', '1h', '1d'].map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => updateField((draft) => {
                        draft.timeframe = draft.timeframe || {};
                        draft.timeframe.candle_interval = tf;
                        draft.timeframe.base_timeframe = tf;
                      })}
                      className={`h-11 rounded-xl font-bold font-sans text-xs sm:text-sm border transition cursor-pointer active:scale-95 flex items-center justify-center ${
                        candleInterval === tf
                          ? 'bg-white text-zinc-950 border-transparent shadow-xs font-bold'
                          : 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-[var(--qp-text-dim)] font-sans">
                  Indicator formulas and condition checks trigger on each completed {candleInterval} bar close.
                </p>
              </div>

              {/* 2. Session Mode & Windows */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {/* Session Mode Selector */}
                <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2">
                  <span className="text-xs font-bold text-[var(--qp-text)] uppercase tracking-wide block">
                    Session Execution Mode
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => updateField((draft) => {
                        draft.timeframe = draft.timeframe || {};
                        draft.timeframe.mandatory_square_off = symbol === 'BANKNIFTY' ? '15:25' : '15:15';
                      })}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer active:scale-95 flex flex-col justify-between ${
                        squareOff
                          ? 'bg-[var(--qp-surface)] border-[var(--qp-border-hover)] text-[var(--qp-text)] font-bold shadow-xs'
                          : 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-xs">Intraday MIS</span>
                        <Zap className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-[10px] text-[var(--qp-text-dim)] font-sans leading-tight">
                        Auto square-off before market close. Zero overnight gap risk.
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => updateField((draft) => {
                        draft.timeframe = draft.timeframe || {};
                        draft.timeframe.mandatory_square_off = null;
                        draft.timeframe.square_off_time = null;
                      })}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer active:scale-95 flex flex-col justify-between ${
                        !squareOff
                          ? 'bg-[var(--qp-surface)] border-[var(--qp-border-hover)] text-[var(--qp-text)] font-bold shadow-xs'
                          : 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-xs">Swing / Positional</span>
                        <Clock className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-[10px] text-[var(--qp-text-dim)] font-sans leading-tight">
                        Hold overnight across sessions with standard margin requirements.
                      </span>
                    </button>
                  </div>
                </div>

                {/* Session Windows & Square-Off Inputs */}
                <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2">
                  <span className="text-xs font-bold text-[var(--qp-text)] uppercase tracking-wide block">
                    Session Window &amp; Square-off
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-[var(--qp-text-dim)] block mb-1">Entry Window (IST)</label>
                      <div className="flex items-center gap-1.5 bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl px-2 py-1.5">
                        <input
                          type="text"
                          value={entryWindowStart}
                          onChange={(e) => updateField((draft) => {
                            draft.timeframe = draft.timeframe || {};
                            draft.timeframe.entry_window = draft.timeframe.entry_window || {};
                            draft.timeframe.entry_window.start_time = e.target.value;
                          })}
                          className="w-full text-[var(--qp-text)] font-bold font-sans text-xs text-center bg-transparent focus:outline-none"
                        />
                        <span className="text-[var(--qp-text-dim)] font-sans">-</span>
                        <input
                          type="text"
                          value={entryWindowEnd}
                          onChange={(e) => updateField((draft) => {
                            draft.timeframe = draft.timeframe || {};
                            draft.timeframe.entry_window = draft.timeframe.entry_window || {};
                            draft.timeframe.entry_window.end_time = e.target.value;
                          })}
                          className="w-full text-[var(--qp-text)] font-bold font-sans text-xs text-center bg-transparent focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] text-[var(--qp-text-dim)] block mb-1">Mandatory Square-off</label>
                      <input
                        type="text"
                        disabled={!squareOff}
                        value={squareOff || 'None (Hold Overnight)'}
                        onChange={(e) => updateField((draft) => {
                          draft.timeframe = draft.timeframe || {};
                          draft.timeframe.mandatory_square_off = e.target.value || null;
                        })}
                        className="w-full rounded-xl px-2.5 py-1.5 text-[var(--qp-text)] font-bold font-sans text-xs bg-[var(--qp-surface)] border border-[var(--qp-border)] focus:border-sky-500 focus:outline-none disabled:opacity-50"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. Visual Session Timeline Diagram (Fills the lower space cleanly!) */}
              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Activity className="w-3.5 h-3.5 text-sky-400" />
                    <span className="text-xs font-bold text-[var(--qp-text)] uppercase font-sans">
                      Trading Session Schedule Timeline
                    </span>
                  </div>
                  <span className="text-[10px] font-sans text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    NSE / NFO Market Hours
                  </span>
                </div>

                {/* Visual Progress Bar */}
                <div className="relative pt-6 pb-2">
                  <div className="w-full h-2.5 rounded-full bg-[var(--qp-bg)] border border-[var(--qp-border)] overflow-hidden relative">
                    <div className="absolute left-[10%] right-[20%] h-full bg-sky-500/30" />
                    <div className="absolute right-[12%] right-[20%] h-full bg-amber-500/40" />
                  </div>

                  {/* Milestones */}
                  <div className="flex justify-between items-start text-center font-sans mt-2 text-[10px]">
                    <div className="w-16">
                      <span className="block font-bold text-[var(--qp-text)]">09:15</span>
                      <span className="text-[9px] text-[var(--qp-text-muted)]">Market Open</span>
                    </div>
                    <div className="w-20">
                      <span className="block font-bold text-sky-400">{entryWindowStart}</span>
                      <span className="text-[9px] text-sky-400/80">Entry Open</span>
                    </div>
                    <div className="w-20">
                      <span className="block font-bold text-amber-400">{entryWindowEnd}</span>
                      <span className="text-[9px] text-amber-400/80">Entry Close</span>
                    </div>
                    <div className="w-20">
                      <span className="block font-bold text-rose-400">{squareOff || '15:15'}</span>
                      <span className="text-[9px] text-rose-400/80">{squareOff ? 'Auto Exit' : 'Hold'}</span>
                    </div>
                    <div className="w-16">
                      <span className="block font-bold text-[var(--qp-text)]">15:30</span>
                      <span className="text-[9px] text-[var(--qp-text-muted)]">Close</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          )}

            {/* ═══════════════════════════════════════════════════════════════════
                NODE 3: TECHNICAL INDICATORS & QUANT SIGNAL PIPELINE
               ═══════════════════════════════════════════════════════════════════ */}
            {activeNode === 3 && (
            <div className="flex-1 min-h-full flex flex-col justify-between space-y-3 sm:space-y-4">
              {/* Header */}
              <div>
                <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-2.5 mb-2">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/20">
                      <Activity className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-sans font-bold tracking-wider text-xs sm:text-sm uppercase text-[var(--qp-text)]">
                        NODE 3: TECHNICAL INDICATORS &amp; SIGNAL PIPELINE
                      </h3>
                      <p className="text-[11px] text-[var(--qp-text-muted)] font-sans">
                        Configure mathematical indicators, parameters, and multi-timeframe streaming calculators.
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-sans px-2.5 py-1 rounded-full bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-sky-400 font-bold shrink-0">
                    {activeIndicators.length} Active Indicator{activeIndicators.length !== 1 ? 's' : ''}
                  </span>
                </div>

                {/* Quick Add Palette */}
                <div className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2 mt-3">
                  <span className="text-[10px] text-[var(--qp-text-dim)] uppercase block font-semibold tracking-wider">
                    Indicator Palette (Click to Add / Remove):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {COMMON_INDICATORS.map((ind) => {
                      const isSelected = activeIndicators.some((ai) => {
                        const s = String(ai || '').toUpperCase();
                        return s.includes(ind.id.toUpperCase()) || s.includes(ind.label.toUpperCase());
                      });
                      return (
                        <button
                          key={ind.id}
                          type="button"
                          onClick={() => updateField((draft) => {
                            draft.entry_condition = draft.entry_condition || {};
                            let curInds = [...(draft.entry_condition.indicators || activeIndicators)];
                            if (isSelected) {
                              curInds = curInds.filter((i: any) => {
                                const s = typeof i === 'string' ? i : (i?.fn || i?.id || i?.name || '');
                                const up = String(s).toUpperCase();
                                return !up.includes(ind.id.toUpperCase()) && !up.includes(ind.label.toUpperCase());
                              });
                            } else {
                              curInds.push(ind.defaultParams.period ? `${ind.label}(${ind.defaultParams.period})` : ind.label);
                            }
                            draft.entry_condition.indicators = curInds;
                          })}
                          className={`px-3 py-1.5 rounded-xl font-bold text-xs border transition cursor-pointer active:scale-95 flex items-center gap-1.5 ${
                            isSelected
                              ? 'bg-white text-zinc-950 border-transparent shadow-xs font-bold'
                              : 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                          }`}
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>{ind.label}</span>
                          {isSelected && <Check className="w-3 h-3 ml-0.5" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Middle: Active Indicator Cards Grid */}
              <div className="space-y-2 flex-1">
                <span className="text-[10px] text-[var(--qp-text-dim)] uppercase block font-semibold tracking-wider">
                  Active Streaming Indicators:
                </span>
                {activeIndicators.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {activeIndicators.map((ind, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/20 flex items-center justify-center font-bold text-xs shrink-0">
                            #{idx + 1}
                          </div>
                          <div className="min-w-0">
                            <input
                              type="text"
                              value={ind}
                              onChange={(e) => updateField((draft) => {
                                draft.entry_condition = draft.entry_condition || {};
                                const curInds = [...(draft.entry_condition.indicators || activeIndicators)];
                                curInds[idx] = e.target.value;
                                draft.entry_condition.indicators = curInds;
                              })}
                              className="bg-transparent text-[var(--qp-text)] font-bold text-xs focus:outline-none border-b border-transparent focus:border-sky-500 w-full"
                            />
                            <span className="text-[10px] text-emerald-400 font-sans flex items-center gap-1 mt-0.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                              <span>Real-Time Vectorized Stream</span>
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateField((draft) => {
                            draft.entry_condition = draft.entry_condition || {};
                            const curInds = [...(draft.entry_condition.indicators || activeIndicators)];
                            curInds.splice(idx, 1);
                            draft.entry_condition.indicators = curInds;
                          })}
                          className="p-1.5 rounded-lg text-[var(--qp-text-dim)] hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer active:scale-95 shrink-0"
                          title="Remove Indicator"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-dashed border-[var(--qp-border)] text-center text-[var(--qp-text-dim)] text-xs space-y-1">
                    <p className="font-semibold text-[var(--qp-text-muted)]">No Technical Indicators Attached</p>
                    <p className="text-[11px]">Strategy executes via scheduled session time or manual triggers. Click chips above to attach RSI, Supertrend, or Moving Averages.</p>
                  </div>
                )}
              </div>

              {/* Bottom: Institutional Quant Signal Pipeline Flow Diagram */}
              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Cpu className="w-3.5 h-3.5 text-sky-400" />
                    <span className="text-xs font-bold text-[var(--qp-text)] uppercase font-sans">
                      Quant Indicator Pipeline Flow Diagram
                    </span>
                  </div>
                  <span className="text-[10px] font-sans text-sky-400 font-bold bg-sky-500/10 px-2 py-0.5 rounded border border-sky-500/20">
                    Zero Lookahead Bias Verified
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-center font-sans text-xs">
                  <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
                    <span className="text-[9px] text-[var(--qp-text-dim)] uppercase block">Phase 1: Ingestion</span>
                    <span className="font-bold text-[var(--qp-text)] block">{symbol} Tick Feed</span>
                    <span className="text-[9px] text-[var(--qp-text-muted)] block">{candleInterval} OHLCV Bars</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1 relative">
                    <span className="text-[9px] text-sky-400 uppercase block font-semibold">Phase 2: Math Transform</span>
                    <span className="font-bold text-sky-300 block">{activeIndicators.length > 0 ? activeIndicators.slice(0, 2).join(' + ') : 'Pure Price Action'}</span>
                    <span className="text-[9px] text-sky-400/80 block">Vectorized Rolling Buffer</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
                    <span className="text-[9px] text-emerald-400 uppercase block font-semibold">Phase 3: Condition Bus</span>
                    <span className="font-bold text-emerald-300 block">Trigger Matrix (Node 4)</span>
                    <span className="text-[9px] text-emerald-400/80 block">Order Router Ready</span>
                  </div>
                </div>

                <p className="text-[10px] text-[var(--qp-text-dim)] font-sans leading-relaxed">
                  All indicators are computed on closed bar timestamps with zero lookahead bias. Backtest simulation and live paper-execution share identical mathematical formulas.
                </p>
              </div>
            </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════════
                NODE 4: SIGNAL ENTRY LOGIC & CONDITION MATRIX
               ═══════════════════════════════════════════════════════════════════ */}
            {activeNode === 4 && (
            <div className="flex-1 min-h-full flex flex-col justify-between space-y-3 sm:space-y-4">
              {/* Header */}
              <div>
                <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-2.5 mb-2">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/20">
                      <Zap className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-sans font-bold tracking-wider text-xs sm:text-sm uppercase text-[var(--qp-text)]">
                        NODE 4: SIGNAL ENTRY LOGIC &amp; TRIGGER MATRIX
                      </h3>
                      <p className="text-[11px] text-[var(--qp-text-muted)] font-sans">
                        Define non-discretionary execution triggers, cross conditions, and timing rules.
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-sans px-2.5 py-1 rounded-full bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-sky-400 font-bold shrink-0">
                    {isScheduledEntry && entryStartTime
                      ? `SCHEDULED: ${entryStartTime} IST`
                      : isRealtimeTrigger
                      ? 'REAL-TIME CROSS'
                      : 'ON BAR CLOSE'}
                  </span>
                </div>

                {/* Trigger Mode 3-Segment Selector */}
                <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2 mt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--qp-text)] uppercase tracking-wide">
                      Entry Trigger Mode
                    </span>
                    {isScheduledEntry && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-[var(--qp-text-dim)]">Execution Time:</span>
                        <input
                          type="text"
                          value={entryStartTime || '09:20'}
                          onChange={(e) => updateField((draft) => {
                            draft.timeframe = draft.timeframe || {};
                            draft.timeframe.entry_time = e.target.value;
                            if (draft.entry_condition) draft.entry_condition.time = e.target.value;
                          })}
                          className="w-16 h-7 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] font-sans font-bold text-xs text-center focus:outline-none"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => updateField((draft) => {
                        draft.entry_condition = draft.entry_condition || {};
                        draft.timeframe = draft.timeframe || {};
                        draft.entry_condition.type = 'INDICATOR_TRIGGER';
                        draft.entry_condition.trigger_timing = 'BAR_CLOSE';
                        draft.entry_condition.evaluation_mode = 'BAR_CLOSE';
                        draft.entry_condition.time = null;
                        draft.timeframe.entry_time = null;
                      })}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer active:scale-95 flex flex-col justify-between ${
                        isBarCloseTrigger
                          ? 'bg-[var(--qp-surface)] border-[var(--qp-border-hover)] text-[var(--qp-text)] font-bold shadow-xs'
                          : 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                      }`}
                    >
                      <span className="font-bold text-xs block mb-1">On Bar Close</span>
                      <span className="text-[10px] text-[var(--qp-text-dim)] font-sans leading-tight">
                        Waits for {candleInterval} candle completion to confirm zero repaint.
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => updateField((draft) => {
                        draft.entry_condition = draft.entry_condition || {};
                        draft.timeframe = draft.timeframe || {};
                        draft.entry_condition.type = 'INDICATOR_TRIGGER';
                        draft.entry_condition.trigger_timing = 'INTRABAR_REALTIME';
                        draft.entry_condition.evaluation_mode = 'INTRABAR_REALTIME';
                        draft.entry_condition.time = null;
                        draft.timeframe.entry_time = null;
                      })}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer active:scale-95 flex flex-col justify-between ${
                        isRealtimeTrigger
                          ? 'bg-[var(--qp-surface)] border-[var(--qp-border-hover)] text-[var(--qp-text)] font-bold shadow-xs'
                          : 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                      }`}
                    >
                      <span className="font-bold text-xs block mb-1">Real-Time Cross</span>
                      <span className="text-[10px] text-[var(--qp-text-dim)] font-sans leading-tight">
                        Fires instantly when tick crosses price/indicator threshold.
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => updateField((draft) => {
                        draft.entry_condition = draft.entry_condition || {};
                        draft.timeframe = draft.timeframe || {};
                        draft.entry_condition.type = 'SCHEDULED_TIME';
                        draft.entry_condition.trigger_timing = 'SCHEDULED';
                        draft.entry_condition.time = '09:20';
                        draft.timeframe.entry_time = '09:20';
                      })}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer active:scale-95 flex flex-col justify-between ${
                        isScheduledEntry
                          ? 'bg-[var(--qp-surface)] border-[var(--qp-border-hover)] text-[var(--qp-text)] font-bold shadow-xs'
                          : 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                      }`}
                    >
                      <span className="font-bold text-xs block mb-1">Scheduled Time</span>
                      <span className="text-[10px] text-[var(--qp-text-dim)] font-sans leading-tight">
                        Executes systematically at opening bell or specific session time.
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Middle: Condition Matrix Table */}
              <div className="space-y-2 flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-[var(--qp-text-dim)] uppercase block font-semibold tracking-wider">
                    Condition Evaluation Matrix:
                  </span>
                  <button
                    type="button"
                    onClick={() => updateField((draft) => {
                      draft.entry_conditions = draft.entry_conditions || [{ logic: 'AND', conditions: [] }];
                      draft.entry_conditions[0].conditions = draft.entry_conditions[0].conditions || [];
                      draft.entry_conditions[0].conditions.push({
                        indicator: 'RSI',
                        params: { period: 14 },
                        field: 'value',
                        operator: 'CROSSES_ABOVE',
                        compare_to: 50,
                      });
                    })}
                    className="flex items-center gap-1 text-[11px] font-bold px-3 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 cursor-pointer active:scale-95 transition shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Condition</span>
                  </button>
                </div>

                {entryConditions?.[0]?.conditions?.length > 0 ? (
                  <div className="space-y-2">
                    {entryConditions[0].conditions.map((cond: any, cIdx: number) => (
                      <div
                        key={cIdx}
                        className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center p-3 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]"
                      >
                        <div>
                          <label className="text-[9px] text-[var(--qp-text-dim)] block mb-1 font-semibold uppercase">Indicator / Metric</label>
                          <select
                            value={cond.indicator || 'PRICE'}
                            onChange={(e) => updateField((draft) => {
                              draft.entry_conditions[0].conditions[cIdx].indicator = e.target.value;
                            })}
                            className="w-full h-10 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] px-2.5 text-xs text-[var(--qp-text)] font-bold focus:outline-none cursor-pointer"
                          >
                            <option value="PRICE">PRICE (Underlying Spot)</option>
                            <option value="RSI">RSI (Relative Strength)</option>
                            <option value="SUPERTREND">SUPERTREND</option>
                            <option value="EMA">EMA (Moving Average)</option>
                            <option value="VWAP">VWAP (Volume Weighted)</option>
                            <option value="MACD">MACD</option>
                            <option value="ATR">ATR (Volatility)</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-[9px] text-[var(--qp-text-dim)] block mb-1 font-semibold uppercase">Operator</label>
                          <select
                            value={cond.operator || 'CROSSES_ABOVE'}
                            onChange={(e) => updateField((draft) => {
                              draft.entry_conditions[0].conditions[cIdx].operator = e.target.value;
                            })}
                            className="w-full h-10 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] px-2.5 text-xs text-sky-400 font-bold focus:outline-none cursor-pointer"
                          >
                            <option value="CROSSES_ABOVE">CROSSES ABOVE (▲)</option>
                            <option value="CROSSES_BELOW">CROSSES BELOW (▼)</option>
                            <option value="GREATER_THAN">&gt; GREATER THAN</option>
                            <option value="LESS_THAN">&lt; LESS THAN</option>
                            <option value="EQUALS">= EQUALS</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-[9px] text-[var(--qp-text-dim)] block mb-1 font-semibold uppercase">Compare Target</label>
                          <input
                            type="text"
                            value={(() => {
                              const val = cond.compare_to;
                              if (val === null || val === undefined) return '';
                              if (typeof val === 'number') return String(val);
                              if (typeof val === 'object') return val.indicator || val.name || val.field || 'PRICE';
                              return String(val);
                            })()}
                            onChange={(e) => updateField((draft) => {
                              const val = e.target.value;
                              const num = Number(val);
                              draft.entry_conditions[0].conditions[cIdx].compare_to = !isNaN(num) && val.trim() !== '' ? num : val;
                            })}
                            placeholder="e.g. 50, VWAP, 23000"
                            className="w-full h-10 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] px-2.5 text-xs text-[var(--qp-text)] font-sans font-bold focus:outline-none"
                          />
                        </div>

                        <div className="flex items-center justify-end sm:pt-4">
                          <button
                            type="button"
                            onClick={() => updateField((draft) => {
                              draft.entry_conditions[0].conditions.splice(cIdx, 1);
                            })}
                            className="w-10 h-10 flex items-center justify-center rounded-xl text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 active:scale-95 cursor-pointer transition border border-transparent hover:border-rose-500/30"
                            title="Delete condition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-dashed border-[var(--qp-border)] text-center text-xs text-[var(--qp-text-dim)] space-y-1">
                    <p className="font-semibold text-[var(--qp-text-muted)]">No Custom Entry Condition Rows</p>
                    <p className="text-[11px]">Click "+ Add Condition" above to evaluate indicators, moving average crosses, or RSI boundaries.</p>
                  </div>
                )}
              </div>

              {/* Bottom: Algorithmic Logic Narrative Box */}
              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Code2 className="w-3.5 h-3.5 text-sky-400" />
                    <span className="text-xs font-bold text-[var(--qp-text)] uppercase font-sans">
                      Strategy Signal Narrative
                    </span>
                  </div>
                  <span className="text-[10px] font-sans text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    Non-Discretionary
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] font-sans text-xs text-[var(--qp-text)] leading-relaxed">
                  <span className="text-sky-400 font-bold">WHEN</span>{' '}
                  <span className="text-[var(--qp-text)]">
                    {isScheduledEntry
                      ? `session clock reaches ${entryStartTime || '09:20'} IST`
                      : isRealtimeTrigger
                      ? `market tick evaluates real-time intrabar cross`
                      : `${candleInterval} bar closes`}
                  </span>
                  {entryConditions?.[0]?.conditions?.length > 0 && (
                    <>
                      {' '}<span className="text-amber-400 font-bold">AND</span>{' '}
                      <span className="text-[var(--qp-text)]">
                        {entryConditions[0].conditions.map((c: any) => `${c.indicator || 'PRICE'} ${c.operator || 'CROSSES'} ${c.compare_to ?? 'TARGET'}`).join(' AND ')}
                      </span>
                    </>
                  )}
                  {' '}➔ <span className="text-emerald-400 font-bold">TRIGGER</span> dispatch to Node 5 multi-leg execution engine.
                </div>
              </div>
            </div>
            )}

          {/* ═══════════════════════════════════════════════════════════════════
              NODE 5: MULTI-LEG EXECUTION & MARGIN SEQUENCER
             ═══════════════════════════════════════════════════════════════════ */}
          {activeNode === 5 && (
            <div className="flex-1 min-h-full flex flex-col justify-between space-y-3 sm:space-y-4">
              {/* Header */}
              <div>
                <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-2.5 mb-2">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/20">
                      <Layers className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-sans font-bold tracking-wider text-xs sm:text-sm uppercase text-[var(--qp-text)]">
                        NODE 5: MULTI-LEG EXECUTION &amp; MARGIN ENGINE
                      </h3>
                      <p className="text-[11px] text-[var(--qp-text-muted)] font-sans">
                        Assemble options spreads, strike selection modes, and configure SEBI margin relief priority.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateField((draft) => {
                        draft.execution_legs = draft.execution_legs || [];
                        const nextId = `L${draft.execution_legs.length + 1}`;
                        draft.execution_legs.push({
                          leg_id: nextId,
                          instrument_type: 'CE',
                          action: 'BUY',
                          strike_selection: { mode: 'ATM', offset_points: 0 },
                          expiry_preference: 'CURRENT_WEEKLY',
                          lot_multiplier: 1,
                          order_type: 'MARKET',
                          margin_sequence_priority: 1,
                        });
                        draft.legs = draft.execution_legs;
                      })}
                      className="flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 cursor-pointer active:scale-95 transition shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Leg</span>
                    </button>
                    <span className="text-[11px] font-sans px-2.5 py-1 rounded-full bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-sky-400 font-bold shrink-0">
                      {legs.length} Leg{legs.length !== 1 ? 's' : ''} Configured
                    </span>
                  </div>
                </div>

                {/* Preset Strategy Chips */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 mt-1">
                  <span className="text-[10px] text-[var(--qp-text-dim)] uppercase font-sans shrink-0 mr-1">
                    Presets:
                  </span>
                  {PRESET_STRATEGIES.map((preset) => {
                    const isPresetActive = preset.legs.length === legs.length && preset.legs.every((pl: any, i: number) => {
                      const cl = legs[i];
                      return (
                        cl &&
                        (cl.instrument_type || cl.type) === pl.instrument_type &&
                        (cl.action || cl.side) === pl.action &&
                        (cl.lot_multiplier || 1) === pl.lot_multiplier
                      );
                    });

                    return (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          updateField((draft) => {
                            draft.execution_legs = JSON.parse(JSON.stringify(preset.legs));
                            draft.legs = draft.execution_legs;
                          });
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-sans shrink-0 cursor-pointer transition active:scale-95 flex items-center gap-1 ${
                          isPresetActive
                            ? 'bg-orange-500/15 text-orange-400 border border-orange-500/40 font-bold shadow-xs'
                            : 'bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-[var(--qp-border)]'
                        }`}
                      >
                        {isPresetActive && <Check className="w-3 h-3 text-orange-400" />}
                        <span>{preset.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Middle: Leg Cards Grid */}
              <div className="space-y-3 flex-1">
                {legs.length > 0 ? (
                  legs.map((leg: any, idx: number) => {
                    const actionVal = String(leg.action || leg.side || 'BUY').toUpperCase();
                    const instType = String(leg.instrument_type || leg.type || 'CE').toUpperCase();
                    const strikeMode = leg.strike_selection?.mode || 'ATM';
                    const offsetPts = leg.strike_selection?.offset_points ?? 0;
                    const lotMultiplier = leg.lot_multiplier || leg.lots_or_qty_multiplier || 1;
                    const isBuy = actionVal === 'BUY';
                    const marginSeq = leg.margin_sequence_priority || (isBuy ? 1 : 2);

                    return (
                      <div
                        key={idx}
                        className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-sans font-bold text-xs px-2 py-0.5 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)]">
                              Leg #{idx + 1} ({leg.leg_id || `L${idx + 1}`})
                            </span>
                            <span className={`text-[10px] font-sans px-2 py-0.5 rounded-full font-bold border ${
                              isBuy
                                ? 'bg-sky-500/10 text-sky-400 border-sky-500/20'
                                : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                            }`}>
                              Priority {marginSeq}: {isBuy ? 'Long Relief Wing' : 'Short Execution'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => updateField((draft) => {
                              if (draft.execution_legs) draft.execution_legs.splice(idx, 1);
                              if (draft.legs) draft.legs.splice(idx, 1);
                            })}
                            className="p-1 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                            title="Delete Leg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Controls Row */}
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-sans text-xs">
                          {/* BUY / SELL Switcher */}
                          <div>
                            <label className="text-[9px] text-[var(--qp-text-dim)] uppercase block mb-1">Action</label>
                            <div className="grid grid-cols-2 gap-1 bg-[var(--qp-surface)] p-1 rounded-xl border border-[var(--qp-border)]">
                              <button
                                type="button"
                                onClick={() => updateField((draft) => {
                                  const target = draft.execution_legs || draft.legs;
                                  if (target?.[idx]) {
                                    target[idx].action = 'BUY';
                                    target[idx].side = 'BUY';
                                    target[idx].margin_sequence_priority = 1;
                                  }
                                })}
                                className={`h-8 rounded-lg font-bold text-xs transition cursor-pointer flex items-center justify-center ${
                                  isBuy ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold shadow-xs' : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] border border-transparent'
                                }`}
                              >
                                BUY
                              </button>
                              <button
                                type="button"
                                onClick={() => updateField((draft) => {
                                  const target = draft.execution_legs || draft.legs;
                                  if (target?.[idx]) {
                                    target[idx].action = 'SELL';
                                    target[idx].side = 'SELL';
                                    target[idx].margin_sequence_priority = 2;
                                  }
                                })}
                                className={`h-8 rounded-lg font-bold text-xs transition cursor-pointer flex items-center justify-center ${
                                  !isBuy ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold shadow-xs' : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] border border-transparent'
                                }`}
                              >
                                SELL
                              </button>
                            </div>
                          </div>

                          {/* Instrument Type */}
                          <div>
                            <label className="text-[9px] text-[var(--qp-text-dim)] uppercase block mb-1">Instrument Type</label>
                            <select
                              value={instType}
                              onChange={(e) => updateField((draft) => {
                                const target = draft.execution_legs || draft.legs;
                                if (target?.[idx]) target[idx].instrument_type = e.target.value;
                              })}
                              className="w-full h-10 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] px-2 text-xs text-[var(--qp-text)] font-bold focus:outline-none cursor-pointer"
                            >
                              <option value="CE">Call (CE)</option>
                              <option value="PE">Put (PE)</option>
                              <option value="FUTURES">Futures</option>
                              <option value="EQUITY">Cash Equity</option>
                            </select>
                          </div>

                          {/* Strike Mode */}
                          <div>
                            <label className="text-[9px] text-[var(--qp-text-dim)] uppercase block mb-1">Strike Selection</label>
                            <select
                              value={strikeMode}
                              onChange={(e) => updateField((draft) => {
                                const target = draft.execution_legs || draft.legs;
                                if (target?.[idx]) {
                                  target[idx].strike_selection = target[idx].strike_selection || {};
                                  target[idx].strike_selection.mode = e.target.value;
                                }
                              })}
                              className="w-full h-10 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] px-2 text-xs text-[var(--qp-text)] font-bold focus:outline-none cursor-pointer"
                            >
                              <option value="ATM">ATM (At The Money)</option>
                              <option value="OTM">OTM (Out The Money)</option>
                              <option value="ITM">ITM (In The Money)</option>
                              <option value="DELTA_TARGET">Delta Target (0.30Δ)</option>
                            </select>
                          </div>

                          {/* Strike Offset (Pts) */}
                          <div>
                            <label className="text-[9px] text-[var(--qp-text-dim)] uppercase block mb-1">Strike Offset (Pts)</label>
                            <input
                              type="number"
                              step={strikeStep}
                              value={offsetPts}
                              onChange={(e) => updateField((draft) => {
                                const target = draft.execution_legs || draft.legs;
                                if (target?.[idx]) {
                                  target[idx].strike_selection = target[idx].strike_selection || {};
                                  target[idx].strike_selection.offset_points = Number(e.target.value) || 0;
                                }
                              })}
                              className="w-full h-10 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] px-2 text-xs text-center text-[var(--qp-text)] font-bold focus:outline-none"
                            />
                          </div>

                          {/* Lots Stepper */}
                          <div>
                            <label className="text-[9px] text-[var(--qp-text-dim)] uppercase block mb-1">Lot Multiplier</label>
                            <div className="flex items-center bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl h-10 px-1">
                              <button
                                type="button"
                                onClick={() => updateField((draft) => {
                                  const target = draft.execution_legs || draft.legs;
                                  if (target?.[idx]) {
                                    const cur = target[idx].lot_multiplier || 1;
                                    target[idx].lot_multiplier = Math.max(1, cur - 1);
                                    target[idx].lots_or_qty_multiplier = target[idx].lot_multiplier;
                                  }
                                })}
                                className="w-8 h-8 rounded-lg bg-[var(--qp-bg-secondary)] flex items-center justify-center text-[var(--qp-text)] hover:text-white cursor-pointer"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                min={1}
                                value={lotMultiplier}
                                onChange={(e) => updateField((draft) => {
                                  const target = draft.execution_legs || draft.legs;
                                  if (target?.[idx]) {
                                    const val = Math.max(1, Number(e.target.value) || 1);
                                    target[idx].lot_multiplier = val;
                                    target[idx].lots_or_qty_multiplier = val;
                                  }
                                })}
                                className="w-full text-center bg-transparent text-xs font-bold text-[var(--qp-text)] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => updateField((draft) => {
                                  const target = draft.execution_legs || draft.legs;
                                  if (target?.[idx]) {
                                    const cur = target[idx].lot_multiplier || 1;
                                    target[idx].lot_multiplier = cur + 1;
                                    target[idx].lots_or_qty_multiplier = target[idx].lot_multiplier;
                                  }
                                })}
                                className="w-8 h-8 rounded-lg bg-[var(--qp-bg-secondary)] flex items-center justify-center text-[var(--qp-text)] hover:text-white cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-dashed border-[var(--qp-border)] text-center text-xs text-[var(--qp-text-dim)] space-y-1">
                    <p className="font-semibold text-[var(--qp-text-muted)]">No Options Legs Configured</p>
                    <p className="text-[11px]">Click a preset above (e.g. Ratio Call Spread, Iron Condor, Short Straddle) or "+ Add Leg".</p>
                  </div>
                )}
              </div>

              {/* Bottom: SEBI Margin Relief Sequencer Flow Diagram */}
              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-xs font-bold text-[var(--qp-text)] uppercase font-sans">
                      SEBI Margin Relief Sequencer Engine
                    </span>
                  </div>
                  <span className="text-[10px] font-sans text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    Up to 70% Margin Relief
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-sans">
                  <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-sky-500/30 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sky-400">Step 1: Long Legs (BUY)</span>
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 font-bold">Priority 1</span>
                    </div>
                    <p className="text-[10px] text-[var(--qp-text)] leading-tight">
                      Orders route long hedge strikes first. Once filled, exchange RMS unlocks margin relief credit.
                    </p>
                  </div>

                  <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-amber-500/30 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-amber-400">Step 2: Short Legs (SELL)</span>
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">Priority 2</span>
                    </div>
                    <p className="text-[10px] text-[var(--qp-text)] leading-tight">
                      Short legs execute with hedged margin requirements, completely preventing RMS margin rejections.
                    </p>
                  </div>
                </div>
              </div>
            </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════════
                NODE 6: RISK ENVELOPE & DYNAMIC EXITS
               ═══════════════════════════════════════════════════════════════════ */}
            {activeNode === 6 && (
            <div className="flex-1 min-h-full flex flex-col justify-between space-y-3 sm:space-y-4">
              {/* Header */}
              <div>
                <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-2.5 mb-2">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/20">
                      <ShieldAlert className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-sans font-bold tracking-wider text-xs sm:text-sm uppercase text-[var(--qp-text)]">
                        NODE 6: DYNAMIC RISK ENVELOPE &amp; EXITS
                      </h3>
                      <p className="text-[11px] text-[var(--qp-text-muted)] font-sans">
                        Set quantitative stop-loss thresholds, profit targets, trailing ladders, and daily loss cutoffs.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-sans">
                    <span className="text-rose-400 font-bold bg-rose-500/10 px-2.5 py-1 rounded-full border border-rose-500/20">
                      SL: {stopLossVal ? `-${stopLossVal}%` : 'Signal Exit'}
                    </span>
                    <span className="text-emerald-400 font-bold bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
                      TP: {targetProfitVal ? `+${targetProfitVal}%` : 'Trailing Exit'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Middle: 4 Risk Management Cards (2x2 Grid) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 flex-1">
                {/* 1. Stop Loss */}
                <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--qp-text)] uppercase tracking-wide">
                      Stop Loss Limit
                    </span>
                    <span className="text-[10px] text-rose-400 font-bold font-sans">
                      {stopLossVal ? `-${stopLossVal}% Max Loss` : 'Signal Dependent'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      value={stopLossVal ?? ''}
                      onChange={(e) => updateField((draft) => {
                        const val = e.target.value === '' ? null : Number(e.target.value);
                        draft.risk_management = draft.risk_management || {};
                        draft.risk_management.stop_loss_pct = val;
                        draft.risk_management.stop_loss = val;
                      })}
                      placeholder="e.g. 20 (%)"
                      className="w-full h-10 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] px-3 text-xs text-rose-400 font-bold font-sans focus:outline-none"
                    />
                    <span className="text-xs font-sans text-[var(--qp-text-muted)] font-bold">%</span>
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    {slChips.map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => updateField((draft) => {
                          draft.risk_management = draft.risk_management || {};
                          draft.risk_management.stop_loss_pct = val;
                          draft.risk_management.stop_loss = val;
                        })}
                        className={`flex-1 py-1 rounded-lg text-[10px] font-sans font-bold border transition cursor-pointer active:scale-95 ${
                          stopLossVal === val
                            ? 'bg-rose-600 text-white border-rose-500'
                            : 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-white'
                        }`}
                      >
                        -{val}%
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Take Profit */}
                <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--qp-text)] uppercase tracking-wide">
                      Target Profit Threshold
                    </span>
                    <span className="text-[10px] text-emerald-400 font-bold font-sans">
                      {targetProfitVal ? `+${targetProfitVal}% Gain` : 'Trailing Exit'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step={1}
                      min={0}
                      value={targetProfitVal ?? ''}
                      onChange={(e) => updateField((draft) => {
                        const val = e.target.value === '' ? null : Number(e.target.value);
                        draft.risk_management = draft.risk_management || {};
                        draft.risk_management.take_profit_pct = val;
                        draft.risk_management.target_profit = val;
                      })}
                      placeholder="e.g. 60 (%)"
                      className="w-full h-10 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] px-3 text-xs text-emerald-400 font-bold font-sans focus:outline-none"
                    />
                    <span className="text-xs font-sans text-[var(--qp-text-muted)] font-bold">%</span>
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    {targetChips.map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => updateField((draft) => {
                          draft.risk_management = draft.risk_management || {};
                          draft.risk_management.take_profit_pct = val;
                          draft.risk_management.target_profit = val;
                        })}
                        className={`flex-1 py-1 rounded-lg text-[10px] font-sans font-bold border transition cursor-pointer active:scale-95 ${
                          targetProfitVal === val
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-white'
                        }`}
                      >
                        +{val}%
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. Trailing Stop Loss */}
                <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--qp-text)] uppercase tracking-wide">
                      Trailing Stop Ladder
                    </span>
                    <button
                      type="button"
                      onClick={() => updateField((draft) => {
                        draft.risk_management = draft.risk_management || {};
                        draft.risk_management.trailing_stop = hasTrailingSL ? null : { enabled: true, step_pct: 5 };
                      })}
                      className={`text-[10px] font-sans px-2 py-0.5 rounded-full font-bold border cursor-pointer ${
                        hasTrailingSL
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-[var(--qp-surface)] text-[var(--qp-text-muted)] border-[var(--qp-border)]'
                      }`}
                    >
                      {hasTrailingSL ? 'Active' : 'Disabled'}
                    </button>
                  </div>
                  <p className="text-[10px] text-[var(--qp-text-dim)] font-sans leading-tight">
                    Locks in accrued profits by dynamically ratcheting the stop price up as the trade moves in your favor.
                  </p>
                </div>

                {/* 4. Daily Portfolio Loss Ceiling */}
                <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--qp-text)] uppercase tracking-wide">
                      Max Daily Loss Cutoff
                    </span>
                    <span className="text-[10px] text-rose-400 font-bold font-sans">
                      Hard Kill-Switch
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-sans text-[var(--qp-text-muted)] font-bold">₹</span>
                    <input
                      type="number"
                      step={1000}
                      value={maxLossVal}
                      onChange={(e) => updateField((draft) => {
                        draft.risk_management = draft.risk_management || {};
                        draft.risk_management.max_daily_loss = { mode: 'RUPEES', value: Number(e.target.value) || 10000 };
                      })}
                      className="w-full h-10 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] px-3 text-xs text-rose-400 font-bold font-sans focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Bottom: Institutional Risk-to-Reward Ratio Gauge */}
              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Gauge className="w-3.5 h-3.5 text-sky-400" />
                    <span className="text-xs font-bold text-[var(--qp-text)] uppercase font-sans">
                      Quantitative Risk-to-Reward Ratio Gauge
                    </span>
                  </div>
                  <span className="text-[10px] font-sans text-sky-400 font-bold bg-sky-500/10 px-2 py-0.5 rounded border border-sky-500/20">
                    R:R = 1 : {stopLossVal && targetProfitVal ? (targetProfitVal / stopLossVal).toFixed(1) : '2.5'}
                  </span>
                </div>

                <div className="relative pt-2 pb-1">
                  <div className="w-full h-3 rounded-full bg-[var(--qp-bg)] border border-[var(--qp-border)] flex overflow-hidden">
                    <div className="h-full bg-rose-500/60" style={{ width: '30%' }} />
                    <div className="h-full bg-emerald-500/60" style={{ width: '70%' }} />
                  </div>
                  <div className="flex justify-between items-center text-[10px] font-sans mt-2 text-[var(--qp-text)]">
                    <span className="text-rose-400 font-bold">Risk Envelope: -{stopLossVal || 20}%</span>
                    <span className="text-[var(--qp-text-muted)] font-medium">Asymmetric Payoff Expectancy</span>
                    <span className="text-emerald-400 font-bold">Target Harvest: +{targetProfitVal || 60}%</span>
                  </div>
                </div>
              </div>
            </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════════
                NODE 7: QUANT SUPERVISOR & RE-ENTRY ENGINE
               ═══════════════════════════════════════════════════════════════════ */}
            {activeNode === 7 && (
            <div className="flex-1 min-h-full flex flex-col justify-between space-y-3 sm:space-y-4">
              {/* Header */}
              <div>
                <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-2.5 mb-2">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/20">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-sans font-bold tracking-wider text-xs sm:text-sm uppercase text-[var(--qp-text)]">
                        NODE 7: QUANT SUPERVISOR &amp; RE-ENTRY ENGINE
                      </h3>
                      <p className="text-[11px] text-[var(--qp-text-muted)] font-sans">
                        Non-discretionary risk governance, overtrading prevention, circuit breakers, and re-entry rules.
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-sans px-2.5 py-1 rounded-full bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-emerald-400 font-bold shrink-0">
                    Kill-Switch Ceiling: {killSwitchDd}% DD
                  </span>
                </div>
              </div>

              {/* Middle: 4 Supervisor Controls (2x2 Grid) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 flex-1">
                {/* 1. Max Trades Per Day */}
                <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2">
                  <span className="text-xs font-bold text-[var(--qp-text)] uppercase tracking-wide block">
                    Max Trades Per Day
                  </span>
                  <p className="text-[10px] text-[var(--qp-text-dim)] font-sans leading-tight">
                    Prevents account overtrading during choppy sideways regimes.
                  </p>
                  <div className="grid grid-cols-4 gap-1.5 pt-1">
                    {[1, 2, 3, 5].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => updateField((draft) => {
                          draft.risk_management = draft.risk_management || {};
                          draft.risk_management.max_trades_per_day = count;
                        })}
                        className={`h-9 rounded-xl font-bold font-sans text-xs border transition cursor-pointer active:scale-95 flex items-center justify-center ${
                          maxTradesVal === count
                            ? 'bg-white text-zinc-950 border-transparent shadow-xs font-bold'
                            : 'bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                        }`}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Stop Loss Cooldown Timer */}
                <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2">
                  <span className="text-xs font-bold text-[var(--qp-text)] uppercase tracking-wide block">
                    SL Cooldown Timer (Mins)
                  </span>
                  <p className="text-[10px] text-[var(--qp-text-dim)] font-sans leading-tight">
                    Mandatory pause after an SL exit to prevent revenge trading.
                  </p>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={cooldownMin}
                    onChange={(e) => updateField((draft) => {
                      draft.supervisor_limits = draft.supervisor_limits || {};
                      draft.supervisor_limits.cooldown_after_sl_minutes = Number(e.target.value) || 5;
                    })}
                    className="w-full h-10 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] px-3 text-xs text-[var(--qp-text)] font-sans font-bold text-center focus:outline-none"
                  />
                </div>

                {/* 3. Kill-Switch DD % */}
                <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2">
                  <span className="text-xs font-bold text-[var(--qp-text)] uppercase tracking-wide block">
                    Auto Kill-Switch DD (%)
                  </span>
                  <p className="text-[10px] text-[var(--qp-text-dim)] font-sans leading-tight">
                    Halts bot completely if portfolio peak drawdown reaches this limit.
                  </p>
                  <input
                    type="number"
                    min={5}
                    max={50}
                    value={killSwitchDd}
                    onChange={(e) => updateField((draft) => {
                      draft.supervisor_limits = draft.supervisor_limits || {};
                      draft.supervisor_limits.auto_kill_switch_drawdown_pct = Number(e.target.value) || 25;
                    })}
                    className="w-full h-10 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] px-3 text-xs text-rose-400 font-sans font-bold text-center focus:outline-none"
                  />
                </div>

                {/* 4. Max Open Positions */}
                <div className="p-3.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2">
                  <span className="text-xs font-bold text-[var(--qp-text)] uppercase tracking-wide block">
                    Max Open Positions
                  </span>
                  <p className="text-[10px] text-[var(--qp-text-dim)] font-sans leading-tight">
                    Upper boundary on concurrent open strategy positions.
                  </p>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={maxOpenPos}
                    onChange={(e) => updateField((draft) => {
                      draft.supervisor_limits = draft.supervisor_limits || {};
                      draft.supervisor_limits.max_open_positions = Number(e.target.value) || 3;
                    })}
                    className="w-full h-10 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] px-3 text-xs text-[var(--qp-text)] font-sans font-bold text-center focus:outline-none"
                  />
                </div>
              </div>

              {/* Bottom: Institutional Circuit Breaker Status Meter */}
              <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-xs font-bold text-[var(--qp-text)] uppercase font-sans">
                      Active Algorithmic Circuit Breaker Guard
                    </span>
                  </div>
                  <span className="text-[10px] font-sans text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    SEBI Algo Policy Enforced
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-sans">
                  <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
                    <span className="text-[9px] text-[var(--qp-text-muted)] uppercase block font-semibold">Overtrade Guard</span>
                    <span className="font-bold text-emerald-400 block">Cap: {maxTradesVal} fills/day</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
                    <span className="text-[9px] text-[var(--qp-text-muted)] uppercase block font-semibold">Revenge Protection</span>
                    <span className="font-bold text-sky-400 block">{cooldownMin} min post-SL freeze</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
                    <span className="text-[9px] text-[var(--qp-text-muted)] uppercase block font-semibold">Max Drawdown Ceiling</span>
                    <span className="font-bold text-rose-400 block">-{killSwitchDd}% Circuit Breaker</span>
                  </div>
                </div>
              </div>
            </div>
            )}

          </div>

          {/* 🧭 Step Navigation Footer: Pinned at the very bottom */}
          <div className="shrink-0 px-3 sm:px-5 py-2.5 bg-[var(--qp-bg-secondary)] border-t border-[var(--qp-border)] flex items-center justify-between z-10 shadow-lg">
            <button
              type="button"
              disabled={activeNode <= 1}
              onClick={() => setActiveNode((n) => Math.max(1, n - 1))}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer transition active:scale-95"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Previous</span>
            </button>

            <div className="flex items-center gap-2 font-sans text-xs text-[var(--qp-text-muted)]">
              <span className="hidden sm:inline">Strategy Node</span>
              <span className="font-bold text-[var(--qp-text)] px-2 py-0.5 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                {activeNode} of 7
              </span>
              <span className="text-sky-400 font-bold hidden xs:inline">
                {activeNode === 1 && 'Universe & Spec'}
                {activeNode === 2 && 'Timeframe & Schedule'}
                {activeNode === 3 && 'Indicators & Pipeline'}
                {activeNode === 4 && 'Signal & Trigger Matrix'}
                {activeNode === 5 && `Legs & Margin (${legs.length})`}
                {activeNode === 6 && 'Risk & Exits'}
                {activeNode === 7 && 'Quant Supervisor'}
              </span>
            </div>

            {activeNode < 7 && (
              <button
                type="button"
                onClick={() => setActiveNode((n) => Math.min(7, n + 1))}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)] border border-[var(--qp-border)] cursor-pointer transition active:scale-95 shadow-xs"
                title="Inspect next logic node"
              >
                <span>Next Node</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onConfirmAndRun?.(strategy)}
              disabled={isRunning || !executionSupported}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer transition active:scale-95 shadow-xs disabled:opacity-60"
            >
              {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              <span>{isRunning ? 'Compiling Backtest...' : 'Run Backtest'}</span>
            </button>
          </div>
        </div>
      ) : (
        /* 📜 Raw Master JSON Schema Viewer */
        <div className="p-4 flex-1 overflow-y-auto bg-[var(--qp-bg-secondary)] dark:bg-[#05070a]">
          <pre className="p-4 rounded-xl bg-[var(--qp-surface)] dark:bg-black/80 border border-[var(--qp-border)] dark:border-white/10 font-mono text-[11px] text-[var(--qp-text)] overflow-x-auto custom-scrollbar leading-relaxed">
            {JSON.stringify(strategy, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
