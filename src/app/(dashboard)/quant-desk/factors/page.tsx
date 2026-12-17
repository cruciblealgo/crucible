'use client';

import React from 'react';
import { FactorAnalysisDashboard } from '@/components/factors/FactorAnalysisDashboard';
import { useAuth } from '@/components/providers/AuthProvider';

export default function FactorsPage() {
  const { user } = useAuth();
  const userId = user?.id || 'demo-user';

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <FactorAnalysisDashboard userId={userId} />
    </div>
  );
}
