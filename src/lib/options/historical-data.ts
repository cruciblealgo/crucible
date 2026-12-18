/**
 * Real Historical Options Data Loaders (Zero Silent Fallback)
 * ==========================================================
 * - US Options (Alpaca BYOK): GET /v1beta1/options/bars (batch up to 100 OCC symbols, paginated)
 *   (Tradier is intentionally NOT used for expired options history.)
 * - India F&O (DhanHQ v2 BYOK): POST /v2/charts/rollingoption (chunked by day into SQLite cache)
 * - India F&O (Upstox v2 BYOK): /v2/expired-instruments/expiries & /historical-candle
 *
 * ZERO SILENT FALLBACK:
 *   Default `allowModelledFallback = false` -> fails closed with
 *   `HISTORICAL_OPTIONS_DATA_MISSING` when real bars are unavailable.
 *   Only generates Black-76 / BSM bars if `allowModelledFallback: true` is passed,
 *   stamping every bar `MODELLED_IV_SURFACE`.
 */

import {
  getCachedOptionBars,
  upsertCachedOptionBars,
  type CachedOptionBar,
} from './historical-cache';
import {
  cleanUnderlyingSymbol,
  getContractMetadata,
  inferOptionsMarket,
  type OptionsMarket,
} from './contract-metadata';
import { black76, blackScholes } from '../options-payoff-calculator';

export interface HistoricalOptionsLoadRequest {
  underlying: string;
  market?: OptionsMarket;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  timeframe?: '5Min' | '15Min' | '1Hour' | '1Day';
  expiryFlag?: 'WEEK' | 'MONTH';
  provider?: 'alpaca' | 'dhan' | 'upstox';
  occSymbols?: string[];
  allowModelledFallback?: boolean;
  spotSeries?: Array<{ date: string; close: number }>;
  modelledIvPct?: number;
  credentials?: {
    alpacaKey?: string;
    alpacaSecret?: string;
    dhanClientId?: string;
    dhanAccessToken?: string;
    upstoxAccessToken?: string;
  };
  fetchImpl?: typeof globalThis.fetch;
}

export interface HistoricalOptionsLoadResult {
  ok: boolean;
  dataProvenance: 'REAL_HISTORICAL_BARS' | 'MODELLED_IV_SURFACE' | 'MIXED';
  provider: string;
  bars: CachedOptionBar[];
  error_code?: 'HISTORICAL_OPTIONS_DATA_MISSING' | 'UPSTREAM_ERROR';
  error?: string;
}

function parseOccSymbol(occ: string): { underlying: string; expiry: string; optionType: 'CE' | 'PE'; strike: number } | null {
  const m = /^([A-Z]+)(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/.exec(occ.trim().toUpperCase());
  if (!m) return null;
  return {
    underlying: m[1],
    expiry: `20${m[2]}-${m[3]}-${m[4]}`,
    optionType: m[5] === 'C' ? 'CE' : 'PE',
    strike: Number(m[6]) / 1000,
  };
}

export async function fetchAlpacaHistoricalOptionBars(options: {
  occSymbols: string[];
  startDate: string;
  endDate: string;
  timeframe: '5Min' | '15Min' | '1Hour' | '1Day';
  alpacaKey: string;
  alpacaSecret: string;
  fetchImpl?: typeof globalThis.fetch;
}): Promise<CachedOptionBar[]> {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const out: CachedOptionBar[] = [];

  for (let i = 0; i < options.occSymbols.length; i += 100) {
    const batch = options.occSymbols.slice(i, i + 100);
    let pageToken: string | undefined;

    for (let page = 0; page < 50; page += 1) {
      const url = new URL('https://data.alpaca.markets/v1beta1/options/bars');
      url.searchParams.set('symbols', batch.join(','));
      url.searchParams.set('timeframe', options.timeframe);
      url.searchParams.set('start', `${options.startDate}T00:00:00Z`);
      url.searchParams.set('end', `${options.endDate}T23:59:59Z`);
      url.searchParams.set('limit', '10000');
      if (pageToken) url.searchParams.set('page_token', pageToken);

      const res = await fetchImpl(url.toString(), {
        headers: {
          'APCA-API-KEY-ID': options.alpacaKey,
          'APCA-API-SECRET-KEY': options.alpacaSecret,
        },
        signal: AbortSignal.timeout(15000),
        cache: 'no-store',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.bars) {
        throw new Error(json?.message || `Alpaca options bars returned HTTP ${res.status}`);
      }

      for (const [occ, symBars] of Object.entries(json.bars as Record<string, any[]>)) {
        const meta = parseOccSymbol(occ);
        if (!meta || !Array.isArray(symBars)) continue;
        for (const b of symBars) {
          out.push({
            provider: 'alpaca',
            market: 'US',
            contract_symbol: occ,
            underlying: meta.underlying,
            timeframe: options.timeframe,
            timestamp: String(b.t),
            open: Number(b.o),
            high: Number(b.h),
            low: Number(b.l),
            close: Number(b.c),
            volume: Number(b.v || 0),
            strike: meta.strike,
            expiry: meta.expiry,
            option_type: meta.optionType,
            provenance: 'REAL_HISTORICAL_BARS',
          });
        }
      }

      if (!json.next_page_token || json.next_page_token === pageToken) break;
      pageToken = json.next_page_token;
    }
  }

  return out;
}

const DHAN_SECURITY_IDS: Record<string, { securityId: string; exchangeSegment: string; instrument: string }> = {
  NIFTY: { securityId: '13', exchangeSegment: 'NSE_FNO', instrument: 'OPTIDX' },
  BANKNIFTY: { securityId: '25', exchangeSegment: 'NSE_FNO', instrument: 'OPTIDX' },
  FINNIFTY: { securityId: '27', exchangeSegment: 'NSE_FNO', instrument: 'OPTIDX' },
  MIDCPNIFTY: { securityId: '442', exchangeSegment: 'NSE_FNO', instrument: 'OPTIDX' },
  SENSEX: { securityId: '51', exchangeSegment: 'BSE_FNO', instrument: 'OPTIDX' },
};

export async function fetchDhanRollingOptionsBars(options: {
  underlying: string;
  startDate: string;
  endDate: string;
  interval: '5' | '15' | '60';
  expiryFlag: 'WEEK' | 'MONTH';
  dhanClientId: string;
  dhanAccessToken: string;
  fetchImpl?: typeof globalThis.fetch;
}): Promise<CachedOptionBar[]> {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const clean = cleanUnderlyingSymbol(options.underlying);
  const cfg = DHAN_SECURITY_IDS[clean];
  if (!cfg) {
    throw new Error(`DhanHQ rollingoption supports NSE/BSE index symbols (${Object.keys(DHAN_SECURITY_IDS).join(', ')}).`);
  }

  const out: CachedOptionBar[] = [];
  for (const optType of ['CALL', 'PUT'] as const) {
    const res = await fetchImpl('https://api.dhan.co/v2/charts/rollingoption', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'access-token': options.dhanAccessToken,
        'client-id': options.dhanClientId,
      },
      body: JSON.stringify({
        exchangeSegment: cfg.exchangeSegment,
        interval: options.interval,
        securityId: cfg.securityId,
        instrument: cfg.instrument,
        expiryFlag: options.expiryFlag,
        expiryCode: 1,
        strike: 'ATM',
        drvOptionType: optType,
        requiredData: ['open', 'high', 'low', 'close', 'iv', 'oi', 'volume', 'spot', 'strike'],
        fromDate: options.startDate,
        toDate: options.endDate,
      }),
      signal: AbortSignal.timeout(15000),
      cache: 'no-store',
    });

    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.data) {
      throw new Error(json?.errorMessage || `DhanHQ rollingoption returned HTTP ${res.status}`);
    }

    const sideKey = optType === 'CALL' ? 'ce' : 'pe';
    const legData = json.data[sideKey] || json.data;
    const timestamps: number[] = Array.isArray(legData?.timestamp) ? legData.timestamp : [];
    const meta = getContractMetadata(clean, 'INDIA');
    for (let i = 0; i < timestamps.length; i += 1) {
      const strike = Number(legData.strike?.[i] ?? 0);
      const tsIso = new Date(timestamps[i] * 1000).toISOString();
      const ceOrPe = optType === 'CALL' ? 'CE' : 'PE';
      const rawExpiry = legData.expiry?.[i] ? String(legData.expiry[i]).slice(0, 10) : '';
      const resolvedExpiry =
        /^\d{4}-\d{2}-\d{2}$/.test(rawExpiry)
          ? rawExpiry
          : inferIndiaRollingCycleExpiry(tsIso.slice(0, 10), options.expiryFlag, meta.weeklyExpiryDay ?? 2);
      out.push({
        provider: 'dhan',
        market: 'INDIA',
        contract_symbol: `${clean}_ROLL_${strike}_${ceOrPe}`,
        underlying: clean,
        timeframe: `${options.interval}Min`,
        timestamp: tsIso,
        open: Number(legData.open?.[i] ?? 0),
        high: Number(legData.high?.[i] ?? 0),
        low: Number(legData.low?.[i] ?? 0),
        close: Number(legData.close?.[i] ?? 0),
        iv: legData.iv?.[i] != null ? Number(legData.iv[i]) : null,
        oi: legData.oi?.[i] != null ? Number(legData.oi[i]) : null,
        volume: legData.volume?.[i] != null ? Number(legData.volume[i]) : null,
        spot: legData.spot?.[i] != null ? Number(legData.spot[i]) : null,
        strike,
        expiry: resolvedExpiry,
        option_type: ceOrPe,
        provenance: 'REAL_HISTORICAL_BARS',
      });
    }
  }

  return out;
}

/**
 * Computes the actual weekly/monthly expiry date for a DhanHQ rollingoption bar
 * so multi-day rolling option bars group into their true expiry cycle instead of
 * collapsing into single-day intraday cycles.
 */
function inferIndiaRollingCycleExpiry(barDateIso: string, expiryFlag: 'WEEK' | 'MONTH', targetWeekday: number): string {
  const [y, m, d] = barDateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (expiryFlag === 'MONTH') {
    // Last targetWeekday (Tuesday for NSE, Thursday for BSE) of the month; if passed, next month's
    const lastOfMonth = (yr: number, mo: number) => {
      const end = new Date(Date.UTC(yr, mo + 1, 0));
      const diff = (end.getUTCDay() - targetWeekday + 7) % 7;
      end.setUTCDate(end.getUTCDate() - diff);
      return end;
    };
    let exp = lastOfMonth(y, m - 1);
    if (exp < dt) exp = lastOfMonth(y, m);
    return exp.toISOString().slice(0, 10);
  }
  const delta = (targetWeekday - dt.getUTCDay() + 7) % 7;
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

export async function fetchUpstoxExpiredOptionBars(options: {
  underlying: string;
  startDate: string;
  endDate: string;
  interval: '5minute' | '15minute' | 'day';
  upstoxAccessToken: string;
  fetchImpl?: typeof globalThis.fetch;
}): Promise<CachedOptionBar[]> {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const clean = cleanUnderlyingSymbol(options.underlying);
  const instKey = clean === 'NIFTY' ? 'NSE_INDEX|Nifty 50' : clean === 'BANKNIFTY' ? 'NSE_INDEX|Nifty Bank' : `NSE_EQ|${clean}`;
  const headers = { Authorization: `Bearer ${options.upstoxAccessToken}`, Accept: 'application/json' };

  const expRes = await fetchImpl(
    `https://api.upstox.com/v2/expired-instruments/expiries?instrument_key=${encodeURIComponent(instKey)}`,
    { headers, signal: AbortSignal.timeout(10000), cache: 'no-store' }
  );
  const expJson = await expRes.json().catch(() => null);
  if (!expRes.ok || !Array.isArray(expJson?.data)) {
    throw new Error(expJson?.errors?.[0]?.message || `Upstox expired-instruments/expiries returned HTTP ${expRes.status}`);
  }

  const targetExpiries = (expJson.data as string[])
    .filter((d) => d >= options.startDate && d <= options.endDate)
    .slice(0, 6);
  const out: CachedOptionBar[] = [];

  for (const exp of targetExpiries) {
    const conRes = await fetchImpl(
      `https://api.upstox.com/v2/expired-instruments/option/contract?instrument_key=${encodeURIComponent(instKey)}&expiry_date=${encodeURIComponent(exp)}`,
      { headers, signal: AbortSignal.timeout(10000), cache: 'no-store' }
    );
    const conJson = await conRes.json().catch(() => null);
    if (!conRes.ok || !Array.isArray(conJson?.data)) continue;

    for (const contract of conJson.data.slice(0, 10)) {
      const key = String(contract.instrument_key || '');
      if (!key) continue;
      const candleRes = await fetchImpl(
        `https://api.upstox.com/v2/expired-instruments/historical-candle/${encodeURIComponent(key)}/${options.interval}/${options.endDate}/${options.startDate}`,
        { headers, signal: AbortSignal.timeout(10000), cache: 'no-store' }
      );
      const candleJson = await candleRes.json().catch(() => null);
      const candles = candleJson?.data?.candles;
      if (!candleRes.ok || !Array.isArray(candles)) continue;

      for (const c of candles) {
        out.push({
          provider: 'upstox',
          market: 'INDIA',
          contract_symbol: String(contract.trading_symbol || key),
          underlying: clean,
          timeframe: options.interval,
          timestamp: String(c[0]),
          open: Number(c[1]),
          high: Number(c[2]),
          low: Number(c[3]),
          close: Number(c[4]),
          volume: Number(c[5] || 0),
          oi: Number(c[6] || 0),
          strike: Number(contract.strike_price || 0),
          expiry: exp,
          option_type: String(contract.instrument_type || 'CE').toUpperCase() === 'PE' ? 'PE' : 'CE',
          provenance: 'REAL_HISTORICAL_BARS',
        });
      }
    }
  }

  return out;
}

function buildExplicitModelledBars(req: HistoricalOptionsLoadRequest): CachedOptionBar[] {
  const meta = getContractMetadata(req.underlying, req.market);
  const spotSeries = req.spotSeries && req.spotSeries.length ? req.spotSeries : [];
  if (!spotSeries.length) return [];

  const iv = Math.max(0.05, (req.modelledIvPct ?? 16) / 100);
  const step = meta.strikeStep || 50;
  const bars: CachedOptionBar[] = [];

  // Group spotSeries into authentic expiry cycles (weekly = ISO week, monthly = YYYY-MM)
  // so every cycle has >= 2 timestamps and consistent contract symbols from entry to exit.
  const cycleKey = (dateStr: string): string => {
    if (req.expiryFlag === 'MONTH') return dateStr.slice(0, 7);
    const d = new Date(`${dateStr}T00:00:00Z`);
    const day = d.getUTCDay(); // 0=Sun..6=Sat
    const diffToMonday = (day + 6) % 7;
    const monday = new Date(d.getTime() - diffToMonday * 86_400_000);
    return monday.toISOString().slice(0, 10);
  };

  const cycles = new Map<string, Array<{ date: string; close: number }>>();
  for (const pt of spotSeries) {
    const key = cycleKey(pt.date);
    if (!cycles.has(key)) cycles.set(key, []);
    cycles.get(key)!.push(pt);
  }

  for (const cyclePoints of cycles.values()) {
    if (cyclePoints.length < 2) continue;
    const expiryDate = cyclePoints[cyclePoints.length - 1].date;
    const expiryMs = Date.parse(`${expiryDate}T15:30:00Z`);
    const entrySpot = cyclePoints[0].close;
    const entryAtm = Math.round(entrySpot / step) * step;

    // Wide strike ladder (-6..+6 steps around entry ATM) so Iron Condors (±5),
    // Iron Butterflies (±4), and 16-delta Strangles always find distinct strikes.
    const strikes: number[] = [];
    for (let k = -6; k <= 6; k += 1) {
      const s = entryAtm + k * step;
      if (s > 0) strikes.push(s);
    }

    for (let idx = 0; idx < cyclePoints.length; idx += 1) {
      const pt = cyclePoints[idx];
      const ts = `${pt.date}T15:00:00Z`;
      const nowMs = Date.parse(ts);
      const daysLeft = Math.max(0.25, (expiryMs - nowMs) / 86_400_000);
      const dteYears = daysLeft / 365;
      const fwd = pt.close * Math.exp(meta.riskFreeRate * dteYears);

      for (const strike of strikes) {
        for (const optType of ['CE', 'PE'] as const) {
          const typeKey = optType === 'CE' ? 'CALL' : 'PUT';
          const px =
            meta.pricingModel === 'BLACK_76'
              ? black76(fwd, strike, dteYears, iv, meta.riskFreeRate, typeKey).price
              : blackScholes(pt.close, strike, dteYears, iv, meta.riskFreeRate, typeKey).price;
          const cleanPx = Math.max(0.05, Number(px.toFixed(2)));
          bars.push({
            provider: 'modelled_iv_surface',
            market: meta.market,
            contract_symbol: `${meta.symbol}_${expiryDate}_${strike}_${optType}`,
            underlying: meta.symbol,
            timeframe: req.timeframe || '1Day',
            timestamp: ts,
            open: cleanPx,
            high: Number((cleanPx * 1.02).toFixed(2)),
            low: Math.max(0.05, Number((cleanPx * 0.98).toFixed(2))),
            close: cleanPx,
            iv: iv * 100,
            spot: pt.close,
            strike,
            expiry: expiryDate,
            option_type: optType,
            provenance: 'MODELLED_IV_SURFACE',
          });
        }
      }
    }
  }

  return bars;
}

export async function loadHistoricalOptionBars(req: HistoricalOptionsLoadRequest): Promise<HistoricalOptionsLoadResult> {
  const market = req.market || inferOptionsMarket(req.underlying);
  const clean = cleanUnderlyingSymbol(req.underlying);
  const timeframe = req.timeframe || '15Min';

  const alpacaKey = req.credentials?.alpacaKey || process.env.ALPACA_API_KEY || process.env.APCA_API_KEY_ID || '';
  const alpacaSecret = req.credentials?.alpacaSecret || process.env.ALPACA_SECRET_KEY || process.env.APCA_API_SECRET_KEY || '';
  const dhanClientId = req.credentials?.dhanClientId || process.env.DHAN_CLIENT_ID || '';
  const dhanAccessToken = req.credentials?.dhanAccessToken || process.env.DHAN_ACCESS_TOKEN || '';
  const upstoxAccessToken = req.credentials?.upstoxAccessToken || process.env.UPSTOX_ACCESS_TOKEN || '';

  const provider =
    req.provider ||
    (market === 'US'
      ? 'alpaca'
      : dhanClientId && dhanAccessToken
      ? 'dhan'
      : 'upstox');

  // 1. Check local SQLite cache first
  const cached = getCachedOptionBars({
    provider,
    market,
    underlying: clean,
    timeframe,
    startTs: `${req.startDate}T00:00:00`,
    endTs: `${req.endDate}T23:59:59`,
  });
  if (cached.length > 0) {
    return {
      ok: true,
      dataProvenance: 'REAL_HISTORICAL_BARS',
      provider,
      bars: cached,
    };
  }

  // 2. Fetch from real BYOK historical provider
  let fetched: CachedOptionBar[] = [];
  let upstreamError: string | undefined;

  try {
    if (provider === 'alpaca' && alpacaKey && alpacaSecret && req.occSymbols?.length) {
      fetched = await fetchAlpacaHistoricalOptionBars({
        occSymbols: req.occSymbols,
        startDate: req.startDate,
        endDate: req.endDate,
        timeframe,
        alpacaKey,
        alpacaSecret,
        fetchImpl: req.fetchImpl,
      });
    } else if (provider === 'dhan' && dhanClientId && dhanAccessToken) {
      const ivMap = timeframe === '5Min' ? '5' : timeframe === '1Hour' ? '60' : '15';
      fetched = await fetchDhanRollingOptionsBars({
        underlying: clean,
        startDate: req.startDate,
        endDate: req.endDate,
        interval: ivMap,
        expiryFlag: req.expiryFlag || 'WEEK',
        dhanClientId,
        dhanAccessToken,
        fetchImpl: req.fetchImpl,
      });
    } else if (provider === 'upstox' && upstoxAccessToken) {
      const ivMap = timeframe === '5Min' ? '5minute' : timeframe === '1Day' ? 'day' : '15minute';
      fetched = await fetchUpstoxExpiredOptionBars({
        underlying: clean,
        startDate: req.startDate,
        endDate: req.endDate,
        interval: ivMap,
        upstoxAccessToken,
        fetchImpl: req.fetchImpl,
      });
    }
  } catch (err: any) {
    upstreamError = err?.message || String(err);
  }

  if (fetched.length > 0) {
    upsertCachedOptionBars(fetched);
    return {
      ok: true,
      dataProvenance: 'REAL_HISTORICAL_BARS',
      provider,
      bars: fetched,
    };
  }

  // 3. Zero silent fallback: fail closed unless caller explicitly opts in
  if (!req.allowModelledFallback) {
    return {
      ok: false,
      dataProvenance: 'REAL_HISTORICAL_BARS',
      provider,
      bars: [],
      error_code: upstreamError ? 'UPSTREAM_ERROR' : 'HISTORICAL_OPTIONS_DATA_MISSING',
      error:
        upstreamError ||
        `HISTORICAL_OPTIONS_DATA_MISSING: No cached or live BYOK historical options bars available for ${clean} (${market}, ${req.startDate}..${req.endDate}). Configure BYOK ${provider.toUpperCase()} credentials or pass allowModelledFallback: true explicitly.`,
    };
  }

  const modelled = buildExplicitModelledBars(req);
  if (!modelled.length) {
    return {
      ok: false,
      dataProvenance: 'MODELLED_IV_SURFACE',
      provider: 'modelled_iv_surface',
      bars: [],
      error_code: 'HISTORICAL_OPTIONS_DATA_MISSING',
      error: `Cannot build MODELLED_IV_SURFACE without spotSeries for ${clean}.`,
    };
  }

  return {
    ok: true,
    dataProvenance: 'MODELLED_IV_SURFACE',
    provider: 'modelled_iv_surface',
    bars: modelled,
  };
}
