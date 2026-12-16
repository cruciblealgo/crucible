'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect } from 'react';
import {
  Stethoscope,
  Activity,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Copy,
  Check,
  Code2,
  FileText,
  Clock,
  Sparkles,
  Bot,
  Layers,
  ArrowUpRight,
  ShieldAlert,
} from 'lucide-react';

interface TelemetryTicket {
  id: string;
  timestamp: string;
  type: string;
  message: string;
  route: string;
  userId?: string;
  posthogSessionId?: string;
  replayUrl?: string;
  promptText?: string;
  stack?: string;
  diagnosis?: {
    summary: string;
    rootCause: string;
    affectedFiles: string[];
    severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
    suggestedFix: string;
    codeDiff?: string;
    aiModelUsed: string;
  };
  status: 'NEW' | 'ANALYZED' | 'APPLIED' | 'DISMISSED';
}

export default function UXDoctorPage() {
  const [tickets, setTickets] = useState<TelemetryTicket[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [filterSeverity, setFilterSeverity] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchTickets = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/telemetry/sentinel/list?limit=100');
      const data = await res.json();
      if (data.tickets) {
        setTickets(data.tickets);
      }
    } catch (e) {
      console.warn('Failed to fetch telemetry tickets:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();
    const interval = setInterval(fetchTickets, 20000); // Poll every 20s
    return () => clearInterval(interval);
  }, []);

  const updateTicketStatus = async (id: string, newStatus: string) => {
    try {
      await fetch('/api/telemetry/sentinel/list', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status: newStatus }),
      });
      setTickets((prev) =>
        prev.map((t) => (t.id === id ? { ...t, status: newStatus as any } : t))
      );
    } catch (err) {
      console.warn('Failed to update status:', err);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredTickets = tickets.filter((t) => {
    if (filterSeverity !== 'ALL' && t.diagnosis?.severity !== filterSeverity) return false;
    if (filterStatus !== 'ALL' && t.status !== filterStatus) return false;
    return true;
  });

  const totalIncidents = tickets.length;
  const criticalCount = tickets.filter((t) => t.diagnosis?.severity === 'CRITICAL').length;
  const unresolvedCount = tickets.filter((t) => t.status === 'NEW' || t.status === 'ANALYZED').length;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6 text-slate-100 font-sans">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400">
              <Stethoscope className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                Crucible UX Doctor & Telemetry Sentinel
              </h1>
              <p className="text-sm text-slate-400">
                Autonomous 24/7 AI diagnoses of beta user friction, compiler rejections, and session replays.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={fetchTickets}
            disabled={loading}
            className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Stream
          </button>
          <a
            href="https://us.posthog.com"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors"
          >
            Open PostHog Fleet
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4">
          <div className="text-xs text-slate-400 font-medium">Total Captured Incidents</div>
          <div className="text-2xl font-bold text-white mt-1">{totalIncidents}</div>
          <div className="text-xs text-slate-500 mt-1">Across all active beta sessions</div>
        </div>

        <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4">
          <div className="text-xs text-amber-300 font-medium">Unresolved Triage Queue</div>
          <div className="text-2xl font-bold text-amber-400 mt-1">{unresolvedCount}</div>
          <div className="text-xs text-amber-500/80 mt-1">Pending fix or review</div>
        </div>

        <div className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-4">
          <div className="text-xs text-rose-300 font-medium">Critical Funnel Blockers</div>
          <div className="text-2xl font-bold text-rose-400 mt-1">{criticalCount}</div>
          <div className="text-xs text-rose-500/80 mt-1">Directly impact strategy execution</div>
        </div>

        <div className="rounded-2xl border border-purple-500/20 bg-purple-500/5 p-4">
          <div className="text-xs text-purple-300 font-medium">Autonomous Diagnoses</div>
          <div className="text-2xl font-bold text-purple-400 mt-1">
            {tickets.filter((t) => t.diagnosis).length}
          </div>
          <div className="text-xs text-purple-400/80 mt-1">Synthesized by Azure AI Fleet</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-white/[0.02] border border-white/5">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span>Filter Severity:</span>
          {['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((s) => (
            <button
              key={s}
              onClick={() => setFilterSeverity(s)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                filterSeverity === s
                  ? 'bg-white/20 text-white'
                  : 'bg-white/5 text-slate-400 hover:text-white'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span>Status:</span>
          {['ALL', 'NEW', 'APPLIED', 'DISMISSED'].map((st) => (
            <button
              key={st}
              onClick={() => setFilterStatus(st)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                filterStatus === st
                  ? 'bg-white/20 text-white'
                  : 'bg-white/5 text-slate-400 hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Incident Stream */}
      <div className="space-y-4">
        {filteredTickets.length === 0 ? (
          <div className="text-center py-16 border border-dashed border-white/10 rounded-3xl bg-slate-900/30">
            <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-white">All Clear — No User Friction Detected</h3>
            <p className="text-sm text-slate-400 mt-1 max-w-md mx-auto">
              The Autonomous Sentinel is actively listening. When users trigger compiler rejections, runtime exceptions, or broken flows, diagnoses and code patches will populate here.
            </p>
          </div>
        ) : (
          filteredTickets.map((ticket) => {
            const diag = ticket.diagnosis;
            const isExpanded = expandedId === ticket.id;
            const severity = diag?.severity || 'MEDIUM';

            const severityBadge = {
              CRITICAL: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
              HIGH: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
              MEDIUM: 'bg-sky-500/10 text-sky-400 border-sky-500/30',
              LOW: 'bg-slate-500/10 text-slate-400 border-slate-500/30',
            }[severity] || 'bg-slate-500/10 text-slate-400 border-slate-500/30';

            return (
              <div
                key={ticket.id}
                className="rounded-3xl border border-white/10 bg-slate-900/70 p-5 space-y-4 hover:border-white/20 transition-all shadow-xl"
              >
                {/* Ticket Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${severityBadge}`}>
                      {severity}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/5 text-slate-300 border border-white/10">
                      {ticket.type}
                    </span>
                    <span className="text-xs text-slate-400 font-sans">
                      Route: <span className="text-slate-200">{ticket.route}</span>
                    </span>
                    <span className="text-xs text-slate-500 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {new Date(ticket.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {ticket.replayUrl && (
                      <a
                        href={ticket.replayUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 border border-rose-500/30 transition-colors"
                      >
                        Watch Replay
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {ticket.status !== 'APPLIED' ? (
                      <button
                        onClick={() => updateTicketStatus(ticket.id, 'APPLIED')}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 border border-emerald-500/30 transition-colors"
                      >
                        Mark Fixed
                      </button>
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                        Fixed & Merged
                      </span>
                    )}
                  </div>
                </div>

                {/* Main Headline */}
                <div>
                  <h3 className="text-base font-semibold text-white">
                    {diag?.summary || ticket.message}
                  </h3>
                  {ticket.promptText && (
                    <div className="mt-2 p-3 rounded-xl bg-black/40 border border-white/5 text-xs text-slate-300 font-sans">
                      <span className="text-slate-500 block mb-1">User Attempted Prompt:</span>
                      "{ticket.promptText}"
                    </div>
                  )}
                </div>

                {/* AI Diagnosis Details */}
                {diag && (
                  <div className="rounded-2xl bg-white/[0.02] border border-white/5 p-4 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-purple-400">
                      <Sparkles className="w-3.5 h-3.5" />
                      Root Cause Analysis ({diag.aiModelUsed})
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {diag.rootCause}
                    </p>

                    {/* Affected Files */}
                    {diag.affectedFiles && diag.affectedFiles.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-xs text-slate-400">Affected Files:</span>
                        {diag.affectedFiles.map((f, i) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 rounded-md text-[11px] font-sans bg-white/5 text-sky-300 border border-white/10"
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Code Diff / Suggested Fix */}
                    {diag.codeDiff && (
                      <div className="space-y-2 pt-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                            <Code2 className="w-3.5 h-3.5 text-emerald-400" />
                            Proposed Code Fix
                          </span>
                          <button
                            onClick={() => handleCopy(ticket.id, diag.codeDiff || '')}
                            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-white/10 hover:bg-white/15 text-slate-300 transition-colors"
                          >
                            {copiedId === ticket.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" /> Copy Diff
                              </>
                            )}
                          </button>
                        </div>
                        <pre className="p-3 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-emerald-300 overflow-x-auto max-h-64 leading-tight">
                          {diag.codeDiff}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
