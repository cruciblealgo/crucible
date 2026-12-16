'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { AlertOctagon, RefreshCw, ShieldCheck } from 'lucide-react';
import { ConnectBrokerButton } from '@/components/broker/ConnectBrokerButton';

import { getCachedFiiDii, setCachedFiiDii, type FiiDiiFlowDay as FlowDay } from '@/lib/marketDataCache';

export function FIIDIIFlowChart({ hasBroker }: { hasBroker: boolean }) {
  const [days, setDays] = useState(30);
  const [flows, setFlows] = useState<FlowDay[]>(() => getCachedFiiDii(30) || []);
  const [loading, setLoading] = useState<boolean>(() => !getCachedFiiDii(30));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const cached = getCachedFiiDii(days);
    if (cached && cached.length > 0) {
      setFlows(cached);
      setLoading(false);
      // Silently revalidate in the background without clearing or flashing
      fetchFlows(true);
    } else {
      fetchFlows(false);
    }

    // FII/DII is daily clearing data — refresh every 5 minutes rather than 15s
    const interval = setInterval(() => fetchFlows(true), 300000);
    return () => clearInterval(interval);
  }, [days]);

  async function fetchFlows(isSilent = false) {
    if (!isSilent && flows.length === 0) {
      setLoading(true);
    }
    if (!isSilent) {
      setError(null);
    }
    try {
      const resp = await fetch(`/api/market-intelligence?endpoint=fii-dii-flows&days=${days}`);
      const data = await resp.json();
      if (!resp.ok) {
        if (flows.length === 0) {
          setError(data.error || `Failed to fetch FII/DII records (${resp.status})`);
          setFlows([]);
        }
      } else {
        const flowList = data.flows || [];
        setFlows(flowList);
        setCachedFiiDii(flowList, days);
        setError(null);
      }
    } catch (err: any) {
      if (flows.length === 0) {
        setError(err.message || 'FII/DII data provider connection timed out.');
        setFlows([]);
      }
    } finally {
      setLoading(false);
    }
  }

  const maxAbs = useMemo(() => {
    if (!flows.length) return 1;
    return Math.max(
      ...flows.map(f => Math.max(Math.abs(f.fii_net_buy_crores || 0), Math.abs(f.dii_net_buy_crores || 0)))
    );
  }, [flows]);

  const cumulativeFII = useMemo(() => {
    let sum = 0;
    return flows.map(f => { sum += f.fii_net_buy_crores || 0; return sum; });
  }, [flows]);

  const cumulativeDII = useMemo(() => {
    let sum = 0;
    return flows.map(f => { sum += f.dii_net_buy_crores || 0; return sum; });
  }, [flows]);

  if (loading) return <div className="text-[var(--qp-text-muted)] text-center py-8">Loading real-time institutional flows...</div>;

  if (error) {
    if (error === 'NO_BROKER_CONNECTED') {
      return (
        <div className="p-6 rounded-xl border border-zinc-700/60 bg-zinc-200 text-zinc-900/5 text-center space-y-3">
          <div className="flex items-center justify-center gap-2 text-zinc-400 font-bold">
            <ShieldCheck className="w-5 h-5" />
            <span>Broker Connection Required</span>
          </div>
          <p className="text-xs text-[var(--qp-text-muted)] font-sans max-w-lg mx-auto">
            Connect your broker API keys to access live FII/DII institutional flow data.
          </p>
          <div className="pt-1">
            <ConnectBrokerButton
              href="/brokers"
              size="sm"
              variant="subtle"
              showAuthStatus
            />
          </div>
        </div>
      );
    }
    return (
      <div className="p-6 rounded-xl bg-rose-500/10 border border-rose-500/30 text-center space-y-3">
        <div className="flex items-center justify-center gap-2 text-rose-500 font-bold">
          <AlertOctagon className="w-5 h-5" />
          <span>FII/DII Feed Error</span>
        </div>
        <p className="text-xs text-[var(--qp-text-muted)] font-sans max-w-lg mx-auto">
          {error}
        </p>
        <button
          onClick={() => fetchFlows()}
          className="px-4 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-bold hover:bg-rose-600 transition inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry Live Fetch</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-[var(--qp-text)]">FII / DII Daily Flows</h3>
          <p className="text-[10px] font-sans text-[var(--qp-text-muted)]">Official NSE Clearing Daily Trading Reports (Cash Segment)</p>
        </div>
        <div className="flex gap-1">
          {[15, 30, 60].map(d => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`px-2 py-1 text-xs rounded ${
                days === d
                  ? 'bg-zinc-200 text-zinc-900 text-black font-bold'
                  : 'bg-[var(--qp-bg)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
              }`}
            >
              {d}D
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="flex min-w-[560px] flex-col">
          <div className="flex h-32 items-end gap-1 border-b border-[var(--qp-border)]">
            {flows.map(flow => {
              const fii = flow.fii_net_buy_crores || 0;
              const dii = flow.dii_net_buy_crores || 0;
              return (
                <div key={`${flow.snapshot_date}-buy`} className="flex h-full min-w-[18px] flex-1 items-end justify-center gap-0.5" title={`${flow.snapshot_date}: FII ${fii >= 0 ? '+' : '−'}₹${Math.abs(fii).toFixed(0)} Cr, DII ${dii >= 0 ? '+' : '−'}₹${Math.abs(dii).toFixed(0)} Cr`}>
                  <div className={`w-2 rounded-t-sm ${fii >= 0 ? 'bg-emerald-500/80' : ''}`} style={{ height: `${Math.min(Math.abs(fii) / maxAbs * 100, 100)}%` }} />
                  <div className={`w-2 rounded-t-sm ${dii >= 0 ? 'bg-sky-400/80' : ''}`} style={{ height: `${Math.min(Math.abs(dii) / maxAbs * 100, 100)}%` }} />
                </div>
              );
            })}
          </div>
          <div className="flex h-32 items-start gap-1">
            {flows.map(flow => {
              const fii = flow.fii_net_buy_crores || 0;
              const dii = flow.dii_net_buy_crores || 0;
              return (
                <div key={`${flow.snapshot_date}-sell`} className="flex h-full min-w-[18px] flex-1 items-start justify-center gap-0.5" title={`${flow.snapshot_date}: FII ${fii >= 0 ? '+' : '−'}₹${Math.abs(fii).toFixed(0)} Cr, DII ${dii >= 0 ? '+' : '−'}₹${Math.abs(dii).toFixed(0)} Cr`}>
                  <div className={`w-2 rounded-b-sm ${fii < 0 ? 'bg-rose-500/80' : ''}`} style={{ height: `${Math.min(Math.abs(fii) / maxAbs * 100, 100)}%` }} />
                  <div className={`w-2 rounded-b-sm ${dii < 0 ? 'bg-amber-400/80' : ''}`} style={{ height: `${Math.min(Math.abs(dii) / maxAbs * 100, 100)}%` }} />
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex gap-1 text-[10px] text-[var(--qp-text-muted)]">
            {flows.map(flow => <span key={`${flow.snapshot_date}-date`} className="min-w-[18px] flex-1 -rotate-45 whitespace-nowrap">{flow.snapshot_date.slice(5)}</span>)}
          </div>
        </div>
      </div>

      {/* Legend & Cumulative Stats */}
      <div className="flex flex-wrap items-center justify-between text-xs font-sans pt-1">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <div className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
            <span className="text-[var(--qp-text-muted)]">FII Net Buy</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-2.5 h-2.5 rounded-sm bg-rose-500" />
            <span className="text-[var(--qp-text-muted)]">FII Net Sell</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-2.5 h-2.5 rounded-sm bg-zinc-200 text-zinc-900" />
            <span className="text-[var(--qp-text-muted)]">DII Net</span>
          </div>
        </div>

        <div className="flex items-center gap-4">
          {cumulativeFII.length > 0 && (
            <span className="text-[var(--qp-text-muted)]">
              Cumulative FII ({days}D):{' '}
              <strong className={cumulativeFII[cumulativeFII.length - 1] >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                ₹{(cumulativeFII[cumulativeFII.length - 1] / 1000).toFixed(1)}k Cr
              </strong>
            </span>
          )}
          {cumulativeDII.length > 0 && (
            <span className="text-[var(--qp-text-muted)]">
              Cumulative DII ({days}D):{' '}
              <strong className={cumulativeDII[cumulativeDII.length - 1] >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                ₹{(cumulativeDII[cumulativeDII.length - 1] / 1000).toFixed(1)}k Cr
              </strong>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
