'use client';

import React from 'react';
import { Wrench, RefreshCw, ShieldCheck, Clock, CheckCircle2, Server } from 'lucide-react';

export default function MaintenancePage() {
  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-white flex flex-col items-center justify-center p-6 select-none font-sans relative overflow-hidden">
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-qp-amber/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative max-w-lg w-full text-center space-y-6 z-10">
        <div className="w-20 h-20 mx-auto rounded-3xl bg-[var(--qp-surface)] border border-qp-amber/40 flex items-center justify-center text-qp-amber shadow-2xl shadow-qp-amber/20">
          <Wrench className="w-10 h-10 animate-spin-slow" />
        </div>

        <div className="space-y-2">
          <span className="text-xs font-semibold text-qp-amber uppercase tracking-widest block font-sans">
            Scheduled System Maintenance
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-qp-text font-sans">
            Platform Maintenance Active
          </h1>
          <p className="text-xs text-qp-text-dim max-w-md mx-auto leading-relaxed">
            Crucible algorithmic execution servers, tick streaming clusters, and broker gateways are undergoing scheduled optimization.
          </p>
        </div>

        {/* Status Window Box */}
        <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-qp-border/80 text-left space-y-3 text-xs">
          <div className="flex items-center justify-between pb-3 border-b border-qp-border/60">
            <span className="text-qp-text-dim">Subsystem Status:</span>
            <span className="px-2.5 py-0.5 rounded-full bg-qp-amber/10 border border-qp-amber/30 text-qp-amber font-bold text-[10px] flex items-center gap-1 font-sans">
              <Clock className="w-3 h-3" /> INFRASTRUCTURE UPGRADE
            </span>
          </div>

          <div className="space-y-2 text-[11px] text-qp-text-dim">
            <div className="flex items-center gap-2 text-qp-text">
              <CheckCircle2 className="w-4 h-4 text-qp-emerald shrink-0" />
              <span>Broker API secrets &amp; vaults remain encrypted in cold storage.</span>
            </div>
            <div className="flex items-center gap-2 text-qp-text">
              <CheckCircle2 className="w-4 h-4 text-qp-emerald shrink-0" />
              <span>No active live trades or pending orders are at risk.</span>
            </div>
            <div className="flex items-center gap-2 text-qp-text">
              <Server className="w-4 h-4 text-[var(--qp-text)] shrink-0" />
              <span>Full service will automatically resume before standard market opening (09:00 IST).</span>
            </div>
          </div>
        </div>

        {/* Action Button */}
        <div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium font-sans text-xs transition cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" /> Check System Status
          </button>
        </div>
      </div>
    </div>
  );
}
