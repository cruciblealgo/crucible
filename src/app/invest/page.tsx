import type { Metadata } from 'next';
import LandingPageContent from '@/components/landing/LandingPageContent';
import { SmoothScrollProvider } from '@/components/landing/SmoothScrollProvider';

export const metadata: Metadata = {
  title: 'Crucible Portfolio Desk · Systematic Multi-Asset Rebalancing',
  description:
    'Institutional multi-asset portfolio rebalancing, Demat drift monitoring, tolerance corridors, and 1-click native broker execution for Indian and US markets. Zero AUM fees.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/invest',
  },
  openGraph: {
    title: 'Crucible Portfolio Desk · Systematic Multi-Asset Rebalancing',
    description:
      'Institutional multi-asset portfolio rebalancing, Demat drift monitoring, tolerance corridors, and 1-click native broker execution for Indian and US markets. Zero AUM fees.',
    url: 'https://www.cruciblealgo.com/invest',
    siteName: 'Crucible',
    type: 'website',
  },
};

export default function InvestLandingPage() {
  return (
    <SmoothScrollProvider>
      <LandingPageContent initialMode="investing" />
    </SmoothScrollProvider>
  );
}
