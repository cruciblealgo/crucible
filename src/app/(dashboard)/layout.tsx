import type { Metadata } from 'next';
import { DashboardShell } from '@/components/layout/DashboardShell';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: {
    template: '%s | Crucible',
    default: 'Dashboard | Crucible Algorithmic Trading',
  },
  description:
    'Institutional quantitative trading terminal, algorithmic strategy builder, and multi-broker execution telemetry.',
};

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <DashboardShell>{children}</DashboardShell>;
}
