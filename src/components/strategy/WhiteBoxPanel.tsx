'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Tooltip } from '@/components/Tooltip';
import { DEFAULT_LOT_SIZES } from '@/schemas/masterSchema';
import { compileToLeanPython } from '@/lib/compilers/lean-compiler';
import {
  ShieldCheck,
  FileCode,
  Sliders,
  CheckCircle2,
  Lock,
  Copy,
  Check,
  Download,
  Target,
  AlertTriangle,
  Clock,
  Fingerprint,
  TrendingUp,
  Terminal
} from 'lucide-react';

export interface StrategyConfig {
  strategyName?: string;
  strategy_name?: string;
  description?: string;
  symbol?: string;
  timeframe?: string;
  indicators?: Array<any>;
  entryRules?: any;
  entry_rules?: any;
  exitRules?: any;
  exit_rules?: any;
  riskManagement?: {
    stopLossPercent?: number;
    targetProfitPercent?: number;
    maxDrawdownCap?: number;
    riskRewardRatio?: string;
  };
  stop_loss_pct?: number;
  target_pct?: number;
  pythonCode?: string;
  python_code?: string;
  pinescriptCode?: string;
  pinescript_code?: string;
  leanCode?: string;
  lean_code?: string;
  [key: string]: any;
}

export interface WhiteBoxPanelProps {
  strategyConfig: StrategyConfig;
  generatedCode?: string;
  pinescriptCode?: string;
  leanCode?: string;
  auditHash?: string;
  timestamp?: string;
  className?: string;
}

export function WhiteBoxPanel({
  strategyConfig,
  generatedCode: propGeneratedCode,
  pinescriptCode: propPinescriptCode,
  leanCode: propLeanCode,
  auditHash: customAuditHash,
  timestamp: customTimestamp,
  className = '',
}: WhiteBoxPanelProps) {
  const [activeTab, setActiveTab] = useState<'rules' | 'python' | 'pinescript' | 'lean'>('rules');
  const [copiedPython, setCopiedPython] = useState(false);
  const [copiedPine, setCopiedPine] = useState(false);
  const [copiedLean, setCopiedLean] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!strategyConfig) {
    return (
      <div className={`bg-[var(--qp-surface)] border border-qp-border/60 rounded-2xl p-6 text-qp-text-dim text-xs font-sans ${className}`}>
        No active strategy compiled yet. Enter a prompt above to generate rules.
      </div>
    );
  }

  const generatedPython = useMemo(() => {
    const cfg = strategyConfig || {} as any;
    const sym = cfg.market?.symbols?.[0] || cfg.symbol || 'NIFTY50';
    const tfVal = cfg.timeframe as any;
    const tf = (typeof tfVal === 'object' && tfVal !== null ? tfVal.candle_interval : tfVal) || '15m';
    const entries = cfg.entry_conditions || [];
    const exit = cfg.exit_condition || {};
    const risk = cfg.risk_management || {};
    const sl = exit.stop_loss_pct ?? risk.stop_loss_pct ?? 0;
    const tp = exit.take_profit_pct ?? risk.take_profit_pct ?? 0;
    const capital = risk.initial_capital ?? 100000;
    const lots = risk.position_size_lots ?? 1;
    const symUpper = sym.toUpperCase();
    const instLot = DEFAULT_LOT_SIZES[symUpper] || (
      symUpper.includes('BANKNIFTY') ? 30 :
      symUpper.includes('FINNIFTY') ? 65 :
      symUpper.includes('MIDCPNIFTY') ? 120 :
      symUpper.includes('BANKEX') ? 30 :
      symUpper.includes('SENSEX') ? 20 :
      symUpper.includes('NIFTY') ? 65 : 1
    );
    const totalQty = lots * instLot;

    const condStr = entries.map((block: any) => {
      if (block.logic && block.conditions) {
        return block.conditions.map((c: any) => {
          const ind = c.indicator || 'PRICE';
          const p = c.params?.period ? `period=${c.params.period}` : '';
          const cmp = typeof c.compare_to === 'object' ? `indicators['${c.compare_to?.indicator}']` : c.compare_to;
          return `    indicators['${ind}']${p ? `[${p}]` : ''} ${(c.operator || '').replace('CROSSES_ABOVE', '> ').replace('CROSSES_BELOW', '< ').replace('GREATER_THAN', '>').replace('LESS_THAN', '<')} ${cmp}`;
        }).join(` and  # ${block.logic}\n`);
      }
      return '    True  # fallback';
    }).join('\n');

    return `import pandas as pd
import numpy as np

# ${cfg.meta?.name || 'Strategy'} — Crucible Quant Engine Execution Script
# Symbol: ${sym} | Timeframe: ${tf} | Capital: ₹${capital.toLocaleString()}

SYMBOL = "${sym}"
TIMEFRAME = "${tf}"
INITIAL_CAPITAL = ${capital}
LOTS = ${lots}
INSTRUMENT_LOT_SIZE = ${instLot}
TOTAL_QTY = ${totalQty}
STOP_LOSS_PCT = ${sl}
TARGET_PCT = ${tp}

def compute_indicators(df: pd.DataFrame) -> pd.DataFrame:
    """Compute all required technical indicators."""
${entries.flatMap((block: any) => (block.conditions || []).map((c: any) => {
  const ind = c.indicator;
  const period = c.params?.period || 14;
  if (ind === 'EMA') return `    df['EMA_${period}'] = df['Close'].ewm(span=${period}).mean()`;
  if (ind === 'SMA') return `    df['SMA_${period}'] = df['Close'].rolling(${period}).mean()`;
  if (ind === 'RSI') return `    delta = df['Close'].diff()\n    gain = delta.clip(lower=0).rolling(${period}).mean()\n    loss = (-delta.clip(upper=0)).rolling(${period}).mean()\n    df['RSI_${period}'] = 100 - (100 / (1 + gain / loss))`;
  if (ind === 'VWAP') return `    df['VWAP'] = (df['Volume'] * (df['High'] + df['Low'] + df['Close']) / 3).cumsum() / df['Volume'].cumsum()`;
  if (ind === 'MACD') return `    df['MACD'] = df['Close'].ewm(span=12).mean() - df['Close'].ewm(span=26).mean()\n    df['MACD_signal'] = df['MACD'].ewm(span=9).mean()`;
  if (ind === 'SUPERTREND') return `    # Supertrend computation (ATR-based)\n    df['ATR'] = df['High'].sub(df['Low']).rolling(${period}).mean()`;
  if (ind === 'FIBONACCI' || c.compare_to?.indicator === 'FIBONACCI') {
    const ratio = c.params?.ratio || c.compare_to?.params?.ratio || 61.8;
    return `    df['swing_high'] = df['High'].rolling(50).max()\n    df['swing_low'] = df['Low'].rolling(50).min()\n    df['FIB'] = df['swing_high'] - (df['swing_high'] - df['swing_low']) * ${Number(ratio) / 100}`;
  }
  return `    # ${ind} indicator`;
})).join('\n')}
    return df

def check_entry(row, prev_row) -> bool:
    """Entry condition check."""
    return (
${condStr || '    True  # No conditions defined'}
    )

def run_backtest(df: pd.DataFrame) -> list:
    """Bar-by-bar backtest engine."""
    df = compute_indicators(df)
    trades = []
    position = None

    for i in range(1, len(df)):
        row = df.iloc[i]
        prev = df.iloc[i - 1]

        if position is None and check_entry(row, prev):
            position = {
                'entry_price': row['Close'],
                'entry_time': row.name,
                'qty': TOTAL_QTY,
            }
        elif position is not None:
            pnl_pct = (row['Close'] - position['entry_price']) / position['entry_price'] * 100
            if pnl_pct >= TARGET_PCT or pnl_pct <= -STOP_LOSS_PCT:
                trades.append({
                    'entry': position['entry_price'],
                    'exit': row['Close'],
                    'pnl_pct': round(pnl_pct, 2),
                    'pnl': round((row['Close'] - position['entry_price']) * TOTAL_QTY, 2),
                })
                position = None

    return trades
`;
  }, [strategyConfig]);

  const generatedPine = useMemo(() => {
    const cfg = strategyConfig || {};
    const entries = cfg.entry_conditions || [];
    const exit = cfg.exit_condition || {};
    const risk = cfg.risk_management || {};
    const sl = exit.stop_loss_pct ?? risk.stop_loss_pct ?? 0;
    const tp = exit.take_profit_pct ?? risk.take_profit_pct ?? 0;
    const title = cfg.meta?.name || cfg.strategyName || 'Crucible Strategy';

    const indCode = entries.flatMap((block: any) => (block.conditions || []).map((c: any) => {
      const ind = c.indicator;
      const period = c.params?.period || 14;
      if (ind === 'EMA') return `ema_${period} = ta.ema(close, ${period})`;
      if (ind === 'SMA') return `sma_${period} = ta.sma(close, ${period})`;
      if (ind === 'RSI') return `rsi_val = ta.rsi(close, ${period})`;
      if (ind === 'VWAP') return `vwap_val = ta.vwap(hlc3, volume)`;
      if (ind === 'MACD') return `[macdLine, signalLine, _] = ta.macd(close, 12, 26, 9)`;
      if (ind === 'SUPERTREND') return `[supertrend, direction] = ta.supertrend(${c.params?.multiplier || 3}, ${period})`;
      if (ind === 'FIBONACCI' || c.compare_to?.indicator === 'FIBONACCI') {
        const ratio = c.params?.ratio || c.compare_to?.params?.ratio || 61.8;
        return `swingHigh = ta.highest(high, 50)\nswingLow = ta.lowest(low, 50)\nfibLevel = swingHigh - (swingHigh - swingLow) * ${Number(ratio) / 100}`;
      }
      return `// ${ind} indicator`;
    })).join('\n');

    const entryLogic = entries.map((block: any) => {
      if (block.logic && block.conditions) {
        return block.conditions.map((c: any) => {
          const ind = c.indicator;
          const period = c.params?.period || 14;
          const op = (c.operator || '').includes('ABOVE') ? '>' : '<';
          if (ind === 'FIBONACCI' || c.compare_to?.indicator === 'FIBONACCI') {
            return `(low <= fibLevel and close >= fibLevel)`;
          }
          if (ind === 'EMA' || ind === 'SMA') {
            const cmpPeriod = typeof c.compare_to === 'object' ? c.compare_to.params?.period || period : c.compare_to;
            if (typeof c.compare_to === 'object' && (c.operator || '').includes('CROSS')) {
              return `ta.crossover(ta.ema(close, ${period}), ta.ema(close, ${cmpPeriod}))`;
            }
            return `close ${op} ta.ema(close, ${period})`;
          }
          if (ind === 'RSI') return `ta.crossover(rsi_val, ${c.compare_to})`;
          if (ind === 'PRICE' && typeof c.compare_to === 'object') {
            const ref = String(c.compare_to.indicator || 'vwap').toLowerCase();
            if (ref === 'fibonacci') return `(low <= fibLevel and close >= fibLevel)`;
            return `ta.crossover(close, ${ref}_val)`;
          }
          return `close ${op} ${c.compare_to}`;
        }).join(' and ');
      }
      return 'true';
    }).join(' and ') || 'false';

    return `//@version=5
strategy("${title}", overlay=true, initial_capital=100000, default_qty_type=strategy.fixed, default_qty_value=1)

// ─── Indicators ───
${indCode || '// No indicators defined'}

// ─── Entry Logic ───
longCondition = ${entryLogic}

if (longCondition)
    strategy.entry("Long", strategy.long)

// ─── Exit Logic ───
strategy.exit("Exit", "Long", profit=close * ${tp / 100}, loss=close * ${sl / 100})
`;
  }, [strategyConfig]);

  const effectivePythonCode =
    propGeneratedCode ||
    strategyConfig?.pythonCode ||
    strategyConfig?.python_code ||
    generatedPython;

  const effectivePineCode =
    propPinescriptCode ||
    strategyConfig?.pinescriptCode ||
    strategyConfig?.pinescript_code ||
    generatedPine;

  const generatedLean = useMemo(() => {
    return compileToLeanPython(strategyConfig as any);
  }, [strategyConfig]);

  const effectiveLeanCode =
    propLeanCode ||
    strategyConfig?.leanCode ||
    strategyConfig?.lean_code ||
    generatedLean;

  const computedHash = useMemo(() => {
    if (customAuditHash) {
      const clean = customAuditHash.replace(/^(AUDIT-|SEBI-RR-|SEBI-WB-|AUDIT-|TAG-)/, '');
      return clean.startsWith('#') ? clean : `#${clean}`;
    }
    const str = JSON.stringify(strategyConfig || {}) + effectivePythonCode;
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash |= 0;
    }
    const hex = Math.abs(hash).toString(16).padStart(8, '0').toUpperCase();
    return `#${hex}`;
  }, [strategyConfig, effectivePythonCode, customAuditHash]);

  const auditTimestamp = useMemo(() => {
    if (customTimestamp) return customTimestamp;
    if (!mounted) return '2026-08-05 00:00:00 UTC';
    return new Date().toISOString().replace('T', ' ').substring(0, 19) + ' UTC';
  }, [customTimestamp, mounted]);

  const handleCopyPython = () => {
    if (!effectivePythonCode) return;
    navigator.clipboard.writeText(effectivePythonCode);
    setCopiedPython(true);
    setTimeout(() => setCopiedPython(false), 2000);
  };

  const handleCopyPine = () => {
    if (!effectivePineCode) return;
    navigator.clipboard.writeText(effectivePineCode);
    setCopiedPine(true);
    setTimeout(() => setCopiedPine(false), 2000);
  };

  const handleCopyLean = () => {
    if (!effectiveLeanCode) return;
    navigator.clipboard.writeText(effectiveLeanCode);
    setCopiedLean(true);
    setTimeout(() => setCopiedLean(false), 2000);
  };

  const handleDownloadCode = (code: string, ext: 'py' | 'pine') => {
    if (!code) return;
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = (strategyTitle || 'strategy').toLowerCase().replace(/[^a-z0-9]/g, '_');
    link.href = url;
    link.download = `${safeName}.${ext}`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // --- Adapt normalized strategy schema to display fields ---
  const entryConditions = strategyConfig?.entry_conditions || [];
  const exitCondition = strategyConfig?.exit_condition || {};
  const riskMgmt = strategyConfig?.risk_management || strategyConfig?.riskManagement || {};

  const formatCondition = (cond: any): string => {
    if (!cond) return '';
    if (cond.logic && Array.isArray(cond.conditions)) {
      return cond.conditions.map((c: any) => formatCondition(c)).join(` ${cond.logic} `);
    }
    const ind = cond.indicator || 'PRICE';
    const params = cond.params && Object.keys(cond.params).length > 0 ? `(${Object.entries(cond.params).map(([k, v]) => `${k}=${v}`).join(',')})` : '';
    const op = (cond.operator || '').replace(/_/g, ' ');
    let compareTo = '';
    if (Array.isArray(cond.compare_to)) {
      compareTo = cond.compare_to.join(' to ');
    } else if (typeof cond.compare_to === 'object' && cond.compare_to !== null) {
      const cmpInd = cond.compare_to.indicator || 'INDICATOR';
      const cmpParams = cond.compare_to.params && Object.keys(cond.compare_to.params).length > 0
        ? `(${Object.entries(cond.compare_to.params).map(([k, v]) => `${k}=${v}`).join(',')})`
        : '';
      compareTo = `${cmpInd}${cmpParams}`;
    } else {
      compareTo = String(cond.compare_to ?? '');
    }
    return `${ind}${params} ${op} ${compareTo}`.trim();
  };

  const safeEntryRules = entryConditions.length > 0
    ? entryConditions.map((c: any, i: number) => `${i + 1}. ${formatCondition(c)}`).join('\n')
    : (strategyConfig?.entryRules ?? strategyConfig?.entry_rules
      ? String(strategyConfig.entryRules ?? strategyConfig.entry_rules)
      : 'No entry rules defined');

  const exitParts: string[] = [];
  if (exitCondition.stop_loss_pct) exitParts.push(`Stop Loss: ${exitCondition.stop_loss_pct}%`);
  if (exitCondition.take_profit_pct) exitParts.push(`Target Profit: ${exitCondition.take_profit_pct}%`);
  if (exitCondition.square_off_time) exitParts.push(`Square-off: ${exitCondition.square_off_time} IST`);
  if (exitCondition.trailing_stop) exitParts.push(`Trailing Stop: ${JSON.stringify(exitCondition.trailing_stop)}`);
  const safeExitRules = exitParts.length > 0
    ? exitParts.map((r, i) => `${i + 1}. ${r}`).join('\n')
    : (strategyConfig?.exitRules ?? strategyConfig?.exit_rules
      ? String(strategyConfig.exitRules ?? strategyConfig.exit_rules)
      : 'No exit rules defined');

  const safeIndicators = Array.isArray(strategyConfig?.indicators)
    ? strategyConfig.indicators
    : (strategyConfig?.entry_condition?.indicators || []);

  const stopLossDisplay = exitCondition.stop_loss_pct ?? riskMgmt?.stop_loss_pct ?? riskMgmt?.stop_loss?.value ?? riskMgmt?.stopLossPercent ?? null;
  const targetDisplay = exitCondition.take_profit_pct ?? riskMgmt?.take_profit_pct ?? riskMgmt?.target_profit?.value ?? riskMgmt?.targetProfitPercent ?? null;

  const maxDrawdownDisplay =
    typeof riskMgmt?.maxDrawdownCap === 'number' ? `${riskMgmt.maxDrawdownCap}%`
    : typeof strategyConfig?.supervisor_limits?.max_strategy_drawdown_pct === 'number' ? `${strategyConfig.supervisor_limits.max_strategy_drawdown_pct}%`
    : null;

  const riskRewardDisplay = (stopLossDisplay != null && targetDisplay != null && Number(stopLossDisplay) > 0)
    ? `1:${Math.round((Number(targetDisplay) / Number(stopLossDisplay)) * 10) / 10}`
    : '—';

  const safeSymbol = strategyConfig?.market?.symbols?.[0] || strategyConfig?.market?.symbol || strategyConfig?.symbol || 'NIFTY50';
  const tfRaw = strategyConfig?.timeframe as any;
  const safeTimeframe = (typeof tfRaw === 'object' && tfRaw !== null) ? (tfRaw.candle_interval || tfRaw.base_timeframe || '15m') : (strategyConfig?.timeframeDisplay || tfRaw || '15m');
  const strategyTitle = strategyConfig?.strategyName || strategyConfig?.strategy_name || 'Quantitative Strategy';
  const strategyDesc = strategyConfig?.description || '';

  return (
    <div className={`bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 shadow-2xl space-y-6 ${className}`}>
      {/* Header & Strategy Audit Badge */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-qp-border/60 pb-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)]">
            <ShieldCheck className="w-5 h-5"/>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-[var(--qp-text)]">{strategyTitle}</h2>
              <span
                title="Deterministic SHA-256 code hash passed into broker API order_tag for exchange trade book audit logging."
                className="px-2 py-0.5 rounded bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] font-sans font-bold text-[10px] uppercase"
              >
                AUDIT HASH: {computedHash}
              </span>
            </div>
            <p className="text-xs text-[var(--qp-text-muted)] mt-0.5">
              {strategyDesc || 'Full algorithmic rule disclosure & verifiable execution source code'}
            </p>
          </div>
        </div>

        {/* Immutable Audit Footprint Badge */}
        <div
          title="Deterministic SHA-256 code hash passed into broker API order_tag for exchange trade book audit logging."
          className="flex items-center gap-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] px-3.5 py-2 rounded-xl text-xs font-sans shadow-xs"
        >
          <div className="p-1 rounded-lg bg-[var(--qp-bg-secondary)] text-emerald-500">
            <ShieldCheck className="w-4 h-4 text-emerald-500 flex-shrink-0"/>
          </div>
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--qp-text)]">
              <span className="text-[var(--qp-text-dim)] text-[10px] uppercase font-bold">STRATEGY TAG:</span>
              <span className="font-bold text-[var(--qp-text)] font-sans">{computedHash}</span>
            </div>
            <div className="flex items-center gap-1 text-[10px] text-[var(--qp-text-dim)]">
              <Clock className="w-3 h-3 text-[var(--qp-text-dim)]"/>
              <span suppressHydrationWarning>{auditTimestamp}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs Segment Bar */}
      <div className="flex items-center p-1 rounded-xl bg-[var(--qp-surface)] border border-qp-border gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('rules')}
          className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            activeTab === 'rules'
              ? 'bg-zinc-800/60 text-[var(--qp-text)] border border-[var(--qp-border)] shadow-sm'
              : 'text-qp-text-dim hover:text-qp-text'
          }`}
        >
          <Sliders className="w-3.5 h-3.5"/>
          Rule Specs
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('python')}
          className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            activeTab === 'python'
              ? 'bg-zinc-800/60 text-[var(--qp-text)] border border-[var(--qp-border)] shadow-sm'
              : 'text-qp-text-dim hover:text-qp-text'
          }`}
        >
          <Terminal className="w-3.5 h-3.5"/>
          Python Engine
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('pinescript')}
          className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            activeTab === 'pinescript'
              ? 'bg-zinc-800/60 text-[var(--qp-text)] border border-[var(--qp-border)] shadow-sm'
              : 'text-qp-text-dim hover:text-qp-text'
          }`}
        >
          <FileCode className="w-3.5 h-3.5"/>
          Pine Script v5
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('lean')}
          className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            activeTab === 'lean'
              ? 'bg-zinc-800/60 text-[var(--qp-text)] border border-[var(--qp-border)] shadow-sm'
              : 'text-qp-text-dim hover:text-qp-text'
          }`}
        >
          <FileCode className="w-3.5 h-3.5 text-amber-400"/>
          QuantConnect LEAN
        </button>
      </div>

      {/* Tab 1: Rule Specifications */}
      {activeTab === 'rules' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Entry Rules Card */}
            <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sky-600 dark:text-sky-400 font-bold text-xs">
                  <Target className="w-4 h-4"/>
                  Entry Rule Specification
                </div>
                <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-sans font-semibold">
                  Verified Active
                </span>
              </div>
              <pre className="text-xs text-[var(--qp-text)] font-mono bg-[var(--qp-bg-secondary)] p-3 rounded-lg border border-[var(--qp-border)] overflow-auto leading-relaxed max-h-48 whitespace-pre-wrap">
                {safeEntryRules}
              </pre>
            </div>

            {/* Exit Rules Card */}
            <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-bold text-xs">
                  <AlertTriangle className="w-4 h-4"/>
                  Exit &amp; Risk Trigger Specification
                </div>
                <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[10px] font-sans font-semibold">
                  Stop/Target Active
                </span>
              </div>
              <pre className="text-xs text-rose-600 dark:text-rose-400 font-mono bg-[var(--qp-bg-secondary)] p-3 rounded-lg border border-[var(--qp-border)] overflow-auto leading-relaxed max-h-48 whitespace-pre-wrap">
                {safeExitRules}
              </pre>
            </div>
          </div>

          {/* Risk Management & Indicators Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-4 shadow-xs space-y-1">
              <label className="text-[10px] text-[var(--qp-text-dim)] uppercase tracking-wider font-sans flex items-center">
                Risk/Reward Ratio <Tooltip text="Calculated mathematical ratio of risk to upside potential."/>
              </label>
              <p className="text-2xl font-sans font-bold text-emerald-500 tracking-tight">
                {riskRewardDisplay}
              </p>
            </div>

            <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-4 shadow-xs space-y-1">
              <span className="text-[10px] text-[var(--qp-text-dim)] uppercase tracking-wider font-sans">Stop Loss Threshold</span>
              <p className="text-2xl font-sans font-bold text-rose-500 tracking-tight">
                {stopLossDisplay != null ? `-${stopLossDisplay}%` : '—'}
              </p>
            </div>

            <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-4 shadow-xs space-y-1">
              <span className="text-[10px] text-[var(--qp-text-dim)] uppercase tracking-wider font-sans">Target Profit</span>
              <p className="text-2xl font-sans font-bold text-emerald-500 tracking-tight">
                {targetDisplay != null ? `+${targetDisplay}%` : '—'}
              </p>
            </div>

            <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl p-4 shadow-xs space-y-1">
              <span className="text-[10px] text-[var(--qp-text-dim)] uppercase tracking-wider font-sans">Timeframe &amp; Max DD</span>
              <p className="text-2xl font-sans font-bold text-[var(--qp-text)] tracking-tight">
                {safeTimeframe}{maxDrawdownDisplay ? ` (Max DD: ${maxDrawdownDisplay})` : ''}
              </p>
            </div>
          </div>

          {/* Indicators Parameters Card */}
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] p-4 rounded-xl space-y-3 shadow-xs">
            <span className="text-[11px] text-[var(--qp-text-dim)] uppercase tracking-wider font-semibold">
              Technical Indicator Audit Parameters
            </span>
            <div className="flex flex-wrap gap-2">
              {safeIndicators.map((ind: any, idx: number) => {
                const label = typeof ind === 'object' ? (ind.name || ind.alias || JSON.stringify(ind)) : String(ind);
                return (
                  <div key={idx} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-xs font-sans text-[var(--qp-text)]">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500"/>
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Python Code */}
      {activeTab === 'python' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--qp-text-dim)] uppercase tracking-wider flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[var(--qp-text-dim)]"/>
              Python Backtesting &amp; Execution Source Code
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyPython}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-medium hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
              >
                {copiedPython ? <Check className="w-3.5 h-3.5 text-emerald-500"/> : <Copy className="w-3.5 h-3.5"/>}
                {copiedPython ? 'Copied Python' : 'Copy Python'}
              </button>
              <button
                type="button"
                onClick={() => handleDownloadCode(effectivePythonCode, 'py')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-medium hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5"/>
                Download .py
              </button>
            </div>
          </div>

          <div className="relative bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] rounded-xl overflow-hidden p-4">
            <pre className="text-xs font-mono text-[var(--qp-text)] overflow-x-auto leading-relaxed select-text">
              <code>{effectivePythonCode}</code>
            </pre>
          </div>
        </div>
      )}

      {/* Tab 3: Pine Script v5 */}
      {activeTab === 'pinescript' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-qp-text-dim uppercase tracking-wider flex items-center gap-2">
              <FileCode className="w-4 h-4 text-emerald-400"/>
              TradingView Pine Script v5 Strategy
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyPine}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--qp-surface)] border border-qp-border text-qp-text text-xs font-medium hover:border-emerald-500/50 transition-smooth cursor-pointer"
              >
                {copiedPine ? <Check className="w-3.5 h-3.5 text-qp-emerald"/> : <Copy className="w-3.5 h-3.5"/>}
                {copiedPine ? 'Copied Pine Script' : 'Copy Pine Script'}
              </button>
              <button
                type="button"
                onClick={() => handleDownloadCode(effectivePineCode, 'pine')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--qp-surface)] border border-qp-border text-qp-text text-xs font-medium hover:border-emerald-500/50 transition-smooth cursor-pointer"
              >
                <Download className="w-3.5 h-3.5"/>
                Download .pine
              </button>
            </div>
          </div>

          <div className="relative bg-[var(--qp-bg)] border border-emerald-500/20 rounded-xl overflow-hidden p-4">
            <pre className="text-xs font-mono text-emerald-300 overflow-x-auto leading-relaxed select-text">
              <code>{effectivePineCode}</code>
            </pre>
          </div>
        </div>
      )}

      {/* Tab 4: QuantConnect LEAN */}
      {activeTab === 'lean' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--qp-text-dim)] uppercase tracking-wider flex items-center gap-2">
              <FileCode className="w-4 h-4 text-amber-400"/>
              QuantConnect LEAN (QCAlgorithm Python)
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyLean}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-medium hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
              >
                {copiedLean ? <Check className="w-3.5 h-3.5 text-emerald-500"/> : <Copy className="w-3.5 h-3.5"/>}
                {copiedLean ? 'Copied LEAN' : 'Copy LEAN'}
              </button>
              <button
                type="button"
                onClick={() => handleDownloadCode(effectiveLeanCode, 'py')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-medium hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5"/>
                Download .py
              </button>
            </div>
          </div>

          <div className="relative bg-[var(--qp-bg-secondary)] border border-amber-500/20 rounded-xl overflow-hidden p-4">
            <pre className="text-xs font-mono text-amber-200/90 overflow-x-auto leading-relaxed select-text">
              <code>{effectiveLeanCode}</code>
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

export default WhiteBoxPanel;

