import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { McpOAuthConsentClient } from '@/components/mcp/McpOAuthConsentClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Authorize MCP Client',
  robots: { index: false, follow: false },
};

export default function McpAuthorizePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#08080A] text-white flex items-center justify-center text-xs">
          Loading authorization...
        </div>
      }
    >
      <McpOAuthConsentClient />
    </Suspense>
  );
}
