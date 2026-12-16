import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Live Deployments & Execution Bots',
  description:
    'Monitor live algorithmic trading bots, execution schedules, broker order status, and kill-switch controls across connected India and US brokers.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/deployments',
  },
};

export default function DeploymentsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
