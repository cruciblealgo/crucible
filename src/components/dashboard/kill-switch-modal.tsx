'use client';

import React, { useState } from 'react';
import { ShieldAlert, AlertTriangle, X, Lock, CheckCircle2, Zap, RefreshCw } from 'lucide-react';

interface KillSwitchModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  onSuccess?: (result: any) => void;
}

export default function KillSwitchModal({ isOpen = false, onClose, onSuccess }: KillSwitchModalProps) {
  const [confirmInput, setConfirmInput] = useState<string>('');
  const [isExecuting, setIsExecuting] = useState<boolean>(false);
  const [result, setResult] = useState<any | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');

  if (!isOpen) return null;

  const handleExecuteKillSwitch = async () => {
    if (confirmInput.trim().toUpperCase() !== 'KILL') {
      setErrorMsg('Please type "KILL" in capital letters to confirm.');
      return;
    }

    setErrorMsg('');
    setIsExecuting(true);

    try {
      const res = await fetch('/api/broker/killswitch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: 'User Emergency Header Panic Switch Clicked',
        }),
      });

      const data = await res.json();
      if (data.error) {
        setErrorMsg(data.error);
      } else {
        setResult(data);
        if (onSuccess) onSuccess(data);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Network error — kill switch request failed.');
    } finally {
      setIsExecuting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
      <div className="w-full max-w-md p-6 rounded-2xl bg-[var(--qp-surface)] border border-rose-500/40 shadow-2xl space-y-5 animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-4">
          <div className="flex items-center space-x-3 text-rose-400">
            <div className="p-2 rounded-xl bg-rose-950/80 border border-rose-500/30">
              <ShieldAlert className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-100">EMERGENCY KILL SWITCH</h3>
              <p className="text-[11px] text-rose-400 font-sans">INSTANT ACCOUNT PANIC SQUARE-OFF</p>
            </div>
          </div>
          {onClose && (
            <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-slate-200">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Warning Content */}
        {!result ? (
          <>
            <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-200 space-y-2">
              <div className="flex items-center space-x-2 font-semibold text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>CRITICAL ACTION WARNING:</span>
              </div>
              <ul className="list-disc list-inside space-y-1 text-rose-300/80 text-[11px]">
                <li>Cancel all pending orders across Zerodha, Dhan, and Alpaca immediately.</li>
                <li>Square off all open positions (MIS, NRML, CO) to bring net exposure to zero.</li>
                <li>Lock account status and drop incoming webhook signals.</li>
                <li>Revoke active broker OAuth tokens until manual 2FA reset.</li>
              </ul>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300">
                Type <span className="font-sans text-rose-400 font-bold">KILL</span> to confirm emergency square-off:
              </label>
              <input
                type="text"
                value={confirmInput}
                onChange={(e) => setConfirmInput(e.target.value)}
                placeholder="Type KILL"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-rose-500/40 text-slate-100 font-sans text-sm tracking-wider focus:outline-none focus:border-rose-500 uppercase"
              />
              {errorMsg && <p className="text-xs text-rose-400 font-medium">{errorMsg}</p>}
            </div>

            <div className="flex items-center space-x-3 pt-2">
              {onClose && (
                <button
                  onClick={onClose}
                  className="flex-1 py-2.5 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] font-medium text-xs transition-colors"
                >
                  Cancel
                </button>
              )}
              <button
                onClick={handleExecuteKillSwitch}
                disabled={isExecuting || confirmInput.trim().toUpperCase() !== 'KILL'}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-bold text-xs transition-colors flex items-center justify-center space-x-2 shadow-lg shadow-rose-950/50"
              >
                {isExecuting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Executing Panic...</span>
                  </>
                ) : (
                  <>
                    <Zap className="w-4 h-4" />
                    <span>EXECUTE PANIC NOW</span>
                  </>
                )}
              </button>
            </div>
          </>
        ) : (
          /* Execution Result View */
          <div className="space-y-4 text-center py-2">
            <div className="w-12 h-12 rounded-full bg-emerald-950 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>

            <div>
              <h4 className="text-base font-bold text-slate-100">KILL SWITCH ENGAGED</h4>
              <p className="text-xs text-emerald-400 font-sans mt-1">
                Execution Completed in <strong>{result.execution_latency_ms} ms</strong>
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-left font-sans space-y-1.5 text-slate-300">
              <div className="flex justify-between">
                <span>Account Status:</span>
                <span className="text-rose-400 font-bold">{result.user_trading_status || 'LOCKED'}</span>
              </div>
              <div className="flex justify-between">
                <span>Deployments Stopped:</span>
                <span className="text-emerald-400 font-bold">{result.deployments_stopped ?? 0} bots halted</span>
              </div>
              <div className="flex justify-between">
                <span>GCP Engine Dispatch:</span>
                <span className={result.gcp_dispatch_status === 'DISPATCHED' ? 'text-emerald-400' : 'text-amber-400'}>
                  {result.gcp_dispatch_status || 'NOT_DISPATCHED'}
                </span>
              </div>
              {result.audit_hash && (
                <div className="flex justify-between gap-2">
                  <span className="shrink-0">SHA-256 Audit Hash:</span>
                  <span className="text-zinc-300 truncate text-[10px]">{result.audit_hash}</span>
                </div>
              )}
            </div>

            {onClose && (
              <button
                onClick={onClose}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-xs transition-colors"
              >
                Close Window
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
