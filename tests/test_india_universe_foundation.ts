import assert from 'node:assert/strict';
import {
  createSourceEvidence, createDataRelease, validateMarketBar, validateQuoteEvent,
  assertBrokerCapability, type ListingVersion, type ListingDailyTerms, type UniversePolicy,
} from '../src/lib/universe/contracts';
import { createUniverseSnapshot, listingAtDecision, dailyTermsAtDecision, securityMasterHash } from '../src/lib/universe/security-master';
import { INDIA_BROKER_CAPABILITIES } from '../src/lib/universe/broker-capabilities';

const source = createSourceEvidence({
  provider: 'OFFLINE_FIXTURE', endpoint: 'https://example.invalid/master', observed_at: '2026-01-02T00:00:00Z', effective_at: '2026-01-01T00:00:00Z', received_at: '2026-01-02T00:01:00Z', raw_payload: { fixture: true }, parser_version: '1.0.0', entitlement_reference: 'offline-test-only',
});
assert.equal(source.raw_sha256, createSourceEvidence({
  provider: 'OFFLINE_FIXTURE', endpoint: 'https://example.invalid/master', observed_at: '2026-01-02T00:00:00Z', effective_at: '2026-01-01T00:00:00Z', received_at: '2026-01-02T00:01:00Z', raw_payload: { fixture: true }, parser_version: '1.0.0', entitlement_reference: 'offline-test-only',
}).raw_sha256);
assert.notEqual(source.source_snapshot_id, '');
const listingId = crypto.randomUUID();
const securityId = crypto.randomUUID();
const listing: ListingVersion = {
  listing_id: listingId, security_id: securityId, asset_type: 'CASH_ETF', legal_name: 'Offline ETF', primary_isin: 'INF204KB14I2',
  exchange: 'NSE', segment: 'NSE', series: 'EQ', tradingsymbol: 'NIFTYBEES', tick_size: '0.01', board_lot: 1,
  valid_from: '2020-01-01', valid_to: null, known_from: '2020-01-01T00:00:00Z', known_to: null, source_snapshot_id: source.source_snapshot_id,
};
const terms: ListingDailyTerms = {
  listing_id: listingId, trade_date: '2026-01-05', symbol: 'NIFTYBEES', series: 'EQ', tick_size: '0.01', board_lot: 1,
  trading_status: 'ACTIVE', upper_circuit: '400', lower_circuit: '200', known_at: '2026-01-05T03:45:00Z', source_snapshot_id: source.source_snapshot_id,
};
const policy: UniversePolicy = {
  policy_id: 'offline-policy', version: 1,
  asset_rules: { allowed_asset_types: ['CASH_EQUITY', 'CASH_ETF'], allowed_exchanges: ['NSE', 'BSE'] },
  liquidity_rules: { min_median_traded_value: 100000, min_trade_frequency_pct: 80, max_spread_pct: 0.5, min_price: 1 },
  surveillance_rules: { allow_trade_to_trade: false, allow_sme: false, allow_suspended: false },
  lookback_sessions: 20, rebalance_schedule: 'MONTHLY', tie_break: 'LISTING_ID_ASC',
};
const sessionEndTimes = Array.from({ length: 20 }, (_, index) => new Date(Date.UTC(2025, 11, 8 + index, 10)).toISOString());
const snapshot = createUniverseSnapshot({
  policy, decisionAt: '2026-01-05T04:00:00Z', effectiveSession: '2026-01-05', versions: [listing], dailyTerms: [terms],
  liquidityByListing: { [listingId]: { median_traded_value: 200000, trade_frequency_pct: 100, spread_pct: 0.1, price: 300, observed_at: '2026-01-05T03:55:00Z', received_at: '2026-01-05T03:56:00Z' } },
  sessionEndTimes, dataReleaseHash: `sha256:${'a'.repeat(64)}`, snapshotId: crypto.randomUUID(),
});
assert.equal(snapshot.members[0].included, true);
assert.equal(snapshot.members[0].deterministic_rank, 1);
assert.equal(securityMasterHash([listing]), securityMasterHash([structuredClone(listing)]));
assert.equal(listingAtDecision([listing], '2019-01-01T00:00:00Z', '2019-01-02'), null);
assert.equal(dailyTermsAtDecision([terms], listingId, '2026-01-05', '2026-01-01T00:00:00Z'), null);
assert.throws(() => dailyTermsAtDecision([terms, terms, { ...terms, trading_status: 'SUSPENDED' }], listingId, '2026-01-05', '2026-01-05T04:00:00Z'), /DAILY_TERMS_REVISION_AMBIGUOUS/);
assert.equal(createUniverseSnapshot({
  policy, decisionAt: '2026-01-05T04:00:00Z', effectiveSession: '2026-01-05', versions: [listing], dailyTerms: [terms], liquidityByListing: {}, sessionEndTimes, dataReleaseHash: snapshot.data_release_hash, snapshotId: crypto.randomUUID(),
}).members[0].included, false, 'Missing liquidity evidence fails closed');
const historical = createUniverseSnapshot({
  policy, decisionAt: '2019-01-01T00:00:00Z', effectiveSession: '2019-01-02', versions: [listing], dailyTerms: [terms], liquidityByListing: {}, sessionEndTimes, dataReleaseHash: snapshot.data_release_hash, snapshotId: crypto.randomUUID(),
});
assert.equal(historical.members.length, 0, 'Before first discovery, there is no membership row to leak into a historical universe');
assert.throws(() => createUniverseSnapshot({
  policy, decisionAt: '2026-01-05T04:00:00Z', effectiveSession: '2026-01-05', versions: [{ ...listing, asset_type: 'CASH_ETF', primary_isin: null }], dailyTerms: [terms], liquidityByListing: {}, sessionEndTimes, dataReleaseHash: snapshot.data_release_hash, snapshotId: crypto.randomUUID(),
}), /ETF_ISIN_REQUIRED/);
const laterRevision = { ...listing, legal_name: 'Offline ETF revised', known_from: '2025-01-01T00:00:00Z' };
const uniqueMembers = createUniverseSnapshot({
  policy, decisionAt: '2026-01-05T04:00:00Z', effectiveSession: '2026-01-05', versions: [listing, laterRevision], dailyTerms: [terms],
  liquidityByListing: { [listingId]: { median_traded_value: 200000, trade_frequency_pct: 100, spread_pct: 0.1, price: 300, observed_at: '2026-01-05T03:55:00Z', received_at: '2026-01-05T03:56:00Z' } },
  sessionEndTimes, dataReleaseHash: snapshot.data_release_hash, snapshotId: crypto.randomUUID(),
});
assert.equal(uniqueMembers.members.length, 1, 'Multiple PIT listing revisions cannot create duplicate universe members');
assert.equal(uniqueMembers.members[0].included, true);
const futureLiquidity = createUniverseSnapshot({
  policy, decisionAt: '2026-01-05T04:00:00Z', effectiveSession: '2026-01-05', versions: [listing], dailyTerms: [terms],
  liquidityByListing: { [listingId]: { median_traded_value: 200000, trade_frequency_pct: 100, spread_pct: 0.1, price: 300, observed_at: '2026-01-05T04:00:00Z', received_at: '2026-01-05T04:01:00Z' } },
  sessionEndTimes, dataReleaseHash: snapshot.data_release_hash, snapshotId: crypto.randomUUID(),
});
assert.ok(futureLiquidity.members[0].exclusion_reason_codes.includes('LIQUIDITY_EVIDENCE_NOT_AVAILABLE_AT_DECISION'));
const staleLiquidity = createUniverseSnapshot({
  policy, decisionAt: '2026-01-05T04:00:00Z', effectiveSession: '2026-01-05', versions: [listing], dailyTerms: [terms], sessionEndTimes,
  liquidityByListing: { [listingId]: { median_traded_value: 200000, trade_frequency_pct: 100, spread_pct: 0.1, price: 300, observed_at: '2025-01-01T00:00:00Z', received_at: '2025-01-01T00:01:00Z' } },
  dataReleaseHash: snapshot.data_release_hash, snapshotId: crypto.randomUUID(),
});
assert.ok(staleLiquidity.members[0].exclusion_reason_codes.includes('LIQUIDITY_EVIDENCE_STALE'));

const bar = validateMarketBar({
  listing_id: listingId, interval: '1d', bar_start_at: '2026-01-05T03:45:00Z', bar_end_at: '2026-01-05T10:00:00Z', open_raw: '100', high_raw: '110', low_raw: '90', close_raw: '105', volume: 1000, vwap: '102',
  source_event_at: '2026-01-05T10:00:00Z', received_at: '2026-01-05T10:01:00Z', ingested_at: '2026-01-05T10:02:00Z', source_revision: 0, quality_flags: [],
});
assert.equal(bar.close_raw, '105');
assert.throws(() => validateMarketBar({ ...bar, high_raw: '89' }), /BAR_OHLC_INVALID/);
assert.throws(() => validateMarketBar({ ...bar, received_at: '2026-01-01T00:00:00Z' }), /BAR_ARRIVAL_TIME_INVALID/);
assert.throws(() => validateQuoteEvent({ listing_id: listingId, source_event_at: '2026-01-05T10:00:00Z', received_at: '2026-01-05T10:01:00Z', sequence: null, last_price: '100', bid: '101', ask: '100', bid_qty: 1, ask_qty: 1, session_volume: 1, quality_flags: [] }), /QUOTE_CROSSED_BOOK/);
assert.equal(validateQuoteEvent({ listing_id: listingId, source_event_at: '2026-01-05T10:00:00Z', received_at: '2026-01-05T10:01:00Z', sequence: 1, last_price: '100', bid: '99', ask: '101', bid_qty: 1, ask_qty: 1, session_volume: 1, quality_flags: [] }).last_price, '100');

const release = createDataRelease({
  security_master_snapshot_hash: snapshot.security_master_snapshot_hash, corporate_action_release_hash: snapshot.data_release_hash,
  calendar_version: 'offline-calendar-v1', coverage_start: '2020-01-01T00:00:00Z', coverage_end: '2026-01-01T00:00:00Z', raw_object_hashes: [source.raw_sha256], normalized_object_hashes: [snapshot.data_release_hash], quality_report_uri: 'offline://quality-report', entitlement_reference: 'offline-test-only', created_at: '2026-01-05T04:00:00Z',
});
assert.equal(release.release_hash.startsWith('sha256:'), true);
assert.throws(() => createDataRelease({ ...release, coverage_end: '2019-01-01T00:00:00Z' }), /DATA_RELEASE_COVERAGE_INVALID/);

for (const capability of Object.values(INDIA_BROKER_CAPABILITIES)) {
  assert.throws(() => assertBrokerCapability(capability, 'DIRECT_EXECUTION'), /BROKER_CAPABILITY_BLOCKED/, `${capability.broker} cannot gain direct execution by declaration`);
}
assert.throws(() => assertBrokerCapability(INDIA_BROKER_CAPABILITIES.ZERODHA, 'HOSTED_BASKET'), /BROKER_CAPABILITY_BLOCKED/, 'Kite remains research until real pilot');
assert.throws(() => assertBrokerCapability(INDIA_BROKER_CAPABILITIES.UPSTOX, 'HOSTED_BASKET'), /BROKER_CAPABILITY_BLOCKED/, 'Analytics Token is not an execution path');
console.log('PASS: source evidence, PIT listings, immutable universe, data releases and broker-neutral capability gates');
