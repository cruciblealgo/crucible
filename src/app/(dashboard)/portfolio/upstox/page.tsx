import type { Metadata } from 'next';
import { UpstoxPortfolioEvidence } from '@/components/portfolio/UpstoxPortfolioEvidence';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Upstox Portfolio Evidence',
  description: 'Read-only, provenance-labelled Upstox holdings, positions, orders and funds.',
};

export default function UpstoxPortfolioPage() {
  return <UpstoxPortfolioEvidence />;
}
