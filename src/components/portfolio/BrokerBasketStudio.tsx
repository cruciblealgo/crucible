'use client';

import { useEffect, useRef, useState, useMemo } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Clock,
  Hash,
} from 'lucide-react';
import { isBrokerVisible } from '@/lib/broker-visibility';
import { brokerDisplayName, type BasketHandoff, type IndiaBrokerId } from '@/lib/portfolio/broker-capabilities';

interface InstrumentMetadata {
  tradingsymbol: string;
  name: string;
  tick_size: number;
  lot_size: number;
  instrument_token: string;
  exchange: 'NSE' | 'BSE';
}

const RAW_INDIA_BROKERS: Array<{ id: IndiaBrokerId; note: string }> = [
  { id: 'ZERODHA', note: 'Official Kite Publisher review' },
  { id: 'UPSTOX', note: 'Manual until Uplink partner approval' },
  { id: 'FYERS', note: 'Manual until Third-Party App' },
  { id: 'DHAN', note: 'Manual broker entry' },
  { id: 'ANGELONE', note: 'Manual pending Publisher verification' },
  { id: 'KOTAK_NEO', note: 'Manual broker entry' },
  { id: 'SHOONYA', note: 'Manual broker entry' },
  { id: 'ICICI_DIRECT', note: 'Manual broker entry' },
  { id: 'GROWW', note: 'Manual broker entry' },
];

const brokers = RAW_INDIA_BROKERS.filter((b) => isBrokerVisible(b.id));

interface EditableLeg {
  symbol: string;
  exchange: 'NSE' | 'BSE';
  transaction_type: 'BUY' | 'SELL';
  quantity: number;
  price: number | null;
}

export function BrokerBasketStudio() {
  const [broker, setBroker] = useState<IndiaBrokerId>('ZERODHA');
  const [legs, setLegs] = useState<EditableLeg[]>([
    { symbol: 'NIFTYBEES', exchange: 'NSE', transaction_type: 'BUY', quantity: 1, price: 312.45 },
  ]);
  const [plan, setPlan] = useState<any>(null);
  const [handoff, setHandoff] = useState<BasketHandoff | null>(null);
  const [planHash, setPlanHash] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [handoffUsed, setHandoffUsed] = useState(false);
  const [masterInfo, setMasterInfo] = useState<{ fetched_at: string; content_hash: string; count: number } | null>(null);
  const [instruments, setInstruments] = useState<InstrumentMetadata[]>([]);
  const [syncingMaster, setSyncingMaster] = useState(false);
  const prepareSequence = useRef(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = sessionStorage.getItem('crucible_pending_broker_basket');
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const validLegs: EditableLeg[] = parsed
          .filter((item: any) => item && typeof item.symbol === 'string' && item.symbol.trim().length > 0)
          .map((item: any) => ({
            symbol: String(item.symbol).trim().toUpperCase(),
            exchange: item.exchange === 'BSE' ? 'BSE' : 'NSE',
            transaction_type: item.transaction_type === 'SELL' ? 'SELL' : 'BUY',
            quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
            price: Number.isFinite(Number(item.price)) && Number(item.price) > 0 ? Number(item.price) : null,
          }));
        if (validLegs.length > 0) {
          setLegs(validLegs);
          sessionStorage.removeItem('crucible_pending_broker_basket');
        }
      }
    } catch {}
  }, []);

  function invalidateReview() {
    prepareSequence.current += 1;
    setPlan(null);
    setHandoff(null);
    setPlanHash('');
    setReviewed(false);
    setHandoffUsed(false);
  }

  function update(index: number, change: Partial<EditableLeg>) {
    setLegs(current => current.map((leg, position) => (position === index ? { ...leg, ...change } : leg)));
    invalidateReview();
  }

  async function prepare() {
    const sequence = ++prepareSequence.current;
    setBusy(true);
    setError('');
    setReviewed(false);
    setHandoffUsed(false);
    try {
      const response = await fetch('/api/portfolio/baskets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          broker,
          legs: legs.map(leg => ({
            symbol: leg.symbol.trim().toUpperCase(),
            exchange: leg.exchange,
            transaction_type: leg.transaction_type,
            quantity: Number(leg.quantity),
            order_type: 'LIMIT' as const,
            price: Number(leg.price),
            product: 'CNC' as const,
          })),
        }),
      });
      const body = await response.json();
      if (sequence !== prepareSequence.current) return;
      if (!response.ok) {
        setError(body.error || 'Basket preparation failed.');
        return;
      }
      if (broker === 'ZERODHA') {
        const hosted = await fetch('/api/portfolio/baskets/handoff', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: body.plan.legs }),
        });
        const hostedBody = await hosted.json();
        if (sequence !== prepareSequence.current) return;
        if (!hosted.ok) {
          setError(hostedBody.error || 'Kite handoff unavailable.');
          return;
        }
        setPlan(hostedBody.plan);
        setPlanHash(hostedBody.plan_hash);
        setHandoff(hostedBody.handoff);
      } else {
        setPlan(body.plan);
        setPlanHash(body.plan_hash);
        setHandoff(body.handoff);
      }
    } catch {
      setError('Basket preparation failed. No order was created.');
    } finally {
      if (sequence === prepareSequence.current) setBusy(false);
    }
  }

  useEffect(() => {
    if (broker !== 'ZERODHA') {
      setMasterInfo(null);
      setInstruments([]);
      return;
    }
    const exchanges = [...new Set(legs.map(leg => leg.exchange))];
    let cancelled = false;
    async function load() {
      try {
        const results = await Promise.all(
          exchanges.map(exchange =>
            fetch(`/api/portfolio/instruments/kite?exchange=${exchange}`, { cache: 'no-store' }).then(response =>
              response.json()
            )
          )
        );
        if (cancelled) return;
        if (results.every(result => result.success)) {
          setInstruments(results.flatMap(result => result.instruments));
          setMasterInfo({
            fetched_at: results.map(result => result.fetched_at).sort().at(-1)!,
            content_hash: results.map(result => result.content_hash).join(' • '),
            count: results.reduce((sum, result) => sum + result.instruments.length, 0),
          });
        } else {
          setMasterInfo(null);
          setInstruments([]);
        }
      } catch {
        if (!cancelled) {
          setMasterInfo(null);
          setInstruments([]);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [broker, legs]);

  async function syncMaster() {
    setSyncingMaster(true);
    setError('');
    try {
      const exchanges = [...new Set(legs.map(leg => leg.exchange))];
      const results = await Promise.all(
        exchanges.map(exchange =>
          fetch('/api/portfolio/instruments/kite', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ exchange }),
          }).then(response => response.json())
        )
      );
      if (results.every(result => result.success)) {
        setMasterInfo({
          fetched_at: results.map(result => result.fetched_at).sort().at(-1)!,
          content_hash: results.map(result => result.content_hash).join(' • '),
          count: results.reduce((sum, result) => sum + result.instrument_count, 0),
        });
        const reads = await Promise.all(
          exchanges.map(exchange =>
            fetch(`/api/portfolio/instruments/kite?exchange=${exchange}`, { cache: 'no-store' }).then(response =>
              response.json()
            )
          )
        );
        if (reads.every(result => result.success)) setInstruments(reads.flatMap(result => result.instruments));
      } else setError(results.find(result => !result.success)?.error || 'Official instrument sync failed.');
    } catch {
      setError('Official instrument sync failed. No order was created.');
    } finally {
      setSyncingMaster(false);
    }
  }

  const complete = Boolean(
    legs.length > 0 &&
      legs.every(
        leg =>
          Boolean(leg.symbol && leg.symbol.trim()) &&
          Number(leg.quantity) > 0 &&
          leg.price !== null &&
          !isNaN(Number(leg.price)) &&
          Number(leg.price) > 0
      )
  );

  const basketStats = useMemo(() => {
    let buyTotal = 0;
    let sellTotal = 0;
    for (const leg of legs) {
      const val = (leg.quantity || 0) * (leg.price || 0);
      if (leg.transaction_type === 'BUY') buyTotal += val;
      else sellTotal += val;
    }
    return { buyTotal, sellTotal, grossTotal: buyTotal + sellTotal };
  }, [legs]);

  return (
    <main className="mx-auto min-h-full w-full max-w-5xl space-y-5 p-4 text-[var(--qp-text)] sm:p-6 lg:p-8">
      {/* Header Bar */}
      <header className="border-b border-[var(--qp-border)] pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-sans uppercase tracking-wider text-[var(--qp-text-muted)]">
              Execution Control Desk • India
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              Broker Basket Order Review
            </h1>
            <p className="mt-1.5 max-w-2xl text-xs sm:text-sm text-[var(--qp-text-muted)] leading-relaxed">
              Stage exact delivery orders and limit prices. Crucible models the execution intent; your broker hosts the binding final review and placement.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-sans bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]">
              <ShieldCheck size={13} className="text-[var(--qp-positive)]" />
              Non-Custodial
            </span>
          </div>
        </div>
      </header>

      {/* Advisory Banner */}
      <div
        role="note"
        className="rounded-lg border border-[var(--qp-warn-border)] bg-[var(--qp-warn-bg)] p-3.5 text-xs text-[var(--qp-text-muted)] leading-relaxed flex items-start gap-2.5"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--qp-warn)] mt-1.5 shrink-0" />
        <div>
          <strong className="text-[var(--qp-text)] font-semibold">User-Directed Limit Orders:</strong> Prices and quantities are explicit user inputs, not simulated fills or execution advice. Crucible places no orders on your behalf.
        </div>
      </div>

      {/* Broker Selection & Instrument Master Bar */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
        <section className="md:col-span-5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3.5">
          <label className="block text-[11px] font-sans uppercase tracking-wider text-[var(--qp-text-muted)] mb-1.5" htmlFor="basket-broker">
            Target Execution Venue
          </label>
          <select
            id="basket-broker"
            value={broker}
            onChange={event => {
              setBroker(event.target.value as IndiaBrokerId);
              invalidateReview();
            }}
            className="w-full h-9 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2.5 text-xs text-[var(--qp-text)] font-medium focus:outline-none focus:border-[var(--qp-border-hover)]"
          >
            {brokers.map(item => (
              <option key={item.id} value={item.id}>
                {brokerDisplayName(item.id)} — {item.note}
              </option>
            ))}
          </select>
        </section>

        {broker === 'ZERODHA' && (
          <section className="md:col-span-7 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-sans uppercase tracking-wider text-[var(--qp-text-muted)]">
                Kite Instrument Master
              </div>
              <div className="mt-0.5 text-xs font-semibold text-[var(--qp-text)] truncate">
                {masterInfo ? `${masterInfo.count.toLocaleString('en-IN')} cash securities verified` : 'No stored instrument evidence.'}
              </div>
              {masterInfo && (
                <div className="mt-0.5 font-sans text-[10px] text-[var(--qp-text-dim)] truncate">
                  {masterInfo.content_hash}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={syncMaster}
              disabled={syncingMaster}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2.5 text-xs font-medium text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] disabled:opacity-40 transition-colors"
            >
              <RefreshCw size={13} className={syncingMaster ? 'animate-spin' : ''} />
              <span>{syncingMaster ? 'Syncing...' : 'Sync Master'}</span>
            </button>
          </section>
        )}
      </div>

      {/* Order Grid (Institutional Ticket) */}
      <section className="overflow-hidden rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)]">
        <div className="flex items-center justify-between border-b border-[var(--qp-border)] px-4 py-3 bg-[var(--qp-bg-secondary)]/40">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--qp-text)]">
              Order Leg Matrix
            </h2>
            <p className="text-[11px] font-sans text-[var(--qp-text-dim)]">
              LIMIT • CNC • DAY • Whole Units • Max 10 Legs
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (legs.length < 10) {
                setLegs(current => [
                  ...current,
                  { symbol: '', exchange: 'NSE', transaction_type: 'BUY', quantity: 1, price: null },
                ]);
                invalidateReview();
              }
            }}
            disabled={legs.length >= 10}
            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2.5 text-xs font-medium text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] disabled:opacity-30 transition-colors"
          >
            <Plus size={13} /> Add Order
          </button>
        </div>

        {/* Tabular Header */}
        <div className="hidden lg:grid grid-cols-[32px_1.8fr_100px_90px_100px_130px_110px_36px] gap-2 px-4 py-2 border-b border-[var(--qp-border)]/60 bg-[var(--qp-bg-secondary)]/20 text-[10px] font-sans uppercase tracking-wider text-[var(--qp-text-dim)]">
          <span>#</span>
          <span>Security Symbol</span>
          <span>Venue</span>
          <span>Side</span>
          <span className="text-right">Qty (Units)</span>
          <span className="text-right">LIMIT Price (₹)</span>
          <span className="text-right">Est. Notional</span>
          <span />
        </div>

        {/* Rows */}
        <div className="divide-y divide-[var(--qp-border)]/50">
          {legs.map((leg, index) => {
            const matchedInstrument =
              broker === 'ZERODHA' && leg.symbol
                ? instruments.find(i => i.tradingsymbol === leg.symbol && i.exchange === leg.exchange)
                : null;
            const subtotal = (leg.quantity || 0) * (leg.price || 0);

            return (
              <div
                key={index}
                className="grid grid-cols-1 lg:grid-cols-[32px_1.8fr_100px_90px_100px_130px_110px_36px] gap-2 px-4 py-2.5 items-center hover:bg-[var(--qp-surface-hover)]/40 transition-colors"
              >
                {/* Index */}
                <span className="hidden lg:block font-sans text-[11px] text-[var(--qp-text-dim)]">
                  {index + 1}
                </span>

                {/* Symbol Input & Validation */}
                <div>
                  <input
                    aria-label={`Symbol ${index + 1}`}
                    list="kite-cash-instruments"
                    value={leg.symbol}
                    onChange={event => update(index, { symbol: event.target.value.toUpperCase() })}
                    placeholder="NIFTYBEES"
                    className="w-full h-8 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2 text-xs font-sans font-bold text-[var(--qp-text)] uppercase tracking-wider focus:outline-none focus:border-[var(--qp-border-hover)]"
                  />
                  {broker === 'ZERODHA' && leg.symbol && (
                    <div className="mt-0.5 truncate text-[10px] font-sans">
                      {matchedInstrument ? (
                        <span className="text-[var(--qp-text-muted)]">
                          {matchedInstrument.name} (tick {matchedInstrument.tick_size})
                        </span>
                      ) : (
                        <span className="text-[var(--qp-warn)]">Unconfirmed symbol</span>
                      )}
                    </div>
                  )}
                </div>

                {/* Exchange */}
                <div>
                  <select
                    aria-label={`Exchange ${index + 1}`}
                    value={leg.exchange}
                    onChange={event => update(index, { exchange: event.target.value as 'NSE' | 'BSE' })}
                    className="w-full h-8 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2 text-xs font-sans font-medium text-[var(--qp-text)] focus:outline-none"
                  >
                    <option value="NSE">NSE</option>
                    <option value="BSE">BSE</option>
                  </select>
                </div>

                {/* Side */}
                <div>
                  <select
                    aria-label={`Side ${index + 1}`}
                    value={leg.transaction_type}
                    onChange={event => update(index, { transaction_type: event.target.value as 'BUY' | 'SELL' })}
                    className={`w-full h-8 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2 text-xs font-sans font-bold focus:outline-none ${
                      leg.transaction_type === 'BUY' ? 'text-[var(--qp-positive)]' : 'text-[var(--qp-negative)]'
                    }`}
                  >
                    <option value="BUY">BUY</option>
                    <option value="SELL">SELL</option>
                  </select>
                </div>

                {/* Quantity */}
                <div>
                  <input
                    aria-label={`Units ${index + 1}`}
                    type="number"
                    min="1"
                    step="1"
                    value={leg.quantity}
                    onChange={event => update(index, { quantity: Number(event.target.value) })}
                    className="w-full h-8 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2 text-xs font-sans font-medium text-right text-[var(--qp-text)] focus:outline-none"
                  />
                </div>

                {/* Price */}
                <div>
                  <input
                    aria-label={`Limit price ${index + 1}`}
                    required
                    type="number"
                    min="0.05"
                    step="0.05"
                    value={leg.price ?? ''}
                    onChange={event => update(index, { price: event.target.value === '' ? null : Number(event.target.value) })}
                    placeholder="0.00"
                    className="w-full h-8 rounded border border-[var(--qp-border)] bg-[var(--qp-bg)] px-2 text-xs font-sans font-medium text-right text-[var(--qp-text)] focus:outline-none"
                  />
                </div>

                {/* Est Notional */}
                <div className="text-right font-sans text-xs tabular-nums text-[var(--qp-text)]">
                  ₹{subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>

                {/* Remove */}
                <div className="flex justify-end">
                  <button
                    type="button"
                    aria-label={`Remove order ${index + 1}`}
                    disabled={legs.length === 1}
                    onClick={() => {
                      setLegs(current => current.filter((_, position) => position !== index));
                      invalidateReview();
                    }}
                    className="h-8 w-8 inline-flex items-center justify-center text-[var(--qp-text-dim)] hover:text-[var(--qp-negative)] disabled:opacity-20 transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Bar: Totals & Prepare Action */}
        <div className="border-t border-[var(--qp-border)] p-4 bg-[var(--qp-bg-secondary)]/20 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 text-xs font-sans">
            <div>
              <span className="text-[var(--qp-text-dim)]">Total Legs: </span>
              <strong className="text-[var(--qp-text)]">{legs.length} / 10</strong>
            </div>
            <div>
              <span className="text-[var(--qp-text-dim)]">Gross Notional: </span>
              <strong className="text-[var(--qp-text)]">
                ₹{basketStats.grossTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </strong>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={prepare}
              disabled={busy || !complete}
              className="h-9 rounded-md bg-[var(--qp-text)] px-4 text-xs font-semibold text-[var(--qp-surface)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 transition-all"
            >
              {busy ? 'Preparing Basket...' : 'Prepare Review'}
            </button>
          </div>
        </div>
      </section>

      {/* Error Callout */}
      {error && (
        <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-[var(--qp-negative-border)] bg-[var(--qp-negative-bg)] p-3.5 text-xs text-[var(--qp-negative)]">
          <AlertTriangle size={15} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Proposal & Handoff Review Card */}
      {plan && handoff && (
        <section className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={16} className="text-[var(--qp-positive)]" />
              <h2 className="text-sm font-bold tracking-tight">Verified Basket Proposal</h2>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-sans text-[var(--qp-text-dim)]">
              <Clock size={12} />
              <span>Expires {new Date(plan.expires_at).toLocaleTimeString('en-IN')}</span>
            </div>
          </div>

          <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
            {handoff.explanation}
          </p>

          <div className="rounded border border-[var(--qp-border)]/60 divide-y divide-[var(--qp-border)]/40 bg-[var(--qp-bg)] text-xs font-sans">
            {plan.legs.map((leg: any) => (
              <div key={leg.leg_id} className="p-2.5 flex items-center justify-between">
                <div>
                  <strong className={leg.transaction_type === 'BUY' ? 'text-[var(--qp-positive)]' : 'text-[var(--qp-negative)]'}>
                    {leg.transaction_type}
                  </strong>{' '}
                  <span className="font-bold">{leg.quantity}</span> {leg.symbol}{' '}
                  <span className="text-[var(--qp-text-dim)]">({leg.exchange})</span>
                </div>
                <div>
                  LIMIT ₹{leg.price} • {leg.product} • {leg.validity}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-1.5 font-sans text-[10px] text-[var(--qp-text-dim)] break-all">
            <Hash size={12} className="shrink-0" />
            <span>SHA-256 Intent: {planHash}</span>
          </div>

          <div className="pt-2 border-t border-[var(--qp-border)]/60">
            <label className="flex items-start gap-2.5 text-xs text-[var(--qp-text)] cursor-pointer">
              <input
                type="checkbox"
                checked={reviewed}
                onChange={event => setReviewed(event.target.checked)}
                className="mt-0.5 rounded border-[var(--qp-border)]"
              />
              <span>
                I have reviewed every instrument, side, quantity, and LIMIT price. I understand that a broker handoff opens Kite’s official basket review dialog and is not a fill confirmation.
              </span>
            </label>
          </div>

          {handoff.mode === 'BROKER_HOSTED_REVIEW' && handoff.handoff_id ? (
            <form method="POST" action={`/api/portfolio/baskets/review/${handoff.handoff_id}`} className="pt-2">
              <input type="hidden" name="plan_hash" value={planHash} />
              <input type="hidden" name="form_fields" value={JSON.stringify(handoff.form?.fields || {})} />
              <button
                type="submit"
                disabled={!reviewed || handoffUsed}
                onClick={() => setHandoffUsed(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--qp-text)] px-4 text-xs font-semibold text-[var(--qp-surface)] hover:opacity-90 disabled:opacity-40 transition-all"
              >
                <span>{handoffUsed ? 'Handoff Consumed' : handoff.label}</span>
                <ArrowUpRight size={14} />
              </button>
            </form>
          ) : handoff.official_url ? (
            <div className="pt-2">
              <a
                href={handoff.official_url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={event => {
                  if (!reviewed) event.preventDefault();
                }}
                aria-disabled={!reviewed}
                className={`inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-surface)] px-4 text-xs font-semibold text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-all ${
                  !reviewed ? 'pointer-events-none opacity-40' : ''
                }`}
              >
                <span>{handoff.label}</span>
                <ArrowUpRight size={14} />
              </a>
            </div>
          ) : (
            <p className="text-xs text-[var(--qp-warn)]">{handoff.label}</p>
          )}
        </section>
      )}

      {/* Broker Capability Truth Note */}
      <section className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3.5 text-xs text-[var(--qp-text-muted)] leading-relaxed">
        <div className="flex items-center gap-1.5 text-[var(--qp-text)] font-semibold mb-1">
          <ShieldCheck size={14} className="text-[var(--qp-positive)]" />
          <span>Execution Integrity</span>
        </div>
        <p>
          Kite uses its official broker-hosted Publisher form with <code className="font-mono text-[10px] text-[var(--qp-text)]">readonly: true</code>. Direct order APIs, partner-only Uplink, and unverified deep links are not substituted for user confirmation.
        </p>
      </section>

      <datalist id="kite-cash-instruments">
        {instruments.map(instrument => (
          <option key={`${instrument.exchange}:${instrument.tradingsymbol}`} value={instrument.tradingsymbol}>
            {instrument.name}
          </option>
        ))}
      </datalist>
    </main>
  );
}
