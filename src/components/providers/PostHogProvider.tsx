'use client';

import React, { useEffect, useRef, Suspense, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import posthog from 'posthog-js';
import { PostHogProvider as PHProvider } from 'posthog-js/react';

const POSTHOG_KEY =
  process.env.NEXT_PUBLIC_POSTHOG_KEY ||
  process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN ||
  'phc_AyoHjEeXYhyzoQZ29j3FyurKF7DJsfA4wZ6pZFUmYs9p';
const POSTHOG_HOST =
  process.env.NEXT_PUBLIC_POSTHOG_HOST || '/ingest';
const POSTHOG_UI_HOST = 'https://us.posthog.com';

export const COOKIE_CONSENT_CHANGE_EVENT = 'qp-cookie-consent-change';
export type CookieConsent = 'all' | 'essential';

function readCookieConsent(): CookieConsent | null {
  if (typeof window === 'undefined') return null;
  try {
    const consent = window.localStorage.getItem('qp_cookie_consent');
    return consent === 'all' || consent === 'essential' ? consent : null;
  } catch {
    return null;
  }
}

function hasAnalyticsConsent(): boolean {
  return readCookieConsent() === 'all';
}

function disablePostHogCapture(): void {
  // Opting out is safe even when initialization never happened.
  try {
    posthog.opt_out_capturing();
    if (posthog.__loaded) posthog.stopSessionRecording();
  } catch {
    // Privacy choices must not break rendering if PostHog is unavailable.
  }
}

// Track pageviews on Next.js client-side route transitions
function PostHogPageViewTracker({
  consent,
  isLoaded,
}: {
  consent: CookieConsent | null;
  isLoaded: boolean;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lastTrackedPathRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      !POSTHOG_KEY ||
      typeof window === 'undefined' ||
      consent !== 'all' ||
      !hasAnalyticsConsent() ||
      !isLoaded ||
      !posthog.__loaded
    ) {
      if (consent !== 'all' || !isLoaded) {
        lastTrackedPathRef.current = null;
      }
      return;
    }

    if (pathname && lastTrackedPathRef.current !== pathname) {
      // Keep path attribution without leaking emails, prompts, OAuth codes, or return URLs.
      const url = window.origin + pathname;
      try {
        posthog.capture('$pageview', {
          $current_url: url,
          path: pathname,
        });
        lastTrackedPathRef.current = pathname;
      } catch {
        // Do not affect navigation when analytics is not ready.
      }
    }
  }, [pathname, searchParams, consent, isLoaded]);

  return null;
}

export function PostHogProvider({ children }: { children: React.ReactNode }) {
  const [consent, setConsent] = useState<CookieConsent | null>(null);
  const [isLoaded, setIsLoaded] = useState<boolean>(
    () => typeof window !== 'undefined' && Boolean(posthog.__loaded)
  );

  useEffect(() => {
    const syncConsent = () => setConsent(readCookieConsent());
    const handleConsentChange = (event: Event) => {
      const nextConsent = (event as CustomEvent<{ consent?: CookieConsent }>).detail?.consent;
      if (nextConsent === 'all' || nextConsent === 'essential') {
        setConsent(nextConsent);
      } else {
        syncConsent();
      }
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'qp_cookie_consent') syncConsent();
    };

    syncConsent();
    window.addEventListener(COOKIE_CONSENT_CHANGE_EVENT, handleConsentChange);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(COOKIE_CONSENT_CHANGE_EVENT, handleConsentChange);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  useEffect(() => {
    if (!POSTHOG_KEY || typeof window === 'undefined') return;

    if (consent !== 'all' || !hasAnalyticsConsent()) {
      disablePostHogCapture();
      setIsLoaded(false);
      return;
    }

    try {
      // Check if already initialized to prevent duplicate initialization
      if (!posthog.__loaded) {
        posthog.init(POSTHOG_KEY, {
          api_host: POSTHOG_HOST,
          ui_host: POSTHOG_UI_HOST,
          person_profiles: 'always',
          capture_pageview: false,
          capture_pageleave: true,
          autocapture: true,
          capture_heatmaps: true,
          capture_performance: true,
          disable_session_recording: false,
          enable_recording_console_log: false,
          session_recording: {
            maskAllInputs: true,
            maskInputOptions: {
              email: true,
              text: true,
              password: true,
              textarea: true,
              select: true,
            },
            // Explicitly mask authentication fields in replay text as well as input values.
            maskTextSelector:
              '.ph-no-capture, [data-ph-mask], [data-private], input[type="password"], input[type="email"], input[name="email"], input[autocomplete="email"], input[autocomplete="current-password"], input[autocomplete="new-password"], #crucible-auth-email, #crucible-auth-password, #crucible-auth-confirm-password',
            blockSelector: '.ph-no-capture-block',
            captureCanvas: {
              recordCanvas: true,
              canvasFps: 4,
            },
          },
          loaded: (ph) => {
            if (!hasAnalyticsConsent()) {
              disablePostHogCapture();
              return;
            }
            try {
              ph.opt_in_capturing();
              ph.startSessionRecording();
              setIsLoaded(true);
            } catch {
              // Analytics remains non-critical to application behavior.
            }
          },
        });
      } else {
        posthog.opt_in_capturing();
        posthog.startSessionRecording();
        setIsLoaded(true);
      }
    } catch {
      // Consent-enabled analytics must never prevent application startup.
    }
  }, [consent]);

  return (
    <PHProvider client={posthog}>
      <Suspense fallback={null}>
        <PostHogPageViewTracker consent={consent} isLoaded={isLoaded} />
      </Suspense>
      {children}
    </PHProvider>
  );
}
