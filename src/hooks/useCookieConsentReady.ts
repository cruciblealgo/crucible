'use client';

import { useEffect, useState } from 'react';
import { COOKIE_CONSENT_CHANGE_EVENT, type CookieConsent } from '@/components/providers/PostHogProvider';
import { OVERLAY_CLOSE_EVENT, OVERLAY_OPEN_EVENT, type OverlayDetail } from '@/components/ui/overlay-coordination';

function readConsent(): CookieConsent | null {
  try {
    const value = window.localStorage.getItem('qp_cookie_consent');
    return value === 'all' || value === 'essential' ? value : null;
  } catch {
    return null;
  }
}

/** False until the user's privacy choice is known, or while consent is displayed. */
export function useCookieConsentReady(): boolean {
  const [ready, setReady] = useState(true);

  useEffect(() => {
    const sync = () => setReady(readConsent() !== null);
    const onOverlay = (event: Event) => {
      const detail = (event as CustomEvent<OverlayDetail>).detail;
      if (detail?.kind === 'cookie-consent') setReady(!detail.open);
    };
    sync();
    window.addEventListener(COOKIE_CONSENT_CHANGE_EVENT, sync);
    window.addEventListener(OVERLAY_OPEN_EVENT, onOverlay);
    window.addEventListener(OVERLAY_CLOSE_EVENT, onOverlay);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(COOKIE_CONSENT_CHANGE_EVENT, sync);
      window.removeEventListener(OVERLAY_OPEN_EVENT, onOverlay);
      window.removeEventListener(OVERLAY_CLOSE_EVENT, onOverlay);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return ready;
}
