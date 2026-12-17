'use client';

import React, { useState, useEffect } from 'react';
import {
  Layers,
  Zap,
  ShieldAlert,
  ShieldCheck,
  Plus,
  Trash2,
  Unlink,
  RefreshCw,
  Sliders,
  CheckCircle2,
  XCircle,
  Activity,
  ArrowUpRight,
  TrendingUp,
  X,
  Send
} from 'lucide-react';
import { formatINR } from '@/lib/utils';
import { NoSearchResults } from '@/components/ui/NoSearchResults';

export interface SlaveAccount {
  slave_id: string;
  slave_name: string;
  broker: string;
  sizing_mode: 'PROPORTIONAL' | 'FIXED_MULTIPLIER';
  available_margin_inr: number;
  multiplier: number;
  status: string;
  sync_active: boolean;
  latency_avg_ms: number;
}

export interface MasterAccount {
  master_id: string;
  account_name: string;
  broker: string;
  user_id: string;
  available_margin_inr: number;
  active_slaves_count: number;
  total_replications_executed: number;
  sync_status: string;
}

export default function CopyTradingPage() {
  const [master, setMaster] = useState<MasterAccount>({
    master_id: 'MST-ALPHA-01',
    account_name: 'Master Fund Alpha',
    broker: 'Zerodha Kite',
    user_id: 'default_user',
    available_margin_inr: 1000000.0,
    active_slaves_count: 3,
    total_replications_executed: 142,
    sync_status: 'SYNC_ACTIVE',
  });

  const [slaves, setSlaves] = useState<SlaveAccount[]>([
    {
      slave_id: 'SLV-DHAN-101',
      slave_name: 'Child Fund - Dhan',
      broker: 'DhanHQ',
      sizing_mode: 'PROPORTIONAL',
      available_margin_inr: 500000.0,
      multiplier: 1.0,
      status: 'CONNECTED',
      sync_active: true,
      latency_avg_ms: 14.2,
    },
    {
      slave_id: 'SLV-ZERODHA-102',
      slave_name: 'Child Fund - Zerodha',
      broker: 'Zerodha',
      sizing_mode: 'FIXED_MULTIPLIER',
      available_margin_inr: 800000.0,
      multiplier: 2.0,
      status: 'CONNECTED',
      sync_active: true,
      latency_avg_ms: 18.5,
    },
    {
      slave_id: 'SLV-DHAN-103',
      slave_name: 'Child Fund - Dhan',
      broker: 'Dhan',
      sizing_mode: 'PROPORTIONAL',
      available_margin_inr: 250000.0,
      multiplier: 1.0,
      status: 'CONNECTED',
      sync_active: true,
      latency_avg_ms: 12.8,
    },
  ]);

  const [loading, setLoading] = useState<boolean>(false);
  const [confirmUnlinkAll, setConfirmUnlinkAll] = useState<boolean>(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // New Slave Form State
  const [newSlaveName, setNewSlaveName] = useState<string>('Child Account Zerodha');
  const [newBroker, setNewBroker] = useState<string>('Zerodha Kite');
  const [newSizingMode, setNewSizingMode] = useState<'PROPORTIONAL' | 'FIXED_MULTIPLIER'>('PROPORTIONAL');
  const [newMargin, setNewMargin] = useState<number>(500000);
  const [newMultiplier, setNewMultiplier] = useState<number>(1.0);
  const [addingSlave, setAddingSlave] = useState<boolean>(false);

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

  const fetchCopyTradingOverview = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/copy-trading/accounts`);
      if (res.ok) {
        const data = await res.json();
        if (data.master_account) setMaster(data.master_account);
        if (data.slave_accounts) setSlaves(data.slave_accounts);
      }
    } catch (e) {
      console.warn('Copy trading fetch fallback:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCopyTradingOverview();
  }, []);

  const handleUnlinkAll = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/copy-trading/unlink-all`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ master_id: master.master_id }),
      });

      if (res.ok) {
        setSlaves((prev) =>
          prev.map((s) => ({ ...s, sync_active: false, status: 'UNLINKED' }))
        );
        setMaster((prev) => ({ ...prev, active_slaves_count: 0, sync_status: 'SLAVES_UNLINKED' }));
        setConfirmUnlinkAll(false);
        setActionNotice('EMERGENCY ACTION: UNLINKED ALL SLAVE SUB-ACCOUNTS.');
        setTimeout(() => setActionNotice(null), 5000);
      }
    } catch (e) {
      console.warn('Unlink all API fallback:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleAddSlave = async () => {
    setAddingSlave(true);
    try {
      const res = await fetch(`${API_BASE}/copy-trading/link-slave`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          master_id: master.master_id,
          slave_name: newSlaveName,
          broker: newBroker,
          sizing_mode: newSizingMode,
          available_margin_inr: newMargin,
          multiplier: newMultiplier,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.slave_account) {
          setSlaves((prev) => [...prev, data.slave_account]);
          setMaster((prev) => ({ ...prev, active_slaves_count: prev.active_slaves_count + 1 }));
        }
        setIsAddModalOpen(false);
        setActionNotice(`Successfully linked new slave account for ${newBroker}!`);
        setTimeout(() => setActionNotice(null), 4000);
      }
    } catch (e) {
      console.warn('Link slave API fallback:', e);
    } finally {
      setAddingSlave(false);
    }
  };

  const activeSlavesCount = slaves.filter((s) => s.sync_active).length;

  return (
    <div className="max-w-7xl mx-auto p-4 lg:p-6 space-y-6 select-none font-sans text-[var(--qp-text)]">
      {/* Header Banner */}
      <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2.5">
            <Layers className="w-6 h-6 text-[var(--qp-text-muted)]" />
            <h1 className="text-xl font-extrabold text-[var(--qp-text)] font-sans">
              Multi-Account Master-Slave Copy Trading Engine
            </h1>
          </div>
          <p className="text-xs text-[var(--qp-text-dim)] mt-1 font-sans">
            Asynchronous parallel fan-out execution with proportional capital &amp; fixed multiplier sizing.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-3 font-sans">
          <button
            type="button"
            onClick={fetchCopyTradingOverview}
            className="p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition-all cursor-pointer"
            title="Refresh Copy Trading Sync Status"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="px-4 py-2.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs transition-colors cursor-pointer flex items-center gap-1.5 font-sans"
          >
            <Plus className="w-4 h-4" />
            <span>Link Slave Account</span>
          </button>
        </div>
      </div>

      {/* Action Toast Banner */}
      {actionNotice && (
        <div className="p-4 rounded-xl bg-qp-emerald/10 border border-qp-emerald/40 text-qp-emerald text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{actionNotice}</span>
        </div>
      )}

      {/* Master Account Mapping Card */}
      <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-qp-border/60 pb-4">
          <div className="flex items-center gap-3">
            <span className="w-3 h-3 rounded-full bg-qp-emerald animate-ping"></span>
            <div>
              <span className="text-[10px] text-qp-text-dim uppercase tracking-wider block">Master Trading Account</span>
              <h2 className="text-base font-bold text-qp-text font-sans">{master.account_name} ({master.master_id})</h2>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="px-3 py-1 rounded-xl bg-qp-emerald/20 text-qp-emerald border border-qp-emerald/40 text-xs font-bold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              {master.sync_status}
            </span>
            <span className="px-3 py-1 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim text-xs font-bold">
              Broker: {master.broker}
            </span>
          </div>
        </div>

        {/* Master Account Metrics Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs font-sans">
          <div className="p-3.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1">
            <span className="text-[10px] text-qp-text-dim uppercase">Master Available Margin</span>
            <div className="text-base font-bold text-[var(--qp-text)]">{formatINR(master.available_margin_inr)}</div>
            <span className="text-[10px] text-qp-text-dim">Capital Sizing Base</span>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--qp-surface)] border border-qp-emerald/30 space-y-1">
            <span className="text-[10px] text-qp-text-dim uppercase">Connected Slave Accounts</span>
            <div className="text-base font-bold text-qp-emerald">{activeSlavesCount} Slaves Active</div>
            <span className="text-[10px] text-qp-text-dim">Parallel Fan-Out Ready</span>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--qp-surface)] border border-qp-amber/30 space-y-1">
            <span className="text-[10px] text-qp-text-dim uppercase">Total Replications Executed</span>
            <div className="text-base font-bold text-qp-amber">{master.total_replications_executed} Orders</div>
            <span className="text-[10px] text-qp-text-dim">Low-Latency Average</span>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--qp-surface)] border border-qp-border/60 space-y-1">
            <span className="text-[10px] text-qp-text-dim uppercase">Target Execution Latency</span>
            <div className="text-base font-bold text-qp-text">—</div>
            <span className="text-[10px] text-qp-emerald">asyncio.gather Enabled</span>
          </div>
        </div>
      </div>

      {/* Slave Accounts Table & Emergency Controls */}
      <div className="bg-[var(--qp-surface)] border border-qp-border/60 rounded-2xl p-6 shadow-2xl space-y-5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-qp-border/60 pb-4">
          <div>
            <h3 className="text-base font-bold text-qp-text font-sans flex items-center gap-2">
              <Zap className="w-5 h-5 text-[var(--qp-text)]" />
              Connected Child Broker Accounts ({slaves.length})
            </h3>
            <p className="text-xs text-qp-text-dim mt-0.5">
              Sub-accounts mirroring master orders with proportional capital or fixed multiplier trade sizing.
            </p>
          </div>

          {/* Emergency Unlink All Button */}
          {confirmUnlinkAll ? (
            <div className="flex items-center gap-3">
              <span className="text-xs text-qp-rose font-bold">Unlink all sub-accounts?</span>
              <button
                type="button"
                onClick={handleUnlinkAll}
                className="px-3.5 py-1.5 rounded-xl bg-qp-rose text-qp-bg font-extrabold text-xs hover:bg-qp-rose/90 transition-all cursor-pointer shadow-lg shadow-qp-rose/30"
              >
                UNLINK ALL SLAVES NOW
              </button>
              <button
                type="button"
                onClick={() => setConfirmUnlinkAll(false)}
                className="text-xs text-qp-text-dim hover:text-qp-text"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmUnlinkAll(true)}
              className="px-4 py-2 rounded-xl bg-qp-rose/10 border border-qp-rose/40 text-qp-rose text-xs font-bold hover:bg-qp-rose hover:text-qp-bg transition-all cursor-pointer flex items-center gap-1.5"
            >
              <Unlink className="w-4 h-4" />
              <span>Unlink All Slaves</span>
            </button>
          )}
        </div>

        {/* Slaves Table */}
        <div className="overflow-x-auto rounded-xl border border-qp-border/60">
          <table className="w-full text-left text-xs font-sans border-collapse">
            <thead className="bg-[var(--qp-surface)] text-qp-text-dim uppercase text-[10px] tracking-wider border-b border-qp-border/60">
              <tr>
                <th className="p-3">Slave Account ID / Name</th>
                <th className="p-3">Broker Vault</th>
                <th className="p-3">Sizing Mode</th>
                <th className="p-3 text-right">Multiplier / Ratio</th>
                <th className="p-3 text-right">Available Margin (₹)</th>
                <th className="p-3 text-right">Avg Latency</th>
                <th className="p-3 text-center">Sync Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-qp-border/30">
              {slaves.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center">
                    <NoSearchResults
                      title="No Child Broker Accounts Linked"
                      description="Link your first slave Demat account to begin low-latency order mirroring across accounts."
                      actionLabel="Link Child Account"
                      onAction={() => setIsAddModalOpen(true)}
                    />
                  </td>
                </tr>
              ) : (
                slaves.map((slave) => {
                const ratioPct = ((slave.available_margin_inr / master.available_margin_inr) * 100).toFixed(0);

                return (
                  <tr key={slave.slave_id} className="hover:bg-[var(--qp-surface)]/60 transition-colors">
                    <td className="p-3 font-bold">
                      <span className="text-[var(--qp-text)] block">{slave.slave_id}</span>
                      <span className="text-[10px] text-qp-text-dim font-normal">{slave.slave_name}</span>
                    </td>

                    <td className="p-3 text-qp-text font-bold">{slave.broker}</td>

                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          slave.sizing_mode === 'PROPORTIONAL'
                            ? 'bg-zinc-800/50 text-[var(--qp-text)] border border-[var(--qp-border)]'
                            : 'bg-qp-amber/10 text-qp-amber border border-qp-amber/30'
                        }`}
                      >
                        {slave.sizing_mode}
                      </span>
                    </td>

                    <td className="p-3 text-right font-bold">
                      {slave.sizing_mode === 'PROPORTIONAL' ? `${ratioPct}% Capital (${(slave.available_margin_inr / master.available_margin_inr).toFixed(2)}x)` : `${slave.multiplier}x Fixed`}
                    </td>

                    <td className="p-3 text-right text-qp-emerald font-bold">{formatINR(slave.available_margin_inr)}</td>

                    <td className="p-3 text-right text-qp-text-dim">{slave.latency_avg_ms} ms</td>

                    <td className="p-3 text-center">
                      <span
                        className={`px-2.5 py-1 rounded-xl text-[10px] font-bold inline-flex items-center gap-1 ${
                          slave.sync_active
                            ? 'bg-qp-emerald/20 text-qp-emerald border border-qp-emerald/40'
                            : 'bg-qp-border text-qp-text-dim'
                        }`}
                      >
                        {slave.sync_active ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                        {slave.status}
                      </span>
                    </td>
                  </tr>
                );
              }))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Link New Slave Account Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 font-sans">
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-qp-border/60 pb-3">
              <h3 className="text-base font-bold text-qp-text font-sans flex items-center gap-2">
                <Plus className="w-5 h-5 text-[var(--qp-text)]" />
                Link New Child Slave Account
              </h3>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="text-qp-text-dim hover:text-qp-text"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="text-qp-text-dim block">Slave Account Name</label>
                <input
                  type="text"
                  value={newSlaveName}
                  onChange={(e) => setNewSlaveName(e.target.value)}
                  className="w-full bg-[var(--qp-surface)] border border-qp-border/60 rounded-xl px-3 py-2 text-qp-text font-bold focus:outline-none focus:border-[var(--qp-border)]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-qp-text-dim block">Broker Vault</label>
                <select
                  value={newBroker}
                  onChange={(e) => setNewBroker(e.target.value)}
                  className="w-full bg-[var(--qp-surface)] border border-qp-border/60 rounded-xl px-3 py-2 text-qp-text font-bold focus:outline-none"
                >
                  <option value="Zerodha Kite">Zerodha Kite</option>
                  <option value="DhanHQ">DhanHQ</option>
                  <option value="Zerodha">Zerodha</option>
                  <option value="Dhan">Dhan</option>
                  <option value="Alpaca">Alpaca</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-qp-text-dim block">Sizing Rule</label>
                  <select
                    value={newSizingMode}
                    onChange={(e) => setNewSizingMode(e.target.value as any)}
                    className="w-full bg-[var(--qp-surface)] border border-qp-border/60 rounded-xl px-3 py-2 text-qp-text font-bold focus:outline-none"
                  >
                    <option value="PROPORTIONAL">Proportional Capital</option>
                    <option value="FIXED_MULTIPLIER">Fixed Multiplier</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-qp-text-dim block">Available Margin (₹)</label>
                  <input
                    type="number"
                    value={newMargin}
                    onChange={(e) => setNewMargin(Number(e.target.value))}
                    className="w-full bg-[var(--qp-surface)] border border-qp-border/60 rounded-xl px-3 py-2 text-qp-emerald font-bold focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-qp-border/60">
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="text-xs text-qp-text-dim hover:text-qp-text"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddSlave}
                disabled={addingSlave}
                className="px-5 py-2.5 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg font-bold text-xs hover:bg-[var(--qp-text)] text-[var(--qp-surface)]/90 transition-all cursor-pointer shadow-lg shadow-none"
              >
                {addingSlave ? 'Linking Slave...' : 'Link Slave Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
