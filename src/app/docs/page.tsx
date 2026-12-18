import { Metadata } from 'next';
import DocsClientView from './DocsClientView';

export const metadata: Metadata = {
  title: 'Platform Documentation & Developer Reference',
  description:
    'Comprehensive technical documentation for Crucible: Natural Language Strategy Compiler, Multi-Broker Execution Hooks, and Vectorized Backtesting Engine with institutional STT & friction modeling.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/docs',
  },
  openGraph: {
    title: 'Crucible Platform Documentation — Compiler & Execution Engine',
    description:
      'Detailed specifications of Crucible’s natural language compiler, broker execution hooks, and backtest parameter engine.',
    url: 'https://www.cruciblealgo.com/docs',
    siteName: 'Crucible',
    type: 'article',
    images: [
      {
        url: '/opengraph-image.png',
        width: 1200,
        height: 630,
        alt: 'Crucible Platform Documentation',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Crucible Platform Documentation',
    description:
      'Detailed specifications of Crucible’s natural language compiler and execution engine.',
    creator: '@cruciblealgo',
  },
};

export default function DocsPage() {
  return <DocsClientView />;
}
