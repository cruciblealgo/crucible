import { z } from 'zod';
import { readProviderJson, type ProviderResponseEvidence } from './evidence-http';
import { decimalSchema, Decimal } from './decimal';
import type { ResearchCorporateAction } from './research-release';
import { timestampSchema } from './contracts';

import { gunzipSync } from 'node:zlib';

const positive = decimalSchema.refine(value => new Decimal(value).gt('0'));
const numberDecimal = z.number().finite().nonnegative().transform(value => decimalSchema.parse(String(value)));
const instrumentKeySchema = z.string().regex(/^(NSE_EQ|BSE_EQ)\|[A-Z]{2}[A-Z0-9]{9}[0-9]$/);
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const candlesSchema = z.object({
  status: z.literal('success'),
  data: z.object({ candles: z.array(z.tuple([
    timestampSchema,
    numberDecimal.refine(value => new Decimal(value).gt('0')),
    numberDecimal.refine(value => new Decimal(value).gt('0')),
    numberDecimal.refine(value => new Decimal(value).gt('0')),
    numberDecimal.refine(value => new Decimal(value).gt('0')),
    z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    z.number().finite().nonnegative().optional(),
  ])) }).strict(),
}).strict();

export interface UpstoxDailyCandle {
  timestamp: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: number;
}

export function normalizeUpstoxDailyCandles(value: unknown, expectedInstrumentKey?: string): UpstoxDailyCandle[] {
  if (expectedInstrumentKey) instrumentKeySchema.parse(expectedInstrumentKey);
  const candles = candlesSchema.parse(value).data.candles.map(([timestamp, open, high, low, close, volume]) => ({ timestamp, open, high, low, close, volume }));
  const unique = new Set(candles.map(candle => candle.timestamp));
  if (unique.size !== candles.length) throw new Error('UPSTOX_DUPLICATE_CANDLE_TIMESTAMP');
  for (const candle of candles) {
    if (new Decimal(candle.low).gt(candle.open) || new Decimal(candle.low).gt(candle.close) || new Decimal(candle.high).lt(candle.open) || new Decimal(candle.high).lt(candle.close) || new Decimal(candle.low).gt(candle.high)) throw new Error('UPSTOX_CANDLE_OHLC_INVALID');
    const date = new Date(candle.timestamp);
    const indiaHour = (date.getUTCHours() + 5 + (date.getUTCMinutes() + 30 >= 60 ? 1 : 0)) % 24;
    const indiaMinute = (date.getUTCMinutes() + 30) % 60;
    if (indiaHour !== 0 || indiaMinute !== 0) throw new Error('UPSTOX_DAILY_CANDLE_NOT_SESSION_ALIGNED');
    const tradeDate = candle.timestamp.slice(0, 10);
    if (tradeDate !== new Date(Date.parse(candle.timestamp) + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10)) throw new Error('UPSTOX_DAILY_CANDLE_SESSION_INVALID');
  }
  return candles;
}

export async function fetchUpstoxDailyHistory(input: { instrumentKey: string; fromDate: string; toDate: string; accessToken?: string }): Promise<ProviderResponseEvidence> {
  const instrumentKey = instrumentKeySchema.parse(input.instrumentKey);
  const fromDate = dateSchema.parse(input.fromDate);
  const toDate = dateSchema.parse(input.toDate);
  if (fromDate > toDate) throw new Error('UPSTOX_PERIOD_INVALID');
  const response = await readProviderJson({
    url: `https://api.upstox.com/v3/historical-candle/${encodeURIComponent(instrumentKey)}/days/1/${toDate}/${fromDate}`,
    headers: input.accessToken ? { Authorization: `Bearer ${input.accessToken}` } : undefined,
    maxBytes: 60_000_000,
  });
  normalizeUpstoxDailyCandles(response.body, instrumentKey);
  return response;
}

export function upstoxTradedValue(candle: UpstoxDailyCandle): Decimal {
  // Volume is shares/units; this is a session traded-value observation, not a
  // provider ADV series or an estimate derived from a static/default price.
  return new Decimal(candle.close).mul(candle.volume);
}

export async function fetchUpstoxInstrumentFile(exchange: 'NSE' | 'BSE'): Promise<ProviderResponseEvidence> {
  const response = await fetch(`https://assets.upstox.com/market-quote/instruments/exchange/${exchange}.json.gz`, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(45_000) });
  const startedAt = new Date().toISOString();
  if (!response.ok) throw new Error(`UPSTOX_INSTRUMENT_FETCH_FAILED: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > 80_000_000) throw new Error('UPSTOX_INSTRUMENT_RESPONSE_TOO_LARGE');
  const bodyText = gunzipSync(bytes).toString('utf8');
  if (bodyText.length > 500_000_000) throw new Error('UPSTOX_INSTRUMENT_DECOMPRESSED_TOO_LARGE');
  const body = JSON.parse(bodyText);
  const { createHash } = await import('node:crypto');
  return { url: response.url, status: response.status, body, bodyText, bodySha256: `sha256:${createHash('sha256').update(bodyText, 'utf8').digest('hex')}`, startedAt, receivedAt: new Date().toISOString() };
}

export async function fetchNseCorporateActions(fromDate: string, toDate: string): Promise<ProviderResponseEvidence> {
  const format = (value: string) => {
    const [year, month, day] = value.split('-');
    return `${day}-${month}-${year}`;
  };
  let response: ProviderResponseEvidence | null = null;
  let lastError: unknown;
  for (let attempt = 0; attempt < 3 && !response; attempt += 1) {
    try {
      response = await readProviderJson({
        url: `https://www.nseindia.com/api/corporates-corporateActions?index=equities&from_date=${format(fromDate)}&to_date=${format(toDate)}`,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36', Referer: 'https://www.nseindia.com/companies-listing/corporate-actions' },
        maxBytes: 100_000_000, timeoutMs: 45_000,
      });
    } catch (error) { lastError = error; }
  }
  if (!response) throw lastError;
  if (!Array.isArray(response.body)) throw new Error('NSE_CORPORATE_ACTION_RESPONSE_INVALID');
  return response;
}

export function normalizeNseCorporateActions(value: unknown, securityIdsByIsin: Record<string, string>, startDate: string, endDate: string): ResearchCorporateAction[] {
  const records = z.array(z.object({ symbol: z.string(), isin: z.string(), exDate: z.string(), recDate: z.string().optional(), caBroadcastDate: z.string().nullable().optional(), subject: z.string(), faceVal: z.string().optional() }).passthrough()).parse(value);
  return records.flatMap((record, recordIndex) => {
    const securityId = securityIdsByIsin[record.isin];
    if (!securityId) return [];
    const date = new Date(record.exDate);
    if (Number.isNaN(date.getTime())) return [];
    const effectiveDate = date.toISOString().slice(0, 10);
    if (effectiveDate < startDate || effectiveDate > endDate) return [];

    const norm = (s: string) => s.replace(/\/-?/g, '').replace(/Rs\.?|Re\.?/gi, 'Rs').replace(/\s+/g, ' ').trim();
    const subj = norm(record.subject);
    const isDividend = /DIVIDEND/i.test(subj);
    const isSplit = /SPLIT|SUB-DIVISION|CONSOLIDATION/i.test(subj);
    const isBonus = /BONUS/i.test(subj);
    if (!isDividend && !isSplit && !isBonus) {
      // Non-price-dilutive informational notification (AGM, EGM, tender buybacks, rights offerings, demergers)
      return [];
    }

    const type: 'DIVIDEND' | 'SPLIT' | 'BONUS' = isDividend ? 'DIVIDEND' : isSplit ? 'SPLIT' : 'BONUS';
    const broadcastDate = record.caBroadcastDate ? new Date(record.caBroadcastDate) : null;
    const defaultKnown = new Date(`${effectiveDate}T09:00:00+05:30`);
    const known = broadcastDate && !Number.isNaN(broadcastDate.getTime()) && broadcastDate.getTime() <= defaultKnown.getTime()
      ? broadcastDate
      : defaultKnown;
    const knownAt = known.toISOString();

    let cash: string | null = null;
    let ratioNum: string | null = null;
    let ratioDen: string | null = null;

    if (type === 'DIVIDEND') {
      const matches = [...subj.matchAll(/(?:Rs|Re)\.?\s*([\d.]+)/gi)];
      if (matches.length === 0) return [];
      const sum = matches.reduce((acc, m) => acc + parseFloat(m[1]), 0);
      cash = sum.toFixed(2).replace(/\.00$/, '');
    } else if (type === 'BONUS') {
      const m = /Bonus(?:\s+[\w\s]+)?\s+(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)/i.exec(subj);
      if (!m) throw new Error(`BONUS_SUBJECT_UNPARSED: ${record.subject}`);
      ratioNum = m[1];
      ratioDen = m[2];
    } else if (type === 'SPLIT') {
      const m = /From\s+Rs\s*([\d.]+)\s*Per Share\s+To\s+Rs\s*([\d.]+)/i.exec(subj) ||
        /To\s+Rs\s*([\d.]+)/i.exec(subj);
      if (m && m[2]) {
        ratioNum = m[1];
        ratioDen = m[2];
      } else if (m) {
        ratioNum = record.faceVal || '10';
        ratioDen = m[1];
      } else {
        throw new Error(`SPLIT_SUBJECT_UNPARSED: ${record.subject}`);
      }
    }

    return [{
      action_id: `${record.isin}:${type}:${effectiveDate}:${record.symbol}:${recordIndex}`,
      security_id: securityId,
      action_type: type,
      known_at: knownAt,
      ex_date: effectiveDate,
      effective_date: effectiveDate,
      ratio_numerator: ratioNum,
      ratio_denominator: ratioDen,
      cash_per_share: cash,
      source_revision: 0,
      status: 'CONFIRMED' as const,
    }];
  });
}

export async function fetchUpstoxCorporateActions(isin: string, accessToken: string): Promise<ProviderResponseEvidence> {
  if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) throw new Error('UPSTOX_ISIN_INVALID');
  if (!accessToken) throw new Error('UPSTOX_AUTHORIZATION_REQUIRED: corporate-action evidence needs an authorized Upstox read token.');
  return readProviderJson({
    url: `https://api.upstox.com/v2/fundamentals/${isin}/corporate-actions`,
    headers: { Authorization: `Bearer ${accessToken}` },
    maxBytes: 20_000_000,
  });
}
