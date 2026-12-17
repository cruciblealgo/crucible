import type { Metadata } from 'next';
import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck, Lock, UserCheck, Mail, Database, Building2, Clock, CheckCircle2, Bot } from 'lucide-react';
import { LEGAL_ENTITY } from '@/config/legalConfig';

export const metadata: Metadata = {
  title: 'Privacy Policy & Data Fiduciary Disclosure',
  description:
    'Crucible Privacy Policy: Digital Personal Data Protection (DPDP) Act 2023, SEBI, and US SEC/FINRA cybersecurity compliant data handling and cryptographic isolation.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/privacy',
  },
  openGraph: {
    title: 'Privacy Policy | Crucible Quantitative Infrastructure',
    description:
      'Digital Personal Data Protection (DPDP) Act 2023 compliant data governance and non-custodial credential protection.',
    url: 'https://www.cruciblealgo.com/privacy',
    siteName: 'Crucible',
    type: 'website',
  },
};

export default function PrivacyPage() {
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
              <span>Privacy Policy</span>
            </h1>
            <p className="text-xs text-[var(--qp-text-muted)] font-sans mt-0.5">
              DPDP Act 2023, SEBI &amp; US SEC/FINRA Cybersecurity Compliant Data Governance
            </p>
          </div>
        </div>
        <span className="text-[10px] px-3 py-1 rounded-full bg-[var(--qp-surface)] text-[var(--qp-text-dim)] border border-[var(--qp-border)] font-semibold flex items-center gap-1.5 font-sans">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          <span>DPDP Act 2023 Active</span>
        </span>
      </div>

      <div className="max-w-4xl mx-auto space-y-8 text-xs text-[var(--qp-text-muted)] leading-relaxed">
        {/* Corporate Entity Header Banner */}
        <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs space-y-2">
          <div className="text-[var(--qp-text)] font-semibold text-sm font-sans flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <span>Data Fiduciary &amp; Platform Information</span>
          </div>
          <p className="text-xs text-[var(--qp-text-muted)]">
            This Privacy Policy governs data processing by <strong>{LEGAL_ENTITY.name}</strong> (&quot;Data Fiduciary&quot;, Production Edition, engineered by <strong>Priyankit Raj</strong>), acting in compliance with the <strong>Digital Personal Data Protection (DPDP) Act, 2023</strong>, applicable SEBI guidelines, and international cross-border data protection standards for US market participants.
          </p>
          <p className="text-[11px] text-[var(--qp-text-dim)] font-sans">
            <strong>Contact Desk:</strong> <a href={`mailto:${LEGAL_ENTITY.contactEmail}`} className="text-[var(--qp-text)] hover:underline">{LEGAL_ENTITY.contactEmail}</a>
            {' • '}
            <strong>Support Desk:</strong> <a href={`mailto:${LEGAL_ENTITY.supportEmail}`} className="text-[var(--qp-text)] hover:underline">{LEGAL_ENTITY.supportEmail}</a>
          </p>
          <p className="text-[11px] text-[var(--qp-text-dim)]">
            Last Updated: August 2026 • Formulated under India&apos;s DPDP Act, 2023, IT Rules 2021, SEBI Cybersecurity Guidelines, and US SEC/FINRA electronic record governance frameworks.
          </p>
        </div>

        {/* 1. Lawful Basis for Data Collection */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <CheckCircle2 className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>1. Lawful &amp; Consent Basis for Data Collection (DPDP Act 2023 &amp; Global Standards)</h2>
          </div>
          <p>
            Crucible collects and processes personal digital data only on the following statutory grounds:
          </p>
          <ul className="list-disc pl-6 space-y-1 text-[var(--qp-text-muted)]">
            <li><strong>Explicit User Consent:</strong> When you register an account, configure strategy parameters, or link broker API tokens (e.g., Alpaca, Zerodha, Dhan).</li>
            <li><strong>Performance of Contract:</strong> To execute user-initiated backtests, route orders through connected broker APIs, and maintain active subscriptions.</li>
            <li><strong>Legal &amp; Regulatory Compliance:</strong> To satisfy mandatory exchange, SEBI, and US regulatory (SEC/FINRA) audit log preservation requirements for algorithmic software vendors.</li>
          </ul>
        </section>

        {/* 2. Broker API Key Vault & Encryption */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <Lock className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>2. Broker API Key Vault &amp; Cryptographic Architecture</h2>
          </div>
          <p>
            Crucible implements authenticated <strong>AES-256-GCM</strong> encryption on the server for supported broker API secrets, OAuth access tokens, TOTP secrets, and broker-login credentials before database insertion.
          </p>
          <ul className="list-disc pl-6 space-y-1 text-[var(--qp-text-muted)]">
            <li>Some broker connection flows request a trading password or 6-digit MPIN to authenticate with that broker. Where required for re-authentication, those fields are stored encrypted; bank account PINs are never requested.</li>
            <li>All database queries enforce PostgreSQL Row-Level Security (RLS) ensuring strict multi-tenant isolation by authenticated User ID.</li>
            <li>Broker communications operate strictly over TLS 1.3 encrypted secure sockets directly to broker API endpoints.</li>
          </ul>
        </section>

        {/* 3. Data Retention Schedules */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <Clock className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>3. Data Retention Schedules (Non-Regulatory vs Statutory Audit Logs)</h2>
          </div>
          <p>
            In strict observance of data minimization principles under the DPDP Act 2023 alongside regulatory retention laws across India (SEBI) and the US (SEC/FINRA), Crucible bifurcates data retention:
          </p>

          <div className="overflow-x-auto rounded-xl border border-[var(--qp-border)] mt-2">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] text-[11px] uppercase tracking-wider border-b border-[var(--qp-border)] font-sans">
                <tr>
                  <th className="p-3">Data Category</th>
                  <th className="p-3">Specific Data Elements</th>
                  <th className="p-3">Retention Period</th>
                  <th className="p-3">DPDP Erasure Eligibility</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qp-border)] text-[11px]">
                <tr className="hover:bg-[var(--qp-surface-hover)]">
                  <td className="p-3 font-semibold text-[var(--qp-text)]">Non-Regulatory User Data</td>
                  <td className="p-3 text-[var(--qp-text-muted)]">Account profile, email, UI settings, session tokens, optional preference tags.</td>
                  <td className="p-3 text-[var(--qp-text-muted)]">Active account duration + 90-day grace period post-cancellation.</td>
                  <td className="p-3 text-[var(--qp-text)] font-semibold">100% Eligible upon verified erasure request.</td>
                </tr>
                <tr className="hover:bg-[var(--qp-surface-hover)]">
                  <td className="p-3 font-semibold text-[var(--qp-text)]">Statutory Telemetry &amp; Logs</td>
                  <td className="p-3 text-[var(--qp-text-muted)]">SHA-256 strategy hash audit trail, Algo-ID tags, US SEC Rule 15c3-5 risk event logs, trade timestamps, order telemetry.</td>
                  <td className="p-3 text-[var(--qp-text-muted)]"><strong>5 Years Mandatory</strong> (as required by SEBI Algo Circulars and US SEC/FINRA rules).</td>
                  <td className="p-3 text-[var(--qp-text-dim)]">Exempt from erasure until 5-year statutory period lapses.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* 4. Zero Data Selling Policy */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <Database className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>4. Zero Data Selling &amp; Neutrality Policy</h2>
          </div>
          <p>
            We strictly do <strong>NOT</strong> sell, rent, monetize, or broker your trading data, strategy algorithms, order logs, or performance metrics to third-party hedge funds, high-frequency traders, brokerages, or proprietary desks.
          </p>
        </section>

        {/* 4.1 AI Prompt Processing */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <Bot className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>4.1 Computational Processing &amp; Zero Model Training Guarantee</h2>
          </div>
          <p>
            When interacting with <strong>Crucible Copilot</strong> or typing strategy rules into <strong>Furnace Studio</strong>:
          </p>
          <ul className="list-disc pl-6 space-y-1.5 text-[var(--qp-text-muted)]">
            <li><strong>Transient In-Session Inference:</strong> Prompts, questions, and contextual account balance telemetry are transmitted via encrypted API channels solely to generate immediate computational responses.</li>
            <li><strong>Zero Public Model Training:</strong> Your prompts, private strategy rules, and backtest results are <strong>never</strong> used to train, fine-tune, or improve public foundation models.</li>
            <li><strong>No Credential Exposure:</strong> Broker API keys, secret tokens, and sensitive authentication credentials are strictly segregated and are never sent to AI inference endpoints.</li>
          </ul>
        </section>

        {/* 5. Data Subject / Principal Rights Under DPDP Act 2023 */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <UserCheck className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>5. Data Principal Rights (DPDP Act, 2023)</h2>
          </div>
          <p>
            Under Chapter III of the Digital Personal Data Protection Act, 2023, you possess the following enforceable rights:
          </p>
          <ul className="list-disc pl-6 space-y-1.5 text-[var(--qp-text-muted)]">
            <li><strong>Right to Access Information:</strong> Request a comprehensive summary of your personal data processed by Crucible and the identities of third-party processors.</li>
            <li><strong>Right to Correction &amp; Updating:</strong> Correct inaccurate, incomplete, or outdated credentials directly via Broker Settings or support request.</li>
            <li><strong>Right to Erasure / Deletion:</strong> Request permanent deletion of non-regulatory personal data, saved strategy code, and vaulted credentials (subject to statutory SEBI audit retention).</li>
            <li><strong>Right of Grievance Redressal:</strong> Avail readily accessible grievance redressal mechanisms before the Data Protection Board of India.</li>
            <li><strong>Right to Nominate:</strong> Nominate an individual who shall exercise your data rights in the event of death or incapacity.</li>
          </ul>

          <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] mt-3 space-y-2">
            <div className="text-[var(--qp-text)] font-semibold font-sans">How to Exercise Your DPDP Data Rights:</div>
            <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed">
              To exercise any of the above rights, send a written request from your registered email address to our Data Protection &amp; Grievance Officer at{' '}
              <a href={`mailto:${LEGAL_ENTITY.grievanceOfficer.email}`} className="text-[var(--qp-text)] underline font-medium">
                {LEGAL_ENTITY.grievanceOfficer.email}
              </a>. Please include your User ID and specify the right being invoked.
            </p>
            <p className="text-[10px] text-[var(--qp-text-dim)] font-sans">
              SLA: Receipt acknowledged within <strong>{LEGAL_ENTITY.grievanceOfficer.acknowledgementSla}</strong>; completed within <strong>{LEGAL_ENTITY.grievanceOfficer.resolutionSla}</strong>.
            </p>
          </div>
        </section>

        {/* 6. Statutory Grievance Redressal Officer */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <Mail className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>6. Statutory Grievance Redressal Officer (IT Rules 2021 &amp; DPDP Act 2023)</h2>
          </div>
          <p>
            In compliance with Section 12 of the Digital Personal Data Protection Act, 2023 and Rule 3(2) of the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021:
          </p>

          <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5 text-xs text-[var(--qp-text)] font-sans">
            <div><strong>Officer Name:</strong> {LEGAL_ENTITY.grievanceOfficer.name}</div>
            <div><strong>Designation:</strong> {LEGAL_ENTITY.grievanceOfficer.designation}</div>
            <div><strong>Platform:</strong> {LEGAL_ENTITY.name} (Production)</div>
            <div>
              <strong>Email:</strong>{' '}
              <a href={`mailto:${LEGAL_ENTITY.grievanceOfficer.email}`} className="text-[var(--qp-text)] underline font-medium">
                {LEGAL_ENTITY.grievanceOfficer.email}
              </a>
            </div>
            <div>
              <strong>Alternate Security Desk:</strong>{' '}
              <a href={`mailto:${LEGAL_ENTITY.grievanceOfficer.securityEmail}`} className="text-[var(--qp-text)] underline font-medium">
                {LEGAL_ENTITY.grievanceOfficer.securityEmail}
              </a>
            </div>
            <div className="text-[11px] text-[var(--qp-text-dim)]">Turnaround SLA: Acknowledged within {LEGAL_ENTITY.grievanceOfficer.acknowledgementSla}; resolution within {LEGAL_ENTITY.grievanceOfficer.resolutionSla}.</div>
          </div>
        </section>

        {/* Footer Navigation */}
        <div className="pt-6 border-t border-[var(--qp-border)] flex flex-wrap items-center justify-between gap-4 text-[11px] text-[var(--qp-text-dim)] font-sans">
          <div>© 2026 Crucible Technologies Private Limited. All rights reserved. • Mumbai, Maharashtra, India</div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/" className="hover:text-[var(--qp-text)] transition-colors">Home</Link>
            <Link href="/about" className="hover:text-[var(--qp-text)] transition-colors">About Us</Link>
            <Link href="/terms" className="hover:text-[var(--qp-text)] transition-colors">Terms of Service</Link>
            <Link href="/security" className="hover:text-[var(--qp-text)] transition-colors">Security Architecture</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
