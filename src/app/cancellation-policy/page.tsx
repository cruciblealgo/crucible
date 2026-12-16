import type { Metadata } from 'next';
import React from 'react';
import Link from 'next/link';
import { ArrowLeft, XCircle, Building2 } from 'lucide-react';
import { LEGAL_ENTITY } from '@/config/legalConfig';

export const metadata: Metadata = {
  title: 'Subscription Cancellation & Downgrade Policy',
  description:
    'Crucible SaaS subscription cancellation, plan downgrade, and recurring billing management terms. Cancel anytime with zero lock-in or cancellation penalties.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/cancellation-policy',
  },
  openGraph: {
    title: 'Cancellation Policy | Crucible Algorithmic Trading',
    description:
      'Crucible subscription cancellation, plan downgrade, and automated billing terms. Immediate 1-click self-service cancellation.',
    url: 'https://www.cruciblealgo.com/cancellation-policy',
    siteName: 'Crucible',
    type: 'website',
  },
};

export default function CancellationPolicyPage() {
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
              <XCircle className="w-5 h-5 text-[var(--qp-text-muted)]" />
              <span>Cancellation Policy</span>
            </h1>
            <p className="text-xs text-[var(--qp-text-muted)] font-sans mt-0.5">Crucible Subscription Cancellation &amp; Downgrade Terms</p>
          </div>
        </div>
        <Link
          href="/billing"
          className="text-xs px-3.5 py-1.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] text-[var(--qp-text)] font-medium transition-all apple-press"
        >
          Manage in Billing →
        </Link>
      </div>

      <div className="max-w-4xl mx-auto space-y-8 text-xs text-[var(--qp-text-muted)] leading-relaxed">
        {/* Corporate Entity Details */}
        <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs space-y-2">
          <div className="text-[var(--qp-text)] font-semibold text-sm font-sans flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <span>Platform Billing &amp; Subscriptions</span>
          </div>
          <p className="text-xs text-[var(--qp-text-muted)]">
            {LEGAL_ENTITY.name} (Production Edition) • Support: <a href={`mailto:${LEGAL_ENTITY.supportEmail}`} className="text-[var(--qp-text)] hover:underline font-medium">{LEGAL_ENTITY.supportEmail}</a> • Contact: <a href={`mailto:${LEGAL_ENTITY.contactEmail}`} className="text-[var(--qp-text)] hover:underline font-medium">{LEGAL_ENTITY.contactEmail}</a>
          </p>
          <p className="text-[11px] text-[var(--qp-text-dim)]">
            Last Updated: August 2026 • Self-Service Digital SaaS Terms.
          </p>
        </div>

        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <h2 className="text-sm font-semibold text-[var(--qp-text)] font-sans">
            1. Self-Service 1-Click Cancellation
          </h2>
          <p>
            You can cancel your active subscription at any time without talking to sales or sending emails. Simply navigate to{' '}
            <Link href="/billing" className="text-[var(--qp-text)] underline font-medium">
              /billing
            </Link>{' '}
            and click <strong>&quot;Cancel Subscription&quot;</strong>. A 2-step confirmation modal ensures no accidental cancellations occur.
          </p>
        </section>

        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <h2 className="text-sm font-semibold text-[var(--qp-text)] font-sans">
            2. Retention of Paid Benefits Until Billing Period End
          </h2>
          <p>
            When you cancel a subscription:
          </p>
          <ul className="list-disc pl-6 space-y-1.5 text-[var(--qp-text-muted)]">
            <li>You will <strong>NOT</strong> be charged on the next billing date.</li>
            <li>You retain full access to Pro / Institutional features until the conclusion of your current 30-day paid cycle.</li>
            <li>At the end of the paid period, your account automatically transitions to the <strong>Starter (Free)</strong> tier without interrupting saved strategy code.</li>
          </ul>
        </section>

        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <h2 className="text-sm font-semibold text-[var(--qp-text)] font-sans">
            3. What Happens to Active Live Bots &amp; AI Quotas Upon Downgrade
          </h2>
          <p>
            If your active bot count or connected broker count exceeds the Starter tier limits (1 broker, 2 live algorithms) at the expiration of your paid cycle, Furnace Studio will pause supplementary live execution bots and notify you in the Command Center. No open broker positions are force-closed without user confirmation. Crucible Copilot queries will smoothly adjust to the standard Starter daily quota (5 research queries/day) while all existing saved strategies and tearsheets remain permanently intact in your workspace.
          </p>
        </section>

        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <h2 className="text-sm font-semibold text-[var(--qp-text)] font-sans">
            4. Reactivation &amp; Plan Changes
          </h2>
          <p>
            You can reactivate your subscription or upgrade tiers at any time through the Billing page with instant direct checkout.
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
