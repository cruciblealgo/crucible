'use client';

import React, { useState } from 'react';
import { Check, Copy, Database, FileCheck2, Star, Terminal } from 'lucide-react';
import type { BacktestRunEvidence } from '@/lib/execution/client';

export interface ExecutionEvidenceView {
  task_id?: string;
  status?: string;
  backend?: string;
  engine?: string;
  ir_hash?: string;
  strategy_id?: string;
  strategy_revision?: number;
  period?: string;
  data_reference?: Record<string, unknown>;
}

export function BacktestEvidencePanel({ evidence, compact = false }: { evidence?: ExecutionEvidenceView | BacktestRunEvidence | null; compact?: boolean }) {
  const [copiedCli, setCopiedCli] = useState(false);
  const cliSnippet = 'npx -y crucible-quant-cli backtest SPY --strategy EMA_CROSSOVER --period 5y --market US';
  const snapshot = evidence?.data_reference?.snapshot;
  const snapshotHash = evidence?.data_reference?.snapshot_hash || (typeof snapshot === 'string' ? snapshot : null);
  const revision = evidence?.strategy_id ? `${evidence.strategy_revision ? `v${evidence.strategy_revision}` : 'Unversioned'} · ${evidence.strategy_id}` : 'Unbound draft';
  const text = (value: unknown, fallback: string): string => value === null || value === undefined || value === '' ? fallback : String(value);
  const fields: Array<[string, string]> = [
    ['Task', text(evidence?.task_id, 'Not retained')],
    ['Engine', text(evidence?.engine, 'Not supplied')],
    ['Revision', revision],
    ['IR hash', text(evidence?.ir_hash, 'Not supplied')],
    ['Period', text(evidence?.period, 'Not supplied')],
    ['Data snapshot', text(snapshotHash, 'Unavailable · no immutable snapshot')],
  ];
  return (
    <section aria-label="Execution evidence" className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3 text-xs">
      <div className="flex items-center gap-2 text-[var(--qp-text)]"><FileCheck2 className="h-4 w-4 text-sky-500" /><h3 className="font-semibold">Execution evidence</h3>{evidence?.status && <span className="ml-auto font-sans text-[10px] text-[var(--qp-text-muted)]">{evidence.status}</span>}</div>
      <dl className={`mt-3 grid gap-x-4 gap-y-2 ${compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
        {fields.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-[var(--qp-text-dim)]">{label}</dt><dd className="mt-0.5 break-words font-sans text-[10px] leading-4 text-[var(--qp-text-muted)]">{String(value)}</dd></div>)}
      </dl>
      {!snapshotHash && <p className="mt-3 flex items-start gap-1.5 text-amber-700 dark:text-amber-300"><Database className="mt-0.5 h-3 w-3 shrink-0" />Results are modeled research from the supplied run, not independently certified execution evidence.</p>}
      <div className="mt-3 pt-2.5 border-t border-[var(--qp-border)]/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(cliSnippet);
            setCopiedCli(true);
            setTimeout(() => setCopiedCli(false), 2000);
          }}
          className="inline-flex items-center gap-1.5 font-mono text-[10px] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer"
          title="Copy Crucible CLI command"
        >
          <Terminal className="h-3 w-3 text-amber-500 shrink-0" />
          <span className="truncate max-w-[260px] sm:max-w-none">{cliSnippet}</span>
          {copiedCli ? <Check className="h-3 w-3 text-emerald-500 shrink-0" /> : <Copy className="h-3 w-3 shrink-0" />}
        </button>
        <a
          href="https://github.com/cruciblealgo/crucible-cli"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--qp-text-muted)] hover:text-amber-500 transition-colors"
        >
          <Star className="h-3 w-3" />
          <span>Star crucible-cli</span>
        </a>
      </div>
    </section>
  );
}
