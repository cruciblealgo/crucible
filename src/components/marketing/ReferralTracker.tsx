'use client';

import { useEffect } from 'react';
import { useSearchParams } from 'next/navigation';

/**
 * Global listener that captures affiliate referral handles from URL search params:
 * e.g., ?ref=fintwit_trader or ?aff=quant_channel
 * 
 * Persists to localStorage and sets a 90-day browser cookie so signups
 * via both email/password and Google OAuth properly attribute commission.
 */
export function ReferralTracker() {
  const searchParams = useSearchParams();

  useEffect(() => {
    try {
      const ref = searchParams?.get('ref') || searchParams?.get('aff');
      if (ref && typeof ref === 'string' && ref.trim().length > 0) {
        const cleanRef = ref.trim().toLowerCase().slice(0, 50);
        
        // 1. Store in localStorage
        localStorage.setItem('crucible_referral_code', cleanRef);
        localStorage.setItem('crucible_ref', cleanRef);
        localStorage.setItem('crucible_ref_timestamp', new Date().toISOString());

        // 2. Set 90-day attribution cookie
        const maxAge = 90 * 24 * 60 * 60; // 90 days in seconds
        document.cookie = `crucible_referral_code=${encodeURIComponent(cleanRef)}; path=/; max-age=${maxAge}; SameSite=Lax`;

        // 3. Dispatch client event if listeners are active
        window.dispatchEvent(new CustomEvent('crucible-referral-captured', { detail: { ref: cleanRef } }));
      }
    } catch {
      // Ignore client-side storage quota / security exceptions
    }
  }, [searchParams]);

  return null;
}
