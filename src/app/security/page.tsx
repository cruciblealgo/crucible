'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck, Lock, Key, Server, Bug, Building2 } from 'lucide-react';
import { LEGAL_ENTITY } from '@/config/legalConfig';

export default function SecurityPage() {
  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-[var(--qp-text)] font-sans p-6 sm:p-12 transition-colors">
      <div className="max-w-4xl mx-auto border-b border-[var(--qp-border)] pb-6 mb-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link
            className="p-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:border-[var(--qp-border-hover)] hover:text-[var(--qp-text)] transition-colors apple-press"
            href="/"
            title="Return to Home"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--qp-text)] font-sans flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[var(--qp-text-muted)]" />
              <span>Security &amp; Responsible Disclosure</span>
            </h1>
            <p className="text-xs text-[var(--qp-text-muted)] font-sans mt-0.5">
              Cryptographic Architecture &amp; Vulnerability Reporting Standards
            </p>
          </div>
        </div>
        <span className="text-[10px] px-3 py-1 rounded-full bg-[var(--qp-surface)] text-[var(--qp-text-dim)] border border-[var(--qp-border)] font-semibold font-sans">
          AES-256-GCM Vault
        </span>
      </div>

      <div className="max-w-4xl mx-auto space-y-8 text-xs text-[var(--qp-text-muted)] leading-relaxed">
        {/* Corporate Entity Details */}
        <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs space-y-2">
          <div className="text-[var(--qp-text)] font-semibold text-sm font-sans flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <span>Infrastructure Architecture &amp; Security Desk</span>
          </div>
          <p className="text-xs text-[var(--qp-text-muted)]">
            {LEGAL_ENTITY.name} (Production Edition) • Security Desk: <a href={`mailto:${LEGAL_ENTITY.grievanceOfficer.securityEmail}`} className="text-[var(--qp-text)] hover:underline font-medium">{LEGAL_ENTITY.grievanceOfficer.securityEmail}</a>
          </p>
          <p className="text-[11px] text-[var(--qp-text-dim)]">
            Engineered by Priyankit Raj • Built in compliance with SEBI Cybersecurity Guidelines, IT Rules 2021 &amp; US SEC/FINRA electronic communications standards.
          </p>
        </div>

        {/* 1. Broker Credential Security */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <Key className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>1. Broker Credential &amp; API Key Encryption</h2>
          </div>
          <p>
            Crucible implements authenticated <strong>AES-256-GCM</strong> encryption for storing broker API secrets, TOTP keys, and permanent access tokens.
          </p>
          <ul className="list-disc pl-6 space-y-1.5 text-[var(--qp-text-muted)]">
            <li><strong>Initialization Vectors (IV):</strong> A cryptographically strong, non-repeating 12-byte random IV is generated for each secret record.</li>
            <li><strong>Authentication Tags:</strong> 16-byte GCM authentication tags guarantee integrity and prevent ciphertext tampering.</li>
            <li><strong>Key Management:</strong> Encryption keys are injected via secure environment variables and are never written to source control or logs.</li>
            <li><strong>Broker Login Secrets:</strong> Broker flows that require a password or 6-digit MPIN encrypt it server-side before supported database writes. Bank account PINs are not requested.</li>
          </ul>
        </section>

        {/* 2. Transport & Database Isolation */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <Lock className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>2. Transport Layer Security &amp; Database Isolation</h2>
          </div>
          <ul className="list-disc pl-6 space-y-1.5 text-[var(--qp-text-muted)]">
            <li><strong>TLS 1.3 In-Flight:</strong> All client REST API and real-time WebSocket connections are encrypted with TLS 1.3 / HTTPS.</li>
            <li><strong>Row-Level Security (RLS):</strong> PostgreSQL database tables enforce strict tenant isolation (`auth.uid() = user_id`), ensuring users can only read/write their own strategies, broker accounts, and trade telemetry.</li>
            <li><strong>Cryptographic Verification:</strong> Direct banking settlements and incoming exchange trade alerts require strict cryptographic verification.</li>
          </ul>
        </section>

        {/* 3. Pre-Trade Risk Safety Collars */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <Server className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>3. Algorithmic Pre-Trade Guardrails (SEBI &amp; SEC Rule 15c3-5)</h2>
          </div>
          <p>
            To prevent runaway execution and market manipulation, Crucible enforces:
          </p>
          <ul className="list-disc pl-6 space-y-1.5 text-[var(--qp-text-muted)]">
            <li><strong>Pre-Trade Price Collar:</strong> Orders outside ±10% of Current Market Price (LTP) are rejected prior to transmission.</li>
            <li><strong>Max Single Order Size:</strong> Hard-coded cap of ₹25,00,000 / $30,000 USD per order slice.</li>
            <li><strong>Emergency Kill Switch:</strong> One-click emergency square-off and hard halt available across all connected broker APIs.</li>
          </ul>
        </section>

        {/* 3.1 AI Safety & Synthesis Guardrails */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <Lock className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>3.1 Copilot &amp; Strategy Synthesis Guardrails</h2>
          </div>
          <p>
            The quantitative engine underpinning <strong>Furnace Studio</strong> and <strong>Crucible Copilot</strong> adheres to strict financial safety protocols:
          </p>
          <ul className="list-disc pl-6 space-y-1.5 text-[var(--qp-text-muted)]">
            <li><strong>Sandboxed Algorithm Compilation:</strong> Synthesized Python trading logic is compiled within isolated execution containers with zero host filesystem write permissions and strict network boundaries.</li>
            <li><strong>Prompt Defense &amp; Guardrails:</strong> Conversational endpoints enforce strict system prompts that reject requests to bypass broker risk checks, spoof orders, or circumvent exchange limits.</li>
            <li><strong>Credential Isolation:</strong> Encrypted broker secrets (AES-256-GCM) are never exposed to LLM context windows or inference logging layers.</li>
          </ul>
        </section>

        {/* 4. Responsible Disclosure Program */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <Bug className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>4. Responsible Vulnerability Disclosure Program</h2>
          </div>
          <p>
            We take the security of our trading infrastructure and user funds seriously. If you discover a vulnerability, security flaw, or algorithmic leakage vector, please report it responsibly:
          </p>

          <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-2 mt-2">
            <div className="text-[var(--qp-text)] font-semibold">Security Reporting Channel:</div>
            <div className="font-sans text-xs">
              <a href={`mailto:${LEGAL_ENTITY.grievanceOfficer.securityEmail}`} className="text-[var(--qp-text)] hover:underline font-medium">
                {LEGAL_ENTITY.grievanceOfficer.securityEmail}
              </a>
            </div>
            <div className="text-[11px] text-[var(--qp-text-dim)]">
              Response SLA: Acknowledged within <strong>48 hours</strong> • Technical remediation within <strong>7 business days</strong>.
            </div>
          </div>

          <div className="space-y-1 text-[var(--qp-text-muted)] text-[11px] pt-2">
            <p className="font-semibold text-[var(--qp-text)]">Guidelines for Ethical Researchers:</p>
            <ul className="list-disc pl-6 space-y-1">
              <li>Do not access or modify data belonging to other accounts without authorization.</li>
              <li>Do not execute denial-of-service (DoS/DDoS) attacks against production infrastructure.</li>
              <li>Provide reasonable time for our engineering team to patch the issue before public disclosure.</li>
            </ul>
          </div>
        </section>

        {/* Footer Navigation */}
        <div className="pt-6 border-t border-[var(--qp-border)] flex flex-wrap items-center justify-between gap-4 text-[11px] text-[var(--qp-text-dim)] font-sans">
          <div>© 2026 Crucible Technologies Private Limited. All rights reserved. • Mumbai, Maharashtra, India</div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/" className="hover:text-[var(--qp-text)] transition-colors">Home</Link>
            <Link href="/about" className="hover:text-[var(--qp-text)] transition-colors">About Us</Link>
            <Link href="/terms" className="hover:text-[var(--qp-text)] transition-colors">Terms of Service</Link>
            <Link href="/privacy" className="hover:text-[var(--qp-text)] transition-colors">Privacy Policy</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
