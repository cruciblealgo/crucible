import { finalizeResearchRelease, type ResearchReleasePayload } from '../../src/lib/universe/research-release';
import { deterministicUuid } from '../../src/lib/universe/contracts';

export function offlinePortfolioRelease(options?: { pricesA?: string[]; corporateActions?: ResearchReleasePayload['corporate_actions']; dates?: string[] }) {
  const a = deterministicUuid('offline-equity-a');
  const b = deterministicUuid('offline-equity-b');
  const securityA = deterministicUuid('offline-security-a');
  const securityB = deterministicUuid('offline-security-b');
  const dates = options?.dates || ['2025-12-29', '2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02', '2026-01-05', '2026-02-02'];
  const pricesA = options?.pricesA || ['100', '100', '100', '110', '110', '110', '110'];
  const pricesB = dates.map(() => '100');
  const listings = [a, b].map((listingId, index) => ({
    listing_id: listingId, security_id: index === 0 ? securityA : securityB, exchange: 'NSE' as const,
    tradingsymbol: index === 0 ? 'OFFLINEA' : 'OFFLINEB', asset_type: 'CASH_EQUITY' as const, tick_size: '0.01', board_lot: 1,
  }));
  const sessions = dates.map((date, index) => ({
    session_date: date,
    decision_at: `${date}T10:03:00Z`,
    execution_bar_start_at: `${date}T03:45:00Z`,
    execution_bar_end_at: `${date}T10:00:00Z`,
    execution_received_at: `${date}T10:01:00Z`,
  }));
  const payload: ResearchReleasePayload = {
    schema_version: 'INDIA_PORTFOLIO_RESEARCH_RELEASE_V1', dataset_id: deterministicUuid('offline-release'), provider: 'OFFLINE_FIXTURE',
    entitlement_reference: 'offline-test-only', source_evidence_hashes: [deterministicHash('source')],
    corporate_action_coverage: 'COMPLETE_FOR_RELEASE_WINDOW', calendar_version: 'offline-calendar-v1', quality_report_uri: 'offline://quality', created_at: '2026-01-05T10:03:00Z', listings, sessions,
    terms: listings.flatMap(listing => dates.map(date => ({ listing_id: listing.listing_id, trade_date: date, tick_size: '0.01', board_lot: 1, trading_status: 'ACTIVE' as const, known_at: '2020-01-01T00:00:00Z' }))),
    bars: listings.flatMap(listing => dates.map((date, index) => {
      const price = listing.listing_id === a ? pricesA[index] : pricesB[index];
      return { listing_id: listing.listing_id, trade_date: date, open: price, high: price, low: price, close: price, volume: 1000000, source_event_at: `${date}T10:00:00Z`, received_at: `${date}T10:01:00Z`, source_revision: 0, quality_flags: [] };
    })),
    corporate_actions: options?.corporateActions || [],
    liquidity: listings.flatMap(listing => dates.map(date => ({ listing_id: listing.listing_id, trade_date: date, median_traded_value: '100000000', observed_at: `${date}T10:00:00Z`, received_at: `${date}T10:01:00Z` }))),
    fee_schedule: { schedule_id: 'offline-zero', version: '1', effective_from: '2020-01-01T00:00:00Z', effective_to: null, proportional_rate: '0', per_fill_fee: '0', rounding_mode: 'HALF_UP', currency_minor_unit_scale: 2, source_evidence_hash: deterministicHash('fees') },
  };
  return { release: finalizeResearchRelease(payload), a, b, securityA, securityB, dates };
}
function deterministicHash(value: string): string {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = ((hash * 31 + value.charCodeAt(i)) >>> 0);
  }
  return `sha256:${hash.toString(16).padStart(8, '0').repeat(8).slice(0, 64)}`;
}
