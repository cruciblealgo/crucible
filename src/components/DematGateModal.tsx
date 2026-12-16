"use client";

import React, { useState } from "react";
import { ShieldCheck, ExternalLink, X, Sparkles, Gift, CheckCircle2 } from "lucide-react";

interface DematGateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onContinueToReport: () => void;
}

const DHAN_REFERRAL_URL = "https://dhan.co/?ref=YOUR_DHAN_PARTNER_ID";

export default function DematGateModal({ isOpen, onClose, onContinueToReport }: DematGateModalProps) {
  const [proActivated, setProActivated] = useState(false);

  if (!isOpen) return null;

  const handlePartnerClick = (url: string) => {
    // Reward 30 days of Pro tier access upon clicking referral link
    localStorage.setItem("pro_status_unlocked", "true");
    localStorage.setItem("pro_status_expires", new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString());
    setProActivated(true);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90">
      <div className="relative w-full max-w-lg rounded-2xl bg-zinc-950 border border-zinc-800 p-6 shadow-2xl font-sans text-zinc-100">
        {/* Close Button */}
        <button 
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors"
        >
          <X className="w-5 h-5"/>
        </button>

        {/* Badge */}
        <div className="inline-flex items-center gap-1.5 text-xs text-[var(--qp-text-dim)] mb-4">
          <Sparkles className="w-3.5 h-3.5"/>
          <span>Smart PnL Separation Offer</span>
        </div>

        {/* Headline */}
        <h2 className="text-xl font-bold text-white leading-tight">
          Separate Your Algo PnL for Transparent Tracking &amp; Tax Accuracy
        </h2>

        <p className="mt-2 text-xs text-zinc-400 leading-relaxed font-light">
          Mixing discretionary manual trades with algorithmic orders corrupts your performance metrics. Open a dedicated, zero-brokerage Algo Demat account with our official partners.
        </p>

        {/* Special Offer Box */}
        <div className="mt-5 p-4 rounded-lg border border-[var(--qp-border)] flex items-start gap-3">
          <div className="p-2 rounded-lg bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)]">
            <Gift className="w-5 h-5"/>
          </div>
          <div>
            <div className="text-xs font-medium text-[var(--qp-text-dim)] uppercase tracking-wider">Exclusive Trader Benefit</div>
            <div className="text-sm font-semibold text-white mt-0.5">1 Month Unlimited Free Pro Tier Access</div>
            <div className="text-[11px] text-zinc-400 font-light mt-1">
              {proActivated ? (
                <span className="text-emerald-400 flex items-center gap-1 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" /> 30 Days Pro Status Unlocked! Redirecting to partner...
                </span>
              ) : (
                "Open a free account using our partner link below to automatically unlock 30 days of Pro tier access."
              )}
            </div>
          </div>
        </div>

        {/* Partner CTA Buttons */}
        <div className="mt-6 space-y-2.5">
          <button
            onClick={() => handlePartnerClick(DHAN_REFERRAL_URL)}
            className="w-full py-3 px-4 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs flex items-center justify-between transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <div className="h-6 w-14 bg-black/20 rounded-md p-1 flex items-center justify-center">
                <img src="/images/brokers/dhan.png" alt="Dhan" className="max-h-full max-w-full object-contain" />
              </div>
              <span>Open Free Account with Dhan HQ (Instant Pro Access)</span>
            </span>
            <ExternalLink className="w-4 h-4"/>
          </button>
        </div>

        {/* Affiliate & Referral Statutory Disclosure */}
        <div className="mt-4 p-2.5 rounded-lg bg-zinc-900/60 border border-zinc-800/80 text-[10px] text-zinc-500 leading-tight">
          <strong className="text-zinc-400">Affiliate Disclosure:</strong> Crucible maintains marketing referral partnerships with SEBI-registered brokers. Opening an account via these partner links unlocks complimentary 30-day Pro access and may provide Crucible with referral benefits at zero additional cost to you.
        </div>

        {/* Skip Option */}
        <div className="mt-4 text-center">
          <button
            onClick={onContinueToReport}
            className="text-xs text-zinc-500 hover:text-[var(--qp-text)] underline transition-colors cursor-pointer"
          >
            Skip to full backtest report →
          </button>
        </div>
      </div>
    </div>
  );
}

