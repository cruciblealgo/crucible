import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Portfolio Desk · Systematic Basket & Drift Rebalancing',
  description:
    'Build and rebalance NSE cash-equity and ETF baskets in plain English with live instrument weights, drift corridors, and non-custodial broker routing.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/portfolio',
  },
};

export default function PortfolioLayout({ children }: { children: React.ReactNode }) {
  return children;
}
