/**
 * Central frontend visibility gate for broker integrations.
 *
 * Only brokers that are 100% verified end-to-end are shown in user-facing UI,
 * onboarding, modals, pricing tables, and public docs by default:
 *   - India: ZERODHA, DHAN
 *   - US:    ALPACA, TRADIER, PUBLIC
 *
 * Set NEXT_PUBLIC_ENABLE_UNVERIFIED_BROKERS=true to re-enable hidden brokers
 * for staging/testing without modifying backend broker registries.
 */

export const SHOW_UNVERIFIED_BROKERS =
  process.env.NEXT_PUBLIC_ENABLE_UNVERIFIED_BROKERS === 'true';

export const VERIFIED_INDIA_BROKERS = new Set(['ZERODHA', 'DHAN']);
export const VERIFIED_US_BROKERS = new Set(['ALPACA', 'TRADIER', 'PUBLIC']);
export const VERIFIED_ALL_BROKERS = new Set([
  ...VERIFIED_INDIA_BROKERS,
  ...VERIFIED_US_BROKERS,
]);

export function normalizeVisibleBrokerCode(code: string): string {
  const upper = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
  if (upper === 'ANGEL_ONE' || upper === 'ANGELONE' || upper === 'ANGEL') return 'ANGELONE';
  if (upper === 'KOTAKNEO' || upper === 'KOTAK_NEO') return 'KOTAK_NEO';
  if (upper === 'ZERODHA_KITE' || upper === 'KITE') return 'ZERODHA';
  if (upper === 'DHANHQ') return 'DHAN';
  return upper;
}

export function isBrokerVisible(code: string): boolean {
  if (SHOW_UNVERIFIED_BROKERS) return true;
  return VERIFIED_ALL_BROKERS.has(normalizeVisibleBrokerCode(code));
}
