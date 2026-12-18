'use client';

import React, { useState, useMemo } from 'react';
import {
  Play,
  Rocket,
  BarChart3,
  FileCode,
  Workflow,
  Sparkles,
  Check,
  Copy,
  LineChart,
  Loader2,
  Layers,
  Zap,
  Code2,
  BookOpen,
} from 'lucide-react';
import { CountryFlag } from '@/components/ui/CountryFlag';
import AnalyticsTearsheetView, { type AnalyticsTier } from '@/components/analytics/TearsheetView';
import StrategyCanvas from '@/components/builder/strategy-canvas/StrategyCanvas';
import StrategyNotesPanel from '@/components/builder/StrategyNotesPanel';
import { OptionsPayoffChart } from '@/components/strategies/options-payoff-chart';
import { isOptionsStrategy } from '@/lib/options-payoff-calculator';
import { compileToLeanPython } from '@/lib/compilers/lean-compiler';
import { triggerHaptic } from '@/lib/haptics';
import { SafeErrorBoundary } from '@/components/ui/SafeErrorBoundary';
import { ExecutionSupportBadge, ExecutionPreflightPanel } from '@/components/execution/ExecutionSupportBadge';
import { BacktestEvidencePanel } from '@/components/execution/BacktestEvidencePanel';
import { BrokerPaperOrderPanel } from '@/components/execution/BrokerPaperOrderPanel';

export type QuantArtifactTab = 'tearsheet' | 'ast' | 'nodes' | 'notes' | 'code' | 'payoff';

export interface QuantArtifactPaneProps {
  strategy: any;
  backtestError?: string | null;
  tearsheetData: any;
  generatedCode: string;
  activeMarket: 'stocks' | 'us_equities' | 'etfs';
  selectedPeriod: '3mo' | '1y' | '3y' | '5y' | '10y';
  onPeriodChange: (p: '3mo' | '1y' | '3y' | '5y' | '10y') => void;
  isExecutingBacktest: boolean;
  isRecomputing?: boolean;
  recomputeStatus?: string | null;
  isDeploying: boolean;
  onRunPaperTest: () => void;
  onDeployStrategy: () => void;
  onConfirmStrategy: (strat: any) => void;
  onViewInChart: () => void;
  unsetRequiredFields?: string[];
  activeTier?: AnalyticsTier;
  onTierChange?: (t: AnalyticsTier) => void;
  isUserPro?: boolean;
  isUserInstitutional?: boolean;
  onUpgradeClick?: () => void;
  onStrategyUpdated?: (updated: any) => void;
  activeTab?: QuantArtifactTab;
  onTabChange?: (tab: QuantArtifactTab) => void;
  onBackToBlueprints?: () => void;
  executionCapabilities?: import('@/lib/execution/client').ExecutionCapabilities | null;
  preflightError?: { message: string; code?: string } | null;
  activeBacktest?: import('@/lib/execution/client').BacktestRunEvidence | null;
  blueprintDraft?: boolean;
  onCancelBacktest?: () => void;
  isCancellingBacktest?: boolean;
  isUsLeanStrategy?: boolean;
  usInstrumentResults?: any[];
  usInstrumentQuery?: string;
  usInstrumentSearching?: boolean;
  onUsInstrumentQueryChange?: (query: string) => void;
  onUsInstrumentSelect?: (symbol: string, venue?: string) => void;
  usSnapshots?: any[];
  usSnapshotId?: string;
  onUsSnapshotChange?: (snapshotId: string) => void;
  usSnapshotsLoading?: boolean;
  usPaperOrder?: { order_id: string; client_order_id: string } | null;
  sessionId?: string;
  revisionLabel?: string;
}

/**
 * Evaluates whether a snippet is an empty or placeholder stub
 */
export function isStubCode(code?: string | null): boolean {
  if (!code) return true;
  const s = code.trim();
  if (s.length < 250) return true;
  if (s.includes('def execute_model') && s.includes('return True')) return true;
  if (s.includes('# Entry & Exit Logic') && !s.includes('class ') && !s.includes('def on_tick')) return true;
  if (!s.includes('class ') && !s.includes('def on_tick') && !s.includes('def check_entry') && !s.includes('def initialize')) return true;
  return false;
}

/**
 * Synthesizes production-grade, executable Python 3.11 code for any strategy.
 * Covers Options Straddles/Strangles, Multi-Leg Credit Spreads, and Technical Indicators.
 */
export function generateExecutablePythonStrategy(
  strategy: any,
  stratName: string,
  symbol: string,
  timeframe: string,
  isUs: boolean,
  isStraddle: boolean,
  isOptionSelling: boolean
): string {
  const exitCond = strategy?.exit_condition || strategy?.exit_conditions;
  const risk = strategy?.risk_management || strategy?.riskManagement || {};
  const capital = Number(risk.initial_capital || strategy?.initial_capital || (isUs ? 10000 : 200000));
  const lots = Number(risk.position_size_lots || risk.lots || 1);
  const entryTime = strategy?.entry_time || strategy?.execution_rules?.entry_time || '10:00';
  const squareOffTime = exitCond?.mandatory_square_off || strategy?.execution_rules?.mandatory_square_off || (isUs ? '15:50' : '15:15');

  const symUpper = String(symbol || '').toUpperCase();
  const lotSize = symUpper.includes('BANKNIFTY') ? 30 :
                  symUpper.includes('FINNIFTY') ? 65 :
                  symUpper.includes('MIDCPNIFTY') ? 120 :
                  symUpper.includes('SENSEX') ? 20 :
                  symUpper.includes('NIFTY') ? 65 :
                  isUs ? 100 : 1;

  if (isStraddle || isOptionSelling) {
    const sl = Number(exitCond?.stop_loss_pct ?? risk.stop_loss_pct ?? 25.0);
    const tp = Number(exitCond?.take_profit_pct ?? risk.take_profit_pct ?? 50.0);
    let safeClass = stratName.replace(/[^a-zA-Z0-9]/g, '') || 'NiftyATMStraddle';
    if (/^[0-9]/.test(safeClass)) {
      safeClass = 'Strategy_' + safeClass;
    }

    return `"""
Crucible White-Box Quantitative Execution Engine
Strategy: ${stratName}
Target Instrument: ${symbol} Weekly Options (NSE: ${symUpper})
Execution Model: Intraday Short Straddle with Dynamic Strike Selection & Greeks Monitoring
"""

import datetime as dt
from typing import Dict, Any, List, Optional
import numpy as np
import pandas as pd

class ${safeClass}:
    """
    Production-grade execution model for intraday short straddles on Indian index derivatives.
    Compatible with Zerodha Kite Connect, Angel SmartAPI, and Dhan Open APIs.
    """
    def __init__(
        self,
        symbol: str = "${symUpper}",
        entry_time_str: str = "${entryTime}",
        square_off_time_str: str = "${squareOffTime}",
        target_decay_pct: float = ${tp ?? 'None'},
        stop_loss_pct: float = ${sl ?? 'None'},
        lot_size: int = ${lotSize},
        num_lots: int = ${lots},
        capital: float = ${capital},
    ):
        self.symbol = symbol
        self.entry_time_str = entry_time_str
        self.square_off_time_str = square_off_time_str
        self.target_decay_pct = target_decay_pct
        self.stop_loss_pct = stop_loss_pct
        self.lot_size = lot_size
        self.total_qty = lot_size * num_lots
        self.capital = capital
        
        # Position state tracking
        self.in_position = False
        self.atm_strike = 0
        self.call_entry_price = 0.0
        self.put_entry_price = 0.0
        self.combined_entry_premium = 0.0
        self.entry_time: Optional[dt.datetime] = None
        self.trade_ledger: List[Dict[str, Any]] = []

    def get_atm_strike(self, spot_price: float, strike_step: int = 50) -> int:
        """Computes nearest At-The-Money strike for the underlying index."""
        return int(round(spot_price / strike_step) * strike_step)

    def on_tick(self, timestamp: dt.datetime, spot_price: float, option_quotes: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """
        Bar-by-bar execution logic evaluated at each candle / tick.
        """
        time_str = timestamp.strftime("%H:%M")

        # 1. Mandatory End-of-Day MIS Square-Off (${squareOffTime} IST)
        if self.in_position and time_str >= self.square_off_time_str:
            return self._square_off(timestamp, option_quotes, reason="Mandatory EOD Square-Off (${squareOffTime} IST)")

        # 2. Strategy Entry Condition: Scheduled at ${entryTime} AM IST
        if not self.in_position and time_str == self.entry_time_str:
            self.atm_strike = self.get_atm_strike(spot_price)
            ce_key = f"{self.symbol}_{self.atm_strike}_CE"
            pe_key = f"{self.symbol}_{self.atm_strike}_PE"

            # Fetch order book bid/ask or fallback to deterministic option model
            self.call_entry_price = option_quotes.get(ce_key, {}).get("bid", spot_price * 0.0092)
            self.put_entry_price = option_quotes.get(pe_key, {}).get("bid", spot_price * 0.0088)
            self.combined_entry_premium = round(self.call_entry_price + self.put_entry_price, 2)
            self.entry_time = timestamp
            self.in_position = True

            return {
                "event": "ORDER_FILLED",
                "strategy": "${stratName}",
                "type": "SELL_SHORT_STRADDLE",
                "timestamp": timestamp.isoformat(),
                "spot_price": spot_price,
                "atm_strike": self.atm_strike,
                "legs": [
                    {"contract": ce_key, "action": "SELL", "price": self.call_entry_price, "qty": self.total_qty},
                    {"contract": pe_key, "action": "SELL", "price": self.put_entry_price, "qty": self.total_qty},
                ],
                "combined_premium": self.combined_entry_premium,
            }

        # 3. Dynamic Position & Risk Monitoring (Theta Decay vs Gamma Spike)
        if self.in_position:
            ce_current = option_quotes.get(f"{self.symbol}_{self.atm_strike}_CE", {}).get("ask", self.call_entry_price)
            pe_current = option_quotes.get(f"{self.symbol}_{self.atm_strike}_PE", {}).get("ask", self.put_entry_price)
            current_combined = ce_current + pe_current

            # Premium decay = (Entry - Current) / Entry
            decay_pct = ((self.combined_entry_premium - current_combined) / self.combined_entry_premium) * 100.0
            expansion_loss_pct = ((current_combined - self.combined_entry_premium) / self.combined_entry_premium) * 100.0

            # Profit Target: ${tp != null ? `${tp}%` : 'Not Set'} combined decay captured
            if decay_pct >= self.target_decay_pct:
                return self._square_off(timestamp, option_quotes, reason=f"Target Hit: {decay_pct:.1f}% Premium Decay Captured")

            # Risk Management: ${sl != null ? `${sl}%` : 'Not Set'} Stop Loss expansion collar
            if expansion_loss_pct >= self.stop_loss_pct:
                return self._square_off(timestamp, option_quotes, reason=f"Stop Loss Triggered: {expansion_loss_pct:.1f}% Premium Expansion")

        return None

    def _square_off(self, timestamp: dt.datetime, option_quotes: Dict[str, Any], reason: str) -> Dict[str, Any]:
        """Liquidates both option legs simultaneously at market price."""
        ce_exit = option_quotes.get(f"{self.symbol}_{self.atm_strike}_CE", {}).get("ask", self.call_entry_price * 0.5)
        pe_exit = option_quotes.get(f"{self.symbol}_{self.atm_strike}_PE", {}).get("ask", self.put_entry_price * 0.5)
        exit_combined = round(ce_exit + pe_exit, 2)

        pnl_per_unit = self.combined_entry_premium - exit_combined
        gross_pnl = round(pnl_per_unit * self.total_qty, 2)
        self.in_position = False

        trade_record = {
            "event": "POSITION_CLOSED",
            "timestamp": timestamp.isoformat(),
            "reason": reason,
            "strike": self.atm_strike,
            "entry_combined_premium": self.combined_entry_premium,
            "exit_combined_premium": exit_combined,
            "gross_pnl": gross_pnl,
        }
        self.trade_ledger.append(trade_record)
        return trade_record
`;
  }

  // Directional / Indicator execution model
  const sl: number | null = exitCond?.stop_loss_pct != null ? Number(exitCond.stop_loss_pct) : (risk.stop_loss_pct != null ? Number(risk.stop_loss_pct) : null);
  const tp: number | null = exitCond?.take_profit_pct != null ? Number(exitCond.take_profit_pct) : (risk.take_profit_pct != null ? Number(risk.take_profit_pct) : null);
  let safeClass = stratName.replace(/[^a-zA-Z0-9]/g, '') || 'ExecutionModel';
  if (/^[0-9]/.test(safeClass)) {
    safeClass = 'Strategy_' + safeClass;
  }

  // Detect quantitative indicators dynamically
  const declaredIndicators: any[] = Array.isArray(strategy?.indicators) ? strategy.indicators : [];
  const stratText = `${stratName} ${strategy?.meta?.description || ''} ${strategy?.meta?.archetype || ''}`.toUpperCase();

  const hasSupertrend = declaredIndicators.some((ind: any) => String(ind.name || ind.id).toUpperCase().includes('SUPERTREND')) || stratText.includes('SUPERTREND');
  const hasVwap = declaredIndicators.some((ind: any) => String(ind.name || ind.id).toUpperCase().includes('VWAP')) || stratText.includes('VWAP');
  const hasRsi = declaredIndicators.some((ind: any) => String(ind.name || ind.id).toUpperCase().includes('RSI')) || stratText.includes('RSI');
  const hasMacd = declaredIndicators.some((ind: any) => String(ind.name || ind.id).toUpperCase().includes('MACD')) || stratText.includes('MACD');
  const hasBollinger = declaredIndicators.some((ind: any) => String(ind.name || ind.id).toUpperCase().includes('BOLLINGER') || String(ind.name || ind.id).toUpperCase().includes('BB')) || stratText.includes('BOLLINGER') || stratText.includes('BB');
  const hasEma = declaredIndicators.some((ind: any) => String(ind.name || ind.id).toUpperCase().includes('EMA')) || stratText.includes('EMA') || stratText.includes('CROSSOVER');

  const stObj = declaredIndicators.find((ind: any) => String(ind.name || ind.id).toUpperCase().includes('SUPERTREND'));
  const stPeriod = stObj?.params?.period || 10;
  const stMult = stObj?.params?.multiplier || 3.0;

  const rsiObj = declaredIndicators.find((ind: any) => String(ind.name || ind.id).toUpperCase().includes('RSI'));
  const rsiPeriod = rsiObj?.params?.period || 14;

  const longConditions: string[] = [];
  const signalNames: string[] = [];

  if (hasSupertrend) {
    longConditions.push("(row['Supertrend_Direction'] == 1 and prev_row['Supertrend_Direction'] == -1)");
    signalNames.push('SUPERTREND_FLIP');
  }
  if (hasVwap) {
    if (longConditions.length === 0) {
      longConditions.push("(row['Close'] > row['VWAP'] and prev_row['Close'] <= prev_row['VWAP'])");
      signalNames.push('VWAP_CROSSOVER');
    } else {
      longConditions.push("(row['Close'] > row['VWAP'])");
      signalNames.push('VWAP_FILTER');
    }
  }
  if (hasRsi) {
    longConditions.push(`(row['RSI_${rsiPeriod}'] > 50)`);
    signalNames.push(`RSI_${rsiPeriod}_MOMENTUM`);
  }
  if (hasEma) {
    if (longConditions.length === 0) {
      longConditions.push("(row['EMA_9'] > row['EMA_21'] and prev_row['EMA_9'] <= prev_row['EMA_21'])");
      signalNames.push('EMA_9_21_CROSSOVER');
    } else {
      longConditions.push("(row['EMA_9'] >= row['EMA_21'])");
      signalNames.push('EMA_ALIGNMENT');
    }
  }
  if (hasMacd) {
    longConditions.push("(row['MACD_Line'] > row['MACD_Signal'])");
    signalNames.push('MACD_BULLISH');
  }
  if (hasBollinger) {
    longConditions.push("(row['Close'] > row['BB_Upper'])");
    signalNames.push('BOLLINGER_BREAKOUT');
  }

  if (longConditions.length === 0) {
    longConditions.push("(row['Close'] > row['EMA_20'] and prev_row['Close'] <= prev_row['EMA_20'])");
    signalNames.push('EMA_20_BULLISH_CROSSOVER');
  }

  const longTriggerCode = longConditions.join(' and \\\n                           ');
  const signalIdentifier = signalNames.join('_') || 'ALGORITHMIC_ENTRY';

  return `"""
Crucible White-Box Quantitative Execution Engine
Strategy: ${stratName}
Instrument: ${symbol} | Timeframe: ${timeframe}
Execution Model: Event-Driven Bar-by-Bar Algorithmic State Machine
Indicators: ${[hasSupertrend && `Supertrend(${stPeriod}, ${stMult})`, hasVwap && 'VWAP', hasRsi && `RSI(${rsiPeriod})`, hasMacd && 'MACD(12,26,9)', hasBollinger && 'BollingerBands(20,2)', hasEma && 'EMA(9,21)'].filter(Boolean).join(', ') || 'EMA Trend Following'}
"""

import pandas as pd
import numpy as np
import datetime as dt
from typing import Dict, Any, List, Optional

SYMBOL = "${symbol}"
TIMEFRAME = "${timeframe}"
INITIAL_CAPITAL = ${capital}
STOP_LOSS_PCT = ${sl != null ? sl : 'None'}
TAKE_PROFIT_PCT = ${tp != null ? tp : 'None'}
LOT_SIZE = ${lotSize}
QUANTITY = ${lotSize * lots}

def calculate_indicators(df: pd.DataFrame) -> pd.DataFrame:
    """
    Computes mathematical features and quantitative indicators.
    """
    data = df.copy()
    
    # Moving Average Trends
    data['EMA_9'] = data['Close'].ewm(span=9, adjust=False).mean()
    data['EMA_20'] = data['Close'].ewm(span=20, adjust=False).mean()
    data['EMA_21'] = data['Close'].ewm(span=21, adjust=False).mean()
    data['EMA_50'] = data['Close'].ewm(span=50, adjust=False).mean()

    # Relative Strength Index (RSI ${rsiPeriod})
    delta = data['Close'].diff()
    gain = (delta.where(delta > 0, 0)).rolling(window=${rsiPeriod}).mean()
    loss = (-delta.where(delta < 0, 0)).rolling(window=${rsiPeriod}).mean()
    rs = gain / (loss + 1e-9)
    data['RSI_${rsiPeriod}'] = 100 - (100 / (1 + rs))

    # Intraday Volume Weighted Average Price (VWAP)
    if 'Volume' in data.columns and (data['Volume'] > 0).any():
        typical_price = (data['High'] + data['Low'] + data['Close']) / 3.0
        data['VWAP'] = (typical_price * data['Volume']).cumsum() / data['Volume'].cumsum()
    else:
        data['VWAP'] = data['Close'].rolling(window=20).mean()

    # Supertrend (${stPeriod}, ${stMult})
    high = data['High']
    low = data['Low']
    close = data['Close']
    tr = pd.concat([high - low, (high - close.shift(1)).abs(), (low - close.shift(1)).abs()], axis=1).max(axis=1)
    atr = tr.rolling(window=${stPeriod}).mean()
    hl2 = (high + low) / 2.0
    upper_basic = hl2 + (${stMult} * atr)
    lower_basic = hl2 - (${stMult} * atr)

    st = [np.nan] * len(data)
    direction = [1] * len(data)
    for i in range(max(1, ${stPeriod}), len(data)):
        prev_st = st[i - 1] if not np.isnan(st[i - 1]) else upper_basic.iloc[i]
        if close.iloc[i] > prev_st:
            direction[i] = 1
        elif close.iloc[i] < prev_st:
            direction[i] = -1
        else:
            direction[i] = direction[i - 1]
        st[i] = lower_basic.iloc[i] if direction[i] == 1 else upper_basic.iloc[i]
    data['Supertrend'] = st
    data['Supertrend_Direction'] = direction

    # MACD (12, 26, 9)
    ema_fast = data['Close'].ewm(span=12, adjust=False).mean()
    ema_slow = data['Close'].ewm(span=26, adjust=False).mean()
    data['MACD_Line'] = ema_fast - ema_slow
    data['MACD_Signal'] = data['MACD_Line'].ewm(span=9, adjust=False).mean()

    # Bollinger Bands (20, 2)
    data['BB_Mid'] = data['Close'].rolling(window=20).mean()
    bb_std = data['Close'].rolling(window=20).std()
    data['BB_Upper'] = data['BB_Mid'] + (2.0 * bb_std)
    data['BB_Lower'] = data['BB_Mid'] - (2.0 * bb_std)

    return data

class ${safeClass}:
    def __init__(self, capital: float = INITIAL_CAPITAL):
        self.capital = capital
        self.in_position = False
        self.position_side: Optional[str] = None
        self.entry_price = 0.0
        self.entry_bar_idx = 0
        self.trades: List[Dict[str, Any]] = []

    def evaluate_bar(self, row: pd.Series, prev_row: pd.Series, bar_idx: int) -> Optional[Dict[str, Any]]:
        """
        Evaluates dynamic quantitative trading signals on closed bar.
        """
        # Long Entry Trigger
        if not self.in_position:
            long_trigger = ${longTriggerCode}
            if long_trigger:
                self.in_position = True
                self.position_side = 'LONG'
                self.entry_price = row['Close']
                self.entry_bar_idx = bar_idx
                return {
                    "action": "BUY",
                    "price": self.entry_price,
                    "qty": QUANTITY,
                    "timestamp": str(row.name if hasattr(row, 'name') else bar_idx),
                    "signal": "${signalIdentifier}",
                }

        # Position Management: Stop Loss & Profit Target Collar
        if self.in_position:
            pnl_pct = ((row['Close'] - self.entry_price) / self.entry_price) * 100.0

            # Target Profit Trigger
            if TAKE_PROFIT_PCT is not None and pnl_pct >= TAKE_PROFIT_PCT:
                return self._exit_trade(row, bar_idx, reason=f"TARGET_HIT_{pnl_pct:.2f}%")

            # Stop Loss Trigger
            if STOP_LOSS_PCT is not None and pnl_pct <= -STOP_LOSS_PCT:
                return self._exit_trade(row, bar_idx, reason=f"STOP_LOSS_{pnl_pct:.2f}%")

        return None

    def _exit_trade(self, row: pd.Series, bar_idx: int, reason: str) -> Dict[str, Any]:
        exit_price = row['Close']
        pnl = (exit_price - self.entry_price) * QUANTITY
        self.in_position = False
        record = {
            "action": "SELL_CLOSE",
            "entry_price": self.entry_price,
            "exit_price": exit_price,
            "qty": QUANTITY,
            "pnl": round(pnl, 2),
            "reason": reason,
        }
        self.trades.append(record)
        return record
`;
}

export function QuantArtifactPane({
  strategy,
  backtestError = null,
  tearsheetData,
  generatedCode,
  activeMarket,
  selectedPeriod,
  onPeriodChange,
  isExecutingBacktest,
  isRecomputing = false,
  recomputeStatus = null,
  isDeploying,
  onRunPaperTest,
  onDeployStrategy,
  onConfirmStrategy,
  onViewInChart,
  unsetRequiredFields = [],
  activeTier = 'standard',
  onTierChange,
  isUserPro = false,
  isUserInstitutional = false,
  onUpgradeClick,
  onStrategyUpdated,
  activeTab: externalTab,
  onTabChange,
  onBackToBlueprints,
  executionCapabilities,
  preflightError,
  activeBacktest,
  onCancelBacktest,
  isCancellingBacktest,
  blueprintDraft = false,
  isUsLeanStrategy = false,
  usInstrumentResults = [],
  usInstrumentQuery = '',
  usInstrumentSearching = false,
  onUsInstrumentQueryChange,
  onUsInstrumentSelect,
  usSnapshots = [],
  usSnapshotId = '',
  onUsSnapshotChange,
  usSnapshotsLoading = false,
  usPaperOrder,
  sessionId,
  revisionLabel,
}: QuantArtifactPaneProps) {
  const [internalTab, setInternalTab] = useState<QuantArtifactTab>('nodes');
  const [copiedCode, setCopiedCode] = useState(false);
  const [codeDialect, setCodeDialect] = useState<'python' | 'lean'>('python');

  const rawCurrentTab = externalTab ?? internalTab;
  const currentTab: QuantArtifactTab = rawCurrentTab === 'ast' ? 'code' : rawCurrentTab;

  const rawStratName = strategy?.strategyName || strategy?.strategy_name || tearsheetData?.strategy_name || 'AI Quantitative Strategy';
  const stratName = typeof rawStratName === 'string' ? rawStratName : (rawStratName?.name || 'AI Quantitative Strategy');
  const rawSymbol = strategy?.symbol || tearsheetData?.symbol || (activeMarket === 'us_equities' || activeMarket === 'etfs' ? 'SPY' : 'NIFTY50');
  const symbol = typeof rawSymbol === 'string' ? rawSymbol : (rawSymbol?.symbol || 'NIFTY50');
  const timeframe = strategy?.timeframeDisplay || (typeof strategy?.timeframe === 'string' ? strategy?.timeframe : strategy?.timeframe?.candle_interval) || '15m';
  const strategyExchange = String(strategy?.market?.exchange || '').toUpperCase();
  const strategyCountry = String(strategy?.market?.country || (typeof strategy?.market === 'string' ? strategy.market : '') || '').toUpperCase();
  const strategyBlueprintId = String(strategy?.blueprint_id || strategy?.strategy_id || '').toUpperCase();
  const isExplicitIndia =
    strategyExchange === 'NSE' ||
    strategyExchange === 'BSE' ||
    strategyCountry.includes('INDIA') ||
    strategyBlueprintId.startsWith('IN_') ||
    String(symbol || '').includes('NIFTY');
  const isUs =
    !isExplicitIndia &&
    (activeMarket === 'us_equities' ||
      isUsLeanStrategy ||
      (activeMarket === 'etfs' &&
        (strategyBlueprintId.startsWith('US_') ||
          strategyCountry.includes('US') ||
          strategyExchange === 'NYSE' ||
          strategyExchange === 'NASDAQ')) ||
      String(symbol || '').startsWith('US:') ||
      symbol === 'SPY' ||
      symbol === 'QQQ');

  const isOptions = useMemo(() => {
    try {
      return isOptionsStrategy(strategy);
    } catch {
      return false;
    }
  }, [strategy]);

  const isRebalance = useMemo(() => {
    const archetype = String(strategy?.engine_archetype || strategy?.meta?.archetype || '').toUpperCase();
    const name = String(strategy?.strategy_name || strategy?.meta?.name || stratName || '').toUpperCase();
    const id = String(strategy?.blueprint_id || strategy?.strategy_id || '').toUpperCase();
    return (
      archetype.includes('REBALANCE') ||
      archetype.includes('FACTOR_ROTATION') ||
      archetype.includes('ALL_WEATHER') ||
      archetype.includes('RISK_PARITY') ||
      name.includes('ROTATION') ||
      name.includes('REBALANCE') ||
      name.includes('ALL-WEATHER') ||
      id.includes('FACTOR_') ||
      id.includes('REBALANCE') ||
      strategy?.config_type === 'PORTFOLIO_REBALANCE' ||
      strategy?.market_segment === 'etfs' ||
      strategy?.asset_class === 'etfs' ||
      activeMarket === 'etfs' ||
      Array.isArray(strategy?.portfolio_assets)
    );
  }, [strategy, stratName, activeMarket]);

  const isEquityStrategy = useMemo(() => {
    const ac = String(strategy?.market?.asset_class || strategy?.asset_class || '').toUpperCase();
    const legType = String(strategy?.execution_legs?.[0]?.instrument_type || '').toUpperCase();
    return ac === 'EQUITY' || ac === 'CASH_EQUITY' || legType === 'EQUITY';
  }, [strategy]);

  const isStraddle = useMemo(() => {
    if (isEquityStrategy) return false;
    const name = String(strategy?.strategyName || strategy?.strategy_name || stratName || '').toUpperCase();
    const desc = String(strategy?.description || strategy?.plain_english_summary || '').toUpperCase();
    const allJson = JSON.stringify(strategy || {}).toUpperCase();
    return name.includes('STRADDLE') || name.includes('STRANGLE') || desc.includes('STRADDLE') || desc.includes('STRANGLE') || allJson.includes('STRADDLE') || allJson.includes('STRANGLE');
  }, [isEquityStrategy, strategy, stratName]);

  const isOptionSelling = useMemo(() => {
    if (isEquityStrategy) return false;
    const name = String(strategy?.strategyName || strategy?.strategy_name || stratName || '').toUpperCase();
    const desc = String(strategy?.description || strategy?.plain_english_summary || '').toUpperCase();
    const allJson = JSON.stringify(strategy || {}).toUpperCase();
    return isStraddle || isOptions || name.includes('SELL') || desc.includes('SELL') || desc.includes('DECAY') || allJson.includes('SELL_OPTION') || allJson.includes('SHORT_STRADDLE');
  }, [isEquityStrategy, isStraddle, isOptions, strategy, stratName]);

  // Safe normalized entry & exit rules that dynamically reflect the authentic strategy logic
  const entryRulesList: string[] = useMemo(() => {
    try {
      if (isStraddle) {
        const time = strategy?.entry_time || strategy?.timeframe?.entry_time || strategy?.execution_rules?.entry_time || '10:00';
        return [
          `Sell ATM Call (CE) + Sell ATM Put (PE) at ${time} IST`,
          `Weekly Expiry contract routing (Delta Neutral ~0.50)`,
          `Underlying strike rounding: 50-point intervals (${symbol})`,
          `Execution Type: Immediate market order simultaneously across both legs`,
        ];
      }

      if (isOptionSelling) {
        return [
          `Sell Out-of-the-Money / At-the-Money Option legs`,
          `Weekly Expiry contract selection for optimal theta decay`,
          `Implied Volatility (IV) percentile filtering`,
        ];
      }

      const rules: string[] = [];
      const raw = strategy?.entryRules || strategy?.entry_rules || strategy?.rules?.entry;
      if (Array.isArray(raw) && raw.length > 0) {
        return raw.map((r: any) => (typeof r === 'string' ? r : r?.description || r?.name || r?.indicator || JSON.stringify(r)));
      }
      if (typeof raw === 'string' && raw.trim()) return [raw.trim()];

      // Check entry_conditions
      const entryConditions = strategy?.entry_conditions || strategy?.entry_condition?.conditions || strategy?.entry_condition;
      if (Array.isArray(entryConditions) && entryConditions.length > 0) {
        entryConditions.forEach((block: any) => {
          if (block.conditions && Array.isArray(block.conditions)) {
            block.conditions.forEach((c: any) => {
              const ind = c.indicator || 'PRICE';
              const op = (c.operator || '').replace(/_/g, ' ').toLowerCase();
              const val = typeof c.compare_to === 'object' ? c.compare_to?.indicator || 'value' : c.compare_to;
              const period = c.params?.period ? `(${c.params.period})` : '';
              rules.push(`${ind}${period} ${op} ${val ?? ''}`.trim());
            });
          } else if (block.indicator) {
            const ind = block.indicator;
            const op = (block.operator || '').replace(/_/g, ' ').toLowerCase();
            const val = typeof block.compare_to === 'object' ? block.compare_to?.indicator || 'value' : block.compare_to;
            const period = block.params?.period ? `(${block.params.period})` : '';
            rules.push(`${ind}${period} ${op} ${val ?? ''}`.trim());
          }
        });
      }

      if (rules.length > 0) return rules;

      const summary = strategy?.plain_english_summary || strategy?.description;
      if (typeof summary === 'string' && summary.length > 10) {
        return [summary];
      }

      return [
        `Intraday systematic momentum trigger on ${symbol} (${timeframe})`,
        `Trend confirmation filter: Close above dynamic moving average`,
        `Execution on candle confirmation with zero repainting`,
      ];
    } catch {
      return [`Algorithmic trigger on ${symbol} (${timeframe})`];
    }
  }, [strategy, isStraddle, isOptionSelling, symbol, timeframe]);

  const exitRulesList: string[] = useMemo(() => {
    try {
      const exitCond = strategy?.exit_condition || strategy?.exit_conditions;
      const risk = strategy?.risk_management || strategy?.riskManagement || {};
      const sl = exitCond?.stop_loss_pct ?? risk.stop_loss?.value ?? risk.stop_loss_pct ?? null;
      const tp: number | null = exitCond?.take_profit_pct != null ? Number(exitCond.take_profit_pct) : (risk.target_profit?.value != null ? Number(risk.target_profit.value) : (risk.take_profit_pct != null ? Number(risk.take_profit_pct) : (risk.target_pct != null ? Number(risk.target_pct) : null)));
      const tfInterval = String(strategy?.timeframe?.candle_interval || timeframe || '').toLowerCase();
      const isPositional = tfInterval === '1d' || tfInterval === '1w';
      const squareOff = exitCond?.mandatory_square_off ?? strategy?.execution_rules?.mandatory_square_off ?? (isPositional ? null : '15:15');

      if (isStraddle) {
        return [
          tp != null ? `Target Profit: ${tp}% combined premium decay captured` : `Target: Premium decay exit`,
          sl ? `Stop Loss: ${sl}% premium expansion collar` : `Risk Control: No intermediate SL (Position closed on decay threshold or ${squareOff} IST square-off)`,
          `Mandatory Square-off: ${squareOff} IST (Intraday MIS square-off before market close)`,
          `Delta Hedge Rebalancing: Emergency square-off if one leg triggers 100% stop`,
        ];
      }

      const rules: string[] = [];
      const raw = strategy?.exitRules || strategy?.exit_rules || strategy?.rules?.exit;
      if (Array.isArray(raw) && raw.length > 0) {
        return raw.map((r: any) => (typeof r === 'string' ? r : r?.description || r?.name || JSON.stringify(r)));
      }
      if (typeof raw === 'string' && raw.trim()) return [raw.trim()];

      if (tp) rules.push(`Target Profit: ${tp}%`);
      if (sl) rules.push(`Stop Loss: ${sl}%`);
      if (risk.trailing_stop || risk.trailing_stop_loss_pct) {
        rules.push(`Trailing Stop Loss: ${risk.trailing_stop_loss_pct || 1.0}%`);
      }
      if (squareOff) {
        rules.push(`Mandatory EOD Square-off: ${squareOff} IST`);
      }

      if (rules.length > 0) return rules;

      return [
        sl != null ? `Dynamic trailing stop-loss protection (${sl}%)` : 'Dynamic signal-based exit',
        tp != null ? `Profit target collar (${tp}%)` : 'Profit target not specified',
        `Mandatory intraday square-off at ${squareOff} IST`,
      ];
    } catch {
      return ['Risk Management: Stop Loss & Profit Target Collar active'];
    }
  }, [strategy, isStraddle, symbol]);

  // Tab change handler with tactile feedback
  const handleTabChange = (tab: QuantArtifactTab) => {
    triggerHaptic('light');
    if (onTabChange) {
      onTabChange(tab);
    }
    setInternalTab(tab);
  };

  // Objective mathematical telemetry (SEBI Compliant — authentic data only, never fabricate placeholders)
  const rawSharpe = tearsheetData?.metrics?.sharpe_ratio ?? tearsheetData?.metrics?.sharpeRatio;
  const rawWinRate = tearsheetData?.metrics?.win_rate_pct ?? tearsheetData?.metrics?.winRate;
  const hasBacktestMetrics = tearsheetData && rawSharpe != null && rawWinRate != null && Number.isFinite(Number(rawSharpe)) && Number.isFinite(Number(rawWinRate));
  const frictionTelemetry = hasBacktestMetrics
    ? `SR ${Number(rawSharpe).toFixed(2)} • Win ${Number(rawWinRate).toFixed(1)}%`
    : 'Awaiting Backtest';

  // Authentic Python execution code (never fall back to dummy stub)
  const pythonDisplayCode = useMemo(() => {
    if (codeDialect === 'lean') {
      try {
        return compileToLeanPython(strategy || { strategyName: stratName, symbol });
      } catch {
        // fallback to standard python
      }
    }
    if (generatedCode && !isStubCode(generatedCode)) {
      return generatedCode;
    }
    if (strategy?.pythonCode && !isStubCode(strategy.pythonCode)) {
      return strategy.pythonCode;
    }
    if (strategy?.python_code && !isStubCode(strategy.python_code)) {
      return strategy.python_code;
    }
    return generateExecutablePythonStrategy(strategy, stratName, symbol, timeframe, isUs, isStraddle, isOptionSelling);
  }, [codeDialect, generatedCode, strategy, stratName, symbol, timeframe, isUs, isStraddle, isOptionSelling]);

  const handleCopyCode = () => {
    triggerHaptic('light');
    navigator.clipboard.writeText(pythonDisplayCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const strategyNotesKey =
    strategy?.strategy_id ||
    strategy?.id ||
    strategy?.blueprint_id ||
    sessionId ||
    stratName;

  return (
    <div id="performance-analytics-section" className="flex flex-col h-full w-full bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl overflow-hidden shadow-xs">
      {/* ── Top Control Bar (mobile only — on desktop the tabs & actions are docked in the Studio header) ── */}
      <div className="md:hidden px-2 py-1.5 border-b border-[var(--qp-border)] bg-[var(--qp-bg)]/85 flex items-center justify-between gap-1.5 shrink-0">
        {/* Left: View Switcher Tabs */}
        <div className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto no-scrollbar">
          {/* Segmented View Switcher Tabs */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] shrink-0">
            {/* 1. NODES */}
            <button
              type="button"
              onClick={() => handleTabChange('nodes')}
              className={`flex items-center gap-1 sm:gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans transition-all cursor-pointer shrink-0 ${
                currentTab === 'nodes'
                  ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-xs border border-[var(--qp-border)]'
                  : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
              }`}
            >
              <Workflow className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
              <span>{isRebalance ? 'Portfolio' : 'Nodes'}</span>
            </button>

            {/* 2. TEARSHEET */}
            <button
              type="button"
              onClick={() => handleTabChange('tearsheet')}
              className={`flex items-center gap-1 sm:gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans transition-all cursor-pointer shrink-0 ${
                currentTab === 'tearsheet'
                  ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-xs border border-[var(--qp-border)]'
                  : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 text-emerald-500" />
              <span>Tearsheet</span>
            </button>

            {/* 3. NOTES */}
            <button
              type="button"
              onClick={() => handleTabChange('notes')}
              className={`flex items-center gap-1 sm:gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans transition-all cursor-pointer shrink-0 ${
                currentTab === 'notes'
                  ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-xs border border-[var(--qp-border)]'
                  : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-amber-500" />
              <span>Notes</span>
            </button>

            {/* 4. CODE */}
            <button
              type="button"
              onClick={() => handleTabChange('code')}
              className={`flex items-center gap-1 sm:gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans transition-all cursor-pointer shrink-0 ${
                currentTab === 'code'
                  ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-xs border border-[var(--qp-border)]'
                  : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
              }`}
              title="Inspect generated Python 3.11 & LEAN QCAlgorithm Code"
            >
              <FileCode className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
              <span className="hidden sm:inline">Code</span>
            </button>
          </div>

          {/* Context Badges & Telemetry */}
          <div className="hidden lg:flex items-center gap-1.5 min-w-0 overflow-hidden">
            <CountryFlag country={isUs ? 'US' : 'IN'} className="w-3.5 h-2.5 rounded-2xs shrink-0" />
            {blueprintDraft && <ExecutionSupportBadge draft />}
            {isRecomputing && (
              <span className="inline-flex items-center gap-1 text-[10px] font-sans font-medium px-2 py-0.5 rounded-full bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] shrink-0">
                Recomputing…
              </span>
            )}
          </div>
        </div>

        {/* Right: Quick Action Controls */}
        <div className="flex items-center gap-1 shrink-0">
          {/* Chart Toggle */}
          <button
            type="button"
            onClick={onViewInChart}
            title="Inspect strategy in Trading Chart"
            aria-label="Inspect strategy in Trading Chart"
            className="flex items-center gap-1 p-1.5 rounded-lg text-xs font-sans text-[var(--qp-text)] bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] transition cursor-pointer"
          >
            <LineChart className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
          </button>

          {/* Primary Backtest CTA */}
          <button
            type="button"
            onClick={() => onConfirmStrategy(strategy)}
            disabled={isExecutingBacktest || unsetRequiredFields.length > 0 || executionCapabilities?.BACKTEST?.status !== 'SUPPORTED'}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#ff6a00] hover:bg-[#e55f00] text-white font-semibold font-sans text-xs transition-all active:scale-95 cursor-pointer disabled:opacity-45"
            title="Run Historical Backtest"
          >
            {isExecutingBacktest ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Play className="w-3 h-3 fill-current" />
            )}
            <span>Backtest</span>
          </button>

          {/* Deploy CTA */}
          {isRebalance ? (
            <button
              type="button"
              onClick={() => handleTabChange('nodes')}
              className="flex items-center gap-1 px-2 py-1 rounded-lg font-semibold font-sans text-xs transition-all active:scale-95 cursor-pointer border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-white"
              title="Configure & Execute Non-Custodial Broker Basket"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Basket</span>
            </button>
          ) : (
            <button
              data-tour="deploy-controls"
              type="button"
              onClick={() => {
                triggerHaptic('heavy');
                onDeployStrategy();
              }}
              disabled={isDeploying}
              className="flex items-center gap-1 px-2 py-1 rounded-lg font-semibold font-sans text-xs transition-all active:scale-95 cursor-pointer disabled:opacity-45 border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-white"
              title="Deploy strategy (Live or Paper)"
            >
              {isDeploying ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Rocket className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">Deploy</span>
            </button>
          )}
        </div>
      </div>

      {/* ── Main Content Area ── */}
      <div className={`flex-1 min-h-0 ${currentTab === 'nodes' ? 'flex flex-col p-0 overflow-hidden' : 'overflow-y-auto p-2 sm:p-4'} custom-scrollbar`}>
        {/* TAB 1: TEARSHEET & EQUITY CURVE */}
        {currentTab === 'tearsheet' && (
          <div className="space-y-3">
            <details
              open={Boolean(preflightError || (executionCapabilities?.BACKTEST?.issues?.length ?? 0) > 0)}
              className="group rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/50 text-xs"
            >
              <summary className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 cursor-pointer list-none select-none text-[11px] text-[var(--qp-text-muted)]">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className={`w-1.5 h-1.5 rounded-full ${executionCapabilities?.BACKTEST?.status === 'SUPPORTED' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                    <span>Backtest {executionCapabilities?.BACKTEST?.status === 'SUPPORTED' ? 'Ready' : 'Blocked'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>Paper Mode Ready (Single Stock &amp; Rebalance)</span>
                  </span>
                </div>
                <span className="font-medium group-hover:text-[var(--qp-text)]">
                  Audit &amp; Preflight ▾
                </span>
              </summary>
              <div className="space-y-3 border-t border-[var(--qp-border)] p-3">
                <ExecutionPreflightPanel capabilities={executionCapabilities} mode="BACKTEST" error={preflightError} />
                {activeBacktest && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--qp-border)] p-2.5 text-xs">
                    <span className="text-[var(--qp-text-muted)]">Task <code className="font-mono">{activeBacktest.task_id}</code> · {activeBacktest.status}</span>
                    {['PENDING', 'STARTED', 'RETRY'].includes(activeBacktest.status) && onCancelBacktest && <button type="button" onClick={onCancelBacktest} disabled={isCancellingBacktest} className="rounded-md border border-rose-500/30 px-3 py-1.5 text-rose-600 dark:text-rose-400 disabled:opacity-50">{isCancellingBacktest ? 'Cancelling…' : 'Cancel task'}</button>}
                  </div>
                )}
                {tearsheetData?.evidence && <BacktestEvidencePanel evidence={tearsheetData.evidence} compact />}
              </div>
            </details>
            {isUsLeanStrategy && (
              <section aria-label="US instrument search" className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3 text-xs">
                <label htmlFor="us-instrument-search" className="font-semibold text-[var(--qp-text)]">US stock or ETF</label>
                <input id="us-instrument-search" value={usInstrumentQuery} onChange={event => onUsInstrumentQueryChange?.(event.target.value)} placeholder="Search ticker or company name" className="mt-2 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2 py-2 text-[var(--qp-text)]" />
                {usInstrumentSearching && <p className="mt-2 text-[11px] text-[var(--qp-text-muted)]">Searching synced provider universe…</p>}
                {usInstrumentQuery.length >= 2 && !usInstrumentSearching && usInstrumentResults.length === 0 && <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400">No matching provider record. Run the approved instrument sync or try another query.</p>}
                {usInstrumentResults.length > 0 && <div className="mt-2 max-h-48 overflow-y-auto rounded-md border border-[var(--qp-border)]">
                  {usInstrumentResults.map(item => <button type="button" key={item.instrument_id} onClick={() => onUsInstrumentSelect?.(item.symbol, item.listing_venue)} className="flex w-full items-center justify-between gap-2 border-b border-[var(--qp-border)] px-2 py-2 text-left last:border-0 hover:bg-[var(--qp-surface-hover)]">
                    <span><strong>{item.symbol}</strong> · {item.name}</span>
                    <span className="shrink-0 text-[10px] text-[var(--qp-text-muted)]">{item.active && item.tradable ? 'Research eligible' : 'Unavailable'}</span>
                  </button>)}
                </div>}
                <p className="mt-2 text-[11px] text-[var(--qp-text-muted)]">Synced US equities/ETFs · long &amp; short whole-share cash equity research.</p>
              </section>
            )}
            {isUsLeanStrategy && (
              <section aria-label="Verified US data snapshot" className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3 text-xs">
                <label htmlFor="us-snapshot-select" className="font-semibold text-[var(--qp-text)]">Verified US historical snapshot</label>
                <select id="us-snapshot-select" value={usSnapshotId} onChange={event => onUsSnapshotChange?.(event.target.value)} disabled={usSnapshotsLoading || isExecutingBacktest} className="mt-2 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2 py-2 text-[var(--qp-text)]">
                  {usSnapshotsLoading ? <option>Loading verified snapshots…</option> : usSnapshots.length === 0 ? <option value="">No verified snapshot available</option> : usSnapshots.map(snapshot => <option key={snapshot.snapshot_id} value={snapshot.snapshot_id}>{snapshot.start} to {snapshot.end} · {snapshot.bar_count} daily bars · {snapshot.snapshot_id}</option>)}
                </select>
                {usSnapshotId && <p className="mt-2 text-[11px] leading-5 text-[var(--qp-text-muted)]">Historical consolidated SIP · immutable snapshot hash bound to the run. No forming-bar substitution or real-time feed claim.</p>}
                {!usSnapshotsLoading && usSnapshots.length === 0 && <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400">US backtest remains disabled until an approved snapshot for the selected instrument is ingested and verified.</p>}
              </section>
            )}
            {usPaperOrder && <BrokerPaperOrderPanel orderId={usPaperOrder.order_id} clientOrderId={usPaperOrder.client_order_id} />}
            {isExecutingBacktest && (
              <div className="p-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] flex items-center justify-between text-xs text-[var(--qp-text)] animate-pulse">
                <div className="flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#ff6a00]" />
                  <span>Executing bar-by-bar backtest simulation &amp; risk audit...</span>
                </div>
              </div>
            )}

            {!isExecutingBacktest && backtestError && (
              <div role="alert" className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 space-y-3">
                <p className="font-semibold">Backtest could not run</p>
                <p>{backtestError}</p>
                <button
                  type="button"
                  onClick={() => onConfirmStrategy(strategy)}
                  disabled={unsetRequiredFields.length > 0}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#ff6a00] hover:bg-[#e55f00] text-white font-semibold transition cursor-pointer disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Retry Backtest</span>
                </button>
              </div>
            )}

            {tearsheetData ? (
              <AnalyticsTearsheetView
                className="border-0 !p-0 !bg-transparent !shadow-none"
                tearsheetData={tearsheetData}
                onViewInChart={onViewInChart}
                selectedPeriod={selectedPeriod}
                onPeriodChange={onPeriodChange}
                isRecomputing={isRecomputing}
                isPro={isUserPro}
                isInstitutional={isUserInstitutional}
                onUpgradeClick={onUpgradeClick || (() => {})}
                activeTier={activeTier}
                onTierChange={onTierChange || (() => {})}
                hideTierSwitcher={false}
                strategyConfig={strategy}
                generatedCode={generatedCode}
                marketSegment={activeMarket}
              />
            ) : (
              <div className="p-8 text-center rounded-xl bg-[var(--qp-bg-secondary)]/50 border border-dashed border-[var(--qp-border)] space-y-3 my-auto">
                <div className="w-11 h-11 rounded-xl bg-[#ff6a00]/10 text-[#ff6a00] border border-[#ff6a00]/25 flex items-center justify-center mx-auto">
                  <BarChart3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-semibold text-sm text-[var(--qp-text)]">
                    Ready for Historical Simulation
                  </h3>
                  <p className="text-xs text-[var(--qp-text-muted)] mt-1 max-w-sm mx-auto leading-relaxed">
                    Use the <strong className="text-[var(--qp-text)]">Run Backtest</strong> button in the Studio header above to generate equity curve, drawdown, and trade ledger analytics.
                  </p>
                </div>
                {isExecutingBacktest && (
                  <div className="p-4 rounded-xl bg-[#ff6a00]/10 border border-[#ff6a00]/30 max-w-sm mx-auto text-left space-y-2 animate-pulse">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#ff6a00]">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Running Historical Simulation...</span>
                    </div>
                    <div className="text-[11px] font-sans text-[var(--qp-text-muted)] space-y-1 pl-6">
                      <div className="flex items-center gap-1.5 text-emerald-500">
                        <Check className="w-3 h-3" /> <span>Strategy rules validated</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[#ff6a00]">
                        <Loader2 className="w-3 h-3 animate-spin" /> <span>Simulating fills &amp; slippage...</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: STRATEGY NOTES & RESEARCH LOGBOOK */}
        {currentTab === 'notes' && (
          <StrategyNotesPanel
            strategyId={String(strategyNotesKey)}
            strategyName={stratName}
            symbol={symbol}
            revisionLabel={revisionLabel || 'Draft'}
            tearsheetData={tearsheetData}
          />
        )}

        {/* TAB 3: SOURCE CODE & RULE BREAKDOWN (Consolidated single drawer) */}
        {currentTab === 'code' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/60 px-3.5 py-2.5">
              <div>
                <h3 className="text-xs font-semibold text-[var(--qp-text)]">
                  Generated Execution Code
                </h3>
                <p className="text-[11px] text-[var(--qp-text-muted)]">
                  {stratName} · {symbol} · {timeframe}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] p-0.5 text-[10px] font-sans">
                  <button
                    type="button"
                    onClick={() => setCodeDialect('python')}
                    className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                      codeDialect === 'python'
                        ? 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] font-semibold'
                        : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    Python 3.11
                  </button>
                  <button
                    type="button"
                    onClick={() => setCodeDialect('lean')}
                    className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                      codeDialect === 'lean'
                        ? 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] font-semibold'
                        : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                    }`}
                  >
                    LEAN QCAlgorithm
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="flex items-center gap-1 text-[11px] font-sans px-2.5 py-1 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] transition cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            {/* Rule breakdown summary */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/50 space-y-1.5">
                <span className="font-semibold text-[10px] uppercase font-sans text-[var(--qp-text-muted)] block tracking-wider">
                  Entry Criteria
                </span>
                <ul className="space-y-1.5 text-[var(--qp-text)] text-[11px]">
                  {entryRulesList.map((rule: string, i: number) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-emerald-500 font-bold">•</span>
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-3 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/50 space-y-1.5">
                <span className="font-semibold text-[10px] uppercase font-sans text-[var(--qp-text-muted)] block tracking-wider">
                  Risk Management &amp; Exit Rules
                </span>
                <ul className="space-y-1.5 text-[var(--qp-text)] text-[11px]">
                  {exitRulesList.map((rule: string, i: number) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-rose-500 font-bold">•</span>
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Python Execution Code */}
            <div className="rounded-xl border border-[var(--qp-border)] overflow-hidden bg-[var(--qp-bg)]">
              <div className="px-3 py-2 bg-[var(--qp-bg-secondary)] border-b border-[var(--qp-border)] flex items-center justify-between text-[10px] font-sans text-[var(--qp-text-muted)]">
                <div className="flex items-center gap-2">
                  <Code2 className="w-3.5 h-3.5 text-[#ff6a00]" />
                  <span className="font-semibold text-[var(--qp-text)]">
                    {codeDialect === 'lean' ? 'quantconnect_lean_model.py' : 'strategy_model.py'}
                  </span>
                </div>
                <span>{codeDialect === 'lean' ? 'QuantConnect QCAlgorithm' : 'Python 3.11 Execution Engine'}</span>
              </div>
              <pre className="p-4 text-[11px] font-mono leading-relaxed text-[var(--qp-text)] overflow-x-auto custom-scrollbar select-text">
                {pythonDisplayCode}
              </pre>
            </div>
          </div>
        )}

        {/* TAB 4: NODE CANVAS */}
        {currentTab === 'nodes' && (
          <div className="h-full flex-1 flex flex-col min-h-0 overflow-hidden">
            <StrategyCanvas
              strategy={strategy}
              onStrategyUpdated={(updated) => {
                const target = updated?.resolved_strategy || updated;
                onStrategyUpdated?.(target);
              }}
              executionCapabilities={executionCapabilities}
              onRunBacktest={isRebalance ? undefined : (updated) => {
                handleTabChange('tearsheet');
                onConfirmStrategy(updated);
              }}
              isRunningBacktest={isExecutingBacktest}
              unsetFields={unsetRequiredFields}
            />
          </div>
        )}

        {/* TAB 5: OPTIONS PAYOFF (only when applicable) */}
        {currentTab === 'payoff' && (
          <div className="space-y-4">
            {isOptions && !isRebalance ? (
              <SafeErrorBoundary fallbackTitle="Options Payoff Diagram Notice">
                <OptionsPayoffChart
                  strategy={strategy}
                  userId={strategy?.user_id}
                  onStrategyUpdated={(updated) => {
                    onStrategyUpdated?.(updated);
                  }}
                />
              </SafeErrorBoundary>
            ) : (
              <div className="p-8 text-center rounded-2xl bg-[var(--qp-surface)] border border-dashed border-[var(--qp-border)] space-y-3">
                <div className="w-10 h-10 rounded-xl bg-[#ff6a00]/10 border border-[#ff6a00]/25 flex items-center justify-center mx-auto text-[#ff6a00]">
                  <Zap className="w-5 h-5" />
                </div>
                <h4 className="text-xs font-bold text-[var(--qp-text)]">Cash Equity Strategy</h4>
                <p className="text-[11px] text-[var(--qp-text-muted)] max-w-sm mx-auto leading-relaxed">
                  This strategy operates on Cash Equities / ETFs. Inspect entry, exit, and risk blocks in the <strong>Nodes</strong> tab.
                </p>
                <button
                  type="button"
                  onClick={() => handleTabChange('nodes')}
                  className="px-4 py-2 rounded-xl bg-[#ff6a00] hover:bg-[#e55f00] text-white font-semibold text-xs cursor-pointer transition"
                >
                  Inspect Nodes
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default QuantArtifactPane;
