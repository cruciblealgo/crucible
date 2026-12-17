'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Database, LockKeyhole, RefreshCw, ShieldCheck } from 'lucide-react';

interface Quote {
  observed_at: string;
  last_trade_at: string | null;
  last_price: number;
}

interface Holding {
  instrument_token: string;
  isin: string;
  exchange: 'NSE' | 'BSE';
  trading_symbol: string;
  company_name: string | null;
  product: string;
  total_quantity: number;
  t1_quantity: number;
  collateral_quantity: number;
  collateral_update_quantity: number;
  cnc_used_quantity: number;
  unrestricted_quantity_estimate: null;
  average_cost_broker: number | null;
  quote: Quote;
}

interface Position {
  instrument_token: string;
  trading_symbol: string;
  exchange: string;
  product: string;
  quantity: number;
  scope: string;
}

interface Snapshot {
  snapshot_id: string;
  evidence_hash: string;
  broker_account_id: string;
  received_at: string;
  broker_profile: { user_name: string | null; ddpi: boolean | null; poa: boolean | null };
  holdings: Holding[];
  positions: Position[];
  orders: Array<{ order_id: string; trading_symbol: string; transaction_type: string; pending_quantity: number; status: string }>;
  funds: { available_cash_all_segments: number; available_pledge_margin_all_segments: number };
  provenance: { quote_coverage: string };
}

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 4 });

export function UpstoxPortfolioEvidence() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [connection, setConnection] = useState<{ connected: boolean; account_id: string | null; token_expiry: string | null } | null>(null);
  const [error, setError] = useState<{ code?: string; message: string } | null>(null);
  const loadSequence = useRef(0);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    try {
      const response = await fetch('/api/portfolio/upstox', { cache: 'no-store' });
      const body = await response.json();
      if (sequence !== loadSequence.current || !mounted.current) return;
      if (!response.ok) {
        setError({ code: body.code, message: body.error || 'Portfolio evidence could not be loaded.' });
        return;
      }
      setSnapshot(body.snapshot);
      setError(null);
    } catch (cause) {
      if (sequence === loadSequence.current && mounted.current) setError({ message: cause instanceof Error ? cause.message : 'Portfolio evidence could not be loaded.' });
    } finally { if (sequence === loadSequence.current && mounted.current) setLoading(false); }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function connectionStatus() {
      try {
        const response = await fetch('/api/portfolio/upstox/connect', { cache: 'no-store', signal: controller.signal });
        const body = await response.json();
        if (response.ok && !controller.signal.aborted) setConnection(body.connection);
      } catch { /* Sync error handling remains visible below. */ }
    }
    void load();
    void connectionStatus();
    return () => controller.abort();
  }, [load]);

  async function sync() {
    loadSequence.current += 1;
    setSyncing(true);
    setError(null);
    try {
      const response = await fetch('/api/portfolio/upstox', { method: 'POST' });
      const body = await response.json();
      if (!response.ok) {
        setError({ code: body.code, message: body.error || 'Synchronization failed.' });
        return;
      }
      setSnapshot(body.snapshot);
    } catch (cause) {
      setError({ message: cause instanceof Error ? cause.message : 'Synchronization failed.' });
    } finally { if (mounted.current) setSyncing(false); }
  }

  const needsConnection = error?.code === 'UPSTOX_NOT_CONNECTED' || error?.code === 'UPSTOX_READONLY_CONNECTION_REQUIRED' || error?.code === 'UPSTOX_RECONNECT_REQUIRED';

  return (
    <main className="mx-auto min-h-full w-full max-w-[1500px] space-y-6 p-4 text-[var(--qp-text)] sm:p-6 lg:p-8">
      <header className="flex flex-col gap-5 border-b border-[var(--qp-border)] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--qp-text-muted)]"><Database size={14} /> India · Read-only evidence</div>
          <h1 className="text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">Your portfolio, as reported by Upstox.</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--qp-text-muted)]">Actual broker holdings, restrictions, orders and funds. No demo holdings, fallback prices or inferred execution state.</p>
        </div>
        <div className="flex gap-3">
          <button type="button" onClick={sync} disabled={syncing || connection?.connected !== true} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--qp-text)] px-4 text-sm font-semibold text-[var(--qp-surface)] hover:opacity-90 disabled:opacity-40">
            <RefreshCw size={16} className={syncing ? 'animate-spin' : ''} /> {syncing ? 'Reading broker…' : 'Sync evidence'}
          </button>
        </div>
      </header>

      <div role="note" className="flex gap-3 rounded-xl border border-[var(--qp-warn-border)] bg-[var(--qp-warn-bg)] p-4 text-sm leading-6 text-[var(--qp-text-muted)]">
        <LockKeyhole className="mt-0.5 shrink-0 text-[var(--qp-warn)]" size={18} />
        <p><strong className="text-[var(--qp-text)]">Broker-enforced read-only foundation.</strong> Upstox Analytics Tokens support GET APIs only. No rebalance, buy, sell or order-placement capability is enabled. Independent endpoint reads are not an atomic ledger snapshot.</p>
      </div>

      {error && <div role="alert" className="flex items-start gap-3 rounded-xl border border-[var(--qp-negative-border)] bg-[var(--qp-negative-bg)] p-4 text-sm text-[var(--qp-text)]">
        <AlertTriangle className="mt-0.5 shrink-0 text-[var(--qp-negative)]" size={18} />
        <div><p>{error.message}</p>{needsConnection && <p className="mt-2 text-xs">Contact your Crucible pilot administrator to provision the account. No token can be submitted through this page.</p>}</div>
      </div>}

      {loading ? <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-10 text-sm text-[var(--qp-text-muted)]">Loading stored evidence…</div> : !snapshot ? (
        <section className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-8 sm:p-12">
          <ShieldCheck size={28} className="text-[var(--qp-text-muted)]" />
          <h2 className="mt-5 text-xl font-semibold">{connection?.connected ? 'Read the provisioned account.' : 'Controlled-pilot provisioning required.'}</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-[var(--qp-text-muted)]">{connection?.connected ? `Upstox account ${connection.account_id} is provisioned. Sync to read fresh evidence.` : 'An operator must provision a genuine Upstox Analytics Token in the server secret manager and whitelist the deployment static IP. No token is collected in this browser, and no demo portfolio is substituted.'}</p>
        </section>
      ) : (
        <>
          <section aria-label="Portfolio summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Summary label="Broker account" value={snapshot.broker_account_id} detail={snapshot.broker_profile.user_name || 'Upstox-verified account'} />
            <Summary label="Available cash · all segments" value={money.format(snapshot.funds.available_cash_all_segments)} detail="Upstox V3 aggregate; not equity-only buying power" />
            <Summary label="Cash holdings" value={String(snapshot.holdings.length)} detail={`Quote coverage ${snapshot.provenance.quote_coverage}`} />
            <Summary label="Evidence received" value={new Date(snapshot.received_at).toLocaleString('en-IN')} detail={`Snapshot ${snapshot.snapshot_id.slice(0, 8)}`} />
          </section>

          <section className="overflow-hidden rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)]">
            <div className="border-b border-[var(--qp-border)] p-5">
              <h2 className="text-base font-semibold">Long-term holdings</h2>
              <p className="mt-1 text-xs leading-5 text-[var(--qp-text-muted)]">Restrictions are reported exactly as returned. Upstox does not document how T1, CNC-used and collateral fields compose, so Crucible does not invent a numeric sellable balance.</p>
            </div>
            {snapshot.holdings.length === 0 ? <p className="p-5 text-sm text-[var(--qp-text-muted)]">Upstox returned no long-term holdings. This is not an inferred zero portfolio value; positions and funds remain separate below.</p> : <div className="overflow-x-auto">
              <table className="w-full min-w-[1150px] border-collapse text-left text-sm">
                <thead><tr className="border-b border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)]"><Th>Instrument</Th><Th>Total</Th><Th>T1</Th><Th>CNC used</Th><Th>Collateral</Th><Th>Collateral update</Th><Th>Sellability</Th><Th>Broker average</Th><Th>Quote</Th><Th>Observed</Th></tr></thead>
                <tbody>{snapshot.holdings.map(holding => <tr key={holding.instrument_token} className="border-b border-[var(--qp-border)] last:border-0">
                  <Td><div className="font-semibold">{holding.trading_symbol}</div><div className="mt-1 font-sans text-[11px] text-[var(--qp-text-muted)]">{holding.exchange} · {holding.isin} · {holding.product}</div><div className="mt-1 text-xs text-[var(--qp-text-muted)]">{holding.company_name || 'Name unavailable'}</div></Td>
                  <Td>{number.format(holding.total_quantity)}</Td><Td>{number.format(holding.t1_quantity)}</Td><Td>{number.format(holding.cnc_used_quantity)}</Td><Td>{number.format(holding.collateral_quantity)}</Td>
                  <Td>{number.format(holding.collateral_update_quantity)}</Td>
                  <Td><strong className="text-[var(--qp-warn)]">Unknown</strong><div className="mt-1 text-[11px] text-[var(--qp-text-muted)]">Broker composition unverified</div></Td>
                  <Td>{holding.average_cost_broker == null ? 'Unavailable' : money.format(holding.average_cost_broker)}</Td>
                  <Td>{money.format(holding.quote.last_price)}<div className="mt-1 text-[11px] text-[var(--qp-text-muted)]">Upstox full quote</div></Td>
                  <Td><time className="text-xs">{new Date(holding.quote.observed_at).toLocaleString('en-IN')}</time><div className="mt-1 text-[11px] text-[var(--qp-text-muted)]">Trade: {holding.quote.last_trade_at ? new Date(holding.quote.last_trade_at).toLocaleString('en-IN') : 'Unavailable'}</div></Td>
                </tr>)}</tbody>
              </table>
            </div>}
          </section>

          <div className="grid gap-6 xl:grid-cols-2">
            <section className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-5">
              <h2 className="text-base font-semibold">Positions · kept separate from holdings</h2>
              <p className="mt-1 text-xs text-[var(--qp-text-muted)]">Includes non-cash exposure for visibility; it is not tradable through this foundation.</p>
              <div className="mt-4 space-y-3">{snapshot.positions.length === 0 ? <Empty text="Upstox returned no short-term positions." /> : snapshot.positions.map(position => <div key={position.instrument_token} className="flex items-center justify-between gap-4 border-b border-[var(--qp-border)] pb-3 text-sm last:border-0"><div><strong>{position.trading_symbol}</strong><p className="mt-1 text-xs text-[var(--qp-text-muted)]">{position.exchange} · {position.product}</p></div><div className="text-right"><strong>{number.format(position.quantity)}</strong><p className="mt-1 text-[11px] text-[var(--qp-text-muted)]">{position.scope.replaceAll('_', ' ').toLowerCase()}</p></div></div>)}</div>
            </section>
            <section className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-5">
              <h2 className="text-base font-semibold">Today’s order book · reported separately</h2>
              <p className="mt-1 text-xs text-[var(--qp-text-muted)]">CNC-used quantities may already include these reservations. No second subtraction is applied.</p>
              <div className="mt-4 space-y-3">{snapshot.orders.length === 0 ? <Empty text="Upstox returned no orders for the current day." /> : snapshot.orders.map(order => <div key={order.order_id} className="flex items-center justify-between gap-4 border-b border-[var(--qp-border)] pb-3 text-sm last:border-0"><div><strong>{order.transaction_type} {order.trading_symbol}</strong><p className="mt-1 font-sans text-[11px] text-[var(--qp-text-muted)]">{order.order_id}</p></div><div className="text-right"><strong>{['OPEN', 'PENDING', 'PARTIALLY_FILLED', 'PARTIAL'].includes(order.status) ? `${order.pending_quantity} pending` : order.status}</strong><p className="mt-1 text-[11px] text-[var(--qp-text-muted)]">{order.status}</p></div></div>)}</div>
            </section>
          </div>

          <footer className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-5 text-xs leading-6 text-[var(--qp-text-muted)]">
            <div className="flex items-center gap-2 text-[var(--qp-positive)]"><CheckCircle2 size={16} /><strong>Snapshot stored; evidence hash verified on read</strong></div>
            <p className="mt-2 break-all font-sans">{snapshot.evidence_hash}</p>
            <p className="mt-2">Quote and account data are observations, not fills or tax evidence. Pledge margin of {money.format(snapshot.funds.available_pledge_margin_all_segments)} is reported separately from cash. Aggregate portfolio value is intentionally not computed while valuations and restrictions are not fully certified.</p>
          </footer>
        </>)}
    </main>
  );
}

function Summary({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-5"><p className="text-xs text-[var(--qp-text-muted)]">{label}</p><p className="mt-2 break-words text-xl font-semibold tracking-[-0.02em]">{value}</p><p className="mt-1 text-[11px] text-[var(--qp-text-muted)]">{detail}</p></div>;
}
function Th({ children }: { children: React.ReactNode }) { return <th className="p-4 font-medium">{children}</th>; }
function Td({ children }: { children: React.ReactNode }) { return <td className="p-4 align-top">{children}</td>; }
function Empty({ text }: { text: string }) { return <p className="py-4 text-sm text-[var(--qp-text-muted)]">{text}</p>; }
