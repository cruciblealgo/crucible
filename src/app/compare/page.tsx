import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Scale, ShieldCheck, Terminal } from 'lucide-react';
import { LandingNavbar } from '@/components/landing/LandingNavbar';
import Footer from '@/components/Footer';
import { COMPARE_PROFILES } from '@/lib/compare-data';
import { CANONICAL_BASE_URL } from '@/lib/canonical-url';

const BASE_URL = CANONICAL_BASE_URL;

export const metadata: Metadata = {
  title: 'Compare Crucible · US & India Quant Trading Platform Comparisons',
  description:
    'Objective, factual comparisons of Crucible against Composer, NexusTrade, QuantConnect, TradingView, Tradetron, and Streak across US & India BYOK execution, human-in-the-loop approval, and Remote MCP.',
  alternates: {
    canonical: `${BASE_URL}/compare`,
  },
  openGraph: {
    title: 'Compare Crucible · US & India Quant Trading Platform Comparisons',
    description:
      'Factual side-by-side comparisons of Crucible vs Composer, NexusTrade, QuantConnect, TradingView, Tradetron, and Streak.',
    url: `${BASE_URL}/compare`,
    type: 'website',
  },
};

export default function CompareHubPage() {
  const profiles = Object.values(COMPARE_PROFILES);

  return (
    <div className="min-h-screen bg-[#08080A] text-white flex flex-col">
      <LandingNavbar />

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 pb-24 pt-32 md:px-10">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#111114] px-3 py-1 text-xs font-medium text-amber-400">
          <Scale className="h-3.5 w-3.5" />
          <span>Platform Comparisons</span>
        </div>

        <h1 className="text-3xl font-semibold tracking-tight text-white md:text-5xl">
          How Crucible Compares
        </h1>
        <p className="mt-4 max-w-3xl text-base leading-7 text-zinc-400 md:text-lg">
          Factual, side-by-side breakdowns of Crucible against leading US and Indian algorithmic trading platforms. Verified non-custodial BYOK routing today supports{' '}
          <strong className="text-zinc-200">5 US brokers (Alpaca, Tradier, Public, Schwab, IBKR)</strong> and{' '}
          <strong className="text-zinc-200">7 India brokers (Zerodha, Dhan, Upstox, Fyers, Angel One, Kotak Neo, Shoonya)</strong>.
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/builder"
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            <span>Try Free Strategy Studio</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/mcp"
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#111114] px-5 py-2.5 text-sm font-medium text-white transition hover:border-white/25"
          >
            <Terminal className="h-4 w-4 text-amber-400" />
            <span>Explore Remote MCP</span>
          </Link>
        </div>

        <section className="mt-12 grid gap-5 md:grid-cols-2">
          {profiles.map((item) => (
            <Link
              key={item.slug}
              href={`/compare/${item.slug}`}
              className="group flex flex-col justify-between rounded-xl border border-white/10 bg-[#111114] p-6 transition hover:border-amber-400/40 hover:bg-[#15151a]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                    {item.marketFocus}
                  </span>
                  <span className="text-xs text-zinc-500">{item.competitorTagline}</span>
                </div>
                <h2 className="mt-4 text-xl font-semibold text-white group-hover:text-amber-400 transition-colors">
                  {item.headline}
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-zinc-400 line-clamp-3">
                  {item.tldrVerdict}
                </p>
              </div>
              <div className="mt-5 flex items-center gap-1.5 text-xs font-semibold text-amber-400">
                <span>Read full comparison</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </div>
            </Link>
          ))}
        </section>

        <section className="mt-14 rounded-xl border border-white/10 bg-[#111114] p-6">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            <div className="text-sm leading-relaxed text-zinc-400">
              <strong className="text-zinc-200">Verification &amp; Honesty Standard:</strong>{' '}
              Crucible is open-source for self-hosted autonomous algorithm execution (Equities, ETFs, Options &amp; Futures) on your own cloud server with your own BYOK keys—supporting{' '}
              <strong className="text-zinc-200">Alpaca, Tradier, Public.com, Charles Schwab, and IBKR</strong> in the US and{' '}
              <strong className="text-zinc-200">Zerodha Kite, Dhan, Upstox, Fyers, Angel One, Kotak Neo, and Shoonya</strong> in India.
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
