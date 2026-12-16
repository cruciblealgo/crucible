import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: {
    absolute: 'Furnace AI Strategy Studio & Backtesting | Crucible',
  },
  description:
    'Build, calibrate, and backtest institutional quant strategies in plain English with Furnace AI. Instant Python AST validation & tick backtesting.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/builder',
  },
  openGraph: {
    title: 'Furnace AI Strategy Studio & Backtesting | Crucible',
    description:
      'Build, calibrate, and backtest institutional quant strategies in plain English with Furnace AI.',
    url: 'https://www.cruciblealgo.com/builder',
    siteName: 'Crucible',
    type: 'website',
    images: [
      {
        url: '/opengraph-image.png',
        width: 1200,
        height: 630,
        alt: 'Furnace AI Strategy Studio',
      },
    ],
  },
};

export default function BuilderLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
