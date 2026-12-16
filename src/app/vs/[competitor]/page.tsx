import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, Check, Minus, ShieldCheck, Terminal } from 'lucide-react';
import { LandingNavbar } from '@/components/landing/LandingNavbar';
import { ComplianceFooter } from '@/components/landing/ComplianceFooter';

interface ComparisonRow {
  feature: string;
  crucible: string;
  competitor: string;
}

interface CompetitorProfile {
  slug: string;
  name: string;
  title: string;
  description: string;
  headline: string;
  summary: string;
  rows: ComparisonRow[];
  bestForCrucible: string[];
  bestForCompetitor: string[];
  faqs: Array<{ q: string; a: string }>;
}

const COMPETITORS: Record<string, CompetitorProfile> = {
  composer: {
    slug: 'composer',
    name: 'Composer (by SoFi)',
    title: 'Crucible vs. Composer (by SoFi) | Non-Custodial Quant & MCP Alternative',
    description:
      'Compare Crucible vs. Composer by SoFi: keep your own Alpaca brokerage account, run intraday 5m + daily strategies, verify with Deflated Sharpe (DSR), and connect Claude/Cursor via CLI and MCP.',
    headline: 'Crucible vs. Composer (by SoFi)',
    summary:
      'Composer (acquired by SoFi) requires custodying assets inside their brokerage stack and executes strategies once daily near market close. Crucible is non-custodial—connecting directly to your own Alpaca account—supports both intraday and daily rules, and grades every strategy with Deflated Sharpe (DSR) and Overfit Shield.',
    rows: [
      { feature: 'Broker Custody', crucible: 'Non-custodial (Alpaca, Zerodha, Dhan)', competitor: 'Custodial (must fund Composer / SoFi account)' },
      { feature: 'Execution Cadence', crucible: 'Intraday (5m ORB, VWAP) + Daily Rebalancing', competitor: 'Once daily near market close' },
      { feature: 'Overfitting Protection', crucible: 'Deflated Sharpe (DSR), PBO & 1-bar lag enforced', competitor: 'Standard historical backtest metrics' },
      { feature: 'AI Agent Integration', crucible: 'Zero-auth Remote MCP + Crucible CLI (npx crucible-quant-cli)', competitor: 'In-app AI assistant only' },
      { feature: 'Code & Rule Portability', crucible: 'Deterministic IR + Python & Pine Script export', competitor: 'Locked to Symphony editor' },
      { feature: 'Global Equities Support', crucible: 'US (NYSE/NASDAQ) + India (NSE/BSE)', competitor: 'US markets only' },
      { feature: 'Pricing', crucible: 'Free Starter / $29/mo Pro', competitor: 'Free 1-symphony tier / $32+/mo Pro' },
    ],
    bestForCrucible: [
      'Traders who want to keep their cash and securities inside Alpaca, Zerodha, or Dhan',
      'Systematic traders running intraday 5-minute ORB/VWAP rules alongside daily ETF rotation',
      'Claude, Cursor, and terminal users who want deterministic CLI & MCP backtesting',
    ],
    bestForCompetitor: [
      'Passive US investors who want an all-in-one SoFi banking + daily Symphony experience',
    ],
    faqs: [
      {
        q: 'Do I have to transfer my brokerage funds to use Crucible?',
        a: 'No. Crucible is 100% non-custodial. Your cash and securities remain in your own Alpaca, Zerodha, or Dhan account, and Crucible routes human-approved orders via encrypted API/OAuth.',
      },
      {
        q: 'Can Crucible execute intraday strategies unlike Composer?',
        a: 'Yes. Crucible includes 32 canonical US equity and ETF blueprints covering both intraday microstructure (15/30-min ORB, 2.5-SD VWAP mean reversion) and daily portfolio rebalancing.',
      },
    ],
  },
  tactfolio: {
    slug: 'tactfolio',
    name: 'Tactfolio',
    title: 'Crucible vs. Tactfolio | Multi-Broker Intraday Quant & Overfit Shield',
    description:
      'Compare Crucible vs. Tactfolio: Alpaca + India NSE (Zerodha, Dhan) support, intraday 5m strategies + daily rebalancing, Deflated Sharpe (DSR) overfitting checks, and zero-auth CLI + MCP.',
    headline: 'Crucible vs. Tactfolio',
    summary:
      'Tactfolio offers visual daily ETF blocks and MCP support strictly for Alpaca accounts. Crucible extends deterministic strategy compilation and human-gated MCP execution across Alpaca and Indian equities (Zerodha, Dhan)—adding intraday blueprints, Deflated Sharpe (DSR) overfit detection, and a terminal CLI.',
    rows: [
      { feature: 'Supported Brokers', crucible: 'Alpaca (US) + Zerodha & Dhan (India)', competitor: 'Alpaca only' },
      { feature: 'Timeframes', crucible: 'Intraday (5m) + Daily (1D)', competitor: 'Daily end-of-day only' },
      { feature: 'Overfitting Guardrails', crucible: 'Deflated Sharpe (DSR) + PBO + 1-bar lag', competitor: 'Slippage & next-day open checks' },
      { feature: 'CLI + MCP Tooling', crucible: 'npx crucible-quant-cli + zero-auth Remote MCP', competitor: 'MCP integration (account required)' },
      { feature: 'Code Export', crucible: 'Standalone Python & Pine Script export', competitor: 'Visual JSON blocks' },
      { feature: 'Cross-Border Markets', crucible: 'US (NYSE/NASDAQ) + India (NSE/BSE)', competitor: 'US stocks & ETFs only' },
    ],
    bestForCrucible: [
      'India + US traders wanting automated stock & ETF execution across Alpaca, Zerodha, and Dhan',
      'Traders needing intraday ORB/VWAP strategies in addition to daily ETF rebalancing',
      'Builders who want a zero-auth CLI (`npx crucible-quant-cli backtest SPY`) and Python/Pine export',
    ],
    bestForCompetitor: [
      'Alpaca-only daily ETF investors looking for a lightweight visual block editor',
    ],
    faqs: [
      {
        q: 'Does Crucible support Alpaca BYOK API keys and OAuth?',
        a: 'Yes. You can connect an Alpaca Paper or Live account using your personal API Key & Secret today, with OAuth 2.0 support built into the same execution adapter.',
      },
    ],
  },
  quantconnect: {
    slug: 'quantconnect',
    name: 'QuantConnect',
    title: 'Crucible vs. QuantConnect | Plain-English Deterministic IR & Safe MCP',
    description:
      'Compare Crucible vs. QuantConnect: deterministic rule compilation, 32 pre-built US & India blueprints, zero-auth MCP & CLI backtesting, and 1-click non-custodial rebalancing without writing boilerplate LEAN code.',
    headline: 'Crucible vs. QuantConnect',
    summary:
      'QuantConnect is the institutional standard for writing custom C# and Python algorithms on the LEAN engine. Crucible gives systematic traders and AI-native builders a faster deterministic workflow—compiling plain-English rules or pre-built blueprints into auditable IR with DSR/PBO checks, human-gated MCP execution, and standalone Python export.',
    rows: [
      { feature: 'Authoring Workflow', crucible: '32 Verified Blueprints + Deterministic IR + CLI/MCP', competitor: 'Full C# / Python LEAN SDK coding' },
      { feature: 'AI Agent Native', crucible: 'Remote MCP + npx crucible-quant-cli out-of-the-box', competitor: 'Manual IDE / MCP setup' },
      { feature: 'Human-in-the-Loop Safety', crucible: 'Staged rebalance previews with 2FA approval links', competitor: 'Direct live algorithm deployment' },
      { feature: 'Multi-Asset Scope', crucible: 'US & India Cash Equities & ETFs (focused)', competitor: 'Equities, Options, Futures, FX, Crypto' },
      { feature: 'Exportability', crucible: 'Python & Pine Script source export', competitor: 'Open-source LEAN engine' },
    ],
    bestForCrucible: [
      'Traders who want deterministic backtests and Alpaca, Zerodha, or Dhan rebalancing in minutes without maintaining LEAN boilerplate',
      'Claude, Cursor, and Gemini users integrating live market snapshots and backtests via MCP',
    ],
    bestForCompetitor: [
      'Quant engineers building custom multi-leg options, futures, or tick-level statistical arbitrage in C#/Python',
    ],
    faqs: [
      {
        q: 'Can I export my Crucible strategy to Python later?',
        a: 'Yes. Pro Trader includes standalone Python and Pine Script source export so your strategy logic is never locked into Crucible.',
      },
    ],
  },
};

export function generateStaticParams() {
  return Object.keys(COMPETITORS).map((competitor) => ({ competitor }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ competitor: string }>;
}): Promise<Metadata> {
  const { competitor } = await params;
  const profile = COMPETITORS[competitor.toLowerCase()];
  if (!profile) return { title: 'Comparison | Crucible' };

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://www.cruciblealgo.com';
  return {
    title: profile.title,
    description: profile.description,
    alternates: { canonical: `${baseUrl}/vs/${profile.slug}` },
    openGraph: {
      title: profile.title,
      description: profile.description,
      url: `${baseUrl}/vs/${profile.slug}`,
      type: 'article',
    },
  };
}

export default async function CompetitorComparisonPage({
  params,
}: {
  params: Promise<{ competitor: string }>;
}) {
  const { competitor } = await params;
  const profile = COMPETITORS[competitor.toLowerCase()];
  if (!profile) notFound();

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://www.cruciblealgo.com';
  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: profile.faqs.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  };

  return (
    <div className="min-h-screen bg-[#08080A] text-white">
      <LandingNavbar />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />

      <main className="mx-auto max-w-5xl px-6 pb-24 pt-32 md:px-10">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#111114] px-3 py-1 text-xs font-medium text-amber-400">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Deterministic Comparison</span>
        </div>

        <h1 className="text-3xl font-semibold tracking-tight text-white md:text-5xl">
          {profile.headline}
        </h1>
        <p className="mt-5 max-w-3xl text-base leading-7 text-zinc-400 md:text-lg">
          {profile.summary}
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/builder"
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            <span>Open Strategy Desk</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/mcp"
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#111114] px-5 py-2.5 text-sm font-medium text-white transition hover:border-white/25"
          >
            <Terminal className="h-4 w-4 text-amber-400" />
            <span>Try CLI &amp; Zero-Auth MCP</span>
          </Link>
        </div>

        <section className="mt-12 overflow-hidden rounded-xl border border-white/10 bg-[#111114]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/10 bg-white/[0.02] text-xs uppercase tracking-wider text-zinc-400">
                <tr>
                  <th className="px-5 py-4">Capability</th>
                  <th className="px-5 py-4 text-amber-400">Crucible</th>
                  <th className="px-5 py-4">{profile.name}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {profile.rows.map((row) => (
                  <tr key={row.feature} className="hover:bg-white/[0.015]">
                    <td className="px-5 py-4 font-medium text-white">{row.feature}</td>
                    <td className="px-5 py-4 text-emerald-300">{row.crucible}</td>
                    <td className="px-5 py-4 text-zinc-400">{row.competitor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-10 grid gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.03] p-6">
            <h2 className="text-base font-semibold text-white">Choose Crucible if you want:</h2>
            <ul className="mt-4 space-y-3 text-sm text-zinc-300">
              {profile.bestForCrucible.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#111114] p-6">
            <h2 className="text-base font-semibold text-white">Choose {profile.name} if you want:</h2>
            <ul className="mt-4 space-y-3 text-sm text-zinc-400">
              {profile.bestForCompetitor.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Minus className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mt-12 rounded-xl border border-white/10 bg-[#111114] p-6">
          <h2 className="text-lg font-semibold text-white">Try Crucible in 10 Seconds via CLI</h2>
          <pre className="mt-3 overflow-x-auto rounded-lg border border-white/10 bg-[#08080A] p-4 font-mono text-xs text-amber-300">
{`npx crucible-quant-cli backtest SPY --strategy EMA_CROSSOVER --period 5y --market US
npx crucible-quant-cli snapshot NVDA --market US`}
          </pre>
        </section>

        <section className="mt-12 space-y-4">
          <h2 className="text-xl font-semibold text-white">Frequently Asked Questions</h2>
          {profile.faqs.map((faq) => (
            <div key={faq.q} className="rounded-xl border border-white/10 bg-[#111114] p-5">
              <h3 className="text-sm font-semibold text-white">{faq.q}</h3>
              <p className="mt-2 text-sm leading-6 text-zinc-400">{faq.a}</p>
            </div>
          ))}
        </section>

        <div className="mt-12 flex flex-wrap gap-4 border-t border-white/10 pt-6 text-xs text-zinc-500">
          <span>Other comparisons:</span>
          {Object.values(COMPETITORS)
            .filter((c) => c.slug !== profile.slug)
            .map((c) => (
              <Link
                key={c.slug}
                href={`${baseUrl}/vs/${c.slug}`}
                className="text-zinc-300 underline underline-offset-4 hover:text-amber-400"
              >
                Crucible vs. {c.name}
              </Link>
            ))}
        </div>
      </main>

      <ComplianceFooter />
    </div>
  );
}
