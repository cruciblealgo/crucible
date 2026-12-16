'use client';

import dynamic from 'next/dynamic';

// Dynamically import the entire settings UI with SSR disabled
const SettingsContent = dynamic(
  () => import('./SettingsContent'),
  { 
    ssr: false,
    loading: () => (
      <div className="p-8 flex items-center justify-center min-h-[400px]">
        <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    )
  }
);

export default function SettingsPage() {
  return <SettingsContent />;
}
