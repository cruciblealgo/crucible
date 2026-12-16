'use client';

import React, { useState } from 'react';
import { ShieldCheck, Scale, AlertCircle, ChevronDown, ChevronUp, Lock, FileCode2 } from 'lucide-react';

interface ZeroLicenseDisclaimerProps {
  variant?: 'banner' | 'card' | 'footer';
  className?: string;
}

export function ZeroLicenseDisclaimer({ variant = 'card', className = '' }: ZeroLicenseDisclaimerProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className={`rounded-2xl border border-sky-500/20 bg-[var(--qp-surface)] p-4 text-xs font-sans text-zinc-300 shadow-xl transition-all ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-400 shrink-0 mt-0.5">
            <Scale className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className="font-bold text-white text-xs uppercase tracking-wider font-sans">
                Zero-License Statutory Shield &amp; White-Box Disclosure
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-sans font-semibold">
                SEC § 202(a)(11)(D) • CFTC Rule 4.14(a)(9) • SEBI WB Compliant
              </span>
            </div>
            <p className="text-[11px] text-zinc-300 leading-relaxed font-sans">
              <strong className="text-white">Crucible Algo</strong> is a self-directed, white-box quantitative
              software compiler operated by Crucible Technologies Private Limited. Crucible is not a broker-dealer,
              Registered Investment Adviser (RIA), or Research Analyst (RA). All strategies are transparent,
              user-configured, and executed solely via user-authenticated broker APIs.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition shrink-0 cursor-pointer"
          title={expanded ? 'Collapse Legal Disclaimers' : 'Expand Full Statutory Mandate'}
        >
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {expanded && (
        <div className="mt-3.5 pt-3 border-t border-white/10 space-y-2.5 text-[10.5px] text-zinc-400 leading-relaxed font-sans animate-in fade-in duration-200">
          <div className="p-2.5 rounded-xl bg-black/40 border border-white/5 space-y-1">
            <span className="font-sans font-bold text-sky-300 block text-[11px]">
              CFTC Rule 4.41 Mandatory Regulatory Disclaimer:
            </span>
            <p className="italic text-zinc-300">
              Hypothetical or simulated performance results have certain limitations; unlike an actual performance
              record, simulated results do not represent actual trading. Also, since the trades have not actually
              been executed, the results may have under-or-overcompensated for the impact, if any, of certain market
              factors, such as lack of liquidity. Simulated trading programs in general are also subject to the fact
              that they are designed with the benefit of hindsight. No representation is being made that any account
              will or is likely to achieve profits or losses similar to those shown.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-sans text-[10px]">
            <div className="p-2 rounded-lg bg-white/[0.02] border border-white/5 space-y-0.5">
              <span className="text-emerald-400 font-bold block">100% White-Box Determinism</span>
              <p className="text-zinc-400 font-sans">
                Every strategy compiles into human-verifiable AST JSON logic and Python source code. Zero proprietary
                black boxes.
              </p>
            </div>
            <div className="p-2 rounded-lg bg-white/[0.02] border border-white/5 space-y-0.5">
              <span className="text-emerald-400 font-bold block">Pure Technical Conduit (BYOK)</span>
              <p className="text-zinc-400 font-sans">
                Crucible never holds funds, never exercises discretion, and never pools capital. Orders are routed
                via direct broker APIs.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ZeroLicenseDisclaimer;
