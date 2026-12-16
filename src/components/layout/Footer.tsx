'use client';

import Link from 'next/link';
import { AlertTriangle, Shield, MapPin, Mail, Building2 } from 'lucide-react';
import { LEGAL_ENTITY } from '@/config/legalConfig';

export default function Footer() {
  return (
    <footer className="w-full border-t border-qp-border bg-qp-bg-secondary text-[11px] text-qp-text-dim">
      {/* SEBI & Algo Risk Disclosure Banner */}
      <div className="px-6 py-3 border-b border-qp-border/50 bg-amber-950/20">
        <div className="max-w-screen-2xl mx-auto flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-qp-amber flex-shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="leading-relaxed">
              <span className="font-semibold text-qp-amber">Mandatory SEBI Risk Notice:</span>{' '}
              9 out of 10 individual traders in equity Futures and Options Segment incurred net losses.
              Trading in derivatives and equities carries substantial capital risk.
            </p>
            <p className="leading-relaxed text-qp-text-dim/80">
              <span className="font-semibold text-qp-text">Algorithmic &amp; Latency Risk:</span>{' '}
              Automated execution involves technical risks including internet latency, cloud gateway outages, third-party broker API rate limits, and market slippage. Past strategy backtest performance does not guarantee future live returns.
            </p>
          </div>
        </div>
      </div>

      {/* Non-Advisory & Vendor Subordination Notice */}
      <div className="px-6 py-3 border-b border-qp-border/40">
        <div className="max-w-screen-2xl mx-auto flex items-start gap-3">
          <Shield className="w-4 h-4 text-orange-400 flex-shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <span className="font-semibold text-qp-text">Technology Vendor Disclosure:</span>{' '}
            {LEGAL_ENTITY.name} is an independent quantitative technology platform and NOT a SEBI-registered broker, RIA, or RA. Order execution, margin calls, and trading grievances route directly to your empaneled SEBI-registered stock broker.
          </p>
        </div>
      </div>

      {/* Corporate Meta & Legal Quick Links */}
      <div className="px-6 py-3 bg-zinc-950/60 flex flex-col md:flex-row items-center justify-between gap-3 text-[10px]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-semibold text-zinc-300">{LEGAL_ENTITY.name}</span>
          <span className="text-zinc-500 font-sans">CIN: {LEGAL_ENTITY.cin}</span>
          <span className="text-zinc-400">
            Support:{' '}
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(
                    new CustomEvent('open-support-chat', { detail: { open: true } })
                  );
                }
              }}
              className="text-emerald-400 hover:underline cursor-pointer font-medium"
            >
              24/7 AI Desk
            </button>
            {' • '}
            <a href={`mailto:${LEGAL_ENTITY.supportEmail}`} className="text-orange-400 hover:underline">
              {LEGAL_ENTITY.supportEmail}
            </a>
            {' • '}Contact:{' '}
            <a href={`mailto:${LEGAL_ENTITY.contactEmail}`} className="text-orange-400 hover:underline">
              {LEGAL_ENTITY.contactEmail}
            </a>
          </span>
        </div>

        <div className="flex items-center gap-3">
          <Link href="/terms" className="hover:text-zinc-300 transition-colors">Terms</Link>
          <Link href="/privacy" className="hover:text-zinc-300 transition-colors">Privacy (DPDP)</Link>
          <Link href="/cookie-policy" className="hover:text-zinc-300 transition-colors">Cookies</Link>
          <Link href="/refund-policy" className="hover:text-zinc-300 transition-colors">Refunds</Link>
          <Link href="/security" className="hover:text-zinc-300 transition-colors">Security</Link>
          <Link href="/compliance" className="hover:text-zinc-300 transition-colors">SEBI Compliance</Link>
        </div>
      </div>
    </footer>
  );
}

