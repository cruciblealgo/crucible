'use client';

import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, ShieldCheck, X } from 'lucide-react';

interface WhiteBoxASTInspectorDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  strategyData: any;
  regime?: 'US' | 'INDIA';
}

export function WhiteBoxASTInspectorDrawer({ isOpen, onClose, strategyData }: WhiteBoxASTInspectorDrawerProps) {
  const [activeTab, setActiveTab] = useState<'IR' | 'RULES'>('IR');
  const [copied, setCopied] = useState(false);
  const revision = strategyData?.canonical_revision || null;
  const canonicalIR = revision?.canonical_ir || strategyData?.resolved_strategy || strategyData || {};
  const display = useMemo(() => revision ? {
    strategy_name: canonicalIR?.meta?.name || strategyData?.name || strategyData?.strategy_name || 'Canonical strategy revision',
    strategy_id: revision.strategy_id,
    revision: revision.revision,
    parent_revision: revision.parent_revision,
    schema_version: revision.schema_version,
    canonical_ir: canonicalIR,
    ir_hash: revision.ir_hash,
    certification_status: revision.certification_status,
    certification: revision.certification,
    authoring_provenance: revision.authoring_provenance,
    created_at: revision.created_at,
  } : {
    strategy_name: strategyData?.name || strategyData?.strategy_name || canonicalIR?.meta?.name || 'Unversioned strategy draft',
    certification_status: 'UNBOUND_DRAFT',
    canonical_ir: canonicalIR,
    note: 'No canonical revision is bound. This payload is not independently certified execution evidence.',
  }, [canonicalIR, revision, strategyData]);
  const json = useMemo(() => JSON.stringify(display, null, 2), [display]);
  const entryConditions = canonicalIR?.entry_conditions ?? strategyData?.entry_rules ?? [];
  const exitConditions = canonicalIR?.exit_conditions ?? strategyData?.exit_rules ?? [];
  const indicators = strategyData?.indicators ?? canonicalIR?.entry_conditions?.flatMap((block: any) => block.conditions || []) ?? [];

  if (!isOpen) return null;

  const copy = async () => {
    await navigator.clipboard.writeText(json);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${display.strategy_name || 'strategy'}-revision.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/80 backdrop-blur-sm">
      <button type="button" aria-label="Close canonical IR inspector" className="absolute inset-0" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-white/10 bg-[var(--qp-bg)] p-5 shadow-2xl sm:p-6" aria-label="Canonical IR and revision evidence">
        <header className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-start gap-3">
            <div className="rounded-lg border border-zinc-700 bg-zinc-800/50 p-2 text-zinc-300"><FileCode2 className="h-5 w-5" /></div>
            <div>
              <h2 className="text-sm font-semibold text-white">Canonical IR and revision evidence</h2>
              <p className="mt-1 text-xs text-zinc-400">{revision ? `Revision v${revision.revision} · ${revision.certification_status}` : 'Unbound draft · inspection only'}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-zinc-400 hover:bg-white/5 hover:text-white" aria-label="Close inspector"><X className="h-4 w-4" /></button>
        </header>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-lg border border-white/10 bg-black/30 p-1">
            {(['IR', 'RULES'] as const).map(tab => <button key={tab} type="button" onClick={() => setActiveTab(tab)} className={`rounded-md px-3 py-1.5 text-xs ${activeTab === tab ? 'bg-zinc-200 text-zinc-900' : 'text-zinc-400'}`}>{tab === 'IR' ? 'Canonical IR' : 'Entry / exit rules'}</button>)}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={copy} className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-zinc-300">{copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}{copied ? 'Copied' : 'Copy JSON'}</button>
            <button type="button" onClick={download} className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-zinc-300"><Download className="h-3.5 w-3.5" />Export JSON</button>
          </div>
        </div>
        <div className="my-4 min-h-0 flex-1 overflow-auto rounded-xl border border-white/10 bg-black/60 p-4 font-sans text-[11px] leading-5 text-zinc-300">
          {activeTab === 'IR' ? <pre className="whitespace-pre-wrap">{json}</pre> : (
            <div className="space-y-5">
              <section><h3 className="mb-2 text-xs font-semibold text-emerald-400">Entry conditions</h3><pre className="whitespace-pre-wrap">{JSON.stringify(entryConditions, null, 2)}</pre></section>
              <section><h3 className="mb-2 text-xs font-semibold text-rose-400">Exit conditions</h3><pre className="whitespace-pre-wrap">{JSON.stringify(exitConditions, null, 2)}</pre></section>
              <section><h3 className="mb-2 text-xs font-semibold text-zinc-200">Condition parameters</h3>{indicators.length > 0 ? <div className="grid gap-2 sm:grid-cols-2">{indicators.map((indicator: any, index: number) => <div key={index} className="rounded-lg border border-white/10 p-3"><strong className="block text-white">{indicator.name || indicator.indicator || 'Condition'}</strong><span className="text-zinc-400">{Object.entries(indicator).filter(([key]) => key !== 'name').map(([key, value]) => `${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`).join(', ')}</span></div>)}</div> : <p className="text-zinc-400">No condition parameters are declared.</p>}</section>
            </div>
          )}
        </div>
        <div className="flex items-start gap-2.5 rounded-lg border border-sky-500/20 bg-sky-500/10 p-3 text-xs leading-5 text-zinc-300"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" /><p><strong className="text-white">Canonical IR inspection:</strong> This is the stored strategy representation, not proof of deterministic fills, certified execution, or regulatory approval.</p></div>
      </aside>
    </div>
  );
}

export default WhiteBoxASTInspectorDrawer;
