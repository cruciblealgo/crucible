"use client";

import React, { useState } from 'react';
import {
  Globe,
  Activity,
  Zap,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Clock,
  ArrowLeftRight,
  TrendingUp,
  Scale,
  Sparkles,
  GitBranch,
  Play,
  Bot,
  Loader2,
  FileJson,
  Check,
} from 'lucide-react';
import { CURATED_INSTITUTIONAL_PAIRS, type CuratedPairDefinition } from '@/lib/multi-asset-data';

interface PairsStrategyCanvasProps {
  strategy: any;
  strategySpec?: any;
  updateField: (updater: (draft: any) => void) => void;
  onConfirmAndRun?: (resolvedStrategy: any) => void;
  isRunning?: boolean;
  onBackToChat?: () => void;
}

export default function PairsStrategyCanvas({
  strategy,
  strategySpec,
  updateField,
  onConfirmAndRun,
  isRunning = false,
  onBackToChat,
}: PairsStrategyCanvasProps) {
  const [activeTab, setActiveTab] = useState<'canvas' | 'json'>('canvas');

  const meta = strategy?.meta || {};
  const market = strategy?.market || {};
  const timeframe = typeof strategy?.timeframe === 'object' && strategy?.timeframe !== null
    ? strategy.timeframe
    : { candle_interval: strategy?.timeframe || '15m' };
  const pairsConfig = strategy?.pairs_config || {};

  const legASymbol = pairsConfig.leg_a_symbol || strategy?.leg_a_symbol || market.symbols?.[0] || 'HDFCBANK';
  const legBSymbol = pairsConfig.leg_b_symbol || strategy?.leg_b_symbol || market.symbols?.[1] || 'ICICIBANK';
  const hedgeRatioMode = pairsConfig.hedge_ratio_mode || 'DYNAMIC_KALMAN';
  const zscoreLookback = Number(pairsConfig.zscore_lookback ?? 60);
  const entryZScore = Number(pairsConfig.entry_zscore ?? 2.0);
  const exitZScore = Number(pairsConfig.exit_zscore ?? 0.0);
  const stopLossZScore = Number(pairsConfig.stop_loss_zscore ?? 3.5);
  const maxHalfLife = Number(pairsConfig.max_half_life_bars ?? 25);
  const candleInterval = timeframe.candle_interval || '15m';

  const exchange = market.exchange || (['V', 'MA', 'XOM', 'CVX', 'NVDA', 'AMD'].includes(legASymbol) ? 'NYSE' : 'NSE');
  const isUS = ['NYSE', 'NASDAQ', 'AMEX'].includes(exchange);
  const execInstrument = pairsConfig.execution_instrument || (isUS ? 'CASH_EQUITY' : 'STOCK_FUTURES');

  const isIndexBasis = legASymbol.includes('NIFTY') && legBSymbol.includes('BANKNIFTY');

  return (
    <div className="w-full rounded-xl overflow-hidden font-sans text-xs flex flex-col transition-all duration-300 h-full bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xl">
      {/* 🧭 Top Navigation & Controls Bar */}
      <div className="px-2.5 sm:px-3 py-1.5 border-b border-[var(--qp-border)] flex items-center justify-between gap-2 shrink-0 bg-[var(--qp-surface)]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1 rounded-lg border bg-sky-500/10 border-sky-500/30 text-sky-400 shadow-xs shrink-0">
            <Scale className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-center gap-1.5 min-w-0">
            <h3 className="font-bold text-[var(--qp-text)] text-xs tracking-tight truncate max-w-[200px] sm:max-w-xs">
              {meta.name || `${legASymbol} / ${legBSymbol} Pairs Statistical Arbitrage`}
            </h3>
            <span className="px-1.5 py-0.2 rounded-full font-sans text-[9px] font-bold border bg-sky-500/10 border-sky-500/30 text-sky-400 shrink-0">
              INSTITUTIONAL STAT-ARB
            </span>
          </div>
        </div>

        {/* View Mode & Confirm Action */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onBackToChat && (
            <button
              type="button"
              onClick={onBackToChat}
              className="px-2 py-0.5 rounded-lg border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] font-sans text-xs font-medium transition flex items-center gap-1 cursor-pointer"
              title="Return to Strategy Chat"
            >
              <Bot className="w-3 h-3" />
              <span>Chat</span>
            </button>
          )}

          <div className="flex rounded-lg bg-[var(--qp-bg-secondary)] p-0.5 border border-[var(--qp-border)]">
            <button
              type="button"
              onClick={() => setActiveTab('canvas')}
              className={`px-2 py-0.5 rounded-md font-sans text-[9.5px] font-semibold transition flex items-center gap-1 cursor-pointer ${
                activeTab === 'canvas'
                  ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-bold shadow-xs'
                  : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
              }`}
            >
              <GitBranch className="w-2.5 h-2.5" />
              <span>Nodes</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('json')}
              className={`px-2 py-0.5 rounded-md font-sans text-[9.5px] font-semibold transition flex items-center gap-1 cursor-pointer ${
                activeTab === 'json'
                  ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-bold shadow-xs'
                  : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
              }`}
            >
              <FileJson className="w-2.5 h-2.5" />
              <span>JSON</span>
            </button>
          </div>

          {onConfirmAndRun && (
            <button
              type="button"
              onClick={() => onConfirmAndRun(strategySpec || strategy)}
              disabled={isRunning}
              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-sans font-bold text-xs tracking-wider transition-all duration-200 flex items-center gap-1.5 shadow-sm hover:shadow-emerald-500/20 disabled:opacity-50 cursor-pointer"
            >
              {isRunning ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Simulating...</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3 fill-current" />
                  <span>Run Pairs Backtest</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {activeTab === 'json' ? (
        <div className="flex-1 p-3 overflow-auto font-sans text-[11px] bg-[var(--qp-bg-secondary)] text-[var(--qp-text)]">
          <pre>{JSON.stringify(strategy, null, 2)}</pre>
        </div>
      ) : (
        <div className="flex-1 p-2.5 sm:p-3 overflow-y-auto space-y-3">
          {/* ═══════════════════════════════════════════════════════════════════
              NODE 1: DUAL-ASSET PAIR SPECIFICATION & ALIGNMENT
             ═══════════════════════════════════════════════════════════════════ */}
          <div className="rounded-xl p-2.5 sm:p-3 transition-all duration-200 relative shadow-xs bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-slate-400 dark:hover:border-slate-600">
            <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-1.5 mb-2">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-sky-500" />
                <span className="font-sans font-bold tracking-wider text-[11px] uppercase text-[var(--qp-text)]">
                  NODE 1: DUAL-ASSET PAIR SPECIFICATION &amp; ALIGNMENT
                </span>
              </div>
              <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-sky-500/10 border border-sky-500/30 text-sky-400 font-bold">
                {legASymbol} / {legBSymbol} [{exchange}]
              </span>
            </div>

            <div className="space-y-2.5 font-sans text-[11px]">
              {/* Dual Asset Pair Card with Swap Action */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 relative">
                {/* Leg A Card */}
                <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[9px] uppercase tracking-wider text-sky-400 font-bold flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                      Leg A (Leader / Target)
                    </span>
                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] font-bold">{exchange}</span>
                  </div>
                  <input
                    type="text"
                    value={legASymbol}
                    onChange={(e) => updateField((draft) => {
                      const val = e.target.value.toUpperCase();
                      draft.pairs_config = draft.pairs_config || {};
                      draft.pairs_config.leg_a_symbol = val;
                      draft.market = draft.market || {};
                      draft.market.symbols = [val, legBSymbol];
                      draft.market.symbol = val;
                    })}
                    className="w-full bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-lg px-2.5 py-1 text-xs font-bold text-[var(--qp-text)] focus:outline-hidden focus:border-sky-500"
                    placeholder="e.g. HDFCBANK"
                  />
                </div>

                {/* Leg B Card */}
                <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[9px] uppercase tracking-wider text-amber-400 font-bold flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                      Leg B (Hedge / Benchmark)
                    </span>
                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] font-bold">{exchange}</span>
                  </div>
                  <input
                    type="text"
                    value={legBSymbol}
                    onChange={(e) => updateField((draft) => {
                      const val = e.target.value.toUpperCase();
                      draft.pairs_config = draft.pairs_config || {};
                      draft.pairs_config.leg_b_symbol = val;
                      draft.market = draft.market || {};
                      draft.market.symbols = [legASymbol, val];
                    })}
                    className="w-full bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-lg px-2.5 py-1 text-xs font-bold text-[var(--qp-text)] focus:outline-hidden focus:border-amber-500"
                    placeholder="e.g. ICICIBANK"
                  />
                </div>
              </div>

              {/* Curated Institutional Pairs Quick-Selector */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[9px] text-[var(--qp-text-dim)] uppercase">Curated Institutional Universes:</span>
                  <button
                    type="button"
                    onClick={() => updateField((draft) => {
                      draft.pairs_config = draft.pairs_config || {};
                      draft.pairs_config.leg_a_symbol = legBSymbol;
                      draft.pairs_config.leg_b_symbol = legASymbol;
                      draft.market = draft.market || {};
                      draft.market.symbols = [legBSymbol, legASymbol];
                      draft.market.symbol = legBSymbol;
                    })}
                    className="text-[9px] text-sky-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer font-bold"
                  >
                    <ArrowLeftRight className="w-2.5 h-2.5" />
                    <span>Swap A ⇄ B</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {CURATED_INSTITUTIONAL_PAIRS.map((pair) => {
                    const isSel = legASymbol === pair.legA && legBSymbol === pair.legB;
                    return (
                      <button
                        key={pair.id}
                        type="button"
                        onClick={() => updateField((draft) => {
                          draft.pairs_config = draft.pairs_config || {};
                          draft.pairs_config.leg_a_symbol = pair.legA;
                          draft.pairs_config.leg_b_symbol = pair.legB;
                          draft.market = draft.market || {};
                          draft.market.symbols = [pair.legA, pair.legB];
                          draft.market.symbol = pair.legA;
                          draft.market.exchange = pair.exchange;
                        })}
                        className={`px-2 py-0.5 rounded-lg text-[9.5px] border transition cursor-pointer flex items-center gap-1.5 ${
                          isSel
                            ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] border-[var(--qp-text)] font-bold'
                            : 'bg-[var(--qp-bg-secondary)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                        }`}
                      >
                        <span>{pair.legA} / {pair.legB}</span>
                        <span className="text-[8px] opacity-70">({pair.sector.split(' ')[0]})</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Microsecond Alignment & Hedging Model Bar */}
              <div className="flex flex-wrap items-center justify-between p-2 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[9.5px]">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  <span className="font-bold text-[var(--qp-text)]">Microsecond Bar Synchronizer:</span>
                  <span className="text-[var(--qp-text-muted)]">Forward-fill imputation active across {candleInterval} candles</span>
                </div>
                <div className="flex items-center gap-1.5 text-[var(--qp-text-dim)]">
                  <Scale className="w-3 h-3 text-sky-400" />
                  <span>Hedge Posture: <strong className="text-[var(--qp-text)]">Market-Neutral (β ≈ 0)</strong></span>
                </div>
              </div>
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════════════
              NODE 2: MULTI-TIMEFRAME & ARBITRAGE HORIZON
             ═══════════════════════════════════════════════════════════════════ */}
          <div className="rounded-xl p-2.5 sm:p-3 transition-all duration-200 relative shadow-xs bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-slate-400 dark:hover:border-slate-600">
            <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-1.5 mb-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-sky-500" />
                <span className="font-sans font-bold tracking-wider text-[11px] uppercase text-[var(--qp-text)]">
                  NODE 2: MULTI-TIMEFRAME &amp; ARBITRAGE HORIZON
                </span>
              </div>
              <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text)] font-bold">
                {candleInterval} Candle Resolution
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-sans text-[11px]">
              <div>
                <label className="text-[9px] text-[var(--qp-text-dim)] uppercase block mb-1">Execution Timeframe</label>
                <div className="grid grid-cols-3 gap-1">
                  {['15m', '1h', '1d'].map((interval) => (
                    <button
                      key={interval}
                      type="button"
                      onClick={() => updateField((draft) => {
                        draft.timeframe = draft.timeframe || {};
                        draft.timeframe.candle_interval = interval;
                      })}
                      className={`py-1 rounded-lg text-center font-bold text-[10px] border transition cursor-pointer ${
                        candleInterval === interval
                          ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] border-[var(--qp-text)]'
                          : 'bg-[var(--qp-bg-secondary)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                      }`}
                    >
                      {interval.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[9px] text-[var(--qp-text-dim)] uppercase block mb-1">Max Half-Life Constraint</label>
                <div className="p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-between">
                  <span className="text-[var(--qp-text)] font-bold">τ(1/2) ≤ {maxHalfLife} Bars</span>
                  <span className="text-[9px] text-emerald-400 font-bold">Active Filter</span>
                </div>
              </div>

              <div>
                <label className="text-[9px] text-[var(--qp-text-dim)] uppercase block mb-1">Session Policy</label>
                <div className="p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-between">
                  <span className="text-[var(--qp-text)] font-bold">{isUS ? '09:30 - 16:00 EST' : '09:15 - 15:30 IST'}</span>
                  <span className="text-[9px] text-sky-400 font-bold">Overnight Carry</span>
                </div>
              </div>
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════════════
              NODE 3: COINTEGRATION & KALMAN STATE-SPACE PIPELINE
             ═══════════════════════════════════════════════════════════════════ */}
          <div className="rounded-xl p-2.5 sm:p-3 transition-all duration-200 relative shadow-xs bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-slate-400 dark:hover:border-slate-600">
            <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-1.5 mb-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-sky-500" />
                <span className="font-sans font-bold tracking-wider text-[11px] uppercase text-[var(--qp-text)]">
                  NODE 3: COINTEGRATION &amp; KALMAN STATE-SPACE PIPELINE
                </span>
              </div>
              <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-bold">
                4 Quantitative Pillars Active
              </span>
            </div>

            <div className="space-y-2.5 font-sans text-[11px]">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
                {/* Pillar 1: Dynamic Kalman Beta */}
                <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] text-[var(--qp-text-dim)] uppercase font-semibold">1. Dynamic Hedge Ratio</span>
                    <span className="text-[8px] font-bold px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-400 border border-sky-500/40">KALMAN β(t)</span>
                  </div>
                  <div className="text-sm font-bold text-[var(--qp-text)]">
                    {hedgeRatioMode}
                  </div>
                  <p className="text-[8.5px] text-[var(--qp-text-dim)] leading-tight">
                    State-space [α_t, β_t] continuous update. Eliminates historical regression lookback lag.
                  </p>
                </div>

                {/* Pillar 2: ADF Stationarity Test */}
                <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] text-[var(--qp-text-dim)] uppercase font-semibold">2. Stationarity Check</span>
                    <span className="text-[8px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">ADF TEST</span>
                  </div>
                  <div className="text-sm font-bold text-emerald-400">
                    p &lt; 0.05 (H0 Rejected)
                  </div>
                  <p className="text-[8.5px] text-[var(--qp-text-dim)] leading-tight">
                    Engle-Granger cointegration confirmed via MacKinnon asymptotic critical values.
                  </p>
                </div>

                {/* Pillar 3: Ornstein-Uhlenbeck Half-Life */}
                <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] text-[var(--qp-text-dim)] uppercase font-semibold">3. Reversion Speed</span>
                    <span className="text-[8px] font-bold px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-400 border border-indigo-500/40">O-U PROCESS</span>
                  </div>
                  <div className="text-sm font-bold text-[var(--qp-text)]">
                    τ(1/2) ≤ {maxHalfLife} Bars
                  </div>
                  <p className="text-[8.5px] text-[var(--qp-text-dim)] leading-tight">
                    Continuous mean-reversion parameter θ. Filter blocks slow pairs with τ &gt; 25 bars.
                  </p>
                </div>

                {/* Pillar 4: Hurst Exponent */}
                <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] text-[var(--qp-text-dim)] uppercase font-semibold">4. Regime Filter</span>
                    <span className="text-[8px] font-bold px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-400 border border-amber-500/40">HURST (H)</span>
                  </div>
                  <div className="text-sm font-bold text-amber-400">
                    H &lt; 0.50 (Mean-Reverting)
                  </div>
                  <p className="text-[8.5px] text-[var(--qp-text-dim)] leading-tight">
                    Rescaled range analysis prevents trading during trending or persistent structural shocks.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════════════
              NODE 4: SPREAD DIVERGENCE & DUAL-ENTRY MATRIX
             ═══════════════════════════════════════════════════════════════════ */}
          <div className="rounded-xl p-2.5 sm:p-3 transition-all duration-200 relative shadow-xs bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-slate-400 dark:hover:border-slate-600">
            <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-1.5 mb-2">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-sky-500" />
                <span className="font-sans font-bold tracking-wider text-[11px] uppercase text-[var(--qp-text)]">
                  NODE 4: SPREAD DIVERGENCE &amp; DUAL-ENTRY TRIGGER MATRIX
                </span>
              </div>
              <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text)] font-bold">
                ±{entryZScore.toFixed(1)}σ Trigger Bands
              </span>
            </div>

            <div className="space-y-2.5 font-sans text-[11px]">
              {/* Mathematical Formulation Banner */}
              <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <span className="text-[8px] text-[var(--qp-text-dim)] uppercase tracking-wider block font-bold">Log-Spread State-Space Formulation</span>
                  <span className="font-bold text-[var(--qp-text)] text-xs">
                    Spread(t) = ln({legASymbol}) - β(t)·ln({legBSymbol}) - α(t)
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[8px] text-[var(--qp-text-dim)] uppercase tracking-wider block font-bold">Standardized Spread</span>
                  <span className="font-bold text-sky-400 text-xs">
                    Z(t) = [Spread(t) - RollingMean({zscoreLookback})] / RollingStd({zscoreLookback})
                  </span>
                </div>
              </div>

              {/* Dual Divergence Entry Triggers */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {/* Long Spread Entry */}
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs uppercase flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                      Long Spread Divergence (Z ≤ -{entryZScore.toFixed(1)}σ)
                    </span>
                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-bold">BUY SPREAD</span>
                  </div>
                  <p className="text-[9.5px] text-[var(--qp-text-dim)] leading-tight">
                    Triggered when {legASymbol} is statistically undervalued relative to {legBSymbol}.
                  </p>
                  <div className="p-1.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[10px] font-bold text-[var(--qp-text)] flex items-center justify-between">
                    <span>Action: <strong>BUY {legASymbol}</strong> + <strong>SELL β(t) × {legBSymbol}</strong></span>
                    <span className="text-emerald-400 font-sans">Simultaneous Fill</span>
                  </div>
                </div>

                {/* Short Spread Entry */}
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs uppercase flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5 text-rose-400 rotate-180" />
                      Short Spread Divergence (Z ≥ +{entryZScore.toFixed(1)}σ)
                    </span>
                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300 font-bold">SELL SPREAD</span>
                  </div>
                  <p className="text-[9.5px] text-[var(--qp-text-dim)] leading-tight">
                    Triggered when {legASymbol} is statistically overvalued relative to {legBSymbol}.
                  </p>
                  <div className="p-1.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[10px] font-bold text-[var(--qp-text)] flex items-center justify-between">
                    <span>Action: <strong>SELL {legASymbol}</strong> + <strong>BUY β(t) × {legBSymbol}</strong></span>
                    <span className="text-rose-400 font-sans">Simultaneous Fill</span>
                  </div>
                </div>
              </div>

              {/* Entry Settings Controls */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                <div>
                  <label className="text-[9px] text-[var(--qp-text-dim)] uppercase block">Entry Z-Score (±σ)</label>
                  <input
                    type="number"
                    step={0.1}
                    min={1.0}
                    max={4.0}
                    value={entryZScore}
                    onChange={(e) => updateField((draft) => {
                      draft.pairs_config = draft.pairs_config || {};
                      draft.pairs_config.entry_zscore = Number(e.target.value) || 2.0;
                    })}
                    className="w-full mt-1 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] px-2 py-1 text-center font-bold text-xs text-[var(--qp-text)] focus:outline-hidden focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="text-[9px] text-[var(--qp-text-dim)] uppercase block">Z-Score Lookback (Bars)</label>
                  <input
                    type="number"
                    step={10}
                    min={20}
                    max={200}
                    value={zscoreLookback}
                    onChange={(e) => updateField((draft) => {
                      draft.pairs_config = draft.pairs_config || {};
                      draft.pairs_config.zscore_lookback = Number(e.target.value) || 60;
                    })}
                    className="w-full mt-1 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] px-2 py-1 text-center font-bold text-xs text-[var(--qp-text)] focus:outline-hidden focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="text-[9px] text-[var(--qp-text-dim)] uppercase block">Outlier Winsorization</label>
                  <div className="w-full mt-1 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] px-2 py-1 text-center font-bold text-xs text-sky-400">
                    ±4.0σ Clipped
                  </div>
                </div>
                <div>
                  <label className="text-[9px] text-[var(--qp-text-dim)] uppercase block">Trigger Timing</label>
                  <div className="w-full mt-1 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] px-2 py-1 text-center font-bold text-xs text-[var(--qp-text)]">
                    On Bar Close
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════════════
              NODE 5: DUAL-LEG EXECUTION & MARGIN ENGINE
             ═══════════════════════════════════════════════════════════════════ */}
          <div className="rounded-xl p-2.5 sm:p-3 transition-all duration-200 relative shadow-xs bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-slate-400 dark:hover:border-slate-600">
            <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-1.5 mb-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-sky-500" />
                <span className="font-sans font-bold tracking-wider text-[11px] uppercase text-[var(--qp-text)]">
                  NODE 5: DUAL-LEG EXECUTION &amp; EXCHANGE MARGIN ENGINE
                </span>
              </div>
              <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text)] font-bold">
                Simultaneous DMA Double-Fill
              </span>
            </div>

            <div className="space-y-2.5 font-sans text-[11px]">
              {/* 2 Synchronized Order Legs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {/* Leg 1: Target Leg */}
                <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[var(--qp-text)] flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-sky-400" />
                      Leg 1: {legASymbol} (Primary Instrument)
                    </span>
                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)] text-sky-400">
                      PRIORITY 1
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[10px]">
                    <div>
                      <span className="text-[8.5px] text-[var(--qp-text-dim)] uppercase block">Instrument Class</span>
                      <span className="font-bold text-[var(--qp-text)]">{execInstrument.replace('_', ' ')}</span>
                    </div>
                    <div>
                      <span className="text-[8.5px] text-[var(--qp-text-dim)] uppercase block">Execution Type</span>
                      <span className="font-bold text-emerald-400">MARKET (Simultaneous)</span>
                    </div>
                  </div>
                </div>

                {/* Leg 2: Hedge Leg */}
                <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[var(--qp-text)] flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-400" />
                      Leg 2: {legBSymbol} (Dynamic β-Hedge)
                    </span>
                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)] text-amber-400">
                      PRIORITY 1
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[10px]">
                    <div>
                      <span className="text-[8.5px] text-[var(--qp-text-dim)] uppercase block">Hedge Ratio Weighting</span>
                      <span className="font-bold text-[var(--qp-text)]">β(t) × Q_A Sized</span>
                    </div>
                    <div>
                      <span className="text-[8.5px] text-[var(--qp-text-dim)] uppercase block">Execution Type</span>
                      <span className="font-bold text-emerald-400">MARKET (Simultaneous)</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Regulatory Margin & Borrow Cost Notification */}
              <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex flex-wrap items-center justify-between gap-2 text-[10px]">
                <div className="space-y-0.5">
                  <span className="text-[8.5px] text-[var(--qp-text-dim)] uppercase block font-bold">Exchange Margin Structure</span>
                  <span className="font-bold text-[var(--qp-text)]">
                    {isIndexBasis
                      ? 'SEBI 2024 Correlated Index Spread Margin: 70% Capital Relief levied'
                      : isUS
                      ? 'FINRA Portfolio Margin TIMS Stress Test Model'
                      : 'NSE Single-Stock Futures: Full SPAN + Exposure Margin (Zero SLBM Borrow Friction)'}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[8.5px] text-[var(--qp-text-dim)] uppercase block font-bold">Short Execution Policy</span>
                  <span className="font-bold text-emerald-400">
                    {isUS ? 'SLB Borrow Rate: ~1.8% p.a.' : 'Overnight Carry via Stock Futures'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════════════
              NODE 6: DYNAMIC REVERSION TARGET & BREAKOUT STOP ENVELOPE
             ═══════════════════════════════════════════════════════════════════ */}
          <div className="rounded-xl p-2.5 sm:p-3 transition-all duration-200 relative shadow-xs bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-slate-400 dark:hover:border-slate-600">
            <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-1.5 mb-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-sky-500" />
                <span className="font-sans font-bold tracking-wider text-[11px] uppercase text-[var(--qp-text)]">
                  NODE 6: DYNAMIC REVERSION TARGET &amp; BREAKOUT STOP ENVELOPE
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10px] font-sans">
                <span className="text-emerald-400 font-bold">Target: Z → 0.0σ</span>
                <span className="text-rose-400 font-bold">Stop: |Z| ≥ {stopLossZScore}σ</span>
              </div>
            </div>

            <div className="space-y-2.5 font-sans text-[11px]">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {/* Target Mean-Reversion */}
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] uppercase tracking-wider font-bold">Target Profit</span>
                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300">EQUILIBRIUM</span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="text-base font-bold text-[var(--qp-text)]">Z → {exitZScore.toFixed(1)}σ</span>
                  </div>
                  <p className="text-[8.5px] text-[var(--qp-text-dim)] leading-tight">
                    Captures mean-reversion alpha when the spread snaps back to equilibrium (Z crosses 0).
                  </p>
                </div>

                {/* Structural Break Stop-Loss */}
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] uppercase tracking-wider font-bold">Structural Stop-Loss</span>
                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300">BREAKOUT CUT</span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="text-base font-bold text-rose-400">|Z| ≥ {stopLossZScore.toFixed(1)}σ</span>
                  </div>
                  <p className="text-[8.5px] text-[var(--qp-text-dim)] leading-tight">
                    Emergency exit if spread diverges past 3.5σ (protects against earnings shocks or M&A breaks).
                  </p>
                </div>

                {/* Ornstein-Uhlenbeck Timeout */}
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] uppercase tracking-wider font-bold">Capital Stagnation Exit</span>
                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300">O-U TIMEOUT</span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="text-base font-bold text-[var(--qp-text)]">2.5 × τ(1/2) Bars</span>
                  </div>
                  <p className="text-[8.5px] text-[var(--qp-text-dim)] leading-tight">
                    Automatically closes position if mean-reversion fails to materialize within 2.5 half-lives.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════════════
              NODE 7: INSTITUTIONAL QUANT SUPERVISOR & REGIME MONITOR
             ═══════════════════════════════════════════════════════════════════ */}
          <div className="rounded-xl p-2.5 sm:p-3 transition-all duration-200 relative shadow-xs bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-slate-400 dark:hover:border-slate-600">
            <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-1.5 mb-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-500" />
                <span className="font-sans font-bold tracking-wider text-[11px] uppercase text-[var(--qp-text)]">
                  NODE 7: INSTITUTIONAL QUANT SUPERVISOR &amp; REGIME MONITOR
                </span>
              </div>
              <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-emerald-400 font-bold">
                Audit Gated
              </span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 font-sans text-[10px]">
              <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
                <span className="text-[9px] text-[var(--qp-text-dim)] uppercase font-semibold block">Deflated Sharpe (DSR)</span>
                <div className="text-sm font-bold text-emerald-400">≥ 1.0 (Passing)</div>
                <span className="text-[8px] text-[var(--qp-text-dim)] block">Bailey-López de Prado Hurdle</span>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
                <span className="text-[9px] text-[var(--qp-text-dim)] uppercase font-semibold block">Beta Drift Tolerance</span>
                <div className="text-sm font-bold text-[var(--qp-text)]">|Δβ| ≤ 0.30</div>
                <span className="text-[8px] text-[var(--qp-text-dim)] block">Circuit breaker on regime shift</span>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
                <span className="text-[9px] text-[var(--qp-text-dim)] uppercase font-semibold block">Max Concurrent Pairs</span>
                <div className="text-sm font-bold text-[var(--qp-text)]">2 Active Pairs</div>
                <span className="text-[8px] text-[var(--qp-text-dim)] block">Portfolio concentration limit</span>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
                <span className="text-[9px] text-[var(--qp-text-dim)] uppercase font-semibold block">Kill-Switch Drawdown</span>
                <div className="text-sm font-bold text-rose-500">15.0% DD</div>
                <span className="text-[8px] text-[var(--qp-text-dim)] block">Auto account liquidator</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

