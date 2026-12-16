import React from 'react';
import Link from 'next/link';
import { Metadata } from 'next';
import { 
  ArrowLeft, ShieldCheck, Scale, AlertTriangle, 
  ExternalLink, FileText, Mail, Building2, Bot, ShieldAlert 
} from 'lucide-react';
import { LEGAL_ENTITY } from '@/config/legalConfig';

export const metadata: Metadata = {
  title: 'Terms of Service | Master Agreement',
  description:
    'Comprehensive legal terms, non-advisory quantitative technology disclaimers, and broker partnership disclosures for Crucible Technologies.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/terms',
  },
  openGraph: {
    title: 'Terms & Conditions | Crucible Technologies',
    description:
      'Legal terms, non-advisory quantitative technology disclaimers, and broker partnership disclosures.',
    url: 'https://www.cruciblealgo.com/terms',
    type: 'website',
  },
};

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-[var(--qp-text)] font-sans p-6 sm:p-12 transition-colors">
      <div className="max-w-4xl mx-auto border-b border-[var(--qp-border)] pb-6 mb-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link 
            className="p-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:border-[var(--qp-border-hover)] hover:text-[var(--qp-text)] transition-colors apple-press" 
            href="/"
            title="Return to Home"
          >
            <ArrowLeft className="w-4 h-4"/>
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--qp-text)] font-sans flex items-center gap-2">
              <FileText className="w-5 h-5 text-[var(--qp-text-muted)]" />
              <span>Terms &amp; Conditions</span>
            </h1>
            <p className="text-xs text-[var(--qp-text-muted)] font-sans mt-0.5">Crucible Master Platform &amp; User Agreement</p>
          </div>
        </div>
        <span className="text-[10px] px-3 py-1 rounded-full bg-[var(--qp-surface)] text-[var(--qp-text-dim)] border border-[var(--qp-border)] font-semibold font-sans">
          IT Rules 2021, SEBI &amp; US SEC/FINRA Framework
        </span>
      </div>

      <div className="max-w-4xl mx-auto space-y-8 text-xs text-[var(--qp-text-muted)] leading-relaxed">
        {/* Entity Header Banner */}
        <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs space-y-2">
          <div className="text-[var(--qp-text)] font-semibold text-sm font-sans flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <span>Platform Agreement &amp; Contact Details</span>
          </div>
          <p className="text-xs text-[var(--qp-text-muted)]">
            This Master User Agreement is entered into between you (&quot;User&quot; or &quot;Trader&quot;) and <strong>{LEGAL_ENTITY.name}</strong> (Production Edition, engineered by <strong>Priyankit Raj</strong>).
          </p>
          <p className="text-[11px] text-[var(--qp-text-dim)] font-sans">
            <strong>Platform Support:</strong> <a href={`mailto:${LEGAL_ENTITY.supportEmail}`} className="text-[var(--qp-text)] hover:underline">{LEGAL_ENTITY.supportEmail}</a>
            {' • '}
            <strong>General Contact:</strong> <a href={`mailto:${LEGAL_ENTITY.contactEmail}`} className="text-[var(--qp-text)] hover:underline">{LEGAL_ENTITY.contactEmail}</a>
          </p>
          <p className="text-[11px] text-[var(--qp-text-dim)]">
            Effective Date: August 2026 • Multi-Market Architecture (US Markets · NYSE/NASDAQ &amp; Indian Markets · NSE/BSE).
          </p>
        </div>

        {/* 1. Nature of Software & Non-Advisory Status */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <Scale className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>1. Nature of Software &amp; Non-Advisory Status</h2>
          </div>
          <p>
            Crucible (&quot;the Platform&quot;) operates exclusively as a quantitative analytics tool, vectorized backtesting environment, and cloud software bridging interface across <strong>US Cash Equities &amp; ETFs (NYSE/NASDAQ)</strong> and <strong>Indian Cash Equities &amp; ETFs (NSE/BSE)</strong>.
          </p>
          <ul className="list-disc pl-6 space-y-1.5 text-[var(--qp-text-muted)]">
            <li>Crucible is <strong>NOT</strong> a SEBI-registered Investment Adviser (RIA), Research Analyst (RA), Portfolio Manager (PMS), or Stock Broker in India.</li>
            <li>Crucible is <strong>NOT</strong> an SEC-registered broker-dealer under the U.S. Securities Exchange Act of 1934, member of FINRA/SIPC, or registered investment adviser (RIA) under the U.S. Investment Advisers Act of 1940.</li>
            <li>Nothing published, simulated, generated by AI builders, or calculated on this platform constitutes financial, investment, legal, or tax advisory services in any jurisdiction.</li>
            <li>All strategy formulations, indicator combinations, and risk rules are authored, validated, and selected entirely by the User.</li>
          </ul>
        </section>

        {/* 1.1 Artificial Intelligence Tools, Crucible Copilot & Furnace Studio */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <Bot className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>1.1 Quantitative Tools (Crucible Copilot &amp; Furnace Studio)</h2>
          </div>
          <p>
            The Platform incorporates algorithmic logic synthesis tools, including <strong>Furnace Studio</strong> (natural language algorithmic logic synthesis into deterministic Python AST code) and <strong>Crucible Copilot</strong> (conversational quantitative assistance, mathematical formulas, and position sizing calculations).
          </p>
          <ul className="list-disc pl-6 space-y-1.5 text-[var(--qp-text-muted)]">
            <li><strong>Purely Computational &amp; Educational:</strong> Crucible Copilot and Furnace Studio provide automated computational simulations and educational explanations. They do <strong>NOT</strong> provide individualized financial advice, research analysis under SEBI (Research Analysts) Regulations, 2014, portfolio advisory under SEBI (Investment Advisers) Regulations, 2013, or investment advisory under the U.S. Investment Advisers Act of 1940.</li>
            <li><strong>No Guaranteed Profits or Accuracy:</strong> Strategy code, indicator explanations, and position sizing models are derived from user-specified prompts and statistical simulations. Language models may produce mathematical approximations or logical edge cases. Users must independently review, test, and validate all generated logic in paper trading prior to live deployment.</li>
            <li><strong>Sole User Discretion:</strong> The decision to compile, backtest, or deploy any strategy rests exclusively with the User. Crucible bears zero liability for trading losses, capital drawdowns, or margin penalties resulting from user-synthesized strategies.</li>
          </ul>
        </section>

        {/* 2. Broker Relationship & Technology Vendor Subordination */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <ShieldCheck className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>2. Multi-Market Broker Relationship &amp; Technology Vendor Subordination (SEBI &amp; US SEC/FINRA)</h2>
          </div>
          <p>
            Crucible operates strictly on a <strong>Bring Your Own Broker (BYOB) / Bring Your Own Key (BYOK)</strong> architecture. The Platform serves as an independent algorithmic software vendor subordinate to your regulated broker-dealers:
          </p>
          <div className="space-y-3 pt-1">
            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
              <h3 className="font-semibold text-xs text-[var(--qp-text)] flex items-center gap-1.5">
                <span>US Market Execution (SEC &amp; FINRA Framework)</span>
              </h3>
              <ul className="list-disc pl-5 space-y-1 text-[var(--qp-text-muted)] text-[11px]">
                <li><strong>Principal Broker-Dealers:</strong> Your empaneled US broker-dealer (including <em>Alpaca Securities LLC [SEC #8-70234 · CRD #299202 · FINRA/SIPC]</em>) remains the principal execution venue and clearing broker.</li>
                <li><strong>SEC Rule 15c3-5 Compliance:</strong> All orders routed to US markets are subject to mandatory pre-trade credit thresholds, capital controls, and order size filters enforced at the broker-dealer level under SEC Rule 15c3-5 (Market Access Rule).</li>
                <li><strong>SIPC Asset Protection:</strong> Crucible never touches, holds, or pools investor capital. Securities and cash in your US brokerage account are held exclusively with your registered broker-dealer and are protected by SIPC (Securities Investor Protection Corporation) up to $500,000 (including $250,000 for cash claims). SIPC protection does not apply to trading losses or to Crucible directly.</li>
              </ul>
            </div>

            <div className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] space-y-1.5">
              <h3 className="font-semibold text-xs text-[var(--qp-text)] flex items-center gap-1.5">
                <span>Indian Market Execution (SEBI Framework)</span>
              </h3>
              <ul className="list-disc pl-5 space-y-1 text-[var(--qp-text-muted)] text-[11px]">
                <li><strong>Principal Stock Brokers:</strong> Your empaneled SEBI-registered stock broker (including <em>Dhan [Moneylicious Securities Pvt Ltd - INZ000006031] and Zerodha Broking Ltd [INZ000031633]</em>) remains the principal execution venue and member of NSE/BSE.</li>
                <li><strong>SEBI Algorithmic Guidelines:</strong> Crucible operates strictly as a subordinate technology vendor in adherence to SEBI Circulars on Algorithmic Trading Systems. All trade confirmations, margin checks, contract notes, and fund settlements are generated and executed by your broker.</li>
                <li><strong>Grievance Routing:</strong> Any dispute, execution inquiry, or fund transfer issue must be routed directly to your respective broker&apos;s investor grievance portal or the SEBI SCORES / SMART ODR portal.</li>
              </ul>
            </div>
          </div>
        </section>

        {/* 3. Comprehensive Algorithmic & Technology Failure Risks */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <AlertTriangle className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>3. Multi-Market Algorithmic, Technology &amp; Execution Risks</h2>
          </div>
          <p className="text-[var(--qp-text)] font-medium">
            Automated trading entails substantial financial risk beyond ordinary discretionary trading. By deploying strategies, you explicitly acknowledge and assume the following risks across US and Indian markets:
          </p>
          <ul className="list-disc pl-6 space-y-2 text-[var(--qp-text-muted)]">
            <li><strong>Technology Failures &amp; Cross-Border Latency:</strong> Software execution is vulnerable to internet connectivity loss, cloud server downtime, API authentication token expiry, third-party broker API outages, and trans-continental network latency between Indian and US cloud gateways.</li>
            <li><strong>Market Hours &amp; Liquidity Synchronization:</strong> Strategies operate under specific exchange market hours: Indian Cash Equities &amp; ETFs (09:15–15:30 IST) and US Cash Equities &amp; ETFs (09:30–16:00 EST / 19:00–01:30 IST). Orders placed outside active market sessions or during pre-market/after-hours may encounter extreme bid-ask spreads and limited liquidity.</li>
            <li><strong>Currency Fluctuations (USD/INR):</strong> For cross-border participants investing in US equities and ETFs, returns are subject to foreign currency exchange rate fluctuations between the US Dollar (USD) and the Indian Rupee (INR).</li>
            <li><strong>Execution Slippage &amp; Dynamic Fills:</strong> Backtested simulated fills may diverge significantly from live market execution prices due to order book depth, market impact, and rapid quote changes.</li>
            <li><strong>User Supervisory Obligation:</strong> Users are strictly required to supervise live automated algorithms throughout active market hours and maintain ready access to broker-level kill switches to abort misbehaving deployments immediately.</li>
          </ul>
        </section>

        {/* 4. Affiliate & Referral Arrangement Disclosures */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <ExternalLink className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>4. Affiliate &amp; Partner Broker Referral Disclosures</h2>
          </div>
          <p>
            {LEGAL_ENTITY.affiliateDisclosure}
          </p>
          <ul className="list-disc pl-6 space-y-1.5 text-[var(--qp-text-muted)]">
            <li>Promotional benefits such as &quot;1-Month Free Pro Tier via Partner Demat/Broker Account&quot; are promotional software waivers and hold zero cash surrender or refund value.</li>
            <li>Partner referral arrangements with US or Indian brokers do not influence our algorithm backtest outputs, data feeds, or code neutrality.</li>
          </ul>
        </section>

        {/* 5. User Responsibilities & Cross-Border Regulatory Compliance */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <ShieldCheck className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>5. User Responsibilities &amp; Cross-Border Regulatory Compliance</h2>
          </div>
          <p>
            Users are solely responsible for ensuring their trading strategies conform with all applicable statutory regimes:
          </p>
          <ul className="list-disc pl-6 space-y-1.5 text-[var(--qp-text-muted)]">
            <li><strong>Indian Regulatory Compliance:</strong> Conformance with applicable Indian laws, SEBI circulars, and NSE/BSE exchange bylaws. Where required by their broker or exchange, users must obtain and tag requisite Algo-IDs before executing automated trades.</li>
            <li><strong>US Regulatory Compliance &amp; PDT Rule:</strong> Conformance with U.S. Securities and Exchange Commission (SEC) regulations, FINRA rules, and exchange bylaws. Users operating margin accounts with US brokers acknowledge the FINRA Pattern Day Trader (PDT) rule requiring a minimum account equity of $25,000 for accounts executing four or more day trades within five business days.</li>
            <li><strong>Cross-Border Tax &amp; Remittance Regulations:</strong> Indian residents trading US assets must comply with the Reserve Bank of India (RBI) Liberalised Remittance Scheme (LRS) annual limits and ensure proper completion of IRS Form W-8BEN (Certificate of Foreign Status of Beneficial Owner for United States Tax Withholding).</li>
          </ul>
        </section>

        {/* 6. Limitation of Liability */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <ShieldAlert className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>6. Limitation of Liability</h2>
          </div>
          <p>
            To the maximum extent permitted by Indian law, {LEGAL_ENTITY.name}, its directors, officers, engineers, and partners shall NOT be liable for any direct, indirect, special, incidental, punitive, or consequential financial losses, trading drawdowns, lost profits, or data corruption arising from the use of or inability to use this software.
          </p>
        </section>

        {/* 7. Statutory Grievance Redressal Officer (IT Rules 2021) */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold text-sm font-sans">
            <Mail className="w-4 h-4 text-[var(--qp-text-muted)]" />
            <h2>7. Statutory Grievance Redressal Officer (IT Rules 2021 &amp; DPDP Act 2023)</h2>
          </div>
          <p>
            In compliance with Rule 3(2) of the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021 and the Digital Personal Data Protection Act, 2023, the details of the designated Grievance Officer are as follows:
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
              <strong>Alternate Desk:</strong>{' '}
              <a href={`mailto:${LEGAL_ENTITY.grievanceOfficer.altEmail}`} className="text-[var(--qp-text)] underline font-medium">
                {LEGAL_ENTITY.grievanceOfficer.altEmail}
              </a>
            </div>
            <div className="text-[11px] text-[var(--qp-text-dim)]">Acknowledgment Turnaround: {LEGAL_ENTITY.grievanceOfficer.acknowledgementSla}</div>
            <div className="text-[11px] text-[var(--qp-text-dim)]">Resolution Timeline: {LEGAL_ENTITY.grievanceOfficer.resolutionSla}</div>
          </div>
        </section>

        {/* 8. Jurisdiction & Dispute Resolution */}
        <section className="space-y-3 bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl shadow-xs">
          <h2 className="text-sm font-semibold text-[var(--qp-text)] font-sans">
            8. Governing Law &amp; Jurisdiction
          </h2>
          <p>
            These Terms and Conditions shall be governed by and construed in accordance with the laws of India. Any legal dispute or proceeding arising out of or related to these Terms shall be subject to the exclusive jurisdiction of the competent courts in <strong>Bengaluru, Karnataka, India</strong>.
          </p>
        </section>

        {/* Footer Navigation */}
        <div className="pt-6 border-t border-[var(--qp-border)] flex flex-wrap items-center justify-between gap-4 text-[11px] text-[var(--qp-text-dim)] font-sans">
          <div>© 2026 Crucible Technologies Private Limited. All rights reserved. • Mumbai, Maharashtra, India</div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/" className="hover:text-[var(--qp-text)] transition-colors">Home</Link>
            <Link href="/about" className="hover:text-[var(--qp-text)] transition-colors">About Us</Link>
            <Link href="/privacy" className="hover:text-[var(--qp-text)] transition-colors">Privacy Policy</Link>
            <Link href="/security" className="hover:text-[var(--qp-text)] transition-colors">Security Architecture</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
