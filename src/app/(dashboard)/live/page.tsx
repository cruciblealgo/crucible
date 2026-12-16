'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect } from 'react';
import { OctagonAlert, ShieldAlert, Activity, AlertTriangle, X, Search, RefreshCw } from 'lucide-react';
import { NoSearchResults } from '@/components/ui/NoSearchResults';
import { UserManualModal } from '@/components/manual/UserManualModal';
import { useAuth } from '@/components/providers/AuthProvider';
import { readLocalPaperDeployments } from '@/lib/account-workspace-client';

export interface DeployedStrategy {
  id: string;
  name: string;
  symbol: string;
  mode: 'PAPER' | 'LIVE_AUTO';
  pnl: number;
  pnl_pct: number;
  status: 'RUNNING' | 'PAUSED' | 'HALTED';
  pause_reason?: string;
  broker?: string;
  net_credit_pts?: number | null;
  net_credit?: number | null;
  capital?: number | null;
  legs?: any[];
  entry_price?: number | null;
  current_price?: number | null;
}

export interface OpenPosition {
  id: string;
  symbol: string;
  side: 'LONG' | 'SHORT';
  entry_price: number;
  current_price: number;
  qty: number;
  unrealized_pnl: number;
  unrealized_pnl_pct: number;
}

export interface OrderLogItem {
  timestamp: string;
  strategy_id: string;
  symbol: string;
  action: 'BUY' | 'SELL';
  quantity: number;
  price: number;
  status: 'FILLED' | 'PENDING' | 'CANCELLED' | 'HALTED';
}

export default function LiveOperationsPage() {
  const [strategies, setStrategies] = useState<DeployedStrategy[]>([]);
  const [positions, setPositions] = useState<OpenPosition[]>([]);
  const [orderLogs, setOrderLogs] = useState<OrderLogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showKillModal, setShowKillModal] = useState(false);
  const [confirmInput, setConfirmInput] = useState('');
  const [isKilling, setIsKilling] = useState(false);
  const [isHalted, setIsHalted] = useState(false);
  const [killNotice, setKillNotice] = useState<{ verified: boolean; message: string } | null>(null);
  const [logFilter, setLogFilter] = useState<'ALL' | 'FILLED' | 'PENDING' | 'HALTED'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [liveQuotes, setLiveQuotes] = useState<Record<string, { price: number; change: number; changePct: number }>>({});
  const { user, isLoading: isAuthLoading } = useAuth();
  const ownerId = user?.id || 'guest';

  const fetchLiveFleet = async () => {
    setError(null);
    try {
      let activeDeployments: any[] = [];
      try {
        const signal = typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(8000) : undefined;
        const res = await fetch('/api/deployments', { cache: 'no-store', signal });
        if (res.ok) {
          const json = await res.json();
          activeDeployments = json.deployments || [];
        }
      } catch {}

      // Combine with local session paper deployments
      const localBots = readLocalPaperDeployments(user?.id || null)
        .filter((bot) => bot.ownerId === ownerId);

      const combinedMap = new Map();
      activeDeployments.forEach((d: any) => combinedMap.set(d.id, d));
      localBots.forEach((d: any) => {
        if (!combinedMap.has(d.id)) {
          combinedMap.set(d.id, d);
        }
      });

      const allFleet = Array.from(combinedMap.values());

      setStrategies(allFleet.map((d: any) => ({
        id: d.id || 'DEP-1',
        name: d.strategy_name || 'Quant Strategy',
        symbol: d.asset || d.symbol || 'NIFTY50',
        mode: d.mode === 'LIVE' || d.mode === 'LIVE_AUTO' ? 'LIVE_AUTO' : 'PAPER',
        pnl: Number(d.live_pnl || 0),
        pnl_pct: Number(d.pnl_pct || 0),
        status: d.status === 'ACTIVE' ? 'RUNNING' : d.status === 'HALTED' ? 'HALTED' : 'PAUSED',
        pause_reason: d.pause_reason,
        broker: d.broker,
        net_credit_pts: d.net_credit_pts != null ? Number(d.net_credit_pts) : null,
        net_credit: d.net_credit != null ? Number(d.net_credit) : null,
        capital: d.capital != null ? Number(d.capital) : null,
        legs: d.legs || null,
      })));

      const openPosList: OpenPosition[] = [];
      allFleet.forEach((d: any) => {
        if (d.position_source && d.position_source !== 'BROKER_RECONCILED' && d.position_source !== 'PAPER_ENGINE') return;
        if (d.current_position) {
          const side = (d.current_position.side === 'SHORT' || d.current_position.side === 'SELL') ? 'SHORT' : 'LONG';
          const entryPrice = Number(d.current_position.entry_price ?? 0);
          const currentPrice = Number(d.current_position.current_price ?? entryPrice);
          const unrealizedPnl = Number(d.current_position.unrealized_pnl ?? 0);
          openPosList.push({
            id: `pos-${d.id}`,
            symbol: d.asset || d.symbol || 'NIFTY50',
            side, qty: Number(d.current_position.qty || 1),
            entry_price: entryPrice, current_price: currentPrice,
            unrealized_pnl: unrealizedPnl,
            unrealized_pnl_pct: entryPrice > 0 ? +((currentPrice - entryPrice) / entryPrice * 100).toFixed(2) : 0,
          });
        }
      });
      setPositions(openPosList);
    } catch (e: any) {
      if (e?.name !== 'AbortError') setError(e.message || 'Unable to sync live feeds.');
    } finally { setIsLoading(false); }
  };

  useEffect(() => {
    if (isAuthLoading) return;
    setStrategies([]);
    setPositions([]);
    fetchLiveFleet();
    const interval = setInterval(fetchLiveFleet, 6000);

    const onAdded = () => {
      fetchLiveFleet();
    };
    window.addEventListener('crucible_deployment_added', onAdded);

    return () => {
      clearInterval(interval);
      window.removeEventListener('crucible_deployment_added', onAdded);
    };
  }, [ownerId, isAuthLoading]);

  // Poll live ticks for market quotes
  useEffect(() => {
    if (strategies.length === 0) return;
    const symbols = Array.from(new Set(strategies.map((s) => s.symbol || 'NIFTY50')));
    let isMounted = true;

    const pollTicks = async () => {
      const updates: Record<string, { price: number; change: number; changePct: number }> = {};
      await Promise.all(
        symbols.map(async (sym) => {
          try {
            const res = await fetch(`/api/chart/live-tick?symbol=${encodeURIComponent(sym)}`);
            if (res.ok) {
              const tick = await res.json();
              if (tick?.price) {
                updates[sym] = {
                  price: tick.price,
                  change: tick.change || 0,
                  changePct: tick.changePct || 0,
                };
              }
            }
          } catch {}
        })
      );
      if (isMounted && Object.keys(updates).length > 0) {
        setLiveQuotes((prev) => ({ ...prev, ...updates }));
      }
    };

    pollTicks();
    const tickInterval = setInterval(pollTicks, 3500);
    return () => {
      isMounted = false;
      clearInterval(tickInterval);
    };
  }, [strategies.length]);

  const handleExecuteKillSwitch = async () => {
    setIsKilling(true);
    setError(null);
    try {
      const response = await fetch('/api/broker/killswitch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ broker_name: 'ALL', reason: 'Emergency Kill Switch' }),
      });
      const result = await response.json().catch(() => null);
      const verified = response.ok && result?.success === true && result?.code === 'KILL_SWITCH_VERIFIED';
      setIsHalted(verified);
      setKillNotice({
        verified,
        message: verified
          ? 'Broker positions and open orders were reconciled. Trading is halted.'
          : result?.message || result?.error || 'Kill switch could not be verified. Check every connected broker manually; displayed positions may be stale.',
      });
      if (!verified) {
        setError('Liquidation or order cancellation is incomplete or unverified. Do not assume the account is flat.');
      }
      await fetchLiveFleet();
    } catch {
      setIsHalted(false);
      setKillNotice({
        verified: false,
        message: 'Kill switch request failed. Check every connected broker manually; no liquidation or cancellation is confirmed.',
      });
      setError('Kill switch request failed. No broker outcome is confirmed.');
    } finally {
      setIsKilling(false);
      setShowKillModal(false);
      setConfirmInput('');
    }
  };

  const filteredLogs = orderLogs.filter((log) => {
    const matchSearch = !searchTerm || log.strategy_id.toLowerCase().includes(searchTerm.toLowerCase()) || log.symbol.toLowerCase().includes(searchTerm.toLowerCase());
    return matchSearch && (logFilter === 'ALL' || log.status === logFilter);
  });

  const runningCount = strategies.filter((s) => s.status === 'RUNNING').length;

  return (
    <div className="w-full max-w-screen-xl mx-auto px-4 lg:px-8 py-6 font-sans space-y-5">

      {/* ── HEADER ─────────────────────────────────────────────── */}
      <div className="flex items-center justify-between pb-4 border-b border-[var(--qp-border)]">
        <div className="flex items-baseline gap-3">
          <h1 className="text-sm font-semibold text-[var(--qp-text)] tracking-tight">Live Monitor</h1>
          <span className={`text-[11px] font-sans inline-flex items-center gap-1 ${runningCount > 0 ? 'text-emerald-500' : 'text-[var(--qp-text-dim)]'}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${runningCount > 0 ? 'bg-emerald-500' : 'bg-[var(--qp-text-dim)]'}`} />
            {runningCount} running
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={fetchLiveFleet} className="text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition cursor-pointer" title="Refresh">
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setShowKillModal(true)}
            className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-sans font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <OctagonAlert className="w-3.5 h-3.5" />
            KILL SWITCH
          </button>
        </div>
      </div>

      {/* ── KILL SWITCH OUTCOME ────────────────────────────────── */}
      {killNotice && (
        <div className={`px-4 py-3 border rounded-md text-xs flex items-center gap-2.5 ${killNotice.verified ? 'border-rose-500/30 bg-rose-500/5 text-rose-500' : 'border-amber-500/40 bg-amber-500/5 text-amber-500'}`}>
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <div>
            <span className="font-bold uppercase tracking-wider block">
              {killNotice.verified ? 'Emergency hard-stop verified' : 'Manual broker review required'}
            </span>
            <span className="text-[var(--qp-text-dim)]">{killNotice.message}</span>
          </div>
        </div>
      )}

      {/* ── STRATEGIES + POSITIONS GRID ────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-[2fr_3fr] gap-4">
        {/* Strategies */}
        <div className="border border-[var(--qp-border)] rounded-md overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--qp-border)] bg-[var(--qp-surface)]">
            <span className="text-xs font-semibold text-[var(--qp-text)]">Active strategies</span>
            <span className="text-[10px] font-sans text-[var(--qp-text-dim)]">{strategies.filter(s => s.status === 'RUNNING').length} running</span>
          </div>
          {strategies.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-[var(--qp-text-dim)]">No strategies deployed.</div>
          ) : (
            <div className="divide-y divide-[var(--qp-border)]">
              {strategies.map((strat) => {
                const quote = liveQuotes[strat.symbol];
                return (
                  <div key={strat.id} className="flex items-center justify-between px-4 py-3 hover:bg-[var(--qp-surface-hover)] transition-colors">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-[var(--qp-text)] truncate">{strat.name}</span>
                        <span className="text-[9px] font-sans px-1.5 py-0.5 rounded border border-[var(--qp-border)] text-[var(--qp-text-dim)]">{strat.symbol}</span>
                        {strat.net_credit_pts != null && (
                          <span className="text-[10px] font-sans text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                            ⚡ {strat.net_credit_pts > 0 ? '+' : ''}{strat.net_credit_pts.toFixed(1)} pts Credit
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 mt-1 text-[10px] font-sans">
                        <span className="text-[var(--qp-text-dim)]">{strat.mode}</span>
                        <span className={`font-semibold flex items-center gap-1 ${strat.pnl >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          {strat.pnl >= 0 ? '+' : ''}₹{strat.pnl.toLocaleString('en-IN')} ({strat.pnl_pct}%)
                        </span>
                        {quote?.price ? (
                          <span className="text-zinc-400 border-l border-[var(--qp-border)] pl-2">
                            LTP: ₹{quote.price.toLocaleString('en-IN')}
                            <span className={`ml-1 font-semibold ${quote.change >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              ({quote.change >= 0 ? '+' : ''}{quote.changePct.toFixed(2)}%)
                            </span>
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="shrink-0 ml-3">
                      {strat.pause_reason === 'BROKER_RECONNECT_NEEDED' ? (
                        <button
                          onClick={() => window.open(`/api/broker/oauth/authorize?broker=${(strat.broker || 'DHAN').toUpperCase()}`, `reconnect`, 'width=600,height=750')}
                          className="px-2 py-1 rounded border border-amber-500/30 text-[10px] font-bold text-amber-500 hover:bg-amber-500/10 transition cursor-pointer"
                        >
                          Reconnect
                        </button>
                      ) : (
                        <span className={`inline-flex items-center gap-1 text-[10px] font-sans font-semibold ${
                          strat.status === 'RUNNING' ? 'text-emerald-500' : strat.status === 'PAUSED' ? 'text-amber-500' : 'text-rose-500'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${strat.status === 'RUNNING' ? 'bg-emerald-500' : strat.status === 'PAUSED' ? 'bg-amber-500' : 'bg-rose-500'}`} />
                          {strat.status}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Open Positions */}
        <div className="border border-[var(--qp-border)] rounded-md overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--qp-border)] bg-[var(--qp-surface)]">
            <span className="text-xs font-semibold text-[var(--qp-text)]">Open positions</span>
            <span className="text-[10px] font-sans text-[var(--qp-text-dim)]">{positions.length} positions</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-sans min-w-[500px]">
              <thead className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] border-b border-[var(--qp-border)] font-medium bg-[var(--qp-surface)]">
                <tr>
                  <th className="px-4 py-2.5">Symbol</th>
                  <th className="px-4 py-2.5">Side</th>
                  <th className="px-4 py-2.5 text-right">Qty</th>
                  <th className="px-4 py-2.5 text-right">Entry</th>
                  <th className="px-4 py-2.5 text-right">LTP</th>
                  <th className="px-4 py-2.5 text-right">Unreal. P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qp-border)]">
                {positions.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-10 text-center text-[var(--qp-text-dim)]">No open positions — flat.</td></tr>
                ) : positions.map((pos) => {
                  const quote = liveQuotes[pos.symbol];
                  const liveLtp = quote?.price ?? pos.current_price;
                  const livePnl = pos.side === 'LONG' ? (liveLtp - pos.entry_price) * pos.qty : (pos.entry_price - liveLtp) * pos.qty;
                  const livePnlPct = pos.entry_price > 0 ? (livePnl / (pos.entry_price * pos.qty)) * 100 : 0;
                  return (
                    <tr key={pos.id} className="hover:bg-[var(--qp-surface-hover)] transition-colors">
                      <td className="px-4 py-3 font-semibold text-[var(--qp-text)]">{pos.symbol}</td>
                      <td className="px-4 py-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${pos.side === 'LONG' ? 'border-emerald-500/30 text-emerald-500' : 'border-rose-500/30 text-rose-500'}`}>{pos.side}</span>
                      </td>
                      <td className="px-4 py-3 text-right text-[var(--qp-text)]">{pos.qty}</td>
                      <td className="px-4 py-3 text-right text-[var(--qp-text-muted)]">₹{pos.entry_price}</td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--qp-text)]">₹{liveLtp.toLocaleString('en-IN')}</td>
                      <td className={`px-4 py-3 text-right font-bold tabular-nums ${livePnl >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                        {livePnl >= 0 ? '+' : ''}₹{livePnl.toLocaleString('en-IN')} ({livePnlPct.toFixed(2)}%)
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ── ORDER LOG ──────────────────────────────────────────── */}
      <div className="border border-[var(--qp-border)] rounded-md overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--qp-border)] bg-[var(--qp-surface)]">
          <span className="text-xs font-semibold text-[var(--qp-text)]">Execution log</span>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--qp-text-dim)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Search..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 pr-3 py-1.5 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] text-xs text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)] focus:outline-none focus:border-[var(--qp-border-hover)] transition w-32 font-sans"
              />
            </div>
            <div className="flex items-center border border-[var(--qp-border)] rounded overflow-hidden text-[10px] font-sans">
              {(['ALL', 'FILLED', 'PENDING', 'HALTED'] as const).map((f) => (
                <button key={f} type="button" onClick={() => setLogFilter(f)}
                  className={`px-2.5 py-1.5 transition cursor-pointer ${logFilter === f ? 'bg-[var(--qp-text)] text-[var(--qp-surface)]' : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)]'}`}>
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-sans min-w-[600px]">
            <thead className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] border-b border-[var(--qp-border)] font-medium bg-[var(--qp-surface)]">
              <tr>
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Strategy</th>
                <th className="px-4 py-2.5">Symbol</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5 text-right">Qty</th>
                <th className="px-4 py-2.5 text-right">Price</th>
                <th className="px-4 py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--qp-border)]">
              {filteredLogs.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-10">
                  <NoSearchResults
                    query={searchTerm}
                    title="No orders match filter"
                    description={searchTerm ? `No events match "${searchTerm}".` : `No ${logFilter} order events this session.`}
                    onClear={() => { setSearchTerm(''); setLogFilter('ALL'); }}
                  />
                </td></tr>
              ) : filteredLogs.map((log, idx) => (
                <tr key={idx} className="hover:bg-[var(--qp-surface-hover)] transition-colors">
                  <td className="px-4 py-3 text-[var(--qp-text-dim)] whitespace-nowrap">{log.timestamp}</td>
                  <td className="px-4 py-3 text-[var(--qp-text)] font-semibold">{log.strategy_id}</td>
                  <td className="px-4 py-3 text-[var(--qp-text-muted)]">{log.symbol}</td>
                  <td className="px-4 py-3">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${log.action === 'BUY' ? 'border-emerald-500/30 text-emerald-500' : 'border-rose-500/30 text-rose-500'}`}>{log.action}</span>
                  </td>
                  <td className="px-4 py-3 text-right text-[var(--qp-text)]">{log.quantity}</td>
                  <td className="px-4 py-3 text-right text-[var(--qp-text)] tabular-nums">₹{log.price.toLocaleString('en-IN')}</td>
                  <td className={`px-4 py-3 text-right font-bold ${log.status === 'FILLED' ? 'text-emerald-500' : log.status === 'PENDING' ? 'text-amber-500' : log.status === 'HALTED' ? 'text-rose-500' : 'text-[var(--qp-text-dim)]'}`}>
                    {log.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── KILL SWITCH MODAL ──────────────────────────────────── */}
      {showKillModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="bg-[var(--qp-surface)] border border-rose-500/50 rounded-md w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-rose-500/30">
              <div className="flex items-center gap-2.5 text-rose-500">
                <OctagonAlert className="w-5 h-5" />
                <h2 className="text-sm font-bold uppercase tracking-wider">Emergency Kill Switch</h2>
              </div>
              <button type="button" onClick={() => setShowKillModal(false)} className="text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="px-4 py-3 border border-rose-500/30 bg-rose-500/5 rounded text-xs text-[var(--qp-text)] space-y-1">
                <div className="flex items-center gap-2 text-rose-500 font-bold uppercase">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Emergency Risk Control Notice
                </div>
                <p className="text-[var(--qp-text-dim)] leading-relaxed">Requests cancellation and liquidation across supported connected brokers and halts strategy execution. Completion is shown only after broker reconciliation; otherwise manual review is required.</p>
              </div>
              <div>
                <label className="block text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium mb-1.5">
                  Type <span className="text-rose-500 font-bold">KILL</span> to confirm:
                </label>
                <input
                  type="text"
                  placeholder="KILL"
                  value={confirmInput}
                  onChange={(e) => setConfirmInput(e.target.value.toUpperCase())}
                  className="w-full border border-rose-500/30 rounded-md px-3 py-2 text-xs font-sans font-bold text-rose-500 bg-[var(--qp-bg)] placeholder:text-[var(--qp-text-dim)] focus:outline-none focus:border-rose-500 text-center tracking-widest"
                />
              </div>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setShowKillModal(false)} className="flex-1 py-2.5 rounded-md border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] font-medium cursor-pointer">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExecuteKillSwitch}
                  disabled={confirmInput !== 'KILL' || isKilling}
                  className="flex-1 py-2.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs uppercase tracking-wider cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isKilling ? 'Stopping...' : 'Confirm Hard Stop'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <UserManualModal isOpen={isManualOpen} onClose={() => setIsManualOpen(false)} initialSection="live" />
    </div>
  );
}
