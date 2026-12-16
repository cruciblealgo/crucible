'use client';

export const dynamic = 'force-dynamic';

import { useState } from 'react';
import Link from 'next/link';
import { Server, Zap, Lock, Percent, CheckCircle2, Loader2, ArrowRight, ShieldCheck, Terminal as TerminalIcon } from 'lucide-react';
import { useApp } from '@/context/AppContext';

export default function TerminalPage() {
  const { isProMode } = useApp();

  const [name, setName] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [preferredBroker, setPreferredBroker] = useState('Dhan');
  const [gcpStatus, setGcpStatus] = useState('Need Help Setting Up GCP');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !whatsappNumber.trim()) { setError('Please fill in your name and WhatsApp number.'); return; }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), whatsappNumber: whatsappNumber.trim(), preferredBroker, gcpStatus }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Failed to submit.'); return; }
      setSubmitted(true);
    } catch { setError('Network error. Please try again.'); }
    finally { setLoading(false); }
  };

  return (
    <div className="w-full max-w-screen-xl mx-auto px-4 lg:px-8 py-6 font-sans space-y-5">

      {/* ── HEADER ─────────────────────────────────────────────── */}
      <div className="flex items-baseline justify-between pb-4 border-b border-[var(--qp-border)]">
        <div className="flex items-baseline gap-3">
          <h1 className="text-sm font-semibold text-[var(--qp-text)] tracking-tight">Private Cloud Terminal</h1>
          {isProMode && (
            <span className="text-[10px] font-sans text-rose-500 border border-rose-500/30 px-1.5 py-0.5 rounded">PRO</span>
          )}
        </div>
        <span className="text-[11px] font-sans text-[var(--qp-text-dim)]">GCP · asia-south1 · Mumbai</span>
      </div>

      {/* ── HERO STAT ──────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border border-[var(--qp-border)] rounded-md divide-x divide-y sm:divide-y-0 divide-[var(--qp-border)] mb-2">
        <div className="px-5 py-4">
          <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium mb-1">Setup fee</div>
          <div className="text-xl font-bold tabular-nums text-[var(--qp-text)]">₹14,999</div>
          <div className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">One-time · lifetime access</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium mb-1">Infrastructure</div>
          <div className="text-sm font-semibold text-[var(--qp-text)]">GCP e2-medium</div>
          <div className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">2 vCPU · 4 GB RAM</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium mb-1">Setup time</div>
          <div className="text-sm font-semibold text-[var(--qp-text)]">&lt; 2 hours</div>
          <div className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">Engineer-assisted</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium mb-1">Per-trade fee</div>
          <div className="text-sm font-semibold text-emerald-500">₹0</div>
          <div className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">No revenue share</div>
        </div>
      </div>

      {/* ── MAIN GRID ──────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-5">

        {/* Left: feature list + spec */}
        <div className="space-y-4">
          {/* Feature list */}
          <div className="border border-[var(--qp-border)] rounded-md overflow-hidden divide-y divide-[var(--qp-border)]">
            {[
              { icon: Zap, title: 'Sub-second execution', desc: 'Direct WebSocket to your broker\'s order gateway. No public web traffic routing.' },
              { icon: Lock, title: 'Private API keys', desc: 'API credentials live exclusively on your GCP VM. Zero exposure to third-party servers.' },
              { icon: Percent, title: 'No per-trade fees', desc: 'Flat one-time setup. Unlimited trades with no revenue share or commission cut.' },
              { icon: Server, title: 'Auto-restart daemon', desc: 'Systemd worker process restarts automatically on disconnect or session expiry.' },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div key={feat.title} className="flex items-start gap-4 px-5 py-4">
                  <Icon className="w-4 h-4 text-[var(--qp-text-muted)] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-[var(--qp-text)]">{feat.title}</div>
                    <div className="text-[11px] text-[var(--qp-text-dim)] mt-0.5 leading-relaxed">{feat.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Spec table */}
          <div className="border border-[var(--qp-border)] rounded-md overflow-hidden">
            <div className="px-5 py-3 border-b border-[var(--qp-border)] bg-[var(--qp-surface)]">
              <span className="text-xs font-semibold text-[var(--qp-text)]">Node specifications</span>
            </div>
            <div className="grid grid-cols-2 divide-x divide-y divide-[var(--qp-border)]">
              {[
                { label: 'Instance', value: 'GCP e2-medium' },
                { label: 'Region', value: 'asia-south1 · Mumbai' },
                { label: 'vCPU', value: '2 cores' },
                { label: 'RAM', value: '4 GB' },
                { label: 'Storage', value: '20 GB SSD' },
                { label: 'Network', value: 'Premium tier' },
                { label: 'Brokers', value: 'Zerodha, Dhan, Alpaca' },
                { label: 'OS', value: 'Ubuntu 22.04 LTS' },
              ].map((spec) => (
                <div key={spec.label} className="px-4 py-3">
                  <div className="text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium">{spec.label}</div>
                  <div className="text-xs font-sans text-[var(--qp-text)] mt-0.5">{spec.value}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: setup form */}
        <div className="border border-[var(--qp-border)] rounded-md overflow-hidden">
          <div className="px-5 py-3 border-b border-[var(--qp-border)] bg-[var(--qp-surface)]">
            <span className="text-xs font-semibold text-[var(--qp-text)]">Request cloud terminal setup</span>
          </div>

          {submitted ? (
            <div className="p-6 text-center space-y-4">
              <div className="w-10 h-10 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[var(--qp-text)]">Request registered</p>
                <p className="text-[11px] text-[var(--qp-text-dim)] mt-1 leading-relaxed">
                  Our engineer will message <span className="font-sans text-[var(--qp-text)]">{whatsappNumber}</span> with deployment keys within 2 hours.
                </p>
              </div>
              <Link
                href="/deploy/success"
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-md bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs hover:opacity-90 transition-opacity"
              >
                <TerminalIcon className="w-3.5 h-3.5" />
                Open Cloud Shell
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {error && (
                <div className="px-3 py-2 rounded border border-rose-500/30 bg-rose-500/5 text-rose-500 text-[11px]">{error}</div>
              )}

              {[
                { label: 'Full name', id: 'name', type: 'text', value: name, onChange: (v: string) => setName(v), placeholder: 'e.g. Vikramaditya Sharma' },
                { label: 'WhatsApp number', id: 'whatsapp', type: 'tel', value: whatsappNumber, onChange: (v: string) => setWhatsappNumber(v), placeholder: '+91 98765 43210' },
              ].map((field) => (
                <div key={field.id}>
                  <label className="block text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium mb-1.5">{field.label}</label>
                  <input
                    type={field.type}
                    required
                    value={field.value}
                    onChange={(e) => field.onChange(e.target.value)}
                    placeholder={field.placeholder}
                    className="w-full border border-[var(--qp-border)] rounded-md px-3 py-2 text-xs text-[var(--qp-text)] bg-[var(--qp-bg)] placeholder:text-[var(--qp-text-dim)] focus:outline-none focus:border-[var(--qp-border-hover)] transition"
                  />
                </div>
              ))}

              {[
                {
                  label: 'Preferred broker',
                  value: preferredBroker,
                  onChange: setPreferredBroker,
                  options: ['Zerodha', 'Dhan', 'Alpaca', 'Other'],
                },
                {
                  label: 'GCP setup status',
                  value: gcpStatus,
                  onChange: setGcpStatus,
                  options: ['Need Help Setting Up GCP', 'Already Have GCP Account', 'Want Fully Managed Deployment'],
                },
              ].map((sel) => (
                <div key={sel.label}>
                  <label className="block text-[10px] uppercase tracking-widest text-[var(--qp-text-dim)] font-medium mb-1.5">{sel.label}</label>
                  <select
                    value={sel.value}
                    onChange={(e) => sel.onChange(e.target.value)}
                    className="w-full border border-[var(--qp-border)] rounded-md px-3 py-2 text-xs text-[var(--qp-text)] bg-[var(--qp-bg)] focus:outline-none focus:border-[var(--qp-border-hover)] cursor-pointer transition"
                  >
                    {sel.options.map((o) => <option key={o}>{o}</option>)}
                  </select>
                </div>
              ))}

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-md bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <><Loader2 className="w-3.5 h-3.5 animate-spin" />Submitting...</>
                ) : (
                  <><ShieldCheck className="w-3.5 h-3.5" />Submit request (₹14,999)<ArrowRight className="w-3.5 h-3.5" /></>
                )}
              </button>

              <p className="text-[10px] text-[var(--qp-text-dim)] text-center">
                Engineer-assisted setup within 2 business hours.
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
