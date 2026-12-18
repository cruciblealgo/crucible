'use client';

import React from 'react';
import {
  ShieldAlert,
  Percent,
  IndianRupee,
  Layers,
  ArrowRight,
  ArrowLeft,
  Check,
  CheckCircle2,
  Sparkles,
  Zap,
  Play
} from 'lucide-react';
import { formatINR } from '@/lib/utils';

export interface RiskLimitsState {
  maxOrderSizeInr: number;
  maxDailyLossInr: number;
  defaultStopLossPct: number;
}

interface RiskLimitsStepProps {
  step: 3 | 4;
  riskLimits: RiskLimitsState;
  tradingMode: 'PAPER' | 'LIVE';
  onUpdateRiskLimits: (limits: RiskLimitsState) => void;
  onSelectTradingMode: (mode: 'PAPER' | 'LIVE') => void;
  onFinish: () => void;
  onBack: () => void;
  loading?: boolean;
}

export function RiskLimitsStep({
  step,
  riskLimits,
  tradingMode,
  onUpdateRiskLimits,
  onSelectTradingMode,
  onFinish,
  onBack,
  loading = false,
}: RiskLimitsStepProps) {
  if (step === 3) {
    return (
      <div className="space-y-6 select-none font-sans">
        <div>
          <span className="text-[10px] text-[var(--qp-text)] uppercase tracking-widest font-bold block mb-1">
            Step 3 of 4 • Pre-Trade Circuit Breakers
          </span>
          <h2 className="text-xl font-bold text-qp-text font-sans flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-qp-amber" />
            Configure Pre-Trade Risk Parameters
          </h2>
          <p className="text-xs text-qp-text-dim mt-1">
            SEBI-compliant automated pre-trade risk controls protect your capital by intercepting rogue orders before dispatch.
          </p>
        </div>

        {/* Risk Form Card */}
        <div className="bg-[var(--qp-surface)] border border-qp-amber/30 rounded-2xl p-6 shadow-2xl space-y-5">
          {/* Max Single-Order Size */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label className="font-bold text-qp-text flex items-center gap-2">
                <IndianRupee className="w-4 h-4 text-[var(--qp-text)]" />
                Max Single-Order Value Limit (₹)
              </label>
              <span className="text-[var(--qp-text)] font-bold font-sans">
                {formatINR(riskLimits.maxOrderSizeInr)}
              </span>
            </div>
            <input
              type="number"
              min={10000}
              max={10000000}
              step={10000}
              value={riskLimits.maxOrderSizeInr}
              onChange={(e) =>
                onUpdateRiskLimits({ ...riskLimits, maxOrderSizeInr: Number(e.target.value) || 100000 })
              }
              className="w-full bg-[var(--qp-surface)] border border-qp-border rounded-xl px-4 py-2.5 text-xs text-qp-text focus:outline-none focus:border-[var(--qp-border)] font-sans"
            />
            <span className="text-[11px] text-qp-text-dim block">
              Orders exceeding this capital threshold are immediately rejected by the pre-trade risk engine.
            </span>
          </div>

          {/* Max Daily Loss Limit */}
          <div className="space-y-2 pt-2 border-t border-qp-border/40">
            <div className="flex items-center justify-between text-xs">
              <label className="font-bold text-qp-text flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-qp-rose" />
                Max Daily Loss Circuit Breaker (₹)
              </label>
              <span className="text-qp-rose font-bold font-sans">
                {formatINR(riskLimits.maxDailyLossInr)}
              </span>
            </div>
            <input
              type="number"
              min={1000}
              max={1000000}
              step={5000}
              value={riskLimits.maxDailyLossInr}
              onChange={(e) =>
                onUpdateRiskLimits({ ...riskLimits, maxDailyLossInr: Number(e.target.value) || 25000 })
              }
              className="w-full bg-[var(--qp-surface)] border border-qp-border rounded-xl px-4 py-2.5 text-xs text-qp-text focus:outline-none focus:border-qp-rose font-sans"
            />
            <span className="text-[11px] text-qp-text-dim block">
              Triggers automatic emergency Kill Switch & cancels all open orders if daily drawdown exceeds threshold.
            </span>
          </div>

          {/* Default Stop Loss % */}
          <div className="space-y-2 pt-2 border-t border-qp-border/40">
            <div className="flex items-center justify-between text-xs">
              <label className="font-bold text-qp-text flex items-center gap-2">
                <Percent className="w-4 h-4 text-qp-emerald" />
                Default Strategy Stop-Loss (%)
              </label>
              <span className="text-qp-emerald font-bold font-sans">
                {riskLimits.defaultStopLossPct}%
              </span>
            </div>
            <input
              type="number"
              min={0.1}
              max={20.0}
              step={0.1}
              value={riskLimits.defaultStopLossPct}
              onChange={(e) =>
                onUpdateRiskLimits({ ...riskLimits, defaultStopLossPct: Number(e.target.value) || 1.5 })
              }
              className="w-full bg-[var(--qp-surface)] border border-qp-border rounded-xl px-4 py-2.5 text-xs text-qp-text focus:outline-none focus:border-qp-emerald font-sans"
            />
            <span className="text-[11px] text-qp-text-dim block">
              Applied automatically to all generated strategies unless overridden in custom AST rules.
            </span>
          </div>
        </div>

        {/* Navigation Buttons */}
        <div className="flex items-center justify-between pt-4">
          <button
            type="button"
            onClick={onBack}
            className="px-5 py-2.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-qp-text text-xs font-bold transition-all cursor-pointer flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={onFinish}
            className="px-6 py-3 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg font-bold text-xs hover:bg-[var(--qp-text)] text-[var(--qp-surface)]/90 transition-all cursor-pointer flex items-center gap-2 shadow-lg shadow-none ml-auto"
          >
            <span>Select Execution Mode</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 select-none font-sans">
      <div>
        <span className="text-[10px] text-[var(--qp-text)] uppercase tracking-widest font-bold block mb-1">
          Step 4 of 4 • Execution Mode Preference
        </span>
        <h2 className="text-xl font-bold text-qp-text font-sans flex items-center gap-2">
          <Layers className="w-5 h-5 text-[var(--qp-text)]" />
          Choose Your Trading Preference
        </h2>
        <p className="text-xs text-qp-text-dim mt-1">
          You can toggle between Paper Simulation and Live Broker Execution anytime in the terminal.
        </p>
      </div>

      {/* Mode Preference Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Paper Trading Mode */}
        <div
          onClick={() => onSelectTradingMode('PAPER')}
          className={`p-6 rounded-2xl border transition-all cursor-pointer relative overflow-hidden space-y-4 ${
            tradingMode === 'PAPER'
              ? 'bg-[var(--qp-surface)] border-[var(--qp-border)] shadow-xl shadow-none ring-1 ring-zinc-600'
              : 'bg-[var(--qp-surface)] border-qp-border/60 hover:border-[var(--qp-border)]'
          }`}
        >
          {tradingMode === 'PAPER' && (
            <div className="absolute top-3 right-3 w-6 h-6 rounded-full bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg flex items-center justify-center font-bold">
              <Check className="w-4 h-4 stroke-[3]" />
            </div>
          )}

          <div className="space-y-2">
            <span className="px-2.5 py-0.5 rounded bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-[10px] font-bold">
              RECOMMENDED FOR BEGINNERS
            </span>
            <h3 className="text-lg font-bold text-qp-text font-sans flex items-center gap-2">
              <Play className="w-5 h-5 text-[var(--qp-text)]" />
              Paper Trading Simulation
            </h3>
            <p className="text-xs text-qp-text-dim leading-relaxed">
              Test strategies in real-time with zero financial risk using live NSE/BSE tick feeds and simulated fills.
            </p>
          </div>

          <div className="space-y-2 pt-3 border-t border-qp-border/40 text-xs text-qp-text-dim">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[var(--qp-text)]" />
              <span>₹1,00,00,000 Virtual Capital Balance</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[var(--qp-text)]" />
              <span>Realistic Slippage & STT Tax Modeling</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[var(--qp-text)]" />
              <span>Zero Risk Strategy Validation</span>
            </div>
          </div>
        </div>

        {/* Live Broker Automated Trading */}
        <div
          onClick={() => onSelectTradingMode('LIVE')}
          className={`p-6 rounded-2xl border transition-all cursor-pointer relative overflow-hidden space-y-4 ${
            tradingMode === 'LIVE'
              ? 'bg-[var(--qp-surface)] border-qp-emerald shadow-xl shadow-qp-emerald/20 ring-1 ring-qp-emerald'
              : 'bg-[var(--qp-surface)] border-qp-border/60 hover:border-qp-emerald/40'
          }`}
        >
          {tradingMode === 'LIVE' && (
            <div className="absolute top-3 right-3 w-6 h-6 rounded-full bg-qp-emerald text-qp-bg flex items-center justify-center font-bold">
              <Check className="w-4 h-4 stroke-[3]" />
            </div>
          )}

          <div className="space-y-2">
            <span className="px-2.5 py-0.5 rounded bg-qp-emerald/10 border border-qp-emerald/30 text-qp-emerald text-[10px] font-bold">
              DIRECT BROKER EXECUTION
            </span>
            <h3 className="text-lg font-bold text-qp-text font-sans flex items-center gap-2">
              <Zap className="w-5 h-5 text-qp-emerald" />
              Live Broker Automated Trading
            </h3>
            <p className="text-xs text-qp-text-dim leading-relaxed">
              Dispatch orders directly to your connected broker API with ultra-low latency execution.
            </p>
          </div>

          <div className="space-y-2 pt-3 border-t border-qp-border/40 text-xs text-qp-text-dim">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-qp-emerald" />
              <span>Direct Order Routing to Broker Account</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-qp-emerald" />
              <span>Pre-Trade Circuit Breakers Active</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-qp-emerald" />
              <span>Automated SEBI Compliance Logs</span>
            </div>
          </div>
        </div>
      </div>

      {/* Final Action Buttons */}
      <div className="flex items-center justify-between pt-4">
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-2.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-qp-text text-xs font-bold transition-all cursor-pointer flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <button
          type="button"
          onClick={onFinish}
          disabled={loading}
          className="px-8 py-3 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg font-extrabold text-xs hover:bg-[var(--qp-text)] text-[var(--qp-surface)]/90 transition-all cursor-pointer flex items-center gap-2 shadow-lg shadow-none ml-auto"
        >
          <Sparkles className="w-4 h-4" />
          <span>{loading ? 'Finalizing Setup...' : 'Complete Setup & Open AI Builder'}</span>
        </button>
      </div>
    </div>
  );
}
