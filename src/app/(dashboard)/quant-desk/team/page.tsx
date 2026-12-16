'use client';

import React from 'react';
import { TeamDashboard } from '@/components/team/TeamDashboard';
import { useAuth } from '@/components/providers/AuthProvider';

export default function TeamPage() {
  const { user } = useAuth();
  const userId = user?.id || 'demo-user';

  return (
    <div className="max-w-7xl mx-auto p-3.5 sm:p-6 select-none font-sans">
      <TeamDashboard userId={userId} />
    </div>
  );
}
