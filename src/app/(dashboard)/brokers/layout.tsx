import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Supported Brokers · Non-Custodial India & US Routing',
  description:
    'Connect Zerodha Kite, Dhan, and Alpaca Markets directly with zero AUM fees and non-custodial execution.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/brokers',
  },
};

export default function BrokersLayout({ children }: { children: React.ReactNode }) {
  return children;
}
