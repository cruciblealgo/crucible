import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Market Screener & Quantitative Tools',
  description:
    'Screen US (NYSE/NASDAQ) and Indian (NSE/BSE) equities and ETFs by momentum, trend, and volatility before building systematic strategies in Crucible.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/tools',
  },
};

export default function ToolsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
