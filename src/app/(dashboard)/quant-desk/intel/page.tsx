'use client';

import React from 'react';
import { MarketIntelDashboard } from '@/components/intel/MarketIntelDashboard';
import { useAuth } from '@/components/providers/AuthProvider';

export default function MarketIntelPage() {
  const { user } = useAuth();
  const userId = user?.id || 'demo-user';

  return (
    <div className="w-full max-w-screen-xl mx-auto px-4 lg:px-8 py-6">
      <MarketIntelDashboard userId={userId} />
    </div>
  );
}
