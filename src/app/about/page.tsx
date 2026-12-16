import type { Metadata } from 'next';
import { AboutClientView } from './AboutClientView';

export const metadata: Metadata = {
  title: {
    absolute: 'About Crucible | Quantitative Infrastructure & Architecture',
  },
  description:
    'Learn about Crucible Technologies: quantitative strategy tooling, non-custodial broker integrations, and risk disclosures.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/about',
  },
  openGraph: {
    title: 'About Crucible | Quantitative Infrastructure & Architecture',
    description:
      'Learn about Crucible Technologies: quantitative strategy tooling, non-custodial broker integrations, and risk disclosures.',
    url: 'https://www.cruciblealgo.com/about',
    siteName: 'Crucible',
    type: 'website',
    images: [
      {
        url: '/opengraph-image.png',
        width: 1200,
        height: 630,
        alt: 'About Crucible Technologies',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'About Crucible | Quantitative Infrastructure',
    description:
      'Quantitative strategy tooling, non-custodial broker integrations, and risk disclosures.',
    creator: '@cruciblealgo',
  },
};

export default function AboutPage() {
  return <AboutClientView />;
}
