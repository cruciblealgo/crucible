import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Platform Settings | Crucible',
  robots: {
    index: false,
    follow: false,
  },
};

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
