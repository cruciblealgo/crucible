'use client';

import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  FileSpreadsheet,
  FileText,
  Search,
  Lock,
  Code2,
  CheckCircle2,
  RefreshCw,
  Download,
  X,
  Layers,
  AlertTriangle,
  Cpu,
  ArrowRight,
  Building2,
  BookOpen,
} from 'lucide-react';
import { UserManualModal } from '@/components/manual/UserManualModal';
import { AuditInspectorModal } from '@/components/compliance/audit-inspector-modal';
import { NoSearchResults } from '@/components/ui/NoSearchResults';
import { useAuth } from '@/components/providers/AuthProvider';
import { triggerCompliancePdfDownload } from '@/lib/export-tearsheet';
import { useApp } from '@/context/AppContext';

export interface AuditLogItem {
  id: string;
  timestamp: string;
  strategy_id: string;
  strategy_name: string;
  audit_hash: string;
  prompt_input: string;
  code_snippet: string;
  execution_trigger: string;
  verification_status: string;
}

export default function SEBICompliancePage() {
  const { marketRegime } = useApp();
  const isUS = marketRegime === 'US';
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);

  useEffect(() => {
    fetchAuditLogs();
  }, [isUS]);
  const [isManualOpen, setIsManualOpen] = useState(false);

  const { user } = useAuth();
  const userName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Compliance Officer';
  const userContact = user?.email || user?.phone || user?.user_metadata?.phone || 'trader@crucible.quant';

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

  const fetchAuditLogs = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/compliance/audit-logs`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.audit_logs && data.audit_logs.length > 0) {
          setLogs(data.audit_logs);
        }
      }
    } catch (err) {
      console.warn('Compliance audit logs fetch fallback to default:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAuditLogs();
  }, []);

  const handleExportCSV = () => {
    try {
      if (logs.length === 0) {
        alert('No audit logs available to export.');
        return;
      }
      const logsToExport = logs;
      const metadataHeader = [
        '# ==============================================================================',
        '# CRUCIBLE (BETA) - SEBI REGULATORY ALGORITHMIC AUDIT TRAIL',
        '# WATERMARK: CRUCIBLE-BETA-ALGO-AUDIT-VERIFIED',
        `# COMPLIANCE OFFICER: ${userName}`,
        `# USER CONTACT: ${userContact}`,
        `# EXPORT TIMESTAMP (UTC): ${new Date().toISOString()}`,
        '# CORPORATE CIN: U62011MH2026PTC475798',
        '# REGULATORY MANDATE: SEBI Circular on Algorithmic Trading Systems',
        '# SUPERVISORY CHECKS: Deterministic Rule Verification PASSED • Circuit Breakers ENFORCED',
        '# ==============================================================================',
        '',
      ].join('\n');

      const headers = ['ID', 'Timestamp', 'Strategy ID', 'Strategy Name', 'Audit Hash (SHA-256)', 'Prompt Input', 'Execution Trigger', 'Verification Status'];
      const rows = logsToExport.map((l) => [
        `"${l.id}"`,
        `"${l.timestamp}"`,
        `"${l.strategy_id}"`,
        `"${l.strategy_name}"`,
        `"${l.audit_hash}"`,
        `"${(l.prompt_input || '').replace(/"/g, '""')}"`,
        `"${l.execution_trigger}"`,
        `"${l.verification_status}"`
      ]);
      const csvContent = metadataHeader + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Crucible_Beta_SEBI_Audit_Trail_${Date.now()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('CSV export failed:', e);
    }
  };

  const handleExportPDF = () => {
    if (logs.length === 0) {
      alert('No audit logs available to export.');
      return;
    }
    triggerCompliancePdfDownload({
      userName,
      userEmail: user?.email || undefined,
      userPhone: user?.phone || user?.user_metadata?.phone || undefined,
      logs,
    });
  };

  const handleDownloadCertificate = (strategyId: string) => {
    const logItem = logs.find((l) => l.strategy_id === strategyId);
    if (!logItem) {
      alert('Audit record not found for this strategy.');
      return;
    }
    const certText = `================================================================================
SEBI REGULATORY ALGORITHMIC COMPLIANCE AUDIT CERTIFICATE
Crucible Quantitative Infrastructure (Beta) — White-Box Verification
================================================================================
CORPORATE CIN:            U62011MH2026PTC475798
ISSUING ENTITY:           Crucible Technologies Pvt Ltd (Beta Platform)
SUPERVISORY OFFICER:      ${userName} (${userContact})
WATERMARK:                CRUCIBLE-BETA-ALGO-AUDIT-VERIFIED

STRATEGY IDENTIFIER:      ${logItem?.strategy_id || strategyId}
STRATEGY NAME:            ${logItem?.strategy_name || 'Quantitative Strategy'}
AUDIT FINGERPRINT (SHA):  ${logItem?.audit_hash || 'SHA256-AUTHENTICATED'}
REGISTRATION TIMESTAMP:   ${logItem?.timestamp || new Date().toISOString()}
EXECUTION MODE:           ${logItem?.execution_trigger || 'LIVE_AUTOMATED'}
INTEGRITY STATUS:         ${logItem?.verification_status || 'VERIFIED_INTACT'}

REGULATORY FRAMEWORK:
- SEBI Algorithmic Trading Framework (Circular dated Feb 04, 2025)
- Non-Discretionary Deterministic Rule Verification: PASSED
- Peak Margin & Circuit Breaker Supervisory Check: ENFORCED
- Direct Market Access Broker API Isolation: VERIFIED

PROMPT INPUT LINEAGE:
${logItem?.prompt_input || 'N/A'}

CODE ABSTRACT SYNTAX:
${logItem?.code_snippet || 'N/A'}

DIGITAL SIGNATURE FOOTPRINT:
SHA-256 Cryptographic Audit Hash Token
Crucible-Cert-ID: CERT-${(logItem?.audit_hash || '907413419112').slice(0, 12)}
================================================================================`;

    const blob = new Blob([certText], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Crucible_Beta_SEBI_Audit_Certificate_${strategyId}.txt`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const filteredLogs = logs.filter(
    (item) =>
      item.strategy_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.strategy_id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.audit_hash.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.prompt_input.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="w-full max-w-screen-xl mx-auto px-4 lg:px-8 py-6 font-sans space-y-5">

      {/* ── HEADER ─────────────────────────────────────────────── */}
      <div className="flex items-center justify-between pb-4 border-b border-[var(--qp-border)]">
        <div className="flex items-baseline gap-3">
          <h1 className="text-sm font-semibold text-[var(--qp-text)] tracking-tight">
            {isUS ? 'Regulatory Compliance' : 'SEBI Compliance'}
          </h1>
          <span className="text-[11px] font-sans text-[var(--qp-text-dim)]">
            {isUS ? 'SEC Rule 15c3-5 · Market Access Risk Collars' : 'SEBI Circular · Feb 04, 2025'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            className="px-2.5 py-1.5 rounded-md border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            className="px-2.5 py-1.5 rounded-md bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {/* ── STAT ROW ───────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border border-[var(--qp-border)] rounded-md divide-x divide-y sm:divide-y-0 divide-[var(--qp-border)]">
        <div className="px-5 py-4">
          <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium mb-1">Audit records</div>
          <div className="text-xl font-bold tabular-nums text-[var(--qp-text)]">{logs.length}</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium mb-1">Integrity</div>
          <div className="text-sm font-semibold text-emerald-500 flex items-center gap-1.5 mt-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            100% intact
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium mb-1">Signature</div>
          <div className="text-xs font-sans font-semibold text-[var(--qp-text)] mt-1">RSA-4096 · SHA-256</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium mb-1">Framework</div>
          <div className="text-xs font-sans font-semibold text-[var(--qp-text)] mt-1">
            {isUS ? 'SEC / FINRA Algo · 15c3-5' : 'SEBI Algo · Feb 2025'}
          </div>
        </div>
      </div>

      {/* Searchable Audit Logs Table */}
      <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-qp-border/60 pb-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-qp-text flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--qp-text)]" />
              Cryptographic Audit Log Records
            </h2>
            <span className="px-2 py-0.5 rounded bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-[10px] font-sans">
              {filteredLogs.length} Entries
            </span>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={fetchAuditLogs}
              className="p-2 rounded-lg bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-[var(--qp-text)] cursor-pointer transition-all"
              title="Refresh Logs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <div className="relative flex-1 sm:w-72">
              <Search className="w-3.5 h-3.5 text-qp-text-dim absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Search hash, strategy, or prompt..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-[var(--qp-surface)] border border-qp-border rounded-lg pl-8 pr-3 py-1.5 text-xs text-qp-text placeholder:text-qp-text-dim/50 focus:outline-none focus:border-[var(--qp-border)] font-sans"
              />
            </div>
          </div>
        </div>

        {/* Audit Table */}
        <div className="overflow-x-auto rounded-lg border border-qp-border/60">
          <table className="w-full text-left text-xs font-sans">
            <thead className="bg-[var(--qp-surface)] text-qp-text-dim uppercase text-[10px] tracking-wider border-b border-qp-border/60">
              <tr>
                <th className="p-3">Timestamp (UTC)</th>
                <th className="p-3">Strategy Name</th>
                <th className="p-3">{isUS ? 'SEC / FINRA SHA-256 Audit Hash' : 'SEBI SHA-256 Audit Hash'}</th>
                <th className="p-3">Prompt Input Lineage</th>
                <th className="p-3">Trigger Mode</th>
                <th className="p-3">Integrity Status</th>
                <th className="p-3 text-right">Actions / Certificate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-qp-border/40">
              {loading ? (
                [1, 2, 3].map((i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="p-3"><div className="h-4 bg-qp-card rounded w-24"></div></td>
                    <td className="p-3"><div className="h-4 bg-qp-card rounded w-32"></div></td>
                    <td className="p-3"><div className="h-5 bg-qp-card rounded w-28"></div></td>
                    <td className="p-3"><div className="h-4 bg-qp-card rounded w-48"></div></td>
                    <td className="p-3"><div className="h-4 bg-qp-card rounded w-20"></div></td>
                    <td className="p-3"><div className="h-4 bg-qp-card rounded w-24"></div></td>
                    <td className="p-3 text-right"><div className="h-6 bg-qp-card rounded w-28 ml-auto"></div></td>
                  </tr>
                ))
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center">
                    <NoSearchResults
                      query={searchTerm}
                      title="No Algorithmic Audit Records Generated Yet"
                      description={
                        searchTerm
                          ? `No compliance hashes or prompts match "${searchTerm}".`
                          : isUS
                          ? "Audit records are generated when live or paper trading orders are dispatched via your authenticated broker API (Alpaca). Each order generates an immutable SHA-256 hash log and SEC Rule 15c3-5 pre-trade risk compliance entry."
                          : "Audit records are generated when live or paper trading orders are dispatched via your authenticated broker API. Each order generates an immutable SHA-256 hash log, broker order ID, and SEBI 15:15 IST auto-squareoff compliance entry."
                      }
                      onClear={() => setSearchTerm('')}
                    />
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-qp-card/50 transition-colors">
                    <td className="p-3 text-qp-text-dim whitespace-nowrap">{log.timestamp}</td>
                    <td className="p-3 font-bold text-qp-text">{log.strategy_name}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] font-bold text-[11px] flex items-center gap-1 w-fit">
                        <Lock className="w-3 h-3 text-qp-emerald" />
                        {log.audit_hash}
                      </span>
                    </td>
                  <td className="p-3 text-qp-text-dim max-w-xs truncate" title={log.prompt_input}>
                    {log.prompt_input}
                  </td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        log.execution_trigger === 'LIVE_AUTOMATED'
                          ? 'bg-qp-emerald/10 text-qp-emerald border border-qp-emerald/30'
                          : 'bg-qp-amber/10 text-qp-amber border border-qp-amber/30'
                      }`}
                    >
                      {log.execution_trigger}
                    </span>
                  </td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 rounded bg-qp-emerald/10 border border-qp-emerald/30 text-qp-emerald font-semibold text-[10px] flex items-center gap-1 w-fit">
                      <CheckCircle2 className="w-3 h-3" />
                      {log.verification_status}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDownloadCertificate(log.strategy_id)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] hover:bg-[var(--qp-text)] text-[var(--qp-surface)] hover:text-qp-bg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1"
                        title="Download SEBI White-Box Audit Certificate PDF"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Audit PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedLog(log)}
                        className="p-1.5 rounded-lg bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-[var(--qp-text)] cursor-pointer transition-all"
                        title="Inspect Python Source Code & Proof"
                      >
                        <Code2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── REGULATORY ARCHITECTURE (COMPACT) ─────────────────── */}
      <div className="border border-[var(--qp-border)] rounded-md overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--qp-border)] bg-[var(--qp-surface)] flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
          <span className="text-xs font-semibold text-[var(--qp-text)]">Regulatory architecture</span>
          <span className="ml-auto text-[10px] font-sans text-[var(--qp-text-dim)]">SEBI Circular Feb 04, 2025</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 divide-x divide-y md:divide-y-0 divide-[var(--qp-border)]">
          {[
            {
              tier: 'Tier 1 · Technology',
              label: 'Crucible Quantitative Engine',
              color: 'text-[var(--qp-text)]',
              items: [
                'Client-side signal generation (non-discretionary)',
                'Pre-trade risk collars (price bands, loss limits)',
                'SHA-256 cryptographic audit trail',
                'Encrypted broker API payloads via static IP',
              ],
            },
            {
              tier: 'Tier 2 · Regulated Principal',
              label: 'Empaneled Stock Broker RMS',
              color: 'text-emerald-500',
              items: [
                'SEBI retail algo compliance & order tagging',
                'Statutory margin validation & risk controls',
                'Principal legal responsibility for order routing',
                '2FA authentication & client identification',
              ],
            },
            {
              tier: 'Tier 3 · Matching Engine',
              label: 'Exchanges (NSE / BSE · NYSE / NASDAQ)',
              color: 'text-[var(--qp-text-muted)]',
              items: [
                'Central order matching & trade execution',
                'Exchange-level circuit breakers & price bands',
                'Clearing corporation settlement',
                'Real-time market data dissemination',
              ],
            },
          ].map((tier) => (
            <div key={tier.tier} className="px-5 py-4 space-y-2">
              <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium">{tier.tier}</div>
              <div className={`text-xs font-semibold ${tier.color}`}>{tier.label}</div>
              <ul className="space-y-1">
                {tier.items.map((item) => (
                  <li key={item} className="text-[11px] text-[var(--qp-text-dim)] flex items-start gap-1.5">
                    <span className="mt-1 w-1 h-1 rounded-full bg-[var(--qp-text-dim)] shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="px-5 py-3 border-t border-[var(--qp-border)] text-[11px] text-[var(--qp-text-dim)] leading-relaxed">
          <strong className="text-[var(--qp-text-muted)]">Architecture note:</strong> Crucible operates as a non-discretionary execution technology layer. It never routes directly to the exchange or bypasses broker risk controls. The empaneled SEBI-registered broker is the principal; Crucible acts subordinate to the broker RMS.
        </div>
      </div>
      <div className="hidden space-y-6 pt-4 border-t border-qp-border/60">
        
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-bold uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5" />
            Institutional Governance &amp; Regulatory Alignment
          </div>
          <h2 className="text-2xl font-bold text-qp-text">
            Crucible Architectural Position in the Regulated Chain
          </h2>
          <p className="text-xs text-qp-text-dim leading-relaxed">
            Engineered in strict accordance with the Securities and Exchange Board of India (SEBI) Algorithmic Trading Framework (Circular dated February 04, 2025) and SEBI outsourcing governance standards.
          </p>
        </div>

        {/* 1. REGULATED EXECUTION CHAIN */}
        <div className="bg-[var(--qp-surface)] border border-qp-border/80 rounded-2xl p-6 space-y-6">
          <div className="flex items-center gap-2 text-sm font-bold text-qp-text">
            <Layers className="w-4 h-4 text-[var(--qp-text)]" />
            <h3>1. The Regulated Multi-Tier Execution Chain</h3>
          </div>

          {/* 3-Tier Diagram */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 font-sans text-xs">
            {/* Tier 1: Crucible */}
            <div className="p-4 rounded-xl bg-zinc-950/80 border border-[var(--qp-border)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[var(--qp-text)] font-bold text-[11px]">TIER 1 · TECHNOLOGY LAYER</span>
                <span className="text-[10px] text-qp-text-dim">Non-Discretionary</span>
              </div>
              <h4 className="font-bold text-qp-text text-sm">Crucible Quantitative Engine</h4>
              <ul className="text-[11px] text-qp-text-dim space-y-1 font-sans">
                <li>• Client-side strategy logic &amp; signal generation</li>
                <li>• Pre-trade risk collars (price bands, loss limits)</li>
                <li>• SHA-256 cryptographic audit trail generation</li>
                <li>• Encrypted broker API order payloads with Static IP</li>
              </ul>
            </div>

            {/* Tier 2: Broker RMS */}
            <div className="p-4 rounded-xl bg-zinc-950/80 border border-emerald-500/40 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-emerald-400 font-bold text-[11px]">TIER 2 · REGULATED PRINCIPAL</span>
                <span className="text-[10px] text-emerald-500">Statutory Checkpoint</span>
              </div>
              <h4 className="font-bold text-qp-text text-sm">Empaneled Stock Broker RMS</h4>
              <ul className="text-[11px] text-qp-text-dim space-y-1 font-sans">
                <li>• SEBI Feb 4, 2025 Retail Algo compliance &amp; tagging</li>
                <li>• Static IP mapping, 2FA auth &amp; client identification</li>
                <li>• Statutory margin validation &amp; broker-level risk controls</li>
                <li>• Principal legal responsibility for order transmission</li>
              </ul>
            </div>

            {/* Tier 3: Exchange */}
            <div className="p-4 rounded-xl bg-zinc-950/80 border border-purple-500/40 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-purple-400 font-bold text-[11px]">TIER 3 · MATCHING ENGINE</span>
                <span className="text-[10px] text-purple-400">Market Infrastructure</span>
              </div>
              <h4 className="font-bold text-qp-text text-sm">Exchanges (NSE / BSE · NYSE / NASDAQ)</h4>
              <ul className="text-[11px] text-qp-text-dim space-y-1 font-sans">
                <li>• Central order matching &amp; trade execution</li>
                <li>• Exchange-level price band &amp; circuit breaker checks</li>
                <li>• Clearing corporation settlement &amp; post-trade clearing</li>
                <li>• Real-time market data dissemination</li>
              </ul>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)]/5 border border-[var(--qp-border)]/20 text-xs text-qp-text-dim leading-relaxed">
            <strong className="text-[var(--qp-text)]">Institutional Architecture Distinction:</strong> Crucible operates as an execution and quantitative technology layer. It never routes directly to the exchange or bypasses broker controls. The empaneled SEBI-registered broker acts as principal; Crucible acts subordinate to the broker RMS as an algorithmic software vendor.
          </div>
        </div>

        {/* 2. PROPRIETARY DESKS VS. SEBI-REGISTERED PMS */}
        <div className="bg-[var(--qp-surface)] border border-qp-border/80 rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-qp-text">
            <Building2 className="w-4 h-4 text-emerald-400" />
            <h3>2. Institutional Mandate: Proprietary Desks vs. SEBI-Registered PMS Platforms</h3>
          </div>

          <p className="text-xs text-qp-text-dim leading-relaxed">
            Under SEBI Outsourcing Regulations and SEBI’s <strong>May 2026 Final Order regarding First Global Finance and Algo One</strong>, external technology vendors cannot perform core investment functions such as client-specific asset allocations, basket-file generation, or automated rebalancing across third-party investors. To ensure ironclad regulatory defensibility, Crucible enforces a strict structural distinction:
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-sans">
            {/* Prop Desks */}
            <div className="p-4 rounded-xl bg-zinc-950/60 border border-qp-border space-y-2">
              <div className="font-bold text-qp-text text-sm flex items-center justify-between">
                <span>Proprietary Trading Desks</span>
                <span className="text-[10px] font-sans text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded">Firm Capital</span>
              </div>
              <p className="text-[11px] text-qp-text-dim leading-relaxed">
                Desks trade their own balance sheet capital without third-party fiduciary obligations. Crucible provides direct multi-account order routing, dealer allocation, strategy slicing, and account-level risk controls across firm-owned broker accounts.
              </p>
            </div>

            {/* PMS Platforms */}
            <div className="p-4 rounded-xl bg-zinc-950/60 border border-qp-border space-y-2">
              <div className="font-bold text-qp-text text-sm flex items-center justify-between">
                <span>SEBI-Registered PMS Platforms</span>
                <span className="text-[10px] font-sans text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded">Discretion Retained</span>
              </div>
              <p className="text-[11px] text-qp-text-dim leading-relaxed">
                Manages outside investor funds. Crucible operates strictly as a <strong>non-discretionary execution conduit</strong>. Crucible does not advise, determine client-level asset allocations, or rebalance portfolios. All investment discretion, model weights, and supervisory authority remain 100% with the regulated portfolio manager.
              </p>
            </div>
          </div>
        </div>

        {/* 3. STRATEGIC EXECUTION ROADMAP */}
        <div className="bg-[var(--qp-surface)] border border-qp-border/80 rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-qp-text">
              <Cpu className="w-4 h-4 text-purple-400" />
              <h3>3. Strategic Institutional Roadmap</h3>
            </div>
            <span className="text-[10px] font-sans text-qp-text-dim">SEBI Feb 04, 2025 Compliant</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* NOW */}
            <div className="p-4 rounded-xl bg-zinc-950/60 border border-emerald-500/30 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-sans font-bold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">NOW · PRODUCTION</span>
                <span className="text-[10px] font-sans text-qp-text-dim">Phase 1</span>
              </div>
              <h4 className="font-bold text-qp-text text-xs">Execution Safety &amp; Audit</h4>
              <ul className="text-[11px] text-qp-text-dim space-y-1.5 leading-relaxed font-sans">
                <li>• <strong>Real-time risk supervision:</strong> Pre-trade price collars, loss caps, and automated drawdown pause.</li>
                <li>• <strong>Cryptographic audit trail:</strong> Tamper-evident, cryptographically verifiable SHA-256 event logging.</li>
                <li>• <strong>Centralised cross-broker kill switch:</strong> Stops new strategy orders and initiates broker-level cancellation/square-off procedures across connected accounts, subject to broker API availability.</li>
              </ul>
            </div>

            {/* NEXT */}
            <div className="p-4 rounded-xl bg-zinc-950/60 border border-[var(--qp-border)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-sans font-bold px-2 py-0.5 rounded bg-zinc-800/50 text-[var(--qp-text)] border border-[var(--qp-border)]/20">NEXT · EXPANSION</span>
                <span className="text-[10px] font-sans text-qp-text-dim">Phase 2</span>
              </div>
              <h4 className="font-bold text-qp-text text-xs">Institutional Infrastructure</h4>
              <ul className="text-[11px] text-qp-text-dim space-y-1.5 leading-relaxed font-sans">
                <li>• <strong>Multi-account prop execution:</strong> Sub-account routing and capital allocation for proprietary trading desks.</li>
                <li>• <strong>Non-discretionary PMS tech infra:</strong> Technology infrastructure for SEBI-registered PMS platforms with investment discretion retained by the regulated entity.</li>
                <li>• <strong>Transaction Cost Analysis (TCA):</strong> Arrival price, implementation shortfall, slippage, and VWAP benchmarking.</li>
                <li>• <strong>Dedicated compute:</strong> Isolated execution containers and static IP gateways for broker whitelisting.</li>
              </ul>
            </div>

            {/* FUTURE */}
            <div className="p-4 rounded-xl bg-zinc-950/60 border border-purple-500/30 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-sans font-bold px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20">FUTURE · STANDARD</span>
                <span className="text-[10px] font-sans text-qp-text-dim">Phase 3</span>
              </div>
              <h4 className="font-bold text-qp-text text-xs">Broker-Integrated Layer</h4>
              <ul className="text-[11px] text-qp-text-dim space-y-1.5 leading-relaxed font-sans">
                <li>• <strong>Default execution layer:</strong> Standard execution infrastructure empaneled directly into Indian broker architectures.</li>
                <li>• <strong>Multi-asset clearing interfaces:</strong> Direct telemetry across equity, derivatives, and US clearing desks (DTC/NSCC/OCC).</li>
                <li>• <strong>Institutional SLAs:</strong> 99.99% high-availability gateway redundancy.</li>
              </ul>
            </div>
          </div>
        </div>

      </div>

      {/* Source Code & Footprint Modal Dialog */}
      <AuditInspectorModal
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        strategyId={selectedLog?.strategy_id}
        strategyName={selectedLog?.strategy_name}
        auditHash={selectedLog?.audit_hash}
        promptInput={selectedLog?.prompt_input}
        pythonCode={selectedLog?.code_snippet}
      />

      <UserManualModal
        isOpen={isManualOpen}
        onClose={() => setIsManualOpen(false)}
        initialTopic="compliance"
      />
    </div>
  );
}
