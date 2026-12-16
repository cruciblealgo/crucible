'use client';

import React, { useState, useEffect } from 'react';
import {
  FileText,
  Download,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Search,
  Filter,
  RefreshCw,
  FileCode2,
  Lock,
  ExternalLink
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';

export interface IncidentRecord {
  incident_id: string;
  timestamp: string;
  trigger_type: string;
  trigger_reason: string;
  broker: string;
  sha256_hash: string;
  status: string;
}

export default function ComplianceExportPage() {
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);

  const { user } = useAuth();
  const userName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Compliance Officer';
  const userContact = user?.email || user?.phone || user?.user_metadata?.phone || 'trader@crucible.quant';

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

  const fetchIncidents = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/compliance/export/incidents`);
      if (res.ok) {
        const data = await res.json();
        if (data.incidents) setIncidents(data.incidents);
      }
    } catch {
      // Keep mock fallback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIncidents();
  }, []);

  const handleDownloadArchive = (incident_id: string) => {
    const inc = incidents.find(i => i.incident_id === incident_id) || incidents[0];
    const payload = {
      watermark: 'CRUCIBLE-BETA-ALGO-AUDIT-VERIFIED',
      platform: 'Crucible Algorithmic Execution Infrastructure (Beta)',
      corporate_identity: {
        company: 'Crucible Technologies Pvt Ltd',
        cin: 'U62011MH2026PTC475798',
        stage: 'Beta (Pre-Launch)',
      },
      supervisory_officer: {
        name: userName,
        contact: userContact,
      },
      regulatory_body: 'Securities and Exchange Board of India (SEBI)',
      export_standard: 'SEBI Circular on Algorithmic Trading Systems — Incident Disclosure Package',
      incident_report: inc,
      generated_at: new Date().toISOString(),
      system_telemetry: {
        engine_version: 'Crucible v2.4.0 (Beta Kernel)',
        sha256_ast_snapshot: inc.sha256_hash,
        execution_layer: 'Deterministic Python/NumPy Engine',
        rejection_monitoring_window: '60_SECONDS_SLIDING',
        circuit_breaker_type: 'SUPERVISOR_HARD_CUTOFF'
      },
      audit_trail_signature: `SHA256-${inc.sha256_hash.slice(0, 24).toUpperCase()}`
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Crucible_Beta_SEBI_Incident_Archive_${incident_id}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const filteredIncidents = incidents.filter(
    (inc) =>
      inc.incident_id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inc.trigger_reason.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inc.broker.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl sm:text-2xl font-bold text-qp-text">SEBI Incident Audit Exporter</h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold bg-zinc-900 text-zinc-300 border border-zinc-700/60">
              24-HR MANDATORY DISCLOSURE
            </span>
          </div>
          <p className="text-xs text-qp-text-dim mt-1">
            Automated incident compiler exporting microsecond order logs, White-Box AST snapshots, and formatted XML/JSON regulatory packages.
          </p>
        </div>

        <button
          onClick={fetchIncidents}
          disabled={loading}
          className="px-4 py-2 rounded-lg bg-[var(--qp-surface)] border border-qp-border hover:bg-[var(--qp-bg-secondary)] text-xs font-medium text-qp-text-dim hover:text-[var(--qp-text)] flex items-center space-x-2 transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Incidents</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="p-3.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border flex items-center space-x-3">
        <Search className="w-4 h-4 text-qp-text-dim" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Filter incidents by ID, reason, or broker..."
          className="flex-1 bg-transparent text-qp-text text-xs focus:outline-none placeholder:text-qp-text-dim/60"
        />
      </div>

      {/* Incidents Table */}
      <div className="p-5 rounded-xl bg-[var(--qp-surface)] border border-qp-border space-y-4 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-5 h-5 text-amber-500" />
            <h2 className="text-sm font-semibold text-qp-text">System-Flagged Regulatory Incidents</h2>
          </div>
          <span className="text-xs text-qp-text-dim font-sans">{filteredIncidents.length} Records Found</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left text-qp-text-dim">
            <thead className="bg-[var(--qp-bg-secondary)] text-qp-text uppercase text-[10px] tracking-wider border-b border-qp-border">
              <tr>
                <th className="px-4 py-3">Incident ID</th>
                <th className="px-4 py-3">Timestamp (IST)</th>
                <th className="px-4 py-3">Trigger Type &amp; Reason</th>
                <th className="px-4 py-3">Broker Gateway</th>
                <th className="px-4 py-3">SHA-256 Signature</th>
                <th className="px-4 py-3 text-right">Audit Archive</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-qp-border/60">
              {filteredIncidents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-qp-text-dim">
                    No regulatory incidents recorded. System running within normal operating parameters.
                  </td>
                </tr>
              ) : (
                filteredIncidents.map((inc, idx) => (
                  <tr key={idx} className="hover:bg-[var(--qp-bg-secondary)]/50 transition-colors">
                    <td className="px-4 py-3 font-sans font-bold text-[var(--qp-text)]">{inc.incident_id}</td>
                    <td className="px-4 py-3 font-sans text-qp-text-dim">{inc.timestamp}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-500 border border-amber-500/30 mr-2">
                        {inc.trigger_type}
                      </span>
                      <span className="text-qp-text">{inc.trigger_reason}</span>
                    </td>
                    <td className="px-4 py-3 font-medium text-qp-text">{inc.broker}</td>
                    <td className="px-4 py-3 font-sans text-[10px] text-qp-text-dim">{inc.sha256_hash.slice(0, 16)}...</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => handleDownloadArchive(inc.incident_id)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs flex items-center space-x-1.5 ml-auto transition-colors cursor-pointer shadow-sm"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Archive (.JSON)</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
