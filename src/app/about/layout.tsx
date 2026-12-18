import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: {
    absolute: 'About Crucible | Quantitative Infrastructure & Architecture',
  },
  description:
    'Learn about Crucible Technologies: Dual-Engine quant architecture, NVIDIA Inception membership, non-custodial broker routing, and SEBI compliance.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/about',
  },
  openGraph: {
    title: 'About Crucible | Quantitative Infrastructure & Architecture',
    description:
      'Learn about Crucible Technologies: Dual-Engine quant architecture, NVIDIA Inception membership, and institutional algorithmic execution.',
    url: 'https://www.cruciblealgo.com/about',
  },
};

export default function AboutLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
