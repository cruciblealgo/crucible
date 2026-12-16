/**
 * src/lib/portfolio/broker-instrument-resolver.ts
 *
 * Multi-Broker Instrument ID & Security Token Resolver for Indian Markets.
 * Translates canonical NSE/BSE cash equities and ETFs into broker-specific identifiers:
 * - Zerodha Kite: tradingsymbol + exchange
 * - DhanHQ: numeric securityId (exchange-specific) + exchangeSegment (e.g. 10599, NSE_EQ / 590103, BSE_EQ)
 * - Upstox Pro v2: instrumentKey (e.g. NSE_EQ|INF732E01015)
 *
 * Backed by in-memory canonical catalog + database-backed `market_instruments` lookup.
 * Fail Closed: Throws UNRESOLVED_BROKER_INSTRUMENT if the instrument cannot be verified
 * against authoritative exchange master data. Never invents synthetic tokens.
 */

import { createServiceClient } from '@/lib/supabase/service';

export interface BrokerInstrumentIdentity {
  tradingsymbol: string;
  exchange: 'NSE' | 'BSE';
  isin: string;
  kite: {
    tradingsymbol: string;
    exchange: 'NSE' | 'BSE';
  };
  dhan: {
    securityId: string;
    exchangeSegment: 'NSE_EQ' | 'BSE_EQ';
  };
  upstox: {
    instrumentKey: string;
  };
}

interface InstrumentEntry {
  isin: string;
  dhan: {
    NSE: string;
    BSE?: string;
  };
  kite_symbol?: string;
}

/**
 * High-velocity canonical registry for primary liquid Indian ETFs and Core Bluechips.
 * Verified against NSE circulars and BSE master security directories.
 */
const CANONICAL_INSTRUMENT_MAP: Record<string, InstrumentEntry> = Object.freeze({
  // ── Core Demat ETFs ──
  'NIFTYBEES':  { isin: 'INF204KB14I2', dhan: { NSE: '10599', BSE: '590103' } },
  'GOLDBEES':   { isin: 'INF204KB17I5', dhan: { NSE: '14428', BSE: '590099' } },
  'SILVERBEES': { isin: 'INF204KB18I3', dhan: { NSE: '17666', BSE: '590118' } },
  'LIQUIDBEES': { isin: 'INF732E01031', dhan: { NSE: '11006', BSE: '590096' } },
  'BANKBEES':   { isin: 'INF204KB15I9', dhan: { NSE: '11439', BSE: '590106' } },
  'JUNIORBEES': { isin: 'INF732E01049', dhan: { NSE: '10602', BSE: '590104' } },
  'MON100':     { isin: 'INF247L01AU4', dhan: { NSE: '12803', BSE: '590109' } },
  'ITBEES':     { isin: 'INF732E01114', dhan: { NSE: '19084', BSE: '590115' } },
  'AUTOBEES':   { isin: 'INF732E01122', dhan: { NSE: '15402' } },
  'PHARMABEES': { isin: 'INF732E01130', dhan: { NSE: '15403' } },

  // ── Core Bluechips ──
  'RELIANCE':   { isin: 'INE002A01018', dhan: { NSE: '2885', BSE: '500325' } },
  'TCS':        { isin: 'INE467B01029', dhan: { NSE: '11536', BSE: '532540' } },
  'HDFCBANK':   { isin: 'INE040A01034', dhan: { NSE: '1333', BSE: '500180' } },
  'INFY':       { isin: 'INE009A01021', dhan: { NSE: '1594', BSE: '500209' } },
  'ICICIBANK':  { isin: 'INE090A01021', dhan: { NSE: '4963', BSE: '532174' } },
  'ITC':        { isin: 'INE154A01025', dhan: { NSE: '1660', BSE: '500875' } },
  'LT':         { isin: 'INE018A01030', dhan: { NSE: '11483', BSE: '500510' } },
  'SBIN':       { isin: 'INE062A01020', dhan: { NSE: '3045', BSE: '500112' } },
  'BHARTIARTL': { isin: 'INE397D01024', dhan: { NSE: '10604', BSE: '532454' } },
  'TATAMOTORS': { isin: 'INE155A01022', dhan: { NSE: '3456', BSE: '500570' } },
  'KOTAKBANK':  { isin: 'INE237A01028', dhan: { NSE: '1922', BSE: '500247' } },
  'HINDUNILVR': { isin: 'INE030A01027', dhan: { NSE: '1394', BSE: '500696' } },
  'BAJFINANCE': { isin: 'INE296A01024', dhan: { NSE: '317', BSE: '500034' } },
});

// In-memory dynamic cache for high-throughput lookup with TTL
const DYNAMIC_CACHE = new Map<string, { entry: InstrumentEntry; expiresAt: number }>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

function normalizeInput(symbolInput: string, exchangeInput?: 'NSE' | 'BSE'): { cleanSymbol: string; exchange: 'NSE' | 'BSE' } {
  const trimmed = symbolInput.trim().toUpperCase();
  let cleanSymbol = trimmed;
  let inferredExchange: 'NSE' | 'BSE' | undefined;

  if (trimmed.endsWith('.NS')) {
    cleanSymbol = trimmed.slice(0, -3);
    inferredExchange = 'NSE';
  } else if (trimmed.endsWith('.BO')) {
    cleanSymbol = trimmed.slice(0, -3);
    inferredExchange = 'BSE';
  }

  let exchange: 'NSE' | 'BSE';
  if (exchangeInput !== undefined) {
    const raw = String(exchangeInput).trim().toUpperCase();
    if (raw !== 'NSE' && raw !== 'BSE') {
      throw new Error(`UNSUPPORTED_EXCHANGE: Exchange must be 'NSE' or 'BSE', received '${exchangeInput}'.`);
    }
    if (inferredExchange && inferredExchange !== raw) {
      throw new Error(`EXCHANGE_SUFFIX_MISMATCH: Symbol suffix .${inferredExchange === 'NSE' ? 'NS' : 'BO'} conflicts with requested exchange ${raw}.`);
    }
    exchange = raw as 'NSE' | 'BSE';
  } else {
    exchange = inferredExchange || 'NSE';
  }

  return { cleanSymbol, exchange };
}

/**
 * Synchronous resolution using in-memory canonical map and dynamic cache.
 */
export function resolveBrokerInstrument(
  symbolInput: string,
  exchangeInput?: 'NSE' | 'BSE'
): BrokerInstrumentIdentity {
  const { cleanSymbol, exchange } = normalizeInput(symbolInput, exchangeInput);

  // 1. Check in-memory canonical map
  let known = CANONICAL_INSTRUMENT_MAP[cleanSymbol];

  // 2. Check dynamic cache if not in canonical map
  if (!known) {
    const cached = DYNAMIC_CACHE.get(`${cleanSymbol}:${exchange}`);
    if (cached && cached.expiresAt > Date.now()) {
      known = cached.entry;
    }
  }

  if (!known) {
    // Check if input is an exact ISIN registered in the catalog
    const isinEntry = Object.entries(CANONICAL_INSTRUMENT_MAP).find(([, v]) => v.isin === cleanSymbol);
    if (isinEntry) {
      const [sym, entry] = isinEntry;
      const dhanId = entry.dhan[exchange];
      if (!dhanId) {
        throw new Error(`UNSUPPORTED_EXCHANGE_FOR_INSTRUMENT: ${sym} (${entry.isin}) is not mapped on ${exchange}.`);
      }
      const exchangeSegment = `${exchange}_EQ` as 'NSE_EQ' | 'BSE_EQ';
      return {
        tradingsymbol: sym,
        exchange,
        isin: entry.isin,
        kite: { tradingsymbol: sym, exchange },
        dhan: { securityId: dhanId, exchangeSegment },
        upstox: { instrumentKey: `${exchangeSegment}|${entry.isin}` },
      };
    }

    // Fail closed: Do not invent synthetic identifiers
    throw new Error(
      `UNRESOLVED_BROKER_INSTRUMENT: Unable to resolve authoritative broker instrument tokens for '${cleanSymbol}' on ${exchange}. Instrument must exist in verified catalog.`
    );
  }

  const dhanSecurityId = known.dhan[exchange];
  if (!dhanSecurityId) {
    throw new Error(
      `UNSUPPORTED_EXCHANGE_FOR_INSTRUMENT: Instrument '${cleanSymbol}' is not mapped on exchange '${exchange}'.`
    );
  }

  const exchangeSegment = `${exchange}_EQ` as 'NSE_EQ' | 'BSE_EQ';
  const upstoxInstrumentKey = `${exchangeSegment}|${known.isin}`;
  const kiteSymbol = known.kite_symbol || cleanSymbol;

  return {
    tradingsymbol: cleanSymbol,
    exchange,
    isin: known.isin,
    kite: {
      tradingsymbol: kiteSymbol,
      exchange,
    },
    dhan: {
      securityId: dhanSecurityId,
      exchangeSegment,
    },
    upstox: {
      instrumentKey: upstoxInstrumentKey,
    },
  };
}

/**
 * Asynchronous resolution that queries Supabase `market_instruments` if not already cached.
 * Strictly preserves fail-closed behavior on missing or unmapped assets.
 */
export async function resolveBrokerInstrumentAsync(
  symbolInput: string,
  exchangeInput?: 'NSE' | 'BSE'
): Promise<BrokerInstrumentIdentity> {
  const { cleanSymbol, exchange } = normalizeInput(symbolInput, exchangeInput);

  // 1. Try sync lookup first
  try {
    return resolveBrokerInstrument(symbolInput, exchangeInput);
  } catch (err: any) {
    // If error is about invalid exchange or suffix mismatch, re-throw immediately
    if (err.message.startsWith('UNSUPPORTED_EXCHANGE') || err.message.startsWith('EXCHANGE_SUFFIX_MISMATCH')) {
      throw err;
    }
  }

  // 2. Query market_instruments in Supabase
  try {
    const supabase = createServiceClient();
    const { data, error } = await supabase
      .from('market_instruments')
      .select('symbol, exchange, isin, kite_symbol, dhan_security_id, upstox_instrument_key, is_active')
      .eq('symbol', cleanSymbol)
      .eq('exchange', exchange)
      .eq('is_active', true)
      .maybeSingle();

    if (!error && data && data.isin && data.dhan_security_id) {
      const entry: InstrumentEntry = {
        isin: data.isin,
        dhan: {
          [exchange]: data.dhan_security_id,
        } as any,
        kite_symbol: data.kite_symbol || cleanSymbol,
      };

      DYNAMIC_CACHE.set(`${cleanSymbol}:${exchange}`, {
        entry,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });

      const exchangeSegment = `${exchange}_EQ` as 'NSE_EQ' | 'BSE_EQ';
      return {
        tradingsymbol: cleanSymbol,
        exchange,
        isin: data.isin,
        kite: {
          tradingsymbol: data.kite_symbol || cleanSymbol,
          exchange,
        },
        dhan: {
          securityId: data.dhan_security_id,
          exchangeSegment,
        },
        upstox: {
          instrumentKey: data.upstox_instrument_key || `${exchangeSegment}|${data.isin}`,
        },
      };
    }
  } catch {
    // Supabase unreachable or service key unavailable; fall through to fail closed
  }

  throw new Error(
    `UNRESOLVED_BROKER_INSTRUMENT: Unable to resolve authoritative broker instrument tokens for '${cleanSymbol}' on ${exchange}. Instrument must exist in verified catalog.`
  );
}

/** Preload symbols into in-memory cache to guarantee fast synchronous execution */
export function registerDynamicInstrument(
  symbol: string,
  exchange: 'NSE' | 'BSE',
  entry: InstrumentEntry
): void {
  DYNAMIC_CACHE.set(`${symbol.toUpperCase()}:${exchange}`, {
    entry,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}
