import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Login & Access Terminal | Crucible Algorithmic Trading',
  description:
    'Sign in to Crucible quantitative trading terminal to access your live broker sessions, Furnace AI strategy studio, forward paper trading, and automated execution fleet.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/login',
  },
  openGraph: {
    title: 'Login & Access Terminal | Crucible Algorithmic Trading',
    description:
      'Sign in to Crucible quantitative trading terminal to access your live broker sessions, Furnace AI strategy studio, and deployment command center.',
    url: 'https://www.cruciblealgo.com/login',
  },
};

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
