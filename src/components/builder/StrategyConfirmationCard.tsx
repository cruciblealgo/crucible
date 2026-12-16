"use client";

import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Play,
  Languages,
  Layers,
  Clock,
  Target,
  Sliders,
  Check,
  Loader2,
  Workflow,
  Pencil,
} from 'lucide-react';
import { SynthesisSpec, AmbiguityItem } from '@/schemas/synthesisSpec';
import { REQUIRED_FIELD_BY_PATH } from '@/lib/compliance/requiredFields';
import { useBroker } from '@/context/BrokerContext';
import { classifyStrategyTier } from '@/lib/strategy-tier';

interface StrategyConfirmationCardProps {
  spec: SynthesisSpec | any;
  onConfirm: (resolvedStrategy: any) => void | Promise<void>;
  isRunning?: boolean;
  onViewCanvas?: () => void;
  onViewPayoff?: () => void;
  unsetFields?: string[];
  onStrategyUpdated?: (updated: any) => void;
}

export default function StrategyConfirmationCard({
  spec,
  onConfirm,
  isRunning = false,
  onViewCanvas,
  unsetFields,
  onStrategyUpdated,
}: StrategyConfirmationCardProps) {
  useBroker();
  const [showHindi, setShowHindi] = useState(false);
  const [strategy, setStrategy] = useState<any>(() => spec?.resolved_strategy || {});
  const [editingPill, setEditingPill] = useState<string | null>(null);
  const [appliedFields, setAppliedFields] = useState<Record<string, boolean>>({});
  const [isConfirmed, setIsConfirmed] = useState(false);
  const wasRunningRef = React.useRef(false);

  const tierInfo = classifyStrategyTier(strategy || spec?.resolved_strategy);
  const ambiguities: AmbiguityItem[] =
    spec?.ambiguities_detected || spec?.assumptions_and_clarifications || [];

  const [inputValues, setInputValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    ambiguities.forEach((item: AmbiguityItem) => {
      initial[item.field] = String(item.default_value ?? '');
    });
    return initial;
  });

  useEffect(() => {
    if (spec) {
      const initial: Record<string, string> = {};
      const list = spec.ambiguities_detected || spec.assumptions_and_clarifications || [];
      list.forEach((item: AmbiguityItem) => {
        initial[item.field] = String(item.default_value ?? '');
      });
      setInputValues(initial);
      setStrategy(spec.resolved_strategy || {});
      setAppliedFields({});
      setIsConfirmed(false);
      setEditingPill(null);
    }
  }, [spec]);

  useEffect(() => {
    if (wasRunningRef.current && !isRunning) setIsConfirmed(false);
    wasRunningRef.current = isRunning;
  }, [isRunning]);

  const market = strategy?.market || {};
  const symbol = market.symbols?.[0] || market.symbol || strategy?.symbol || 'NIFTYBEES';
  const tfObj = typeof strategy?.timeframe === 'object' && strategy?.timeframe !== null ? strategy.timeframe : null;
  const timeframe =
    tfObj?.candle_interval ||
    tfObj?.base_timeframe ||
    (typeof strategy?.timeframe === 'string' ? strategy.timeframe : null) ||
    strategy?.timeframeDisplay ||
    '1d';
  const squareOff = tfObj?.mandatory_square_off ?? tfObj?.square_off_time ?? null;

  const normSymUpper = String(symbol || '').toUpperCase();
  const isUS =
    ['SPY', 'QQQ', 'NVDA', 'AAPL', 'TSLA', 'MSFT', 'GLD', 'USO', 'TLT', 'IWM', 'AMZN', 'META', 'GOOGL'].some((k) =>
      normSymUpper.includes(k)
    ) || ['NASDAQ', 'NYSE', 'NYSE_ARCA', 'AMEX'].includes(market.exchange);

  const risk = strategy?.risk_management || {};
  const exitCond = strategy?.exit_condition || {};
  const entryCond = strategy?.entry_condition || {};

  const hasTPPoints =
    exitCond.take_profit_points != null ||
    risk.take_profit_points != null ||
    risk.target_profit?.points != null ||
    risk.target_profit?.mode === 'POINTS';
  const rawTP = hasTPPoints
    ? (exitCond.take_profit_points ?? risk.take_profit_points ?? risk.target_profit?.points ?? exitCond.take_profit_pct ?? risk.take_profit_pct ?? risk.target_profit?.value)
    : (exitCond.take_profit_pct ?? risk.take_profit_pct ?? risk.target_profit?.value ?? exitCond.take_profit_points ?? risk.take_profit_points);
  const targetProfit =
    rawTP !== undefined && rawTP !== null && rawTP !== '' && !isNaN(Number(rawTP))
      ? Number(rawTP)
      : null;
  const targetProfitMode = hasTPPoints ? 'POINTS' : (risk.target_profit?.mode ?? 'PERCENTAGE');

  const hasSLPoints =
    exitCond.stop_loss_points != null ||
    risk.stop_loss_points != null ||
    risk.stop_loss?.points != null ||
    risk.stop_loss?.mode === 'POINTS';
  const rawSL = hasSLPoints
    ? (exitCond.stop_loss_points ?? risk.stop_loss_points ?? risk.stop_loss?.points ?? exitCond.stop_loss_pct ?? risk.stop_loss_pct ?? risk.stop_loss?.value)
    : (exitCond.stop_loss_pct ?? risk.stop_loss_pct ?? risk.stop_loss?.value ?? exitCond.stop_loss_points ?? risk.stop_loss_points);
  const stopLoss =
    rawSL !== undefined && rawSL !== null && rawSL !== '' && !isNaN(Number(rawSL))
      ? Number(rawSL)
      : null;
  const stopLossMode = hasSLPoints ? 'POINTS' : (risk.stop_loss?.mode ?? 'PERCENTAGE');

  const positionSize = risk.position_size_value ?? risk.position_size_lots ?? 1;
  const maxDailyTrades = risk.max_trades_per_day ?? 5;
  const maxDrawdownGuard = strategy?.supervisor_limits?.max_strategy_drawdown_pct ?? 15;

  const entrySummaryList = useMemo<string[]>(() => {
    const list: string[] = [];
    const groups = Array.isArray(strategy?.entry_conditions) ? strategy.entry_conditions : [];
    for (const g of groups) {
      for (const c of g?.conditions || []) {
        const ind = c.indicator || 'PRICE';
        const period = c.params?.period ? `(${c.params.period})` : '';
        const op = String(c.operator || '').replace(/_/g, ' ').toLowerCase();
        const cmp =
          typeof c.compare_to === 'object' && c.compare_to !== null
            ? `${c.compare_to.indicator || ''}${c.compare_to.params?.period ? `(${c.compare_to.params.period})` : ''}`
            : String(c.compare_to ?? '');
        list.push(`${ind}${period} ${op} ${cmp}`.trim());
      }
    }
    if (list.length > 0) return list;
    const rawIndicators = Array.isArray(entryCond.indicators)
      ? entryCond.indicators
      : Array.isArray(strategy?.indicators)
      ? strategy.indicators
      : [];
    const formatted: string[] = rawIndicators
      .map((i: any) => String(typeof i === 'string' ? i : i?.name || i?.fn || i?.id || ''))
      .filter(Boolean);
    if (formatted.length > 0) return formatted;
    return [String(entryCond.signal_rule || entryCond.indicator || 'Signal & trend filter')];
  }, [strategy, entryCond]);

  if (!spec) return null;

  const archetype = spec.identified_archetype || strategy?.meta?.archetype || 'EQUITY_STRATEGY';
  const summary = showHindi && spec.hindi_summary ? spec.hindi_summary : spec.plain_english_summary;

  const applyFieldValue = (fieldKey: string, rawVal: string | number) => {
    const parsedNum = parseFloat(String(rawVal));
    const safeVal = !isNaN(parsedNum) ? parsedNum : rawVal;

    setAppliedFields((prev) => ({ ...prev, [fieldKey]: true }));
    setInputValues((prev) => ({ ...prev, [fieldKey]: String(safeVal) }));

    setStrategy((prevStrategy: any) => {
      const base = prevStrategy || spec?.resolved_strategy || {};
      const clone = JSON.parse(JSON.stringify(base));

      clone.meta = clone.meta || {};
      clone.market = clone.market || { symbols: [symbol], symbol };
      clone.timeframe = clone.timeframe || { candle_interval: timeframe, mandatory_square_off: null };
      clone.risk_management = clone.risk_management || {};
      clone.exit_condition = clone.exit_condition || {};
      clone.entry_condition = clone.entry_condition || {};

      const lowerKey = fieldKey.toLowerCase();
      if (lowerKey.includes('stop_loss') || lowerKey.includes('stoploss') || lowerKey === 'sl') {
        const existingMode = clone.risk_management.stop_loss?.mode || stopLossMode || 'PERCENTAGE';
        clone.risk_management.stop_loss = { mode: existingMode, value: safeVal };
        if (existingMode === 'POINTS') {
          clone.risk_management.stop_loss_points = safeVal;
          clone.exit_condition.stop_loss_points = safeVal;
        } else {
          clone.risk_management.stop_loss_pct = safeVal;
          clone.exit_condition.stop_loss_pct = safeVal;
        }
      } else if (
        lowerKey.includes('target_profit') ||
        lowerKey.includes('takeprofit') ||
        lowerKey === 'tp' ||
        lowerKey.includes('target')
      ) {
        const existingMode = clone.risk_management.target_profit?.mode || targetProfitMode || 'PERCENTAGE';
        clone.risk_management.target_profit = { mode: existingMode, value: safeVal };
        if (existingMode === 'POINTS') {
          clone.risk_management.take_profit_points = safeVal;
          clone.exit_condition.take_profit_points = safeVal;
        } else {
          clone.risk_management.take_profit_pct = safeVal;
          clone.exit_condition.take_profit_pct = safeVal;
        }
      } else if (
        lowerKey.includes('lot') ||
        lowerKey.includes('position_size') ||
        lowerKey.includes('quantity') ||
        lowerKey.includes('qty')
      ) {
        clone.risk_management.position_size_lots = safeVal;
        clone.risk_management.position_size_value = safeVal;
      } else {
        const parts = fieldKey.split('.');
        let curr = clone;
        for (let i = 0; i < parts.length - 1; i++) {
          if (!curr[parts[i]]) curr[parts[i]] = {};
          curr = curr[parts[i]];
        }
        curr[parts[parts.length - 1]] = safeVal;
      }

      onStrategyUpdated?.(clone);
      return clone;
    });
    setEditingPill(null);
  };

  const effectiveUnset = unsetFields || spec?.unset_required_fields || [];
  const hasSquareOffInCard = Boolean(
    squareOff ||
      strategy?.timeframe?.mandatory_square_off ||
      strategy?.timeframe?.square_off_time ||
      strategy?.exit_condition?.square_off_time
  );
  const slIsUnset =
    (stopLoss === null || stopLoss === undefined || isNaN(Number(stopLoss)) || Number(stopLoss) <= 0) &&
    !hasSquareOffInCard &&
    !strategy?.exit_condition?.stop_loss_points &&
    !strategy?.risk_management?.stop_loss_points &&
    !strategy?.risk_management?.max_loss_pct &&
    !(Array.isArray(strategy?.exit_conditions) && strategy.exit_conditions.some((c: any) => c.type === 'STOP_LOSS' || c.indicator === 'STOP_LOSS'));
  const tpIsUnset =
    (targetProfit === null || targetProfit === undefined || isNaN(Number(targetProfit)) || Number(targetProfit) <= 0) &&
    !strategy?.exit_condition?.take_profit_points &&
    !strategy?.risk_management?.take_profit_points &&
    !(Array.isArray(strategy?.exit_conditions) && strategy.exit_conditions.some((c: any) => c.type === 'TAKE_PROFIT' || c.indicator === 'TAKE_PROFIT'));
  const entryIsUnset =
    (!strategy?.entry_condition?.indicators || strategy.entry_condition.indicators.length === 0) &&
    (!strategy?.entry_conditions || strategy.entry_conditions.length === 0) &&
    (!strategy?.indicators || strategy.indicators.length === 0) &&
    !strategy?.signal_trigger_ast?.trigger_mode &&
    strategy?.entry_condition?.type !== 'SCHEDULED_TIME';

  const missingItems = effectiveUnset.filter(
    (f: string) =>
      !appliedFields[f] &&
      (f.includes('stop_loss')
        ? slIsUnset
        : f.includes('target_profit')
        ? tpIsUnset
        : f.includes('entry_condition')
        ? entryIsUnset
        : true)
  );
  const hasBlockingUnsetFields = missingItems.length > 0;

  const handleSyncAndBacktest = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsConfirmed(true);
    onConfirm(strategy);
  };

  return (
    <div
      className="mt-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] overflow-hidden font-sans text-xs transition-all"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-[var(--qp-bg-secondary)]/60 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--qp-border)]">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-semibold text-[var(--qp-text)]">
            Structured Strategy Spec
          </span>
          <span className="px-2 py-0.5 rounded-md bg-[var(--qp-surface)] border border-[var(--qp-border)] font-sans text-[10px] text-[var(--qp-text-muted)] uppercase">
            {String(archetype).replace(/_/g, ' ')}
          </span>
          <span
            className="px-2 py-0.5 rounded-md text-[10px] font-sans border border-[var(--qp-border)] text-[var(--qp-text-dim)] bg-[var(--qp-surface)]"
            title={tierInfo.description}
          >
            {tierInfo.badgeText}
          </span>
        </div>

        {spec.hindi_summary && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              setShowHindi(!showHindi);
            }}
            className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] font-sans text-[10px] transition cursor-pointer"
          >
            <Languages className="w-3 h-3 text-[#ff6a00]" />
            <span>{showHindi ? 'English' : 'हिंदी'}</span>
          </button>
        )}
      </div>

      <div className="p-3.5 space-y-3">
        {/* Summary */}
        {summary && (
          <p className="text-xs leading-relaxed text-[var(--qp-text)] bg-[var(--qp-bg-secondary)]/40 border border-[var(--qp-border)] rounded-lg p-2.5">
            {summary}
          </p>
        )}

        {/* 4 Structured Sections */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {/* 1. Universe & Timeframe */}
          <div className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/35 p-2.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-muted)]">
              <Target className="w-3 h-3 text-[#ff6a00]" />
              <span>Universe &amp; Timeframe</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 font-sans text-[11px]">
              <span className="px-2 py-0.5 rounded-md bg-[var(--qp-surface)] border border-[var(--qp-border)] font-semibold text-[var(--qp-text)]">
                {symbol}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]">
                {market.exchange || (isUS ? 'NYSE/NASDAQ' : 'NSE')}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]">
                <Clock className="w-2.5 h-2.5" />
                {timeframe}
              </span>
              {squareOff && (
                <span className="px-2 py-0.5 rounded-md bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]">
                  Close {squareOff}
                </span>
              )}
            </div>
          </div>

          {/* 2. Entry Rules */}
          <div className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/35 p-2.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-muted)]">
              <Sliders className="w-3 h-3 text-emerald-500" />
              <span>Entry Rules</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {entrySummaryList.slice(0, 3).map((rule, idx) => (
                <span
                  key={idx}
                  className="px-2 py-0.5 rounded-md bg-[var(--qp-surface)] border border-emerald-500/25 text-[11px] font-sans text-[var(--qp-text)] truncate max-w-full"
                  title={rule}
                >
                  {rule}
                </span>
              ))}
            </div>
          </div>

          {/* 3. Exit & Stop Rules (Click-to-edit pills) */}
          <div className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/35 p-2.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-muted)]">
              <ShieldCheck className="w-3 h-3 text-rose-500" />
              <span>Exit &amp; Stop Rules</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 font-sans text-[11px]">
              {/* Stop Loss Pill */}
              {editingPill === 'stop_loss' ? (
                <input
                  type="number"
                  step="0.1"
                  autoFocus
                  defaultValue={stopLoss ?? 1.5}
                  onBlur={(e) => applyFieldValue('stop_loss', e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') applyFieldValue('stop_loss', (e.target as HTMLInputElement).value);
                    if (e.key === 'Escape') setEditingPill(null);
                  }}
                  aria-label="Edit stop loss"
                  className="w-20 rounded-md border border-[#ff6a00] bg-[var(--qp-surface)] px-2 py-0.5 text-center font-semibold text-[var(--qp-text)] focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingPill('stop_loss')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border transition cursor-pointer ${
                    stopLoss !== null
                      ? 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:border-rose-500/60'
                      : 'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                  }`}
                  title="Click to edit stop loss"
                >
                  <span>
                    SL:{' '}
                    {stopLoss !== null
                      ? `-${stopLoss}${stopLossMode === 'POINTS' ? ' pts' : '%'}`
                      : 'Set SL'}
                  </span>
                  <Pencil className="w-2.5 h-2.5 opacity-70" />
                </button>
              )}

              {/* Target Profit Pill */}
              {editingPill === 'target_profit' ? (
                <input
                  type="number"
                  step="0.1"
                  autoFocus
                  defaultValue={targetProfit ?? 3.0}
                  onBlur={(e) => applyFieldValue('target_profit', e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') applyFieldValue('target_profit', (e.target as HTMLInputElement).value);
                    if (e.key === 'Escape') setEditingPill(null);
                  }}
                  aria-label="Edit target profit"
                  className="w-20 rounded-md border border-[#ff6a00] bg-[var(--qp-surface)] px-2 py-0.5 text-center font-semibold text-[var(--qp-text)] focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingPill('target_profit')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:border-emerald-500/60 transition cursor-pointer"
                  title="Click to edit target profit"
                >
                  <span>
                    TP:{' '}
                    {targetProfit !== null
                      ? `+${targetProfit}${targetProfitMode === 'POINTS' ? ' pts' : '%'}`
                      : 'Set TP'}
                  </span>
                  <Pencil className="w-2.5 h-2.5 opacity-70" />
                </button>
              )}
            </div>
          </div>

          {/* 4. Risk Guardrails */}
          <div className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/35 p-2.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-muted)]">
              <Layers className="w-3 h-3 text-amber-500" />
              <span>Risk Guardrails</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 font-sans text-[11px]">
              {editingPill === 'position_size' ? (
                <input
                  type="number"
                  min="1"
                  step="1"
                  autoFocus
                  defaultValue={positionSize}
                  onBlur={(e) => applyFieldValue('position_size', e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') applyFieldValue('position_size', (e.target as HTMLInputElement).value);
                    if (e.key === 'Escape') setEditingPill(null);
                  }}
                  aria-label="Edit position size"
                  className="w-20 rounded-md border border-[#ff6a00] bg-[var(--qp-surface)] px-2 py-0.5 text-center font-semibold text-[var(--qp-text)] focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingPill('position_size')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[var(--qp-text)] hover:border-[#ff6a00]/50 transition cursor-pointer"
                  title="Click to adjust position size"
                >
                  <span>Size: {positionSize}x</span>
                  <Pencil className="w-2.5 h-2.5 opacity-60" />
                </button>
              )}
              <span className="px-2 py-0.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[var(--qp-text-muted)]">
                Max {maxDailyTrades}/day
              </span>
              <span className="px-2 py-0.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[var(--qp-text-muted)]">
                DD Cap {maxDrawdownGuard}%
              </span>
            </div>
          </div>
        </div>

        {/* Inline Click-to-Edit Ambiguity Pills */}
        {ambiguities.length > 0 && (
          <div className="border-t border-[var(--qp-border)] pt-2.5 space-y-2">
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Click any parameter pill to customize</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {ambiguities.map((item, idx) => {
                const key = item.field || `amb-${idx}`;
                const val = inputValues[key] ?? String(item.default_value ?? '');
                const isEditing = editingPill === key;
                const isApplied = Boolean(appliedFields[key]);
                return (
                  <div
                    key={key}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/60 px-2.5 py-1 text-[11px]"
                    title={item.suggestion || item.question}
                  >
                    <span className="text-[var(--qp-text-muted)] truncate max-w-[160px]">
                      {item.field.split('.').pop()?.replace(/_/g, ' ')}:
                    </span>
                    {isEditing ? (
                      <input
                        type="text"
                        autoFocus
                        value={val}
                        onChange={(e) =>
                          setInputValues((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        onBlur={() => applyFieldValue(key, val)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            applyFieldValue(key, val);
                          }
                          if (e.key === 'Escape') setEditingPill(null);
                        }}
                        className="w-16 rounded border border-[#ff6a00] bg-[var(--qp-surface)] px-1.5 py-0.5 font-sans text-[11px] font-semibold text-[var(--qp-text)] focus:outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditingPill(key)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-sans font-semibold text-[var(--qp-text)] hover:bg-[var(--qp-surface)] cursor-pointer"
                      >
                        {isApplied && <Check className="w-2.5 h-2.5 text-emerald-500" />}
                        <span>{val || 'Set'}</span>
                        <Pencil className="w-2.5 h-2.5 opacity-60" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Required fields notice */}
        {hasBlockingUnsetFields && missingItems.length > 0 && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] space-y-1">
            <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Required risk parameters missing</span>
            </div>
            <p className="text-[10.5px] text-[var(--qp-text-muted)]">
              Set {missingItems.map((f: string) => REQUIRED_FIELD_BY_PATH[f]?.label || f).join(', ')} above to unlock simulation.
            </p>
          </div>
        )}

        {/* Single Clean Action Bar */}
        <div className="pt-2 border-t border-[var(--qp-border)] flex flex-wrap items-center justify-between gap-2">
          {onViewCanvas ? (
            <button
              type="button"
              onClick={onViewCanvas}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-medium transition cursor-pointer inline-flex items-center gap-1.5"
            >
              <Workflow className="w-3.5 h-3.5 text-[#ff6a00]" />
              <span>Inspect in Nodes</span>
            </button>
          ) : (
            <span className="text-[10.5px] text-[var(--qp-text-muted)]">
              Click any pill above to tune parameters
            </span>
          )}

          <button
            type="button"
            onClick={handleSyncAndBacktest}
            disabled={isRunning || isConfirmed || hasBlockingUnsetFields}
            className="px-3.5 py-1.5 rounded-lg bg-[#ff6a00] hover:bg-[#e55f00] text-white font-semibold text-xs transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isRunning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Simulating...</span>
              </>
            ) : isConfirmed ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Synced &amp; Running</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3 fill-current" />
                <span>Sync &amp; Backtest</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
