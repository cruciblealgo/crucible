'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AlertOctagon, RefreshCw, ArrowLeft, ShieldAlert } from 'lucide-react';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[Crucible Runtime Error Boundary Caught]:', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-white flex flex-col items-center justify-center p-6 select-none font-sans relative overflow-hidden">
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-qp-rose/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative max-w-lg w-full text-center space-y-6 z-10">
        <div className="w-20 h-20 mx-auto rounded-3xl bg-[var(--qp-surface)] border border-qp-rose/40 flex items-center justify-center text-qp-rose shadow-2xl shadow-qp-rose/20">
          <AlertOctagon className="w-10 h-10 animate-pulse" />
        </div>

        <div className="space-y-2">
          <span className="text-xs font-semibold text-qp-rose uppercase tracking-widest block font-sans">
            Application Error Boundary • 500
          </span>
          <h1 className="text-2xl font-bold text-qp-text font-sans">
            Subsystem Execution Interrupted
          </h1>
          <p className="text-xs text-qp-text-dim max-w-sm mx-auto leading-relaxed">
            An unexpected runtime exception was intercepted. All broker order queues and risk collars remain safely isolated.
          </p>
        </div>

        {error?.message && (
          <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-qp-rose/30 text-left space-y-1">
            <span className="text-[10px] text-qp-text-dim uppercase tracking-wider block font-bold font-sans">
              Exception Signature:
            </span>
            <p className="text-xs text-qp-rose font-sans break-all">{error.message}</p>
            {error.digest && (
              <span className="text-[9px] text-qp-text-dim block mt-1 font-sans">
                Digest ID: {error.digest}
              </span>
            )}
          </div>
        )}

        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="flex items-center gap-2 px-6 py-3 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium font-sans text-xs transition cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" /> Retry Operation
          </button>
          <Link
            href="/dashboard"
            className="flex items-center gap-2 px-5 py-3 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-qp-text text-xs font-semibold font-sans transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> Return to Safety
          </Link>
        </div>
      </div>
    </div>
  );
}
