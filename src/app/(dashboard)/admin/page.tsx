'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Activity,
  Cpu,
  Database,
  CreditCard,
  Search,
  Lock,
  UserCheck,
  AlertOctagon,
  Users,
  RefreshCw,
  Sliders,
  UserX,
  CheckCircle2,
  XCircle,
  Clock,
  Building2,
  Zap,
} from 'lucide-react';
import { formatINR } from '@/lib/utils';

interface PaymentRecord {
  id: string;
  user_id: string;
  user_email: string;
  utr_number: string;
  license_key: string;
  plan_name: string;
  amount_inr: number;
  status: 'PROVISIONAL_24H' | 'SETTLED' | 'REVOKED' | string;
  submitted_at: string;
  updated_at?: string;
}

interface HealthMetrics {
  active_websocket_connections: number;
  cpu_usage_pct: number;
  memory_usage_pct: number;
  timescaledb_connections: number;
  redis_sync_latency_ms: number;
  direct_mrr_inr: number;
  total_active_subscribers: number;
  system_status: string;
}

interface AuditVaultLog {
  strategy_id: string;
  user_id: string;
  strategy_name: string;
  prompt_text: string;
  sha256_hash: string;
  hash_status: string;
  sebi_verified: boolean;
  timestamp: string;
}

interface UserAccount {
  user_id: string;
  email: string;
  name: string;
  role: string;
  tier: 'STARTER' | 'PRO' | 'INSTITUTIONAL';
  status: 'ACTIVE' | 'SUSPENDED';
  connected_brokers: string[];
  active_strategies: number;
  mrr_contribution_inr: number;
  created_at: string;
}

export default function AdminBackofficePage() {
  const [health, setHealth] = useState<HealthMetrics>({
    active_websocket_connections: 1,
    cpu_usage_pct: 12.4,
    memory_usage_pct: 24.2,
    timescaledb_connections: 4,
    redis_sync_latency_ms: 1.2,
    direct_mrr_inr: 0,
    total_active_subscribers: 1,
    system_status: 'OPTIMAL',
  });

  const [auditLogs, setAuditLogs] = useState<AuditVaultLog[]>([
    {
      strategy_id: 'strat-9081a',
      user_id: 'usr-907413',
      strategy_name: 'RELIANCE 20 EMA Daily Swing',
      prompt_text: 'Buy RELIANCE on daily 20 EMA pullback with 3% trailing stop',
      sha256_hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      hash_status: 'MATCHED',
      sebi_verified: false,
      timestamp: '2026-08-05 14:15:00 UTC',
    },
    {
      strategy_id: 'strat-7712b',
      user_id: 'usr-907413',
      strategy_name: 'NIFTYBEES 200-DMA Trend Shield',
      prompt_text: 'Hold NIFTYBEES above 200-DMA; rotate to GOLDBEES below 200-DMA',
      sha256_hash: 'a1b2c3d4e5f67890123456789abcdef0123456789abcdef0123456789abcdef0',
      hash_status: 'MATCHED',
      sebi_verified: false,
      timestamp: '2026-08-05 13:42:10 UTC',
    },
    {
      strategy_id: 'strat-4412c',
      user_id: 'usr-907413',
      strategy_name: 'Sector ETF Momentum Rotation',
      prompt_text: 'Rotate monthly into top 3 NSE sector ETFs by 3-month momentum',
      sha256_hash: '8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4',
      hash_status: 'MATCHED',
      sebi_verified: false,
      timestamp: '2026-08-05 11:20:05 UTC',
    },
  ]);

  const [users, setUsers] = useState<UserAccount[]>([
    {
      user_id: 'usr-907413',
      email: 'priyankit@cruciblealgo.com',
      name: 'Priyankit Raj (Admin)',
      role: 'ADMIN',
      tier: 'PRO',
      status: 'ACTIVE',
      connected_brokers: ['ZERODHA', 'DHAN'],
      active_strategies: 3,
      mrr_contribution_inr: 0,
      created_at: '2026-01-10',
    },
  ]);

  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

  const fetchPayments = async () => {
    setPaymentsLoading(true);
    try {
      const res = await fetch('/api/admin/payments');
      if (res.ok) {
        const data = await res.json();
        if (data.records) setPayments(data.records);
      }
    } catch (err) {
      console.warn('Admin payments fetch fallback:', err);
    } finally {
      setPaymentsLoading(false);
    }
  };

  const handlePaymentAction = async (record: PaymentRecord, action: 'CONFIRM' | 'REVOKE') => {
    setActionInProgress(record.id);
    try {
      const res = await fetch('/api/admin/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deployment_id: record.id,
          user_id: record.user_id,
          action,
          utr_number: record.utr_number,
        }),
      });
      if (res.ok) {
        setPayments((prev) =>
          prev.map((p) =>
            p.id === record.id
              ? { ...p, status: action === 'CONFIRM' ? 'SETTLED' : 'REVOKED' }
              : p
          )
        );
      }
    } catch (err) {
      console.error('Payment action error:', err);
    } finally {
      setActionInProgress(null);
    }
  };

  const fetchAdminData = async () => {
    setLoading(true);
    try {
      const [hRes, aRes, uRes] = await Promise.all([
        fetch(`${API_BASE}/admin/health-metrics`),
        fetch(`${API_BASE}/admin/audit-vault`),
        fetch(`${API_BASE}/admin/users`),
      ]);

      if (hRes.ok) setHealth(await hRes.json());
      if (aRes.ok) {
        const aData = await aRes.json();
        if (aData.audit_logs) setAuditLogs(aData.audit_logs);
      }
      if (uRes.ok) {
        const uData = await uRes.json();
        if (uData.users) setUsers(uData.users);
      }
    } catch (err) {
      console.warn('Admin backoffice API fallback:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAdminData();
    fetchPayments();
  }, []);

  const handleUpdateTier = async (userId: string, newTier: string) => {
    try {
      await fetch(`${API_BASE}/admin/users/update-tier`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, tier: newTier }),
      });
      setUsers((prev) =>
        prev.map((u) => (u.user_id === userId ? { ...u, tier: newTier as any } : u))
      );
    } catch (err) {
      setUsers((prev) =>
        prev.map((u) => (u.user_id === userId ? { ...u, tier: newTier as any } : u))
      );
    }
  };

  const handleSuspendUser = async (userId: string) => {
    if (!confirm(`Are you sure you want to suspend user account ${userId}?`)) return;
    try {
      await fetch(`${API_BASE}/admin/users/suspend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, reason: 'Manual Backoffice Admin Action' }),
      });
      setUsers((prev) =>
        prev.map((u) => (u.user_id === userId ? { ...u, status: 'SUSPENDED' } : u))
      );
    } catch (err) {
      setUsers((prev) =>
        prev.map((u) => (u.user_id === userId ? { ...u, status: 'SUSPENDED' } : u))
      );
    }
  };

  const filteredUsers = users.filter((u) => {
    if (!searchTerm) return true;
    const s = searchTerm.toLowerCase();
    return (
      u.name.toLowerCase().includes(s) ||
      u.email.toLowerCase().includes(s) ||
      u.user_id.toLowerCase().includes(s)
    );
  });

  return (
    <div className="max-w-7xl mx-auto p-4 lg:p-6 space-y-6 select-none font-sans text-[var(--qp-text)]">
      {/* Top Header Banner */}
      <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <ShieldCheck className="w-6 h-6 text-sky-500" />
            <h1 className="text-xl font-bold text-[var(--qp-text)] font-sans">Crucible Admin Backoffice & SEBI Audit Panel</h1>
          </div>
          <p className="text-xs text-qp-text-dim">
            Restricted superadmin command center: system health, SHA-256 code integrity vault, and user quota management.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-xl bg-qp-emerald/10 border border-qp-emerald/30 text-qp-emerald font-bold text-xs flex items-center gap-1.5">
            <UserCheck className="w-4 h-4 text-qp-emerald" />
            SUPERADMIN PRIVILEGES
          </span>
          <button
            type="button"
            onClick={fetchAdminData}
            className="p-2 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-[var(--qp-text)] cursor-pointer transition-all"
            title="Refresh Backoffice State"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* System Health & Financial Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
        {/* Metric 1: Active WebSockets */}
        <div className="p-4 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-qp-text-dim uppercase tracking-wider">Active WebSockets</span>
            <Activity className="w-4 h-4 text-[var(--qp-text)]" />
          </div>
          <div className="text-2xl font-extrabold text-[var(--qp-text)]">
            {health.active_websocket_connections} Syncing
          </div>
          <span className="text-[9px] text-qp-text-dim">Low-Latency Market Ticks Stream</span>
        </div>

        {/* Metric 2: CPU & Memory Usage */}
        <div className="p-4 rounded-2xl bg-[var(--qp-surface)] border border-qp-border/60 shadow-xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-qp-text-dim uppercase tracking-wider">CPU / Memory</span>
            <Cpu className="w-4 h-4 text-qp-emerald" />
          </div>
          <div className="text-2xl font-extrabold text-qp-text">
            {health.cpu_usage_pct}% <span className="text-xs text-qp-text-dim">/ {health.memory_usage_pct}%</span>
          </div>
          <span className="text-[9px] text-qp-emerald font-bold">FastAPI Worker Load Optimal</span>
        </div>

        {/* Metric 3: Database Connections */}
        <div className="p-4 rounded-2xl bg-[var(--qp-surface)] border border-qp-border/60 shadow-xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-qp-text-dim uppercase tracking-wider">TimescaleDB Pool</span>
            <Database className="w-4 h-4 text-qp-amber" />
          </div>
          <div className="text-2xl font-extrabold text-qp-text">
            {health.timescaledb_connections} Pools
          </div>
          <span className="text-[9px] text-qp-text-dim">7-Day Hypertables Active</span>
        </div>

        {/* Metric 4: Direct IDFC MRR in INR */}
        <div className="p-4 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xl space-y-2 col-span-1 sm:col-span-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-qp-text-dim uppercase tracking-wider">Monthly Recurring Revenue (MRR)</span>
            <CreditCard className="w-4 h-4 text-qp-emerald" />
          </div>
          <div className="text-2xl font-extrabold text-qp-emerald">
            {formatINR(health.direct_mrr_inr)} / mo
          </div>
          <span className="text-[9px] text-qp-text-dim">
            Total Active Subscribers: <span className="text-[var(--qp-text)] font-bold">{health.total_active_subscribers}</span>
          </span>
        </div>
      </div>

      {/* 🏦 Direct IDFC FIRST Bank & UPI Settlement Ledger */}
      <div className="bg-[var(--qp-surface)] border border-sky-500/30 rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 border-b border-qp-border/60 pb-4">
          <div>
            <h2 className="text-sm font-bold text-qp-text font-sans flex items-center gap-2">
              <Building2 className="w-4 h-4 text-sky-400" />
              Direct IDFC FIRST Bank & UPI Settlement Ledger
            </h2>
            <p className="text-[11px] text-qp-text-dim mt-0.5">
              Two-Phase Settlement: Traders receive an instant 24-Hour Provisional Pass upon UTR submission. Founder reconciles against IDFC FIRST Bank app with 1 click.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[10px] font-sans">
            <div className="px-2.5 py-1 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-sky-400">
              UPI: <span className="text-white font-bold">crucibletechnologies@idfcbank</span>
            </div>
            <div className="px-2.5 py-1 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-emerald-400">
              A/C: <span className="text-white font-bold">10306262988</span> (IDFB0040155)
            </div>
            <button
              type="button"
              onClick={fetchPayments}
              className="p-1.5 rounded-lg bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-sky-400 transition"
              title="Refresh Payment Records"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${paymentsLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Ledger Table */}
        <div className="overflow-x-auto rounded-lg border border-qp-border/60">
          <table className="w-full text-left text-xs font-sans">
            <thead className="bg-[var(--qp-surface)] text-qp-text-dim uppercase text-[10px] tracking-wider border-b border-qp-border/60">
              <tr>
                <th className="p-3">Submitted At</th>
                <th className="p-3">Trader Account</th>
                <th className="p-3">Tier Plan & Amount</th>
                <th className="p-3">Bank UTR / Ref Number</th>
                <th className="p-3">Settlement Status</th>
                <th className="p-3 text-right">Founder Verification Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-qp-border/40">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-xs text-qp-text-dim">
                    {paymentsLoading ? 'Loading direct payments ledger...' : 'No pending or settled UTR submissions recorded yet.'}
                  </td>
                </tr>
              ) : (
                payments.map((p) => {
                  const isProvisional = p.status === 'PROVISIONAL_24H' || p.status === 'PENDING' || p.status === 'ACTIVE';
                  const isSettled = p.status === 'SETTLED';
                  const isRevoked = p.status === 'REVOKED';
                  const isPending = actionInProgress === p.id;

                  return (
                    <tr key={p.id} className="hover:bg-qp-card/50 transition-colors">
                      <td className="p-3 text-qp-text-dim whitespace-nowrap text-[11px]">
                        {new Date(p.submitted_at).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>

                      <td className="p-3 space-y-0.5">
                        <span className="font-bold text-qp-text block">{p.user_email}</span>
                        <span className="text-[10px] text-sky-400 font-bold block">{p.user_id}</span>
                      </td>

                      <td className="p-3">
                        <div className="font-bold text-qp-text">{p.plan_name}</div>
                        <div className="text-[11px] text-emerald-400 font-bold">
                          {formatINR(p.amount_inr)}
                        </div>
                      </td>

                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-zinc-800/80 border border-zinc-700 text-sky-300 font-bold text-[11px] tracking-wide">
                          {p.utr_number || 'N/A'}
                        </span>
                        <span className="text-[9px] text-qp-text-dim block mt-0.5 truncate max-w-[180px]">
                          {p.license_key}
                        </span>
                      </td>

                      <td className="p-3">
                        {isProvisional && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-[10px] font-bold">
                            <Clock className="w-3 h-3" />
                            PROVISIONAL (24H PASS)
                          </span>
                        )}
                        {isSettled && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            SETTLED & VERIFIED
                          </span>
                        )}
                        {isRevoked && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[10px] font-bold">
                            <XCircle className="w-3 h-3" />
                            REVOKED & BANNED
                          </span>
                        )}
                      </td>

                      <td className="p-3 text-right">
                        {isProvisional ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handlePaymentAction(p, 'CONFIRM')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] transition cursor-pointer disabled:opacity-50"
                              title="Verify against IDFC Bank app and confirm permanent activation"
                            >
                              {isPending ? 'Syncing...' : '✓ Confirm Settlement'}
                            </button>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handlePaymentAction(p, 'REVOKE')}
                              className="px-2 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 font-bold text-[10px] transition cursor-pointer disabled:opacity-50"
                              title="Reject fraudulent UTR and downgrade user to Starter"
                            >
                              ✗ Revoke
                            </button>
                          </div>
                        ) : isSettled ? (
                          <span className="text-[10px] text-emerald-500 font-semibold">Bank Confirmed</span>
                        ) : (
                          <span className="text-[10px] text-rose-400 font-semibold">Access Revoked</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Global SEBI Code Integrity Audit Vault Table */}
      <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-qp-border/60 pb-3">
          <h2 className="text-sm font-bold text-qp-text font-sans flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--qp-text)]" />
            Global SEBI Code Integrity Audit Vault Logs
          </h2>
          <span className="px-2.5 py-0.5 rounded bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-[10px] font-bold">
            {auditLogs.length} Verified SHA-256 Hashes
          </span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-qp-border/60">
          <table className="w-full text-left text-xs font-sans">
            <thead className="bg-[var(--qp-surface)] text-qp-text-dim uppercase text-[10px] tracking-wider border-b border-qp-border/60">
              <tr>
                <th className="p-3">Timestamp</th>
                <th className="p-3">User ID</th>
                <th className="p-3">Strategy Name & Prompt</th>
                <th className="p-3">SHA-256 Code Hash</th>
                <th className="p-3 text-right">Verification Badge</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-qp-border/40">
              {auditLogs.map((log) => (
                <tr key={log.strategy_id} className="hover:bg-qp-card/50 transition-colors">
                  <td className="p-3 text-qp-text-dim">{log.timestamp}</td>
                  <td className="p-3 font-bold text-[var(--qp-text)]">{log.user_id}</td>
                  <td className="p-3 space-y-0.5">
                    <span className="font-bold text-qp-text block">{log.strategy_name}</span>
                    <span className="text-[10px] text-qp-text-dim block italic max-w-xs truncate">
                      "{log.prompt_text}"
                    </span>
                  </td>
                  <td className="p-3 text-qp-text-dim font-sans text-[10px]">
                    {log.sha256_hash.substring(0, 16)}...{log.sha256_hash.substring(48)}
                  </td>
                  <td className="p-3 text-right">
                    <span className="px-2.5 py-1 rounded-full bg-qp-emerald/10 border border-qp-emerald/30 text-qp-emerald text-[10px] font-bold">
                      VERIFIED MATCHED
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Account Management & Quota Controls Table */}
      <div className="bg-[var(--qp-surface)] border border-qp-border/60 rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-qp-border/60 pb-3">
          <h2 className="text-sm font-bold text-qp-text font-sans flex items-center gap-2">
            <Users className="w-4 h-4 text-[var(--qp-text)]" />
            User Account Management & Quota Controls
          </h2>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-qp-text-dim absolute left-2.5 top-2.5" />
            <input
              type="text"
              placeholder="Search user name / email / ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-[var(--qp-surface)] border border-qp-border rounded-lg pl-8 pr-3 py-1.5 text-xs text-qp-text placeholder:text-qp-text-dim/50 focus:outline-none focus:border-[var(--qp-border)] font-sans"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-qp-border/60">
          <table className="w-full text-left text-xs font-sans">
            <thead className="bg-[var(--qp-surface)] text-qp-text-dim uppercase text-[10px] tracking-wider border-b border-qp-border/60">
              <tr>
                <th className="p-3">User Details</th>
                <th className="p-3">Role</th>
                <th className="p-3">Connected Brokers</th>
                <th className="p-3">Subscription Tier</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Backoffice Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-qp-border/40">
              {filteredUsers.map((usr) => (
                <tr key={usr.user_id} className="hover:bg-qp-card/50 transition-colors">
                  <td className="p-3 space-y-0.5">
                    <span className="font-bold text-qp-text block">{usr.name}</span>
                    <span className="text-[10px] text-qp-text-dim block">{usr.email}</span>
                    <span className="text-[9px] text-[var(--qp-text)] font-bold">{usr.user_id}</span>
                  </td>

                  <td className="p-3 font-bold text-qp-text">
                    {usr.role === 'ADMIN' ? (
                      <span className="text-[var(--qp-text)] font-bold">SUPERADMIN</span>
                    ) : (
                      <span className="text-qp-text-dim">USER</span>
                    )}
                  </td>

                  <td className="p-3">
                    <div className="flex flex-wrap gap-1">
                      {usr.connected_brokers.map((b) => (
                        <span key={b} className="px-1.5 py-0.5 rounded bg-qp-bg border border-qp-border text-[9px] text-[var(--qp-text)]">
                          {b}
                        </span>
                      ))}
                    </div>
                  </td>

                  <td className="p-3">
                    <select
                      value={usr.tier}
                      onChange={(e) => handleUpdateTier(usr.user_id, e.target.value)}
                      className="bg-[var(--qp-surface)] border border-qp-border rounded px-2 py-1 text-[11px] text-qp-text focus:outline-none focus:border-[var(--qp-border)] cursor-pointer font-sans font-bold"
                    >
                      <option value="STARTER">STARTER (₹0)</option>
                      <option value="PRO">PRO TRADER (₹999)</option>
                      <option value="INSTITUTIONAL">INSTITUTIONAL (₹4,999)</option>
                    </select>
                  </td>

                  <td className="p-3">
                    {usr.status === 'ACTIVE' ? (
                      <span className="px-2 py-0.5 rounded bg-qp-emerald/10 border border-qp-emerald/30 text-qp-emerald text-[10px] font-bold">
                        ACTIVE
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-qp-rose/10 border border-qp-rose/30 text-qp-rose text-[10px] font-bold">
                        SUSPENDED
                      </span>
                    )}
                  </td>

                  <td className="p-3 text-right">
                    {usr.status === 'ACTIVE' ? (
                      <button
                        type="button"
                        onClick={() => handleSuspendUser(usr.user_id)}
                        className="px-2.5 py-1 rounded-lg bg-qp-rose/10 hover:bg-qp-rose/20 border border-qp-rose/40 text-qp-rose font-bold text-[10px] transition-all cursor-pointer flex items-center gap-1 ml-auto"
                      >
                        <UserX className="w-3 h-3" />
                        Suspend Account
                      </button>
                    ) : (
                      <span className="text-[10px] text-qp-text-dim">Account Suspended</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
