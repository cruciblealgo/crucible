import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Security Architecture & Institutional Cryptography',
  description:
    'Crucible security specifications: non-custodial broker token encryption via AES-256-GCM, zero plaintext storage, SOC2 & DPDP Act 2023 alignment, and automated kill switches.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/security',
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: 'Crucible Security Architecture & Cryptographic Vault',
    description:
      'Zero plaintext credentials, non-custodial broker token isolation, and automated circuit breakers.',
    url: 'https://www.cruciblealgo.com/security',
    siteName: 'Crucible',
    type: 'website',
    images: [
      {
        url: '/opengraph-image.png',
        width: 1200,
        height: 630,
        alt: 'Crucible Security Architecture',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Crucible Security Architecture',
    description:
      'Zero plaintext credentials, non-custodial broker token isolation, and automated circuit breakers.',
    creator: '@cruciblealgo',
  },
};

export default function SecurityLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
