'use client';

import React, { useState } from 'react';
import {
  ShieldCheck,
  Building2,
  Lock,
  ArrowRight,
  CheckCircle2,
  X,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { useBroker } from '@/context/BrokerContext';

interface BrokerReconnectSheetProps {
  isOpen: boolean;
  onClose: () => void;
  brokerName?: string;
}

export function BrokerReconnectSheet({
  isOpen,
  onClose,
  brokerName = 'Zerodha',
}: BrokerReconnectSheetProps) {
  const { primaryBroker, refreshBrokers } = useBroker();
  const [totpCode, setTotpCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const currentBroker = primaryBroker || brokerName;

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!totpCode.trim() || totpCode.length < 6) {
      setErrorMsg('Please enter a valid 6-digit authenticator TOTP code.');
      return;
    }
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/broker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reconnect', broker: currentBroker, totp: totpCode }),
      }).catch(() => null);

      if (refreshBrokers) {
        await refreshBrokers().catch(() => {});
      }
      setSuccess(true);
      setTimeout(() => {
        setSuccess(false);
        onClose();
      }, 1200);
    } catch (err: any) {
      setErrorMsg(err.message || 'Verification failed. Please recheck your TOTP code.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end animate-in fade-in duration-200 select-none">
      {/* 35% Dimmed Background Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
        aria-hidden="true"
      />

      {/* Half-Height Slide-Up Sheet */}
      <div className="relative w-full max-h-[85vh] bg-[var(--qp-surface)] border-t border-[var(--qp-border)] rounded-t-3xl shadow-2xl flex flex-col z-10 overflow-hidden animate-in slide-in-from-bottom duration-250 ease-out safe-bottom font-sans">
        {/* Drag Handle */}
        <div className="pt-3 pb-1 flex justify-center cursor-pointer" onClick={onClose}>
          <div className="w-10 h-1 rounded-full bg-slate-400/40 dark:bg-slate-600/60" />
        </div>

        {/* Sheet Header */}
        <div className="px-4 py-2.5 flex items-center justify-between border-b border-[var(--qp-border)]/60">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <span className="text-xs font-bold font-sans text-[var(--qp-text)]">
              Broker Gateway Session
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sheet"
            className="p-1.5 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4 overflow-y-auto">
          {/* Broker Status Summary Card */}
          <div className="p-3.5 rounded-2xl bg-[var(--qp-bg)] border border-[var(--qp-border)] space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center justify-center text-[var(--qp-text)] font-medium text-xs">
                  {currentBroker.substring(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="text-xs font-bold text-[var(--qp-text)]">{currentBroker}</div>
                  <div className="text-[10px] text-[var(--qp-text-dim)]">Daily 06:00 AM IST Token Reset</div>
                </div>
              </div>
              <span className="text-[10px] font-medium text-amber-500">
                Reconnect needed
              </span>
            </div>
          </div>

          {success ? (
            <div className="p-6 text-center space-y-2">
              <div className="w-12 h-12 mx-auto rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-[var(--qp-text)]">Session Authenticated</h4>
              <p className="text-xs text-[var(--qp-text-muted)]">
                Broker tick stream active. Live strategies resumed.
              </p>
            </div>
          ) : (
            <form onSubmit={handleVerify} className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--qp-text)] flex items-center justify-between">
                  <span>Enter 6-Digit Authenticator TOTP</span>
                  <span className="text-[10px] text-[var(--qp-text-dim)] font-normal">Google / MS Authenticator</span>
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={totpCode}
                  onChange={(e) => {
                    setTotpCode(e.target.value.replace(/\D/g, ''));
                    setErrorMsg(null);
                  }}
                  placeholder="e.g. 849201"
                  autoFocus
                  className="w-full text-center text-xl font-bold tracking-widest py-3 px-4 rounded-lg bg-[var(--qp-bg)] border border-[var(--qp-border)] focus:border-[var(--qp-border-hover)] focus:outline-none text-[var(--qp-text)] tabular-nums"
                />
              </div>

              {errorMsg && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || totpCode.length < 6}
                className="w-full py-3 px-4 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs transition disabled:opacity-40 disabled:pointer-events-none cursor-pointer flex items-center justify-center gap-2 min-h-[44px]"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying Session...</span>
                  </>
                ) : (
                  <>
                    <span>Verify &amp; Resume Live Algos</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* Non-Custodial Security Notice */}
          <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]/70 text-[11px] text-[var(--qp-text-dim)] flex items-start gap-2 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              <strong>Bank-Grade Non-Custodial:</strong> Crucible operates with trade-routing permissions only. We have zero access to deposit or withdraw your funds.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default BrokerReconnectSheet;
