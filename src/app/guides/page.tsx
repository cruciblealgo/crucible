import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, BookOpen, ShieldCheck, Terminal } from 'lucide-react';
import { LandingNavbar } from '@/components/landing/LandingNavbar';
import { ComplianceFooter } from '@/components/landing/ComplianceFooter';
import { GUIDES } from '@/lib/guides-catalog';
import { CANONICAL_BASE_URL } from '@/lib/canonical-url';

const BASE_URL = CANONICAL_BASE_URL;

export const metadata: Metadata = {
  title: 'Guides | Crucible CLI, Zero-Auth MCP & Non-Custodial Trading',
  description:
    'Step-by-step developer and trader guides for backtesting US & Indian stocks in Claude Desktop, Cursor, and the terminal using crucible-quant-cli and Zero-Auth MCP.',
  alternates: { canonical: `${BASE_URL}/guides` },
};

export default function GuidesIndexPage() {
  return (
    <div className="min-h-screen bg-[#08080A] text-white">
      <LandingNavbar />

      <main className="mx-auto max-w-5xl px-6 pb-24 pt-32 md:px-10">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#111114] px-3 py-1 text-xs font-medium text-amber-400">
          <BookOpen className="h-3.5 w-3.5" />
          <span>CLI &amp; MCP Guides</span>
        </div>

        <h1 className="text-3xl font-semibold tracking-tight text-white md:text-5xl">
          Crucible Developer &amp; Quant Guides
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-zinc-400">
          Practical workflows for deterministic backtesting, stopping LLM hallucinations, and connecting Claude, Cursor, and Gemini to Alpaca and Indian equities (Zerodha &amp; Dhan).
        </p>

        <div className="mt-10 grid gap-5 md:grid-cols-2">
          {GUIDES.map((guide) => (
            <Link
              key={guide.slug}
              href={`/guides/${guide.slug}`}
              className="group flex flex-col justify-between rounded-xl border border-white/10 bg-[#111114] p-6 transition hover:border-amber-500/40"
            >
              <div>
                <div className="flex items-center justify-between text-[11px] font-mono text-amber-400">
                  <span>{guide.category}</span>
                  <span className="text-zinc-500">{guide.readTime}</span>
                </div>
                <h2 className="mt-3 text-lg font-semibold text-white group-hover:text-amber-300 transition-colors">
                  {guide.title}
                </h2>
                <p className="mt-2 text-sm leading-6 text-zinc-400">
                  {guide.description}
                </p>
              </div>
              <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 group-hover:text-white">
                <span>Read guide</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </div>
            </Link>
          ))}
        </div>

        <div className="mt-12 rounded-xl border border-white/10 bg-[#111114] p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Terminal className="h-5 w-5 text-amber-400 shrink-0" />
            <div>
              <div className="text-sm font-semibold text-white">Try Zero-Auth CLI in 10 Seconds</div>
              <code className="font-mono text-xs text-zinc-400">
                npx -y crucible-quant-cli backtest SPY --strategy EMA_CROSSOVER --period 5y --market US
              </code>
            </div>
          </div>
          <Link
            href="/mcp"
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>CLI &amp; MCP Docs</span>
          </Link>
        </div>
      </main>

      <ComplianceFooter />
    </div>
  );
}
