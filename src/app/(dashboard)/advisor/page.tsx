'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Lock,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { WorkspaceAssistantDrawer } from '@/components/assistant/WorkspaceAssistantDrawer';

interface ClientRow {
  id: string;
  client_label: string;
  client_email?: string | null;
  market: 'US' | 'IN';
  broker: string;
  broker_account_id?: string | null;
  strategy_name: string;
  execution_mode: 'US_ADVISOR_DISPATCH' | 'IN_CLIENT_CONSENT_HANDOFF';
  source_format: string;
  cash_available: number;
  is_encrypted?: boolean;
  rebalance_policy?: {
    frequency?: string;
    driftThresholdPct?: number;
    targetAllocations?: Array<{ symbol: string; exchange: string; targetWeightPct: number }>;
  };
}

interface PreviewRow {
  clientId: string;
  clientLabel: string;
  market: 'US' | 'IN';
  broker: string;
  totalPortfolioValue: number;
  cashAvailable: number;
  maxAbsDriftPct: number;
  needsRebalance: boolean;
  twoStageRequired: boolean;
  missingPriceSymbols: string[];
  legs: Array<{
    symbol: string;
    exchange: string;
    side: 'BUY' | 'SELL';
    quantity: number;
    price: number;
    estimatedValue: number;
    currentWeightPct: number;
    targetWeightPct: number;
    driftPct: number;
  }>;
  planHash: string;
}

interface HandoffRow {
  id: string;
  client_id: string;
  market: 'US' | 'IN';
  broker: string;
  plan_hash: string;
  status: string;
  client_approved_at?: string | null;
  expires_at: string;
  created_at: string;
}

export default function AdvisorDeskPage() {
  const [loading, setLoading] = useState(true);
  const [tier, setTier] = useState('starter');
  const [slotLimit, setSlotLimit] = useState(1);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [handoffs, setHandoffs] = useState<HandoffRow[]>([]);
  const [previews, setPreviews] = useState<Record<string, PreviewRow>>({});
  const [expandedClientId, setExpandedClientId] = useState<string | null>(null);
  const [firmName, setFirmName] = useState<string | null>(null);
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const [runningRebalance, setRunningRebalance] = useState(false);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/advisor/clients', { cache: 'no-store' });
      const data = await res.json();
      if (data.success) {
        setTier(data.tier || 'starter');
        setSlotLimit(data.slotLimit || 1);
        const list = data.clients || [];
        setClients(list);
        setHandoffs(data.handoffs || []);
        setFirmName(data.profile?.firm_name || null);
        if (list.length === 0 && typeof window !== 'undefined' && window.innerWidth >= 1024) {
          setIsAssistantOpen(true);
        }
      }
    } catch {
      toast.error('Failed to load Advisor Desk.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleDeleteClient = async (id: string) => {
    const res = await fetch(`/api/advisor/clients?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      toast.success('Client removed.');
      await loadWorkspace();
    } else {
      toast.error('Could not remove client.');
    }
  };

  const runRebalance = async (action: 'preview' | 'create_handoffs') => {
    if (clients.length === 0) return [];
    setRunningRebalance(true);
    try {
      const res = await fetch('/api/advisor/rebalance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || 'Rebalance calculation failed.');
        return [];
      }
      const map: Record<string, PreviewRow> = {};
      for (const p of data.previews || []) {
        map[p.clientId] = p;
      }
      setPreviews(map);
      if (action === 'create_handoffs') {
        toast.success(`Generated ${(data.handoffs || []).length} rebalance handoff(s).`);
        await loadWorkspace();
        return data.handoffs || [];
      }
      const firstWithLegs = (data.previews || []).find((p: PreviewRow) => p.legs.length > 0);
      if (firstWithLegs) setExpandedClientId(firstWithLegs.clientId);
      return data.previews || [];
    } finally {
      setRunningRebalance(false);
    }
  };

  const copyConsentLink = (handoffId: string) => {
    const url = `${window.location.origin}/advisor-consent/${handoffId}`;
    void navigator.clipboard.writeText(url);
    toast.success('Client consent link copied.');
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 font-sans">
      {/* ── COMPACT TOP BAR (Matches Strategy Studio & Portfolio Desk) ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--qp-border)] mb-5">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <h1 className="text-sm font-semibold text-[var(--qp-text)] tracking-tight whitespace-nowrap">
            Advisor Desk
          </h1>
          <span className="inline-flex items-center px-2 py-0.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[11px] font-mono text-[var(--qp-text-muted)]">
            {clients.length} / {slotLimit} clients · {tier.toUpperCase()}
          </span>
          {firmName && (
            <span className="inline-flex items-center px-2 py-0.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[11px] text-[var(--qp-text-muted)]">
              {firmName}
            </span>
          )}
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[11px] font-mono text-[var(--qp-text-muted)]">
            <Lock className="w-3 h-3" /> KMS Encrypted
          </span>
          {slotLimit === 1 && (
            <Link
              href="/billing"
              className="inline-flex items-center px-2 py-0.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[11px] text-[var(--qp-text)] hover:border-[var(--qp-border-hover)] transition-colors"
            >
              Upgrade for 10+ clients
            </Link>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={runningRebalance || clients.length === 0}
            onClick={() => void runRebalance('preview')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] text-xs font-medium text-[var(--qp-text)] hover:border-[var(--qp-border-hover)] disabled:opacity-40 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${runningRebalance ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Preview Drift</span>
          </button>

          <button
            type="button"
            disabled={runningRebalance || clients.length === 0}
            onClick={() => void runRebalance('create_handoffs')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] text-xs font-medium text-[var(--qp-text)] hover:border-[var(--qp-border-hover)] disabled:opacity-40 transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Generate Handoffs</span>
          </button>

          <a
            href="/api/advisor/audit-export"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-[var(--qp-border-hover)] transition-colors"
            title="Download SEBI / SEC Client Consent Audit CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Audit CSV</span>
          </a>

          <button
            type="button"
            onClick={() => setIsAssistantOpen((open) => !open)}
            className={`hidden lg:flex px-3 py-1.5 rounded border text-xs font-medium transition-colors cursor-pointer items-center gap-1.5 shrink-0 ${
              isAssistantOpen
                ? 'bg-[var(--qp-accent)] text-white border-[var(--qp-accent)]'
                : 'bg-[var(--qp-accent)] text-white border-[var(--qp-accent)] hover:opacity-90'
            }`}
            title="Open Advisor Assistant"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Advisor Assistant</span>
          </button>
        </div>
      </div>

      {/* ── SINGLE CLEAN CLIENT ROSTER ── */}
      <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] overflow-hidden">
        {/* Mobile Client Cards (< md) — zero horizontal clipping */}
        <div className="md:hidden divide-y divide-[var(--qp-border)]">
          {loading ? (
            <div className="px-4 py-10 text-center text-xs text-[var(--qp-text-dim)]">
              Loading client roster...
            </div>
          ) : clients.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-sm font-medium text-[var(--qp-text)] mb-1">
                Drop a CSV or ask the Advisor Assistant to add your first client
              </p>
              <p className="text-xs text-[var(--qp-text-muted)]">
                Supports Excel, Orion, iRebal, MProfit, and Kite exports. Client PII &amp; holdings are envelope-encrypted with KMS.
              </p>
            </div>
          ) : (
            clients.map((c) => {
              const preview = previews[c.id];
              const latestHandoff = handoffs.find((h) => h.client_id === c.id);
              const isExpanded = expandedClientId === c.id;
              return (
                <div key={c.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-[var(--qp-text)] truncate">
                          {c.client_label}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] font-mono text-[10px] text-[var(--qp-text)]">
                          {c.market} · {c.broker}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--qp-text-dim)] font-mono truncate mt-0.5">
                        {c.broker_account_id || c.client_email || c.source_format}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteClient(c.id)}
                      className="p-2 -mr-1 text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition-colors shrink-0"
                      aria-label={`Remove ${c.client_label}`}
                    >
                      <ChevronRight className="w-4 h-4 hidden" />
                      <span className="text-xs">×</span>
                    </button>
                  </div>

                  <div className="rounded-lg bg-[var(--qp-bg)] border border-[var(--qp-border)] px-3 py-2">
                    <div className="text-xs font-medium text-[var(--qp-text)]">
                      {c.strategy_name}
                    </div>
                    <div className="text-[11px] text-[var(--qp-text-dim)] mt-0.5">
                      {(c.rebalance_policy?.targetAllocations || [])
                        .map((a) => `${a.symbol} ${a.targetWeightPct}%`)
                        .join(', ') || 'No target weights'}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="px-2 py-0.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] text-[11px] text-[var(--qp-text-muted)]">
                      {c.market === 'IN' ? 'Client Consent' : 'RIA LPOA'}
                    </span>

                    {preview ? (
                      <button
                        type="button"
                        onClick={() => setExpandedClientId(isExpanded ? null : c.id)}
                        className="text-xs font-mono text-[var(--qp-text)] underline underline-offset-2"
                      >
                        Drift {preview.maxAbsDriftPct}% ({preview.legs.length} legs)
                      </button>
                    ) : latestHandoff ? (
                      <div className="flex items-center gap-2.5 text-xs">
                        <span className="font-mono text-[11px] text-[var(--qp-text-muted)]">
                          {latestHandoff.status.replace(/_/g, ' ')}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyConsentLink(latestHandoff.id)}
                          className="inline-flex items-center gap-1 font-medium text-[var(--qp-text)]"
                        >
                          <Copy className="w-3.5 h-3.5" /> Link
                        </button>
                        <Link
                          href={`/advisor-consent/${latestHandoff.id}`}
                          target="_blank"
                          className="text-[var(--qp-text-dim)] hover:text-[var(--qp-text)]"
                          aria-label="Open consent link"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    ) : (
                      <span className="text-[11px] text-[var(--qp-text-dim)]">Run Preview Drift</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table (>= md) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--qp-border)] text-[var(--qp-text-dim)] uppercase font-mono text-[11px]">
              <tr>
                <th className="px-4 py-2.5">Client</th>
                <th className="px-4 py-2.5">Market &amp; Broker</th>
                <th className="px-4 py-2.5">Strategy &amp; Targets</th>
                <th className="px-4 py-2.5">Workflow</th>
                <th className="px-4 py-2.5">Drift / Handoff</th>
                <th className="px-4 py-2.5 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--qp-border)]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-[var(--qp-text-dim)]">
                    Loading client roster...
                  </td>
                </tr>
              ) : clients.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <p className="text-sm font-medium text-[var(--qp-text)] mb-1">
                      Drop a CSV or ask the Advisor Assistant to add your first client
                    </p>
                    <p className="text-xs text-[var(--qp-text-muted)]">
                      Supports Excel, Orion, iRebal, MProfit, and Kite exports. Client PII &amp; holdings are envelope-encrypted with KMS.
                    </p>
                  </td>
                </tr>
              ) : (
                clients.map((c) => {
                  const preview = previews[c.id];
                  const latestHandoff = handoffs.find((h) => h.client_id === c.id);
                  const isExpanded = expandedClientId === c.id;
                  return (
                    <React.Fragment key={c.id}>
                      <tr className="hover:bg-[var(--qp-bg)]/50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            {preview && (
                              <button
                                type="button"
                                onClick={() => setExpandedClientId(isExpanded ? null : c.id)}
                                className="text-[var(--qp-text-dim)] hover:text-[var(--qp-text)]"
                              >
                                {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                              </button>
                            )}
                            <div>
                              <div className="font-medium text-[var(--qp-text)]">{c.client_label}</div>
                              <div className="text-[11px] text-[var(--qp-text-dim)] font-mono">
                                {c.broker_account_id || c.client_email || c.source_format}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[var(--qp-text-muted)]">
                          <span className="px-1.5 py-0.5 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] font-mono text-[10px] mr-1.5 text-[var(--qp-text)]">
                            {c.market}
                          </span>
                          <span>{c.broker}</span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[var(--qp-text)]">{c.strategy_name}</div>
                          <div className="text-[11px] text-[var(--qp-text-dim)]">
                            {(c.rebalance_policy?.targetAllocations || [])
                              .map((a) => `${a.symbol} ${a.targetWeightPct}%`)
                              .join(' · ') || 'No target weights'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded border border-[var(--qp-border)] text-[11px] font-mono text-[var(--qp-text-muted)]">
                            {c.market === 'IN' ? 'Client Consent' : 'RIA LPOA'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {preview ? (
                            <button
                              type="button"
                              onClick={() => setExpandedClientId(isExpanded ? null : c.id)}
                              className="text-left font-mono text-[11px] text-[var(--qp-text)] hover:underline"
                            >
                              Drift {preview.maxAbsDriftPct}% · {preview.legs.length} leg(s)
                            </button>
                          ) : latestHandoff ? (
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-mono text-[var(--qp-text-muted)]">
                                {latestHandoff.status.replace(/_/g, ' ')}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyConsentLink(latestHandoff.id)}
                                className="inline-flex items-center gap-1 text-[var(--qp-text)] hover:underline"
                              >
                                <Copy className="w-3 h-3" /> Link
                              </button>
                              <Link
                                href={`/advisor-consent/${latestHandoff.id}`}
                                target="_blank"
                                className="text-[var(--qp-text-dim)] hover:text-[var(--qp-text)]"
                              >
                                <ExternalLink className="w-3 h-3" />
                              </Link>
                            </div>
                          ) : (
                            <span className="text-[var(--qp-text-dim)]">Run Preview Drift</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteClient(c.id)}
                            className="p-1.5 text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition-colors"
                            title="Remove client"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>

                      {isExpanded && preview && (
                        <tr className="bg-[var(--qp-bg)]/60">
                          <td colSpan={6} className="px-6 py-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-[11px] font-mono text-[var(--qp-text-muted)]">
                              <span>
                                Portfolio Value: {preview.totalPortfolioValue.toLocaleString()} · Cash: {preview.cashAvailable.toLocaleString()}
                                {preview.twoStageRequired ? ' · SEBI 80/20 Two-Stage Required' : ''}
                              </span>
                              {preview.missingPriceSymbols.length > 0 && (
                                <span>Missing prices: {preview.missingPriceSymbols.join(', ')}</span>
                              )}
                            </div>
                            {preview.legs.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {preview.legs.map((leg, i) => (
                                  <div
                                    key={`${leg.symbol}-${i}`}
                                    className="px-3 py-2 rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] flex items-center justify-between text-xs font-mono"
                                  >
                                    <div>
                                      <span className="font-semibold text-[var(--qp-text)]">{leg.side}</span>{' '}
                                      <span className="text-[var(--qp-text)]">{leg.quantity} {leg.symbol}</span>
                                    </div>
                                    <div className="text-[var(--qp-text-muted)]">
                                      @{leg.price} ({leg.currentWeightPct}% → {leg.targetWeightPct}%)
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-xs text-[var(--qp-text-dim)]">No whole-share rebalance orders needed at current drift.</div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── ASSISTANT DRAWER (Handles CSV Import, Client Creation, Firm Setup, Drift & Consent Links) ── */}
      <WorkspaceAssistantDrawer
        mode="advisor"
        isOpen={isAssistantOpen}
        onClose={() => setIsAssistantOpen(false)}
        onAdvisorDataChanged={loadWorkspace}
        onAdvisorPreview={() => runRebalance('preview')}
        onAdvisorGenerateHandoffs={() => runRebalance('create_handoffs')}
      />
    </div>
  );
}
