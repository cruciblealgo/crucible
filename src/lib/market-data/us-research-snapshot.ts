import { z } from 'zod';
import { sha256Json, type UsBar } from './snapshot';

const ProviderDividend = z.object({
  id: z.string().min(1), symbol: z.string(), ex_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), rate: z.number().finite().positive(),
  currency: z.literal('USD').optional(),
}).passthrough();

const ProviderSplit = z.object({
  id: z.string().min(1), symbol: z.string(), ex_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  old_rate: z.number().int().positive(), new_rate: z.number().int().positive(),
}).passthrough();

export function normalizeUsSplits(providerEvents: unknown[], instrumentId: string, rawResponses: unknown[]) {
  const splits = z.array(ProviderSplit).parse(providerEvents);
  const expectedSymbol = instrumentId.slice(3);
  return splits.map(event => {
    if (event.symbol !== expectedSymbol) throw new Error('CORPORATE_ACTION_IDENTITY_INVALID: provider split symbol differs from the selected instrument.');
    if (event.old_rate === event.new_rate) throw new Error('CORPORATE_ACTION_TIMELINE_INVALID: split ratio must not be one.');
    return {
      id: event.id, instrument_id: instrumentId, action_type: 'SPLIT' as const,
      ex_date: event.ex_date, ratio: event.new_rate / event.old_rate,
      split_numerator: event.new_rate, split_denominator: event.old_rate,
      source: 'ALPACA' as const, raw_response_sha256: sha256Json(rawResponses),
    };
  }).sort((a, b) => a.ex_date.localeCompare(b.ex_date) || a.id.localeCompare(b.id));
}

/** Convert provider events into the versioned execution evidence contract. */
export function normalizeUsCorporateActions(providerEvents: unknown[], instrumentId: string, rawResponses: unknown[]) {
  const dividends = z.array(ProviderDividend).parse(providerEvents);
  const expectedSymbol = instrumentId.slice(3);
  if (dividends.some(event => event.symbol !== expectedSymbol)) throw new Error('CORPORATE_ACTION_IDENTITY_INVALID: provider dividend symbol differs from the selected instrument.');
  return dividends.map(event => ({
    id: event.id, instrument_id: instrumentId, action_type: 'DIVIDEND' as const,
    ex_date: event.ex_date, cash_amount: event.rate,
    source: 'ALPACA' as const, raw_response_sha256: sha256Json(rawResponses),
  })).sort((a, b) => a.ex_date.localeCompare(b.ex_date));
}

export function unsupportedUsCorporateActions(actions: Record<string, unknown[]>): Array<{ action_type: string; reason: string; events: unknown[] }> {
  return Object.entries(actions).filter(([type, events]) => type !== 'cash_dividends' && type !== 'forward_splits' && type !== 'reverse_splits' && Array.isArray(events) && events.length > 0).map(([action_type, events]) => ({ action_type, reason: 'UNSUPPORTED_CORPORATE_ACTION_LIFECYCLE', events }));
}

export function createUsResearchSnapshot(input: {
  instrumentId: string;
  listingVenue: string;
  start: string;
  end: string;
  bars: UsBar[];
  manifest: Record<string, any>;
  corporateActions: unknown[];
  delistings?: unknown[];
  splits?: unknown[];
  unsupportedCorporateActions?: Array<{ action_type: string; reason: string; events: unknown[] }>;
  corporateActionRetrieval?: { start: string; end: string; eventCount: number; rawResponses: unknown[] };
}) {
  const corporateActions = z.array(z.unknown()).parse(input.corporateActions);
  const delistings = z.array(z.unknown()).parse(input.delistings || []);
  const splits = z.array(z.unknown()).parse(input.splits || []);
  return {
    schema_version: '1.0.0',
    snapshot_id: String(input.manifest.bars_sha256).slice(7, 23),
    instrument_id: input.instrumentId,
    listing_venue: input.listingVenue,
    feed: 'ALPACA_SIP_HISTORICAL' as const,
    timeframe: '1Day' as const,
    adjustment: 'raw' as const,
    start: input.start,
    end: input.end,
    bar_count: input.bars.length,
    first_bar: input.bars[0]?.timestamp,
    last_bar: input.bars[input.bars.length - 1]?.timestamp,
    bars_sha256: input.manifest.bars_sha256,
    raw_response_sha256: input.manifest.raw_response_sha256,
    entitlement: input.manifest.entitlement,
    corporate_actions: corporateActions,
    corporate_actions_sha256: sha256Json(corporateActions),
    delistings,
    splits,
    splits_sha256: sha256Json(splits),
    supported_lifecycle_policy: 'USD_CASH_DIVIDENDS_AND_SIMPLE_FORWARD_SPLITS_ONLY',
    delisting_evidence_status: 'NOT_PROVIDED_BY_CORPORATE_ACTIONS_ENDPOINT',
    corporate_action_scope: 'ALPACA_ALL_TYPES_DATA_QUALITY_ALL_PROCESS_DATE_LOOKAHEAD_THEN_EFFECTIVE_WINDOW',
    corporate_action_retrieval: input.corporateActionRetrieval ? {
      start: input.corporateActionRetrieval.start, end: input.corporateActionRetrieval.end,
      event_count: input.corporateActionRetrieval.eventCount,
      raw_responses_sha256: sha256Json(input.corporateActionRetrieval.rawResponses),
    } : null,
    lifecycle_completeness: 'SURVIVORSHIP_BIAS_PRESENT_ACTIVE_INSTRUMENTS_ONLY',
    survivorship_free: false,
    disclaimer: 'Notice: Snapshot contains surviving active instruments as of ingestion date. Historical constituents that delisted prior to ingestion are excluded.',
    unsupported_corporate_actions: input.unsupportedCorporateActions || [],
    delistings_sha256: sha256Json(delistings),
    bars: input.bars,
  };
}
