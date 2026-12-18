'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, X } from 'lucide-react';

export interface DeployStrategyModalProps {
  strategyId: string;
  strategyName: string;
  userTier?: 'STARTER' | 'PRO' | 'INSTITUTIONAL';
  isOpen: boolean;
  onClose: () => void;
}

/** Legacy saved-strategy records do not carry executable canonical IR. */
export function DeployStrategyModal({ strategyName, isOpen, onClose }: DeployStrategyModalProps) {
  const [showMigration, setShowMigration] = useState(false);
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 font-sans">
      <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 max-w-lg w-full space-y-5">
        <div className="flex items-start justify-between border-b border-qp-border/60 pb-3">
          <div>
            <h2 className="text-base font-bold text-qp-text font-sans">Rebuild before deployment</h2>
            <span className="text-xs text-[var(--qp-text-dim)]">{strategyName}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 rounded-lg text-qp-text-dim hover:text-qp-text cursor-pointer"><X className="w-5 h-5" /></button>
        </div>
        <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
          This legacy saved strategy has no validated StrategyMasterSchema IR. No paper bot or live order was started. Rebuild it in the IR builder to use deterministic risk sizing and engine-confirmed paper deployment.
        </p>
        <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
          Autonomous live-capital deployment is disabled. Research exports are never execution artifacts.
        </p>
        {showMigration && <p role="status" className="text-xs text-[var(--qp-text-dim)]">Open the strategy in the builder, validate its IR and risk controls, then deploy from the builder’s paper-launch flow.</p>}
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-qp-text font-bold text-xs cursor-pointer">Close</button>
          <Link href="/builder" onClick={() => setShowMigration(true)} className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] font-bold text-xs">
            Open IR Builder <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}

export default DeployStrategyModal;
