import React from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getSharedStrategy } from '@/lib/shared-strategies-store';
import { PublicStrategyScorecard } from '@/components/strategy/PublicStrategyScorecard';
import Link from 'next/link';
import { ArrowLeft, AlertTriangle } from 'lucide-react';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ slug: string }>;
}

function metricDescription(value: number | null, label: string, suffix = ''): string | null {
  return value === null ? null : `${label} ${value}${suffix}`;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  try {
    const { slug } = await params;
    const strategy = await getSharedStrategy(slug);

    if (!strategy) {
      return {
        title: 'Strategy Not Found | Crucible',
        description: 'The requested strategy share could not be found in the durable Crucible store.',
        robots: { index: false, follow: false },
      };
    }

    const title = `${strategy.strategyName} (${strategy.asset}) | Crucible Strategy Scorecard`;
    const metrics = [
      metricDescription(strategy.metrics.cagrPct, 'CAGR', '%'),
      metricDescription(strategy.metrics.sharpeRatio, 'Sharpe ratio'),
      metricDescription(strategy.metrics.maxDrawdownPct, 'Max drawdown', '%'),
    ].filter((value): value is string => value !== null);
    const source = strategy.provenance
      ? `${strategy.provenance.source.toLowerCase()} result supplied by the author`
      : 'legacy result supplied by the author';
    const description = `${source}. ${metrics.length ? `${metrics.join(', ')}. ` : ''}No independent verification is implied. Inspect the strategy and supplied analytics in Crucible.`;

    return {
      title,
      description,
      openGraph: {
        title,
        description,
        type: 'website',
        url: `/s/${strategy.slug}`,
        siteName: 'Crucible - Algorithmic Execution Infrastructure',
        images: [
          {
            url: '/opengraph-image.png',
            width: 1200,
            height: 630,
            alt: `${strategy.strategyName} Strategy Scorecard`,
          },
        ],
      },
      twitter: {
        card: 'summary_large_image',
        title,
        description,
        images: ['/opengraph-image.png'],
      },
    };
  } catch {
    return {
      title: 'Strategy Temporarily Unavailable | Crucible',
      description: 'The durable shared-strategy store is temporarily unavailable. No scorecard data is being shown.',
      robots: { index: false, follow: false },
    };
  }
}

export default async function SharedStrategyPage({ params }: PageProps) {
  const { slug } = await params;
  let strategy;
  let unavailable = false;
  try {
    strategy = await getSharedStrategy(slug);
  } catch {
    unavailable = true;
  }

  if (!unavailable && !strategy) notFound();

  if (unavailable) {
    return (
      <main className="min-h-screen bg-[var(--qp-bg)] text-[var(--qp-text)] flex items-center justify-center p-6 text-center">
        <div className="max-w-md p-8 rounded-3xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-4 shadow-xl">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-500 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold">Strategy Scorecard Temporarily Unavailable</h1>
          <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
            The durable shared-strategy store could not be reached. No performance data or verification status is available right now. Please try again later.
          </p>
          <div className="pt-2">
            <Link
              href="/strategies"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] text-xs font-medium transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Strategy Vault</span>
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return <PublicStrategyScorecard strategy={strategy!} />;
}
