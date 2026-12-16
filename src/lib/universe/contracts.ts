import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { canonicalJson } from '@/lib/execution/canonical-json';
import { Decimal } from './decimal';

export const INDIA_UNIVERSE_CONTRACT = 'INDIA_UNIVERSE_V1';

export const assetTypeSchema = z.enum([
  'CASH_EQUITY', 'CASH_ETF', 'SME', 'TRADE_TO_TRADE', 'PREFERENCE_SHARE',
  'WARRANT', 'REIT_INVIT', 'DEBT', 'REFERENCE_ONLY', 'UNKNOWN',
]);
export type AssetType = z.infer<typeof assetTypeSchema>;
export const exchangeSchema = z.enum(['NSE', 'BSE']);
export type Exchange = z.infer<typeof exchangeSchema>;
export const brokerIdSchema = z.enum(['ZERODHA', 'UPSTOX', 'FYERS', 'DHAN', 'ANGELONE', 'KOTAK_NEO', 'SHOONYA', 'ICICI_DIRECT', 'GROWW']);
export type UniverseBrokerId = z.infer<typeof brokerIdSchema>;

export const timestampSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/).refine(value => Number.isFinite(Date.parse(value)), 'Unambiguous timestamp required');
export const sha256Schema = z.string().regex(/^sha256:[a-f0-9]{64}$/);
export function sha256Evidence(value: unknown): string {
  return `sha256:${createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex')}`;
}
export function deterministicUuid(value: unknown): string {
  const hex = createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex').slice(0, 32).split('');
  hex[12] = '4';
  hex[16] = ['8', '9', 'a', 'b'][Number.parseInt(hex[16], 16) % 4];
  return `${hex.slice(0, 8).join('')}-${hex.slice(8, 12).join('')}-${hex.slice(12, 16).join('')}-${hex.slice(16, 20).join('')}-${hex.slice(20).join('')}`;
}
export const uuidSchema = z.string().uuid();
const unsignedDecimalSchema = z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/);
const positiveDecimalSchema = unsignedDecimalSchema.refine(value => !/^0(?:\.0+)?$/.test(value), 'Positive decimal required');

export interface SourceEvidenceInput {
  provider: string;
  endpoint: string;
  observed_at: string;
  effective_at: string;
  received_at: string;
  raw_payload: unknown;
  parser_version: string;
  entitlement_reference: string;
}

export const sourceEvidenceSchema = z.object({
  source_snapshot_id: uuidSchema,
  provider: z.string().min(1).max(80),
  endpoint: z.string().min(1).max(1000),
  observed_at: timestampSchema,
  effective_at: timestampSchema,
  received_at: timestampSchema,
  raw_sha256: sha256Schema,
  parser_version: z.string().min(1).max(80),
  entitlement_reference: z.string().min(1).max(250),
});

export function createSourceEvidence(input: SourceEvidenceInput) {
  const source = sourceEvidenceSchema.parse({
    ...input, source_snapshot_id: randomUUID(),
    raw_sha256: `sha256:${createHash('sha256').update(canonicalJson(input.raw_payload), 'utf8').digest('hex')}`,
  });
  if (Date.parse(source.effective_at) > Date.parse(source.observed_at) || Date.parse(source.observed_at) > Date.parse(source.received_at)) throw new Error('SOURCE_TIME_ORDER_INVALID');
  return source;
}

export const listingVersionSchema = z.object({
  listing_id: uuidSchema,
  security_id: uuidSchema,
  asset_type: assetTypeSchema,
  legal_name: z.string().min(1).max(300),
  primary_isin: z.string().regex(/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/).nullable(),
  exchange: exchangeSchema,
  segment: z.string().min(1).max(80),
  series: z.string().min(1).max(30),
  tradingsymbol: z.string().min(1).max(100),
  tick_size: positiveDecimalSchema,
  board_lot: z.number().int().positive(),
  valid_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  valid_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  known_from: timestampSchema,
  known_to: timestampSchema.nullable(),
  source_snapshot_id: uuidSchema,
});
export type ListingVersion = z.infer<typeof listingVersionSchema>;

export const brokerListingMappingSchema = z.object({
  listing_id: uuidSchema,
  broker: brokerIdSchema,
  broker_instrument_token: z.string().min(1).max(100),
  broker_exchange_token: z.string().min(1).max(100),
  valid_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  valid_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  known_from: timestampSchema,
  known_to: timestampSchema.nullable(),
  source_snapshot_id: uuidSchema,
});
export type BrokerListingMapping = z.infer<typeof brokerListingMappingSchema>;

export const listingDailyTermsSchema = z.object({
  listing_id: uuidSchema,
  trade_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  symbol: z.string().min(1).max(100),
  series: z.string().min(1).max(30),
  tick_size: positiveDecimalSchema,
  board_lot: z.number().int().positive(),
  trading_status: z.enum(['ACTIVE', 'SUSPENDED', 'DELISTED', 'UNKNOWN']),
  upper_circuit: positiveDecimalSchema.nullable(),
  lower_circuit: positiveDecimalSchema.nullable(),
  known_at: timestampSchema,
  source_snapshot_id: uuidSchema,
});
export type ListingDailyTerms = z.infer<typeof listingDailyTermsSchema>;

export const corporateActionSchema = z.object({
  action_id: z.string().min(1).max(150),
  security_id: uuidSchema,
  action_type: z.enum(['SPLIT', 'BONUS', 'CONSOLIDATION', 'DIVIDEND', 'RIGHTS', 'MERGER_DEMERGER', 'SYMBOL_ISIN_CHANGE', 'SUSPENSION', 'DELISTING']),
  announced_at: timestampSchema.nullable(),
  known_at: timestampSchema,
  ex_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  record_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  effective_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  ratio_numerator: z.number().finite().nonnegative().nullable(),
  ratio_denominator: z.number().finite().positive().nullable(),
  cash_terms: z.record(z.string(), z.unknown()).nullable(),
  consideration_terms: z.record(z.string(), z.unknown()).nullable(),
  source_snapshot_id: uuidSchema,
  source_revision: z.number().int().nonnegative(),
  status: z.enum(['ANNOUNCED', 'CONFIRMED', 'APPLIED', 'UNRESOLVED']),
});
export type CorporateAction = z.infer<typeof corporateActionSchema>;

export const marketBarSchema = z.object({
  listing_id: uuidSchema,
  interval: z.enum(['1m', '5m', '15m', '1h', '1d']),
  bar_start_at: timestampSchema,
  bar_end_at: timestampSchema,
  open_raw: unsignedDecimalSchema,
  high_raw: unsignedDecimalSchema,
  low_raw: unsignedDecimalSchema,
  close_raw: unsignedDecimalSchema,
  volume: z.number().int().nonnegative(),
  vwap: unsignedDecimalSchema.nullable(),
  source_event_at: timestampSchema,
  received_at: timestampSchema,
  ingested_at: timestampSchema,
  source_revision: z.number().int().nonnegative(),
  quality_flags: z.array(z.string()).default([]),
});
export type MarketBar = z.infer<typeof marketBarSchema>;

export function validateMarketBar(bar: MarketBar): MarketBar {
  const parsed = marketBarSchema.parse(bar);
  if (Date.parse(parsed.bar_end_at) <= Date.parse(parsed.bar_start_at)) throw new Error('BAR_TIME_INVALID');
  if (Date.parse(parsed.source_event_at) > Date.parse(parsed.received_at) || Date.parse(parsed.received_at) > Date.parse(parsed.ingested_at)) throw new Error('BAR_ARRIVAL_TIME_INVALID');
  const open = new Decimal(parsed.open_raw);
  const high = new Decimal(parsed.high_raw);
  const low = new Decimal(parsed.low_raw);
  const close = new Decimal(parsed.close_raw);
  if (low.gt(open) || low.gt(close) || high.lt(open) || high.lt(close) || low.gt(high)) throw new Error('BAR_OHLC_INVALID');
  if (low.cmp('0') === 0 && parsed.volume > 0) throw new Error('BAR_ZERO_PRICE_WITH_VOLUME');
  return parsed;
}

export const quoteEventSchema = z.object({
  listing_id: uuidSchema,
  source_event_at: timestampSchema,
  received_at: timestampSchema,
  sequence: z.number().int().nonnegative().nullable(),
  last_price: positiveDecimalSchema,
  bid: unsignedDecimalSchema.nullable(),
  ask: positiveDecimalSchema.nullable(),
  bid_qty: z.number().int().nonnegative().nullable(),
  ask_qty: z.number().int().nonnegative().nullable(),
  session_volume: z.number().int().nonnegative(),
  quality_flags: z.array(z.string()).default([]),
});
export type QuoteEvent = z.infer<typeof quoteEventSchema>;

export function validateQuoteEvent(quote: QuoteEvent): QuoteEvent {
  const parsed = quoteEventSchema.parse(quote);
  if (Date.parse(parsed.source_event_at) > Date.parse(parsed.received_at)) throw new Error('QUOTE_ARRIVAL_TIME_INVALID');
  if (parsed.bid !== null && parsed.ask !== null && new Decimal(parsed.bid).gt(parsed.ask)) throw new Error('QUOTE_CROSSED_BOOK');
  return parsed;
}

export const universePolicySchema = z.object({
  policy_id: z.string().min(1).max(100),
  version: z.number().int().positive(),
  asset_rules: z.object({ allowed_asset_types: z.array(assetTypeSchema).min(1), allowed_exchanges: z.array(exchangeSchema).min(1) }),
  liquidity_rules: z.object({
    min_median_traded_value: z.number().finite().nonnegative().nullable(),
    min_trade_frequency_pct: z.number().finite().min(0).max(100).nullable(),
    max_spread_pct: z.number().finite().positive().nullable(),
    min_price: z.number().finite().positive().nullable(),
  }),
  surveillance_rules: z.object({ allow_trade_to_trade: z.boolean(), allow_sme: z.boolean(), allow_suspended: z.literal(false) }),
  lookback_sessions: z.number().int().positive().max(5000),
  rebalance_schedule: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY']),
  tie_break: z.literal('LISTING_ID_ASC'),
});
export type UniversePolicy = z.infer<typeof universePolicySchema>;

export function universePolicyHash(policy: UniversePolicy): string {
  return `sha256:${createHash('sha256').update(canonicalJson(policy), 'utf8').digest('hex')}`;
}

export const universeMemberSchema = z.object({
  listing_id: uuidSchema,
  included: z.boolean(),
  exclusion_reason_codes: z.array(z.string()),
  ranking_inputs: z.record(z.string(), z.union([z.number(), z.string(), z.boolean(), z.null()])),
  deterministic_rank: z.number().int().positive().nullable(),
});
export type UniverseMember = z.infer<typeof universeMemberSchema>;

export const universeSnapshotSchema = z.object({
  universe_snapshot_id: uuidSchema,
  policy_hash: sha256Schema,
  as_of_decision_at: timestampSchema,
  effective_session: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  security_master_snapshot_hash: sha256Schema,
  data_release_hash: sha256Schema,
  members: z.array(universeMemberSchema),
});
export type UniverseSnapshot = z.infer<typeof universeSnapshotSchema>;

export const dataReleaseSchema = z.object({
  dataset_id: uuidSchema,
  release_hash: sha256Schema,
  security_master_snapshot_hash: sha256Schema,
  corporate_action_release_hash: sha256Schema,
  calendar_version: z.string().min(1).max(80),
  coverage_start: timestampSchema,
  coverage_end: timestampSchema,
  raw_object_hashes: z.array(sha256Schema).min(1),
  normalized_object_hashes: z.array(sha256Schema).min(1),
  quality_report_uri: z.string().min(1).max(1000),
  entitlement_reference: z.string().min(1).max(250),
  created_at: timestampSchema,
});
export type DataRelease = z.infer<typeof dataReleaseSchema>;

export function createDataRelease(input: Omit<DataRelease, 'dataset_id' | 'release_hash'>): DataRelease {
  const draft = { ...input, dataset_id: randomUUID() };
  const release = dataReleaseSchema.parse({ ...draft, release_hash: `sha256:${createHash('sha256').update(canonicalJson(draft), 'utf8').digest('hex')}` });
  if (Date.parse(release.coverage_end) <= Date.parse(release.coverage_start)) throw new Error('DATA_RELEASE_COVERAGE_INVALID');
  return release;
}

export const brokerCapabilitySchema = z.object({
  broker: brokerIdSchema,
  connection: z.enum(['UNVERIFIED', 'RESEARCH', 'PILOT', 'CERTIFIED']),
  read_evidence: z.enum(['UNVERIFIED', 'RESEARCH', 'PILOT', 'CERTIFIED']),
  hosted_basket: z.enum(['UNVERIFIED', 'RESEARCH', 'PILOT', 'CERTIFIED']),
  direct_execution: z.enum(['UNVERIFIED', 'RESEARCH', 'PILOT', 'CERTIFIED']),
  reconciliation: z.enum(['UNVERIFIED', 'RESEARCH', 'PILOT', 'CERTIFIED']),
  official_contract_reference: z.string().min(1).max(1000),
  approval_reference: z.string().min(1).max(250).nullable(),
  user_directed_confirmation_required: z.literal(true),
  no_atomic_basket_claim: z.literal(true),
});
export type BrokerCapability = z.infer<typeof brokerCapabilitySchema>;

export function assertBrokerCapability(capability: BrokerCapability, operation: 'READ_EVIDENCE' | 'HOSTED_BASKET' | 'DIRECT_EXECUTION' | 'RECONCILIATION'): void {
  const parsed = brokerCapabilitySchema.parse(capability);
  const field = ({ READ_EVIDENCE: 'read_evidence', HOSTED_BASKET: 'hosted_basket', DIRECT_EXECUTION: 'direct_execution', RECONCILIATION: 'reconciliation' } as const)[operation];
  if (parsed.connection !== 'PILOT' && parsed.connection !== 'CERTIFIED') throw new Error(`BROKER_CAPABILITY_BLOCKED: ${parsed.broker} connection is ${parsed.connection}.`);
  if (parsed[field] !== 'PILOT' && parsed[field] !== 'CERTIFIED') throw new Error(`BROKER_CAPABILITY_BLOCKED: ${parsed.broker} ${operation} is ${parsed[field]}.`);
  if (!parsed.approval_reference) throw new Error(`BROKER_CAPABILITY_BLOCKED: ${parsed.broker} ${operation} has no approval evidence.`);
}
