import { z } from 'zod';
import { sha256Evidence, sha256Schema, timestampSchema, uuidSchema } from './contracts';
import { decimalSchema, Decimal } from './decimal';

const sessionDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const price = decimalSchema.refine(value => new Decimal(value).gt('0'), 'Price must be positive');
const nonNegative = decimalSchema.refine(value => new Decimal(value).gte('0'), 'Value cannot be negative');

export const researchSessionSchema = z.object({
  session_date: sessionDate,
  decision_at: timestampSchema,
  execution_bar_start_at: timestampSchema,
  execution_bar_end_at: timestampSchema,
  execution_received_at: timestampSchema,
}).strict();
export type ResearchSession = z.infer<typeof researchSessionSchema>;

export const researchDailyBarSchema = z.object({
  listing_id: uuidSchema,
  trade_date: sessionDate,
  open: price,
  high: price,
  low: price,
  close: price,
  volume: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  source_event_at: timestampSchema,
  received_at: timestampSchema,
  source_revision: z.number().int().nonnegative(),
  quality_flags: z.array(z.string()).default([]),
}).strict();
export type ResearchDailyBar = z.infer<typeof researchDailyBarSchema>;

export const researchCorporateActionSchema = z.object({
  action_id: z.string().min(1),
  security_id: uuidSchema,
  action_type: z.enum(['SPLIT', 'BONUS', 'CONSOLIDATION', 'DIVIDEND']),
  known_at: timestampSchema,
  ex_date: sessionDate.nullable(),
  effective_date: sessionDate.nullable(),
  ratio_numerator: nonNegative.nullable(),
  ratio_denominator: price.nullable(),
  cash_per_share: nonNegative.nullable(),
  source_revision: z.number().int().nonnegative(),
  status: z.enum(['CONFIRMED', 'APPLIED']),
}).strict();
export type ResearchCorporateAction = z.infer<typeof researchCorporateActionSchema>;

export const researchReleaseSchema = z.object({
  schema_version: z.literal('INDIA_PORTFOLIO_RESEARCH_RELEASE_V1'),
  dataset_id: uuidSchema,
  release_hash: sha256Schema,
  provider: z.string().min(1),
  entitlement_reference: z.string().min(1),
  source_evidence_hashes: z.array(z.string()),
  normalized_evidence_hash: sha256Schema,
  security_master_hash: sha256Schema,
  corporate_action_hash: sha256Schema,
  corporate_action_coverage: z.enum(['COMPLETE_FOR_RELEASE_WINDOW', 'NOT_LICENSED']),
  calendar_version: z.string().min(1),
  quality_report_uri: z.string().min(1),
  created_at: timestampSchema,
  listings: z.array(z.object({
    listing_id: uuidSchema,
    security_id: uuidSchema,
    exchange: z.enum(['NSE', 'BSE']),
    tradingsymbol: z.string().min(1),
    asset_type: z.enum(['CASH_EQUITY', 'CASH_ETF']),
    tick_size: price,
    board_lot: z.number().int().positive(),
  }).strict()).min(1),
  sessions: z.array(researchSessionSchema).min(3),
  terms: z.array(z.object({
    listing_id: uuidSchema,
    trade_date: sessionDate,
    tick_size: price,
    board_lot: z.number().int().positive(),
    trading_status: z.enum(['ACTIVE', 'SUSPENDED', 'DELISTED', 'UNKNOWN']),
    known_at: timestampSchema,
  }).strict()),
  bars: z.array(researchDailyBarSchema).min(1),
  corporate_actions: z.array(researchCorporateActionSchema),
  liquidity: z.array(z.object({
    listing_id: uuidSchema,
    trade_date: sessionDate,
    median_traded_value: nonNegative,
    observed_at: timestampSchema,
    received_at: timestampSchema,
  }).strict()),
  fee_schedule: z.object({
    schedule_id: z.string().min(1),
    version: z.string().min(1),
    effective_from: timestampSchema,
    effective_to: timestampSchema.nullable(),
    proportional_rate: nonNegative,
    per_fill_fee: nonNegative,
    rounding_mode: z.literal('HALF_UP'),
    currency_minor_unit_scale: z.literal(2),
    source_evidence_hash: sha256Schema,
  }).strict(),
}).strict();
export type ResearchRelease = z.infer<typeof researchReleaseSchema>;

export interface ResearchReleasePayload extends Omit<ResearchRelease, 'release_hash' | 'security_master_hash' | 'corporate_action_hash' | 'normalized_evidence_hash'> {}

// Error constants
const RESEARCH_RELEASE_ZERO_COST_FORBIDDEN = 'RELEASE_INELIGIBLE: UNVERIFIED_ZERO_COST_NOT_FOR_PRODUCTION is forbidden in production';
const RESEARCH_RELEASE_UNLICENSED = 'RELEASE_INELIGIBLE: NOT_LICENSED corporate actions forbidden in production';
const RESEARCH_RELEASE_EMPTY = 'RELEASE_INELIGIBLE: at least one listing, session and bar are required for research release';
const RESEARCH_RELEASE_HASH_INVALID = 'RELEASE_INELIGIBLE: source_evidence_hashes must contain valid sha256 hashes';

export function assertResearchReleaseEligibility(release: ResearchReleasePayload | ResearchRelease, isProduction: boolean = false): void {
  // Check source evidence hashes - must be non-empty array of valid sha256 hashes
  if (!release.source_evidence_hashes || release.source_evidence_hashes.length === 0) {
    throw new Error('RELEASE_INELIGIBLE');
  }

  // Validate each hash is in the correct format
  for (const hash of release.source_evidence_hashes) {
    if (!/^sha256:[a-f0-9]{64}$/.test(hash)) {
      throw new Error(RESEARCH_RELEASE_HASH_INVALID);
    }
  }

  if (!isProduction) return;
  
  // Production mode validations
  if (release.fee_schedule.schedule_id === 'UNVERIFIED_ZERO_COST_NOT_FOR_PRODUCTION') {
    throw new Error(RESEARCH_RELEASE_ZERO_COST_FORBIDDEN);
  }
  

  
  if (release.sessions.length < 2) {
    throw new Error('RELEASE_INELIGIBLE: at least 2 sessions are required');
  }

  if (release.listings.length < 1) {
    throw new Error('RELEASE_INELIGIBLE: at least 1 listing is required');
  }
}

export function finalizeResearchRelease(input: ResearchReleasePayload): ResearchRelease {
  const listings = [...input.listings].sort((a, b) => a.listing_id.localeCompare(b.listing_id));
  const sessions = [...input.sessions].sort((a, b) => a.session_date.localeCompare(b.session_date));
  const bars = [...input.bars].sort((a, b) => a.listing_id.localeCompare(b.listing_id) || a.trade_date.localeCompare(b.trade_date) || a.source_revision - b.source_revision);
  const corporateActions = [...input.corporate_actions].sort((a, b) => a.action_id.localeCompare(b.action_id) || a.source_revision - b.source_revision);
  const payload = { ...input, listings, sessions, bars, corporate_actions: corporateActions };
  return researchReleaseSchema.parse({
    ...payload,
    security_master_hash: sha256Evidence(payload.listings),
    corporate_action_hash: sha256Evidence(payload.corporate_actions),
    normalized_evidence_hash: sha256Evidence({ terms: payload.terms, bars: payload.bars, liquidity: payload.liquidity, sessions: payload.sessions }),
    release_hash: sha256Evidence(payload),
  });
}

export interface ReleaseCoverageIssue {
  listing_id: string;
  trade_date: string;
  code: string;
}

export interface PreparedResearchRelease {
  release: ResearchRelease;
  sessions: ResearchSession[];
  warmup: ResearchSession;
  coverage: {
    expected: number;
    covered: number;
    issues: ReleaseCoverageIssue[];
    complete: boolean;
  };
  termsByKey: Map<string, ResearchRelease['terms'][number]>;
  barsByKey: Map<string, ResearchDailyBar>;
  liquidityByKey: Map<string, ResearchRelease['liquidity'][number]>;
  actionsById: Map<string, ResearchCorporateAction[]>;
}

function key(listingId: string, tradeDate: string): string { return `${listingId}:${tradeDate}`; }

export function prepareResearchRelease(value: unknown, startDate?: string, endDate?: string, warmupDate?: string): PreparedResearchRelease {
  const release = researchReleaseSchema.parse(value);
  
  // Check eligibility in production environments
  if (process.env.NODE_ENV === 'production' || process.env.INDIA_RESEARCH_RELEASE_STORE === 'supabase') {
    assertResearchReleaseEligibility(release, true);
  }
  if (release.corporate_action_coverage !== 'COMPLETE_FOR_RELEASE_WINDOW') throw new Error('CORPORATE_ACTION_COVERAGE_REQUIRED: a licensed complete release window is required for portfolio research.');
  const listingIds = new Set(release.listings.map(listing => listing.listing_id));
  if (listingIds.size !== release.listings.length) throw new Error('DUPLICATE_RELEASE_LISTING');
  for (const session of release.sessions) {
    if (Date.parse(session.execution_bar_start_at) >= Date.parse(session.execution_bar_end_at)
      || Date.parse(session.execution_bar_end_at) > Date.parse(session.execution_received_at)) throw new Error('RESEARCH_SESSION_TIME_INVALID');
  }
  for (let index = 1; index < release.sessions.length; index += 1) {
    if (Date.parse(release.sessions[index].decision_at) < Date.parse(release.sessions[index - 1].execution_received_at)) throw new Error('RESEARCH_DECISION_BEFORE_PREVIOUS_RECEIPT');
    if (release.sessions[index].session_date <= release.sessions[index - 1].session_date) throw new Error('RESEARCH_SESSION_ORDER_INVALID');
  }
  const sessions = release.sessions.filter(session => (!startDate || session.session_date >= startDate) && (!endDate || session.session_date <= endDate));
  if (sessions.length < 2) throw new Error('RESEARCH_PERIOD_NOT_COVERED: at least a decision and next execution session are required.');
  const warmup = warmupDate ? release.sessions.find(session => session.session_date === warmupDate) : null;
  if (!warmup) throw new Error('RESEARCH_WARMUP_REQUIRED: select the completed session before the decision session.');
  if (Date.parse(warmup.execution_bar_end_at) > Date.parse(sessions[0].decision_at)) throw new Error('RESEARCH_WARMUP_NOT_COMPLETE_AT_DECISION');
  const issues: ReleaseCoverageIssue[] = [];
  const termsByKey = new Map<string, ResearchRelease['terms'][number]>();
  const barsByKey = new Map<string, ResearchDailyBar>();
  const liquidityByKey = new Map<string, ResearchRelease['liquidity'][number]>();
  for (const terms of release.terms) {
    if (!listingIds.has(terms.listing_id)) throw new Error('TERMS_LISTING_MISMATCH');
    if (Date.parse(terms.known_at) > Date.parse(release.created_at)) throw new Error('TERMS_FUTURE_EVIDENCE');
    const k = key(terms.listing_id, terms.trade_date);
    if (termsByKey.has(k)) throw new Error('DUPLICATE_DAILY_TERMS');
    termsByKey.set(k, terms);
  }
  for (const bar of release.bars) {
    if (!listingIds.has(bar.listing_id)) throw new Error('BAR_LISTING_MISMATCH');
    const k = key(bar.listing_id, bar.trade_date);
    if (barsByKey.has(k)) throw new Error('DUPLICATE_DAILY_BAR');
    if (new Decimal(bar.low).gt(bar.open) || new Decimal(bar.low).gt(bar.close) || new Decimal(bar.high).lt(bar.open) || new Decimal(bar.high).lt(bar.close) || new Decimal(bar.low).gt(bar.high)) throw new Error('BAR_OHLC_INVALID');
    if (Date.parse(bar.source_event_at) > Date.parse(bar.received_at)) throw new Error('BAR_ARRIVAL_TIME_INVALID');
    barsByKey.set(k, bar);
  }
  for (const liquidity of release.liquidity) {
    const k = key(liquidity.listing_id, liquidity.trade_date);
    if (liquidityByKey.has(k)) throw new Error('DUPLICATE_LIQUIDITY_EVIDENCE');
    if (Date.parse(liquidity.observed_at) > Date.parse(liquidity.received_at)) throw new Error('LIQUIDITY_ARRIVAL_TIME_INVALID');
    liquidityByKey.set(k, liquidity);
  }
  for (const listing of release.listings) {
    for (const [index, session] of sessions.entries()) {
      const evidenceSession = index === 0 ? warmup : sessions[index - 1];
      const evidenceDate = evidenceSession.session_date;
      const k = key(listing.listing_id, evidenceDate);
      const terms = termsByKey.get(k);
      if (!terms) issues.push({ listing_id: listing.listing_id, trade_date: evidenceDate, code: 'TERMS_UNAVAILABLE' });
      else if (terms.trading_status !== 'ACTIVE') issues.push({ listing_id: listing.listing_id, trade_date: evidenceDate, code: `TRADING_${terms.trading_status}` });
      else if (Date.parse(terms.known_at) > Date.parse(session.decision_at)) issues.push({ listing_id: listing.listing_id, trade_date: evidenceDate, code: 'TERMS_NOT_KNOWN_AT_DECISION' });
      const bar = barsByKey.get(k);
      if (!bar) issues.push({ listing_id: listing.listing_id, trade_date: evidenceDate, code: 'BAR_UNAVAILABLE' });
      else if (bar.quality_flags.length > 0) issues.push({ listing_id: listing.listing_id, trade_date: evidenceDate, code: 'BAR_QUALITY_BLOCKED' });
      else if (Date.parse(bar.received_at) > Date.parse(session.decision_at)) issues.push({ listing_id: listing.listing_id, trade_date: evidenceDate, code: 'BAR_FUTURE_EVIDENCE' });
      const liquidity = liquidityByKey.get(k);
      if (!liquidity) issues.push({ listing_id: listing.listing_id, trade_date: evidenceDate, code: 'LIQUIDITY_UNAVAILABLE' });
      else if (Date.parse(liquidity.received_at) > Date.parse(session.decision_at)) issues.push({ listing_id: listing.listing_id, trade_date: evidenceDate, code: 'LIQUIDITY_FUTURE_EVIDENCE' });
    }
    for (const session of sessions) {
      const k = key(listing.listing_id, session.session_date);
      if (!barsByKey.has(k)) issues.push({ listing_id: listing.listing_id, trade_date: session.session_date, code: 'BAR_UNAVAILABLE' });
      else if (Date.parse(barsByKey.get(k)!.received_at) > Date.parse(session.execution_received_at)) issues.push({ listing_id: listing.listing_id, trade_date: session.session_date, code: 'BAR_FUTURE_EVIDENCE' });
    }
  }
  const actionsById = new Map<string, ResearchCorporateAction[]>();
  for (const action of release.corporate_actions) {
    const current = actionsById.get(action.action_id) || [];
    current.push(action);
    actionsById.set(action.action_id, current);
  }
  return {
    release, sessions, warmup, termsByKey, barsByKey, liquidityByKey, actionsById,
    coverage: { expected: release.listings.length * sessions.length, covered: release.listings.length * sessions.length - new Set(issues.map(issue => `${issue.listing_id}:${issue.trade_date}:${issue.code}`)).size, issues, complete: issues.length === 0 },
  };
}
