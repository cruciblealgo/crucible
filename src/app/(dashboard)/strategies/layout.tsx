import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: {
    absolute: 'Strategy Vault & Algo Directory | Crucible',
  },
  description:
    'Explore verified algorithmic trading strategies across US Equities, Indian F&O, and Options with deterministic execution rules & backtests.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/strategies',
  },
  openGraph: {
    title: 'Strategy Vault & Algo Directory | Crucible',
    description:
      'Explore verified algorithmic trading strategies across US Equities, Indian F&O, and Options with deterministic execution rules & backtests.',
    url: 'https://www.cruciblealgo.com/strategies',
    siteName: 'Crucible',
    type: 'website',
    images: [
      {
        url: '/opengraph-image.png',
        width: 1200,
        height: 630,
        alt: 'Crucible Strategy Vault & Algorithmic Directory',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Strategy Vault & Algo Directory | Crucible',
    description:
      'Explore verified algorithmic trading strategies across US Equities, Indian F&O, and Options.',
    creator: '@cruciblealgo',
  },
};

export default function StrategiesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
