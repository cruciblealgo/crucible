'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, FileText, Lock } from 'lucide-react';
import type { ExecutionCapabilities, ExecutionCapability } from '@/lib/execution/client';

export function ExecutionSupportBadge({ capabilities, mode = 'BACKTEST', draft = false }: {
  capabilities?: ExecutionCapabilities | null;
  mode?: keyof ExecutionCapabilities;
  draft?: boolean;
}) {
  const capability: ExecutionCapability | undefined = capabilities?.[mode];
  const label = draft ? 'DRAFT · INSPECTION ONLY' : capability?.status === 'SUPPORTED' ? `${mode} SUPPORTED` : capability?.status === 'LIVE_UNAVAILABLE' ? 'LIVE UNAVAILABLE' : `${mode} BLOCKED`;
  const Icon = draft ? FileText : capability?.status === 'SUPPORTED' ? CheckCircle2 : capability?.status === 'LIVE_UNAVAILABLE' ? Lock : AlertTriangle;
  const color = draft || capability?.status !== 'SUPPORTED' ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  return <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] font-semibold ${color}`}><Icon className="h-3 w-3" />{label}</span>;
}

export function ExecutionPreflightPanel({ capabilities, mode, error, title = 'Execution preflight' }: {
  capabilities?: ExecutionCapabilities | null;
  mode: keyof ExecutionCapabilities;
  error?: { message: string; code?: string } | null;
  title?: string;
}) {
  const capability = capabilities?.[mode];
  const issues = capability?.issues || [];
  const limitations = capability?.limitations || [];
  if (!error && !capability) return <div className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3 text-xs text-[var(--qp-text-muted)]">Checking server execution support…</div>;
  return (
    <section aria-label={title} className="space-y-2 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-[var(--qp-text)]">{title}</h3>
        <ExecutionSupportBadge capabilities={capabilities} mode={mode} />
      </div>
      {error && <p role="alert" className="text-rose-600 dark:text-rose-400">{error.message}{error.code ? ` (${error.code})` : ''}</p>}
      {issues.length > 0 && <ul className="space-y-1 text-amber-700 dark:text-amber-300">{issues.map((issue, index) => <li key={`${issue.path}-${index}`}><code className="font-mono text-[10px]">{issue.path}</code> — {issue.message}</li>)}</ul>}
      {limitations.length > 0 && <details className="text-[var(--qp-text-muted)]"><summary className="cursor-pointer font-medium text-[var(--qp-text)]">Runtime limitations</summary><ul className="mt-1 list-disc space-y-1 pl-5">{limitations.map((limitation, index) => <li key={index}>{limitation}</li>)}</ul></details>}
    </section>
  );
}
