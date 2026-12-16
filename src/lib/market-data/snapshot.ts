import { createHash } from 'node:crypto';
import { z } from 'zod';
import { canonicalJson } from '@/lib/execution/canonical-json';

export const UsBarSchema = z.object({
  timestamp: z.string().datetime({ offset: true }),
  open: z.number().finite().positive(),
  high: z.number().finite().positive(),
  low: z.number().finite().positive(),
  close: z.number().finite().positive(),
  volume: z.number().finite().nonnegative(),
  tradeCount: z.number().int().nonnegative().optional(),
  vwap: z.number().finite().positive().optional(),
});
export type UsBar = z.infer<typeof UsBarSchema>;

export function normalizeAlpacaBar(raw: Record<string, unknown>): UsBar {
  return UsBarSchema.parse({
    timestamp: raw.t,
    open: raw.o,
    high: raw.h,
    low: raw.l,
    close: raw.c,
    volume: raw.v,
    tradeCount: raw.n,
    vwap: raw.vw,
  });
}

export function validateBars(bars: UsBar[], options: { adjustment: 'raw' | 'split' | 'dividend' | 'spin-off' | 'all' }): UsBar[] {
  const parsed = z.array(UsBarSchema).parse(bars);
  let previous = -Infinity;
  for (const bar of parsed) {
    const timestamp = Date.parse(bar.timestamp);
    if (!Number.isFinite(timestamp) || timestamp <= previous) throw new Error('DATA_INVALID: bar timestamps must be strictly increasing.');
    if (bar.high < Math.max(bar.open, bar.close, bar.low) || bar.low > Math.min(bar.open, bar.close, bar.high)) throw new Error('DATA_INVALID: OHLC bounds are inconsistent.');
    previous = timestamp;
  }
  if (!['raw', 'split', 'dividend', 'spin-off', 'all'].includes(options.adjustment)) throw new Error('DATA_INVALID: unsupported adjustment mode.');
  return parsed;
}

export function sha256Json(value: unknown): string {
  return `sha256:${createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex')}`;
}

export function createSnapshotManifest(input: {
  instrumentId: string;
  listingVenue: string;
  feed: 'ALPACA_IEX' | 'ALPACA_SIP_HISTORICAL';
  timeframe: '1Day';
  start: string;
  end: string;
  adjustment: 'raw' | 'split' | 'dividend' | 'spin-off' | 'all';
  bars: UsBar[];
  rawResponses: unknown[];
  entitlement: { status: 'INTERNAL_APPROVED' | 'BYOK_APPROVED' | string; reference: string };
}) {
  const bars = validateBars(input.bars, { adjustment: input.adjustment });
  if (bars.length === 0) throw new Error('DATA_INVALID: an empty result cannot become a research snapshot.');
  if (input.entitlement.status !== 'INTERNAL_APPROVED' && input.entitlement.status !== 'BYOK_APPROVED') throw new Error('DATA_ENTITLEMENT_REQUIRED: snapshot creation is disabled until provider rights or BYOK entitlement are approved.');
  return {
    schema_version: '1.0.0',
    instrument_id: input.instrumentId,
    listing_venue: input.listingVenue,
    provider: 'ALPACA',
    feed: input.feed,
    coverage: input.feed === 'ALPACA_IEX' ? 'SINGLE_VENUE_IEX' : 'CONSOLIDATED_US_HISTORICAL',
    consolidated_tape: false,
    timeframe: input.timeframe,
    start: input.start,
    end: input.end,
    adjustment: input.adjustment,
    completed_bars_only: true,
    bar_count: bars.length,
    first_bar: bars[0].timestamp,
    last_bar: bars[bars.length - 1].timestamp,
    bars_sha256: sha256Json(bars),
    raw_response_sha256: sha256Json(input.rawResponses),
    entitlement: input.entitlement,
    limitations: [
      input.feed === 'ALPACA_IEX'
        ? 'IEX is one exchange, not consolidated US market data, NBBO, or official listing-venue auction evidence.'
        : 'Historical consolidated data is not real-time entitlement. Basic SIP history excludes the latest 15 minutes and does not establish display or redistribution rights.',
      'Provider terms, correction behavior, storage, and multi-user rights must be reviewed before production use.',
      'This snapshot does not grant paper/live execution or redistribution rights.',
    ],
  };
}
