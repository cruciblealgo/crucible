import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ShieldCheck,
  Zap,
  TrendingUp,
  Percent,
  Activity,
  Layers,
  ArrowRight,
  Code2,
  CheckCircle2,
  Scale,
  Sparkles,
  Lock,
  ExternalLink,
  ChevronRight,
  BarChart3,
  Terminal,
} from 'lucide-react';
import { SEO_STRATEGIES, getSeoStrategy, getAllSeoStrategies } from '@/lib/seo-strategies';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';
import { CustomTearsheetClientFallback } from '@/components/strategy/CustomTearsheetClientFallback';

interface StrategyPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return getAllSeoStrategies().map((s) => ({
    slug: s.slug,
  }));
}

export async function generateMetadata({ params }: StrategyPageProps): Promise<Metadata> {
  const resolved = await params;
  const strategy = getSeoStrategy(resolved.slug);

  if (!strategy) {
    return {
      title: 'Strategy Audit & Institutional Tearsheet | Crucible Algo',
      description: 'Audit verified algorithmic trading strategy rules, risk parameters, and execution telemetry.',
    };
  }

  const { CANONICAL_BASE_URL } = await import('@/lib/canonical-url');
  const baseUrl = CANONICAL_BASE_URL;
  const url = `${baseUrl}/strategies/${strategy.slug}`;

  return {
    title: strategy.title,
    description: strategy.metaDescription,
    alternates: {
      canonical: url,
    },
    openGraph: {
      title: strategy.h1,
      description: strategy.metaDescription,
      url,
      siteName: 'Crucible Algo',
      type: 'article',
      images: [
        {
          url: '/opengraph-image.png',
          width: 1200,
          height: 630,
          alt: `${strategy.title} - Crucible Quantitative Strategy Audit`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: strategy.h1,
      description: strategy.metaDescription,
      creator: '@cruciblealgo',
    },
  };
}

export default async function StrategyDetailPage({ params }: StrategyPageProps) {
  const resolved = await params;
  const strategy = getSeoStrategy(resolved.slug);

  // If not a pre-built SEO strategy slug, treat as a custom user strategy ID fallback
  if (!strategy) {
    return <CustomTearsheetClientFallback strategyId={resolved.slug} />;
  }

  const forkUrl = `/builder?prompt=${encodeURIComponent(strategy.promptToFork)}&asset=${encodeURIComponent(strategy.symbol)}&timeframe=${encodeURIComponent(strategy.timeframe)}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Crucible',
            item: 'https://www.cruciblealgo.com',
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Strategies',
            item: 'https://www.cruciblealgo.com/strategies',
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: strategy.h1,
            item: `https://www.cruciblealgo.com/strategies/${strategy.slug}`,
          },
        ],
      },
      {
        '@type': 'FinancialProduct',
        name: strategy.h1,
        description: strategy.metaDescription,
        category: 'Quantitative Strategy Algorithm',
        provider: {
          '@type': 'Organization',
          name: 'Crucible Technologies Private Limited',
          url: 'https://www.cruciblealgo.com',
        },
      },
      {
        '@type': 'SoftwareApplication',
        name: strategy.title,
        applicationCategory: 'QuantitativeTradingPlatform',
        operatingSystem: 'Cloud / Web',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'INR',
          description: 'Free to duplicate and backtest in Crucible Studio',
        },
      },
    ],
  };

  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-[var(--qp-text)] flex flex-col font-sans selection:bg-emerald-500/20 selection:text-emerald-400">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Top Navigation Bar */}
      <header className="border-b border-[var(--qp-border)] bg-[var(--qp-surface)] sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <CrucibleLogo href="/" size="sm" showBadge="v2.6" />
            <nav className="hidden md:flex items-center gap-5 text-xs text-[var(--qp-text-dim)]">
              <Link href="/builder" className="hover:text-[var(--qp-text)] transition-colors flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                Studio
              </Link>
              <Link href="/strategies" className="text-[var(--qp-text)] font-semibold flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-sky-400" />
                Strategy Vault
              </Link>
              <Link href="/brokers" className="hover:text-[var(--qp-text)] transition-colors">
                Brokers
              </Link>
              <Link href="/affiliates" className="hover:text-emerald-400 transition-colors flex items-center gap-1">
                <span>30% Affiliates</span>
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href={forkUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-semibold text-xs hover:bg-emerald-400 shadow-sm transition-all"
            >
              <span>Fork in Studio</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 py-8 space-y-10">
        {/* Breadcrumb Navigation */}
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-[var(--qp-text-dim)]">
          <Link href="/" className="hover:text-[var(--qp-text)] transition-colors">
            Home
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-[var(--qp-text-dim)]/50" />
          <Link href="/strategies" className="hover:text-[var(--qp-text)] transition-colors">
            Strategies
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-[var(--qp-text-dim)]/50" />
          <span className="text-[var(--qp-text)] truncate font-medium max-w-[280px] sm:max-w-none">
            {strategy.h1}
          </span>
        </nav>

        {/* Hero Header */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-sans font-medium">
              {strategy.exchange} • {strategy.symbol}
            </span>
            <span className="px-2.5 py-1 rounded-md bg-sky-500/10 border border-sky-500/20 text-sky-400 text-xs font-sans font-medium">
              {strategy.timeframe}
            </span>
            <span className="px-2.5 py-1 rounded-md bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs font-sans font-medium">
              {strategy.archetype}
            </span>
            <span className="px-2.5 py-1 rounded-md bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-dim)] text-xs font-sans">
              {strategy.regulatoryTag}
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-[var(--qp-text)]">
            {strategy.h1}
          </h1>

          <p className="text-sm sm:text-base text-[var(--qp-text-dim)] leading-relaxed max-w-4xl">
            {strategy.thesis}
          </p>
        </section>

        {/* Primary Call-to-Action Banner */}
        <section className="rounded-xl p-5 border border-emerald-500/30 bg-gradient-to-r from-emerald-950/30 via-[var(--qp-surface)] to-[var(--qp-surface)] shadow-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
              <Zap className="w-4 h-4" />
              <span>Instant Quantitative Deployment</span>
            </div>
            <p className="text-sm text-[var(--qp-text)] font-medium">
              Duplicate this exact verified strategy into your personal Crucible Studio workspace.
            </p>
            <p className="text-xs text-[var(--qp-text-dim)]">
              Paper trade with ₹10 Lakh virtual funds or connect your live broker in 1 click.
            </p>
          </div>

          <Link
            href={forkUrl}
            className="w-full sm:w-auto text-center px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2 flex-shrink-0"
          >
            <span>Fork & Run This Strategy in Crucible Studio</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </section>

        {/* Verified Performance Metrics Grid (only rendered when pre-computed metrics exist) */}
        {strategy.metrics ? (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[var(--qp-text)] flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-emerald-400" />
                <span>Verified Simulation Metrics & Risk Attribution</span>
              </h2>
              <span className="text-xs font-sans text-[var(--qp-text-dim)]">
                Slippage Assumed: {strategy.metrics.assumedSlippageBps} bps
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="p-3.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="text-[10px] uppercase tracking-wider text-[var(--qp-text-dim)] font-sans">
                  Sharpe Ratio
                </div>
                <div className="text-xl font-bold font-sans text-emerald-400 mt-1">
                  {strategy.metrics.sharpeRatio.toFixed(2)}
                </div>
                <div className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">Risk-adjusted return</div>
              </div>

              <div className="p-3.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="text-[10px] uppercase tracking-wider text-[var(--qp-text-dim)] font-sans">
                  Max Drawdown
                </div>
                <div className="text-xl font-bold font-sans text-rose-400 mt-1">
                  -{strategy.metrics.maxDrawdownPct.toFixed(1)}%
                </div>
                <div className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">Peak-to-trough drop</div>
              </div>

              <div className="p-3.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="text-[10px] uppercase tracking-wider text-[var(--qp-text-dim)] font-sans">
                  Win Rate
                </div>
                <div className="text-xl font-bold font-sans text-[var(--qp-text)] mt-1">
                  {strategy.metrics.winRatePct.toFixed(1)}%
                </div>
                <div className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">{strategy.metrics.totalTrades} total trades</div>
              </div>

              <div className="p-3.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="text-[10px] uppercase tracking-wider text-[var(--qp-text-dim)] font-sans">
                  Profit Factor
                </div>
                <div className="text-xl font-bold font-sans text-emerald-400 mt-1">
                  {strategy.metrics.profitFactor.toFixed(2)}
                </div>
                <div className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">Gross gains / losses</div>
              </div>

              <div className="p-3.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="text-[10px] uppercase tracking-wider text-[var(--qp-text-dim)] font-sans">
                  Simulated CAGR
                </div>
                <div className="text-xl font-bold font-sans text-emerald-400 mt-1">
                  +{strategy.metrics.cagrPct.toFixed(1)}%
                </div>
                <div className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">Annualized compounding</div>
              </div>

              <div className="p-3.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)]">
                <div className="text-[10px] uppercase tracking-wider text-[var(--qp-text-dim)] font-sans">
                  Avg Duration
                </div>
                <div className="text-xl font-bold font-sans text-[var(--qp-text)] mt-1">
                  {strategy.metrics.avgTradeDuration}
                </div>
                <div className="text-[10px] text-[var(--qp-text-dim)] mt-0.5">Intraday holding time</div>
              </div>
            </div>
          </section>
        ) : (
          <section className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-[var(--qp-text)]">Run Live Historical Backtest</div>
              <p className="text-xs text-[var(--qp-text-dim)] mt-0.5">
                Backtest this blueprint with real fees &amp; slippage in Crucible Studio or via zero-auth CLI (<code className="font-mono text-amber-400">npx -y crucible-quant-cli</code>).
              </p>
            </div>
            <Link
              href={forkUrl}
              className="shrink-0 px-3.5 py-2 rounded-lg bg-amber-500 text-zinc-950 text-xs font-semibold hover:bg-amber-400"
            >
              Run Backtest Now
            </Link>
          </section>
        )}

        {/* White-Box AST & Formal Grammar Rulebook */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-[var(--qp-text)] flex items-center gap-2">
              <Code2 className="w-5 h-5 text-sky-400" />
              <span>Visible White-Box AST & BNF Grammar Specification</span>
            </h2>
            <span className="text-xs px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-sans">
              100% Deterministic • Zero Hallucination
            </span>
          </div>

          <p className="text-xs text-[var(--qp-text-dim)] leading-relaxed">
            Unlike opaque Python black boxes or fragile webhook bots, Crucible strategies compile directly into a formal Backus-Naur Form (BNF) token grammar and JSON Abstract Syntax Tree. Every condition is strictly typed and validated before market execution.
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Crucible DSL Box */}
            <div className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] overflow-hidden">
              <div className="px-3.5 py-2 border-b border-[var(--qp-border)] bg-[var(--qp-bg)]/60 flex items-center justify-between">
                <span className="text-xs font-sans font-semibold text-emerald-400 flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5" />
                  Crucible DSL (~90 Tokens)
                </span>
                <span className="text-[10px] text-[var(--qp-text-dim)] font-sans">BNF Compliant</span>
              </div>
              <pre className="p-4 text-xs font-mono text-[var(--qp-text)] overflow-x-auto leading-relaxed bg-black/40">
                <code>{strategy.dsl}</code>
              </pre>
            </div>

            {/* JSON AST Box */}
            <div className="rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] overflow-hidden">
              <div className="px-3.5 py-2 border-b border-[var(--qp-border)] bg-[var(--qp-bg)]/60 flex items-center justify-between">
                <span className="text-xs font-sans font-semibold text-sky-400 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" />
                  Compiled AST (v{strategy.ast.schema_version})
                </span>
                <span className="text-[10px] text-[var(--qp-text-dim)] font-sans">Structured JSON</span>
              </div>
              <pre className="p-4 text-xs font-mono text-sky-300/90 overflow-x-auto max-h-[290px] overflow-y-auto leading-relaxed bg-black/40">
                <code>{JSON.stringify(strategy.ast, null, 2)}</code>
              </pre>
            </div>
          </div>
        </section>

        {/* Realistic Statutory Costs & Friction Breakdown */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-[var(--qp-text)] flex items-center gap-2">
              <Scale className="w-5 h-5 text-amber-400" />
              <span>Realistic Statutory Taxes, Exchange Levies & Slippage</span>
            </h2>
            <span className="text-xs font-sans text-amber-400">Post-Tax Real Returns</span>
          </div>

          <p className="text-xs text-[var(--qp-text-dim)] leading-relaxed">
            Most retail backtest software shows inflated profits because it completely ignores government levies, exchange fees, and execution slippage. Crucible models exact statutory tax schedules and bid-ask slippage on every simulated fill:
          </p>

          <div className="rounded-lg border border-[var(--qp-border)] overflow-hidden bg-[var(--qp-surface)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--qp-bg)]/80 text-[var(--qp-text-dim)] border-b border-[var(--qp-border)] font-sans text-[11px] uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-4">Statutory Fee / Levy</th>
                    <th className="py-2.5 px-4">Schedule / Rate</th>
                    <th className="py-2.5 px-4">Cost per Standard Trade</th>
                    <th className="py-2.5 px-4">Regulatory Authority</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--qp-border)] font-sans">
                  {strategy.statutoryCosts.map((cost, idx) => (
                    <tr key={idx} className="hover:bg-[var(--qp-bg)]/40 transition-colors">
                      <td className="py-3 px-4 font-semibold text-[var(--qp-text)]">
                        {cost.name}
                        <div className="text-[10px] text-[var(--qp-text-dim)] font-sans font-normal mt-0.5">
                          {cost.description}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-emerald-400">{cost.rateOrFee}</td>
                      <td className="py-3 px-4 text-[var(--qp-text)] font-semibold">{cost.perTradeCost}</td>
                      <td className="py-3 px-4 text-[var(--qp-text-dim)]">{cost.authority}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Quantitative Rules & Guardrails */}
        <section className="space-y-4">
          <h2 className="text-lg font-bold text-[var(--qp-text)] flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            <span>Deterministic Execution Rules & Risk Guardrails</span>
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400 font-sans">
                1. Entry Triggers
              </h3>
              <ul className="text-xs text-[var(--qp-text-dim)] space-y-1.5 list-disc pl-4">
                {strategy.keyRules.entry.map((rule, idx) => (
                  <li key={idx}>{rule}</li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-sky-400 font-sans">
                2. Exit & Stop Rules
              </h3>
              <ul className="text-xs text-[var(--qp-text-dim)] space-y-1.5 list-disc pl-4">
                {strategy.keyRules.exit.map((rule, idx) => (
                  <li key={idx}>{rule}</li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-purple-400 font-sans">
                3. Risk Collars & Circuit Breakers
              </h3>
              <ul className="text-xs text-[var(--qp-text-dim)] space-y-1.5 list-disc pl-4">
                {strategy.keyRules.risk.map((rule, idx) => (
                  <li key={idx}>{rule}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Compatible Broker Routing */}
        <section className="rounded-lg p-4 border border-[var(--qp-border)] bg-[var(--qp-surface)] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-[var(--qp-text)] font-semibold">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Tested & Verified Broker Execution Gateways:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {strategy.brokerCompatibility.map((broker, idx) => (
              <span
                key={idx}
                className="px-2.5 py-1 rounded bg-[var(--qp-bg)] border border-[var(--qp-border)] text-xs font-medium text-[var(--qp-text)]"
              >
                {broker}
              </span>
            ))}
          </div>
        </section>

        {/* Bottom Conversion Section */}
        <section className="rounded-2xl p-8 border border-emerald-500/30 bg-gradient-to-b from-[var(--qp-surface)] to-[var(--qp-bg)] text-center space-y-4 shadow-xl">
          <div className="inline-flex p-3 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <Sparkles className="w-6 h-6" />
          </div>

          <h3 className="text-xl sm:text-2xl font-bold text-[var(--qp-text)]">
            Ready to Build Your Own Institutional Quantitative Edge?
          </h3>

          <p className="text-xs sm:text-sm text-[var(--qp-text-dim)] max-w-xl mx-auto">
            Say your strategy rules in plain English. Furnace-1 compiles it into a validated AST in seconds with sub-second GPU backtesting and zero code required.
          </p>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href={forkUrl}
              className="w-full sm:w-auto px-6 py-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2"
            >
              <span>Fork This Strategy Now</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <Link
              href="/strategies"
              className="w-full sm:w-auto px-5 py-3 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)] hover:bg-[var(--qp-border)] font-semibold text-sm transition-all"
            >
              Explore Strategy Vault
            </Link>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--qp-border)] py-6 text-center text-xs text-[var(--qp-text-dim)]">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>© {new Date().getFullYear()} Crucible Technologies Private Limited. All rights reserved.</p>
          <div className="flex items-center gap-4">
            <Link href="/compliance" className="hover:text-[var(--qp-text)] transition-colors">
              SEBI Statutory Disclosures
            </Link>
            <Link href="/privacy" className="hover:text-[var(--qp-text)] transition-colors">
              Privacy Policy
            </Link>
            <Link href="/affiliates" className="hover:text-emerald-400 transition-colors">
              Affiliate Program (30%)
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
