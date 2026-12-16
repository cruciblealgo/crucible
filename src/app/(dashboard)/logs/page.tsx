'use client';

import { useState, useEffect, useRef } from 'react';
import { Terminal as TerminalIcon, Play, Pause, Trash2, RefreshCw, Filter, Clock } from 'lucide-react';
import { UserManualModal } from '@/components/manual/UserManualModal';

interface TradeLog {
  id: string;
  timestamp: string;
  strategy: string;
  symbol: string;
  action: string;
  price: string;
  quantity: string;
  status: string;
  pnl?: string;
  message?: string;
  execution_type?: 'PAPER' | 'LIVE';
}

const STRATEGIES = [
  { id: 'all', name: 'All strategies' },
  { id: 'nifty-raider', name: 'Nifty Momentum Raider' },
  { id: 'vortex-options', name: 'Delta Neutral Theta Decay' },
  { id: 'mcx-crude', name: 'Black Gold Mean Reversion' },
  { id: 'spy-vwap', name: 'SPY Momentum VWAP Breakout' },
];

export default function Logs() {
  const [logs, setLogs] = useState<TradeLog[]>([]);
  const [filter, setFilter] = useState('all');
  const [isPaused, setIsPaused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [isManualOpen, setIsManualOpen] = useState(false);
  const terminalEndRef = useRef<HTMLDivElement>(null);

  const fetchLogs = async () => {
    try {
      const signal = typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(6000) : undefined;
      const url = `/api/logs?limit=40${filter !== 'all' ? `&strategy_id=${filter}` : ''}`;
      const res = await fetch(url, { signal });
      if (res.ok) {
        const data = await res.json();
        setLogs(data);
        setError(null);
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') setError('Unable to fetch execution logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
    if (isPaused) return;
    const interval = setInterval(fetchLogs, 4000);
    return () => clearInterval(interval);
  }, [filter, isPaused, refreshKey]);

  const getStatusColor = (status: string) => {
    switch (status.toUpperCase()) {
      case 'FILLED': return 'text-emerald-500';
      case 'PENDING': return 'text-amber-500';
      case 'REJECTED': return 'text-rose-500';
      case 'INFO': return 'text-[var(--qp-text-dim)]';
      default: return 'text-[var(--qp-text-muted)]';
    }
  };

  const getActionColor = (action: string) => {
    switch (action.toUpperCase()) {
      case 'BUY': return 'text-emerald-500 font-bold';
      case 'SELL': return 'text-rose-500 font-bold';
      case 'LIQUIDATE': return 'text-rose-500 font-bold';
      default: return 'text-[var(--qp-text-dim)]';
    }
  };

  return (
    <div className="w-full max-w-screen-xl mx-auto px-4 lg:px-8 py-6 font-sans space-y-5">

      {/* ── HEADER ─────────────────────────────────────────────── */}
      <div className="flex items-center justify-between pb-4 border-b border-[var(--qp-border)]">
        <div className="flex items-baseline gap-3">
          <h1 className="text-sm font-semibold text-[var(--qp-text)] tracking-tight">Execution Logs</h1>
          <span className={`text-[11px] font-sans inline-flex items-center gap-1 ${isPaused ? 'text-amber-500' : 'text-emerald-500'}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${isPaused ? 'bg-amber-500' : 'bg-emerald-500'}`} />
            {isPaused ? 'paused' : 'streaming'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {/* Strategy filter */}
          <div className="flex items-center gap-1.5 border border-[var(--qp-border)] rounded-md px-2.5 py-1.5 text-xs bg-[var(--qp-bg)]">
            <Filter className="w-3 h-3 text-[var(--qp-text-dim)]" />
            <select
              value={filter}
              onChange={(e) => { setFilter(e.target.value); setLoading(true); }}
              className="bg-transparent text-xs font-sans text-[var(--qp-text)] focus:outline-none cursor-pointer"
            >
              {STRATEGIES.map(s => (
                <option key={s.id} value={s.id} className="bg-[var(--qp-surface)] text-[var(--qp-text)]">{s.name}</option>
              ))}
            </select>
          </div>
          <button
            onClick={() => setIsPaused(!isPaused)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 border rounded-md text-xs font-medium transition-colors cursor-pointer ${
              isPaused ? 'border-amber-500/30 text-amber-500 hover:bg-amber-500/10' : 'border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
            }`}
          >
            {isPaused ? <><Play className="w-3 h-3" />Resume</> : <><Pause className="w-3 h-3" />Pause</>}
          </button>
          <button
            onClick={() => setLogs([])}
            className="flex items-center gap-1.5 px-2.5 py-1.5 border border-[var(--qp-border)] rounded-md text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            Clear
          </button>
          <button
            onClick={() => { setLoading(true); setRefreshKey(prev => prev + 1); }}
            className="text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* ── LOG TABLE ──────────────────────────────────────────── */}
      <div className="border border-[var(--qp-border)] rounded-md overflow-hidden">
        {/* Terminal chrome header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--qp-border)] bg-[var(--qp-surface)]">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500/70" />
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500/70" />
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/70" />
            <span className="text-[10px] font-sans text-[var(--qp-text-dim)] ml-2">stdout · execution telemetry</span>
          </div>
          <span className={`text-[10px] font-sans font-semibold ${isPaused ? 'text-amber-500' : 'text-emerald-500'}`}>
            {isPaused ? 'FEED PAUSED' : 'LIVE FEED'}
          </span>
        </div>

        {/* Content */}
        <div className="overflow-y-auto max-h-[600px] min-h-[300px] bg-[var(--qp-bg)] font-sans text-xs" ref={terminalEndRef}>
          {loading ? (
            <div className="py-20 flex items-center justify-center gap-2 text-[var(--qp-text-dim)]">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Linking output stream...</span>
            </div>
          ) : error ? (
            <div className="py-20 text-center space-y-3">
              <p className="text-rose-500 text-xs">[STREAM_ERROR] {error}</p>
              <button
                type="button"
                onClick={() => { setLoading(true); fetchLogs(); }}
                className="px-3 py-1.5 rounded-md border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
              >
                Reconnect
              </button>
            </div>
          ) : logs.length === 0 ? (
            <div className="py-20 text-center text-[var(--qp-text-dim)] text-[11px]">
              [SYSTEM] Awaiting execution signals...
            </div>
          ) : (
            <table className="w-full text-left">
              <thead className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] border-b border-[var(--qp-border)] sticky top-0 bg-[var(--qp-surface)]">
                <tr>
                  <th className="px-4 py-2">Time</th>
                  <th className="px-4 py-2">Strategy</th>
                  <th className="px-4 py-2">Symbol</th>
                  <th className="px-4 py-2">Action</th>
                  <th className="px-4 py-2 flex-1">Message</th>
                  <th className="px-4 py-2 text-right">P&amp;L</th>
                  <th className="px-4 py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qp-border)]/40">
                {logs.map((log) => {
                  const timeStr = new Date(log.timestamp).toLocaleTimeString('en-US', { hour12: false });
                  return (
                    <tr key={log.id} className="hover:bg-[var(--qp-surface-hover)] transition-colors">
                      <td className="px-4 py-2 text-[var(--qp-text-dim)] whitespace-nowrap flex items-center gap-1">
                        <Clock className="w-3 h-3 shrink-0" />
                        {timeStr}
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-1.5">
                          <span className={`truncate max-w-[120px] ${log.strategy === 'SYSTEM' ? 'text-[var(--qp-text-dim)]' : 'text-[var(--qp-text)]'}`}>
                            {log.strategy}
                          </span>
                          {log.strategy !== 'SYSTEM' && (
                            <span className={`text-[8px] font-bold px-1 py-0.5 rounded border leading-none ${
                              log.execution_type === 'PAPER' ? 'border-[var(--qp-border)] text-[var(--qp-text-dim)]' : 'border-rose-500/30 text-rose-500'
                            }`}>
                              {log.execution_type || 'LIVE'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2 text-[var(--qp-text-muted)] whitespace-nowrap">{log.symbol}</td>
                      <td className={`px-4 py-2 whitespace-nowrap ${getActionColor(log.action)}`}>{log.action}</td>
                      <td className="px-4 py-2 text-[var(--qp-text-dim)] max-w-[280px] truncate">
                        {log.message || `${log.action} ${log.quantity} @ ${log.price}`}
                      </td>
                      <td className={`px-4 py-2 text-right font-semibold whitespace-nowrap ${log.pnl ? (log.pnl.startsWith('+') ? 'text-emerald-500' : 'text-rose-500') : 'text-[var(--qp-text-dim)]'}`}>
                        {log.pnl || '—'}
                      </td>
                      <td className={`px-4 py-2 text-right font-semibold whitespace-nowrap ${getStatusColor(log.status)}`}>{log.status}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <UserManualModal isOpen={isManualOpen} onClose={() => setIsManualOpen(false)} initialSection="terminal" />
    </div>
  );
}
