import { z } from 'zod';
import { createHash } from 'node:crypto';
import { timestampSchema, type QuoteEvent } from './contracts';
import { Decimal } from './decimal';
import { nseMcpClient, type NseStockQuote } from '@/lib/mcp/nse-mcp-client';

function nseTimestamp(value: string | undefined, receivedAt: string): { timestamp: string; stale: boolean } {
  if (!value) return { timestamp: receivedAt, stale: true };
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) throw new Error('NSE_SOURCE_TIMESTAMP_INVALID');
  const iso = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6] || '00'}+05:30`;
  timestampSchema.parse(iso);
  return { timestamp: iso, stale: false };
}

/** NSE's public MCP supplies no bid/ask/depth or event sequence. Those fields
 * stay absent, so quote execution requiring depth/sequence remains blocked. */
export function normalizeNseQuoteObservation(quote: NseStockQuote, listingId: string, receivedAt: string): { quote: QuoteEvent; source_timestamp: string; source_stale: boolean; raw_sha256: string } {
  if (quote.source !== 'NSE_OFFICIAL_MCP') throw new Error('NSE_PROVIDER_IDENTITY_INVALID');
  const source = nseTimestamp(quote.latestTimestamp, receivedAt);
  if (!quote.lastTradedPrice || quote.lastTradedPrice <= 0) throw new Error('NSE_QUOTE_PRICE_INVALID');
  return {
    quote: {
      listing_id: listingId, source_event_at: source.timestamp, received_at: receivedAt,
      sequence: null, last_price: new Decimal(String(quote.lastTradedPrice)).toString(),
      bid: null, ask: null, bid_qty: null, ask_qty: null,
      session_volume: Number.isSafeInteger(quote.volume) && quote.volume >= 0 ? quote.volume : (() => { throw new Error('NSE_QUOTE_VOLUME_INVALID'); })(),
      quality_flags: source.stale ? ['NSE_SOURCE_STALE_OR_TIMESTAMP_UNAVAILABLE', 'QUOTE_DEPTH_UNAVAILABLE', 'QUOTE_SEQUENCE_UNAVAILABLE'] : ['QUOTE_DEPTH_UNAVAILABLE', 'QUOTE_SEQUENCE_UNAVAILABLE'],
    },
    source_timestamp: source.timestamp, source_stale: source.stale,
    raw_sha256: `sha256:${createHash('sha256').update(JSON.stringify(quote), 'utf8').digest('hex')}`,
  };
}

export async function fetchNseQuoteEvidence(symbol: string, listingId: string): Promise<{ observation: ReturnType<typeof normalizeNseQuoteObservation>; raw: NseStockQuote; receivedAt: string }> {
  const receivedAt = new Date().toISOString();
  const quote = await nseMcpClient.getStockQuote(symbol);
  if (!quote) throw new Error('NSE_QUOTE_UNAVAILABLE: no NSE observation was returned; no fallback is used.');
  return { observation: normalizeNseQuoteObservation(quote, listingId, receivedAt), raw: quote, receivedAt };
}

export const nseObservationSchema = z.object({
  listing_id: z.string().uuid(), source_event_at: timestampSchema, received_at: timestampSchema,
  sequence: z.null(), last_price: z.string(), bid: z.null(), ask: z.null(), bid_qty: z.null(), ask_qty: z.null(),
  session_volume: z.number().int().nonnegative(), quality_flags: z.array(z.string()),
});
