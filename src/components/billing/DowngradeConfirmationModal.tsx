'use client';

import React from 'react';
import { AlertTriangle, X, ArrowDownCircle, Loader2 } from 'lucide-react';

interface DowngradeConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  currentPlanName: string;
  isProcessing?: boolean;
}

export function DowngradeConfirmationModal({
  isOpen,
  onClose,
  onConfirm,
  currentPlanName,
  isProcessing = false,
}: DowngradeConfirmationModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 animate-fadeIn">
      <div className="relative w-full max-w-lg rounded-2xl bg-[var(--qp-surface)] border border-rose-500/30 p-6 shadow-2xl shadow-rose-950/50 space-y-6 text-[var(--qp-text)] font-sans">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white font-sans">
                Confirm Downgrade to Starter
              </h3>
              <p className="text-xs text-zinc-400">
                You are currently on <span className="text-[var(--qp-text)] font-semibold">{currentPlanName}</span>.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isProcessing}
            className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.05] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Warning Details */}
        <div className="space-y-3">
          <p className="text-xs text-zinc-300 leading-relaxed font-sans">
            Switching to the free <strong className="text-white">Starter Plan</strong> will immediately apply the following quota restrictions to your account:
          </p>

          <div className="rounded-xl bg-rose-950/20 border border-rose-500/20 p-4 space-y-2.5 text-xs text-zinc-300 font-sans">
            <div className="flex items-start gap-2">
              <span className="text-rose-400 font-bold">•</span>
              <span>
                <strong className="text-white">Broker Connections reduced to 1:</strong> Any excess connected broker accounts (Zerodha, Dhan, Alpaca, etc.) will be paused.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-rose-400 font-bold">•</span>
              <span>
                <strong className="text-white">Active Live Algos capped at 2:</strong> Additional deployed bots will be safely set to standby.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-rose-400 font-bold">•</span>
              <span>
                <strong className="text-white">AI Strategy Prompts limited to 5/day:</strong> Unlimited AI generation will be discontinued.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-rose-400 font-bold">•</span>
              <span>
                <strong className="text-white">Options Greeks Desk &amp; ClickTrade:</strong> Advanced multi-leg options desk access will be restricted.
              </span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.08] border border-white/10 text-xs font-semibold text-zinc-300 transition-colors"
          >
            Keep {currentPlanName}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isProcessing}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-all shadow-lg shadow-rose-900/30 flex items-center justify-center gap-2"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Downgrading...
              </>
            ) : (
              <>
                <ArrowDownCircle className="w-4 h-4" />
                Confirm Downgrade to Starter
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
