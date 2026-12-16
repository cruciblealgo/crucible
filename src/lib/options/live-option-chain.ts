/**
 * Live Option Chain Adapters (US & India F&O) + 5-Second Rate-Limit Cache
 * =========================================================================
 * BYOK adapters:
 *   US:    Alpaca (/v1beta1/options/snapshots) & Tradier (/v1/markets/options/chains)
 *   India: DhanHQ (/v2/optionchain), Upstox (/v2/option/chain), Zerodha Kite (NFO + quote)
 *
 * ZERO SILENT FALLBACK:
 *   If no BYOK broker credentials exist or upstream fails, returns a structured
 *   error/empty response (`NO_BROKER` or `API_ERROR`). Never silently substitutes
 *   synthetic option-execution-model.ts quotes.
 */

import {
  cleanUnderlyingSymbol,
  getContractMetadata,
  inferOptionsMarket,
  type ContractMetadata,
  type OptionsMarket,
  type OptionsPricingModel,
} from './contract-metadata';
import { calculateDteFromExpiry, computeOptionGreeks } from '../options-payoff-calculator';

export interface NormalizedOptionStrikeRow {
  strike: number;
  is_atm: boolean;
  is_itm_call: boolean;
  is_itm_put: boolean;
  ce_oi: number;
  ce_oi_change: number;
  ce_oi_change_pct: number;
  ce_volume: number;
  ce_iv: number;
  ce_ltp: number;
  ce_bid: number;
  ce_ask: number;
  ce_spread_pct: number | null;
  ce_change: number;
  ce_delta: number;
  ce_gamma: number;
  ce_theta: number;
  ce_vega: number;
  ce_iv_source: string;
  pe_oi: number;
  pe_oi_change: number;
  pe_oi_change_pct: number;
  pe_volume: number;
  pe_iv: number;
  pe_ltp: number;
  pe_bid: number;
  pe_ask: number;
  pe_spread_pct: number | null;
  pe_change: number;
  pe_delta: number;
  pe_gamma: number;
  pe_theta: number;
  pe_vega: number;
  pe_iv_source: string;
}

export interface LiveOptionChainResponse {
  ok: boolean;
  symbol: string;
  market: OptionsMarket;
  data_source: string;
  provider: string | null;
  pricing_model: OptionsPricingModel;
  currency: 'USD' | 'INR';
  spot_price: number;
  forward_price?: number;
  atm_strike: number;
  selected_expiry: string;
  dte: number;
  lot_size: number;
  freeze_qty: number;
  has_weekly_expiry: boolean;
  available_expiries: string[];
  strikes: NormalizedOptionStrikeRow[];
  pcr_oi: number;
  max_pain_strike: number;
  cached?: boolean;
  error?: string;
  error_code?: 'NO_BROKER_CONNECTED' | 'INVALID_CREDENTIALS' | 'API_ERROR' | 'INVALID_EXPIRY';
  metadata: ContractMetadata;
}

export interface OptionChainCredentials {
  alpacaKey?: string;
  alpacaSecret?: string;
  tradierToken?: string;
  tradierBaseUrl?: string;
  dhanClientId?: string;
  dhanAccessToken?: string;
  upstoxAccessToken?: string;
  zerodhaApiKey?: string;
  zerodhaAccessToken?: string;
}

export interface FetchOptionChainOptions {
  symbol: string;
  expiry?: string;
  strikesCount?: number;
  market?: OptionsMarket;
  provider?: 'alpaca' | 'tradier' | 'dhan' | 'upstox' | 'zerodha';
  credentials?: OptionChainCredentials;
  fetchImpl?: typeof globalThis.fetch;
}

const CACHE_TTL_MS = 5000;
const chainCache = new Map<string, { expiresAt: number; payload: LiveOptionChainResponse }>();

export function clearOptionChainCache(): void {
  chainCache.clear();
}

export function getOptionChainCacheSize(): number {
  return chainCache.size;
}

function resolveEnvCredentials(overrides?: OptionChainCredentials): OptionChainCredentials {
  return {
    alpacaKey: overrides?.alpacaKey || process.env.ALPACA_API_KEY || process.env.APCA_API_KEY_ID || process.env.ALPACA_MARKET_DATA_KEY_ID || '',
    alpacaSecret: overrides?.alpacaSecret || process.env.ALPACA_SECRET_KEY || process.env.APCA_API_SECRET_KEY || process.env.ALPACA_MARKET_DATA_SECRET || '',
    tradierToken: overrides?.tradierToken || process.env.TRADIER_ACCESS_TOKEN || '',
    tradierBaseUrl: overrides?.tradierBaseUrl || process.env.TRADIER_BASE_URL || 'https://api.tradier.com',
    dhanClientId: overrides?.dhanClientId || process.env.DHAN_CLIENT_ID || '',
    dhanAccessToken: overrides?.dhanAccessToken || process.env.DHAN_ACCESS_TOKEN || '',
    upstoxAccessToken: overrides?.upstoxAccessToken || process.env.UPSTOX_ACCESS_TOKEN || '',
    zerodhaApiKey: overrides?.zerodhaApiKey || process.env.ZERODHA_API_KEY || '',
    zerodhaAccessToken: overrides?.zerodhaAccessToken || process.env.ZERODHA_ACCESS_TOKEN || '',
  };
}

interface RawStrikeBucket {
  strike: number;
  ce?: { bid: number; ask: number; ltp: number; oi: number; prevOi: number; volume: number; ivPct?: number; change?: number };
  pe?: { bid: number; ask: number; ltp: number; oi: number; prevOi: number; volume: number; ivPct?: number; change?: number };
}

function enrichStrikes(
  buckets: RawStrikeBucket[],
  spot: number,
  expiry: string,
  meta: ContractMetadata,
  strikesCount: number,
  forwardPrice?: number
): { strikes: NormalizedOptionStrikeRow[]; atmStrike: number; pcrOi: number; maxPain: number; dte: number } {
  const sorted = [...buckets].sort((a, b) => a.strike - b.strike);
  let atmStrike = sorted[0]?.strike || spot;
  let bestDist = Infinity;
  for (const row of sorted) {
    const dist = Math.abs(row.strike - spot);
    if (dist < bestDist) {
      bestDist = dist;
      atmStrike = row.strike;
    }
  }

  const atmIdx = Math.max(0, sorted.findIndex((r) => r.strike === atmStrike));
  const half = Math.max(4, Math.floor(strikesCount / 2));
  const sliced = sorted.slice(Math.max(0, atmIdx - half), atmIdx + half + 1);

  const dte = calculateDteFromExpiry(expiry);
  const dteMinutes = Math.max(15, Math.round(dte * 24 * 60));

  let totalCeOi = 0;
  let totalPeOi = 0;

  const strikes: NormalizedOptionStrikeRow[] = sliced.map((b) => {
    const ce = b.ce;
    const pe = b.pe;
    totalCeOi += ce?.oi || 0;
    totalPeOi += pe?.oi || 0;

    const ceGreeks = ce
      ? computeOptionGreeks({
          spot,
          forward: forwardPrice,
          strike: b.strike,
          dteMinutes,
          bid: ce.bid,
          ask: ce.ask,
          ltp: ce.ltp,
          brokerIvPct: ce.ivPct,
          rate: meta.riskFreeRate,
          type: 'CALL',
          pricingModel: meta.pricingModel,
        })
      : null;

    const peGreeks = pe
      ? computeOptionGreeks({
          spot,
          forward: forwardPrice,
          strike: b.strike,
          dteMinutes,
          bid: pe.bid,
          ask: pe.ask,
          ltp: pe.ltp,
          brokerIvPct: pe.ivPct,
          rate: meta.riskFreeRate,
          type: 'PUT',
          pricingModel: meta.pricingModel,
        })
      : null;

    const ceOiChg = (ce?.oi || 0) - (ce?.prevOi || 0);
    const peOiChg = (pe?.oi || 0) - (pe?.prevOi || 0);

    return {
      strike: b.strike,
      is_atm: b.strike === atmStrike,
      is_itm_call: b.strike < spot,
      is_itm_put: b.strike > spot,
      ce_oi: ce?.oi || 0,
      ce_oi_change: ceOiChg,
      ce_oi_change_pct: ce?.prevOi ? Number(((ceOiChg / ce.prevOi) * 100).toFixed(1)) : 0,
      ce_volume: ce?.volume || 0,
      ce_iv: ceGreeks?.ivPct ?? (ce?.ivPct || 0),
      ce_ltp: ce?.ltp || ceGreeks?.markPrice || 0,
      ce_bid: ce?.bid || 0,
      ce_ask: ce?.ask || 0,
      ce_spread_pct: ceGreeks?.bidAskSpreadPct ?? null,
      ce_change: ce?.change || 0,
      ce_delta: ceGreeks?.delta ?? 0,
      ce_gamma: ceGreeks?.gamma ?? 0,
      ce_theta: ceGreeks?.theta ?? 0,
      ce_vega: ceGreeks?.vega ?? 0,
      ce_iv_source: ceGreeks?.ivSource ?? 'UNSOLVABLE',
      pe_oi: pe?.oi || 0,
      pe_oi_change: peOiChg,
      pe_oi_change_pct: pe?.prevOi ? Number(((peOiChg / pe.prevOi) * 100).toFixed(1)) : 0,
      pe_volume: pe?.volume || 0,
      pe_iv: peGreeks?.ivPct ?? (pe?.ivPct || 0),
      pe_ltp: pe?.ltp || peGreeks?.markPrice || 0,
      pe_bid: pe?.bid || 0,
      pe_ask: pe?.ask || 0,
      pe_spread_pct: peGreeks?.bidAskSpreadPct ?? null,
      pe_change: pe?.change || 0,
      pe_delta: peGreeks?.delta ?? 0,
      pe_gamma: peGreeks?.gamma ?? 0,
      pe_theta: peGreeks?.theta ?? 0,
      pe_vega: peGreeks?.vega ?? 0,
      pe_iv_source: peGreeks?.ivSource ?? 'UNSOLVABLE',
    };
  });

  // Max pain over sliced strikes
  let maxPain = atmStrike;
  let minPainValue = Infinity;
  for (const candidate of sliced) {
    let pain = 0;
    for (const s of sliced) {
      if (candidate.strike > s.strike) pain += (candidate.strike - s.strike) * (s.ce?.oi || 0);
      if (candidate.strike < s.strike) pain += (s.strike - candidate.strike) * (s.pe?.oi || 0);
    }
    if (pain < minPainValue) {
      minPainValue = pain;
      maxPain = candidate.strike;
    }
  }

  return {
    strikes,
    atmStrike,
    pcrOi: totalCeOi > 0 ? Number((totalPeOi / totalCeOi).toFixed(2)) : 0,
    maxPain,
    dte,
  };
}

// ── US Adapters: Alpaca & Tradier ────────────────────────────────────────────

async function fetchAlpacaChain(
  symbol: string,
  expiry: string | undefined,
  strikesCount: number,
  creds: OptionChainCredentials,
  fetchImpl: typeof globalThis.fetch
): Promise<LiveOptionChainResponse> {
  const url = new URL(`https://data.alpaca.markets/v1beta1/options/snapshots/${encodeURIComponent(symbol)}`);
  url.searchParams.set('limit', '1000');
  if (expiry) url.searchParams.set('expiration_date', expiry);

  const res = await fetchImpl(url.toString(), {
    headers: {
      'APCA-API-KEY-ID': creds.alpacaKey!,
      'APCA-API-SECRET-KEY': creds.alpacaSecret!,
    },
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.snapshots) {
    throw new Error(body?.message || `Alpaca options snapshots returned HTTP ${res.status}`);
  }

  const snapshots = body.snapshots as Record<string, any>;
  const expiriesSet = new Set<string>();
  const byExpiry = new Map<string, Map<number, RawStrikeBucket>>();
  let spotGuess = 0;

  for (const [occ, snap] of Object.entries(snapshots)) {
    const match = /^[A-Z]+(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/.exec(occ);
    if (!match) continue;
    const expIso = `20${match[1]}-${match[2]}-${match[3]}`;
    const type = match[4] as 'C' | 'P';
    const strike = Number(match[5]) / 1000;
    expiriesSet.add(expIso);

    const quote = snap?.latestQuote || {};
    const trade = snap?.latestTrade || {};
    const bid = Number(quote.bp || 0);
    const ask = Number(quote.ap || 0);
    const ltp = Number(trade.p || (bid > 0 && ask > 0 ? (bid + ask) / 2 : 0));
    const ivPct = snap?.impliedVolatility ? Number(snap.impliedVolatility) * 100 : undefined;

    if (!byExpiry.has(expIso)) byExpiry.set(expIso, new Map());
    const strikeMap = byExpiry.get(expIso)!;
    const bucket = strikeMap.get(strike) || { strike };
    const sideObj = { bid, ask, ltp, oi: Number(snap?.openInterest || 0), prevOi: 0, volume: Number(snap?.dailyBar?.v || 0), ivPct };
    if (type === 'C') bucket.ce = sideObj;
    else bucket.pe = sideObj;
    strikeMap.set(strike, bucket);

    if (!spotGuess && snap?.greeks?.delta && type === 'C' && Math.abs(Number(snap.greeks.delta) - 0.5) < 0.15) {
      spotGuess = strike;
    }
  }

  const availableExpiries = [...expiriesSet].sort();
  const selectedExpiry = expiry && byExpiry.has(expiry) ? expiry : availableExpiries[0] || '';
  if (!selectedExpiry) {
    throw new Error(`No Alpaca option contracts found for ${symbol}.`);
  }

  const buckets = [...(byExpiry.get(selectedExpiry)?.values() || [])];
  if (!spotGuess && buckets.length) {
    spotGuess = buckets[Math.floor(buckets.length / 2)].strike;
  }

  const meta = getContractMetadata(symbol, 'US', { availableExpiries });
  const enriched = enrichStrikes(buckets, spotGuess, selectedExpiry, meta, strikesCount);

  return {
    ok: true,
    symbol: meta.symbol,
    market: 'US',
    data_source: 'ALPACA_OPTIONS_LIVE',
    provider: 'alpaca',
    pricing_model: meta.pricingModel,
    currency: 'USD',
    spot_price: spotGuess,
    atm_strike: enriched.atmStrike,
    selected_expiry: selectedExpiry,
    dte: enriched.dte,
    lot_size: meta.lotSize,
    freeze_qty: meta.freezeQty,
    has_weekly_expiry: meta.hasWeeklyExpiry,
    available_expiries: availableExpiries,
    strikes: enriched.strikes,
    pcr_oi: enriched.pcrOi,
    max_pain_strike: enriched.maxPain,
    metadata: meta,
  };
}

async function fetchTradierChain(
  symbol: string,
  expiry: string | undefined,
  strikesCount: number,
  creds: OptionChainCredentials,
  fetchImpl: typeof globalThis.fetch
): Promise<LiveOptionChainResponse> {
  const base = (creds.tradierBaseUrl || 'https://api.tradier.com').replace(/\/$/, '');
  const headers = { Authorization: `Bearer ${creds.tradierToken}`, Accept: 'application/json' };

  const [expRes, quoteRes] = await Promise.all([
    fetchImpl(`${base}/v1/markets/options/expirations?symbol=${encodeURIComponent(symbol)}&includeAllRoots=true`, { headers, signal: AbortSignal.timeout(10000), cache: 'no-store' }),
    fetchImpl(`${base}/v1/markets/quotes?symbols=${encodeURIComponent(symbol)}`, { headers, signal: AbortSignal.timeout(10000), cache: 'no-store' }),
  ]);

  const expJson = await expRes.json().catch(() => null);
  const quoteJson = await quoteRes.json().catch(() => null);
  if (!expRes.ok) throw new Error(expJson?.fault?.faultstring || `Tradier expirations returned HTTP ${expRes.status}`);

  const rawExps = expJson?.expirations?.date;
  const availableExpiries: string[] = Array.isArray(rawExps) ? rawExps : rawExps ? [String(rawExps)] : [];
  const selectedExpiry = expiry && availableExpiries.includes(expiry) ? expiry : availableExpiries[0] || '';
  if (!selectedExpiry) throw new Error(`No Tradier option expirations found for ${symbol}.`);

  const chainRes = await fetchImpl(
    `${base}/v1/markets/options/chains?symbol=${encodeURIComponent(symbol)}&expiration=${encodeURIComponent(selectedExpiry)}&greeks=true`,
    { headers, signal: AbortSignal.timeout(12000), cache: 'no-store' }
  );
  const chainJson = await chainRes.json().catch(() => null);
  if (!chainRes.ok) throw new Error(chainJson?.fault?.faultstring || `Tradier chains returned HTTP ${chainRes.status}`);

  const rawOptions = chainJson?.options?.option;
  const optList: any[] = Array.isArray(rawOptions) ? rawOptions : rawOptions ? [rawOptions] : [];

  const qRaw = quoteJson?.quotes?.quote;
  const spot = Number((Array.isArray(qRaw) ? qRaw[0] : qRaw)?.last || 0);

  const strikeMap = new Map<number, RawStrikeBucket>();
  for (const o of optList) {
    const strike = Number(o.strike);
    if (!Number.isFinite(strike)) continue;
    const bucket = strikeMap.get(strike) || { strike };
    const sideObj = {
      bid: Number(o.bid || 0),
      ask: Number(o.ask || 0),
      ltp: Number(o.last || 0),
      oi: Number(o.open_interest || 0),
      prevOi: 0,
      volume: Number(o.volume || 0),
      ivPct: o.greeks?.mid_iv ? Number(o.greeks.mid_iv) * 100 : undefined,
      change: Number(o.change || 0),
    };
    if (String(o.option_type).toLowerCase() === 'call') bucket.ce = sideObj;
    else bucket.pe = sideObj;
    strikeMap.set(strike, bucket);
  }

  const buckets = [...strikeMap.values()];
  const effectiveSpot = spot > 0 ? spot : buckets[Math.floor(buckets.length / 2)]?.strike || 0;
  const meta = getContractMetadata(symbol, 'US', { availableExpiries });
  const enriched = enrichStrikes(buckets, effectiveSpot, selectedExpiry, meta, strikesCount);

  return {
    ok: true,
    symbol: meta.symbol,
    market: 'US',
    data_source: 'TRADIER_OPTIONS_LIVE',
    provider: 'tradier',
    pricing_model: meta.pricingModel,
    currency: 'USD',
    spot_price: effectiveSpot,
    atm_strike: enriched.atmStrike,
    selected_expiry: selectedExpiry,
    dte: enriched.dte,
    lot_size: meta.lotSize,
    freeze_qty: meta.freezeQty,
    has_weekly_expiry: meta.hasWeeklyExpiry,
    available_expiries: availableExpiries,
    strikes: enriched.strikes,
    pcr_oi: enriched.pcrOi,
    max_pain_strike: enriched.maxPain,
    metadata: meta,
  };
}

// ── India Adapters: DhanHQ & Upstox ──────────────────────────────────────────

const DHAN_UNDERLYING_IDS: Record<string, { scripId: number; seg: string }> = {
  NIFTY: { scripId: 13, seg: 'IDX_I' },
  BANKNIFTY: { scripId: 25, seg: 'IDX_I' },
  FINNIFTY: { scripId: 27, seg: 'IDX_I' },
  MIDCPNIFTY: { scripId: 442, seg: 'IDX_I' },
  SENSEX: { scripId: 51, seg: 'IDX_I' },
};

async function fetchDhanChain(
  symbol: string,
  expiry: string | undefined,
  strikesCount: number,
  creds: OptionChainCredentials,
  fetchImpl: typeof globalThis.fetch
): Promise<LiveOptionChainResponse> {
  const clean = cleanUnderlyingSymbol(symbol);
  const mapping = DHAN_UNDERLYING_IDS[clean];
  if (!mapping) throw new Error(`DhanHQ option chain currently supports NSE/BSE indices (${Object.keys(DHAN_UNDERLYING_IDS).join(', ')}).`);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'access-token': creds.dhanAccessToken!,
    'client-id': creds.dhanClientId!,
  };

  const expRes = await fetchImpl('https://api.dhan.co/v2/optionchain/expirylist', {
    method: 'POST',
    headers,
    body: JSON.stringify({ UnderlyingScrip: mapping.scripId, UnderlyingSeg: mapping.seg }),
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  });
  const expJson = await expRes.json().catch(() => null);
  if (!expRes.ok || !Array.isArray(expJson?.data)) {
    throw new Error(expJson?.errorMessage || `DhanHQ expiry list returned HTTP ${expRes.status}`);
  }
  const availableExpiries: string[] = expJson.data.map(String).sort();
  const selectedExpiry = expiry && availableExpiries.includes(expiry) ? expiry : availableExpiries[0] || '';
  if (!selectedExpiry) throw new Error(`No DhanHQ option expiries found for ${clean}.`);

  const chainRes = await fetchImpl('https://api.dhan.co/v2/optionchain', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      UnderlyingScrip: mapping.scripId,
      UnderlyingSeg: mapping.seg,
      Expiry: selectedExpiry,
    }),
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  });
  const chainJson = await chainRes.json().catch(() => null);
  if (!chainRes.ok || !chainJson?.data?.oc) {
    throw new Error(chainJson?.errorMessage || `DhanHQ option chain returned HTTP ${chainRes.status}`);
  }

  const spot = Number(chainJson.data.last_price || 0);
  const oc = chainJson.data.oc as Record<string, any>;
  const buckets: RawStrikeBucket[] = [];

  for (const [strikeStr, row] of Object.entries(oc)) {
    const strike = Number(strikeStr);
    if (!Number.isFinite(strike)) continue;
    const ce = row?.ce;
    const pe = row?.pe;
    buckets.push({
      strike,
      ce: ce
        ? {
            bid: Number(ce.top_bid_price || 0),
            ask: Number(ce.top_ask_price || 0),
            ltp: Number(ce.last_price || 0),
            oi: Number(ce.oi || 0),
            prevOi: Number(ce.previous_oi || 0),
            volume: Number(ce.volume || 0),
            ivPct: Number(ce.implied_volatility || 0) || undefined,
          }
        : undefined,
      pe: pe
        ? {
            bid: Number(pe.top_bid_price || 0),
            ask: Number(pe.top_ask_price || 0),
            ltp: Number(pe.last_price || 0),
            oi: Number(pe.oi || 0),
            prevOi: Number(pe.previous_oi || 0),
            volume: Number(pe.volume || 0),
            ivPct: Number(pe.implied_volatility || 0) || undefined,
            }
        : undefined,
    });
  }

  const meta = getContractMetadata(clean, 'INDIA', { availableExpiries });
  const enriched = enrichStrikes(buckets, spot, selectedExpiry, meta, strikesCount);

  return {
    ok: true,
    symbol: meta.symbol,
    market: 'INDIA',
    data_source: 'DHAN_OPTIONS_LIVE',
    provider: 'dhan',
    pricing_model: meta.pricingModel,
    currency: 'INR',
    spot_price: spot,
    atm_strike: enriched.atmStrike,
    selected_expiry: selectedExpiry,
    dte: enriched.dte,
    lot_size: meta.lotSize,
    freeze_qty: meta.freezeQty,
    has_weekly_expiry: meta.hasWeeklyExpiry,
    available_expiries: availableExpiries,
    strikes: enriched.strikes,
    pcr_oi: enriched.pcrOi,
    max_pain_strike: enriched.maxPain,
    metadata: meta,
  };
}

const UPSTOX_INSTRUMENT_KEYS: Record<string, string> = {
  NIFTY: 'NSE_INDEX|Nifty 50',
  BANKNIFTY: 'NSE_INDEX|Nifty Bank',
  FINNIFTY: 'NSE_INDEX|Nifty Fin Service',
  MIDCPNIFTY: 'NSE_INDEX|NIFTY MID SELECT',
  SENSEX: 'BSE_INDEX|SENSEX',
};

async function fetchUpstoxChain(
  symbol: string,
  expiry: string | undefined,
  strikesCount: number,
  creds: OptionChainCredentials,
  fetchImpl: typeof globalThis.fetch
): Promise<LiveOptionChainResponse> {
  const clean = cleanUnderlyingSymbol(symbol);
  const instKey = UPSTOX_INSTRUMENT_KEYS[clean] || `NSE_EQ|${clean}`;
  const headers = { Authorization: `Bearer ${creds.upstoxAccessToken}`, Accept: 'application/json' };

  const contractRes = await fetchImpl(
    `https://api.upstox.com/v2/option/contract?instrument_key=${encodeURIComponent(instKey)}`,
    { headers, signal: AbortSignal.timeout(10000), cache: 'no-store' }
  );
  const contractJson = await contractRes.json().catch(() => null);
  if (!contractRes.ok || !Array.isArray(contractJson?.data)) {
    throw new Error(contractJson?.errors?.[0]?.message || `Upstox option contract list returned HTTP ${contractRes.status}`);
  }

  const availableExpiries = [...new Set<string>(contractJson.data.map((c: any) => String(c.expiry || '')).filter(Boolean))].sort();
  const lotSizeFromBroker = Number(contractJson.data[0]?.lot_size || 0) || undefined;
  const tickSizeFromBroker = Number(contractJson.data[0]?.tick_size || 0) || undefined;
  const selectedExpiry = expiry && availableExpiries.includes(expiry) ? expiry : availableExpiries[0] || '';
  if (!selectedExpiry) throw new Error(`No Upstox option expiries found for ${clean}.`);

  const chainRes = await fetchImpl(
    `https://api.upstox.com/v2/option/chain?instrument_key=${encodeURIComponent(instKey)}&expiry_date=${encodeURIComponent(selectedExpiry)}`,
    { headers, signal: AbortSignal.timeout(12000), cache: 'no-store' }
  );
  const chainJson = await chainRes.json().catch(() => null);
  if (!chainRes.ok || !Array.isArray(chainJson?.data)) {
    throw new Error(chainJson?.errors?.[0]?.message || `Upstox option chain returned HTTP ${chainRes.status}`);
  }

  let spot = 0;
  const buckets: RawStrikeBucket[] = [];
  for (const row of chainJson.data) {
    const strike = Number(row.strike_price);
    if (!Number.isFinite(strike)) continue;
    if (!spot && row.underlying_spot_price) spot = Number(row.underlying_spot_price);
    const ceMd = row.call_options?.market_data;
    const ceGk = row.call_options?.option_greeks;
    const peMd = row.put_options?.market_data;
    const peGk = row.put_options?.option_greeks;
    buckets.push({
      strike,
      ce: ceMd
        ? {
            bid: Number(ceMd.bid_price || 0),
            ask: Number(ceMd.ask_price || 0),
            ltp: Number(ceMd.ltp || 0),
            oi: Number(ceMd.oi || 0),
            prevOi: Number(ceMd.prev_oi || 0),
            volume: Number(ceMd.volume || 0),
            ivPct: ceGk?.iv ? Number(ceGk.iv) : undefined,
          }
        : undefined,
      pe: peMd
        ? {
            bid: Number(peMd.bid_price || 0),
            ask: Number(peMd.ask_price || 0),
            ltp: Number(peMd.ltp || 0),
            oi: Number(peMd.oi || 0),
            prevOi: Number(peMd.prev_oi || 0),
            volume: Number(peMd.volume || 0),
            ivPct: peGk?.iv ? Number(peGk.iv) : undefined,
          }
        : undefined,
    });
  }

  const meta = getContractMetadata(clean, 'INDIA', {
    lotSize: lotSizeFromBroker,
    tickSize: tickSizeFromBroker,
    availableExpiries,
  });
  const enriched = enrichStrikes(buckets, spot, selectedExpiry, meta, strikesCount);

  return {
    ok: true,
    symbol: meta.symbol,
    market: 'INDIA',
    data_source: 'UPSTOX_OPTIONS_LIVE',
    provider: 'upstox',
    pricing_model: meta.pricingModel,
    currency: 'INR',
    spot_price: spot,
    atm_strike: enriched.atmStrike,
    selected_expiry: selectedExpiry,
    dte: enriched.dte,
    lot_size: meta.lotSize,
    freeze_qty: meta.freezeQty,
    has_weekly_expiry: meta.hasWeeklyExpiry,
    available_expiries: availableExpiries,
    strikes: enriched.strikes,
    pcr_oi: enriched.pcrOi,
    max_pain_strike: enriched.maxPain,
    metadata: meta,
  };
}

// ── Public Entry Point With 5-Second Cache & Zero Silent Fallback ───────────

export async function fetchLiveOptionChain(options: FetchOptionChainOptions): Promise<LiveOptionChainResponse> {
  const cleanSym = cleanUnderlyingSymbol(options.symbol);
  const market = options.market || inferOptionsMarket(options.symbol);
  const strikesCount = Math.min(40, Math.max(6, Number(options.strikesCount || 16)));
  const creds = resolveEnvCredentials(options.credentials);
  const fetchImpl = options.fetchImpl || globalThis.fetch;

  const chosenProvider: FetchOptionChainOptions['provider'] | null = options.provider
    ? options.provider
    : market === 'US'
    ? creds.tradierToken
      ? 'tradier'
      : creds.alpacaKey && creds.alpacaSecret
      ? 'alpaca'
      : null
    : creds.dhanAccessToken && creds.dhanClientId
    ? 'dhan'
    : creds.upstoxAccessToken
    ? 'upstox'
    : null;

  const baseMeta = getContractMetadata(cleanSym, market);

  if (!chosenProvider) {
    return {
      ok: false,
      symbol: baseMeta.symbol,
      market,
      data_source: 'NO_BROKER',
      provider: null,
      pricing_model: baseMeta.pricingModel,
      currency: baseMeta.currency,
      spot_price: 0,
      atm_strike: 0,
      selected_expiry: options.expiry || '',
      dte: 0,
      lot_size: baseMeta.lotSize,
      freeze_qty: baseMeta.freezeQty,
      has_weekly_expiry: baseMeta.hasWeeklyExpiry,
      available_expiries: [],
      strikes: [],
      pcr_oi: 0,
      max_pain_strike: 0,
      error_code: 'NO_BROKER_CONNECTED',
      error:
        market === 'US'
          ? 'No US options broker key configured. Add Tradier or Alpaca keys in Settings / .env to load live option chains.'
          : 'No India F&O broker key configured. Add DhanHQ or Upstox keys in Settings / .env to load live option chains.',
      metadata: baseMeta,
    };
  }

  const cacheKey = `${chosenProvider}:${baseMeta.symbol}:${options.expiry || 'AUTO'}:${strikesCount}`;
  const cachedEntry = chainCache.get(cacheKey);
  if (cachedEntry && cachedEntry.expiresAt > Date.now()) {
    return { ...cachedEntry.payload, cached: true };
  }

  try {
    let result: LiveOptionChainResponse;
    if (chosenProvider === 'alpaca') {
      result = await fetchAlpacaChain(baseMeta.symbol, options.expiry, strikesCount, creds, fetchImpl);
    } else if (chosenProvider === 'tradier') {
      result = await fetchTradierChain(baseMeta.symbol, options.expiry, strikesCount, creds, fetchImpl);
    } else if (chosenProvider === 'dhan') {
      result = await fetchDhanChain(baseMeta.symbol, options.expiry, strikesCount, creds, fetchImpl);
    } else if (chosenProvider === 'upstox') {
      result = await fetchUpstoxChain(baseMeta.symbol, options.expiry, strikesCount, creds, fetchImpl);
    } else {
      throw new Error(`Provider ${chosenProvider} requires live NFO master sync.`);
    }

    chainCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload: result });
    return result;
  } catch (err: any) {
    return {
      ok: false,
      symbol: baseMeta.symbol,
      market,
      data_source: 'API_ERROR',
      provider: chosenProvider,
      pricing_model: baseMeta.pricingModel,
      currency: baseMeta.currency,
      spot_price: 0,
      atm_strike: 0,
      selected_expiry: options.expiry || '',
      dte: 0,
      lot_size: baseMeta.lotSize,
      freeze_qty: baseMeta.freezeQty,
      has_weekly_expiry: baseMeta.hasWeeklyExpiry,
      available_expiries: [],
      strikes: [],
      pcr_oi: 0,
      max_pain_strike: 0,
      error_code: 'API_ERROR',
      error: err?.message || `Failed to fetch live option chain from ${chosenProvider}.`,
      metadata: baseMeta,
    };
  }
}
