'use client';

import React from 'react';
import { ThemeProvider } from 'next-themes';
import { AuthProvider } from '@/components/providers/AuthProvider';
import { AppProvider } from '@/context/AppContext';
import { DashboardProvider } from '@/components/providers/DashboardContext';
import { PaperTradingProvider } from '@/context/PaperTradingContext';
import { TooltipProvider } from '@/components/ui/tooltip';

import { BrokerProvider } from '@/context/BrokerContext';
import { CookieConsentBanner } from '@/components/legal/CookieConsentBanner';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { SelfHostedOnboardingBanner } from '@/components/ui/SelfHostedOnboardingBanner';
import Chatbot from '@/components/Chatbot';
import { PostHogProvider } from '@/components/providers/PostHogProvider';
import { TelemetrySentinelProvider } from '@/components/providers/TelemetrySentinelProvider';
import { ReferralTracker } from '@/components/marketing/ReferralTracker';
import { Toaster } from '@/components/ui/sonner';

export function ClientProviders({ children }: { children: React.ReactNode }) {
  return (
    <PostHogProvider>
      <TelemetrySentinelProvider>
      <ThemeProvider
        attribute="class"
        defaultTheme="dark"
        enableSystem={true}
        storageKey="crucible_theme_v3"
        disableTransitionOnChange={false}
      >
        <AuthProvider>
          <BrokerProvider>
            <AppProvider>
              <DashboardProvider>
                <PaperTradingProvider>
                  <TooltipProvider delayDuration={200}>
                    <React.Suspense fallback={null}>
                      <ReferralTracker />
                    </React.Suspense>
                    <OfflineBanner />
                    <SelfHostedOnboardingBanner />
                    {children}
                    <CookieConsentBanner />
                    <Chatbot />
                    <Toaster />
                  </TooltipProvider>
                </PaperTradingProvider>
              </DashboardProvider>
            </AppProvider>
          </BrokerProvider>
        </AuthProvider>
      </ThemeProvider>
      </TelemetrySentinelProvider>
    </PostHogProvider>
  );
}
