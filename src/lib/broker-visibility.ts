/**
 * Central frontend visibility gate for broker integrations.
 *
 * All BYOK brokers that have complete end-to-end auth, holdings/positions,
 * kill-switch, and execution adapters for self-hosted autonomous algorithm
 * execution are enabled by default:
 *   - India (Equities + Multi-Leg Options): ZERODHA, DHAN, UPSTOX
 *   - India (Equities + Data + Kill-Switch): FYERS, ANGELONE, KOTAK_NEO, SHOONYA
 *   - US (Equities + Atomic Multi-Leg Options): ALPACA, TRADIER, PUBLIC
 *   - US (Equities & ETFs Execution): SCHWAB, IBKR
 *
 * Set NEXT_PUBLIC_ENABLE_UNVERIFIED_BROKERS=true to re-enable any additional
 * staging brokers without modifying backend broker registries.
 */

export const SHOW_UNVERIFIED_BROKERS =
  process.env.NEXT_PUBLIC_ENABLE_UNVERIFIED_BROKERS === 'true';

export const VERIFIED_INDIA_BROKERS = new Set([
  'ZERODHA',
  'DHAN',
  'UPSTOX',
  'FYERS',
  'ANGELONE',
  'KOTAK_NEO',
  'SHOONYA',
]);
export const VERIFIED_US_BROKERS = new Set([
  'ALPACA',
  'TRADIER',
  'PUBLIC',
  'SCHWAB',
  'IBKR',
]);
export const VERIFIED_OPTIONS_EXECUTION_BROKERS = new Set([
  'ZERODHA',
  'DHAN',
  'UPSTOX',
  'ALPACA',
  'TRADIER',
  'PUBLIC',
]);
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
  if (upper === 'FINVASIA') return 'SHOONYA';
  return upper;
}

export function isBrokerVisible(code: string): boolean {
  if (SHOW_UNVERIFIED_BROKERS) return true;
  return VERIFIED_ALL_BROKERS.has(normalizeVisibleBrokerCode(code));
}

export function supportsMultiLegOptionsExecution(code: string): boolean {
  return VERIFIED_OPTIONS_EXECUTION_BROKERS.has(normalizeVisibleBrokerCode(code));
}
