/**
 * US Live Universe & Alpaca Snapshot Enrichment
 * ==============================================
 * Powers ETFCatalog & /api/portfolio/live-universe when market=US.
 * - Uses synced US instrument registry (fallback to US_RESEARCH_INSTRUMENTS).
 * - Fetches live quotes from Alpaca Market Data v2 /stocks/snapshots (20s TTL cache).
 * - Enriches with decoupled 18h fundamentals cache (never blocks quotes).
 * - Fail-closed: missing quotes return ltp: null and quoteSource: 'UNAVAILABLE'.
 */

import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { US_RESEARCH_INSTRUMENTS, type UsInstrument } from '@/lib/market-data/us-instruments';
import { searchSyncedUsInstruments } from '@/lib/market-data/us-registry-store';
import { loadVerifiedUsSnapshot } from '@/lib/execution/us-data-readiness';
import {
  getInstrumentFundamentals,
  type InstrumentFundamentals,
} from '@/lib/portfolio/fundamentals-cache';

export type UsUniverseIndex = 'SP500' | 'NASDAQ100' | 'USETFS' | 'ALL';

export interface UsLiveUniverseInstrument {
  id: string;
  symbol: string;
  name: string;
  type: 'EQ' | 'ETF';
  instrumentType: 'EQ' | 'ETF';
  exchange: string;
  sector: string | null;
  ltp: number | null;
  lastClose: number | null;
  changePct: number | null;
  volume: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  peRatio: number | null;
  pbRatio: number | null;
  dividendYieldPct: number | null;
  expenseRatioPct: number | null;
  beta: number | null;
  quoteSource: 'ALPACA_SNAPSHOT' | 'VERIFIED_US_SNAPSHOT' | 'UNAVAILABLE';
  updatedAt: string | null;
  fundamentalsSource: 'YAHOO_FINANCE' | 'UNAVAILABLE';
  fundamentalsAsOf: string | null;
}

export interface UsLiveUniverseResponse {
  success: true;
  market: 'US';
  index: UsUniverseIndex;
  query: string;
  total: number;
  count: number;
  universeSource: 'ALPACA_US_REGISTRY';
  fetchedAt: string;
  instruments: UsLiveUniverseInstrument[];
}

const SP500_CORE = new Set([
  'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'BRK.B', 'LLY', 'AVGO', 'JPM',
  'TSLA', 'WMT', 'V', 'UNH', 'XOM', 'MA', 'PG', 'COST', 'JNJ', 'HD',
  'ORCL', 'ABBV', 'BAC', 'KO', 'MRK', 'NFLX', 'CVX', 'CRM', 'AMD', 'PEP',
  'ADBE', 'TMO', 'LIN', 'ACN', 'MCD', 'CSCO', 'WFC', 'ABT', 'DHR', 'INTU',
  'PLD', 'AMT', 'O', 'SPY', 'VOO', 'IVV',
]);

const NASDAQ100_CORE = new Set([
  'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'AVGO', 'TSLA', 'COST', 'NFLX',
  'AMD', 'ADBE', 'PEP', 'CSCO', 'INTU', 'TMUS', 'QCOM', 'TXN', 'AMAT', 'ISRG',
  'BKNG', 'HON', 'AMGN', 'VRTX', 'SBUX', 'PANW', 'MU', 'LRCX', 'ADI', 'KLAC',
  'QQQ',
]);

interface CachedQuote {
  ltp: number | null;
  lastClose: number | null;
  changePct: number | null;
  volume: number | null;
  quoteSource: 'ALPACA_SNAPSHOT' | 'VERIFIED_US_SNAPSHOT' | 'UNAVAILABLE';
  updatedAt: string | null;
  expiresAt: number;
}

const QUOTE_CACHE_TTL_MS = 20 * 1000;
const usQuoteCache = new Map<string, CachedQuote>();

function getAlpacaCredentials(): { key: string; secret: string } | null {
  const key = process.env.ALPACA_MARKET_DATA_KEY_ID || process.env.APCA_API_KEY_ID;
  const secret = process.env.ALPACA_MARKET_DATA_SECRET || process.env.APCA_API_SECRET_KEY;
  if (!key || !secret) return null;
  return { key, secret };
}

async function fetchVerifiedSnapshotFallback(
  instrument: UsInstrument
): Promise<Omit<CachedQuote, 'expiresAt'> | null> {
  const root = path.resolve(
    process.env.US_DATA_SNAPSHOT_DIR || 'data/us-snapshots',
    instrument.instrumentId.replace(':', '-')
  );
  try {
    const ids = (await readdir(root, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((id) => /^[a-f0-9]{16}$/.test(id))
      .sort()
      .reverse();
    for (const id of ids.slice(0, 3)) {
      try {
        const snapshot = await loadVerifiedUsSnapshot(id, instrument.instrumentId);
        const bars = snapshot.bars || [];
        if (bars.length > 0) {
          const last = bars[bars.length - 1];
          const prev = bars.length > 1 ? bars[bars.length - 2] : null;
          const ltp = Number.isFinite(last.close) && last.close > 0 ? +last.close.toFixed(2) : null;
          const lastClose =
            prev && Number.isFinite(prev.close) && prev.close > 0 ? +prev.close.toFixed(2) : ltp;
          const changePct =
            ltp !== null && lastClose !== null && lastClose > 0
              ? +(((ltp - lastClose) / lastClose) * 100).toFixed(2)
              : null;
          return {
            ltp,
            lastClose,
            changePct,
            volume: Number.isFinite(last.volume) ? last.volume : null,
            quoteSource: 'VERIFIED_US_SNAPSHOT',
            updatedAt: last.timestamp || null,
          };
        }
      } catch {
        // Try next snapshot
      }
    }
  } catch {
    // No local snapshots directory
  }
  return null;
}

async function fetchAlpacaBatchSnapshots(
  instruments: UsInstrument[]
): Promise<Map<string, Omit<CachedQuote, 'expiresAt'>>> {
  const result = new Map<string, Omit<CachedQuote, 'expiresAt'>>();
  const now = Date.now();
  const missing: UsInstrument[] = [];

  for (const inst of instruments) {
    const cached = usQuoteCache.get(inst.symbol);
    if (cached && cached.expiresAt > now) {
      result.set(inst.symbol, {
        ltp: cached.ltp,
        lastClose: cached.lastClose,
        changePct: cached.changePct,
        volume: cached.volume,
        quoteSource: cached.quoteSource,
        updatedAt: cached.updatedAt,
      });
    } else {
      missing.push(inst);
    }
  }

  if (missing.length === 0) return result;

  const creds = getAlpacaCredentials();
  if (creds) {
    try {
      const url = new URL('https://data.alpaca.markets/v2/stocks/snapshots');
      url.searchParams.set('symbols', missing.map((m) => m.symbol).join(','));
      url.searchParams.set('feed', 'iex');
      const res = await fetch(url, {
        headers: {
          'APCA-API-KEY-ID': creds.key,
          'APCA-API-SECRET-KEY': creds.secret,
        },
        signal: AbortSignal.timeout(4000),
        cache: 'no-store',
      });

      if (res.ok) {
        const body = (await res.json()) as Record<
          string,
          {
            latestTrade?: { p?: number; t?: string };
            dailyBar?: { c?: number; v?: number; t?: string };
            prevDailyBar?: { c?: number };
          }
        >;

        for (const inst of missing) {
          const snap = body?.[inst.symbol];
          const rawLtp = snap?.latestTrade?.p ?? snap?.dailyBar?.c ?? null;
          const rawPrev = snap?.prevDailyBar?.c ?? null;
          const ltp =
            typeof rawLtp === 'number' && Number.isFinite(rawLtp) && rawLtp > 0
              ? +rawLtp.toFixed(2)
              : null;
          const lastClose =
            typeof rawPrev === 'number' && Number.isFinite(rawPrev) && rawPrev > 0
              ? +rawPrev.toFixed(2)
              : null;
          const changePct =
            ltp !== null && lastClose !== null && lastClose > 0
              ? +(((ltp - lastClose) / lastClose) * 100).toFixed(2)
              : null;
          const volume =
            typeof snap?.dailyBar?.v === 'number' && Number.isFinite(snap.dailyBar.v)
              ? snap.dailyBar.v
              : null;
          const updatedAt = snap?.latestTrade?.t || snap?.dailyBar?.t || new Date().toISOString();

          const quote: Omit<CachedQuote, 'expiresAt'> =
            ltp !== null || lastClose !== null
              ? {
                  ltp,
                  lastClose,
                  changePct,
                  volume,
                  quoteSource: 'ALPACA_SNAPSHOT',
                  updatedAt,
                }
              : {
                  ltp: null,
                  lastClose: null,
                  changePct: null,
                  volume: null,
                  quoteSource: 'UNAVAILABLE',
                  updatedAt: null,
                };

          usQuoteCache.set(inst.symbol, { ...quote, expiresAt: Date.now() + QUOTE_CACHE_TTL_MS });
          result.set(inst.symbol, quote);
        }
        return result;
      }
    } catch {
      // Fall through to verified snapshot check or UNAVAILABLE
    }
  }

  // Fallback to verified local US snapshots if Alpaca API is unconfigured or unreachable
  await Promise.all(
    missing.map(async (inst) => {
      const snap = await fetchVerifiedSnapshotFallback(inst);
      const quote: Omit<CachedQuote, 'expiresAt'> = snap || {
        ltp: null,
        lastClose: null,
        changePct: null,
        volume: null,
        quoteSource: 'UNAVAILABLE',
        updatedAt: null,
      };
      usQuoteCache.set(inst.symbol, { ...quote, expiresAt: Date.now() + QUOTE_CACHE_TTL_MS });
      result.set(inst.symbol, quote);
    })
  );

  return result;
}

function getAllUsPool(): UsInstrument[] {
  const synced = searchSyncedUsInstruments('', 500);
  if (synced.length > 0) return synced;
  return [...US_RESEARCH_INSTRUMENTS];
}

export async function queryUsLiveUniverse(params: {
  index?: UsUniverseIndex;
  q?: string;
  limit?: number;
  offset?: number;
  symbols?: string[];
}): Promise<UsLiveUniverseResponse> {
  const index: UsUniverseIndex = params.index || 'SP500';
  const query = (params.q || '').trim().toUpperCase();
  const limit = Math.max(1, Math.min(100, params.limit ?? 25));
  const offset = Math.max(0, Math.floor(params.offset ?? 0));

  const allPool = getAllUsPool();
  const bySymbol = new Map(allPool.map((item) => [item.symbol.toUpperCase(), item]));

  let filtered: UsInstrument[];
  if (params.symbols && params.symbols.length > 0) {
    filtered = params.symbols
      .map((s) => s.trim().toUpperCase().replace(/^(US:|NASDAQ:|NYSE:)/i, ''))
      .map((sym) => bySymbol.get(sym))
      .filter((item): item is UsInstrument => Boolean(item));
  } else {
    let pool = allPool;
    if (index === 'SP500') {
      pool = allPool.filter((m) => SP500_CORE.has(m.symbol));
    } else if (index === 'NASDAQ100') {
      pool = allPool.filter((m) => NASDAQ100_CORE.has(m.symbol));
    } else if (index === 'USETFS') {
      pool = allPool.filter((m) => m.securityType === 'ETF');
    }

    if (query) {
      filtered = pool.filter(
        (m) =>
          m.symbol.toUpperCase().includes(query) ||
          String(m.name || '').toUpperCase().includes(query)
      );
    } else {
      filtered = pool;
    }
  }

  const page = filtered.slice(offset, offset + limit);

  // Run live quotes and decoupled slow fundamentals concurrently
  const [quotesMap, fundamentalsList] = await Promise.all([
    fetchAlpacaBatchSnapshots(page),
    Promise.all(page.map((m) => getInstrumentFundamentals(m.symbol, 'US'))),
  ]);

  const fundBySym = new Map<string, InstrumentFundamentals>(
    fundamentalsList.map((f) => [f.symbol, f])
  );

  const instruments: UsLiveUniverseInstrument[] = page.map((item) => {
    const q = quotesMap.get(item.symbol);
    const f = fundBySym.get(item.symbol);
    const type: 'EQ' | 'ETF' = item.securityType === 'ETF' ? 'ETF' : 'EQ';
    return {
      id: item.instrumentId || item.symbol,
      symbol: item.symbol,
      name: item.name || item.symbol,
      type,
      instrumentType: type,
      exchange: item.listingVenue || 'NASDAQ',
      sector: f?.sector ?? item.fundClassification ?? null,
      ltp: q?.ltp ?? null,
      lastClose: q?.lastClose ?? null,
      changePct: q?.changePct ?? null,
      volume: q?.volume ?? null,
      fiftyTwoWeekHigh: f?.fiftyTwoWeekHigh ?? null,
      fiftyTwoWeekLow: f?.fiftyTwoWeekLow ?? null,
      peRatio: f?.peRatio ?? null,
      pbRatio: f?.pbRatio ?? null,
      dividendYieldPct: f?.dividendYieldPct ?? null,
      expenseRatioPct: f?.expenseRatioPct ?? null,
      beta: f?.beta ?? null,
      quoteSource: q?.quoteSource ?? 'UNAVAILABLE',
      updatedAt: q?.updatedAt ?? null,
      fundamentalsSource: f?.fundamentalsSource ?? 'UNAVAILABLE',
      fundamentalsAsOf: f?.fundamentalsAsOf ?? null,
    };
  });

  return {
    success: true,
    market: 'US',
    index,
    query: params.q || '',
    total: filtered.length,
    count: instruments.length,
    universeSource: 'ALPACA_US_REGISTRY',
    fetchedAt: new Date().toISOString(),
    instruments,
  };
}
