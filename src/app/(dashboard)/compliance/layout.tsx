import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Compliance, Audit Trail & Risk Controls',
  description:
    'Inspect deterministic execution audit logs, SEBI-aligned software disclosures, pre-trade risk limits, and non-custodial order verification in Crucible.',
  alternates: {
    canonical: 'https://www.cruciblealgo.com/compliance',
  },
};

export default function ComplianceLayout({ children }: { children: React.ReactNode }) {
  return children;
}
