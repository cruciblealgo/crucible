'use client';

import React from 'react';
import Link from 'next/link';
import { 
  ArrowLeft, ShieldCheck, Cpu, Building2, Mail, Scale, 
  Terminal, Bot, CheckCircle2, Lock, ArrowUpRight, Activity, Zap
} from 'lucide-react';
import { LEGAL_ENTITY } from '@/config/legalConfig';
import { FounderLeadershipSection } from '@/components/brand/FounderLeadershipSection';

export function AboutClientView() {
  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-[var(--qp-text)] font-sans p-6 sm:p-12 transition-colors">
      {/* ── Top Header Bar ── */}
      <div className="max-w-4xl mx-auto border-b border-[var(--qp-border)] pb-6 mb-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link 
            className="p-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] hover:text-[var(--qp-text)] text-[var(--qp-text-muted)] transition-colors apple-press" 
            href="/"
            title="Return to Home"
          >
            <ArrowLeft className="w-4 h-4"/>
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--qp-text)] font-sans">
              About Crucible
            </h1>
            <p className="text-xs text-[var(--qp-text-muted)] font-sans mt-0.5">
              Corporate Architecture, Dual-Engine Technology &amp; Regulatory Framework
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/status"
            className="flex items-center gap-2 text-[11px] px-3 py-1.5 rounded-full bg-[var(--qp-surface)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] transition-colors font-sans"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span>Telemetry: 99.98%</span>
          </Link>
          <span className="text-[10px] px-2.5 py-1 rounded-full bg-[var(--qp-bg-secondary)] text-[var(--qp-text-dim)] border border-[var(--qp-border)] font-semibold font-sans">
            Production v2.0
          </span>
        </div>
      </div>

      <div className="max-w-4xl mx-auto space-y-10 text-[var(--qp-text-muted)] leading-relaxed text-xs">
        
        {/* ── Platform & Corporate Identity ── */}
        <section className="p-6 sm:p-7 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-[var(--qp-text)] font-semibold text-sm">
              <Building2 className="w-4 h-4 text-[var(--qp-text-muted)]" />
              <h2>Platform &amp; Corporate Identity</h2>
            </div>
            <span className="text-[11px] font-sans text-[var(--qp-text-dim)]">
              Founded by Priyankit Raj
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
              <div className="text-[var(--qp-text-dim)] uppercase text-[10px] font-semibold tracking-wider font-sans">
                Platform Name &amp; Edition
              </div>
              <div className="text-[var(--qp-text)] font-bold text-sm">
                {LEGAL_ENTITY.name}
              </div>
              <div className="text-[var(--qp-text-muted)] font-sans text-xs">
                Founder &amp; Principal Architect: {LEGAL_ENTITY.founder}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
              <div className="text-[var(--qp-text-dim)] uppercase text-[10px] font-semibold tracking-wider font-sans">
                Regulatory Role &amp; Entity Classification
              </div>
              <div className="text-[var(--qp-text)] font-semibold text-xs">
                Quantitative Software &amp; Tech Vendor
              </div>
              <div className="text-[var(--qp-text-muted)] text-[11px] leading-relaxed">
                Strictly subordinate to SEBI-registered brokers. Non-custodial, non-advisory quantitative technology infrastructure.
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[var(--qp-text-muted)]">
              <Mail className="w-4 h-4 text-[var(--qp-text-dim)] shrink-0" />
              <span>
                Support: <a href={`mailto:${LEGAL_ENTITY.supportEmail}`} className="text-[var(--qp-text)] hover:underline font-medium">{LEGAL_ENTITY.supportEmail}</a>
                <span className="mx-2 text-[var(--qp-border)] select-none">·</span>
                Founder Desk: <a href={`mailto:${LEGAL_ENTITY.founderEmail}`} className="text-[var(--qp-text)] hover:underline font-medium">{LEGAL_ENTITY.founderEmail}</a>
              </span>
            </div>
            <div className="flex items-center gap-3 text-[11px]">
              <Link href="/terms" className="text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors underline underline-offset-2">Terms</Link>
              <Link href="/privacy" className="text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors underline underline-offset-2">Privacy</Link>
              <Link href="/security" className="text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors underline underline-offset-2">Security</Link>
            </div>
          </div>
        </section>

        {/* ── Founder Leadership Strip ── */}
        <FounderLeadershipSection id="leadership" />

        {/* ── Mission & Philosophy ── */}
        <section className="p-6 sm:p-7 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs space-y-3">
          <h2 className="text-sm font-semibold text-[var(--qp-text)] flex items-center gap-2">
            <Zap className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <span>Our Mission</span>
          </h2>
          <p className="text-[var(--qp-text-muted)] leading-relaxed text-xs">
            Crucible was architected by <strong>Priyankit Raj</strong> with a single mission: to eliminate the institutional divide in quantitative execution. For decades, multi-broker order routing, pre-trade risk checks, vectorized backtesting, and systematic capital sizing were restricted to specialized hedge funds and proprietary trading desks. Crucible delivers institutional execution infrastructure directly to retail traders, quantitative researchers, and systematic investors across <strong>US Cash Equities &amp; ETFs (NYSE/NASDAQ via Alpaca)</strong> and <strong>Indian Cash Equities &amp; ETFs (NSE/BSE via Zerodha &amp; Dhan)</strong>.
          </p>
        </section>

        {/* ── Two Flagship Technologies: Furnace Studio vs Crucible Copilot ── */}
        <section className="p-6 sm:p-7 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs space-y-6">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-dim)] text-[10px] font-semibold tracking-wider uppercase font-sans mb-2">
              Dual-Engine Architecture
            </div>
            <h2 className="text-base font-bold text-[var(--qp-text)] tracking-tight">Two Purpose-Built Systems, One Unified Platform</h2>
            <p className="text-[var(--qp-text-muted)] text-xs mt-1">
              Crucible segregates automated code execution from quantitative financial reasoning to guarantee deterministic performance, cross-market compliance, and zero hallucinations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Furnace Studio Card */}
            <div className="p-5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] transition-all flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-[var(--qp-surface)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] font-semibold">
                    EXECUTION ENGINE
                  </span>
                  <Terminal className="w-4 h-4 text-[var(--qp-text-muted)]" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--qp-text)]">Furnace Studio</h3>
                  <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                    Python Strategy Synthesizer, Vectorized Backtester &amp; Multi-Venue Execution Bridge.
                  </p>
                </div>
                <ul className="space-y-2 text-[11px] text-[var(--qp-text-muted)] pt-3 border-t border-[var(--qp-border)]">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--qp-text-dim)] shrink-0 mt-0.5" />
                    <span>Converts algorithmic prompts into production-grade Python AST code with strict parameter validation.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--qp-text-dim)] shrink-0 mt-0.5" />
                    <span>Multi-asset backtesting across OHLCV data for US Cash Equities &amp; Macro ETFs (NYSE/NASDAQ) and Indian Cash Equities &amp; ETFs (NSE/BSE).</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--qp-text-dim)] shrink-0 mt-0.5" />
                    <span>Direct low-latency API execution and deterministic Python export across Alpaca, DhanHQ, and Zerodha Kite.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--qp-text-dim)] shrink-0 mt-0.5" />
                    <span>Global Market Horizon: Synchronizes US Market Hours (09:30–16:00 EST) and Indian Market Hours (09:15–15:30 IST).</span>
                  </li>
                </ul>
              </div>
              <Link
                href="/builder"
                className="apple-btn-secondary inline-flex items-center justify-between w-full px-3.5 py-2.5 text-xs font-semibold text-[var(--qp-text)]"
              >
                <span>Launch Furnace Studio</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
              </Link>
            </div>

            {/* Crucible Copilot Card */}
            <div className="p-5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] transition-all flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-[var(--qp-surface)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] font-semibold">
                    FINANCIAL BRAIN
                  </span>
                  <Bot className="w-4 h-4 text-[var(--qp-text-muted)]" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--qp-text)]">Crucible Copilot</h3>
                  <p className="text-[11px] text-[var(--qp-text-muted)] mt-1">
                    Conversational Quantitative Intelligence, Position Sizing Math &amp; Market Research.
                  </p>
                </div>
                <ul className="space-y-2 text-[11px] text-[var(--qp-text-muted)] pt-3 border-t border-[var(--qp-border)]">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--qp-text-dim)] shrink-0 mt-0.5" />
                    <span>Deterministic capital math: Kelly criterion, ATR volatility sizing, and Value-at-Risk (VaR) formulas.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--qp-text-dim)] shrink-0 mt-0.5" />
                    <span>Explains quantitative indicators: Supertrend, VWAP, Bollinger Bands, RSI divergence, and ATR volatility sizing.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--qp-text-dim)] shrink-0 mt-0.5" />
                    <span>Strict non-advisory boundaries: no stock tips, no discretionary buy/sell recommendations.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--qp-text-dim)] shrink-0 mt-0.5" />
                    <span>Privacy guarantee under DPDP Act 2023: zero model training on your proprietary prompts.</span>
                  </li>
                </ul>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('open-guide-chatbot', { detail: { query: 'How does Crucible Copilot calculate Kelly Criterion position sizing?' } }));
                  }
                }}
                className="apple-btn-secondary inline-flex items-center justify-between w-full px-3.5 py-2.5 text-xs font-semibold text-[var(--qp-text)] text-left"
              >
                <span>Ask Crucible Copilot</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
              </button>
            </div>
          </div>
        </section>

        {/* ── Core Architectural Principles ── */}
        <section className="p-6 sm:p-7 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs space-y-4">
          <h2 className="text-sm font-semibold text-[var(--qp-text)]">Core Architectural Principles</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
              <div className="text-[var(--qp-text)] font-semibold text-xs flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[var(--qp-text-muted)]" />
                <span>Pre-Trade Risk Collars</span>
              </div>
              <div className="text-[var(--qp-text-muted)] text-[11px] leading-relaxed">
                Pre-trade price band checks, fat-finger filters, and single-order caps executed client-side and gateway-side prior to broker transmission.
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
              <div className="text-[var(--qp-text)] font-semibold text-xs flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[var(--qp-text-muted)]" />
                <span>SEBI-Compliant Auditability</span>
              </div>
              <div className="text-[var(--qp-text-muted)] text-[11px] leading-relaxed">
                Static IP routing gateways, SHA-256 strategy hash audit trails, and automated Algo-ID tagging compliant with SEBI circulars.
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
              <div className="text-[var(--qp-text)] font-semibold text-xs flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-[var(--qp-text-muted)]" />
                <span>Zero Custody (BYOK / BYOB)</span>
              </div>
              <div className="text-[var(--qp-text-muted)] text-[11px] leading-relaxed">
                Bring Your Own Key / Bring Your Own Broker. Crucible never touches, holds, or commingles trader capital. Credentials are encrypted in an AES-256-GCM hardware vault.
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1">
              <div className="text-[var(--qp-text)] font-semibold text-xs flex items-center gap-1.5">
                <Cpu className="w-4 h-4 text-[var(--qp-text-muted)]" />
                <span>Sandboxed Code Synthesis</span>
              </div>
              <div className="text-[var(--qp-text-muted)] text-[11px] leading-relaxed">
                Python strategy code executes in an isolated ephemeral execution environment with blocked network access and strict execution timeouts.
              </div>
            </div>
          </div>
        </section>

        {/* ── Grievance & Regulatory Desk ── */}
        <section className="p-6 sm:p-7 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm">
            <Scale className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>Statutory Grievance &amp; Compliance Redressal</h2>
          </div>
          <p className="text-[var(--qp-text-muted)] text-xs">
            For investor inquiries, algorithmic software telemetry audits, or data protection requests pursuant to IT Rules 2021 &amp; DPDP Act 2023:
          </p>
          <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2 text-xs text-[var(--qp-text)] font-sans">
            <div><span className="text-[var(--qp-text-dim)]">Grievance Officer:</span> {LEGAL_ENTITY.grievanceOfficer.name} ({LEGAL_ENTITY.grievanceOfficer.designation})</div>
            <div><span className="text-[var(--qp-text-dim)]">Email:</span> <a href={`mailto:${LEGAL_ENTITY.grievanceOfficer.email}`} className="text-[var(--qp-text)] underline font-medium">{LEGAL_ENTITY.grievanceOfficer.email}</a></div>
            <div><span className="text-[var(--qp-text-dim)]">Support:</span> <a href={`mailto:${LEGAL_ENTITY.supportEmail}`} className="text-[var(--qp-text)] underline font-medium">{LEGAL_ENTITY.supportEmail}</a></div>
            <div className="text-[11px] text-[var(--qp-text-dim)]">Statutory SLA: Acknowledged within {LEGAL_ENTITY.grievanceOfficer.acknowledgementSla}; resolution within {LEGAL_ENTITY.grievanceOfficer.resolutionSla}.</div>
          </div>
        </section>

        {/* ── Footer Navigation ── */}
        <div className="pt-6 border-t border-[var(--qp-border)] flex flex-wrap items-center justify-between gap-4 text-[11px] text-[var(--qp-text-dim)] font-sans">
          <div>© 2026 Crucible Technologies Private Limited. All rights reserved. • Mumbai, Maharashtra, India</div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/" className="hover:text-[var(--qp-text)] transition-colors">Home</Link>
            <Link href="/docs" className="hover:text-[var(--qp-text)] transition-colors">Docs</Link>
            <Link href="/terms" className="hover:text-[var(--qp-text)] transition-colors">Terms of Service</Link>
            <Link href="/privacy" className="hover:text-[var(--qp-text)] transition-colors">Privacy Policy</Link>
            <a href={`mailto:${LEGAL_ENTITY.contactEmail}`} className="hover:text-[var(--qp-text)] transition-colors underline">
              Contact Us
            </a>
          </div>
        </div>

      </div>
    </div>
  );
}
