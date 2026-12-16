'use client';

export const dynamic = 'force-dynamic';

import React from 'react';
import { MarketIntelDashboard } from '@/components/intel/MarketIntelDashboard';
import { useAuth } from '@/components/providers/AuthProvider';

export default function ToolsDesksPage() {
  const { user } = useAuth();
  const userId = user?.id || 'demo-user';

  return (
    <div className="w-full max-w-[1920px] mx-auto px-1.5 sm:px-4 lg:px-6 py-2 sm:py-4 space-y-3 pb-24 sm:pb-8 select-none font-sans">
      <MarketIntelDashboard userId={userId} />
    </div>
  );
}

