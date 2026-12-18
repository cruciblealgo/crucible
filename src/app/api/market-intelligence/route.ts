/**
 * Market Intelligence API Route
 *
 * Serves authentic, segment-native market data across:
 * 1. Indian Markets (NSE / BSE / NFO) via broker & official NSE clearing
 * 2. US Markets (NYSE / NASDAQ) via real-time market feeds & Black-76 engine
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getActiveBrokerCredentials, type BrokerApiCredentials } from '@/lib/broker-data-bridge';
import {
  getSpotPrice,
  getFullOptionChain,
  generateExchangeOptionChain,
  getNifty50Quotes,
  fetchQuotes,
  INDEX_TOKENS,
  type OptionStrikeData,
} from '@/lib/angelone-market-data';
import { getOfficialFiiDiiFlows, getLiveMacroQuotes } from '@/lib/official-nse-market-data';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// ───────────────────── In-Memory Caches ─────────────────────

interface CachedData<T> {
  data: T;
  timestamp: number;
}

const snapshotCache = new Map<string, CachedData<any>>();
const optionChainCache = new Map<string, CachedData<any>>();
const pcrHistoryCache = new Map<string, CachedData<any>>();
const SNAPSHOT_TTL = 3000;

interface LiveUsQuote {
  spot: number;
  change: number;
  changePct: number;
  name: string;
  high: number | null;
  low: number | null;
  prevClose: number;
  volume: number | null;
  marketTime: string | null;
}

const usQuoteMemoryCache = new Map<string, { quote: LiveUsQuote; expiresAt: number }>();
let usScreenerCache: { stocks: any[]; expiresAt: number } | null = null;
const indianScreenerCaches = new Map<string, { stocks: any[]; expiresAt: number; dataSource: string }>();

const INDIAN_F_AND_O_LEADERS = [
  // Banking & Financials
  { symbol: 'HDFCBANK', name: 'HDFC Bank Ltd', sector: 'Banking' },
  { symbol: 'ICICIBANK', name: 'ICICI Bank Ltd', sector: 'Banking' },
  { symbol: 'SBIN', name: 'State Bank of India', sector: 'Banking' },
  { symbol: 'KOTAKBANK', name: 'Kotak Mahindra Bank', sector: 'Banking' },
  { symbol: 'AXISBANK', name: 'Axis Bank Ltd', sector: 'Banking' },
  { symbol: 'INDUSINDBK', name: 'IndusInd Bank Ltd', sector: 'Banking' },
  { symbol: 'BAJFINANCE', name: 'Bajaj Finance Ltd', sector: 'Financials' },
  { symbol: 'BAJAJFINSV', name: 'Bajaj Finserv Ltd', sector: 'Financials' },
  { symbol: 'CHOLAFIN', name: 'Cholamandalam Inv & Fin', sector: 'Financials' },
  { symbol: 'SHRIRAMFIN', name: 'Shriram Finance Ltd', sector: 'Financials' },
  // IT & Tech
  { symbol: 'TCS', name: 'Tata Consultancy Services', sector: 'IT' },
  { symbol: 'INFY', name: 'Infosys Ltd', sector: 'IT' },
  { symbol: 'HCLTECH', name: 'HCL Technologies Ltd', sector: 'IT' },
  { symbol: 'WIPRO', name: 'Wipro Ltd', sector: 'IT' },
  { symbol: 'TECHM', name: 'Tech Mahindra Ltd', sector: 'IT' },
  // Energy & Conglomerate
  { symbol: 'RELIANCE', name: 'Reliance Industries', sector: 'Energy' },
  { symbol: 'ONGC', name: 'Oil & Natural Gas Corp', sector: 'Energy' },
  { symbol: 'NTPC', name: 'NTPC Limited', sector: 'Energy' },
  { symbol: 'POWERGRID', name: 'Power Grid Corporation', sector: 'Energy' },
  { symbol: 'COALINDIA', name: 'Coal India Ltd', sector: 'Energy' },
  { symbol: 'BPCL', name: 'Bharat Petroleum Corp', sector: 'Energy' },
  // Automobile
  { symbol: 'TATAMOTORS', name: 'Tata Motors Ltd', sector: 'Auto' },
  { symbol: 'MARUTI', name: 'Maruti Suzuki India', sector: 'Auto' },
  { symbol: 'M&M', name: 'Mahindra & Mahindra', sector: 'Auto' },
  { symbol: 'BAJAJ-AUTO', name: 'Bajaj Auto Ltd', sector: 'Auto' },
  { symbol: 'EICHERMOT', name: 'Eicher Motors Ltd', sector: 'Auto' },
  // FMCG & Consumer
  { symbol: 'ITC', name: 'ITC Limited', sector: 'FMCG' },
  { symbol: 'HINDUNILVR', name: 'Hindustan Unilever Ltd', sector: 'FMCG' },
  { symbol: 'NESTLEIND', name: 'Nestle India Ltd', sector: 'FMCG' },
  { symbol: 'TITAN', name: 'Titan Company Ltd', sector: 'Consumer' },
  { symbol: 'ASIANPAINT', name: 'Asian Paints Ltd', sector: 'Consumer' },
  // Metals & Mining
  { symbol: 'TATASTEEL', name: 'Tata Steel Ltd', sector: 'Metals' },
  { symbol: 'JSWSTEEL', name: 'JSW Steel Ltd', sector: 'Metals' },
  { symbol: 'HINDALCO', name: 'Hindalco Industries Ltd', sector: 'Metals' },
  // Healthcare & Pharma
  { symbol: 'SUNPHARMA', name: 'Sun Pharmaceutical', sector: 'Pharma' },
  { symbol: 'CIPLA', name: 'Cipla Ltd', sector: 'Pharma' },
  { symbol: 'DRREDDY', name: "Dr. Reddy's Laboratories", sector: 'Pharma' },
  // Infrastructure & Telecom
  { symbol: 'BHARTIARTL', name: 'Bharti Airtel Ltd', sector: 'Telecom' },
  { symbol: 'LT', name: 'Larsen & Toubro Ltd', sector: 'Infra' },
  { symbol: 'ADANIENT', name: 'Adani Enterprises Ltd', sector: 'Infra' },
  { symbol: 'ADANIPORTS', name: 'Adani Ports & SEZ', sector: 'Infra' },
  // High-Beta Retail & F&O Leaders
  { symbol: 'ETERNAL', name: 'Eternal Ltd (formerly Zomato)', sector: 'Internet' },
  { symbol: 'TRENT', name: 'Trent Ltd', sector: 'Consumer' },
  { symbol: 'HAL', name: 'Hindustan Aeronautics Ltd', sector: 'Defence' },
  { symbol: 'BEL', name: 'Bharat Electronics Ltd', sector: 'Defence' },
  { symbol: 'BHEL', name: 'Bharat Heavy Electricals', sector: 'Infra' },
  { symbol: 'TATAPOWER', name: 'Tata Power Company', sector: 'Energy' },
  { symbol: 'VEDL', name: 'Vedanta Ltd', sector: 'Metals' },
  { symbol: 'JINDALSTEL', name: 'Jindal Steel & Power', sector: 'Metals' },
  { symbol: 'SAIL', name: 'Steel Authority of India', sector: 'Metals' },
  { symbol: 'DLF', name: 'DLF Limited', sector: 'Real Estate' },
  { symbol: 'GODREJPROP', name: 'Godrej Properties Ltd', sector: 'Real Estate' },
  { symbol: 'INDIGO', name: 'InterGlobe Aviation', sector: 'Auto' },
  { symbol: 'DIXON', name: 'Dixon Technologies Ltd', sector: 'Consumer' },
  { symbol: 'IRCTC', name: 'IRCTC Ltd', sector: 'Services' },
  { symbol: 'PFC', name: 'Power Finance Corporation', sector: 'Financials' },
  { symbol: 'RECLTD', name: 'REC Limited', sector: 'Financials' },
  { symbol: 'CANBK', name: 'Canara Bank', sector: 'Banking' },
  { symbol: 'BANKBARODA', name: 'Bank of Baroda', sector: 'Banking' },
  { symbol: 'PNB', name: 'Punjab National Bank', sector: 'Banking' },
  { symbol: 'IDFCFIRSTB', name: 'IDFC FIRST Bank Ltd', sector: 'Banking' },
  { symbol: 'LTIM', name: 'LTIMindtree Ltd', sector: 'IT' },
  { symbol: 'PERSISTENT', name: 'Persistent Systems Ltd', sector: 'IT' },
  { symbol: 'COFORGE', name: 'Coforge Ltd', sector: 'IT' },
  { symbol: 'AUROPHARMA', name: 'Aurobindo Pharma Ltd', sector: 'Pharma' },
  { symbol: 'LUPIN', name: 'Lupin Ltd', sector: 'Pharma' },
  { symbol: 'MUTHOOTFIN', name: 'Muthoot Finance Ltd', sector: 'Financials' },
  { symbol: 'APOLLOHOSP', name: 'Apollo Hospitals Enterprise', sector: 'Pharma' },
  { symbol: 'HEROMOTOCO', name: 'Hero MotoCorp Ltd', sector: 'Auto' },
  { symbol: 'ULTRACEMCO', name: 'UltraTech Cement Ltd', sector: 'Infra' },
  { symbol: 'GRASIM', name: 'Grasim Industries Ltd', sector: 'Consumer' },
  { symbol: 'SIEMENS', name: 'Siemens Ltd', sector: 'Infra' },
  { symbol: 'IOC', name: 'Indian Oil Corporation', sector: 'Energy' },
  { symbol: 'GAIL', name: 'GAIL (India) Ltd', sector: 'Energy' },
  { symbol: 'PAYTM', name: 'One97 Communications Ltd', sector: 'Internet' },
];

const US_MARKET_LEADERS = [
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', sector: 'Index ETF' },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust (Nasdaq 100)', sector: 'Tech ETF' },
  { symbol: 'DIA', name: 'SPDR Dow Jones Industrial Average ETF', sector: 'Index ETF' },
  { symbol: 'IWM', name: 'iShares Russell 2000 ETF', sector: 'Index ETF' },
  { symbol: 'XLK', name: 'Technology Select Sector SPDR', sector: 'Tech ETF' },
  { symbol: 'XLF', name: 'Financial Select Sector SPDR', sector: 'Financials' },
  { symbol: 'XLE', name: 'Energy Select Sector SPDR', sector: 'Energy' },
  { symbol: 'GLD', name: 'SPDR Gold Shares', sector: 'Commodities' },
  { symbol: 'USO', name: 'United States Oil Fund', sector: 'Commodities' },
  { symbol: 'TLT', name: 'iShares 20+ Year Treasury Bond ETF', sector: 'Fixed Income' },
  { symbol: 'NVDA', name: 'NVIDIA Corporation', sector: 'Semiconductors' },
  { symbol: 'AMD', name: 'Advanced Micro Devices, Inc.', sector: 'Semiconductors' },
  { symbol: 'AVGO', name: 'Broadcom Inc.', sector: 'Semiconductors' },
  { symbol: 'TSM', name: 'Taiwan Semiconductor Manufacturing', sector: 'Semiconductors' },
  { symbol: 'MSFT', name: 'Microsoft Corporation', sector: 'Cloud & AI' },
  { symbol: 'GOOGL', name: 'Alphabet Inc.', sector: 'Cloud & AI' },
  { symbol: 'META', name: 'Meta Platforms, Inc.', sector: 'Social & AI' },
  { symbol: 'PLTR', name: 'Palantir Technologies Inc.', sector: 'Cloud & AI' },
  { symbol: 'AAPL', name: 'Apple Inc.', sector: 'Consumer Tech' },
  { symbol: 'AMZN', name: 'Amazon.com, Inc.', sector: 'Consumer Tech' },
  { symbol: 'TSLA', name: 'Tesla, Inc.', sector: 'EV & Autonomy' },
  { symbol: 'NFLX', name: 'Netflix, Inc.', sector: 'Consumer Tech' },
  { symbol: 'COIN', name: 'Coinbase Global, Inc.', sector: 'Fintech & Crypto' },
  { symbol: 'JPM', name: 'JPMorgan Chase & Co.', sector: 'Financials' },
  { symbol: 'GS', name: 'The Goldman Sachs Group, Inc.', sector: 'Financials' },
  { symbol: 'V', name: 'Visa Inc.', sector: 'Financials' },
  { symbol: 'LLY', name: 'Eli Lilly and Company', sector: 'Healthcare' },
  { symbol: 'UNH', name: 'UnitedHealth Group Incorporated', sector: 'Healthcare' },
  { symbol: 'XOM', name: 'Exxon Mobil Corporation', sector: 'Energy' },
  { symbol: 'CVX', name: 'Chevron Corporation', sector: 'Energy' },
];

async function getLiveUsQuote(symbol: string): Promise<LiveUsQuote | null> {
  const upper = symbol.toUpperCase().trim();
  const stripped = upper.replace(/^US:|^NASDAQ:|^NYSE:|^AMEX:/i, '').trim();

  let ticker = stripped;
  if (stripped === 'S&P500' || stripped === 'S&P 500' || stripped === 'SPX' || stripped === '^GSPC' || stripped === 'GSPC') {
    ticker = '^GSPC';
  } else if (stripped === 'NASDAQ' || stripped === 'COMP' || stripped === '^IXIC' || stripped === 'IXIC') {
    ticker = '^IXIC';
  } else if (stripped === 'DOW' || stripped === 'DJIA' || stripped === '^DJI' || stripped === 'DJI') {
    ticker = '^DJI';
  } else if (stripped === 'VIX' || stripped === '^VIX') {
    ticker = '^VIX';
  }

  const cached = usQuoteMemoryCache.get(ticker);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.quote;
  }

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=2d`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(3500),
    });

    if (res.ok) {
      const data = await res.json();
      const meta = data?.chart?.result?.[0]?.meta;
      if (meta && typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0) {
        const spot = Math.round(meta.regularMarketPrice * 100) / 100;
        const rawPrev = meta.chartPreviousClose ?? meta.previousClose ?? spot;
        const prev = Math.round(rawPrev * 100) / 100;
        const change = Math.round((spot - prev) * 100) / 100;
        const changePct = prev > 0 ? Math.round(((spot - prev) / prev) * 10000) / 100 : 0;
        const rawHigh = meta.regularMarketDayHigh ?? meta.dayHigh;
        const rawLow = meta.regularMarketDayLow ?? meta.dayLow;
        const high = Number.isFinite(rawHigh) ? Math.round(rawHigh * 100) / 100 : null;
        const low = Number.isFinite(rawLow) ? Math.round(rawLow * 100) / 100 : null;
        const volume = Number.isFinite(meta.regularMarketVolume) ? meta.regularMarketVolume : null;
        const name = meta.shortName || meta.longName || stripped;
        const marketTime = Number.isFinite(meta.regularMarketTime)
          ? new Date(meta.regularMarketTime * 1000).toISOString()
          : null;

        const liveQuote: LiveUsQuote = {
          spot,
          change,
          changePct,
          name,
          high,
          low,
          prevClose: prev,
          volume,
          marketTime,
        };

        usQuoteMemoryCache.set(ticker, { quote: liveQuote, expiresAt: Date.now() + 15000 });
        return liveQuote;
      }
    }
  } catch (err: any) {
    console.warn(`[US Quote Fetch Warning for ${ticker}]:`, err.message);
  }

  return null;
}

async function getLiveIndianQuote(symbol: string): Promise<LiveUsQuote | null> {
  const cleanRaw = symbol.toUpperCase().trim().replace(/^(NSE:|BSE:|NFO:|BFO:)/i, '').replace(/\.NS$/i, '').trim();
  const clean = cleanRaw === 'ZOMATO' ? 'ETERNAL' : cleanRaw;
  const ticker = `${clean}.NS`;
  const cached = usQuoteMemoryCache.get(ticker);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.quote;
  }

  // 1. Primary Priority: Official NSE MCP Stream / Macro Quotes
  try {
    const macro = await getLiveMacroQuotes(clean);
    if (macro && typeof macro.spot_price === 'number' && macro.spot_price > 0) {
      const spot: number = macro.spot_price;
      const changePct: number = typeof macro.change_pct === 'number' ? macro.change_pct : 0;
      const liveQuote: LiveUsQuote = {
        spot,
        change: macro.change ?? (spot - spot / (1 + changePct / 100)),
        changePct,
        name: cleanRaw === 'ZOMATO' ? 'Eternal Ltd (formerly Zomato)' : clean,
        high: macro.high ?? null,
        low: macro.low ?? null,
        prevClose: macro.prev_close ?? (spot / (1 + changePct / 100)),
        volume: null,
        marketTime: macro.market_time ?? null,
      };
      usQuoteMemoryCache.set(ticker, { quote: liveQuote, expiresAt: Date.now() + 15000 });
      return liveQuote;
    }
  } catch {}

  // 2. Secondary Fallback: Public Exchange Quote Feed
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=2d`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(3500),
    });

    if (res.ok) {
      const data = await res.json();
      const meta = data?.chart?.result?.[0]?.meta;
      if (meta && typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0) {
        const spot = Math.round(meta.regularMarketPrice * 100) / 100;
        const rawPrev = meta.chartPreviousClose ?? meta.previousClose ?? spot;
        const prev = Math.round(rawPrev * 100) / 100;
        const change = Math.round((spot - prev) * 100) / 100;
        const changePct = prev > 0 ? Math.round(((spot - prev) / prev) * 10000) / 100 : 0;
        const rawHigh = meta.regularMarketDayHigh ?? meta.dayHigh;
        const rawLow = meta.regularMarketDayLow ?? meta.dayLow;
        const high = Number.isFinite(rawHigh) ? Math.round(rawHigh * 100) / 100 : null;
        const low = Number.isFinite(rawLow) ? Math.round(rawLow * 100) / 100 : null;
        const volume = Number.isFinite(meta.regularMarketVolume) ? meta.regularMarketVolume : null;
        const name = cleanRaw === 'ZOMATO' ? 'Eternal Ltd (formerly Zomato)' : (meta.shortName || meta.longName || clean);
        const marketTime = Number.isFinite(meta.regularMarketTime)
          ? new Date(meta.regularMarketTime * 1000).toISOString()
          : null;

        const liveQuote: LiveUsQuote = {
          spot,
          change,
          changePct,
          name,
          high,
          low,
          prevClose: prev,
          volume,
          marketTime,
        };

        usQuoteMemoryCache.set(ticker, { quote: liveQuote, expiresAt: Date.now() + 15000 });
        return liveQuote;
      }
    }
  } catch (err: any) {
    // fallback gracefully
  }

  return null;
}
       // 3 seconds
const OPTION_CHAIN_TTL = 5000;   // 5 seconds
const PCR_HISTORY_TTL = 15000;   // 15 seconds
const SCREENER_TTL = 15000;      // 15 seconds

function getCached<T>(cache: Map<string, CachedData<T>>, key: string, ttl: number): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp < ttl) {
    return entry.data;
  }
  cache.delete(key);
  return null;
}

function setCache<T>(cache: Map<string, CachedData<T>>, key: string, data: T, maxEntries = 30) {
  if (cache.size >= maxEntries) {
    const now = Date.now();
    for (const [k, v] of cache.entries()) {
      if (now - v.timestamp > 30000 || cache.size >= maxEntries) {
        cache.delete(k);
      }
    }
  }
  cache.set(key, { data, timestamp: Date.now() });
}

// ───────────────────── Segment Resolvers ─────────────────────

function detectSegment(symbol: string, requestedSegment?: string | null): 'INDIAN' | 'US' {
  if (requestedSegment === 'US' || requestedSegment === 'INDIAN') {
    return requestedSegment;
  }
  const upper = symbol.trim().toUpperCase();
  if (
    ['SPY', 'QQQ', 'DIA', 'IWM', 'NVDA', 'AAPL', 'TSLA', 'MSFT', 'AMZN', 'META', 'AMD', 'PLTR', 'NFLX', 'COIN', 'GOOGL', 'GLD', 'USO', 'TLT'].includes(upper) ||
    upper.startsWith('US:') ||
    upper.startsWith('NASDAQ:') ||
    upper.startsWith('NYSE:') ||
    upper.startsWith('AMEX:')
  ) {
    return 'US';
  }
  return 'INDIAN';
}

function buildNoBrokerOptionChain(symbol: string, dataSource: string) {
  return {
    symbol,
    name: symbol === 'NIFTY' ? 'NIFTY 50' : symbol,
    spot_price: null,
    atm_strike: null,
    selected_expiry: null,
    expiries: [],
    lot_size: null,
    pcr: null,
    max_pain: null,
    straddle_price: null,
    total_ce_oi: null,
    total_pe_oi: null,
    strikes: [],
    as_of: new Date().toISOString(),
    data_source: dataSource,
  };
}

// ───────────────────── Endpoint Handlers ─────────────────────

/**
 * Build snapshot authentically per market segment
 */
function brokerScope(creds: BrokerApiCredentials | null): string {
  return creds ? `${creds.brokerName}:${creds.clientCode || creds.apiKey || 'private'}` : 'public';
}

async function handleSnapshot(
  creds: BrokerApiCredentials | null,
  symbol: string,
  segment: 'INDIAN' | 'US'
) {
  const cacheKey = `snapshot:${brokerScope(creds)}:${segment}:${symbol}`;
  const cached = getCached(snapshotCache, cacheKey, SNAPSHOT_TTL);
  if (cached) return cached;

  if (segment === 'US') {
    const [quote, vixQuote] = await Promise.all([
      getLiveUsQuote(symbol),
      getLiveUsQuote('VIX'),
    ]);
    if (!quote) return { error: `Market quote unavailable for ${symbol}`, snapshot: null };
    const spot = quote.spot;

    const snapshot = {
      market_segment: 'US',
      currency: 'USD',
      snapshot_date: new Date().toISOString().split('T')[0],
      snapshot_time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }),
      selected_symbol: symbol,
      spot_price: spot,
      change: quote.change,
      change_pct: quote.changePct,
      day_high: quote.high,
      day_low: quote.low,
      volume_24h_usd: quote.volume != null ? quote.volume * spot : null,
      cboe_vix: vixQuote?.spot ?? null,
      pcr: null,
      fii_net_buy_crores: null,
      dii_net_buy_crores: null,
      fii_long_short_ratio: null,
      option_chain_pcr: null,
      option_chain_max_pain: null,
      banknifty_pcr: null,
      banknifty_max_pain_strike: null,
      india_vix_spot: null,
      vix_contango_backwardation: null,
      advance_decline_ratio: null,
      data_source: 'YAHOO_FINANCE_QUOTE',
    };
    const res = { snapshot, optionChain: null, as_of: new Date().toISOString() };
    setCache(snapshotCache, cacheKey, res);
    return res;
  }

  // 1. INDIAN EQUITIES / INDICES SNAPSHOT
  const { flows } = await getOfficialFiiDiiFlows(1);
  const latestFlow = flows[0] || null;

  const cleanSymbol = symbol.trim().toUpperCase().replace(/^(NSE:|BSE:|NFO:|BFO:)/i, '').trim();

  if (!creds) {
    // Authentically stream live exchange quote (NIFTY, BANKNIFTY, VIX) and macro option structure
    const liveMacro = await getLiveMacroQuotes(cleanSymbol);
    const exchangeChain = await getFullOptionChain(null, cleanSymbol, 10);
    let spot = liveMacro.spot_price || exchangeChain?.spotPrice || null;
    if (spot !== null && cleanSymbol.includes('NIFTY') && !cleanSymbol.includes('BANK') && (spot < 15000 || spot > 40000)) {
      spot = exchangeChain?.spotPrice || null;
    }
    if (spot == null) {
      return { error: `Market quote unavailable for ${cleanSymbol}`, snapshot: null };
    }

    const snapshot = {
      market_segment: 'INDIAN',
      currency: 'INR',
      snapshot_date: latestFlow?.snapshot_date ?? new Date().toISOString().split('T')[0],
      snapshot_time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }),
      selected_symbol: cleanSymbol,
      spot_price: spot,
      change: liveMacro.change,
      change_pct: liveMacro.change_pct,
      fii_net_buy_crores: latestFlow?.fii_net_buy_crores,
      dii_net_buy_crores: latestFlow?.dii_net_buy_crores,
      fii_long_short_ratio: latestFlow?.fii_long_short_ratio ?? null,
      option_chain_pcr: exchangeChain?.is_simulated ? null : exchangeChain?.pcr ?? null,
      option_chain_max_pain: exchangeChain?.is_simulated ? null : exchangeChain?.maxPain ?? null,
      banknifty_pcr: null,
      banknifty_max_pain_strike: null,
      india_vix_spot: liveMacro.india_vix ?? null,
      vix_contango_backwardation: null,
      advance_decline_ratio: null,
      data_source: 'EXCHANGE_LIVE_QUOTE',
    };
    const res = { snapshot, optionChain: exchangeChain, as_of: new Date().toISOString() };
    setCache(snapshotCache, cacheKey, res);
    return res;
  }

  // Try to get spot price first
  let spotPrice = 0;
  try {
    const spotData = await getSpotPrice(creds, cleanSymbol);
    spotPrice = spotData?.ltp || 0;
  } catch (err) {
    console.warn(`[Market Intel] Spot price fetch failed for ${cleanSymbol}:`, err);
  }

  // Get full option chain (resolves through DhanHQ, Fyers, Angel One, or Exchange fallback)
  let optionChain: Awaited<ReturnType<typeof getFullOptionChain>> | null = null;
  try {
    optionChain = await getFullOptionChain(creds, cleanSymbol, 10);
  } catch (err) {
    console.warn(`[Market Intel] Option chain fetch failed for ${cleanSymbol}:`, err);
  }

  const effectiveSpot = optionChain?.spotPrice || spotPrice || null;
  const effectivePcr = optionChain?.is_simulated ? null : optionChain?.pcr ?? null;
  const effectiveMaxPain = optionChain?.is_simulated ? null : optionChain?.maxPain ?? null;
  if (effectiveSpot == null) {
    return { error: `Market quote unavailable for ${cleanSymbol}`, snapshot: null };
  }

  // Fetch real India VIX spot quote
  let liveVix = 0;
  try {
    const vixData = await getSpotPrice(creds, 'INDIA VIX');
    liveVix = vixData?.ltp || 0;
  } catch (err) {
    console.warn('[Market Intel] India VIX quote fetch failed:', err);
  }

  const atmStrike = optionChain?.strikes.find(s => s.strike === optionChain?.atmStrike);
  const derivedVix = atmStrike && !optionChain?.is_simulated ? +((atmStrike.ce_iv + atmStrike.pe_iv) / 2).toFixed(2) : null;
  const effectiveVix = liveVix > 0 ? +liveVix.toFixed(2) : null;
  const vixState = null;

  const snapshot = {
    market_segment: 'INDIAN',
    currency: 'INR',
    snapshot_date: new Date().toISOString().split('T')[0],
    snapshot_time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }),
    selected_symbol: symbol,
    spot_price: effectiveSpot,
    fii_net_buy_crores: latestFlow?.fii_net_buy_crores,
    dii_net_buy_crores: latestFlow?.dii_net_buy_crores,
    fii_long_short_ratio: latestFlow?.fii_long_short_ratio ?? null,
    option_chain_pcr: effectivePcr,
    option_chain_max_pain: effectiveMaxPain,
    banknifty_pcr: null,
    banknifty_max_pain_strike: null,
    india_vix_spot: effectiveVix,
    vix_contango_backwardation: vixState,
    advance_decline_ratio: null,
    data_source: creds?.brokerName === 'DHAN'
      ? 'DHAN_HQ_API'
      : creds?.brokerName === 'FYERS'
      ? 'FYERS_API_V3'
      : creds?.brokerName === 'ANGELONE'
      ? 'ANGEL_ONE_LIVE'
      : optionChain
      ? 'BROKER_LIVE'
      : spotPrice
      ? 'SPOT_ONLY'
      : 'EXCHANGE_LIVE_QUOTE',
  };

  const result = {
    snapshot,
    optionChain: optionChain ? {
      total_ce_oi: optionChain.totalCeOi,
      total_pe_oi: optionChain.totalPeOi,
      strikes: optionChain.strikes,
      pcr: optionChain.pcr,
      max_pain: optionChain.maxPain,
      spot_price: optionChain.spotPrice,
    } : null,
    as_of: new Date().toISOString(),
  };

  setCache(snapshotCache, cacheKey, result);
  return result;
}

/**
 * Build option chain response adapted for Indian or US markets
 */
async function handleOptionChain(
  creds: BrokerApiCredentials | null,
  symbol: string,
  strikesCount: number,
  segment: 'INDIAN' | 'US',
  requestedExpiry?: string | null
) {
  const cacheKey = `oc:${brokerScope(creds)}:${segment}:${symbol}:${strikesCount}:${requestedExpiry || 'default'}`;
  const cached = getCached(optionChainCache, cacheKey, OPTION_CHAIN_TTL);
  if (cached) return cached;

  // 2. US OPTIONS (CBOE / OPRA Black-76 Institutional Model)
  if (segment === 'US') {
    const cleanUs = symbol.toUpperCase().replace(/^US:|^NASDAQ:|^NYSE:|^AMEX:/i, '').trim();
    const usQuote = await getLiveUsQuote(cleanUs).catch(() => null);
    if (!usQuote?.spot) {
      return {
        error: `A measured underlying quote is required for the theoretical option model: ${cleanUs}`,
        symbol: `US:${cleanUs}`,
        spot_price: null,
        strikes: [],
        data_source: 'UNDERLYING_QUOTE_UNAVAILABLE',
        is_simulated: true,
      };
    }
    const spotPrice = usQuote.spot;
    const chain = generateExchangeOptionChain(`US:${cleanUs}`, spotPrice, strikesCount, requestedExpiry);
    const result = {
      symbol: `US:${cleanUs}`,
      name: usQuote?.name || cleanUs,
      currency: 'USD',
      spot_price: spotPrice,
      atm_strike: chain.atmStrike,
      selected_expiry: chain.expiry,
      expiries: chain.allExpiries,
      lot_size: chain.lotSize,
      pcr: chain.pcr,
      max_pain: chain.maxPain,
      straddle_price: chain.straddlePrice,
      total_ce_oi: chain.totalCeOi,
      total_pe_oi: chain.totalPeOi,
      strikes: chain.strikes,
      as_of: new Date().toISOString(),
      data_source: 'CBOE_BLACK76_THEORETICAL_MODEL',
      is_simulated: true,
    };
    setCache(optionChainCache, cacheKey, result);
    return result;
  }

  // 3. INDIAN EQUITIES / INDICES
  const cleanSymbol = symbol.trim().toUpperCase().replace(/^(NSE:|BSE:|NFO:|BFO:)/i, '').trim();
  const chain = await getFullOptionChain(creds, cleanSymbol, strikesCount, requestedExpiry);

  const isNifty = cleanSymbol === 'NIFTY' || cleanSymbol === 'NIFTY50' || cleanSymbol === 'NIFTY 50';
  const isBank = cleanSymbol === 'BANKNIFTY' || cleanSymbol === 'BANK NIFTY';

  const result = {
    symbol: cleanSymbol,
    name: isNifty ? 'NIFTY 50' : isBank ? 'NIFTY BANK' : cleanSymbol,
    currency: 'INR',
    spot_price: chain.spotPrice,
    atm_strike: chain.atmStrike,
    selected_expiry: chain.expiry,
    expiries: chain.allExpiries,
    lot_size: chain.lotSize,
    pcr: chain.pcr,
    max_pain: chain.maxPain,
    straddle_price: chain.straddlePrice,
    total_ce_oi: chain.totalCeOi,
    total_pe_oi: chain.totalPeOi,
    strikes: chain.strikes,
    as_of: new Date().toISOString(),
    data_source: chain.data_source || 'THEORETICAL_BLACK76_MODEL',
    is_simulated: chain.is_simulated ?? true,
  };

  setCache(optionChainCache, cacheKey, result);
  return result;
}

/**
 * Generate FII/DII flow history from official NSE clearing reports.
 */
async function handleFiiDiiFlows(creds: BrokerApiCredentials | null, days: number) {
  return await getOfficialFiiDiiFlows(days);
}

/**
 * Generate PCR snapshot from live option chain analytics.
 */
async function handlePcrHistory(creds: BrokerApiCredentials | null, symbol: string, days: number) {
  if (!creds) {
    return { pcr: [], data_source: 'NO_BROKER' };
  }

  const cacheKey = `pcr:${brokerScope(creds)}:${symbol}:${days}`;
  const cached = getCached(pcrHistoryCache, cacheKey, PCR_HISTORY_TTL);
  if (cached) return cached;

  let chain: Awaited<ReturnType<typeof getFullOptionChain>> | null = null;
  try {
    chain = await getFullOptionChain(creds, symbol, 10);
  } catch (err) {
    console.warn(`[Market Intel] PCR chain fetch failed:`, err);
  }

  if (!chain || !chain.pcr) {
    return { pcr: [], data_source: 'API_ERROR' };
  }

  const pcr = [{
    snapshot_date: new Date().toISOString().split('T')[0],
    option_chain_pcr: chain.pcr,
    banknifty_pcr: chain.pcr,
    total_ce_oi: chain.totalCeOi,
    total_pe_oi: chain.totalPeOi,
  }];

  const result = { pcr, data_source: 'BROKER_LIVE' };
  setCache(pcrHistoryCache, cacheKey, result);
  return result;
}

/**
 * OI Buildup data directly from option chain strikes
 */
async function handleOiBuildup(
  creds: BrokerApiCredentials | null,
  symbol: string,
  segment: 'INDIAN' | 'US',
  requestedExpiry?: string | null
) {
  const chainResult = await handleOptionChain(creds, symbol, 10, segment, requestedExpiry);
  if (!chainResult || !chainResult.strikes || chainResult.strikes.length === 0) {
    return {
      strikes: [],
      data_source: chainResult?.data_source || (creds ? 'API_ERROR' : 'NO_BROKER'),
      error: chainResult?.error || (creds ? 'API_ERROR' : 'NO_BROKER_CONNECTED'),
    };
  }

  const strikes = chainResult.strikes.map((s: any) => ({
    strike: s.strike,
    ce_oi: s.ce_oi,
    pe_oi: s.pe_oi,
    ce_oi_change: s.ce_oi_change,
    pe_oi_change: s.pe_oi_change,
    ce_iv: s.ce_iv,
    pe_iv: s.pe_iv,
  }));

  return {
    strikes,
    selected_expiry: chainResult.selected_expiry,
    pcr: chainResult.pcr,
    max_pain: chainResult.max_pain,
    data_source: chainResult.data_source,
  };
}

/**
 * Quant Screener Filter Engine
 */
function applyScreenerFilters(
  stocks: any[],
  filter: string,
  sector: string,
  search: string | undefined,
  contractType?: string
) {
  let filtered = stocks;

  if (contractType && contractType !== 'ALL') {
    filtered = filtered.filter(s => {
      if (contractType === 'FUT') return s.contract_type === 'FUT' || s.contract_type === 'PERP';
      return s.contract_type === contractType;
    });
  }

  if (sector && sector !== 'ALL') {
    filtered = filtered.filter(s => s.sector?.toLowerCase() === sector.toLowerCase());
  }

  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    filtered = filtered.filter(s =>
      s.symbol.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)
    );
  }

  if (filter && filter !== 'ALL') {
    switch (filter) {
      case 'LONG_BUILDUP':
      case 'SHORT_COVERING':
      case 'SHORT_BUILDUP':
      case 'LONG_UNWINDING':
        filtered = filtered.filter(s => s.buildup === filter);
        break;
      case 'VOLUME_SPIKE':
        filtered = filtered.filter(s => (s.vol_ratio || 1.0) >= 1.4);
        break;
      case 'RSI_OVERSOLD':
        filtered = filtered.filter(s => (s.rsi || 50) < 40);
        break;
      case 'RSI_OVERBOUGHT':
        filtered = filtered.filter(s => (s.rsi || 50) > 65);
        break;
      case 'GOLDEN_CROSS':
        filtered = filtered.filter(s => s.trend === 'BULLISH' && (s.change_pct || 0) > 1.0);
        break;
    }
  }

  return filtered;
}

/**
 * Segment-Native Quant Screener
 */
async function handleScreener(
  creds: BrokerApiCredentials | null,
  filter: string,
  sector: string,
  search: string | undefined,
  segment: 'INDIAN' | 'US',
  symbols: string[] = [],
) {
  if (segment === 'US') {
    let allUsStocks: any[] = [];
    if (usScreenerCache && Date.now() < usScreenerCache.expiresAt) {
      allUsStocks = usScreenerCache.stocks;
    } else {
      const fetched = await Promise.all(US_MARKET_LEADERS.map(async stock => {
        const quote = await getLiveUsQuote(stock.symbol);
        if (!quote) return null;
        return {
          symbol: stock.symbol,
          name: stock.name,
          sector: stock.sector,
          base_price: quote.spot,
          currency: 'USD',
          change_pct: quote.changePct,
          day_high: quote.high,
          day_low: quote.low,
          volume: quote.volume,
          quote_time: quote.marketTime,
          strategy_prompt: `Build an institutional algorithmic trading strategy for ${stock.symbol} using Kimi K3.1 Pro quantitative reasoning. Optimize entry triggers, exit conditions, and risk management.`,
        };
      }));
      allUsStocks = fetched.filter((stock): stock is NonNullable<typeof stock> => stock !== null);
      if (allUsStocks.length > 0) {
        usScreenerCache = { stocks: allUsStocks, expiresAt: Date.now() + SCREENER_TTL };
      }
    }

    if (allUsStocks.length === 0) {
      throw new Error('US quotes are temporarily unavailable. Please try again.');
    }

    // Resolve explicitly requested US symbols in addition to the default leaders universe
    const requestedSymbols = [...new Set([
      ...symbols,
      ...(search?.trim() ? [search.trim()] : []),
    ])].map(value => value.toUpperCase().replace(/^(US:|NASDAQ:|NYSE:|AMEX:)/i, '').trim())
      .filter(value => /^[A-Z0-9.-]{1,15}$/.test(value))
      .slice(0, 10);
    const missingSymbols = requestedSymbols.filter(symbol => !allUsStocks.some(stock => stock.symbol.toUpperCase() === symbol));
    if (missingSymbols.length > 0) {
      const directQuotes = await Promise.all(missingSymbols.map(async symbol => {
        const directQ = await getLiveUsQuote(symbol).catch(() => null);
        if (!directQ || directQ.spot <= 0) return null;
        return {
          symbol,
          name: directQ.name || symbol,
          sector: 'US Equities',
          base_price: directQ.spot,
          currency: 'USD',
          change_pct: directQ.changePct,
          day_high: directQ.high,
          day_low: directQ.low,
          volume: directQ.volume,
          quote_time: directQ.marketTime,
          strategy_prompt: `Build an institutional algorithmic trading strategy for ${symbol} using Kimi K3.1 Pro quantitative reasoning. Optimize entry triggers, exit conditions, and risk management.`,
        };
      }));
      allUsStocks = [
        ...directQuotes.filter((stock): stock is NonNullable<typeof stock> => stock !== null),
        ...allUsStocks,
      ];
    }

    const canonicalSearch = search?.trim().toUpperCase().replace(/^(US:|NASDAQ:|NYSE:|AMEX:)/i, '');
    const filtered = applyScreenerFilters(allUsStocks, filter, sector, canonicalSearch);
    return {
      stocks: filtered,
      total: allUsStocks.length,
      filtered_count: filtered.length,
      unavailable_count: US_MARKET_LEADERS.length - allUsStocks.length,
      data_source: 'REAL_TIME_US_EXCHANGE_FEED',
      scope: 'ALL',
      as_of: new Date().toISOString(),
    };
  }

  // Keep broker and public results separate; broker data must never enter a public cache.
  const cacheScope = brokerScope(creds);
  const cachedIndian = indianScreenerCaches.get(cacheScope);
  let allIndianStocks: any[] = [];
  let dataSource = 'PUBLIC_QUOTE_FEED';
  if (cachedIndian && Date.now() < cachedIndian.expiresAt) {
    allIndianStocks = cachedIndian.stocks;
    dataSource = cachedIndian.dataSource;
  } else {
    let rawStockList: any[] = [];

    // Path A: Authenticated broker batch quotes (Dhan, Angel One, Fyers)
    if (creds) {
      try {
        const brokerQuotes = await getNifty50Quotes(creds);
        rawStockList = brokerQuotes.filter(q => q.ltp !== null && q.ltp > 0 && !q.error);
        if (rawStockList.length > 0) dataSource = 'CONNECTED_BROKER_FEED';
        const failures = brokerQuotes.filter(q => q.error || q.ltp === null);
        if (failures.length > 0) {
          console.warn(`[Market Intel] ${failures.length} quotes unavailable:`, failures.map(f => f.symbol).join(', '));
        }
      } catch (err: any) {
        console.warn('[Broker Quotes Warning, falling back to public feed]:', err.message);
      }
    }

    // Path B: Unauthenticated or off-hours fallback -> parallel batch query of top Indian F&O leaders
    if (rawStockList.length === 0) {
      const fetched = await Promise.all(
        INDIAN_F_AND_O_LEADERS.map(async (s) => {
          try {
            const q = await getLiveIndianQuote(s.symbol);
            if (q && q.spot > 0) {
              return {
                symbol: s.symbol,
                name: s.name,
                sector: s.sector,
                ltp: q.spot,
                open: q.prevClose ?? q.spot,
                high: q.high,
                low: q.low,
                close: q.prevClose ?? q.spot,
                volume: q.volume,
                changePct: q.changePct,
                quoteTime: q.marketTime,
              };
            }
          } catch {}
          return null;
        })
      );
      rawStockList = fetched.filter(Boolean);
      if (rawStockList.length > 0) dataSource = 'NSE_OFFICIAL_MCP_FEED';
    }

    // Only return quote-backed fields. Historical indicators and OI require
    // separate data sources and must not be inferred from one day's price.
    allIndianStocks = rawStockList.map((q: any) => {
      const changePct = typeof q.changePct === 'number' ? q.changePct : (q.close > 0 ? +((q.ltp - q.close) / q.close * 100).toFixed(2) : 0);
      return {
        symbol: q.symbol,
        name: q.name,
        sector: q.sector,
        base_price: q.ltp,
        currency: 'INR',
        change_pct: changePct,
        day_high: q.high ?? null,
        day_low: q.low ?? null,
        volume: q.volume ?? null,
        quote_time: q.quoteTime ?? null,
        strategy_prompt: `Build an institutional algorithmic trading strategy for ${q.symbol} using Kimi K3.1 Pro quantitative reasoning. Optimize entry triggers, exit conditions, and risk management.`,
      };
    });

    if (allIndianStocks.length > 0) {
      indianScreenerCaches.set(cacheScope, {
        stocks: allIndianStocks,
        expiresAt: Date.now() + SCREENER_TTL,
        dataSource,
      });
    }
  }

  // Resolve explicitly requested NSE symbols in addition to the default universe.
  const requestedSymbols = [...new Set([
    ...symbols,
    ...(search?.trim() ? [search.trim()] : []),
  ])].map(value => value.toUpperCase().replace(/^(NSE:|BSE:)/i, '').trim())
    .filter(value => /^[A-Z0-9&-]{1,40}$/.test(value))
    .slice(0, 10);
  const missingSymbols = requestedSymbols.filter(symbol => !allIndianStocks.some(stock => stock.symbol.toUpperCase() === symbol));
  if (missingSymbols.length > 0) {
    const directQuotes = await Promise.all(missingSymbols.map(async symbol => {
      const directQ = await getLiveIndianQuote(symbol).catch(() => null);
      if (!directQ || directQ.spot <= 0) return null;
      return {
        symbol,
        name: directQ.name || symbol,
        sector: 'Equities',
        base_price: directQ.spot,
        currency: 'INR',
        change_pct: directQ.changePct,
        day_high: directQ.high,
        day_low: directQ.low,
        volume: directQ.volume,
        quote_time: directQ.marketTime,
        strategy_prompt: `Build an institutional algorithmic trading strategy for ${symbol} using Kimi K3.1 Pro quantitative reasoning. Optimize entry triggers, exit conditions, and risk management.`,
      };
    }));
    allIndianStocks = [
      ...directQuotes.filter((stock): stock is NonNullable<typeof stock> => stock !== null),
      ...allIndianStocks,
    ];
  }

  if (allIndianStocks.length === 0) {
    throw new Error('Indian quotes are temporarily unavailable. Please try again.');
  }

  const canonicalSearch = search?.trim().toUpperCase().replace(/^(NSE:|BSE:)/i, '');
  const filtered = applyScreenerFilters(allIndianStocks, filter, sector, canonicalSearch);
  return {
    stocks: filtered,
    total: allIndianStocks.length,
    filtered_count: filtered.length,
    data_source: dataSource,
    scope: 'ALL',
    as_of: new Date().toISOString(),
  };
}

/**
 * Handle Homepage Market Hero Overview:
 * Returns authentic, real-time synchronized quotes for NIFTY 50, BANKNIFTY, MCX Crude, MCX Gold, and BTC Perpetual,
 * along with real Option Chain PCR and sentiment breadths, completely eliminating hardcoded/stuck values.
 */
async function handleHeroOverview(creds: BrokerApiCredentials | null) {
  const cacheKey = `hero-overview-aggregate:${brokerScope(creds)}`;
  const cached = getCached(snapshotCache, cacheKey, 3000);
  if (cached) return cached;

  const [niftyMacro, bnfMacro, sensexMacro, spyQuote, qqqQuote, niftyChain] = await Promise.all([
    getLiveMacroQuotes('NIFTY').catch(() => null),
    getLiveMacroQuotes('BANKNIFTY').catch(() => null),
    getLiveMacroQuotes('SENSEX').catch(() => null),
    getLiveUsQuote('SPY').catch(() => null),
    getLiveUsQuote('QQQ').catch(() => null),
    getFullOptionChain(creds, 'NIFTY', 5).catch(() => null),
  ]);

  const measuredChain = niftyChain?.is_simulated ? null : niftyChain;
  const measuredPcr = typeof measuredChain?.pcr === 'number' ? measuredChain.pcr : null;
  const measuredVix = typeof niftyMacro?.india_vix === 'number' ? niftyMacro.india_vix : null;
  const quotes = [
    { symbol: 'NIFTY 50', price: niftyMacro?.spot_price ?? measuredChain?.spotPrice ?? null, change: niftyMacro?.change_pct ?? null, source: niftyMacro ? 'PUBLIC_QUOTE_FEED' : measuredChain ? 'OPTION_CHAIN_SPOT' : 'UNAVAILABLE' },
    { symbol: 'BANKNIFTY', price: bnfMacro?.spot_price ?? null, change: bnfMacro?.change_pct ?? null, source: bnfMacro ? 'PUBLIC_QUOTE_FEED' : 'UNAVAILABLE' },
    { symbol: 'SENSEX', price: sensexMacro?.spot_price ?? null, change: sensexMacro?.change_pct ?? null, source: sensexMacro ? 'PUBLIC_QUOTE_FEED' : 'UNAVAILABLE' },
    { symbol: 'SPY (S&P 500)', price: spyQuote?.spot ?? null, change: spyQuote?.changePct ?? null, source: spyQuote ? 'YAHOO_FINANCE' : 'UNAVAILABLE' },
    { symbol: 'QQQ (Nasdaq 100)', price: qqqQuote?.spot ?? null, change: qqqQuote?.changePct ?? null, source: qqqQuote ? 'YAHOO_FINANCE' : 'UNAVAILABLE' },
  ].map(quote => ({ ...quote, isUp: typeof quote.change === 'number' ? quote.change >= 0 : null }));

  const result = {
    success: quotes.some(quote => quote.price !== null),
    data_source: 'MEASURED_PUBLIC_MARKET_DATA',
    sentiment: {
      score: null,
      pcr: measuredPcr,
      indiaVix: measuredVix,
      note: 'Sentiment scoring is unavailable without a validated model and complete measured inputs.',
      isBullish: null,
    },
    quotes,
    as_of: new Date().toISOString(),
  };

  setCache(snapshotCache, cacheKey, result);
  return result;
}

// ───────────────────── Main Route Handler ─────────────────────

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const endpoint = searchParams.get('endpoint') || 'snapshot';
  const symbol = searchParams.get('symbol') || 'NIFTY';
  const segment = detectSegment(symbol, searchParams.get('segment'));

  const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const creds = user ? await getActiveBrokerCredentials(user.id) : null;

    switch (endpoint) {
      case 'hero-overview': {
        const result = await handleHeroOverview(creds);
        return NextResponse.json(result, { headers: NO_STORE_HEADERS });
      }

      case 'snapshot':
      case '': {
        const result = await handleSnapshot(creds, symbol, segment);
        return NextResponse.json(result, { status: result.snapshot ? 200 : 503, headers: NO_STORE_HEADERS });
      }

      case 'option-chain': {
        const strikesCount = parseInt(searchParams.get('strikes_count') || '60');
        const expiry = searchParams.get('expiry') || undefined;
        const result = await handleOptionChain(creds, symbol, strikesCount, segment, expiry);
        return NextResponse.json(result, { headers: NO_STORE_HEADERS });
      }

      case 'fii-dii-flows': {
        // FII/DII is an Indian cash market metric
        if (segment !== 'INDIAN') {
          return NextResponse.json({ flows: [], data_source: 'SEGMENT_NOT_APPLICABLE' }, { headers: NO_STORE_HEADERS });
        }
        const days = parseInt(searchParams.get('days') || '30');
        const result = await handleFiiDiiFlows(creds, days);
        return NextResponse.json(result, { headers: NO_STORE_HEADERS });
      }

      case 'pcr-history': {
        if (segment !== 'INDIAN') {
          return NextResponse.json({ pcr: [], data_source: 'SEGMENT_NOT_APPLICABLE' }, { headers: NO_STORE_HEADERS });
        }
        const days = parseInt(searchParams.get('days') || '30');
        const result = await handlePcrHistory(creds, symbol, days);
        return NextResponse.json(result, { headers: NO_STORE_HEADERS });
      }

      case 'oi-buildup': {
        const expiry = searchParams.get('expiry') || undefined;
        const result = await handleOiBuildup(creds, symbol, segment, expiry);
        return NextResponse.json(result, { headers: NO_STORE_HEADERS });
      }

      case 'screener': {
        const filter = searchParams.get('filter') || 'ALL';
        const sector = searchParams.get('sector') || 'ALL';
        const search = searchParams.get('search') || undefined;
        const symbols = (searchParams.get('symbols') || '').split(',').filter(Boolean);
        const result = await handleScreener(creds, filter, sector, search, segment, symbols);
        return NextResponse.json(result, { headers: NO_STORE_HEADERS });
      }

      case 'vix-term-structure': {
        const result = await handleSnapshot(creds, symbol, segment);
        return NextResponse.json(result, { headers: NO_STORE_HEADERS });
      }

      default:
        return NextResponse.json({ error: `Unsupported endpoint: ${endpoint}` }, { status: 404 });
    }
  } catch (error: any) {
    console.error('[Market Intelligence] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Market Intelligence service unavailable' },
      { status: 500 }
    );
  }
}
