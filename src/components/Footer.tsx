'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldCheck, Mail, MapPin, Building2, AlertTriangle, ExternalLink } from 'lucide-react';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import { LEGAL_ENTITY } from '@/config/legalConfig';

export default function Footer() {
  return (
    <footer className="border-t border-zinc-800/80 bg-zinc-950 text-zinc-400 text-xs pt-12 pb-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        
        {/* Main Footer Links Grid */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          
          {/* Column 1: Branding & Entity Info */}
          <div className="space-y-3 md:col-span-1">
            <CrucibleLogo href="/" size="md" showBadge="PRO" />

            <div className="space-y-1 text-zinc-400 text-xs leading-relaxed">
              <p className="font-semibold text-zinc-200">
                {LEGAL_ENTITY.name}
              </p>
              <p className="text-[11px] text-zinc-400">
                Independent Quantitative Algorithmic Infrastructure
              </p>
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-300 font-medium pt-0.5">
                <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>{LEGAL_ENTITY.cityStateCountry}</span>
              </div>
              <p className="text-[10px] font-sans text-zinc-500">
                CIN: <span className="text-zinc-400 font-bold">{LEGAL_ENTITY.cin}</span>
              </p>
              <p className="text-[11px] text-zinc-400">
                Engineered by <strong className="text-zinc-200 font-bold">PRIYANKIT RAJ</strong> ({LEGAL_ENTITY.founderTitle})
              </p>
            </div>

            <div className="pt-2 text-[11px] text-zinc-400 space-y-1">
              <div className="flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-sky-400 flex-shrink-0" />
                <a href={`mailto:${LEGAL_ENTITY.contactEmail}`} className="text-[11px] text-sky-400 hover:underline">
                  Contact Us: {LEGAL_ENTITY.contactEmail}
                </a>
              </div>
              <div className="flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                <button
                  type="button"
                  onClick={() => {
                    if (typeof window !== 'undefined') {
                      window.dispatchEvent(
                        new CustomEvent('open-support-chat', { detail: { open: true } })
                      );
                    }
                  }}
                  className="text-[11px] text-emerald-400 hover:underline cursor-pointer font-medium"
                >
                  24/7 Support Desk
                </button>
                <span className="text-[10px] text-zinc-500">({LEGAL_ENTITY.supportEmail})</span>
              </div>
            </div>

            <div className="flex items-center space-x-2 text-[11px] text-emerald-400 font-sans pt-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>Real-Time Cloud Execution Nodes Active</span>
            </div>

            {/* Official NVIDIA Inception Program Member Badge */}
            <div className="pt-2">
              <div className="inline-block bg-white/95 hover:bg-white px-3 py-1.5 rounded-md border border-white/20 shadow-xs transition-opacity">
                <img
                  src="/nvidia-inception-program-badge-rgb-for-screen.svg"
                  alt="Official NVIDIA Inception Program Member"
                  width={102}
                  height={44}
                  className="h-11 w-auto object-contain"
                />
              </div>
            </div>
          </div>

          {/* Column 2: Product Suite */}
          <div className="space-y-3">
            <h4 className="font-bold text-zinc-200 uppercase tracking-wider text-[11px] font-sans">Product Infrastructure</h4>
            <ul className="space-y-2">
              <li>
                <Link href="/deployments" className="hover:text-sky-400 transition-colors">Command Center &amp; Paper Engine</Link>
              </li>
              <li>
                <Link href="/builder" className="hover:text-sky-400 transition-colors">Vectorized Backtest Engine</Link>
              </li>
              <li>
                <Link href="/deployments" className="hover:text-sky-400 transition-colors">Multi-Account Routing Engine</Link>
              </li>
              <li>
                <Link href="/analytics" className="hover:text-sky-400 transition-colors">Risk Analytics &amp; 99% VaR</Link>
              </li>
              <li>
                <Link href="/strategy/ai-builder" className="hover:text-sky-400 transition-colors">AI Natural Language Compiler</Link>
              </li>
              <li>
                <Link href="/compare" className="hover:text-sky-400 transition-colors">Platform Comparisons</Link>
              </li>
              <li>
                <Link href="/docs" className="text-sky-400 hover:underline transition-colors flex items-center gap-1">
                  <span>Public Documentation &amp; Engine Specs</span>
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Legal, DPDP & Grievance */}
          <div className="space-y-3">
            <h4 className="font-bold text-zinc-200 uppercase tracking-wider text-[11px] font-sans">Legal &amp; Grievance Redressal</h4>
            <ul className="space-y-2 text-[11px]">
              <li>
                <Link href="/terms" className="hover:text-sky-400 transition-colors">Terms &amp; Conditions</Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-sky-400 transition-colors">Privacy Policy (DPDP Act 2023)</Link>
              </li>
              <li>
                <Link href="/cookie-policy" className="hover:text-sky-400 transition-colors">Cookie Policy</Link>
              </li>
              <li>
                <Link href="/refund-policy" className="hover:text-sky-400 transition-colors">Refund &amp; Billing Policy</Link>
              </li>
              <li>
                <Link href="/cancellation-policy" className="hover:text-sky-400 transition-colors">Cancellation Policy</Link>
              </li>
              <li>
                <Link href="/security" className="hover:text-sky-400 transition-colors">Security &amp; Vulnerability Disclosure</Link>
              </li>
            </ul>
          </div>

          {/* Column 4: Regulatory & Grievance Desk */}
          <div className="space-y-3">
            <h4 className="font-bold text-zinc-200 uppercase tracking-wider text-[11px] font-sans">SEBI &amp; Grievance Desk</h4>
            <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-2 text-[11px]">
              <div className="text-zinc-200 font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                <span>Statutory Grievance Officer</span>
              </div>
              <p className="text-zinc-400 text-[10px] leading-relaxed">
                <strong>{LEGAL_ENTITY.grievanceOfficer.name}</strong><br />
                {LEGAL_ENTITY.grievanceOfficer.designation}<br />
                Email:{' '}
                <a href={`mailto:${LEGAL_ENTITY.grievanceOfficer.email}`} className="text-sky-400 hover:underline">
                  {LEGAL_ENTITY.grievanceOfficer.email}
                </a>
              </p>
              <div className="text-[10px] text-zinc-500 pt-1 border-t border-zinc-800">
                Turnaround: Ack within 48h • Resolution within 30d (IT Rules 2021)
              </div>
            </div>
            <ul className="space-y-1.5 font-sans text-[11px] pt-1">
              <li>
                <Link href="/compliance" className="hover:text-sky-400 transition-colors flex items-center gap-1">
                  <span>SEBI Architecture Guidelines</span>
                </Link>
              </li>
              <li>
                <Link href="/status" className="hover:text-sky-400 transition-colors">Platform Telemetry Status</Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Mandatory Statutory & Algo-Specific Risk Disclosure Box */}
        <div className="p-4 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-2.5 text-zinc-400">
          <div className="flex items-center gap-2 text-zinc-200 uppercase text-[10px] tracking-wider font-sans font-bold">
            <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
            <span>Mandatory Regulatory (SEBI &amp; US SEC/FINRA) &amp; Algorithmic Trading Risk Disclosure</span>
          </div>
          <p className="text-[11px] leading-relaxed text-zinc-400">
            <strong>Market Risk Notice:</strong> 9 out of 10 individual traders in equity Futures &amp; Options segment incurred net losses (SEBI Study). Trading in US and Indian equities, index options, and derivatives carries substantial risk of capital loss. Past backtested performance is no guarantee of future trading returns.
          </p>
          <p className="text-[11px] leading-relaxed text-zinc-400">
            <strong>US Market &amp; SEC Rule 15c3-5 Notice:</strong> Trading US equities and options via Alpaca Securities LLC is subject to SEC Rule 15c3-5 pre-trade risk controls, FINRA PDT rules, and currency conversion fluctuations. Securities and cash in your US broker account are protected by SIPC up to $500,000 (including $250,000 for cash claims). Crucible does not hold user funds or securities.
          </p>
          <p className="text-[11px] leading-relaxed text-zinc-400">
            <strong>Technology &amp; Algo-Specific Risk:</strong> Algorithmic execution involves distinct technical risks including internet latency, cloud gateway downtime, third-party broker API outages, exchange throttling, slippage in illiquid contracts, and algorithmic logic edge cases. Crucible provides quantitative infrastructure and execution bridging; all execution grievances route to your empaneled broker-dealer.
          </p>
          <p className="text-[11px] leading-relaxed text-zinc-400 border-t border-zinc-800/80 pt-2">
            <strong>Institutional Architecture Statement:</strong> Crucible is a pure execution infrastructure and quantitative technology provider operating subordinate to regulated broker-dealers (including Alpaca Securities LLC and SEBI-registered stock brokers in India). Regulated intermediaries retain 100% investment discretion, client allocation authority, and statutory responsibility. Crucible does not manage third-party client capital, determine individual portfolio weights, or dispense investment advice.
          </p>
        </div>

        {/* Bottom Bar */}
        <div className="pt-4 border-t border-zinc-800/60 flex flex-col md:flex-row items-center justify-between gap-3 text-[11px] text-zinc-500">
          <div>
            © 2026 Crucible Technologies Private Limited. All rights reserved. • Mumbai, Maharashtra, India
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link href="/privacy" className="hover:text-zinc-300 transition-colors">Privacy Policy</Link>
            <Link href="/terms" className="hover:text-zinc-300 transition-colors">Terms of Service</Link>
            <a href={`mailto:${LEGAL_ENTITY.contactEmail}`} className="hover:text-sky-400 transition-colors text-sky-400/90">
              Contact Us ({LEGAL_ENTITY.contactEmail})
            </a>
            <Link href="/security" className="hover:text-zinc-300 transition-colors">Security</Link>
            <Link href="/compliance" className="hover:text-zinc-300 transition-colors">SEBI Compliance</Link>
          </div>
        </div>

        {/* NVIDIA Inception Trademark Attribution */}
        <div className="pt-2 text-[10px] text-zinc-500 leading-relaxed font-sans">
          NVIDIA, the NVIDIA logo, and NVIDIA Inception are trademarks and/or registered trademarks of NVIDIA Corporation in the U.S. and other countries.
        </div>
      </div>
    </footer>
  );
}

