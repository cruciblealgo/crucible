'use client';

import { X, ExternalLink, ShieldCheck, Server, Sparkles, CheckCircle2, ArrowRight } from 'lucide-react';
import { BROKER_AFFILIATE_LINKS } from '@/config/brokerLinks';

interface BrokerAffiliateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPrivateTerminal: () => void;
}

export default function BrokerAffiliateModal({
  isOpen,
  onClose,
  onOpenPrivateTerminal,
}: BrokerAffiliateModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-4">
      <div className="bg-qp-bg border border-qp-border rounded-2xl max-w-2xl w-full p-6 lg:p-8 shadow-2xl relative overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Glow effect */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-zinc-800/50 blur-[80px] rounded-full pointer-events-none" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-xl text-qp-text-dim hover:text-qp-text hover:bg-qp-card/60 transition-smooth cursor-pointer z-10"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="mb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-semibold mb-3">
            <ShieldCheck className="w-3.5 h-3.5" />
            Live Execution Infrastructure
          </div>
          <h2 className="text-xl lg:text-2xl font-bold text-qp-text tracking-tight">
            Connect Live Broker Account
          </h2>
          <p className="text-xs lg:text-sm text-qp-text-dim mt-1.5 leading-relaxed">
            Select your preferred deployment method to switch from paper trading to automated live market execution.
          </p>
        </div>

        {/* Two Options */}
        <div className="space-y-4">
          {/* ── Option A: Open Dedicated Trading Account ── */}
          <div className="glass-card-solid p-5 hover:border-[var(--qp-border)] transition-all border-qp-border/60 relative group">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-qp-emerald/10 border border-qp-emerald/30 text-qp-emerald flex-shrink-0 mt-0.5">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
                  <h3 className="text-base font-bold text-qp-text flex items-center gap-2">
                    Option A: Open Dedicated Trading Account
                    <span className="bg-qp-emerald/20 text-qp-emerald text-[10px] font-sans px-2 py-0.5 rounded-full border border-qp-emerald/30 font-semibold">
                      Recommended
                    </span>
                  </h3>
                </div>
                <p className="text-xs text-qp-text-muted mb-4 leading-relaxed">
                  Keep your automated bot trades isolated from your manual investments. Open a free dedicated broker account in 5 minutes.
                </p>

                {/* Partner Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <a
                    href={BROKER_AFFILIATE_LINKS.ZERODHA}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between px-4 py-3 rounded-xl bg-qp-bg border border-[var(--qp-border)] text-[var(--qp-text)] font-semibold text-xs hover:bg-zinc-800/50 hover:border-[var(--qp-border)] transition-smooth group/btn"
                  >
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-qp-emerald" />
                      Open Zerodha Account
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 group-hover/btn:translate-x-0.5 transition-transform" />
                  </a>

                  <a
                    href={BROKER_AFFILIATE_LINKS.DHAN}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between px-4 py-3 rounded-xl bg-qp-bg border border-qp-emerald/40 text-qp-emerald font-semibold text-xs hover:bg-qp-emerald/10 hover:border-qp-emerald/60 transition-smooth group/btn"
                  >
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-qp-emerald" />
                      Open Dhan Account
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 group-hover/btn:translate-x-0.5 transition-transform" />
                  </a>

                  <a
                    href={BROKER_AFFILIATE_LINKS.ALPACA}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between px-4 py-3 rounded-xl bg-qp-bg border border-white/10 text-zinc-200 font-semibold text-xs hover:bg-white/5 hover:border-white/20 transition-smooth group/btn sm:col-span-2"
                  >
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-qp-emerald" />
                      Open Alpaca Account (US Markets)
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 group-hover/btn:translate-x-0.5 transition-transform" />
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* ── Option B: Deploy Private Cloud Terminal ── */}
          <div className="glass-card-solid p-5 hover:border-[var(--qp-border)] transition-all border-qp-border/60 relative group">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] flex-shrink-0 mt-0.5">
                <Server className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
                  <h3 className="text-base font-bold text-qp-text">
                    Option B: Deploy Private Cloud Terminal
                  </h3>
                  <span className="text-xs font-sans font-bold text-[var(--qp-text)]">
                    ₹14,999 One-Time
                  </span>
                </div>
                <p className="text-xs text-qp-text-muted mb-4 leading-relaxed">
                  Already have an account? Host your strategy on your own private cloud server with dedicated performance and complete API key isolation.
                </p>

                <button
                  onClick={() => {
                    onClose();
                    onOpenPrivateTerminal();
                  }}
                  className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[var(--qp-border)] text-[var(--qp-text)] font-semibold text-xs hover:bg-zinc-800/50 animate-glow-pulse transition-smooth cursor-pointer"
                >
                  <Server className="w-4 h-4" />
                  Deploy on Private GCP Cloud
                  <ArrowRight className="w-3.5 h-3.5 ml-1" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer info & Affiliate Disclosure */}
        <div className="mt-6 space-y-1.5 text-center">
          <p className="text-[11px] text-qp-text-dim">
            🔒 Crucible does not store broker login passwords. API keys are encrypted with AES-256 GCM.
          </p>
          <p className="text-[10px] text-qp-text-muted leading-tight">
            <em>Affiliate Disclosure:</em> Opening an account via partner links supports Crucible via standard referral compensation at zero additional cost to you. Trading operations and fund settlements are managed solely by the respective SEBI-registered broker.
          </p>
        </div>
      </div>
    </div>
  );
}

