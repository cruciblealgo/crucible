'use client';

import { useState } from 'react';
import {
  X,
  Server,
  Zap,
  Lock,
  Percent,
  CheckCircle2,
  Loader2,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';

interface PrivateTerminalDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function PrivateTerminalDrawer({
  isOpen,
  onClose,
}: PrivateTerminalDrawerProps) {
  const [name, setName] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [preferredBroker, setPreferredBroker] = useState('Dhan');
  const [gcpStatus, setGcpStatus] = useState('Need Help Setting Up GCP');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim() || !whatsappNumber.trim()) {
      setError('Please provide your name and WhatsApp number.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          whatsappNumber: whatsappNumber.trim(),
          preferredBroker,
          gcpStatus,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Failed to submit lead request.');
        return;
      }

      setSubmitted(true);
    } catch (err) {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setSubmitted(false);
    setName('');
    setWhatsappNumber('');
    setError(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex justify-end">
      <div className="w-full max-w-lg bg-qp-bg border-l border-qp-border h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-300 relative overflow-y-auto">
        {/* Header */}
        <div className="p-6 border-b border-qp-border flex items-center justify-between sticky top-0 bg-qp-bg/90 backdrop-blur-md z-10">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)]">
              <Server className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-qp-text tracking-tight">
                Private Cloud Terminal
              </h2>
              <span className="text-xs font-sans font-semibold text-[var(--qp-text)]">
                ₹14,999 One-Time Lifetime Setup
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-qp-text-dim hover:text-qp-text hover:bg-qp-card/60 transition-smooth cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6 flex-1">
          {/* Value Propositions */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-qp-text-dim uppercase tracking-wider">
              Value Proposition & Performance
            </h3>

            <div className="grid grid-cols-1 gap-2.5">
              <div className="glass-card-solid p-3.5 flex items-start gap-3 border-qp-border/50">
                <div className="p-2 rounded-lg bg-zinc-800/50 text-[var(--qp-text)] flex-shrink-0 mt-0.5">
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-qp-text">Sub-second Execution Speed</h4>
                  <p className="text-[11px] text-qp-text-dim mt-0.5 leading-relaxed">
                    Isolated private compute prevents 9:15 AM server contention. Dedicated WebSocket connection to your broker's order gateway.
                  </p>
                </div>
              </div>

              <div className="glass-card-solid p-3.5 flex items-start gap-3 border-qp-border/50">
                <div className="p-2 rounded-lg bg-qp-emerald/10 text-qp-emerald flex-shrink-0 mt-0.5">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-qp-text">100% Private API Keys</h4>
                  <p className="text-[11px] text-qp-text-dim mt-0.5 leading-relaxed">
                    API keys hosted strictly on your personal Google Cloud Platform (GCP) instance — zero shared infrastructure.
                  </p>
                </div>
              </div>

              <div className="glass-card-solid p-3.5 flex items-start gap-3 border-qp-border/50">
                <div className="p-2 rounded-lg bg-qp-amber/10 text-qp-amber flex-shrink-0 mt-0.5">
                  <Percent className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-qp-text">Zero Monthly Per-Trade Commissions</h4>
                  <p className="text-[11px] text-qp-text-dim mt-0.5 leading-relaxed">
                    No ongoing subscription cut. Pay once for setup; run unlimited automated trades forever.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Lead Capture Form */}
          {submitted ? (
            <div className="glass-card-solid p-6 border-qp-emerald/40 text-center space-y-3 my-4">
              <div className="w-12 h-12 rounded-full bg-qp-emerald/20 border border-qp-emerald/40 text-qp-emerald flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-qp-text">Setup Request Received!</h3>
              <p className="text-xs text-qp-text-muted leading-relaxed">
                Thank you, <strong className="text-qp-text">{name}</strong>. Our Quant Infrastructure Engineer will reach out to you on WhatsApp (<span className="font-sans text-[var(--qp-text)]">{whatsappNumber}</span>) within 2 business hours.
              </p>
              
              <div className="pt-2 space-y-2">
                <a
                  href="/deploy/success"
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-semibold hover:bg-zinc-800/60 transition-smooth cursor-pointer"
                >
                  <Server className="w-4 h-4" />
                  Proceed to GCP Cloud Shell Command Center
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
                <button
                  onClick={handleReset}
                  className="w-full py-2 rounded-xl bg-qp-card border border-qp-border text-qp-text-dim text-xs font-medium hover:text-qp-text hover:border-qp-border-hover transition-smooth cursor-pointer"
                >
                  Close & Return to Dashboard
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <h3 className="text-xs font-semibold text-qp-text-dim uppercase tracking-wider">
                Request Private Terminal Setup
              </h3>

              {error && (
                <div className="p-3 rounded-lg bg-qp-rose/10 border border-qp-rose/30 text-xs text-qp-rose">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-qp-text-muted mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Vikramaditya Sharma"
                  className="w-full bg-qp-bg border border-qp-border rounded-xl px-3.5 py-2.5 text-xs text-qp-text placeholder:text-qp-text-dim/50 focus:outline-none focus:border-[var(--qp-border)] transition-smooth"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-qp-text-muted mb-1.5">
                  WhatsApp Number
                </label>
                <input
                  type="tel"
                  required
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full bg-qp-bg border border-qp-border rounded-xl px-3.5 py-2.5 text-xs text-qp-text placeholder:text-qp-text-dim/50 focus:outline-none focus:border-[var(--qp-border)] transition-smooth font-sans"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-qp-text-muted mb-1.5">
                  Preferred Broker
                </label>
                <select
                  value={preferredBroker}
                  onChange={(e) => setPreferredBroker(e.target.value)}
                  className="w-full bg-qp-bg border border-qp-border rounded-xl px-3.5 py-2.5 text-xs text-qp-text focus:outline-none focus:border-[var(--qp-border)] transition-smooth cursor-pointer"
                >
                  <option>Dhan</option>
                  <option>Zerodha</option>
                  <option>Alpaca</option>
                  <option>Other Broker</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-qp-text-muted mb-1.5">
                  GCP Account Status
                </label>
                <select
                  value={gcpStatus}
                  onChange={(e) => setGcpStatus(e.target.value)}
                  className="w-full bg-qp-bg border border-qp-border rounded-xl px-3.5 py-2.5 text-xs text-qp-text focus:outline-none focus:border-[var(--qp-border)] transition-smooth cursor-pointer"
                >
                  <option>Need Help Setting Up GCP</option>
                  <option>Already Have GCP Account</option>
                  <option>Want Fully Managed Deployment</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-[var(--qp-border)] text-[var(--qp-text)] font-semibold text-xs hover:bg-zinc-800/50 animate-glow-pulse transition-smooth cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Submitting Setup Request...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    Request Private Terminal Setup (₹14,999)
                    <ArrowRight className="w-3.5 h-3.5 ml-1" />
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
