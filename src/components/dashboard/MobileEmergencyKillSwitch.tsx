'use client';

import React, { useState } from 'react';
import { ShieldAlert, AlertOctagon, CheckCircle2, RefreshCw, X } from 'lucide-react';

interface MobileEmergencyKillSwitchProps {
  onSuccess?: (report: any) => void;
  className?: string;
}

export function MobileEmergencyKillSwitch({ onSuccess, className = '' }: MobileEmergencyKillSwitchProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleExecuteKillswitch = async () => {
    setIsExecuting(true);
    setError(null);

    try {
      const response = await fetch('/api/broker/killswitch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'MOBILE_EMERGENCY_TOUCH',
          cancelOrders: true,
          flattenPositions: true,
          haltBots: true,
        }),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        setResult(data.report || data);
        if (onSuccess) onSuccess(data.report || data);
      } else {
        throw new Error(data.error || 'Failed to trigger broker killswitch');
      }
    } catch (err: any) {
      setError(err.message || 'Network failure while triggering emergency killswitch');
    } finally {
      setIsExecuting(false);
    }
  };

  return (
    <>
      {/* Floating Thumb-Friendly Mobile Button */}
      <div className={`fixed bottom-5 right-5 z-50 md:hidden ${className}`}>
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="flex items-center gap-2 rounded-full bg-red-600 px-4 py-3.5 text-sm font-bold text-white shadow-2xl shadow-red-950/80 hover:bg-red-500 active:scale-95 transition-all focus:outline-none focus:ring-4 focus:ring-red-500/50"
          aria-label="Emergency Killswitch"
        >
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-white"></span>
          </span>
          <AlertOctagon className="h-5 w-5" />
          <span>KILLSWITCH</span>
        </button>
      </div>

      {/* Confirmation Modal */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-4 backdrop-blur-md transition-opacity">
          <div className="w-full max-w-md rounded-2xl border border-red-900/60 bg-slate-950 p-6 shadow-2xl text-slate-100">
            <div className="flex items-center justify-between border-b border-red-900/40 pb-3">
              <div className="flex items-center gap-2 text-red-500">
                <ShieldAlert className="h-6 w-6" />
                <h3 className="text-base font-bold uppercase tracking-wider text-white">Emergency Killswitch</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  setResult(null);
                  setError(null);
                }}
                className="rounded-lg p-1 text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!result ? (
              <div className="mt-4 space-y-4">
                <p className="text-xs leading-relaxed text-slate-300">
                  Triggering the emergency killswitch will instantaneously:
                </p>
                <ul className="list-disc space-y-1 pl-4 text-xs text-red-300">
                  <li><strong>Cancel all pending Limit and Stop-Loss orders</strong> across Zerodha, Dhan &amp; Alpaca.</li>
                  <li><strong>Flatten all open Intraday (MIS/Margin) positions</strong> at current market prices.</li>
                  <li><strong>Halt all active autonomous bots</strong> until next trading day 9:00 AM.</li>
                </ul>

                {error && (
                  <div className="rounded-lg border border-red-800 bg-red-950/50 p-3 text-xs text-red-200">
                    {error}
                  </div>
                )}

                <div className="pt-2">
                  <button
                    type="button"
                    disabled={isExecuting}
                    onClick={handleExecuteKillswitch}
                    className="w-full rounded-xl bg-red-600 py-4 text-center font-bold text-white shadow-lg shadow-red-900/50 hover:bg-red-500 active:scale-98 disabled:opacity-50 transition-all flex items-center justify-center gap-2 text-sm"
                  >
                    {isExecuting ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        <span>LIQUIDATING POSITIONS...</span>
                      </>
                    ) : (
                      <>
                        <AlertOctagon className="h-5 w-5" />
                        <span>CONFIRM UNIVERSAL SQUAREOFF</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-4 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-950/80 border border-emerald-600">
                  <CheckCircle2 className="h-7 w-7 text-emerald-400" />
                </div>
                <h4 className="text-sm font-bold text-white">Universal Liquidation Completed</h4>
                <div className="grid grid-cols-2 gap-3 text-left">
                  <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                    <div className="text-[11px] text-slate-400">Orders Cancelled</div>
                    <div className="text-lg font-bold text-emerald-400">{result.totalOrdersCancelled ?? 0}</div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                    <div className="text-[11px] text-slate-400">Positions Flattened</div>
                    <div className="text-lg font-bold text-emerald-400">{result.totalPositionsFlattened ?? 0}</div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    setResult(null);
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 py-3 text-xs font-semibold text-white hover:bg-slate-700"
                >
                  Close & Return to Dashboard
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
