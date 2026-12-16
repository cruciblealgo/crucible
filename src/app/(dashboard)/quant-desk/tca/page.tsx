'use client';

import React from 'react';
import { TCADashboard } from '@/components/tca/TCADashboard';
import { useAuth } from '@/components/providers/AuthProvider';

export default function TCAPage() {
  const { user } = useAuth();
  const userId = user?.id || 'demo-user';

  return (
    <div className="w-full max-w-screen-xl mx-auto px-4 lg:px-8 py-6">
      <TCADashboard userId={userId} />
    </div>
  );
}
