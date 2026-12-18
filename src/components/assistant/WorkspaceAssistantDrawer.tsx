'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Paperclip,
  Send,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  parseAddClientPrompt,
  parsePortfolioPromptAllocations,
} from '@/lib/assistant/workspace-assistant';

export type AssistantWorkspaceMode = 'portfolio' | 'advisor';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  attachmentName?: string;
  links?: Array<{ label: string; url: string }>;
}

interface WorkspaceAssistantDrawerProps {
  mode: AssistantWorkspaceMode;
  isOpen: boolean;
  onClose: () => void;
  /** Portfolio mode callback: sets/updates target holdings on Portfolio Desk */
  onApplyPortfolioAllocations?: (allocations: Array<{ symbol: string; weight: number }>) => void;
  /** Advisor mode callbacks */
  onAdvisorDataChanged?: () => Promise<void> | void;
  onAdvisorPreview?: () => Promise<any>;
  onAdvisorGenerateHandoffs?: () => Promise<Array<{ client_label?: string; id: string }>>;
}

export function WorkspaceAssistantDrawer({
  mode,
  isOpen,
  onClose,
  onApplyPortfolioAllocations,
  onAdvisorDataChanged,
  onAdvisorPreview,
  onAdvisorGenerateHandoffs,
}: WorkspaceAssistantDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text:
        mode === 'advisor'
          ? 'Drop an encrypted CSV (Excel, Orion, iRebal, MProfit, Kite) or type a command like "Add client Sharma Family on Zerodha with 60% NIFTYBEES, 40% GOLDBEES, cash 100000", "Preview drift", or "Generate consent links". Raw CSVs are parsed deterministically and envelope-encrypted with KMS—never sent to external LLMs.'
          : 'Describe the portfolio you want to construct—for example: "Build 60% NIFTYBEES, 25% GOLDBEES, 15% LIQUIDBEES" or drop a CSV of target weights.',
    },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingCsv, setPendingCsv] = useState<{ name: string; text: string } | null>(null);
  const [pendingImage, setPendingImage] = useState<{ name: string; dataUrl: string } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const appendMessage = (msg: Omit<ChatMessage, 'id'>) => {
    setMessages((prev) => [...prev, { ...msg, id: `${Date.now()}-${Math.random()}` }]);
  };

  const handleFile = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
      const text = await file.text();
      setPendingCsv({ name: file.name, text });
      setPendingImage(null);
      return;
    }
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        setPendingImage({ name: file.name, dataUrl: String(reader.result || '') });
        setPendingCsv(null);
      };
      reader.readAsDataURL(file);
      return;
    }
    toast.error('Please attach a .csv, .tsv, .txt, or image file.');
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed && !pendingCsv && !pendingImage) return;

    const userText = trimmed || (pendingCsv ? `Import ${pendingCsv.name}` : `Analyze ${pendingImage?.name}`);
    appendMessage({
      role: 'user',
      text: userText,
      attachmentName: pendingCsv?.name || pendingImage?.name,
    });

    const csvPayload = pendingCsv;
    const imgPayload = pendingImage;
    setInput('');
    setPendingCsv(null);
    setPendingImage(null);
    setBusy(true);

    try {
      if (mode === 'portfolio') {
        if (csvPayload) {
          // Parse symbol + weight rows deterministically from CSV
          const lines = csvPayload.text.split(/\r?\n/).filter((l) => l.trim());
          const allocs: Array<{ symbol: string; weight: number }> = [];
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',').map((c) => c.trim());
            const sym = cols.find((c) => /^[A-Za-z][A-Za-z0-9._-]{0,15}$/.test(c));
            const num = cols.map((c) => Number(c.replace('%', ''))).find((n) => Number.isFinite(n) && n > 0 && n <= 100);
            if (sym && num) allocs.push({ symbol: sym.toUpperCase().replace(/\.(NS|BO)$/i, ''), weight: num });
          }
          if (allocs.length > 0 && onApplyPortfolioAllocations) {
            onApplyPortfolioAllocations(allocs);
            appendMessage({
              role: 'assistant',
              text: `Applied ${allocs.length} instruments from ${csvPayload.name} to your Portfolio Desk basket.`,
            });
          } else {
            appendMessage({
              role: 'assistant',
              text: `Could not find symbol and weight columns in ${csvPayload.name}. Try "Build 60% NIFTYBEES, 40% GOLDBEES".`,
            });
          }
          return;
        }

        const allocs = parsePortfolioPromptAllocations(userText);
        if (allocs.length > 0 && onApplyPortfolioAllocations) {
          onApplyPortfolioAllocations(allocs);
          appendMessage({
            role: 'assistant',
            text: `Updated your Portfolio Desk basket: ${allocs.map((a) => `${a.symbol} (${a.weight}%)`).join(', ')}.`,
          });
        } else {
          appendMessage({
            role: 'assistant',
            text: 'Specify weights and symbols—for example: "Build 50% NIFTYBEES, 30% GOLDBEES, 20% LIQUIDBEES" or "60% SPY, 40% TLT".',
          });
        }
        return;
      }

      // ── ADVISOR MODE (Zero-LLM PII: deterministic local/encrypted API calls) ──
      if (csvPayload) {
        const res = await fetch('/api/advisor/clients', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            csv_text: csvPayload.text,
            source_format: 'EXCEL_CSV',
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          appendMessage({ role: 'assistant', text: data.error || 'CSV import failed.' });
          return;
        }
        await onAdvisorDataChanged?.();
        const names = (data.clients || []).map((c: any) => c.client_label).join(', ');
        appendMessage({
          role: 'assistant',
          text: `Imported and KMS-encrypted ${(data.clients || []).length} client portfolio(s) from ${csvPayload.name}: ${names}.`,
        });
        return;
      }

      if (imgPayload) {
        appendMessage({
          role: 'assistant',
          text: 'For client privacy (DPDP / SEC Reg S-P), raw client images are not sent to external vision LLMs. Please export your portfolio as CSV/Excel and drop it here for encrypted deterministic import.',
        });
        return;
      }

      const lower = userText.toLowerCase();

      // Firm setup command
      if (lower.includes('firm') && (lower.includes('set') || lower.includes('attest'))) {
        const firmMatch = userText.match(/firm\s*(?:name)?\s*(?:to|is|=|:)\s*([^,;\n]+)/i);
        const regMatch = userText.match(/(?:sebi|sec|crd|reg(?:istration)?)\s*(?:no\.?|number|#|:)?\s*([A-Za-z0-9-]{4,24})/i);
        const firm_name = firmMatch?.[1]?.trim() || 'Advisor Practice';
        const res = await fetch('/api/advisor/profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            firm_name,
            registration_number: regMatch?.[1]?.trim() || '',
            jurisdiction: 'BOTH',
            accept_software_attestation: true,
          }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          await onAdvisorDataChanged?.();
          appendMessage({
            role: 'assistant',
            text: `Saved firm profile "${firm_name}" and recorded your B2B software-only attestation.`,
          });
        } else {
          appendMessage({ role: 'assistant', text: data.error || 'Could not save firm profile.' });
        }
        return;
      }

      // Preview drift command
      if (lower.includes('preview') || lower.includes('drift')) {
        const previews = await onAdvisorPreview?.();
        const count = Array.isArray(previews) ? previews.length : 0;
        appendMessage({
          role: 'assistant',
          text: `Calculated whole-share drift across ${count} active client portfolio(s). Click any client row to inspect the exact orders.`,
        });
        return;
      }

      // Generate consent links / handoffs
      if (lower.includes('consent') || lower.includes('handoff') || lower.includes('rebalance')) {
        const handoffs = await onAdvisorGenerateHandoffs?.();
        if (handoffs && handoffs.length > 0) {
          appendMessage({
            role: 'assistant',
            text: `Generated ${handoffs.length} hash-locked rebalance handoff(s):`,
            links: handoffs.map((h) => ({
              label: `${h.client_label || 'Client'} Consent Link`,
              url: `${window.location.origin}/advisor-consent/${h.id}`,
            })),
          });
        } else {
          appendMessage({
            role: 'assistant',
            text: 'No executable rebalance legs found across active clients. Ensure clients have target weights and priced holdings.',
          });
        }
        return;
      }

      // Add client command
      const parsedClient = parseAddClientPrompt(userText);
      if (parsedClient) {
        if (parsedClient.allocations.length === 0) {
          appendMessage({
            role: 'assistant',
            text: 'Please include target weights, e.g. "Add client Rahul on Zerodha with 60% NIFTYBEES, 40% GOLDBEES, cash 100000".',
          });
          return;
        }
        const res = await fetch('/api/advisor/clients', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_label: parsedClient.client_label,
            market: parsedClient.market,
            broker: parsedClient.broker,
            strategy_name: `${parsedClient.client_label} Model`,
            cash_available: parsedClient.cash_available,
            target_allocations: parsedClient.allocations.map((a) => ({
              symbol: a.symbol,
              exchange: parsedClient.market === 'IN' ? 'NSE' : 'US',
              targetWeightPct: a.weight,
            })),
          }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          await onAdvisorDataChanged?.();
          appendMessage({
            role: 'assistant',
            text: `Added & KMS-encrypted client "${parsedClient.client_label}" (${parsedClient.market} · ${parsedClient.broker}).`,
          });
        } else {
          appendMessage({ role: 'assistant', text: data.error || 'Could not add client.' });
        }
        return;
      }

      appendMessage({
        role: 'assistant',
        text: 'Try: "Add client Sharma Family on Zerodha with 60% NIFTYBEES, 40% GOLDBEES, cash 100000", drop a CSV file, "Preview drift", or "Generate consent links".',
      });
    } finally {
      setBusy(false);
    }
  };

  if (!isOpen) return null;

  return (
    <aside
      aria-label="Workspace Assistant"
      className="fixed inset-y-0 right-0 z-[90] w-full sm:w-[400px] bg-[var(--qp-surface)] border-l border-[var(--qp-border)] flex flex-col shadow-2xl"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) void handleFile(file);
      }}
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-[var(--qp-border)] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[var(--qp-accent)]" />
          <span className="text-xs font-semibold text-[var(--qp-text)]">
            {mode === 'advisor' ? 'Advisor Assistant' : 'Portfolio Assistant'}
          </span>
          {mode === 'advisor' && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] text-[10px] font-mono text-[var(--qp-text-muted)]">
              <Lock className="w-2.5 h-2.5" /> KMS Encrypted
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]"
          aria-label="Close Assistant"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Messages */}
      <div className={`flex-1 overflow-y-auto p-4 space-y-3 ${isDragging ? 'bg-[var(--qp-bg)]/80 ring-1 ring-inset ring-[var(--qp-accent)]' : ''}`}>
        {messages.map((m) => (
          <div
            key={m.id}
            className={`rounded-lg p-3 text-xs leading-relaxed ${
              m.role === 'user'
                ? 'ml-8 bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text)]'
                : 'mr-4 bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]'
            }`}
          >
            {m.attachmentName && (
              <div className="mb-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--qp-border)] text-[10px] font-mono text-[var(--qp-text)]">
                <FileSpreadsheet className="w-3 h-3" />
                {m.attachmentName}
              </div>
            )}
            <p className="whitespace-pre-wrap">{m.text}</p>
            {m.links && m.links.length > 0 && (
              <div className="mt-2 space-y-1">
                {m.links.map((l) => (
                  <button
                    key={l.url}
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(l.url);
                      toast.success('Consent link copied.');
                    }}
                    className="block w-full text-left px-2.5 py-1.5 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] text-[11px] font-mono text-[var(--qp-text)] hover:border-[var(--qp-border-hover)]"
                  >
                    Copy: {l.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Pending attachment pill */}
      {(pendingCsv || pendingImage) && (
        <div className="px-4 py-2 border-t border-[var(--qp-border)] flex items-center justify-between text-xs bg-[var(--qp-bg)]">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--qp-text)] truncate">
            {pendingCsv ? <FileSpreadsheet className="w-3.5 h-3.5" /> : <ImageIcon className="w-3.5 h-3.5" />}
            {pendingCsv?.name || pendingImage?.name}
          </span>
          <button
            type="button"
            onClick={() => {
              setPendingCsv(null);
              setPendingImage(null);
            }}
            className="text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Input */}
      <form onSubmit={handleSend} className="p-3 border-t border-[var(--qp-border)] bg-[var(--qp-bg)] flex items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.tsv,.txt,image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="p-2 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]"
          title="Attach CSV or Image"
        >
          <Paperclip className="w-3.5 h-3.5" />
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={mode === 'advisor' ? 'Drop CSV or ask Advisor Assistant...' : 'Describe portfolio weights...'}
          className="flex-1 px-3 py-2 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)] outline-none"
        />
        <button
          type="submit"
          disabled={busy}
          className="p-2 rounded-lg bg-[var(--qp-accent)] text-white hover:opacity-90 disabled:opacity-50"
          aria-label="Send"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </aside>
  );
}
