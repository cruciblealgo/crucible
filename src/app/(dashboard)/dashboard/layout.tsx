import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Dashboard | Algorithmic Trading Command Center',
  description:
    'Real-time algorithmic trading command center: live fleet performance, forward paper trading, portfolio risk analytics, and multi-broker telemetry.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/dashboard',
  },
  openGraph: {
    title: 'Dashboard | Algorithmic Trading Command Center',
    description:
      'Real-time algorithmic trading command center: live fleet performance, forward paper trading, portfolio risk analytics, and multi-broker telemetry.',
    url: 'https://www.cruciblealgo.com/dashboard',
  },
};

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
