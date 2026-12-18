'use client';

import Link from 'next/link';
import { useState, useEffect } from 'react';
import { Lightbulb, X, ExternalLink, ShieldCheck } from 'lucide-react';

interface AffiliateRibbonProps {
  onOpenBrokerModal: () => void;
  onOpenPrivateTerminal: () => void;
}

const STORAGE_KEY = 'qp_affiliate_ribbon_dismissed';

export default function AffiliateRibbon({
  onOpenBrokerModal,
  onOpenPrivateTerminal,
}: AffiliateRibbonProps) {
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    const isDismissed = localStorage.getItem(STORAGE_KEY);
    if (!isDismissed) {
      setDismissed(false);
    }
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    localStorage.setItem(STORAGE_KEY, 'true');
  };

  if (dismissed) return null;

  return (
    <div className="w-full mb-4 lg:mb-6 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] p-3 lg:px-4 lg:py-3 relative">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        {/* Left: Info */}
        <div className="flex items-start md:items-center gap-3 pr-6">
          <div className="p-2 rounded-lg bg-zinc-800/50 border border-[var(--qp-border)]/20 flex-shrink-0 text-[var(--qp-text)] mt-0.5 md:mt-0">
            <Lightbulb className="w-4 h-4" />
          </div>
          <p className="text-xs text-qp-text-muted leading-relaxed">
            <strong className="text-qp-text font-semibold">Pro Tip:</strong> Experienced quants use dedicated sub-accounts for algorithmic execution to keep PnL isolated. Open a free Dhan or Zerodha account to link your bot.
          </p>
        </div>

        {/* Right: CTAs */}
        <div className="flex items-center gap-2 flex-shrink-0 w-full md:w-auto justify-end">
          <Link
            href="/broker-setup"
            className="flex-1 md:flex-none flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-semibold hover:bg-zinc-800/60 transition-smooth cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Connect Dedicated Broker
          </Link>
          <Link
            href="/terminal"
            className="flex-1 md:flex-none flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-qp-card border border-qp-border text-qp-text-dim text-xs font-medium hover:text-qp-text hover:border-qp-border-hover transition-smooth cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Private GCP Cloud
          </Link>
          <button
            onClick={handleDismiss}
            className="p-1.5 rounded-lg text-qp-text-dim hover:text-qp-text hover:bg-qp-card/60 transition-smooth cursor-pointer ml-1"
            title="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
