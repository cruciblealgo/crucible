import { z } from 'zod';
import { Decimal, decimalSchema } from './decimal';
import { readProviderJson, type ProviderResponseEvidence } from './evidence-http';
import { parseKiteCsv } from '@/lib/portfolio/kite-instrument-master';

const historySchema = z.object({
  open: z.array(z.number().finite().positive()),
  high: z.array(z.number().finite().positive()),
  low: z.array(z.number().finite().positive()),
  close: z.array(z.number().finite().positive()),
  volume: z.array(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)),
  timestamp: z.array(z.number().int().nonnegative()),
}).passthrough();

export function normalizeDhanDailyHistory(value: unknown) {
  const parsed = historySchema.parse(value);
  const count = parsed.timestamp.length;
  if (new Set(parsed.timestamp).size !== count || [parsed.open, parsed.high, parsed.low, parsed.close, parsed.volume].some(values => values.length !== count)) throw new Error('DHAN_HISTORY_ARRAY_LENGTH_INVALID');
  return parsed.timestamp.map((timestamp, index) => {
    const bar = { timestamp: new Date(timestamp * 1000).toISOString(), open: decimalSchema.parse(String(parsed.open[index])), high: decimalSchema.parse(String(parsed.high[index])), low: decimalSchema.parse(String(parsed.low[index])), close: decimalSchema.parse(String(parsed.close[index])), volume: parsed.volume[index] };
    if (new Decimal(bar.low).gt(bar.open) || new Decimal(bar.low).gt(bar.close) || new Decimal(bar.high).lt(bar.open) || new Decimal(bar.high).lt(bar.close) || new Decimal(bar.low).gt(bar.high)) throw new Error('DHAN_CANDLE_OHLC_INVALID');
    return bar;
  });
}

export async function fetchDhanDailyHistory(input: { securityId: string; exchangeSegment: 'NSE_EQ' | 'BSE_EQ'; instrument: 'EQUITY' | 'ETF'; fromDate: string; toDate: string; clientId: string; accessToken: string }): Promise<ProviderResponseEvidence> {
  if (!/^\d+$/.test(input.securityId)) throw new Error('DHAN_SECURITY_ID_REQUIRED');
  if (!input.clientId || !input.accessToken) throw new Error('DHAN_AUTHORIZATION_REQUIRED: Dhan daily history requires an authorized read credential.');
  const response = await readProviderJson({
    url: 'https://api.dhan.co/v2/charts/historical', method: 'POST',
    headers: { 'access-token': input.accessToken, 'client-id': input.clientId },
    body: { securityId: input.securityId, exchangeSegment: input.exchangeSegment, instrument: input.instrument, expiryCode: 0, oi: false, fromDate: input.fromDate, toDate: input.toDate },
    maxBytes: 60_000_000,
  });
  normalizeDhanDailyHistory(response.body);
  return response;
}

export interface DhanCashInstrument {
  security_id: string;
  isin: string | null;
  instrument: string;
  symbol_name: string;
  display_name: string;
  instrument_type: string;
  series: string;
  lot_size: number;
  tick_size: string;
  exchange: 'NSE' | 'BSE';
}

export function parseDhanCashInstruments(text: string, exchange: 'NSE' | 'BSE'): DhanCashInstrument[] {
  const [header, ...rows] = parseKiteCsv(text.replace(/^﻿/, ''));
  if (!header?.includes('SECURITY_ID') || !header.includes('SYMBOL_NAME') || !header.includes('INSTRUMENT') || !header.includes('TICK_SIZE')) throw new Error('DHAN_INSTRUMENT_SCHEMA_CHANGED');
  const records = rows.map(values => {
    if (values.length !== header.length) throw new Error('DHAN_INSTRUMENT_ROW_INVALID');
    const record = Object.fromEntries(header.map((key, index) => [key, values[index]]));
    if (record.EXCH_ID !== exchange || record.SEGMENT !== 'E' || !/^\d+$/.test(record.SECURITY_ID || '')) return null;
    const tick = Number(record.TICK_SIZE);
    const lot = Number(record.LOT_SIZE);
    if (!Number.isFinite(tick) || tick <= 0 || !Number.isSafeInteger(lot) || lot < 1) throw new Error(`DHAN_INSTRUMENT_TERMS_INVALID: ${record.SYMBOL_NAME}`);
    return { security_id: record.SECURITY_ID, isin: record.ISIN && record.ISIN !== 'NA' ? record.ISIN : null, instrument: record.INSTRUMENT, symbol_name: record.SYMBOL_NAME, display_name: record.DISPLAY_NAME, instrument_type: record.INSTRUMENT_TYPE, series: record.SERIES, lot_size: lot, tick_size: decimalSchema.parse(String(tick)), exchange };
  }).filter((record): record is DhanCashInstrument => record !== null);
  if (new Set(records.map(record => record.security_id)).size !== records.length) throw new Error('DHAN_DUPLICATE_SECURITY_ID');
  return records;
}

export async function fetchDhanInstrumentMaster(): Promise<{ body: string; sha256: string; url: string; receivedAt: string }> {
  const url = 'https://images.dhan.co/api-data/api-scrip-master-detailed.csv';
  let response: Response;
  try { response = await fetch(url, { headers: { Accept: 'text/csv' }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(45_000) }); }
  catch (error) { throw new Error(`DHAN_INSTRUMENT_FETCH_FAILED: ${error instanceof Error ? error.message : String(error)}`); }
  if (!response.ok) throw new Error(`DHAN_INSTRUMENT_FETCH_FAILED: HTTP ${response.status}`);
  const body = await response.text();
  if (body.length > 80_000_000) throw new Error('DHAN_INSTRUMENT_RESPONSE_TOO_LARGE');
  const { createHash } = await import('node:crypto');
  return { body, sha256: `sha256:${createHash('sha256').update(body, 'utf8').digest('hex')}`, url, receivedAt: new Date().toISOString() };
}
