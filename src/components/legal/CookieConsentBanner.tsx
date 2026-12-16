'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { Cookie, ShieldCheck, X } from 'lucide-react';
import posthog from 'posthog-js';
import {
  COOKIE_CONSENT_CHANGE_EVENT,
  type CookieConsent,
} from '@/components/providers/PostHogProvider';
import { emitOverlayState } from '@/components/ui/overlay-coordination';

async function saveConsent(consent: CookieConsent): Promise<void> {
  // The signed HttpOnly cookie is the server-verifiable record. localStorage is
  // only a rendering hint and cannot authorize funnel ingestion by itself.
  const response = await fetch('/api/privacy/consent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ choice: consent }),
  });
  if (!response.ok) throw new Error('Consent preference could not be saved');

  try {
    window.localStorage.setItem('qp_cookie_consent', consent);
  } catch {
    // The in-memory event still applies this choice when storage is unavailable.
  }

  if (consent === 'essential') {
    try {
      posthog.opt_out_capturing();
      if (posthog.__loaded) posthog.stopSessionRecording();
    } catch {
      // Essential-only mode must work even if PostHog was never initialized.
    }
  }

  window.dispatchEvent(
    new CustomEvent<{ consent: CookieConsent }>(COOKIE_CONSENT_CHANGE_EVENT, {
      detail: { consent },
    }),
  );
}

export function CookieConsentBanner() {
  const pathname = usePathname();
  const isCheckoutRoute = pathname?.startsWith('/checkout');
  const [showBanner, setShowBanner] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (isCheckoutRoute) {
      setShowBanner(false);
      return;
    }
    let consent: string | null = null;
    try {
      const isReset = new URLSearchParams(window.location.search).has('reset_cookies');
      if (isReset) window.localStorage.removeItem('qp_cookie_consent');
      consent = isReset ? null : window.localStorage.getItem('qp_cookie_consent');
    } catch {
      consent = null;
    }
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);

    if (!consent) {
      const timer = setTimeout(() => setShowBanner(true), 500);
      return () => {
        clearTimeout(timer);
        window.removeEventListener('resize', checkMobile);
      };
    }

    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const handleConsent = async (consent: CookieConsent) => {
    if (isSaving) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      await saveConsent(consent);
      setShowBanner(false);
    } catch {
      // Never interpret a failed cookie write as permission to start analytics.
      setSaveError('Your privacy choice could not be saved. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAcceptAll = () => {
    void handleConsent('all');
  };

  const handleAcceptEssential = () => {
    void handleConsent('essential');
  };

  useEffect(() => {
    emitOverlayState('cookie-consent', showBanner);
    return () => emitOverlayState('cookie-consent', false);
  }, [showBanner]);

  if (!showBanner) return null;

  return (
    <AnimatePresence>
      {showBanner && (
        <motion.aside
          role="dialog"
          aria-label="Cookie consent options"
          aria-modal="false"
          initial={isMobile ? { opacity: 0, y: 80 } : { opacity: 0, y: 20, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={isMobile ? { opacity: 0, y: 80 } : { opacity: 0, y: 15, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 260, damping: 25 }}
          className={`fixed z-[80] select-none ${
            isMobile
              ? 'bottom-0 left-0 right-0 safe-bottom p-3'
              : 'bottom-6 right-6 max-w-[390px] w-[calc(100vw-3rem)]'
          }`}
        >
          <div
            className={`
              cookie-banner-card backdrop-blur-xl
              rounded-2xl p-4 sm:p-5 space-y-3.5 transition-colors
            `}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-200/60 dark:border-zinc-800/60 pb-3">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-muted)]">
                  <Cookie className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="cookie-banner-title font-semibold font-sans text-sm tracking-tight">
                    Cookie &amp; Privacy Choices
                  </h3>
                  <span className="text-[10px] text-[var(--qp-text-muted)] bg-[var(--qp-surface)] border border-[var(--qp-border)] px-1.5 py-0.5 rounded flex items-center gap-1 font-semibold font-sans mt-0.5 w-fit">
                    <ShieldCheck className="w-3 h-3" /> Privacy controls
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleAcceptEssential}
                className="text-slate-400 hover:text-slate-700 dark:text-zinc-500 dark:hover:text-zinc-300 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900/60 transition-colors -mr-1 -mt-1 touch-target cursor-pointer"
                title="Dismiss cookie banner"
                aria-label="Dismiss cookie banner"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <p className="cookie-banner-desc text-xs leading-relaxed font-sans">
              We use essential session &amp; security tokens for broker API authentication and encrypted state. We never sell your personal data or deploy intrusive ad tracking.{' '}
              <Link
                href="/cookie-policy"
                className="text-sky-600 hover:text-sky-700 dark:text-zinc-300 dark:hover:text-zinc-300 font-semibold underline underline-offset-2 transition-colors"
              >
                Read Cookie Policy →
              </Link>
            </p>

            {saveError && (
              <p role="alert" className="text-xs text-rose-500">{saveError}</p>
            )}

            {/* Action Buttons */}
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={isSaving}
                onClick={handleAcceptEssential}
                className="
                  cookie-banner-essential
                  flex-1 py-2.5 px-3 rounded-xl
                  text-xs font-semibold font-sans
                  transition-all duration-150 cursor-pointer
                  focus-visible:ring-2 focus-visible:ring-slate-400/40
                "
              >
                Essential Only
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleAcceptAll}
                className="
                  cookie-banner-accept
                  flex-1 py-2.5 px-3 rounded-xl
                  text-xs font-semibold font-sans
                  transition-all duration-150 cursor-pointer
                  shadow-sm
                  focus-visible:ring-2 focus-visible:ring-sky-500/50
                "
              >
                Accept All
              </button>
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

export default CookieConsentBanner;