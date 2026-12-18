'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, Clock, ExternalLink, ShieldCheck, AlertTriangle } from 'lucide-react';

export default function AdvisorConsentPage() {
  const params = useParams<{ handoffId: string }>();
  const handoffId = params?.handoffId;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<any>(null);
  const [client, setClient] = useState<any>(null);
  const [advisorProfile, setAdvisorProfile] = useState<any>(null);
  const [approving, setApproving] = useState(false);

  useEffect(() => {
    if (!handoffId) return;
    (async () => {
      try {
        const res = await fetch(`/api/advisor/consent/${encodeURIComponent(handoffId)}`, { cache: 'no-store' });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setError(data.error || 'Consent link not found.');
        } else {
          setHandoff(data.handoff);
          setClient(data.client);
          setAdvisorProfile(data.advisorProfile);
        }
      } catch {
        setError('Unable to load rebalance details.');
      } finally {
        setLoading(false);
      }
    })();
  }, [handoffId]);

  const handleApprove = async () => {
    if (!handoffId) return;
    setApproving(true);
    try {
      const res = await fetch(`/api/advisor/consent/${encodeURIComponent(handoffId)}`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Approval failed.');
      } else {
        setHandoff(data.handoff);
      }
    } finally {
      setApproving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--qp-bg)] text-[var(--qp-text-muted)] flex items-center justify-center p-4 font-mono text-xs">
        Loading rebalance authorization...
      </div>
    );
  }

  if (error || !handoff) {
    return (
      <div className="min-h-screen bg-[var(--qp-bg)] text-[var(--qp-text)] flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-8 text-center space-y-3">
          <AlertTriangle className="w-7 h-7 text-[var(--qp-text-muted)] mx-auto" />
          <h1 className="text-base font-semibold">Approval Link Unavailable</h1>
          <p className="text-xs text-[var(--qp-text-muted)]">{error || 'This link may have expired or been removed.'}</p>
        </div>
      </div>
    );
  }

  const isApproved = handoff.status === 'CLIENT_APPROVED' || handoff.status === 'DISPATCHED';
  const legs: any[] = Array.isArray(handoff.legs) ? handoff.legs : [];

  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-[var(--qp-text)] py-10 px-4 font-sans">
      <div className="max-w-2xl mx-auto rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-6 sm:p-8 space-y-6">
        {/* Advisor-Branded Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--qp-border)] pb-5">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--qp-text-muted)] mb-1">
              {advisorProfile?.firm_name || 'Portfolio Advisor Rebalance Review'}
            </div>
            <h1 className="text-lg font-semibold text-[var(--qp-text)]">
              {client?.client_label || 'Client Portfolio'} — Rebalance Authorization
            </h1>
            {advisorProfile?.registration_number && (
              <div className="text-xs text-[var(--qp-text-muted)] mt-1 font-mono">
                Reg: {advisorProfile.registration_number}
                {advisorProfile.advisor_name ? ` · ${advisorProfile.advisor_name}` : ''}
              </div>
            )}
          </div>
          <div className="text-xs font-mono text-[var(--qp-text-muted)] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>{handoff.market} · {handoff.broker}</span>
          </div>
        </div>

        {/* Basket Legs */}
        <div className="space-y-2">
          <div className="text-[11px] font-mono uppercase text-[var(--qp-text-dim)]">
            Proposed Whole-Share Orders ({legs.length})
          </div>
          <div className="rounded-lg border border-[var(--qp-border)] overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--qp-bg)] text-[var(--qp-text-dim)] font-mono border-b border-[var(--qp-border)]">
                <tr>
                  <th className="px-3 py-2.5">Side</th>
                  <th className="px-3 py-2.5">Symbol</th>
                  <th className="px-3 py-2.5 text-right">Qty</th>
                  <th className="px-3 py-2.5 text-right">Est. Price</th>
                  <th className="px-3 py-2.5 text-right">Est. Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qp-border)]">
                {legs.map((leg, idx) => (
                  <tr key={`${leg.symbol}-${idx}`}>
                    <td className="px-3 py-2.5 font-mono font-semibold text-[var(--qp-text)]">{leg.side}</td>
                    <td className="px-3 py-2.5 font-medium">{leg.symbol} ({leg.exchange})</td>
                    <td className="px-3 py-2.5 text-right font-mono">{leg.quantity}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{leg.price}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{leg.estimatedValue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Risk & Cost Profile */}
        {handoff.ria_metrics && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono uppercase text-[var(--qp-text-dim)]">
              <span>Risk &amp; Cost Profile (vs {handoff.ria_metrics.benchmarkSymbol || (handoff.market === 'US' ? 'SPY' : 'NIFTY 50')})</span>
              <span>
                {handoff.ria_metrics.riskFreeRateUsed !== null
                  ? `Rf ${handoff.ria_metrics.riskFreeRateUsed.toFixed(2)}%`
                  : 'Rf —'}
                {handoff.ria_metrics.asOf
                  ? ` · As of ${new Date(handoff.ria_metrics.asOf).toLocaleDateString()}`
                  : ''}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] p-3.5 text-xs tabular-nums">
              <div>
                <div className="text-[10px] text-[var(--qp-text-dim)]">CAGR</div>
                <div className="font-semibold text-[var(--qp-text)] mt-0.5">
                  {handoff.ria_metrics.cagr !== null ? `${handoff.ria_metrics.cagr.toFixed(1)}%` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--qp-text-dim)]">Volatility</div>
                <div className="font-semibold text-[var(--qp-text)] mt-0.5">
                  {handoff.ria_metrics.volatility !== null ? `${handoff.ria_metrics.volatility.toFixed(1)}%` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--qp-text-dim)]">Sharpe (Rf-adj)</div>
                <div className="font-semibold text-[var(--qp-text)] mt-0.5">
                  {handoff.ria_metrics.sharpe !== null ? handoff.ria_metrics.sharpe.toFixed(2) : '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--qp-text-dim)]">Sortino</div>
                <div className="font-semibold text-[var(--qp-text)] mt-0.5">
                  {handoff.ria_metrics.sortino !== null ? handoff.ria_metrics.sortino.toFixed(2) : '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--qp-text-dim)]">Beta</div>
                <div className="font-semibold text-[var(--qp-text)] mt-0.5">
                  {handoff.ria_metrics.beta !== null ? handoff.ria_metrics.beta.toFixed(2) : '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--qp-text-dim)]">Max Drawdown</div>
                <div className="font-semibold text-[var(--qp-text)] mt-0.5">
                  {handoff.ria_metrics.maxDrawdown !== null ? `-${Math.abs(handoff.ria_metrics.maxDrawdown).toFixed(1)}%` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--qp-text-dim)]">Weighted TER</div>
                <div className="font-semibold text-[var(--qp-text)] mt-0.5">
                  {handoff.ria_metrics.weightedTerPct !== null ? `${handoff.ria_metrics.weightedTerPct.toFixed(2)}%` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--qp-text-dim)]">Eff. Bets (HHI)</div>
                <div className="font-semibold text-[var(--qp-text)] mt-0.5">
                  {handoff.ria_metrics.hhiEffectiveBets !== null ? handoff.ria_metrics.hhiEffectiveBets.toFixed(2) : '—'}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Hash */}
        <div className="rounded-lg bg-[var(--qp-bg)] border border-[var(--qp-border)] p-3 text-[11px] font-mono text-[var(--qp-text-dim)] break-all">
          Plan SHA-256: {handoff.plan_hash}
        </div>

        {isApproved ? (
          <div className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[var(--qp-text)] text-xs font-medium">
              <CheckCircle2 className="w-4 h-4" />
              <span>Explicit Consent Recorded ({new Date(handoff.client_approved_at).toLocaleString()})</span>
            </div>
            {handoff.form_action && (
              <a
                href={handoff.form_action}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--qp-accent)] text-white text-xs font-medium hover:opacity-90"
              >
                Open {handoff.broker} Basket <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        ) : handoff.isExpired ? (
          <div className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] p-4 text-xs text-[var(--qp-text-muted)]">
            This approval link has expired. Ask your advisor to generate a fresh rebalance basket.
          </div>
        ) : (
          <button
            type="button"
            disabled={approving}
            onClick={handleApprove}
            className="w-full py-3 px-4 rounded-lg bg-[var(--qp-accent)] hover:opacity-90 text-white font-medium text-xs flex items-center justify-center gap-2 transition-opacity disabled:opacity-50"
          >
            <ShieldCheck className="w-4 h-4" />
            {approving ? 'Recording Consent...' : 'Approve Rebalance & Record Explicit Consent'}
          </button>
        )}

        <p className="text-[11px] text-[var(--qp-text-dim)] text-center">
          Non-custodial execution workflow powered by Crucible Software. Trades execute only in your own broker account upon your explicit confirmation.
        </p>
      </div>
    </div>
  );
}
