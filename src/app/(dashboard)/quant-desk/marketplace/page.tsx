'use client';

import React from 'react';
import { MarketplaceBrowse } from '@/components/marketplace/MarketplaceBrowse';
import { useAuth } from '@/components/providers/AuthProvider';

export default function MarketplacePage() {
  const { user } = useAuth();
  const userId = user?.id || 'demo-user';

  return (
    <div className="p-3.5 sm:p-6 max-w-7xl mx-auto">
      <MarketplaceBrowse userId={userId} />
    </div>
  );
}
