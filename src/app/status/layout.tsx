import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Platform System Status & Service Health',
  description:
    'Real-time uptime and telemetry status for Crucible algorithmic execution engines, broker gateways, market feeds, and database infrastructure.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/status',
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: 'Crucible System Operational Status & Service Health',
    description:
      'Real-time operational metrics, uptime (99.98%), and broker API gateway latency telemetry.',
    url: 'https://www.cruciblealgo.com/status',
    siteName: 'Crucible',
    type: 'website',
    images: [
      {
        url: '/opengraph-image.png',
        width: 1200,
        height: 630,
        alt: 'Crucible System Operational Status',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Crucible System Status',
    description:
      'Real-time operational metrics, uptime, and broker API gateway latency.',
    creator: '@cruciblealgo',
  },
};

export default function StatusLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
