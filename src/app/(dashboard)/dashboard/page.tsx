'use client';

export const dynamic = 'force-dynamic';

import React, { Suspense } from 'react';
import { UnifiedTradingDashboard } from '@/components/dashboard/UnifiedTradingDashboard';

export default function DashboardPage() {
  return (
    <>
      <Suspense
        fallback={
          <div className="max-w-screen-2xl mx-auto p-6 text-xs text-[var(--qp-text-dim)] font-sans">
            Loading Dashboard...
          </div>
        }
      >
        <UnifiedTradingDashboard />
      </Suspense>
    </>
  );
}
