'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  FileText,
  Pin,
  Plus,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';

export type NoteTag =
  | 'Hypothesis'
  | 'Edge Observation'
  | 'Risk Warning'
  | 'Post-Backtest'
  | 'Paper Check';

export const QUICK_NOTE_TAGS: NoteTag[] = [
  'Hypothesis',
  'Edge Observation',
  'Risk Warning',
  'Post-Backtest',
  'Paper Check',
];

const SHORT_TAG_LABEL: Record<NoteTag, string> = {
  Hypothesis: 'Hypothesis',
  'Edge Observation': 'Edge',
  'Risk Warning': 'Risk',
  'Post-Backtest': 'Backtest',
  'Paper Check': 'Paper',
};

const TAG_DOT_COLOR: Record<NoteTag, string> = {
  Hypothesis: 'bg-sky-400',
  'Edge Observation': 'bg-[#ff6a00]',
  'Risk Warning': 'bg-rose-400',
  'Post-Backtest': 'bg-emerald-400',
  'Paper Check': 'bg-amber-400',
};

export interface StrategyNoteEntry {
  id: string;
  content: string;
  tags: NoteTag[];
  pinned: boolean;
  createdAt: string;
  updatedAt?: string;
  strategyName: string;
  revisionLabel: string;
  metricsSnapshot?: string;
}

interface StrategyNotesStore {
  hypothesis: string;
  notes: StrategyNoteEntry[];
}

export interface StrategyNotesPanelProps {
  strategyId: string;
  strategyName: string;
  symbol?: string;
  revisionLabel?: string;
  tearsheetData?: any;
}

const STORAGE_PREFIX = 'crucible_strategy_notes_v1:';

const HYPOTHESIS_TEMPLATE = `**Edge:** Why should this setup have positive expectancy?
**Failure mode:** When does it break (choppy regime, gap risk, illiquidity)?
**Checklist:**
- [ ] Verified across at least 1Y historical data
- [ ] Checked max drawdown and tail-loss tolerance
- [ ] Validated execution slippage and turnover`;

function readStore(storageKey: string): StrategyNotesStore {
  if (typeof window === 'undefined') return { hypothesis: '', notes: [] };
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return { hypothesis: '', notes: [] };
    const parsed = JSON.parse(raw);
    return {
      hypothesis: typeof parsed?.hypothesis === 'string' ? parsed.hypothesis : '',
      notes: Array.isArray(parsed?.notes) ? parsed.notes : [],
    };
  } catch {
    return { hypothesis: '', notes: [] };
  }
}

function writeStore(storageKey: string, store: StrategyNotesStore): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function buildMetricsSnapshot(tearsheetData: any): string | undefined {
  if (!tearsheetData) return undefined;
  const metrics = tearsheetData.metrics || {};
  const rawRet =
    metrics.total_return_pct ?? metrics.totalReturn ?? tearsheetData.total_return_pct;
  const rawSr = metrics.sharpe_ratio ?? metrics.sharpeRatio ?? tearsheetData.sharpe_ratio;
  const rawDd =
    metrics.max_drawdown_pct ?? metrics.maxDrawdown ?? tearsheetData.max_drawdown_pct;
  const parts: string[] = [];
  if (rawRet != null && Number.isFinite(Number(rawRet))) {
    const n = Number(rawRet);
    parts.push(`${n >= 0 ? '+' : ''}${n.toFixed(1)}%`);
  }
  if (rawSr != null && Number.isFinite(Number(rawSr))) {
    parts.push(`SR ${Number(rawSr).toFixed(2)}`);
  }
  if (rawDd != null && Number.isFinite(Number(rawDd))) {
    parts.push(`-${Math.abs(Number(rawDd)).toFixed(1)}% DD`);
  }
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

function countChecklistProgress(text: string): { done: number; total: number } | null {
  const matches = text.match(/^\s*-\s*\[[ xX]\]/gm);
  if (!matches || matches.length === 0) return null;
  const done = matches.filter((m) => /\[[xX]\]/.test(m)).length;
  return { done, total: matches.length };
}

function renderInlineMarkdown(text: string): React.ReactNode {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[var(--qp-text)]">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('*') && token.endsWith('*')) {
      return (
        <em key={idx} className="italic text-[var(--qp-text-muted)]">
          {token.slice(1, -1)}
        </em>
      );
    }
    if (token.startsWith('`') && token.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] px-1 py-0.5 font-mono text-[11px] text-[#ff6a00] dark:text-[#ff8533]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return token;
  });
}

function MarkdownNoteBody({
  content,
  onToggleChecklistLine,
}: {
  content: string;
  onToggleChecklistLine?: (lineIndex: number) => void;
}) {
  const lines = content.split('\n');
  return (
    <div className="space-y-1 text-[13px] leading-relaxed text-[var(--qp-text)] select-text">
      {lines.map((line, lineIdx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={lineIdx} className="h-1" />;
        }

        const checklistMatch = trimmed.match(/^-\s*\[([ xX])\]\s+(.*)$/);
        if (checklistMatch) {
          const checked = checklistMatch[1].toLowerCase() === 'x';
          const label = checklistMatch[2];
          return (
            <button
              key={lineIdx}
              type="button"
              onClick={() => onToggleChecklistLine?.(lineIdx)}
              disabled={!onToggleChecklistLine}
              className="flex w-full items-start gap-2 rounded-md px-1 py-0.5 text-left transition hover:bg-[var(--qp-surface-hover)] cursor-pointer disabled:cursor-default"
            >
              {checked ? (
                <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
              ) : (
                <Square className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--qp-text-dim)]" />
              )}
              <span
                className={
                  checked
                    ? 'line-through text-[var(--qp-text-dim)]'
                    : 'text-[var(--qp-text)]'
                }
              >
                {renderInlineMarkdown(label)}
              </span>
            </button>
          );
        }

        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={lineIdx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--qp-text-dim)]" />
              <span>{renderInlineMarkdown(trimmed.slice(2))}</span>
            </div>
          );
        }

        return <p key={lineIdx}>{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}

function buildExportMarkdown(
  strategyName: string,
  symbol: string | undefined,
  store: StrategyNotesStore
): string {
  const lines: string[] = [
    `# ${strategyName}${symbol ? ` (${symbol})` : ''} — Research Notes`,
    '',
  ];

  if (store.hypothesis.trim()) {
    lines.push('## Thesis & Failure Criteria', '', store.hypothesis.trim(), '');
  }

  if (store.notes.length > 0) {
    lines.push('## Notes', '');
    for (const note of store.notes) {
      const ts = new Date(note.createdAt).toLocaleString();
      const meta = [
        note.pinned ? 'Pinned' : null,
        note.tags.join(', '),
        note.revisionLabel,
        note.metricsSnapshot || null,
        ts,
      ]
        .filter(Boolean)
        .join(' · ');
      lines.push(`### ${meta}`, '', note.content.trim(), '');
    }
  }

  return lines.join('\n');
}

export function StrategyNotesPanel({
  strategyId,
  strategyName,
  symbol,
  revisionLabel = 'Draft',
  tearsheetData,
}: StrategyNotesPanelProps) {
  const storageKey = useMemo(() => {
    const cleanId = (strategyId || strategyName || 'default-strategy')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_');
    return `${STORAGE_PREFIX}${cleanId}`;
  }, [strategyId, strategyName]);

  const [store, setStore] = useState<StrategyNotesStore>(() => readStore(storageKey));
  const [thesisOpen, setThesisOpen] = useState(() => Boolean(readStore(storageKey).hypothesis.trim()));
  const [isEditingThesis, setIsEditingThesis] = useState(false);
  const [draftNote, setDraftNote] = useState('');
  const [selectedTag, setSelectedTag] = useState<NoteTag>('Edge Observation');
  const [attachSnapshot, setAttachSnapshot] = useState(true);
  const [filterTag, setFilterTag] = useState<'ALL' | 'PINNED' | NoteTag>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const loaded = readStore(storageKey);
    setStore(loaded);
    setThesisOpen(Boolean(loaded.hypothesis.trim()));
    setIsEditingThesis(false);
    setEditingNoteId(null);
  }, [storageKey]);

  const metricsSnapshot = useMemo(
    () => buildMetricsSnapshot(tearsheetData),
    [tearsheetData]
  );

  const thesisChecklist = useMemo(
    () => countChecklistProgress(store.hypothesis),
    [store.hypothesis]
  );

  const persist = (updater: (prev: StrategyNotesStore) => StrategyNotesStore) => {
    setStore((prev) => {
      const next = updater(prev);
      writeStore(storageKey, next);
      return next;
    });
    setSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  };

  const handleThesisChange = (value: string) => {
    persist((prev) => ({ ...prev, hypothesis: value }));
  };

  const handleInsertThesisTemplate = () => {
    const nextValue = store.hypothesis.trim()
      ? `${store.hypothesis.trim()}\n\n${HYPOTHESIS_TEMPLATE}`
      : HYPOTHESIS_TEMPLATE;
    handleThesisChange(nextValue);
    setThesisOpen(true);
    setIsEditingThesis(true);
  };

  const handleAddNote = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = draftNote.trim();
    if (!trimmed) return;

    const entry: StrategyNoteEntry = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      content: trimmed,
      tags: [selectedTag],
      pinned: false,
      createdAt: new Date().toISOString(),
      strategyName,
      revisionLabel,
      metricsSnapshot: attachSnapshot ? metricsSnapshot : undefined,
    };

    persist((prev) => ({
      ...prev,
      notes: [entry, ...prev.notes],
    }));
    setDraftNote('');
  };

  const handleDraftKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleAddNote();
    }
  };

  const handleTogglePin = (noteId: string) => {
    persist((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === noteId ? { ...n, pinned: !n.pinned } : n
      ),
    }));
  };

  const handleDeleteNote = (noteId: string) => {
    persist((prev) => ({
      ...prev,
      notes: prev.notes.filter((n) => n.id !== noteId),
    }));
  };

  const handleSaveEditNote = (noteId: string) => {
    const trimmed = editingNoteText.trim();
    if (!trimmed) return;
    persist((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === noteId
          ? { ...n, content: trimmed, updatedAt: new Date().toISOString() }
          : n
      ),
    }));
    setEditingNoteId(null);
    setEditingNoteText('');
  };

  const handleToggleChecklistLine = (
    target: 'hypothesis' | string,
    lineIndex: number
  ) => {
    const toggleLine = (text: string) => {
      const lines = text.split('\n');
      const line = lines[lineIndex];
      if (!line) return text;
      if (/^(\s*-\s*)\[\s\]/.test(line)) {
        lines[lineIndex] = line.replace(/^(\s*-\s*)\[\s\]/, '$1[x]');
      } else if (/^(\s*-\s*)\[[xX]\]/.test(line)) {
        lines[lineIndex] = line.replace(/^(\s*-\s*)\[[xX]\]/, '$1[ ]');
      }
      return lines.join('\n');
    };

    if (target === 'hypothesis') {
      persist((prev) => ({ ...prev, hypothesis: toggleLine(prev.hypothesis) }));
      return;
    }
    persist((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === target ? { ...n, content: toggleLine(n.content) } : n
      ),
    }));
  };

  const handleCopyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleExportMarkdown = () => {
    const md = buildExportMarkdown(strategyName, symbol, store);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = (strategyName || 'strategy')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    link.href = url;
    link.download = `${slug || 'strategy'}-notes.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const usedTags = useMemo(() => {
    const present = new Set<NoteTag>();
    for (const n of store.notes) {
      for (const t of n.tags) present.add(t);
    }
    return QUICK_NOTE_TAGS.filter((t) => present.has(t));
  }, [store.notes]);

  const visibleNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...store.notes]
      .filter((note) => {
        if (filterTag === 'PINNED' && !note.pinned) return false;
        if (
          filterTag !== 'ALL' &&
          filterTag !== 'PINNED' &&
          !note.tags.includes(filterTag)
        ) {
          return false;
        }
        if (!q) return true;
        return `${note.content} ${note.tags.join(' ')} ${note.revisionLabel}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [store.notes, filterTag, searchQuery]);

  const hasAnyContent = Boolean(store.hypothesis.trim() || store.notes.length > 0);

  return (
    <div className="mx-auto max-w-3xl space-y-5 font-sans text-xs">
      {/* Minimal Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--qp-border)]/70 pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <h2 className="text-sm font-semibold tracking-tight text-[var(--qp-text)]">
            Research Notes
          </h2>
          {savedAt && (
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-500">
              <Check className="h-3 w-3" />
              <span>Saved {savedAt}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {hasAnyContent && (
            <>
              <button
                type="button"
                onClick={() =>
                  handleCopyText(
                    buildExportMarkdown(strategyName, symbol, store),
                    'all'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] text-[var(--qp-text-muted)] transition hover:bg-[var(--qp-surface)] hover:text-[var(--qp-text)] cursor-pointer"
              >
                {copiedId === 'all' ? (
                  <Check className="h-3 w-3 text-emerald-500" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>{copiedId === 'all' ? 'Copied' : 'Copy MD'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] text-[var(--qp-text-muted)] transition hover:bg-[var(--qp-surface)] hover:text-[var(--qp-text)] cursor-pointer"
              >
                <Download className="h-3 w-3" />
                <span>Export</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Quick Composer */}
      <form
        onSubmit={handleAddNote}
        className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)]/80 p-3 space-y-2.5 focus-within:border-[#ff6a00]/50 transition"
      >
        <textarea
          ref={draftRef}
          value={draftNote}
          onChange={(e) => setDraftNote(e.target.value)}
          onKeyDown={handleDraftKeyDown}
          rows={3}
          placeholder="Jot down an edge observation, parameter change, or risk note..."
          className="w-full bg-transparent text-[13px] leading-relaxed text-[var(--qp-text)] placeholder-[var(--qp-text-dim)] focus:outline-none resize-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--qp-border)]/60 pt-2.5">
          <div className="flex flex-wrap items-center gap-1">
            {QUICK_NOTE_TAGS.map((tag) => {
              const active = selectedTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(tag)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] transition cursor-pointer ${
                    active
                      ? 'bg-[var(--qp-bg)] text-[var(--qp-text)] font-medium ring-1 ring-[var(--qp-border)]'
                      : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-bg-secondary)]'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${TAG_DOT_COLOR[tag]}`} />
                  <span>{SHORT_TAG_LABEL[tag]}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setDraftNote((prev) =>
                  prev.trim() ? `${prev.trim()}\n- [ ] ` : '- [ ] '
                );
                draftRef.current?.focus();
              }}
              title="Insert interactive checklist item"
              className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-[var(--qp-text-muted)] transition hover:bg-[var(--qp-bg-secondary)] hover:text-[var(--qp-text)] cursor-pointer"
            >
              <CheckSquare className="h-3 w-3" />
              <span>Checklist</span>
            </button>

            {metricsSnapshot && (
              <button
                type="button"
                onClick={() => setAttachSnapshot((v) => !v)}
                title="Toggle attaching current backtest metrics snapshot"
                className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] tabular-nums transition cursor-pointer ${
                  attachSnapshot
                    ? 'bg-emerald-500/10 text-emerald-500'
                    : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text-muted)]'
                }`}
              >
                <span>{attachSnapshot ? `+ ${metricsSnapshot}` : 'No snapshot'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline text-[10px] text-[var(--qp-text-dim)]">
              Ctrl+Enter
            </span>
            <button
              type="submit"
              disabled={!draftNote.trim()}
              className="inline-flex items-center gap-1 rounded-lg bg-[#ff6a00] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#e55f00] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </div>
        </div>
      </form>

      {/* Collapsible Strategy Thesis */}
      <section className="rounded-xl border border-[var(--qp-border)]/70 bg-transparent">
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => setThesisOpen((v) => !v)}
            className="flex items-center gap-2 text-left text-xs font-medium text-[var(--qp-text)] cursor-pointer"
          >
            {thesisOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-[var(--qp-text-muted)]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-[var(--qp-text-muted)]" />
            )}
            <span>Thesis &amp; Failure Criteria</span>
            {thesisChecklist && (
              <span className="rounded-full bg-[var(--qp-surface)] px-2 py-0.5 text-[10px] tabular-nums text-[var(--qp-text-muted)]">
                {thesisChecklist.done}/{thesisChecklist.total}
              </span>
            )}
            {!thesisOpen && !store.hypothesis.trim() && (
              <span className="text-[11px] font-normal text-[var(--qp-text-dim)]">
                — Optional edge &amp; invalidation notes
              </span>
            )}
          </button>

          <div className="flex items-center gap-1">
            {!store.hypothesis.trim() && (
              <button
                type="button"
                onClick={handleInsertThesisTemplate}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-[var(--qp-text-muted)] transition hover:bg-[var(--qp-surface)] hover:text-[var(--qp-text)] cursor-pointer"
              >
                <FileText className="h-3 w-3 text-[#ff6a00]" />
                <span>Use template</span>
              </button>
            )}
            {thesisOpen && store.hypothesis.trim() && (
              <button
                type="button"
                onClick={() => setIsEditingThesis((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-[var(--qp-text-muted)] transition hover:bg-[var(--qp-surface)] hover:text-[var(--qp-text)] cursor-pointer"
              >
                {isEditingThesis ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-500" />
                    <span>Done</span>
                  </>
                ) : (
                  <>
                    <Edit3 className="h-3 w-3" />
                    <span>Edit</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {thesisOpen && (
          <div className="border-t border-[var(--qp-border)]/60 px-3.5 py-3">
            {isEditingThesis || !store.hypothesis.trim() ? (
              <textarea
                value={store.hypothesis}
                onChange={(e) => handleThesisChange(e.target.value)}
                rows={4}
                placeholder="Why should this edge exist? When should it fail? Supports **bold**, `code`, and - [ ] checklists."
                className="w-full rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)]/60 p-2.5 text-[13px] leading-relaxed text-[var(--qp-text)] placeholder-[var(--qp-text-dim)] focus:border-[#ff6a00]/50 focus:outline-none resize-y"
              />
            ) : (
              <MarkdownNoteBody
                content={store.hypothesis}
                onToggleChecklistLine={(lineIdx) =>
                  handleToggleChecklistLine('hypothesis', lineIdx)
                }
              />
            )}
          </div>
        )}
      </section>

      {/* Notes Timeline (filters appear only once notes exist) */}
      {store.notes.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setFilterTag('ALL')}
                className={`rounded-full px-2.5 py-1 text-[11px] transition cursor-pointer ${
                  filterTag === 'ALL'
                    ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-medium ring-1 ring-[var(--qp-border)]'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
              >
                All ({store.notes.length})
              </button>
              {store.notes.some((n) => n.pinned) && (
                <button
                  type="button"
                  onClick={() => setFilterTag('PINNED')}
                  className={`rounded-full px-2.5 py-1 text-[11px] transition cursor-pointer ${
                    filterTag === 'PINNED'
                      ? 'bg-[var(--qp-surface)] text-[#ff6a00] font-medium ring-1 ring-[#ff6a00]/40'
                      : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                  }`}
                >
                  Pinned ({store.notes.filter((n) => n.pinned).length})
                </button>
              )}
              {usedTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setFilterTag(tag)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] transition cursor-pointer ${
                    filterTag === tag
                      ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-medium ring-1 ring-[var(--qp-border)]'
                      : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${TAG_DOT_COLOR[tag]}`} />
                  <span>{SHORT_TAG_LABEL[tag]}</span>
                </button>
              ))}
            </div>

            {store.notes.length > 1 && (
              <div className="relative w-full sm:w-48">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--qp-text-dim)]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search notes..."
                  className="w-full rounded-lg border border-[var(--qp-border)] bg-transparent py-1 pl-8 pr-2.5 text-[11px] text-[var(--qp-text)] placeholder-[var(--qp-text-dim)] focus:border-[#ff6a00]/50 focus:outline-none"
                />
              </div>
            )}
          </div>

          {visibleNotes.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--qp-text-dim)]">
              No notes match the current filter.
            </p>
          ) : (
            <div className="divide-y divide-[var(--qp-border)]/60 rounded-xl border border-[var(--qp-border)]/80 bg-[var(--qp-surface)]/40">
              {visibleNotes.map((note) => {
                const isEditing = editingNoteId === note.id;
                const primaryTag = note.tags[0];
                const dateLabel = new Date(note.createdAt).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                });

                return (
                  <article
                    key={note.id}
                    className={`group p-3.5 space-y-2 transition ${
                      note.pinned ? 'bg-[#ff6a00]/[0.03]' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--qp-text-muted)]">
                        {primaryTag && (
                          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--qp-text)]">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                TAG_DOT_COLOR[primaryTag] || 'bg-[var(--qp-text-dim)]'
                              }`}
                            />
                            <span>{SHORT_TAG_LABEL[primaryTag] || primaryTag}</span>
                          </span>
                        )}
                        {note.pinned && (
                          <span className="inline-flex items-center gap-0.5 text-[#ff6a00]">
                            <Pin className="h-2.5 w-2.5" />
                            <span>Pinned</span>
                          </span>
                        )}
                        {note.metricsSnapshot && (
                          <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] tabular-nums text-emerald-500">
                            {note.metricsSnapshot}
                          </span>
                        )}
                        <span className="text-[var(--qp-text-dim)]">{dateLabel}</span>
                      </div>

                      <div className="flex items-center gap-0.5 opacity-70 transition group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => handleTogglePin(note.id)}
                          title={note.pinned ? 'Unpin' : 'Pin'}
                          aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
                          className={`rounded p-1 transition cursor-pointer ${
                            note.pinned
                              ? 'text-[#ff6a00]'
                              : 'text-[var(--qp-text-muted)] hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)]'
                          }`}
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyText(note.content, note.id)}
                          title="Copy note"
                          aria-label="Copy note"
                          className="rounded p-1 text-[var(--qp-text-muted)] transition hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)] cursor-pointer"
                        >
                          {copiedId === note.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteId(note.id);
                            setEditingNoteText(note.content);
                          }}
                          title="Edit note"
                          aria-label="Edit note"
                          className="rounded p-1 text-[var(--qp-text-muted)] transition hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)] cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteNote(note.id)}
                          title="Delete note"
                          aria-label="Delete note"
                          className="rounded p-1 text-[var(--qp-text-muted)] transition hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="space-y-2 pt-1">
                        <textarea
                          value={editingNoteText}
                          onChange={(e) => setEditingNoteText(e.target.value)}
                          rows={3}
                          className="w-full rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2 text-[13px] text-[var(--qp-text)] focus:border-[#ff6a00]/50 focus:outline-none"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(null);
                              setEditingNoteText('');
                            }}
                            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                            <span>Cancel</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditNote(note.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-[#ff6a00] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#e55f00] cursor-pointer"
                          >
                            <Check className="h-3 w-3" />
                            <span>Save</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <MarkdownNoteBody
                        content={note.content}
                        onToggleChecklistLine={(lineIdx) =>
                          handleToggleChecklistLine(note.id, lineIdx)
                        }
                      />
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default StrategyNotesPanel;
