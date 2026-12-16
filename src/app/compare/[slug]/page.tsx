import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, Scale, ShieldCheck, Terminal } from 'lucide-react';
import { LandingNavbar } from '@/components/landing/LandingNavbar';
import Footer from '@/components/Footer';
import { COMPARE_PROFILES, COMPARE_SLUGS } from '@/lib/compare-data';
import { CANONICAL_BASE_URL } from '@/lib/canonical-url';

const BASE_URL = CANONICAL_BASE_URL;

export function generateStaticParams() {
  return COMPARE_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const profile = COMPARE_PROFILES[slug.toLowerCase()];
  if (!profile) return { title: 'Comparison | Crucible' };

  const canonicalUrl = `${BASE_URL}/compare/${profile.slug}`;
  return {
    title: profile.title,
    description: profile.description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title: profile.title,
      description: profile.description,
      url: canonicalUrl,
      type: 'article',
      siteName: 'Crucible',
    },
    twitter: {
      card: 'summary_large_image',
      title: profile.title,
      description: profile.description,
    },
  };
}

export default async function CompareSlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const profile = COMPARE_PROFILES[slug.toLowerCase()];
  if (!profile) notFound();

  const canonicalUrl = `${BASE_URL}/compare/${profile.slug}`;

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: profile.faqs.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };

  const softwareSchema = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Crucible',
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Web',
    url: BASE_URL,
    description:
      'Non-custodial quantitative strategy studio, historical backtesting engine, systematic portfolio rebalancer, and Remote MCP Server for US (Alpaca) and India (Zerodha, Dhan) markets.',
    offers: [
      {
        '@type': 'Offer',
        name: 'Starter',
        price: '0',
        priceCurrency: 'USD',
      },
      {
        '@type': 'Offer',
        name: 'Pro Trader',
        price: '29',
        priceCurrency: 'USD',
      },
      {
        '@type': 'Offer',
        name: 'Advisor & Desk',
        price: '199',
        priceCurrency: 'USD',
      },
    ],
    sameAs: [canonicalUrl],
  };

  const otherComparisons = Object.values(COMPARE_PROFILES).filter(
    (p) => p.slug !== profile.slug
  );

  return (
    <div className="min-h-screen bg-[#08080A] text-white flex flex-col">
      <LandingNavbar />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareSchema) }}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 pb-24 pt-32 md:px-10">
        <Link
          href="/compare"
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 transition hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>All platform comparisons</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#111114] px-3 py-1 text-xs font-medium text-amber-400">
            <Scale className="h-3.5 w-3.5" />
            <span>Factual Comparison</span>
          </div>
          <span className="rounded-full border border-white/10 bg-[#111114] px-3 py-1 text-xs text-zinc-300">
            Market Focus: {profile.marketFocus}
          </span>
        </div>

        <h1 className="text-3xl font-semibold tracking-tight text-white md:text-5xl">
          {profile.headline}
        </h1>

        {/* Clear TL;DR Verdict in First Paragraph */}
        <p className="mt-5 max-w-3xl text-base leading-7 text-zinc-300 md:text-lg">
          <strong className="text-white">TL;DR:</strong> {profile.tldrVerdict}
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/builder"
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            <span>Preview &amp; Backtest Free</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/mcp"
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#111114] px-5 py-2.5 text-sm font-medium text-white transition hover:border-white/25"
          >
            <Terminal className="h-4 w-4 text-amber-400" />
            <span>Connect via Remote MCP</span>
          </Link>
        </div>

        {/* Structured Comparison Table */}
        <section className="mt-12 overflow-hidden rounded-xl border border-white/10 bg-[#111114]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/10 bg-white/[0.02] text-xs uppercase tracking-wider text-zinc-400">
                <tr>
                  <th className="px-5 py-4">Dimension</th>
                  <th className="px-5 py-4 text-amber-400">Crucible</th>
                  <th className="px-5 py-4">{profile.competitorName}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {profile.rows.map((row) => (
                  <tr key={row.capability} className="hover:bg-white/[0.015]">
                    <td className="px-5 py-4 font-medium text-white">{row.capability}</td>
                    <td className="px-5 py-4 text-emerald-300">{row.crucible}</td>
                    <td className="px-5 py-4 text-zinc-400">{row.competitor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Balanced "Who should pick Crucible" vs "Who should pick Competitor" */}
        <section className="mt-10 grid gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.03] p-6">
            <h2 className="text-base font-semibold text-white">
              Who should pick Crucible
            </h2>
            <ul className="mt-4 space-y-3 text-sm text-zinc-300">
              {profile.whoShouldPickCrucible.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#111114] p-6">
            <h2 className="text-base font-semibold text-white">
              Who should pick {profile.competitorName}
            </h2>
            <ul className="mt-4 space-y-3 text-sm text-zinc-300">
              {profile.whoShouldPickCompetitor.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* FAQ Section */}
        <section className="mt-12">
          <h2 className="text-xl font-semibold text-white">Frequently Asked Questions</h2>
          <div className="mt-4 space-y-4">
            {profile.faqs.map((faq) => (
              <div
                key={faq.q}
                className="rounded-xl border border-white/10 bg-[#111114] p-5"
              >
                <h3 className="text-sm font-semibold text-white">{faq.q}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">{faq.a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Frictionless Preview / Backtest CTA */}
        <section className="mt-12 rounded-xl border border-amber-500/25 bg-amber-500/[0.05] p-6 md:p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
          <div>
            <h2 className="text-lg font-semibold text-white">
              Test your strategy before connecting a broker
            </h2>
            <p className="mt-1.5 text-sm text-zinc-300">
              Run a deterministic backtest with real statutory costs and Deflated Sharpe (DSR) validation in Crucible Studio—no brokerage account required.
            </p>
          </div>
          <Link
            href="/builder"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            <span>Open Strategy Studio</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </section>

        {/* Related Comparisons */}
        <section className="mt-12 border-t border-white/10 pt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
            More Comparisons
          </h2>
          <div className="mt-4 flex flex-wrap gap-2.5">
            {otherComparisons.map((other) => (
              <Link
                key={other.slug}
                href={`/compare/${other.slug}`}
                className="rounded-lg border border-white/10 bg-[#111114] px-3.5 py-2 text-xs font-medium text-zinc-300 transition hover:border-amber-400/40 hover:text-white"
              >
                {other.headline}
              </Link>
            ))}
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
