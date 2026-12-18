'use client';

import React from 'react';
import Link from 'next/link';
import {
  Compass,
  ArrowLeft,
  LayoutDashboard,
  Brain,
  Zap,
  Layers,
  Building2,
  Search
} from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-white flex flex-col items-center justify-center p-6 select-none font-sans relative overflow-hidden">
      {/* Background ambient glow */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-zinc-800/50 rounded-full blur-3xl pointer-events-none" />

      <div className="relative max-w-lg w-full text-center space-y-6 z-10">
        {/* Error Code Graphic */}
        <div className="space-y-3">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-center text-[var(--qp-text)] shadow-2xl shadow-none">
            <Compass className="w-10 h-10 animate-spin-slow" />
          </div>
          <div className="space-y-1">
            <span className="text-xs font-semibold text-sky-400 uppercase tracking-widest block font-sans">
              Error 404 • Route Undefined
            </span>
            <h1 className="text-3xl font-extrabold text-qp-text font-sans">
              Execution Node Not Found
            </h1>
            <p className="text-xs text-qp-text-dim max-w-sm mx-auto leading-relaxed">
              The algorithm, terminal route, or market telemetry path you requested does not exist or has been decommissioned.
            </p>
          </div>
        </div>

        {/* Quick Nav Destination Grid */}
        <div className="p-4 rounded-2xl bg-[var(--qp-surface)] border border-qp-border/80 space-y-3 text-left">
          <span className="text-[10px] text-qp-text-dim uppercase tracking-wider block font-bold">
            Available Core Subsystems
          </span>

          <div className="grid grid-cols-2 gap-2">
            <Link
              href="/dashboard"
              className="p-3 rounded-xl bg-[var(--qp-surface)] border border-qp-border/60 hover:border-[var(--qp-border)] text-xs flex items-center gap-2.5 transition group"
            >
              <LayoutDashboard className="w-4 h-4 text-[var(--qp-text)] group-hover:scale-110 transition-transform" />
              <div>
                <div className="font-bold text-qp-text font-sans">Dashboard</div>
                <div className="text-[9px] text-qp-text-dim">Executive overview</div>
              </div>
            </Link>

            <Link
              href="/builder"
              className="p-3 rounded-xl bg-[var(--qp-surface)] border border-qp-border/60 hover:border-[var(--qp-border)] text-xs flex items-center gap-2.5 transition group"
            >
              <Brain className="w-4 h-4 text-[var(--qp-text)] group-hover:scale-110 transition-transform" />
              <div>
                <div className="font-bold text-qp-text font-sans">AI Builder</div>
                <div className="text-[9px] text-qp-text-dim">Prompt generator</div>
              </div>
            </Link>

            <Link
              href="/deployments"
              className="p-3 rounded-xl bg-[var(--qp-surface)] border border-qp-border/60 hover:border-[var(--qp-border)] text-xs flex items-center gap-2.5 transition group"
            >
              <Zap className="w-4 h-4 text-[var(--qp-text)] group-hover:scale-110 transition-transform" />
              <div>
                <div className="font-bold text-qp-text font-sans">Command Center</div>
                <div className="text-[9px] text-qp-text-dim">Live bot fleet</div>
              </div>
            </Link>

            <Link
              href="/brokers"
              className="p-3 rounded-xl bg-[var(--qp-surface)] border border-qp-border/60 hover:border-[var(--qp-border)] text-xs flex items-center gap-2.5 transition group"
            >
              <Building2 className="w-4 h-4 text-[var(--qp-text)] group-hover:scale-110 transition-transform" />
              <div>
                <div className="font-bold text-qp-text font-sans">Brokers</div>
                <div className="text-[9px] text-qp-text-dim">API connections</div>
              </div>
            </Link>
          </div>
        </div>

        {/* Action Button */}
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium font-sans text-xs transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> Return to Crucible Gateway
          </Link>
        </div>
      </div>
    </div>
  );
}
