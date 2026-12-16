'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, Plus, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { US_RESEARCH_INSTRUMENTS } from '@/lib/market-data/us-instruments';
import { parseUsPortfolioContractShape } from '@/lib/execution/us-portfolio-contract-core';

type Asset = { symbol: string; weightPct: number };
type Result = { error?: string; [key: string]: any };

const STARTERS = [{ symbol: 'SPY', weightPct: 60 }, { symbol: 'AGG', weightPct: 40 }];
const fixed = (value: unknown) => typeof value === 'number' ? value.toLocaleString(undefined, { maximumFractionDigits: 4 }) : 'Unavailable';

export function UsPortfolioStudio() {
  const [assets, setAssets] = useState<Asset[]>(STARTERS);
  const [cadence, setCadence] = useState<'MONTHLY' | 'QUARTERLY'>('MONTHLY');
  const [drift, setDrift] = useState(5);
  const [cashReserve, setCashReserve] = useState(2);
  const [minimumTrade, setMinimumTrade] = useState(100);
  const [capital, setCapital] = useState(100000);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawAssets = params.get('assets');
    if (rawAssets) {
      const parsed = rawAssets.split(',').map(part => {
        const [sym, wt] = part.split(':');
        return { symbol: (sym || '').trim().toUpperCase(), weightPct: Number(wt) };
      }).filter(a => a.symbol && Number.isFinite(a.weightPct) && a.weightPct > 0);
      if (parsed.length >= 2) setAssets(parsed.slice(0, 5));
    }
    const c = params.get('cadence')?.toUpperCase();
    if (c === 'QUARTERLY' || c === 'MONTHLY') setCadence(c);
    const d = Number(params.get('drift'));
    if (Number.isFinite(d) && d > 0 && d <= 100) setDrift(d);
    const cap = Number(params.get('capital'));
    if (Number.isFinite(cap) && cap >= 100) setCapital(cap);
  }, []);
  const [period, setPeriod] = useState('1Y');
  const [feed, setFeed] = useState<'sip' | 'iex'>('sip');
  const [portfolioId] = useState(crypto.randomUUID());
  const [strategyId, setStrategyId] = useState(crypto.randomUUID());
  const [revision, setRevision] = useState(1);
  const [irHash, setIrHash] = useState('');
  const [snapshots, setSnapshots] = useState<Record<string, string>>({});
  const [availableSnapshots, setAvailableSnapshots] = useState<Record<string, any[]>>({});
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const total = useMemo(() => assets.reduce((sum, asset) => sum + asset.weightPct, 0), [assets]);
  const approvalClosed = result?.batch?.status !== 'AWAITING_APPROVAL' || !result?.plan?.approval?.expires_at || Date.parse(result.plan.approval.expires_at) <= Date.now();
  const draftSignature = JSON.stringify({ portfolioId, strategyId, revision, irHash, assets, cadence, drift, cashReserve, minimumTrade });
  React.useEffect(() => { setResult(null); }, [draftSignature]);

  const contract = () => parseUsPortfolioContractShape({
    schema_version: '1.0.0', portfolio_id: portfolioId,
    strategy_id: strategyId, strategy_revision: revision, strategy_ir_hash: irHash,
    currency: 'USD', assets: assets.map(asset => ({ instrument_id: `US:${asset.symbol}`, target_weight: asset.weightPct / 100 })),
    rebalance: { cadence, drift_threshold_pct: drift, order_type: 'MARKET', time_in_force: 'DAY', fill_policy: 'NEXT_SESSION_OPEN', execution_approval: 'EXPLICIT_PLAN_APPROVAL' },
    sizing: { quantity: 'WHOLE_SHARES', cash_reserve_pct: cashReserve, minimum_trade_usd: minimumTrade, short_selling: false, leverage: false, fractional_orders: false },
    data_policy: { adjustment: 'raw', missing_data: 'FAIL_CLOSED', corporate_actions_required: true, delistings_required: true, point_in_time_universe: false },
  });

  React.useEffect(() => {
    const controller = new AbortController();
    void Promise.all(assets.map(async asset => {
      if (availableSnapshots[asset.symbol]) return;
      const response = await fetch(`/api/market-data/us/snapshots?symbol=${encodeURIComponent(asset.symbol)}`, { signal: controller.signal, cache: 'no-store' });
      const data = await response.json().catch(() => null);
      if (response.ok && data?.success) {
        const list = data.snapshots || [];
        setAvailableSnapshots(current => ({ ...current, [asset.symbol]: list }));
        if (list.length > 0) {
          setSnapshots(current => current[asset.symbol] ? current : { ...current, [asset.symbol]: list[0].snapshot_id });
        }
      }
    })).catch(() => { if (!controller.signal.aborted) setResult({ error: 'Verified snapshot metadata is unavailable. No backtest is enabled.' }); });
    return () => controller.abort();
  }, [assets.map(asset => asset.symbol).join(',')]);

  const call = async (action: 'backtest' | 'preview' | 'approve' | 'execute') => {
    setLoading(action); setResult(null);
    try {
      const parsed = contract();
      if (action === 'backtest' && assets.some(asset => !snapshots[asset.symbol])) throw new Error('Enter a verified server-issued snapshot ID for every instrument.');
      
      let url = '/api/us/portfolio/backtest';
      let method = 'POST';
      let bodyData: any = {};

      if (action === 'backtest') {
        bodyData = {
          portfolio_contract: parsed, strategy_id: strategyId, strategy_revision: revision,
          initial_capital_usd: capital, period,
          snapshot_references: assets.map(asset => ({ instrument_id: `US:${asset.symbol}`, snapshot_id: snapshots[asset.symbol] })),
        };
      } else if (action === 'preview') {
        url = '/api/us/paper/rebalance';
        bodyData = { portfolio_contract: parsed, feed };
      } else if (action === 'approve') {
        url = '/api/us/paper/rebalance/approve';
        bodyData = { plan_id: result?.plan?.plan_id, plan_hash: result?.plan?.plan_hash, state_version: result?.batch?.state_version };
      } else if (action === 'execute') {
        url = '/api/us/paper/rebalance';
        method = 'PUT';
        bodyData = { plan_id: result?.plan?.plan_id, plan_hash: result?.plan?.plan_hash, state_version: result?.batch?.state_version };
      }

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyData),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) throw new Error(data?.error || 'The request failed. No result or broker order was confirmed.');
      setResult(data);
    } catch (error) {
      setResult({ error: error instanceof Error ? error.message : 'Request failed.' });
    } finally { setLoading(null); }
  };

  return <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 text-[var(--qp-text)] sm:px-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><Link href="/portfolio" className="mb-3 inline-flex items-center gap-2 text-xs text-[var(--qp-text-muted)]"><ArrowLeft className="h-4 w-4" /> Portfolio</Link><h1 className="text-2xl font-semibold tracking-tight">US stock & ETF portfolio research</h1><p className="mt-2 max-w-3xl text-sm text-[var(--qp-text-muted)]">Fixed 2–5 instrument, long-only, whole-share portfolios. Authentic LEAN historical evidence and user-owned Alpaca PAPER previews; no illustrative performance or internal order simulator.</p></div>
      <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs text-amber-600 dark:text-amber-400">Operational verification required</span>
    </div>
    <section className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-5">
      <div className="flex items-center justify-between"><h2 className="font-medium">Target allocation</h2><button type="button" className="text-xs text-[var(--qp-text-muted)]" onClick={() => { const equal = Math.floor(10000 / assets.length) / 100; setAssets(assets.map((asset, index) => ({ ...asset, weightPct: index === assets.length - 1 ? 100 - equal * (assets.length - 1) : equal }))); }}>Equal weight</button></div>
      <div className="mt-4 space-y-3">{assets.map((asset, index) => <div key={`${index}-${asset.symbol}`} className="grid gap-3 sm:grid-cols-[1fr_8rem_10rem_2rem] sm:items-end">
        <label className="text-xs">Instrument<select className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2" value={asset.symbol} onChange={event => setAssets(assets.map((item, i) => i === index ? { ...item, symbol: event.target.value } : item))}>{US_RESEARCH_INSTRUMENTS.map(instrument => <option key={instrument.symbol} value={instrument.symbol}>{instrument.symbol} · {instrument.securityType === 'ETF' ? 'ETF' : 'Common stock'} · {instrument.listingVenue}</option>)}</select></label>
        <label className="text-xs">Weight (%)<input aria-label={`${asset.symbol} weight`} type="number" min="0.01" max="100" step="0.01" className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2" value={asset.weightPct} onChange={event => setAssets(assets.map((item, i) => i === index ? { ...item, weightPct: Number(event.target.value) } : item))} /></label>
        <label className="text-xs">Verified snapshot ID<input aria-label={`${asset.symbol} snapshot`} list={`snapshots-${asset.symbol}`} className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2 font-sans text-[10px]" value={snapshots[asset.symbol] || ''} onChange={event => setSnapshots({ ...snapshots, [asset.symbol]: event.target.value.trim() })} placeholder="Select or enter a server ID" /><datalist id={`snapshots-${asset.symbol}`}>{(availableSnapshots[asset.symbol] || []).map(snapshot => <option key={snapshot.snapshot_id} value={snapshot.snapshot_id}>{snapshot.first_bar} → {snapshot.last_bar} · {snapshot.feed}</option>)}</datalist></label>
        <button type="button" aria-label={`Remove ${asset.symbol}`} disabled={assets.length <= 2} className="rounded-md p-2 text-[var(--qp-text-muted)] disabled:opacity-30" onClick={() => setAssets(assets.filter((_, i) => i !== index))}><Trash2 className="h-4 w-4" /></button>
      </div>)}</div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs"><button type="button" disabled={assets.length >= 5} onClick={() => setAssets([...assets, { symbol: 'QQQ', weightPct: 0 }])} className="inline-flex items-center gap-1 text-[var(--qp-text-muted)] disabled:opacity-30"><Plus className="h-3 w-3" /> Add instrument</button><span className={Math.abs(total - 100) < 0.001 ? 'text-emerald-500' : 'text-amber-500'}>{fixed(total)}% allocated</span></div>
    </section>
    <section className="grid gap-4 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-5 sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-xs">Cadence<select className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2" value={cadence} onChange={event => setCadence(event.target.value as any)}><option>MONTHLY</option><option>QUARTERLY</option></select></label>
      <label className="text-xs">Drift threshold (%)<input type="number" min="0.01" max="100" step="0.01" className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2" value={drift} onChange={event => setDrift(Number(event.target.value))} /></label>
      <label className="text-xs">Cash reserve (%)<input type="number" min="0" max="99" className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2" value={cashReserve} onChange={event => setCashReserve(Number(event.target.value))} /></label>
      <label className="text-xs">Minimum trade (USD)<input type="number" min="1" className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2" value={minimumTrade} onChange={event => setMinimumTrade(Number(event.target.value))} /></label>
      <label className="text-xs">Canonical strategy UUID<input className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2 font-sans text-[10px]" value={strategyId} onChange={event => setStrategyId(event.target.value)} /></label>
      <label className="text-xs">Revision<input type="number" min="1" className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2" value={revision} onChange={event => setRevision(Number(event.target.value))} /></label>
      <label className="text-xs sm:col-span-2">Exact saved revision IR hash<input className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2 font-sans text-[10px]" value={irHash} onChange={event => setIrHash(event.target.value.trim())} placeholder="sha256:…" /></label>
      <label className="text-xs">Backtest capital (USD)<input type="number" min="1" className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2" value={capital} onChange={event => setCapital(Number(event.target.value))} /></label>
      <label className="text-xs">Period<select className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2" value={period} onChange={event => setPeriod(event.target.value)}>{['3M', '1Y', '3Y', '5Y', '10Y'].map(item => <option key={item}>{item}</option>)}</select></label>
      <label className="text-xs sm:col-span-2">User-owned decision data feed<select className="mt-1 w-full rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] p-2" value={feed} onChange={event => setFeed(event.target.value as any)}><option value="sip">SIP (user entitled; no real-time guarantee)</option><option value="iex">IEX only (single venue, not consolidated)</option></select></label>
    </section>
    <section className="grid gap-3 sm:grid-cols-2">
      <button type="button" disabled={Boolean(loading) || !irHash} onClick={() => call('backtest')} className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] px-4 py-3 text-sm font-medium disabled:opacity-40">Request actual LEAN portfolio backtest</button>
      <button type="button" disabled={Boolean(loading) || !irHash} onClick={() => call('preview')} className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] px-4 py-3 text-sm font-medium disabled:opacity-40">Create Alpaca PAPER preview</button>
    </section>
    <p className="text-xs text-[var(--qp-text-muted)]">The revision must already exist in your canonical strategy registry. Entering its ID/hash does not create or certify it. Backtests remain hypothetical; PAPER preview and approval do not themselves submit broker orders.</p>
    {loading && <p role="status" className="text-sm"><RefreshCw className="mr-2 inline h-4 w-4 animate-spin" />Verifying {loading}…</p>}
    {result?.error && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-500">{result.error}</p>}
    {result?.notice && <p className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-4 text-sm">{result.notice}</p>}
    {result?.plan && <section className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-medium">Broker-derived PAPER plan</h2>
          <p className="mt-1 font-sans text-xs text-[var(--qp-text-muted)]">{result.plan.plan_hash}</p>
        </div>
        <div className="flex items-center gap-2">
          {result?.batch?.status === 'APPROVED' ? (
            <button
              type="button"
              disabled={Boolean(loading)}
              onClick={() => call('execute')}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-black hover:bg-emerald-400 active:scale-95 transition-all"
            >
              <Check className="h-4 w-4" /> Execute Rebalance (Advisory Lock)
            </button>
          ) : (
            <button
              type="button"
              disabled={Boolean(loading) || approvalClosed}
              onClick={() => call('approve')}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--qp-border)] px-3 py-2 text-xs hover:bg-[var(--qp-bg)] disabled:opacity-40"
            >
              <Check className="h-4 w-4" /> Approve exact plan
            </button>
          )}
        </div>
      </div>
      <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-3">
        <div><dt>Account equity</dt><dd className="font-sans">${fixed(result.plan.account_snapshot?.equity_usd)}</dd></div>
        <div><dt>Cash</dt><dd className="font-sans">${fixed(result.plan.account_snapshot?.cash_usd)}</dd></div>
        <div><dt>Stage</dt><dd>{result.plan.execution_stage}</dd></div>
      </dl>
      <ul className="mt-4 space-y-2 text-xs">
        {result.plan.legs.map((leg: any) => (
          <li key={leg.client_order_id} className="flex justify-between gap-3 rounded-md border border-[var(--qp-border)] p-3">
            <span>{leg.side.toUpperCase()} {leg.symbol}</span>
            <span>{leg.quantity} whole shares · estimate ${fixed(leg.estimated_notional_usd)}</span>
          </li>
        ))}
      </ul>
      {result.plan.deferred_buys?.length > 0 && (
        <p className="mt-3 text-xs text-amber-500">Fresh broker buying-power evidence is required before deferred buys. Estimated sell proceeds are not used.</p>
      )}
      <p className="mt-4 text-xs text-[var(--qp-text-muted)]">Approval binds this exact hash and expires after 60 seconds. Dispatch executes non-blockingly with sell-first fill polling and marketable limit collars.</p>
    </section>}
    {result?.status && (
      <section className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5">
        <h2 className="font-semibold text-emerald-400 flex items-center gap-2">
          Execution Status: {result.status}
        </h2>
        <p className="mt-2 text-xs text-slate-300">{result.message}</p>
        <p className="mt-1 font-sans text-[10px] text-slate-400">Run ID: {result.runId}</p>
      </section>
    )}
    {result?.result && <section className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-5"><h2 className="font-medium">LEAN native evidence</h2><p className="mt-1 text-xs text-[var(--qp-text-muted)]">Hypothetical historical portfolio result, not actual broker-account performance.</p><dl className="mt-4 grid gap-3 text-xs sm:grid-cols-3"><div><dt>Ending equity</dt><dd>${fixed(result.result.ending_equity_usd)}</dd></div><div><dt>Ending cash</dt><dd>${fixed(result.result.ending_cash_usd)}</dd></div><div><dt>Native fills</dt><dd>{result.result.native_fill_events?.length ?? 0}</dd></div></dl><p className="mt-3 text-xs">Rejection/failure flags: {result.result.rejection_failure_flags?.join(', ') || 'None reported by the worker.'}</p></section>}
    <div className="flex items-start gap-2 rounded-lg border border-[var(--qp-border)] p-4 text-xs text-[var(--qp-text-muted)]"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /><p>Excluded: dynamic full-market universes, delisting lifecycle execution, leveraged/inverse products, derivatives, crypto, shorting, margin, fractional orders, scheduled rebalancing, and live capital.</p></div>
  </main>;
}
