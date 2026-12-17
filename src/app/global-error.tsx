'use client';

import React from 'react';
import Link from 'next/link';
import { AlertOctagon, RefreshCw, ArrowLeft } from 'lucide-react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className="dark">
      <body className="bg-[#050505] text-white min-h-screen flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full text-center space-y-6">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-[var(--qp-surface)] border border-rose-500/40 flex items-center justify-center text-rose-400 shadow-2xl shadow-rose-500/20">
            <AlertOctagon className="w-10 h-10 animate-pulse" />
          </div>

          <div className="space-y-2">
            <span className="text-xs font-semibold text-rose-400 uppercase tracking-widest block font-sans">
              Global Platform Critical Error
            </span>
            <h1 className="text-2xl font-bold text-white font-sans">
              System Interruption
            </h1>
            <p className="text-xs text-gray-400 leading-relaxed font-sans">
              A root application crash occurred. Broker APIs and user assets remain safe.
            </p>
          </div>

          {error?.message && (
            <div className="p-4 rounded-xl bg-zinc-900 border border-zinc-800 text-left text-xs text-rose-300 font-sans break-all">
              {error.message}
            </div>
          )}

          <div className="flex items-center justify-center gap-3">
            <button
              onClick={() => reset()}
              className="px-6 py-3 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium font-sans text-xs transition cursor-pointer flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" /> Reload System
            </button>
            <a
              href="/"
              className="px-5 py-3 rounded-xl bg-zinc-900 border border-zinc-800 text-gray-300 text-xs font-bold hover:text-white transition"
            >
              Gateway Home
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
