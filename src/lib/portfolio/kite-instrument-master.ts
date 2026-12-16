import { createHash } from 'node:crypto';

export interface KiteCashInstrument {
  instrument_token: string;
  exchange_token: string;
  tradingsymbol: string;
  name: string;
  tick_size: number;
  lot_size: number;
  instrument_type: 'EQ';
  segment: string;
  exchange: 'NSE' | 'BSE';
}

export interface KiteInstrumentMasterSnapshot {
  exchange: 'NSE' | 'BSE';
  source_url: string;
  fetched_at: string;
  content_hash: string;
  instruments: KiteCashInstrument[];
}

const requiredColumns = ['instrument_token', 'exchange_token', 'tradingsymbol', 'name', 'last_price', 'expiry', 'strike', 'tick_size', 'lot_size', 'instrument_type', 'segment', 'exchange'];

export function parseKiteCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field.length === 0) quoted = true;
    else if (char === ',') { row.push(field); field = ''; }
    else if (char === '\n') {
      row.push(field.replace(/\r$/, '')); field = '';
      if (row.some(value => value.length > 0)) rows.push(row);
      row = [];
    } else field += char;
  }
  if (quoted) throw new Error('KITE_CSV_INVALID: unterminated quoted field.');
  row.push(field.replace(/\r$/, ''));
  if (row.some(value => value.length > 0)) rows.push(row);
  return rows;
}

export function parseKiteInstrumentMaster(text: string, exchange: 'NSE' | 'BSE', fetchedAt: string, sourceUrl = `https://api.kite.trade/instruments/${exchange}`): KiteInstrumentMasterSnapshot {
  if (text.length > 50_000_000) throw new Error('KITE_INSTRUMENT_RESPONSE_TOO_LARGE');
  const [header, ...rows] = parseKiteCsv(text.replace(/^﻿/, ''));
  if (!header || JSON.stringify(header) !== JSON.stringify(requiredColumns)) throw new Error('KITE_INSTRUMENT_SCHEMA_CHANGED: the official CSV columns differ from the reviewed contract.');
  const instruments = rows.map((values, index) => {
    if (values.length !== requiredColumns.length) throw new Error(`KITE_CSV_INVALID: row ${index + 2} has the wrong number of fields.`);
    const record = Object.fromEntries(requiredColumns.map((column, position) => [column, values[position]]));
    if (record.exchange !== exchange || record.instrument_type !== 'EQ' || record.segment === 'INDICES') return null;
    const tickSize = Number(record.tick_size);
    const lotSize = Number(record.lot_size);
    if (!record.tradingsymbol || !/^\d+$/.test(record.instrument_token) || !/^\d+$/.test(record.exchange_token) || !Number.isFinite(tickSize) || tickSize <= 0 || !Number.isSafeInteger(lotSize) || lotSize < 1) throw new Error(`KITE_INSTRUMENT_INVALID: ${record.tradingsymbol || `row ${index + 2}`} has invalid identity/tick/lot metadata.`);
    return {
      instrument_token: record.instrument_token,
      exchange_token: record.exchange_token,
      tradingsymbol: record.tradingsymbol,
      name: record.name,
      tick_size: tickSize,
      lot_size: lotSize,
      instrument_type: 'EQ' as const,
      segment: record.segment,
      exchange,
    };
  }).filter((instrument): instrument is KiteCashInstrument => instrument !== null)
    .sort((left, right) => left.tradingsymbol.localeCompare(right.tradingsymbol));
  const identities = new Set(instruments.map(instrument => instrument.tradingsymbol));
  if (identities.size !== instruments.length) throw new Error('KITE_INSTRUMENT_DUPLICATE_IDENTITY');
  return { exchange, source_url: sourceUrl, fetched_at: fetchedAt, content_hash: `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`, instruments };
}

export async function fetchKiteInstrumentMaster(exchange: 'NSE' | 'BSE'): Promise<KiteInstrumentMasterSnapshot> {
  const sourceUrl = `https://api.kite.trade/instruments/${exchange}`;
  let response: Response;
  try {
    response = await fetch(sourceUrl, { method: 'GET', headers: { Accept: 'text/csv', 'X-Kite-Version': '3' }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20_000) });
  } catch { throw new Error('KITE_INSTRUMENT_FETCH_FAILED: the official instrument master could not be read.'); }
  if (!response.ok) throw new Error(`KITE_INSTRUMENT_FETCH_FAILED: official feed returned HTTP ${response.status}.`);
  const text = await response.text();
  return parseKiteInstrumentMaster(text, exchange, new Date().toISOString(), sourceUrl);
}

export function validateKitePriceAndQuantity(instrument: KiteCashInstrument, price: number, quantity: number): void {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity % instrument.lot_size !== 0) throw new Error(`KITE_LOT_SIZE_INVALID: ${instrument.tradingsymbol} requires whole units in multiples of ${instrument.lot_size}.`);
  if (!Number.isFinite(price) || price <= 0) throw new Error('KITE_LIMIT_PRICE_INVALID');
  const ticks = price / instrument.tick_size;
  if (Math.abs(ticks - Math.round(ticks)) > 1e-7) throw new Error(`KITE_TICK_SIZE_INVALID: ${instrument.tradingsymbol} uses tick size ${instrument.tick_size}; ${price} is not a valid LIMIT price.`);
}

export function findKiteCashInstrument(snapshot: KiteInstrumentMasterSnapshot, symbol: string): KiteCashInstrument {
  const instrument = snapshot.instruments.find(candidate => candidate.tradingsymbol === symbol);
  if (!instrument) throw new Error(`KITE_INSTRUMENT_NOT_CASH_TRADABLE: ${snapshot.exchange}:${symbol} was not found as EQ in the current official instrument master.`);
  return instrument;
}
