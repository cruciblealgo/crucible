'use client';

import React from 'react';
import { PortfolioAllocatorView } from '@/components/allocator/PortfolioAllocatorView';
import { useAuth } from '@/components/providers/AuthProvider';

export default function AllocatorPage() {
  const { user } = useAuth();
  const userId = user?.id || 'demo-user';

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <PortfolioAllocatorView userId={userId} />
    </div>
  );
}
