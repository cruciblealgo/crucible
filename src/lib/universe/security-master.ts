import { createHash } from 'node:crypto';
import { canonicalJson } from '@/lib/execution/canonical-json';
import {
  listingDailyTermsSchema,
  listingVersionSchema,
  type ListingDailyTerms,
  type ListingVersion,
  type UniverseMember,
  type UniversePolicy,
  universeMemberSchema,
  universePolicyHash,
  universePolicySchema,
  universeSnapshotSchema,
  type UniverseSnapshot,
} from './contracts';

export function securityMasterHash(versions: ListingVersion[]): string {
  const sorted = [...versions].sort((left, right) => left.listing_id.localeCompare(right.listing_id) || Date.parse(left.known_from) - Date.parse(right.known_from) || left.source_snapshot_id.localeCompare(right.source_snapshot_id));
  return `sha256:${createHash('sha256').update(canonicalJson(sorted), 'utf8').digest('hex')}`;
}

export function listingAtDecision(versions: ListingVersion[], decisionAt: string, session: string): ListingVersion | null {
  const candidates = versions.filter(version => {
    listingVersionSchema.parse(version);
    return Date.parse(version.known_from) <= Date.parse(decisionAt) && (version.known_to === null || Date.parse(decisionAt) < Date.parse(version.known_to)) && version.valid_from <= session && (version.valid_to === null || session < version.valid_to);
  });
  if (candidates.length === 0) return null;
  candidates.sort((left, right) => Date.parse(right.known_from) - Date.parse(left.known_from) || left.source_snapshot_id.localeCompare(right.source_snapshot_id));
  if (candidates.some(candidate => Date.parse(candidate.known_from) === Date.parse(candidates[0].known_from)
    && canonicalJson(candidate) !== canonicalJson(candidates[0]))) throw new Error('LISTING_REVISION_AMBIGUOUS');
  return candidates[0];
}

export function dailyTermsAtDecision(terms: ListingDailyTerms[], listingId: string, tradeDate: string, knownAt: string): ListingDailyTerms | null {
  const candidates = terms.filter(term => {
    listingDailyTermsSchema.parse(term);
    return term.listing_id === listingId && term.trade_date === tradeDate && Date.parse(term.known_at) <= Date.parse(knownAt);
  });
  if (candidates.length === 0) return null;
  candidates.sort((left, right) => Date.parse(right.known_at) - Date.parse(left.known_at) || left.source_snapshot_id.localeCompare(right.source_snapshot_id));
  if (candidates.some(candidate => Date.parse(candidate.known_at) === Date.parse(candidates[0].known_at)
    && canonicalJson(candidate) !== canonicalJson(candidates[0]))) throw new Error('DAILY_TERMS_REVISION_AMBIGUOUS');
  return candidates[0];
}

export function assertPointInTimeUniverse(versions: ListingVersion[]): void {
  const identities = new Set<string>();
  for (const version of versions) {
    const parsed = listingVersionSchema.parse(version);
    if (parsed.known_to !== null && Date.parse(parsed.known_to) <= Date.parse(parsed.known_from)) throw new Error('LISTING_KNOWN_INTERVAL_INVALID');
    if (parsed.valid_to !== null && parsed.valid_to <= parsed.valid_from) throw new Error('LISTING_VALID_INTERVAL_INVALID');
    if (parsed.asset_type === 'CASH_ETF' && parsed.primary_isin === null) throw new Error('ETF_ISIN_REQUIRED: classification cannot be inferred from a symbol.');
    if (parsed.asset_type === 'UNKNOWN') continue; // remains visible but not live
    if (parsed.asset_type === 'CASH_EQUITY' || parsed.asset_type === 'CASH_ETF') {
      const key = `${parsed.listing_id}:${parsed.known_from}`;
      if (identities.has(key)) throw new Error(`LISTING_DUPLICATE_IDENTITY: ${key}`);
      identities.add(key);
    }
  }
}

export function createUniverseSnapshot(input: {
  policy: UniversePolicy;
  decisionAt: string;
  effectiveSession: string;
  versions: ListingVersion[];
  dailyTerms: ListingDailyTerms[];
  liquidityByListing: Record<string, { median_traded_value: number | null; trade_frequency_pct: number | null; spread_pct: number | null; price: number | null; observed_at: string; received_at: string }>;
  sessionEndTimes: string[];
  dataReleaseHash: string;
  snapshotId: string;
}): UniverseSnapshot {
  assertPointInTimeUniverse(input.versions);
  universePolicySchema.parse(input.policy);
  const decisionAtMs = Date.parse(input.decisionAt);
  if (!Number.isFinite(decisionAtMs)) throw new Error('UNIVERSE_DECISION_TIMESTAMP_INVALID');
  const sessionEnds = input.sessionEndTimes.map(value => Date.parse(value)).filter(value => Number.isFinite(value) && value <= decisionAtMs).sort((left, right) => left - right);
  const lookbackStart = sessionEnds.length >= input.policy.lookback_sessions ? sessionEnds[sessionEnds.length - input.policy.lookback_sessions] : null;
  const policyHash = universePolicyHash(input.policy);
  const masterHash = securityMasterHash(input.versions);
  const knownListingIds = [...new Set(input.versions
    .filter(version => Date.parse(version.known_from) <= Date.parse(input.decisionAt) && (version.known_to === null || Date.parse(input.decisionAt) < Date.parse(version.known_to)))
    .map(version => version.listing_id))].sort();
  const members: UniverseMember[] = knownListingIds.map(listingId => {
    const version = input.versions.find(candidate => candidate.listing_id === listingId)!;
    const reasons: string[] = [];
    const listing = listingAtDecision(input.versions.filter(candidate => candidate.listing_id === version.listing_id), input.decisionAt, input.effectiveSession);
    if (!listing) reasons.push('NOT_LISTED_AT_DECISION');
    const activeVersion = listing || version;
    if (activeVersion.asset_type === 'UNKNOWN') reasons.push('ASSET_CLASSIFICATION_UNKNOWN');
    if (!input.policy.asset_rules.allowed_asset_types.includes(activeVersion.asset_type)) reasons.push('ASSET_TYPE_NOT_ALLOWED');
    if (!input.policy.asset_rules.allowed_exchanges.includes(activeVersion.exchange)) reasons.push('EXCHANGE_NOT_ALLOWED');
    if (activeVersion.asset_type === 'SME' && !input.policy.surveillance_rules.allow_sme) reasons.push('SME_NOT_ALLOWED');
    if (activeVersion.asset_type === 'TRADE_TO_TRADE' && !input.policy.surveillance_rules.allow_trade_to_trade) reasons.push('TRADE_TO_TRADE_NOT_ALLOWED');
    const terms = dailyTermsAtDecision(input.dailyTerms, activeVersion.listing_id, input.effectiveSession, input.decisionAt);
    if (!terms) reasons.push('DAILY_TERMS_UNAVAILABLE');
    else if (terms.trading_status !== 'ACTIVE') reasons.push('TRADING_NOT_ACTIVE');
    const liquidity = input.liquidityByListing[activeVersion.listing_id];
    if (!liquidity) reasons.push('LIQUIDITY_EVIDENCE_UNAVAILABLE');
    else if (!Number.isFinite(Date.parse(liquidity.observed_at)) || !Number.isFinite(Date.parse(liquidity.received_at))
      || Date.parse(liquidity.observed_at) > Date.parse(liquidity.received_at)
      || Date.parse(liquidity.received_at) > decisionAtMs) reasons.push('LIQUIDITY_EVIDENCE_NOT_AVAILABLE_AT_DECISION');
    else if (lookbackStart === null) reasons.push('LIQUIDITY_LOOKBACK_CALENDAR_INSUFFICIENT');
    else if (Date.parse(liquidity.observed_at) < lookbackStart) reasons.push('LIQUIDITY_EVIDENCE_STALE');
    else {
      const rules = input.policy.liquidity_rules;
      if (rules.min_median_traded_value !== null && (liquidity.median_traded_value === null || liquidity.median_traded_value < rules.min_median_traded_value)) reasons.push('LIQUIDITY_VALUE_BELOW_THRESHOLD');
      if (rules.min_trade_frequency_pct !== null && (liquidity.trade_frequency_pct === null || liquidity.trade_frequency_pct < rules.min_trade_frequency_pct)) reasons.push('TRADE_FREQUENCY_BELOW_THRESHOLD');
      if (rules.max_spread_pct !== null && (liquidity.spread_pct === null || liquidity.spread_pct > rules.max_spread_pct)) reasons.push('SPREAD_ABOVE_THRESHOLD');
      if (rules.min_price !== null && (liquidity.price === null || liquidity.price < rules.min_price)) reasons.push('PRICE_BELOW_THRESHOLD');
    }
    return universeMemberSchema.parse({
      listing_id: activeVersion.listing_id,
      included: reasons.length === 0,
      exclusion_reason_codes: reasons,
      ranking_inputs: { median_traded_value: liquidity?.median_traded_value ?? null, trade_frequency_pct: liquidity?.trade_frequency_pct ?? null, spread_pct: liquidity?.spread_pct ?? null, price: liquidity?.price ?? null },
      deterministic_rank: null,
    });
  });
  const eligible = members.filter(member => member.included).sort((left, right) => {
    const leftValue = Number(left.ranking_inputs.median_traded_value ?? -1);
    const rightValue = Number(right.ranking_inputs.median_traded_value ?? -1);
    return rightValue - leftValue || left.listing_id.localeCompare(right.listing_id);
  });
  eligible.forEach((member, index) => { member.deterministic_rank = index + 1; });
  members.sort((left, right) => left.listing_id.localeCompare(right.listing_id));
  return universeSnapshotSchema.parse({
    universe_snapshot_id: input.snapshotId,
    policy_hash: policyHash,
    as_of_decision_at: input.decisionAt,
    effective_session: input.effectiveSession,
    security_master_snapshot_hash: masterHash,
    data_release_hash: input.dataReleaseHash,
    members,
  });
}
