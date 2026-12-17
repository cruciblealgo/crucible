'use client';

import React from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Zap,
  Lock,
  ArrowRight,
  ExternalLink,
  Sparkles,
  Building2,
  CheckCircle2,
  X,
  Clock
} from 'lucide-react';
import {
  DhanLogo,
  ZerodhaLogo,
  AlpacaLogo,
} from '@/components/landing/BrokerIntegrationRibbon';

interface BrokerOnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExploreSandbox?: () => void;
}

export function BrokerOnboardingModal({
  isOpen,
  onClose,
  onExploreSandbox,
}: BrokerOnboardingModalProps) {
  React.useEffect(() => {
    if (isOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const POPULAR_BROKERS = [
    {
      code: 'ZERODHA',
      name: 'Zerodha Kite',
      badge: '1-Click Approval',
      tag: 'NSE / BSE',
      logo: <ZerodhaLogo className="w-5 h-5" />,
      href: '/brokers?connect=ZERODHA',
      isOAuth: true,
    },
    {
      code: 'DHAN',
      name: 'Dhan (DhanHQ API)',
      badge: '1-Click Approval',
      tag: 'NSE / BSE',
      logo: <DhanLogo className="w-5 h-5" />,
      href: '/brokers?connect=DHAN',
      isOAuth: false,
    },
    {
      code: 'ALPACA',
      name: 'Alpaca Markets',
      badge: 'US BYOK API',
      tag: 'US Equities',
      logo: <AlpacaLogo className="w-5 h-5" />,
      href: '/brokers?connect=ALPACA',
      isOAuth: false,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-3 sm:p-4 animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-xl max-h-[92dvh] overflow-y-auto overscroll-contain touch-pan-y rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-5 sm:p-8 shadow-2xl font-sans"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <button
          onClick={onClose}
          type="button"
          aria-label="Close modal"
          className="absolute right-4 top-4 text-slate-400 hover:text-slate-200 transition cursor-pointer p-1.5 rounded-xl hover:bg-[var(--qp-bg-secondary)]"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Top Eyebrow Badge */}
        <div className="flex items-center gap-2 mb-3">
          <span className="px-2.5 py-1 rounded-full text-[10px] font-sans font-bold uppercase bg-sky-500/10 text-sky-400 border border-sky-500/30 flex items-center gap-1.5">
            <Sparkles className="w-3 h-3" />
            <span>Step 1 of 1: Execution Gateway Setup</span>
          </span>
          <span className="text-[11px] font-sans text-slate-500">Non-Custodial</span>
        </div>

        {/* Header */}
        <div className="mb-6">
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--qp-text)] tracking-tight">
            Connect Your Execution Broker
          </h2>
          <p className="mt-1.5 text-xs text-[var(--qp-text-muted)] leading-relaxed">
            Connecting your broker unlocks your real demat available margin, streams zero-latency tick data directly to your strategies, and arms automated live order execution.
          </p>
        </div>

        {/* Broker Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
          {POPULAR_BROKERS.map((b) => (
            <Link
              key={b.code}
              href={b.href}
              onClick={onClose}
              className="p-3.5 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] hover:border-sky-500/50 hover:bg-sky-500/5 transition flex items-center justify-between group shadow-sm"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  {b.logo}
                </div>
                <div>
                  <div className="text-xs font-bold text-[var(--qp-text)] group-hover:text-sky-400 transition-colors">
                    {b.name}
                  </div>
                  <div className="text-[10px] font-sans text-[var(--qp-text-muted)]">
                    {b.badge} • {b.tag}
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-sky-400 group-hover:translate-x-0.5 transition-all" />
            </Link>
          ))}
        </div>

        {/* Non-Custodial Trust Guarantee */}
        <div className="p-3.5 rounded-xl bg-slate-900/40 border border-slate-800 text-[11px] text-slate-400 flex items-start gap-2.5 mb-6 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>
            <strong>Bank-Grade Non-Custodial Security:</strong> Crucible operates with trade-routing permissions only. We have <strong>ZERO</strong> access to deposit or withdraw your funds.
          </span>
        </div>

        {/* Bottom Studio Alternative Button */}
        <div className="pt-2 border-t border-[var(--qp-border)] flex flex-col sm:flex-row items-center justify-between gap-3">
          <span className="text-[11px] text-[var(--qp-text-muted)]">
            Want to test algorithms before linking your broker?
          </span>
          <Link
            href="/studio"
            onClick={() => {
              if (onExploreSandbox) onExploreSandbox();
              onClose();
            }}
            className="w-full sm:w-auto px-4 py-2 rounded-xl border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 font-semibold text-xs transition cursor-pointer flex items-center justify-center gap-2 shadow-sm shrink-0"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Build &amp; Backtest in Studio</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default BrokerOnboardingModal;
