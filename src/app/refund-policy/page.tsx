import React from 'react';
import Link from 'next/link';
import { Metadata } from 'next';
import { ArrowLeft, Receipt, Building2 } from 'lucide-react';
import { LEGAL_ENTITY } from '@/config/legalConfig';

export const metadata: Metadata = {
  title: 'Refund & Cancellation Policy',
  description:
    'Crucible Technologies refund and cancellation terms for SaaS subscriptions, digital compute credits, and enterprise algorithmic licensing.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/refund-policy',
  },
  openGraph: {
    title: 'Refund & Cancellation Policy | Crucible Technologies',
    description: 'Terms governing digital compute licensing, subscriptions, and refund eligibility.',
    url: 'https://www.cruciblealgo.com/refund-policy',
    type: 'website',
  },
};

export default function RefundPolicyPage() {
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
              <Receipt className="w-5 h-5 text-[var(--qp-text-muted)]" />
              <span>Refund Policy</span>
            </h1>
            <p className="text-xs text-[var(--qp-text-muted)] font-sans mt-0.5">Crucible Subscription &amp; Billing Terms</p>
          </div>
        </div>
        <span className="text-[10px] px-3 py-1 rounded-full bg-[var(--qp-surface)] text-[var(--qp-text-dim)] border border-[var(--qp-border)] font-semibold font-sans">
          B2C &amp; Enterprise SaaS
        </span>
      </div>

      <div className="max-w-4xl mx-auto space-y-8 text-xs text-[var(--qp-text-muted)] leading-relaxed">
        {/* Corporate Entity Details */}
        <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs space-y-2">
          <div className="text-[var(--qp-text)] font-semibold text-sm font-sans flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <span>Platform Billing &amp; Refund Desk</span>
          </div>
          <p className="text-xs text-[var(--qp-text-muted)]">
            {LEGAL_ENTITY.name} (Production Edition) • Billing Desk: <a href={`mailto:${LEGAL_ENTITY.grievanceOfficer.billingEmail}`} className="text-[var(--qp-text)] hover:underline font-medium">{LEGAL_ENTITY.grievanceOfficer.billingEmail}</a>
          </p>
          <p className="text-[11px] text-[var(--qp-text-dim)]">
            Last Updated: August 2026 • Governed under the Consumer Protection (E-Commerce) Rules, 2020.
          </p>
        </div>

        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <h2 className="text-sm font-semibold text-[var(--qp-text)] font-sans">
            1. Digital SaaS Service Nature
          </h2>
          <p>
            Crucible provides cloud-native quantitative software, including <strong>Furnace Studio</strong> (cloud strategy synthesis, AST code sandboxing, and vectorized backtesting computing clusters), <strong>Crucible Copilot</strong> (quantitative research, indicator formulas, and position sizing calculation tokens), and real-time compliance telemetry tools. Because high-performance cloud compute, market data feeds, and reasoning infrastructure are allocated immediately upon subscription activation, digital subscriptions are generally non-refundable once activated.
          </p>
        </section>

        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <h2 className="text-sm font-semibold text-[var(--qp-text)] font-sans">
            2. 48-Hour Technical Failure Grace Window
          </h2>
          <p>
            If you experience a technical inability to access the platform or complete broker authentication due to a verified defect on Crucible&apos;s infrastructure within <strong>48 hours</strong> of your initial subscription payment, you are eligible for a 100% full refund.
          </p>
          <p>
            To request a technical refund, email{' '}
            <a href={`mailto:${LEGAL_ENTITY.grievanceOfficer.billingEmail}`} className="text-[var(--qp-text)] underline font-medium">
              {LEGAL_ENTITY.grievanceOfficer.billingEmail}
            </a>{' '}
            with your Payment UTR / Transaction Reference ID and details of the technical issue.
          </p>
        </section>

        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <h2 className="text-sm font-semibold text-[var(--qp-text)] font-sans">
            3. Partner Demat Account 1-Month Free Credit
          </h2>
          <p>
            Users opening a partnered Demat account via official referral links (e.g. Dhan) receive a 1-month Pro tier waiver. This promotional benefit is complimentary and carries zero cash refund value.
          </p>
        </section>

        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <h2 className="text-sm font-semibold text-[var(--qp-text)] font-sans">
            4. Statutory Trading Risk &amp; No Profit Guarantees
          </h2>
          <p>
            Refunds will <strong>NOT</strong> be issued based on market losses, strategy performance, or execution slippage. Algorithmic software execution involves market risk, and past backtested yields are not a guarantee of future returns.
          </p>
        </section>

        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <h2 className="text-sm font-semibold text-[var(--qp-text)] font-sans">
            5. Processing Timelines for Approved Refunds
          </h2>
          <p>
            Approved refunds are credited directly back to the original funding bank account or UPI VPA via direct IMPS/NEFT transfer within <strong>3–5 business days</strong> depending on your issuing bank&apos;s settlement schedule.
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
