'use client';

import React from 'react';
import Link from 'next/link';
import { Terminal } from 'lucide-react';

export function GlobalCopilotTrigger() {
  return (
    <aside
      aria-label="Crucible Quant Copilot"
      className="fixed bottom-20 right-4 z-40 lg:hidden select-none animate-in fade-in duration-300"
    >
      <Link
        href="/builder"
        aria-label="Open Crucible AI Strategy Studio & Copilot"
        title="Crucible AI Strategy Studio & Copilot"
        className="group relative w-11 h-11 rounded-full bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] border border-[var(--qp-border)] flex items-center justify-center active:scale-95 transition-colors cursor-pointer"
      >
        <div className="relative flex items-center justify-center">
          <Terminal className="w-4 h-4 text-[var(--qp-text-muted)]" />
        </div>
      </Link>
    </aside>
  );
}

export default GlobalCopilotTrigger;
