import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Responsible Vulnerability Disclosure Program',
  description:
    'Crucible Responsible Security Disclosure policy and bug bounty guidelines. Help us safeguard institutional quantitative execution infrastructure.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/security/responsible-disclosure',
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: 'Responsible Vulnerability Disclosure Program | Crucible',
    description:
      'Guidelines and submission framework for security researchers investigating Crucible platform security.',
    url: 'https://www.cruciblealgo.com/security/responsible-disclosure',
    siteName: 'Crucible',
    type: 'website',
    images: [
      {
        url: '/opengraph-image.png',
        width: 1200,
        height: 630,
        alt: 'Crucible Responsible Disclosure Program',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Crucible Vulnerability Disclosure Program',
    description:
      'Guidelines and submission framework for security researchers.',
    creator: '@cruciblealgo',
  },
};

export default function ResponsibleDisclosureLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
