'use client';

import React from 'react';
import { Activity, ShieldAlert, CheckCircle2, Clock, Cpu, RefreshCw } from 'lucide-react';

export interface BrokerHealthReport {
  id: string;
  broker_code: string;
  broker_name: string;
  account_id_masked: string;
  latency_ms: number;
  latency_status: 'FAST' | 'MODERATE' | 'SLOW' | string;
  session_status: 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED' | string;
  token_expires_in_hours?: number;
  rate_limit: {
    max_req_per_sec: number;
    current_req_sec: number;
    quota_remaining_pct: number;
  };
  last_ping?: string;
}

export interface BrokerHealthCardProps {
  report: BrokerHealthReport;
  onRefresh?: () => void;
  className?: string;
}

export function BrokerHealthCard({ report, onRefresh, className = '' }: BrokerHealthCardProps) {
  const { latency_ms, session_status, rate_limit } = report;

  const getLatencyBadge = (ms: number) => {
    if (ms < 100) {
      return {
        label: `${ms} ms (Fast)`,
        className: 'bg-qp-emerald/10 border-qp-emerald/30 text-qp-emerald',
      };
    } else if (ms <= 300) {
      return {
        label: `${ms} ms (Moderate)`,
        className: 'bg-qp-amber/10 border-qp-amber/30 text-qp-amber',
      };
    } else {
      return {
        label: `${ms} ms (High Latency)`,
        className: 'bg-qp-rose/10 border-qp-rose/30 text-qp-rose animate-pulse',
      };
    }
  };

  const getSessionBadge = (statusStr: string) => {
    switch (statusStr.toUpperCase()) {
      case 'ACTIVE':
        return {
          label: 'ACTIVE SESSION',
          className: 'bg-qp-emerald/10 border-qp-emerald/30 text-qp-emerald',
          icon: CheckCircle2,
        };
      case 'EXPIRING_SOON':
      case 'EXPIRING SOON':
        return {
          label: 'EXPIRING SOON',
          className: 'bg-qp-amber/10 border-qp-amber/30 text-qp-amber animate-pulse',
          icon: Clock,
        };
      case 'EXPIRED':
      default:
        return {
          label: 'SESSION EXPIRED',
          className: 'bg-qp-rose/10 border-qp-rose/30 text-qp-rose',
          icon: ShieldAlert,
        };
    }
  };

  const latencyInfo = getLatencyBadge(latency_ms);
  const sessionInfo = getSessionBadge(session_status);
  const SessionIcon = sessionInfo.icon;

  const quotaPct = Math.min(100, Math.max(0, rate_limit?.quota_remaining_pct ?? 100));

  return (
    <div className={`bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-5 shadow-xl space-y-4 select-none font-sans ${className}`}>
      {/* Header Info */}
      <div className="flex items-start justify-between border-b border-qp-border/60 pb-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Cpu className="w-4.5 h-4.5 text-[var(--qp-text)]" />
            <h3 className="text-sm font-bold text-qp-text font-sans">{report.broker_name}</h3>
          </div>
          <span className="text-xs text-qp-text-dim">
            Account: <span className="text-[var(--qp-text)] font-bold">{report.account_id_masked}</span>
          </span>
        </div>

        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="p-1.5 rounded-lg bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-[var(--qp-text)] cursor-pointer transition-all"
            title="Refresh Diagnostic Ping"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Badges Grid */}
      <div className="grid grid-cols-2 gap-3 text-xs">
        {/* Latency Badge */}
        <div className="space-y-1">
          <span className="text-[10px] text-qp-text-dim uppercase tracking-wider block">Round-Trip Latency</span>
          <div className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 w-fit ${latencyInfo.className}`}>
            <Activity className="w-3.5 h-3.5" />
            {latencyInfo.label}
          </div>
        </div>

        {/* Session Status Badge */}
        <div className="space-y-1">
          <span className="text-[10px] text-qp-text-dim uppercase tracking-wider block">Session Health</span>
          <div className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 w-fit ${sessionInfo.className}`}>
            <SessionIcon className="w-3.5 h-3.5" />
            {sessionInfo.label}
          </div>
        </div>
      </div>

      {/* Remaining API Rate Limit Quota Gauge */}
      <div className="space-y-1.5 pt-1">
        <div className="flex items-center justify-between text-xs">
          <span className="text-qp-text-dim text-[11px]">API Rate Limit Quota:</span>
          <span className="text-[var(--qp-text)] font-bold">
            {rate_limit.current_req_sec} / {rate_limit.max_req_per_sec} req/sec ({quotaPct}%)
          </span>
        </div>

        {/* Gauge Bar */}
        <div className="w-full h-2 rounded-full bg-[var(--qp-surface)] border border-qp-border/60 overflow-hidden relative">
          <div
            className={`h-full transition-all duration-500 rounded-full ${
              quotaPct > 50
                ? 'bg-qp-emerald'
                : quotaPct > 20
                ? 'bg-qp-amber'
                : 'bg-qp-rose'
            }`}
            style={{ width: `${quotaPct}%` }}
          />
        </div>
      </div>

      {/* 1-Click Reconnect Action for Expired / Expiring Sessions */}
      {session_status.toUpperCase() === 'EXPIRED' && (
        <div className="pt-2 border-t border-rose-500/20">
          <a
            href={`/api/broker/oauth/authorize?broker=${report.broker_code}`}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-400 text-xs font-bold font-sans flex items-center justify-center gap-2 cursor-pointer transition-all"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Reconnect {report.broker_name} via OAuth</span>
          </a>
        </div>
      )}
    </div>
  );
}

export default BrokerHealthCard;
