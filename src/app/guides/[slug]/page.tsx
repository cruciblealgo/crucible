import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, ShieldCheck, Terminal } from 'lucide-react';
import { LandingNavbar } from '@/components/landing/LandingNavbar';
import { ComplianceFooter } from '@/components/landing/ComplianceFooter';
import { GUIDES, getGuideBySlug } from '@/lib/guides-catalog';
import { CANONICAL_BASE_URL } from '@/lib/canonical-url';

const BASE_URL = CANONICAL_BASE_URL;

export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const guide = getGuideBySlug(slug);
  if (!guide) return { title: 'Guide | Crucible' };

  return {
    title: `${guide.title} | Crucible`,
    description: guide.description,
    alternates: { canonical: `${BASE_URL}/guides/${guide.slug}` },
    openGraph: {
      title: guide.title,
      description: guide.description,
      url: `${BASE_URL}/guides/${guide.slug}`,
      type: 'article',
    },
  };
}

export default async function GuideDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const guide = getGuideBySlug(slug);
  if (!guide) notFound();

  const howToSchema = {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: guide.title,
    description: guide.description,
    step: guide.steps.map((s, idx) => ({
      '@type': 'HowToStep',
      position: idx + 1,
      name: s.title,
      text: s.detail,
    })),
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: guide.faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };

  return (
    <div className="min-h-screen bg-[#08080A] text-white">
      <LandingNavbar />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(howToSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />

      <main className="mx-auto max-w-3xl px-6 pb-24 pt-32 md:px-10">
        <Link
          href="/guides"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>All Guides</span>
        </Link>

        <div className="mt-6 flex items-center gap-3 text-xs font-mono">
          <span className="text-amber-400">{guide.category}</span>
          <span className="text-zinc-600">•</span>
          <span className="text-zinc-500">{guide.readTime}</span>
        </div>

        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white md:text-4xl">
          {guide.title}
        </h1>
        <p className="mt-4 text-base leading-7 text-zinc-300">{guide.intro}</p>

        <div className="mt-10 space-y-6">
          {guide.steps.map((step) => (
            <section
              key={step.title}
              className="rounded-xl border border-white/10 bg-[#111114] p-6"
            >
              <h2 className="text-base font-semibold text-white">{step.title}</h2>
              <p className="mt-2 text-sm leading-6 text-zinc-400">{step.detail}</p>
              {step.code && (
                <pre className="mt-4 overflow-x-auto rounded-lg border border-white/10 bg-[#08080A] p-4 font-mono text-xs text-amber-300">
                  {step.code}
                </pre>
              )}
            </section>
          ))}
        </div>

        <section className="mt-12 space-y-4">
          <h2 className="text-xl font-semibold text-white">Frequently Asked Questions</h2>
          {guide.faqs.map((faq) => (
            <div key={faq.q} className="rounded-xl border border-white/10 bg-[#111114] p-5">
              <h3 className="text-sm font-semibold text-white">{faq.q}</h3>
              <p className="mt-2 text-sm leading-6 text-zinc-400">{faq.a}</p>
            </div>
          ))}
        </section>

        <div className="mt-12 flex flex-wrap gap-3 border-t border-white/10 pt-8">
          <Link
            href="/mcp"
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
          >
            <Terminal className="h-4 w-4" />
            <span>Open CLI &amp; MCP Connector</span>
          </Link>
          <Link
            href="/builder"
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#111114] px-4 py-2.5 text-xs font-medium text-white hover:border-white/25"
          >
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Open Strategy Studio</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </main>

      <ComplianceFooter />
    </div>
  );
}
