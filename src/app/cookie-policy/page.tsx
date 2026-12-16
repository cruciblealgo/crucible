import type { Metadata } from 'next';
import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck, Lock, Cookie, Building2 } from 'lucide-react';
import { LEGAL_ENTITY } from '@/config/legalConfig';

export const metadata: Metadata = {
  title: 'Cookie Policy & Tracking Technologies',
  description:
    'Comprehensive disclosure of session tokens, local storage elements, and privacy-first cookies utilized across Crucible quantitative execution platform under DPDP Act 2023.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/cookie-policy',
  },
  openGraph: {
    title: 'Cookie Policy | Crucible Quantitative Infrastructure',
    description: 'Privacy-first cookie disclosure under India DPDP Act 2023.',
    url: 'https://www.cruciblealgo.com/cookie-policy',
    type: 'website',
  },
};

export default function CookiePolicyPage() {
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
              <Cookie className="w-5 h-5 text-[var(--qp-text-muted)]" />
              <span>Cookie Policy</span>
            </h1>
            <p className="text-xs text-[var(--qp-text-muted)] font-sans mt-0.5">
              DPDP Act 2023 Compliant Cookie &amp; Tracking Disclosure
            </p>
          </div>
        </div>
        <span className="text-[10px] px-3 py-1 rounded-full bg-[var(--qp-surface)] text-[var(--qp-text-dim)] border border-[var(--qp-border)] font-semibold flex items-center gap-1.5 font-sans">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>DPDP 2023 Active</span>
        </span>
      </div>

      <div className="max-w-4xl mx-auto space-y-8 text-xs text-[var(--qp-text-muted)] leading-relaxed">
        {/* Corporate Entity Details */}
        <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs space-y-2">
          <div className="text-[var(--qp-text)] font-semibold text-sm font-sans flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <span>Fiduciary Entity Details</span>
          </div>
          <p className="text-xs text-[var(--qp-text-muted)]">
            {LEGAL_ENTITY.name} (Production Edition) • Support: <a href={`mailto:${LEGAL_ENTITY.supportEmail}`} className="text-[var(--qp-text)] hover:underline font-medium">{LEGAL_ENTITY.supportEmail}</a> • Contact: <a href={`mailto:${LEGAL_ENTITY.contactEmail}`} className="text-[var(--qp-text)] hover:underline font-medium">{LEGAL_ENTITY.contactEmail}</a>
          </p>
          <p className="text-[11px] text-[var(--qp-text-dim)]">
            Last Updated: August 2026 • Formulated in Compliance with India&apos;s DPDP Act, 2023.
          </p>
        </div>

        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <h2 className="text-sm font-semibold text-[var(--qp-text)] font-sans flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <span>1. What Are Cookies &amp; How Crucible Uses Them</span>
          </h2>
          <p>
            Cookies and local storage tokens are small text files stored on your browser to facilitate secure session authentication, remember interface preferences, and enable real-time algorithmic telemetry. Crucible adheres strictly to data minimization principles.
          </p>
        </section>

        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <h2 className="text-sm font-semibold text-[var(--qp-text)] font-sans">
            2. Full Inventory of Cookies &amp; Local Storage Used
          </h2>
          <p>The table below provides a complete, transparent disclosure of all cookies used on this platform:</p>

          <div className="overflow-x-auto rounded-xl border border-[var(--qp-border)] mt-3">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] text-[11px] uppercase tracking-wider border-b border-[var(--qp-border)] font-sans">
                <tr>
                  <th className="p-3">Cookie / Key Name</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Provider</th>
                  <th className="p-3">Purpose &amp; Retention</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qp-border)] text-[11px]">
                <tr className="hover:bg-[var(--qp-surface-hover)]">
                  <td className="p-3 font-semibold text-[var(--qp-text)] font-sans">sb-*-auth-token</td>
                  <td className="p-3 text-[var(--qp-text)] font-semibold">Strictly Essential</td>
                  <td className="p-3 text-[var(--qp-text-muted)]">Supabase Auth</td>
                  <td className="p-3 text-[var(--qp-text-muted)]">Maintains secure user login session and RLS authorization.</td>
                </tr>
                <tr className="hover:bg-[var(--qp-surface-hover)]">
                  <td className="p-3 font-semibold text-[var(--qp-text)] font-sans">qp_cookie_consent</td>
                  <td className="p-3 text-[var(--qp-text)] font-semibold">Functional</td>
                  <td className="p-3 text-[var(--qp-text-muted)]">Crucible</td>
                  <td className="p-3 text-[var(--qp-text-muted)]">Stores your cookie consent preference under DPDP Act 2023 (1 Year).</td>
                </tr>
                <tr className="hover:bg-[var(--qp-surface-hover)]">
                  <td className="p-3 font-semibold text-[var(--qp-text)] font-sans">rzp_checkout_session</td>
                  <td className="p-3 text-[var(--qp-text)] font-semibold">Essential / Billing</td>
                  <td className="p-3 text-[var(--qp-text-muted)]">Razorpay</td>
                  <td className="p-3 text-[var(--qp-text-muted)]">Used during Razorpay checkout modal session lifecycle.</td>
                </tr>
                <tr className="hover:bg-[var(--qp-surface-hover)]">
                  <td className="p-3 font-semibold text-[var(--qp-text)] font-sans">crucible_draft_prompt</td>
                  <td className="p-3 text-[var(--qp-text)] font-semibold">Functional / LocalStorage</td>
                  <td className="p-3 text-[var(--qp-text-muted)]">Crucible</td>
                  <td className="p-3 text-[var(--qp-text-muted)]">Safeguards in-progress strategy logic drafts client-side across reloads.</td>
                </tr>
                <tr className="hover:bg-[var(--qp-surface-hover)]">
                  <td className="p-3 font-semibold text-[var(--qp-text)] font-sans">qp_initial_prompt</td>
                  <td className="p-3 text-[var(--qp-text)] font-semibold">Functional / SessionStorage</td>
                  <td className="p-3 text-[var(--qp-text-muted)]">Crucible</td>
                  <td className="p-3 text-[var(--qp-text-muted)]">Transfers prompt queries from the simulator directly into Furnace Studio.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <h2 className="text-sm font-semibold text-[var(--qp-text)] font-sans">
            3. Zero Third-Party Advertising &amp; Tracking Trackers
          </h2>
          <p>
            Crucible does <strong>NOT</strong> embed third-party behavioral advertising trackers, ad-retargeting beacons, or data brokers. Your trading strategies, telemetry, and portfolio actions remain completely private.
          </p>
        </section>

        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <h2 className="text-sm font-semibold text-[var(--qp-text)] font-sans">
            4. Managing Your Cookie Preferences
          </h2>
          <p>
            You can modify your cookie choices at any time via the consent banner or by clearing cookies in your browser settings. Note that disabling Strictly Essential cookies will prevent login and broker connection sessions.
          </p>
          <p className="pt-2 text-[var(--qp-text-muted)]">
            For questions regarding our cookie practices, contact our Data Protection Officer at{' '}
            <a href={`mailto:${LEGAL_ENTITY.grievanceOfficer.email}`} className="text-[var(--qp-text)] underline font-medium">
              {LEGAL_ENTITY.grievanceOfficer.email}
            </a>.
          </p>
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
