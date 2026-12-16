'use client';

import React, { useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';

export function BrokerPaperOrderPanel({ orderId, clientOrderId }: { orderId: string; clientOrderId: string }) {
  const [status, setStatus] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reconcile = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/us/paper/orders?client_order_id=${encodeURIComponent(clientOrderId)}`, { cache: 'no-store' });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success || !result.evidence) {
        throw new Error(result?.error || 'Broker order status could not be verified.');
      }
      setStatus(result.evidence);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Broker reconciliation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      aria-label="Broker paper order status"
      className="rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3.5 text-xs font-sans"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
            <strong className="text-[var(--qp-text)] font-semibold">Alpaca Paper Order</strong>
          </div>
          <p className="mt-1 font-sans tabular-nums text-[11px] text-[var(--qp-text-muted)] truncate">{orderId}</p>
        </div>
        <button
          type="button"
          onClick={reconcile}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] px-3 py-1.5 text-[11px] font-medium text-[var(--qp-text)] hover:border-[#ff6a00]/50 hover:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'Reconciling...' : 'Reconcile Status'}</span>
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-2.5 text-[11px] text-rose-500 font-medium">
          {error}
        </p>
      )}

      {status && (
        <dl className="mt-3 pt-3 border-t border-[var(--qp-border)] grid gap-2.5 sm:grid-cols-2">
          <div>
            <dt className="text-[10px] uppercase tracking-wider text-[var(--qp-text-dim)] font-sans">Broker status</dt>
            <dd className="mt-0.5 font-sans tabular-nums font-semibold text-[var(--qp-text)]">{status.status}</dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wider text-[var(--qp-text-dim)] font-sans">Filled</dt>
            <dd className="mt-0.5 font-sans tabular-nums font-semibold text-[var(--qp-text)]">
              {status.filled_qty}
              {status.filled_avg_price == null
                ? ''
                : ` @ $${Number(status.filled_avg_price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-[10px] uppercase tracking-wider text-[var(--qp-text-dim)] font-sans">Execution evidence</dt>
            <dd className="mt-0.5 text-[11px] text-[var(--qp-text-muted)]">
              Broker-hosted paper simulation; zero live capital at risk.
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}
