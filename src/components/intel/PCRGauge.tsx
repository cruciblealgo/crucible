'use client';

import React from 'react';
import { AlertOctagon, ShieldCheck, Activity, ArrowUpRight, ArrowDownRight, Minus } from 'lucide-react';
import { ConnectBrokerButton } from '@/components/broker/ConnectBrokerButton';

interface PCRGaugeProps {
  symbol: string;
  pcr: number | null;
  hasBroker: boolean;
  onConnectBroker?: () => void;
}

export function PCRGauge({ symbol, pcr, hasBroker, onConnectBroker }: PCRGaugeProps) {
  const currentPCR = pcr ?? null;

  if (currentPCR == null) {
    return (
      <div className="p-5 sm:p-6 rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] text-center space-y-3 shadow-xs">
        <div className="flex items-center justify-center gap-2 text-sky-600 dark:text-sky-400 font-bold text-sm">
          <ShieldCheck className="w-5 h-5 text-sky-500" />
          <span>F&O Derivatives Feed Required</span>
        </div>
        <p className="text-xs text-[var(--qp-text-muted)] font-sans max-w-lg mx-auto">
          Put-Call Ratio (PCR) is dynamically calculated from live open interest across all monitored strike contracts. Connect your broker session to stream real-time {symbol} option strikes.
        </p>
        <div className="pt-1">
          <ConnectBrokerButton
            onClick={onConnectBroker}
            href="/brokers"
            size="md"
            variant="primary"
            showAuthStatus
          />
        </div>
      </div>
    );
  }

  const sentiment = currentPCR > 1.25 ? 'BULLISH' : currentPCR > 0.9 ? 'NEUTRAL' : currentPCR > 0.7 ? 'CAUTIOUS' : 'BEARISH';
  const sentimentColor = currentPCR > 1.25 ? 'emerald' : currentPCR > 0.9 ? 'zinc' : currentPCR > 0.7 ? 'amber' : 'rose';

  // Normalize PCR for visual gauge (0.5 to 1.5 range, mapped to 0-100%)
  const gaugePercent = Math.max(5, Math.min(95, ((currentPCR - 0.5) / (1.5 - 0.5)) * 100));

  return (
    <div className="p-5 sm:p-6 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-zinc-400" />
          <h3 className="text-sm font-bold text-[var(--qp-text)] tracking-tight">
            {symbol} Live Put-Call Ratio (PCR)
          </h3>
        </div>
        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-sans font-bold ${
          sentimentColor === 'emerald' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' :
          sentimentColor === 'zinc' ? 'bg-zinc-800/60 text-zinc-300 border border-zinc-700/60' :
          sentimentColor === 'amber' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20' :
          'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
        }`}>
          {sentiment === 'BULLISH' && <ArrowUpRight className="w-3 h-3" />}
          {sentiment === 'BEARISH' && <ArrowDownRight className="w-3 h-3" />}
          {(sentiment === 'NEUTRAL' || sentiment === 'CAUTIOUS') && <Minus className="w-3 h-3" />}
          {sentiment}
        </span>
      </div>

      {/* Large PCR Value Display */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]">
        <div>
          <div className="text-xs text-[var(--qp-text-muted)] font-medium">Analytical Open Interest Ratio (Total Put OI / Total Call OI)</div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className={`text-4xl sm:text-5xl font-metric tabular-nums font-extrabold tracking-tight ${
              sentimentColor === 'emerald' ? 'text-emerald-500' :
              sentimentColor === 'zinc' ? 'text-zinc-200' :
              sentimentColor === 'amber' ? 'text-amber-400' :
              'text-rose-400'
            }`}>
              {currentPCR.toFixed(2)}
            </span>
            <span className="text-xs font-sans text-[var(--qp-text-muted)]">Live Strike Aggregation</span>
          </div>
        </div>

        <div className="text-right max-w-xs text-xs text-[var(--qp-text-muted)]">
          {sentiment === 'BULLISH' && (
            <p className="text-emerald-600 dark:text-emerald-400 font-medium">
              Put writing exceeds Call writing. Institutional participants defending lower strike boundaries.
            </p>
          )}
          {sentiment === 'NEUTRAL' && (
            <p className="text-zinc-400 font-medium">
              Balanced two-way derivative positioning. Straddles and strangles pricing range-bound consolidation.
            </p>
          )}
          {sentiment === 'CAUTIOUS' && (
            <p className="text-amber-600 dark:text-amber-400 font-medium">
              Mild call addition on upward strikes. Resistance building near immediate psychological rounds.
            </p>
          )}
          {sentiment === 'BEARISH' && (
            <p className="text-rose-600 dark:text-rose-400 font-medium">
              Aggressive call writing overhead. Ceilings locking in downward pressure.
            </p>
          )}
        </div>
      </div>

      {/* Visual PCR Spectrum Gauge */}
      <div className="space-y-2">
        <div className="flex justify-between text-[11px] font-sans text-[var(--qp-text-muted)]">
          <span className="text-rose-500">Bearish (&lt; 0.70)</span>
          <span className="text-amber-500">Cautious (0.70 – 0.90)</span>
          <span className="text-zinc-400">Neutral (0.90 – 1.25)</span>
          <span className="text-emerald-500">Bullish (&gt; 1.25)</span>
        </div>

        <div className="relative h-3 w-full rounded-full bg-gradient-to-r from-rose-500 via-amber-500 via-zinc-500 to-emerald-500 p-0.5 shadow-inner">
          {/* Position Marker */}
          <div
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-5 rounded-sm bg-white dark:bg-zinc-950 border-2 border-zinc-300 shadow-md transition-all duration-300"
            style={{ left: `${gaugePercent}%` }}
            title={`PCR: ${currentPCR.toFixed(2)}`}
          />
        </div>

        <div className="flex justify-between text-[10px] font-sans text-[var(--qp-text-muted)]">
          <span>0.50</span>
          <span>0.80</span>
          <span>1.00 (Parity)</span>
          <span>1.20</span>
          <span>1.50+</span>
        </div>
      </div>
    </div>
  );
}
