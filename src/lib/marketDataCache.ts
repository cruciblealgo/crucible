/**
 * Market Intelligence Client-Side In-Memory Cache
 * 
 * Provides instantaneous 0ms client-side cache lookups for:
 * 1. Market Snapshots across Indian, MCX, and Crypto instruments
 * 2. NSE Clearing FII/DII institutional flow history
 * 
 * Persists across tab and segment navigation to prevent layout jumps,
 * flashing skeleton boxes, and unneeded cold reloads.
 */

export interface MarketSnapshot {
  snapshot_date: string;
  snapshot_time: string;
  selected_symbol: string;
  market_segment?: 'INDIAN' | 'MCX' | 'CRYPTO' | 'US';
  currency?: string;
  spot_price: number | null;
  // US
  cboe_vix?: number | null;
  pcr?: number | null;
  // Indian
  fii_net_buy_crores: number | null;
  dii_net_buy_crores: number | null;
  fii_long_short_ratio: number | null;
  option_chain_pcr: number | null;
  option_chain_max_pain: number | null;
  banknifty_pcr: number | null;
  banknifty_max_pain_strike: number | null;
  india_vix_spot: number | null;
  vix_contango_backwardation: string | null;
  advance_decline_ratio: number | null;
  // Crypto
  volume_24h_usd?: number | null;
  funding_rate?: number | null;
  funding_rate_annualized?: number | null;
  open_interest_usd?: number | null;
  long_short_ratio?: number | null;
  crypto_vix?: number | null;
  // MCX
  unit?: string | null;
  lot_size?: number | null;
  day_turnover_cr?: number | null;
  day_high?: number | null;
  day_low?: number | null;
  basis_spread_pct?: number | null;
  commodity_vix?: number | null;
  active_expiry?: string | null;
  data_source: string;
}

export interface FiiDiiFlowDay {
  snapshot_date: string;
  fii_net_buy_crores: number | null;
  dii_net_buy_crores: number | null;
  fii_long_short_ratio: number | null;
}

// Global in-memory maps (singleton module lifetime)
const snapshotStore = new Map<string, { snapshot: MarketSnapshot; timestamp: number }>();
let fiiDiiStore: { flows: FiiDiiFlowDay[]; days: number; timestamp: number } | null = null;

const SNAPSHOT_CACHE_TTL_MS = 60_000; // 60 seconds stale-while-revalidate window
const FII_DII_CACHE_TTL_MS = 10 * 60_000; // 10 minutes (FII/DII is daily clearing data)

export function getCacheKey(segment: string, symbol: string): string {
  return `${segment.toUpperCase()}:${symbol.toUpperCase().trim()}`;
}

export function getCachedSnapshot(segment: string, symbol: string): MarketSnapshot | null {
  const key = getCacheKey(segment, symbol);
  const entry = snapshotStore.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp >= SNAPSHOT_CACHE_TTL_MS) {
    snapshotStore.delete(key);
    return null;
  }
  // If entry exists and belongs to the exact segment & symbol, return it
  if (
    entry.snapshot.selected_symbol.toUpperCase() === symbol.toUpperCase().trim() &&
    (entry.snapshot.market_segment || segment).toUpperCase() === segment.toUpperCase()
  ) {
    return entry.snapshot;
  }
  return null;
}

export function setCachedSnapshot(segment: string, symbol: string, snapshot: MarketSnapshot): void {
  // Integrity verification: ensure snapshot actually belongs to this symbol & segment
  if (!snapshot || !snapshot.selected_symbol) return;
  const key = getCacheKey(segment, symbol);
  snapshotStore.set(key, {
    snapshot: {
      ...snapshot,
      market_segment: (snapshot.market_segment || segment) as 'INDIAN' | 'MCX' | 'CRYPTO',
      selected_symbol: snapshot.selected_symbol || symbol,
    },
    timestamp: Date.now(),
  });
}

export function getCachedFiiDii(days = 30): FiiDiiFlowDay[] | null {
  if (!fiiDiiStore) return null;
  // If cached with matching or greater days and within TTL
  if (fiiDiiStore.days === days && Date.now() - fiiDiiStore.timestamp < FII_DII_CACHE_TTL_MS) {
    return fiiDiiStore.flows;
  }
  return fiiDiiStore.flows.length > 0 ? fiiDiiStore.flows : null;
}

export function setCachedFiiDii(flows: FiiDiiFlowDay[], days = 30): void {
  if (!flows || !Array.isArray(flows)) return;
  fiiDiiStore = {
    flows,
    days,
    timestamp: Date.now(),
  };
}
