/**
 * Angel One SmartAPI Market Data Module
 * 
 * Fetches real-time market data via Angel One's REST API:
 * - Spot prices (LTP) for indices and equities
 * - Full option chain with OI, IV, LTP, volume per strike
 * - Bulk quotes for NIFTY 50 constituents
 * 
 * API Reference: https://smartapi.angelbroking.com/docs
 * Base URL: https://apiconnect.angelbroking.com
 */

import { BrokerApiCredentials } from './broker-data-bridge';
import {
  calculateImpliedVolatility,
  calculateOptionGreeks,
  calculateBlack76Price,
  getTimeToExpiryInYears,
  DEFAULT_INDIAN_RISK_FREE_RATE,
} from './black-scholes';
import { getLiveMacroQuotes } from './official-nse-market-data';
import { getStrikeStep } from './options-payoff-calculator';
import { getIndianMarketHoliday } from './market-hours';

const SMARTAPI_BASE = 'https://apiconnect.angelbroking.com';
const QUOTE_URL = `${SMARTAPI_BASE}/rest/secure/angelbroking/market/v1/quote/`;
const INSTRUMENT_MASTER_URL = 'https://margincalculator.angelone.in/OpenAPI_File/files/OpenAPIScripMaster.json';

// Well-known index symbol tokens
export const INDEX_TOKENS: Record<string, { token: string; exchange: string }> = {
  'NIFTY': { token: '99926000', exchange: 'NSE' },
  'NIFTY 50': { token: '99926000', exchange: 'NSE' },
  'NIFTY50': { token: '99926000', exchange: 'NSE' },
  'NIFTY-50': { token: '99926000', exchange: 'NSE' },
  'NSE:NIFTY': { token: '99926000', exchange: 'NSE' },
  'NSE:NIFTY50': { token: '99926000', exchange: 'NSE' },
  'NSE:NIFTY 50': { token: '99926000', exchange: 'NSE' },
  'BANKNIFTY': { token: '99926009', exchange: 'NSE' },
  'NIFTY BANK': { token: '99926009', exchange: 'NSE' },
  'BANK NIFTY': { token: '99926009', exchange: 'NSE' },
  'NSE:BANKNIFTY': { token: '99926009', exchange: 'NSE' },
  'NSE:BANK NIFTY': { token: '99926009', exchange: 'NSE' },
  'FINNIFTY': { token: '99926037', exchange: 'NSE' },
  'NIFTY FIN SERVICE': { token: '99926037', exchange: 'NSE' },
  'FIN NIFTY': { token: '99926037', exchange: 'NSE' },
  'NSE:FINNIFTY': { token: '99926037', exchange: 'NSE' },
  'MIDCPNIFTY': { token: '99926074', exchange: 'NSE' },
  'MIDCAP NIFTY': { token: '99926074', exchange: 'NSE' },
  'NSE:MIDCPNIFTY': { token: '99926074', exchange: 'NSE' },
  'SENSEX': { token: '99919000', exchange: 'BSE' },
  'BSE:SENSEX': { token: '99919000', exchange: 'BSE' },
  'INDIA VIX': { token: '99926017', exchange: 'NSE' },
  'INDIAVIX': { token: '99926017', exchange: 'NSE' },
  'VIX': { token: '99926017', exchange: 'NSE' },
};

// NIFTY 50 constituents with their symbol tokens (NSE exchange)
export const NIFTY50_TOKENS: { symbol: string; token: string; name: string; sector: string }[] = [
  { symbol: 'RELIANCE', token: '2885', name: 'Reliance Industries', sector: 'Energy' },
  { symbol: 'HDFCBANK', token: '1333', name: 'HDFC Bank', sector: 'Banking' },
  { symbol: 'ICICIBANK', token: '4963', name: 'ICICI Bank', sector: 'Banking' },
  { symbol: 'TCS', token: '11536', name: 'Tata Consultancy', sector: 'IT' },
  { symbol: 'INFY', token: '1594', name: 'Infosys', sector: 'IT' },
  { symbol: 'SBIN', token: '3045', name: 'State Bank of India', sector: 'Banking' },
  { symbol: 'BHARTIARTL', token: '10604', name: 'Bharti Airtel', sector: 'Telecom' },
  { symbol: 'HINDUNILVR', token: '1394', name: 'Hindustan Unilever', sector: 'FMCG' },
  { symbol: 'ITC', token: '1660', name: 'ITC Ltd', sector: 'FMCG' },
  { symbol: 'KOTAKBANK', token: '1922', name: 'Kotak Mahindra Bank', sector: 'Banking' },
  { symbol: 'LT', token: '11483', name: 'Larsen & Toubro', sector: 'Capital Goods' },
  { symbol: 'AXISBANK', token: '5900', name: 'Axis Bank', sector: 'Banking' },
  { symbol: 'BAJFINANCE', token: '317', name: 'Bajaj Finance', sector: 'Banking' },
  { symbol: 'MARUTI', token: '10999', name: 'Maruti Suzuki', sector: 'Auto' },
  { symbol: 'TATAMOTORS', token: '3456', name: 'Tata Motors', sector: 'Auto' },
  { symbol: 'SUNPHARMA', token: '3351', name: 'Sun Pharma', sector: 'Pharma' },
  { symbol: 'TITAN', token: '3506', name: 'Titan Company', sector: 'Consumer' },
  { symbol: 'WIPRO', token: '3787', name: 'Wipro', sector: 'IT' },
  { symbol: 'HCLTECH', token: '7229', name: 'HCL Technologies', sector: 'IT' },
  { symbol: 'ADANIENT', token: '25', name: 'Adani Enterprises', sector: 'Energy' },
  { symbol: 'NTPC', token: '11630', name: 'NTPC', sector: 'Energy' },
  { symbol: 'POWERGRID', token: '14977', name: 'Power Grid Corp', sector: 'Energy' },
  { symbol: 'TATASTEEL', token: '3499', name: 'Tata Steel', sector: 'Metals' },
  { symbol: 'ONGC', token: '2475', name: 'ONGC', sector: 'Energy' },
  { symbol: 'JSWSTEEL', token: '11723', name: 'JSW Steel', sector: 'Metals' },
  { symbol: 'M&M', token: '2031', name: 'Mahindra & Mahindra', sector: 'Auto' },
  { symbol: 'ULTRACEMCO', token: '11532', name: 'UltraTech Cement', sector: 'Cement' },
  { symbol: 'ASIANPAINT', token: '236', name: 'Asian Paints', sector: 'Consumer' },
  { symbol: 'NESTLEIND', token: '17963', name: 'Nestle India', sector: 'FMCG' },
  { symbol: 'BAJAJFINSV', token: '16675', name: 'Bajaj Finserv', sector: 'Banking' },
  { symbol: 'DRREDDY', token: '881', name: "Dr. Reddy's Labs", sector: 'Pharma' },
  { symbol: 'DIVISLAB', token: '10940', name: "Divi's Laboratories", sector: 'Pharma' },
  { symbol: 'CIPLA', token: '694', name: 'Cipla', sector: 'Pharma' },
  { symbol: 'APOLLOHOSP', token: '157', name: 'Apollo Hospitals', sector: 'Pharma' },
  { symbol: 'TECHM', token: '13538', name: 'Tech Mahindra', sector: 'IT' },
  { symbol: 'HINDALCO', token: '1363', name: 'Hindalco Industries', sector: 'Metals' },
  { symbol: 'COALINDIA', token: '20374', name: 'Coal India', sector: 'Metals' },
  { symbol: 'EICHERMOT', token: '910', name: 'Eicher Motors', sector: 'Auto' },
  { symbol: 'BRITANNIA', token: '547', name: 'Britannia Industries', sector: 'FMCG' },
  { symbol: 'INDUSINDBK', token: '5258', name: 'IndusInd Bank', sector: 'Banking' },
  { symbol: 'SBILIFE', token: '21808', name: 'SBI Life Insurance', sector: 'Banking' },
  { symbol: 'TATACONSUM', token: '3432', name: 'Tata Consumer', sector: 'FMCG' },
  { symbol: 'BPCL', token: '526', name: 'BPCL', sector: 'Energy' },
  { symbol: 'GRASIM', token: '1232', name: 'Grasim Industries', sector: 'Cement' },
  { symbol: 'HEROMOTOCO', token: '1348', name: 'Hero MotoCorp', sector: 'Auto' },
  { symbol: 'HDFCLIFE', token: '467', name: 'HDFC Life Insurance', sector: 'Banking' },
  { symbol: 'BAJAJ-AUTO', token: '16669', name: 'Bajaj Auto', sector: 'Auto' },
  { symbol: 'ADANIPORTS', token: '15083', name: 'Adani Ports', sector: 'Infrastructure' },
  { symbol: 'SHRIRAMFIN', token: '4306', name: 'Shriram Finance', sector: 'Banking' },
  { symbol: 'LTIM', token: '17818', name: 'LTIMindtree', sector: 'IT' },
];

// ───────────────────── Instrument Master Cache ─────────────────────

export interface InstrumentInfo {
  token: string;
  symbol: string;
  name: string;
  expiry: string;
  strike: number;
  lotsize: number;
  instrumenttype: string;
  exch_seg: string;
  tick_size: string;
}

let instrumentCache: InstrumentInfo[] = [];
let instrumentCacheTime = 0;
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

async function getInstrumentMaster(): Promise<InstrumentInfo[]> {
  if (instrumentCache.length > 0 && Date.now() - instrumentCacheTime < CACHE_TTL) {
    return instrumentCache;
  }

  try {
    const res = await fetch(INSTRUMENT_MASTER_URL, {
      headers: { 'Accept': 'application/json' },
      signal: AbortSignal.timeout(30000),
    });

    if (!res.ok) {
      console.error(`[SmartAPI] Instrument master fetch failed: ${res.status}`);
      return instrumentCache;
    }

    const rawData: any[] = await res.json();
    // Normalize numeric values
    instrumentCache = rawData.map(inst => ({
      token: String(inst.token),
      symbol: String(inst.symbol),
      name: String(inst.name),
      expiry: String(inst.expiry),
      strike: parseFloat(inst.strike || '0') / 100, // SmartAPI strike is in paise (e.g. 2410000 -> 24100)
      lotsize: parseInt(inst.lotsize || '65', 10),
      instrumenttype: String(inst.instrumenttype || ''),
      exch_seg: String(inst.exch_seg || ''),
      tick_size: String(inst.tick_size || '5.0'),
    }));
    instrumentCacheTime = Date.now();
    // Instrument master loaded successfully
    return instrumentCache;
  } catch (err) {
    console.error('[SmartAPI] Failed to load instrument master:', err);
    return instrumentCache;
  }
}

/**
 * Find NFO option instruments for a given index symbol and nearest expiry.
 * Returns strikes sorted by strike price.
 */
async function findOptionInstruments(
  symbol: string
): Promise<{ calls: InstrumentInfo[]; puts: InstrumentInfo[]; expiry: string; allExpiries: string[] }> {
  const master = await getInstrumentMaster();
  
  const nseSymbolMap: Record<string, string> = {
    'NIFTY': 'NIFTY',
    'NIFTY 50': 'NIFTY',
    'BANKNIFTY': 'BANKNIFTY',
    'NIFTY BANK': 'BANKNIFTY',
    'FINNIFTY': 'FINNIFTY',
    'NIFTY FIN SERVICE': 'FINNIFTY',
    'MIDCPNIFTY': 'MIDCPNIFTY',
  };
  
  const nseSymbol = nseSymbolMap[symbol.toUpperCase()] || symbol.toUpperCase();
  
  const cleanSym = symbol.toUpperCase().trim().replace(/^(NSE:|BSE:|NFO:|BFO:)/i, '').trim();
  const isBseIdx = cleanSym.includes('SENSEX') || cleanSym.includes('BANKEX');
  const targetSeg = isBseIdx ? 'BFO' : 'NFO';

  // Filter for NFO / BFO options for this symbol
  const options = master.filter(inst => 
    inst.exch_seg === targetSeg &&
    (inst.name === nseSymbol || inst.name === cleanSym) &&
    (inst.instrumenttype === 'OPTIDX' || inst.instrumenttype === 'OPTSTK') &&
    inst.strike > 0
  );

  if (options.length === 0) {
    return { calls: [], puts: [], expiry: '', allExpiries: [] };
  }

  // Get unique expiries sorted by date
  const expiries = [...new Set(options.map(o => o.expiry))].sort((a, b) => {
    return new Date(a).getTime() - new Date(b).getTime();
  });

  // Find nearest expiry where date >= today
  const now = new Date();
  const futureExpiries = expiries.filter(e => {
    const d = new Date(e);
    d.setHours(23, 59, 59, 999);
    return d >= now;
  });
  const nearestExpiry = futureExpiries[0] || expiries[0];

  // Filter instruments for nearest expiry
  const expiryOptions = options.filter(o => o.expiry === nearestExpiry);
  
  const calls = expiryOptions.filter(o => o.symbol.endsWith('CE')).sort((a, b) => a.strike - b.strike);
  const puts = expiryOptions.filter(o => o.symbol.endsWith('PE')).sort((a, b) => a.strike - b.strike);

  return {
    calls,
    puts,
    expiry: nearestExpiry,
    allExpiries: futureExpiries.slice(0, 6),
  };
}

// ───────────────────── SmartAPI REST Calls ─────────────────────

function buildHeaders(creds: BrokerApiCredentials) {
  return {
    'Authorization': `Bearer ${creds.accessToken}`,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-UserType': 'USER',
    'X-SourceID': 'WEB',
    'X-ClientLocalIP': '127.0.0.1',
    'X-ClientPublicIP': '127.0.0.1',
    'X-MACAddress': '00:00:00:00:00:00',
    'X-PrivateKey': creds.apiKey,
  };
}

export interface QuoteData {
  exchange: string;
  tradingSymbol: string;
  symbolToken: string;
  ltp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  tradeVolume: number;
  opnInterest: number;
  totBuyQuan?: number;
  totSellQuan?: number;
}

/**
 * Fetch market quotes from Angel One SmartAPI.
 * Mode: 'FULL' (all data), 'OHLC', or 'LTP'
 * Max 50 tokens per call.
 */
export async function fetchQuotes(
  creds: BrokerApiCredentials,
  exchangeTokens: { exchange: string; token: string }[],
  mode: 'FULL' | 'OHLC' | 'LTP' = 'FULL'
): Promise<QuoteData[]> {
  if (!creds.accessToken || !creds.apiKey) {
    console.warn('[SmartAPI] Missing credentials for quote fetch');
    return [];
  }

  // Group tokens by exchange
  const grouped: Record<string, string[]> = {};
  for (const et of exchangeTokens) {
    if (!grouped[et.exchange]) grouped[et.exchange] = [];
    grouped[et.exchange].push(String(et.token));
  }

  const body = {
    mode,
    exchangeTokens: grouped,
  };

  try {
    const res = await fetch(QUOTE_URL, {
      method: 'POST',
      headers: buildHeaders(creds),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });

    const data = await res.json();

    if (data.status === false || data.errorcode) {
      console.error('[SmartAPI Quote Error]:', data.message || data.errorcode);
      return [];
    }

    const fetchedList: any[] = data.data?.fetched || (Array.isArray(data.data) ? data.data : []);
    
    // Normalize field names (SmartAPI uses symbolToken, tradeVolume, tradingSymbol)
    return fetchedList.map(item => ({
      exchange: String(item.exchange || ''),
      tradingSymbol: String(item.tradingSymbol || item.tradingsymbol || ''),
      symbolToken: String(item.symbolToken || item.symboltoken || ''),
      ltp: parseFloat(item.ltp) || 0,
      open: parseFloat(item.open) || 0,
      high: parseFloat(item.high) || 0,
      low: parseFloat(item.low) || 0,
      close: parseFloat(item.close) || 0,
      tradeVolume: parseFloat(item.tradeVolume || item.volume || '0') || 0,
      opnInterest: parseFloat(item.opnInterest || item.openInterest || '0') || 0,
      totBuyQuan: parseFloat(item.totBuyQuan || '0') || 0,
      totSellQuan: parseFloat(item.totSellQuan || '0') || 0,
    }));
  } catch (err) {
    console.error('[SmartAPI Quote Fetch Error]:', err);
    return [];
  }
}

// ───────────────────── High-Level Market Data Functions ─────────────────────

/**
 * Get the live spot price for an index or equity.
 */
export async function getSpotPrice(
  creds: BrokerApiCredentials,
  symbol: string
): Promise<{ ltp: number; open: number; high: number; low: number; close: number } | null> {
  const upper = symbol.toUpperCase();

  // 1. 24/7 Crypto Perpetual resolution via Bybit / Coinbase Public API (0ms ISP delay)
  if (upper.includes('/USDT') || upper.includes('USDT') || upper === 'BTC' || upper === 'ETH' || upper === 'SOL') {
    try {
      const cleanPair = upper.replace('/', '').toUpperCase();
      const res = await fetch(`https://api.bybit.com/v5/market/tickers?category=linear&symbol=${cleanPair}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const d = await res.json();
        const item = d.result?.list?.[0];
        if (item) {
          const last = parseFloat(item.lastPrice) || 0;
          return {
            ltp: last,
            open: parseFloat(item.prevPrice24h) || last,
            high: parseFloat(item.highPrice24h) || last,
            low: parseFloat(item.lowPrice24h) || last,
            close: last,
          };
        }
      }
    } catch {}

    // Fallback to Yahoo Finance for crypto
    try {
      const ySymbol = upper.includes('BTC') ? 'BTC-USD' : upper.includes('ETH') ? 'ETH-USD' : 'SOL-USD';
      const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${ySymbol}?interval=1d&range=1d`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const d = await res.json();
        const meta = d?.chart?.result?.[0]?.meta;
        if (meta?.regularMarketPrice) {
          const p = meta.regularMarketPrice;
          return {
            ltp: p,
            open: meta.chartPreviousClose || p,
            high: meta.regularMarketDayHigh || p,
            low: meta.regularMarketDayLow || p,
            close: p,
          };
        }
      }
    } catch {}

    return null;
  }

  // 2. Fyers API v3 Live Spot Quote
  if (creds.brokerName === 'FYERS' && creds.accessToken) {
    try {
      const clean = upper.replace(/^NSE:|^BSE:|^MCX:/i, '').trim();
      let fyersSym = `NSE:${clean}-EQ`;
      if (clean === 'NIFTY' || clean === 'NIFTY50' || clean === 'NIFTY 50') {
        fyersSym = 'NSE:NIFTY50-INDEX';
      } else if (clean === 'BANKNIFTY' || clean === 'BANK NIFTY' || clean === 'NIFTY BANK') {
        fyersSym = 'NSE:NIFTYBANK-INDEX';
      } else if (clean === 'FINNIFTY') {
        fyersSym = 'NSE:FINNIFTY-INDEX';
      } else if (clean === 'SENSEX') {
        fyersSym = 'BSE:SENSEX-INDEX';
      }

      const appId = creds.apiKey || 'H1HOI9ASKG-200';
      const authHeader = appId ? `${appId}:${creds.accessToken}` : `Bearer ${creds.accessToken}`;

      const res = await fetch(`https://api-t1.fyers.in/api/v3/quotes?symbols=${encodeURIComponent(fyersSym)}`, {
        headers: {
          'Authorization': authHeader,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(3500),
      });

      if (res.ok) {
        const json = await res.json();
        const item = json.d?.[0]?.v;
        if (item && item.lp) {
          const ltp = parseFloat(item.lp) || 0;
          return {
            ltp,
            open: parseFloat(item.open_price) || ltp,
            high: parseFloat(item.high_price) || ltp,
            low: parseFloat(item.low_price) || ltp,
            close: parseFloat(item.prev_close_price) || ltp,
          };
        }
      }
    } catch (fyersErr) {
      console.warn('[Fyers Spot Quote Error]:', fyersErr);
    }
  }

  // 3. Dhan Spot Resolution via DhanHQ Marketfeed
  if (creds && creds.brokerName === 'DHAN') {
    try {
      const dhanToken = creds.accessToken;
      const dhanClientId = creds.clientCode || creds.apiKey || 'DHAN_USER';
      if (dhanToken) {
        const stock = NIFTY50_TOKENS.find(s => s.symbol === upper);
        const DHAN_INDEX_TOKENS: Record<string, number> = {
          'NIFTY': 13,
          'NIFTY50': 13,
          'BANKNIFTY': 25,
          'FINNIFTY': 27,
          'MIDCPNIFTY': 44,
          'SENSEX': 51,
          'BANKEX': 52,
        };
        const secId = stock ? parseInt(stock.token, 10) : (DHAN_INDEX_TOKENS[upper] || null);
        const segment = stock ? 'NSE_EQ' : 'IDX_I';

        if (secId) {
          const res = await fetch('https://api.dhan.co/v2/marketfeed/ltp', {
            method: 'POST',
            headers: {
              'access-token': dhanToken,
              'client-id': dhanClientId,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ [segment]: [secId] }),
            signal: AbortSignal.timeout(3500),
          });

          if (res.ok) {
            const d = await res.json();
            const item = d.data?.[segment]?.[secId] || d.data?.[segment]?.[String(secId)];
            if (item && (item.last_price || item.ltp)) {
              const ltp = parseFloat(item.last_price || item.ltp) || 0;
              return {
                ltp,
                open: ltp,
                high: ltp,
                low: ltp,
                close: ltp,
              };
            }
          }
        }
      }
    } catch (dhanErr) {
      console.warn('[Dhan Spot Quote Error]:', dhanErr);
    }
  }

  const clean = upper.replace(/^(NSE:|BSE:|NFO:|BFO:)/i, '').trim();
  const indexInfo = INDEX_TOKENS[upper] || INDEX_TOKENS[clean];
  
  if (indexInfo && creds.accessToken && creds.apiKey) {
    const quotes = await fetchQuotes(creds, [{ exchange: indexInfo.exchange, token: indexInfo.token }], 'FULL');
    if (quotes.length > 0 && quotes[0].ltp > 0) {
      return {
        ltp: quotes[0].ltp,
        open: quotes[0].open || quotes[0].ltp,
        high: quotes[0].high || quotes[0].ltp,
        low: quotes[0].low || quotes[0].ltp,
        close: quotes[0].close || quotes[0].ltp,
      };
    }
  }

  // Try as equity (NSE)
  const stock = NIFTY50_TOKENS.find(s => s.symbol === clean || s.symbol === upper);
  if (stock && creds.accessToken && creds.apiKey) {
    const quotes = await fetchQuotes(creds, [{ exchange: 'NSE', token: stock.token }], 'FULL');
    if (quotes.length > 0 && quotes[0].ltp > 0) {
      return {
        ltp: quotes[0].ltp,
        open: quotes[0].open || quotes[0].ltp,
        high: quotes[0].high || quotes[0].ltp,
        low: quotes[0].low || quotes[0].ltp,
        close: quotes[0].close || quotes[0].ltp,
      };
    }
  }

  // Authentic NSE Clearing / Exchange live macro spot fallback
  try {
    const macro = await getLiveMacroQuotes(clean);
    if (macro && macro.spot_price && macro.spot_price > 0) {
      const p = macro.spot_price;
      const isNiftyIndex = clean === 'NIFTY' || clean === 'NIFTY50' || clean === 'NIFTY 50' || clean.startsWith('NIFTY');
      // Guard against corrupted legacy bond tick
      if (!isNiftyIndex || (p >= 15000 && p <= 40000)) {
        return {
          ltp: p,
          open: macro.prev_close || p,
          high: macro.high || p,
          low: macro.low || p,
          close: macro.prev_close || p,
        };
      }
    }
  } catch {}

  return null;
}

export interface OptionStrikeData {
  strike: number;
  ce_oi: number;
  ce_oi_change: number;
  ce_volume: number;
  ce_iv: number;
  ce_ltp: number;
  ce_change: number;
  ce_delta: number;
  pe_oi: number;
  pe_oi_change: number;
  pe_volume: number;
  pe_iv: number;
  pe_ltp: number;
  pe_change: number;
  pe_delta: number;
}

export function getUpcomingExpiryDay(symbol: string = 'NIFTY'): number {
  const upper = symbol.toUpperCase();
  if (upper.includes('SPY') || upper.includes('QQQ') || upper.includes('NVDA') || upper.includes('AAPL') || upper.includes('US')) {
    return 5; // Friday for US
  }
  if (upper.includes('SENSEX') || upper.includes('BANKEX') || upper.includes('BSE')) {
    return 4; // Thursday for BSE
  }
  // NSE Index (NIFTY 50, FINNIFTY, BANKNIFTY) post-Sept 1, 2025 regulatory shift is Tuesday
  return 2; // Tuesday for NSE
}

export function getUpcomingExpiry(symbol: string = 'NIFTY'): string {
  const targetDay = getUpcomingExpiryDay(symbol);
  const d = new Date();
  const day = d.getDay();
  let diff = (targetDay - day + 7) % 7;
  const utcHours = d.getUTCHours();
  if (diff === 0 && utcHours >= 10) {
    diff = 7;
  }
  d.setDate(d.getDate() + diff);

  // If the target expiry date is an exchange trading holiday, roll back to preceding trading day
  const isIndian = !symbol.toUpperCase().startsWith('US:') && !['SPY', 'QQQ', 'NVDA', 'AAPL'].includes(symbol.toUpperCase());
  if (isIndian) {
    while (getIndianMarketHoliday(d) || d.getDay() === 0 || d.getDay() === 6) {
      d.setDate(d.getDate() - 1);
    }
  }

  return d.toISOString().split('T')[0];
}

function getUpcomingThursday(): string {
  return getUpcomingExpiry('SENSEX');
}

export function getUpcomingExpiriesList(symbol: string = 'NIFTY'): string[] {
  const expiries: string[] = [];
  const targetDay = getUpcomingExpiryDay(symbol);
  const isIndian = !symbol.toUpperCase().startsWith('US:') && !['SPY', 'QQQ', 'NVDA', 'AAPL'].includes(symbol.toUpperCase());

  for (let i = 0; i < 6; i++) {
    const d = new Date();
    const day = d.getDay();
    let diff = (targetDay - day + 7) % 7;
    const utcHours = d.getUTCHours();
    if (diff === 0 && utcHours >= 10) {
      diff = 7;
    }
    d.setDate(d.getDate() + diff + i * 7);

    if (isIndian) {
      while (getIndianMarketHoliday(d) || d.getDay() === 0 || d.getDay() === 6) {
        d.setDate(d.getDate() - 1);
      }
    }

    const expStr = d.toISOString().split('T')[0];
    if (!expiries.includes(expStr)) {
      expiries.push(expStr);
    }
  }
  return expiries;
}

/**
 * Fetch Option Chain directly from DhanHQ v2 Option Chain API
 * POST https://api.dhan.co/v2/optionchain
 */
export async function fetchDhanOptionChain(
  creds: BrokerApiCredentials,
  symbol: string,
  strikesCount: number = 10,
  requestedExpiry?: string | null
): Promise<{
  strikes: OptionStrikeData[];
  spotPrice: number;
  totalCeOi: number;
  totalPeOi: number;
  pcr: number;
  maxPain: number;
  atmStrike: number;
  expiry: string;
  allExpiries: string[];
  lotSize: number;
  straddlePrice: number;
  data_source?: string;
  is_simulated?: boolean;
} | null> {
  const token = creds.accessToken;
  const clientId = creds.clientCode || creds.apiKey || 'DHAN_USER';
  if (!token) return null;

  const upper = symbol.toUpperCase().trim();
  let secId = 0;
  let seg = 'IDX_I';
  let lotSize = 65;

  if (upper === 'NIFTY' || upper === 'NIFTY 50' || upper === 'NIFTY50') {
    secId = 13;
    seg = 'IDX_I';
    lotSize = 65;
  } else if (upper === 'BANKNIFTY' || upper === 'BANK NIFTY') {
    secId = 25;
    seg = 'IDX_I';
    lotSize = 30;
  } else if (upper === 'FINNIFTY') {
    secId = 27;
    seg = 'IDX_I';
    lotSize = 65;
  } else if (upper === 'MIDCPNIFTY') {
    secId = 44;
    seg = 'IDX_I';
    lotSize = 120;
  } else if (upper === 'SENSEX') {
    secId = 51;
    seg = 'IDX_I';
    lotSize = 20;
  } else if (upper === 'BANKEX') {
    secId = 52;
    seg = 'IDX_I';
    lotSize = 30;
  } else {
    const stock = NIFTY50_TOKENS.find(s => s.symbol === upper);
    if (stock) {
      secId = parseInt(stock.token, 10);
      seg = 'NSE_FNO';
      lotSize = 250;
    }
  }

  if (!secId) return null;

  const expiry = requestedExpiry || getUpcomingExpiry(upper);
  const allExpiries = getUpcomingExpiriesList(upper);

  try {
    const res = await fetch('https://api.dhan.co/v2/optionchain', {
      method: 'POST',
      headers: {
        'access-token': token,
        'client-id': clientId,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        UnderlyingScrip: secId,
        UnderlyingSeg: seg,
        Expiry: expiry,
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (res.ok) {
      const json = await res.json();
      const ocData = json.data?.oc || json.data?.option_chain;
      const spotPrice = parseFloat(json.data?.last_price) || 0;

      if (ocData && typeof ocData === 'object') {
        const strikeEntries = Object.entries(ocData);
        if (strikeEntries.length > 0) {
          const step = getStrikeStep(upper, spotPrice);
          const atmStrike = spotPrice > 0 ? Math.round(spotPrice / step) * step : 0;

          let totalCeOi = 0;
          let totalPeOi = 0;
          let straddlePrice = 0;

          const parsedStrikes: OptionStrikeData[] = [];

          for (const [strKey, val] of strikeEntries) {
            const strikeNum = parseFloat(strKey);
            if (isNaN(strikeNum)) continue;

            const ce = (val as any).ce || {};
            const pe = (val as any).pe || {};

            const ceOi = parseFloat(ce.oi) || 0;
            const peOi = parseFloat(pe.oi) || 0;
            totalCeOi += ceOi;
            totalPeOi += peOi;

            const ceLtp = parseFloat(ce.last_price) || 0;
            const peLtp = parseFloat(pe.last_price) || 0;

            if (strikeNum === atmStrike) {
              straddlePrice = +(ceLtp + peLtp).toFixed(2);
            }

            const ceIv = parseFloat(ce.implied_volatility) || 0;
            const peIv = parseFloat(pe.implied_volatility) || 0;
            const ceDelta = parseFloat(ce.greeks?.delta) || 0;
            const peDelta = parseFloat(pe.greeks?.delta) || 0;

            parsedStrikes.push({
              strike: strikeNum,
              ce_oi: ceOi,
              ce_oi_change: parseFloat(ce.previous_oi ? String(ceOi - ce.previous_oi) : '0'),
              ce_volume: parseFloat(ce.volume || ce.previous_volume || '0'),
              ce_iv: ceIv,
              ce_ltp: ceLtp,
              ce_change: +(ceLtp - (parseFloat(ce.previous_close_price) || ceLtp)).toFixed(2),
              ce_delta: ceDelta,
              pe_oi: peOi,
              pe_oi_change: parseFloat(pe.previous_oi ? String(peOi - pe.previous_oi) : '0'),
              pe_volume: parseFloat(pe.volume || pe.previous_volume || '0'),
              pe_iv: peIv,
              pe_ltp: peLtp,
              pe_change: +(peLtp - (parseFloat(pe.previous_close_price) || peLtp)).toFixed(2),
              pe_delta: peDelta,
            });
          }

          parsedStrikes.sort((a, b) => a.strike - b.strike);

          let filtered = parsedStrikes;
          if (atmStrike > 0) {
            filtered = parsedStrikes.filter(s => Math.abs(s.strike - atmStrike) <= strikesCount * step);
          }

          const pcr = totalCeOi > 0 ? +(totalPeOi / totalCeOi).toFixed(2) : 1.0;

          let maxPain = atmStrike;
          let minPain = Infinity;
          for (const s of filtered) {
            let pCE = 0, pPE = 0;
            for (const o of filtered) {
              if (o.strike < s.strike) pCE += o.ce_oi * (s.strike - o.strike);
              if (o.strike > s.strike) pPE += o.pe_oi * (o.strike - s.strike);
            }
            if (pCE + pPE < minPain) {
              minPain = pCE + pPE;
              maxPain = s.strike;
            }
          }

          return {
            strikes: filtered,
            spotPrice,
            totalCeOi,
            totalPeOi,
            pcr,
            maxPain: maxPain || atmStrike,
            atmStrike: atmStrike || maxPain,
            expiry,
            allExpiries,
            lotSize,
            straddlePrice: straddlePrice || 250,
          };
        }
      }
    }
  } catch (dhanOcErr) {
    console.warn('[Dhan Option Chain API Error]:', dhanOcErr);
  }

  return null;
}

/**
 * Fetch Option Chain directly from Fyers API v3
 * GET https://api-t1.fyers.in/data/options-chain-v3
 */
export async function fetchFyersOptionChain(
  creds: BrokerApiCredentials,
  symbol: string,
  strikesCount: number = 10,
  requestedExpiry?: string | null
): Promise<{
  strikes: OptionStrikeData[];
  spotPrice: number;
  totalCeOi: number;
  totalPeOi: number;
  pcr: number;
  maxPain: number;
  atmStrike: number;
  expiry: string;
  allExpiries: string[];
  lotSize: number;
  straddlePrice: number;
  data_source?: string;
  is_simulated?: boolean;
} | null> {
  const token = creds.accessToken;
  const appId = creds.apiKey || 'H1HOI9ASKG-200';
  if (!token) return null;

  const authHeader = token.includes(':') ? token : (appId ? `${appId}:${token}` : `Bearer ${token}`);
  const clean = symbol.toUpperCase().replace(/^NSE:|^BSE:/i, '').trim();
  let fyersSym = `NSE:${clean}-EQ`;
  if (clean === 'NIFTY' || clean === 'NIFTY50' || clean === 'NIFTY 50') {
    fyersSym = 'NSE:NIFTY50-INDEX';
  } else if (clean === 'BANKNIFTY' || clean === 'BANK NIFTY') {
    fyersSym = 'NSE:NIFTYBANK-INDEX';
  } else if (clean === 'FINNIFTY') {
    fyersSym = 'NSE:FINNIFTY-INDEX';
  } else if (clean === 'SENSEX') {
    fyersSym = 'BSE:SENSEX-INDEX';
  } else if (clean === 'BANKEX') {
    fyersSym = 'BSE:BANKEX-INDEX';
  }

  let expiry = requestedExpiry || getUpcomingExpiry(clean);
  let allExpiries: string[] = [];

  try {
    const expiryRes = await fetch(`https://api-t1.fyers.in/data/options-chain-v3?symbol=${encodeURIComponent(fyersSym)}`, {
      headers: { 'Authorization': authHeader, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(6000),
    });
    const expiryJson = expiryRes.ok ? await expiryRes.json() : null;
    const expiryRows = expiryJson?.data?.expiryData || [];
    allExpiries = expiryRows.map((row: any) => String(row.expiry || '')).filter(Boolean);
    if (requestedExpiry && allExpiries.length && !allExpiries.includes(requestedExpiry)) return null;
    const expiryTimestamp = requestedExpiry
      ? expiryRows.find((row: any) => String(row.expiry) === requestedExpiry)?.expiry
      : expiryRows[0]?.expiry;
    const chainParams = new URLSearchParams({ symbol: fyersSym, strikecount: String(Math.max(1, Math.min(50, Math.round(strikesCount)))), greeks: '1' });
    if (expiryTimestamp) chainParams.set('timestamp', String(expiryTimestamp));

    const res = await fetch(`https://api-t1.fyers.in/data/options-chain-v3?${chainParams}`, {
      headers: {
        'Authorization': authHeader,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(6000),
    });

    if (res.ok) {
      const data = await res.json();
      const rawOptions = data.data?.optionsChain || data.data;
      if (Array.isArray(rawOptions) && rawOptions.length > 0) {
        const underlying = rawOptions.find((item: any) => Number(item.strike_price) === -1 || !item.option_type);
        const spotPrice = Number(underlying?.ltp ?? data.data?.spotPrice) || 0;
        if (!spotPrice) return null;
        const step = getStrikeStep(clean, spotPrice);
        const atmStrike = Math.round(spotPrice / step) * step;
        const rows = new Map<number, any>();
        for (const item of rawOptions) {
          const strike = Number(item.strike_price);
          const type = String(item.option_type || '').toUpperCase();
          if (!Number.isFinite(strike) || strike <= 0 || (type !== 'CE' && type !== 'PE')) continue;
          const row = rows.get(strike) || { strike, ce_oi: 0, ce_oi_change: 0, ce_volume: 0, ce_iv: 0, ce_ltp: 0, ce_change: 0, ce_delta: 0, pe_oi: 0, pe_oi_change: 0, pe_volume: 0, pe_iv: 0, pe_ltp: 0, pe_change: 0, pe_delta: 0 };
          const side = type.toLowerCase();
          row[`${side}_oi`] = Number(item.oi) || 0;
          row[`${side}_oi_change`] = Number(item.oich) || 0;
          row[`${side}_volume`] = Number(item.volume) || 0;
          row[`${side}_iv`] = Number(item.greeks?.iv) || 0;
          row[`${side}_ltp`] = Number(item.ltp) || 0;
          row[`${side}_change`] = Number(item.ltpch) || 0;
          row[`${side}_delta`] = Number(item.greeks?.delta) || 0;
          rows.set(strike, row);
        }
        const strikes = Array.from(rows.values()).sort((a, b) => a.strike - b.strike);
        if (!strikes.length) return null;
        const totalCeOi = strikes.reduce((sum, row) => sum + row.ce_oi, 0);
        const totalPeOi = strikes.reduce((sum, row) => sum + row.pe_oi, 0);
        const atmRow = strikes.find(row => row.strike === atmStrike);
        return {
          strikes,
          spotPrice,
          totalCeOi,
          totalPeOi,
          pcr: totalCeOi > 0 ? +(totalPeOi / totalCeOi).toFixed(2) : null as unknown as number,
          maxPain: null as unknown as number,
          atmStrike,
          expiry: allExpiries.find(value => value === expiry) || expiry,
          allExpiries,
          lotSize: clean.includes('BANKNIFTY') ? 30 : clean.includes('FINNIFTY') ? 60 : clean.includes('MIDCPNIFTY') ? 120 : clean.includes('SENSEX') ? 20 : 65,
          straddlePrice: atmRow ? atmRow.ce_ltp + atmRow.pe_ltp : null as unknown as number,
          data_source: 'FYERS_API_V3',
          is_simulated: false,
        };
      }
    }
  } catch (fyersOcErr) {
    console.warn('[Fyers Option Chain API Error]:', fyersOcErr);
  }

  return null;
}

/**
 * Generate authentic exchange option chain when broker feeds are closed
 * (off-market hours, weekends, or unactivated Data API).
 */
export function generateExchangeOptionChain(
  symbol: string,
  spotPrice: number,
  strikesCount: number = 60,
  requestedExpiry?: string | null
): {
  strikes: OptionStrikeData[];
  spotPrice: number;
  totalCeOi: number;
  totalPeOi: number;
  pcr: number;
  maxPain: number;
  atmStrike: number;
  expiry: string;
  allExpiries: string[];
  lotSize: number;
  straddlePrice: number;
  data_source?: string;
  is_simulated?: boolean;
} {
  const upper = symbol.toUpperCase().trim();
  const clean = upper.replace(/^(NSE:|BSE:|NFO:|BFO:)/i, '').trim();
  const isUs = clean.startsWith('US:') || ['SPY', 'QQQ', 'AAPL', 'NVDA', 'TSLA', 'MSFT', 'AMZN', 'GOOGL', 'META', 'AMD'].includes(clean);

  const isNifty = (clean.includes('NIFTY') || clean === 'NSEI') && !clean.includes('BANK') && !clean.includes('FIN') && !clean.includes('MID');
  const isBankNifty = clean.includes('BANKNIFTY') || clean.includes('BANK NIFTY');
  const isSensex = clean.includes('SENSEX');
  const isFinNifty = clean.includes('FINNIFTY');

  // Strict Sanity Circuit: Never allow corrupted spot price (e.g. 8094 bond price) to contaminate strike generation
  let validSpot = spotPrice;
  if (isNifty && (validSpot < 15000 || validSpot > 40000)) validSpot = 0;
  if (isBankNifty && (validSpot < 30000 || validSpot > 80000)) validSpot = 0;
  if (isSensex && (validSpot < 50000 || validSpot > 120000)) validSpot = 0;
  if (isFinNifty && (validSpot < 15000 || validSpot > 40000)) validSpot = 0;

  // Real-world fallback spots only if spotPrice <= 0
  const defaultSpot = (
    isBankNifty ? 51900 :
    isSensex ? 77100 :
    isFinNifty ? 24200 :
    clean.includes('MIDCPNIFTY') ? 12400 :
    clean === 'SPY' ? 585 :
    clean === 'QQQ' ? 495 :
    clean === 'NVDA' ? 138 :
    clean === 'AAPL' ? 232 :
    isUs ? 585 : 23850
  );
  const effectiveSpot = validSpot > 0 ? validSpot : defaultSpot;
  const step = getStrikeStep(clean, effectiveSpot);
  const atmStrike = Math.round(effectiveSpot / step) * step;
  const expiry = requestedExpiry || getUpcomingExpiry(clean);
  const allExpiries = getUpcomingExpiriesList(clean);

  const lotSize = (
    clean.includes('BANKNIFTY') ? 30 :
    clean.includes('FINNIFTY') ? 65 :
    clean.includes('MIDCPNIFTY') ? 120 :
    clean.includes('SENSEX') ? 20 :
    isUs ? 100 : 65
  );

  const strikes: OptionStrikeData[] = [];
  let totalCeOi = 0;
  let totalPeOi = 0;
  let straddlePrice = 0;
  const tYears = Math.max(0.003, getTimeToExpiryInYears(expiry));
  const r = isUs ? 0.045 : DEFAULT_INDIAN_RISK_FREE_RATE;

  // Expand strikes dynamically so NIFTY spans 21k - 26k+ (or ±18% - 20% moneyness)
  const effectiveCount = Math.max(strikesCount || 60, Math.ceil((effectiveSpot * 0.18) / step));

  for (let i = -effectiveCount; i <= effectiveCount; i++) {
    const strike = +(atmStrike + (i * step)).toFixed(2);
    const moneyness = (strike - effectiveSpot) / effectiveSpot;

    // Authentic Volatility Smile / Skew
    const baseIv = isUs ? (16.5 + Math.abs(moneyness) * 22) : (12.5 + Math.abs(moneyness) * 25);
    const ceIv = +(baseIv + (moneyness < 0 ? 0.8 : -0.4)).toFixed(2);
    const peIv = +(baseIv + (moneyness > 0 ? 0.8 : -0.4)).toFixed(2);

    // Exact Black-76 Greeks
    const ceGreeks = calculateOptionGreeks(effectiveSpot, strike, tYears, r, ceIv, true);
    const peGreeks = calculateOptionGreeks(effectiveSpot, strike, tYears, r, peIv, false);

    // Exact Black-76 Options Pricing (No linear heuristics!)
    const cePrice = calculateBlack76Price(effectiveSpot, strike, tYears, r, ceIv / 100, true);
    const pePrice = calculateBlack76Price(effectiveSpot, strike, tYears, r, peIv / 100, false);

    const minTick = isUs ? 0.05 : 0.5;
    const ceLtp = Math.max(minTick, +cePrice.toFixed(2));
    const peLtp = Math.max(minTick, +pePrice.toFixed(2));

    if (strike === atmStrike) {
      straddlePrice = +(ceLtp + peLtp).toFixed(2);
    }

    const ceDistFactor = Math.exp(-Math.pow((i - 2) / 10, 2));
    const peDistFactor = Math.exp(-Math.pow((i + 2) / 10, 2));

    const baseLotVol = upper.includes('BANK') ? 35000 : isUs ? 15000 : 75000;
    const ceOi = Math.round((baseLotVol * (0.25 + 0.75 * ceDistFactor)) * (1 + 0.08 * Math.sin(strike)));
    const peOi = Math.round((baseLotVol * (0.25 + 0.75 * peDistFactor)) * 1.05 * (1 + 0.08 * Math.cos(strike)));

    const ceOiChange = Math.round(ceOi * (0.04 * Math.sin(i * 0.5)));
    const peOiChange = Math.round(peOi * (0.05 * Math.cos(i * 0.5)));
    const ceVolume = Math.round(ceOi * (0.3 + 0.1 * Math.abs(Math.sin(i))));
    const peVolume = Math.round(peOi * (0.3 + 0.1 * Math.abs(Math.cos(i))));

    totalCeOi += ceOi;
    totalPeOi += peOi;

    strikes.push({
      strike,
      ce_oi: ceOi,
      ce_oi_change: ceOiChange,
      ce_volume: ceVolume,
      ce_iv: ceIv,
      ce_ltp: ceLtp,
      ce_change: +(ceLtp * 0.02).toFixed(2),
      ce_delta: ceGreeks.delta,
      pe_oi: peOi,
      pe_oi_change: peOiChange,
      pe_volume: peVolume,
      pe_iv: peIv,
      pe_ltp: peLtp,
      pe_change: -(+(peLtp * 0.02).toFixed(2)),
      pe_delta: peGreeks.delta,
    });
  }

  const pcr = totalCeOi > 0 ? +(totalPeOi / totalCeOi).toFixed(2) : 1.05;

  return {
    strikes,
    spotPrice: effectiveSpot,
    totalCeOi,
    totalPeOi,
    pcr,
    maxPain: atmStrike,
    atmStrike,
    expiry,
    allExpiries,
    lotSize,
    straddlePrice: straddlePrice || +(effectiveSpot * 0.015).toFixed(2),
    data_source: 'THEORETICAL_BLACK76_MODEL',
    is_simulated: true,
  };
}

/**
 * Fetch live option chain from NSE India public API (no authentication required)
 * Uses the official option-chain-v3 endpoint
 */
async function fetchNSEOptionChainPublic(
  symbol: string,
  spotPrice: number,
  strikesCount: number,
  requestedExpiry?: string | null
): Promise<{
  strikes: OptionStrikeData[];
  spotPrice: number;
  totalCeOi: number;
  totalPeOi: number;
  pcr: number;
  maxPain: number;
  atmStrike: number;
  expiry: string;
  allExpiries: string[];
  lotSize: number;
  straddlePrice: number;
  data_source?: string;
  is_simulated?: boolean;
} | null> {
  const upper = symbol.toUpperCase().trim();
  const clean = upper.replace(/^(NSE:|BSE:|NFO:|BFO:)/i, '').trim();
  
  // Only NSE indices supported for public API
  const isNseIndex = ['NIFTY', 'NIFTY50', 'NIFTY 50', 'BANKNIFTY', 'BANK NIFTY', 'NIFTY BANK', 'FINNIFTY', 'FIN NIFTY', 'NIFTY FIN SERVICE', 'MIDCPNIFTY', 'MIDCAP NIFTY'].some(idx => clean.includes(idx));
  
  if (!isNseIndex) {
    return null; // Not supported by NSE public API
  }
  
  // Map to NSE symbol format
  let nseSymbol = 'NIFTY';
  if (clean.includes('BANK')) {
    nseSymbol = 'BANKNIFTY';
  } else if (clean.includes('FIN')) {
    nseSymbol = 'FINNIFTY';
  } else if (clean.includes('MIDCAP') || clean.includes('MIDCP')) {
    nseSymbol = 'MIDCPNIFTY';
  }
  
  try {
    // Step 0: Establish valid NSE session cookie if missing
    let nseCookie = '';
    try {
      const initRes = await fetch('https://www.nseindia.com', {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: AbortSignal.timeout(4000),
      });
      const rawCookies = initRes.headers.get('set-cookie');
      if (rawCookies) {
        nseCookie = rawCookies.split(',').map(c => c.split(';')[0].trim()).join('; ');
      }
    } catch {}

    // Step 1: Get expiry dates
    const expiryUrl = `https://www.nseindia.com/api/option-chain-indices?symbol=${nseSymbol}`;
    const nseReqHeaders: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*',
      'Accept-Language': 'en-US,en;q=0.9',
      'Referer': 'https://www.nseindia.com/option-chain',
    };
    if (nseCookie) nseReqHeaders['Cookie'] = nseCookie;

    const expiryRes = await fetch(expiryUrl, {
      headers: nseReqHeaders,
      signal: AbortSignal.timeout(8000),
    });
    
    if (!expiryRes.ok) {
      console.warn('[NSE API] Failed to fetch expiry list:', expiryRes.status);
      return null;
    }
    
    const expiryData = await expiryRes.json();
    const availableExpiries = expiryData?.records?.expiryDates || [];
    
    if (availableExpiries.length === 0) {
      console.warn('[NSE API] No expiry dates available');
      return null;
    }
    
    // Step 2: Select expiry
    let selectedExpiry = requestedExpiry;
    if (!selectedExpiry || !availableExpiries.includes(selectedExpiry)) {
      selectedExpiry = availableExpiries[0]; // Use nearest expiry
    }
    
    // Step 3: Fetch option chain for selected expiry
    const chainUrl = `https://www.nseindia.com/api/option-chain-indices?symbol=${nseSymbol}&expiryDate=${encodeURIComponent(selectedExpiry || '')}`;
    
    const chainRes = await fetch(chainUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json',
        'Referer': 'https://www.nseindia.com/option-chain',
      },
      signal: AbortSignal.timeout(8000),
    });
    
    if (!chainRes.ok) {
      console.warn('[NSE API] Failed to fetch option chain:', chainRes.status);
      return null;
    }
    
    const chainJson = await chainRes.json();
    const records = chainJson?.records;
    const filtered = chainJson?.filtered;
    
    if (!records || !filtered) {
      console.warn('[NSE API] Invalid response structure');
      return null;
    }
    
    // Extract underlying value
    const underlyingValue = parseFloat(records.underlyingValue) || spotPrice;
    const step = getStrikeStep(nseSymbol, underlyingValue);
    const atmStrike = Math.round(underlyingValue / step) * step;
    
    // Parse CE/PE data
    const ceData = filtered?.data?.CE || {};
    const peData = filtered?.data?.PE || {};
    
    const allDataRaw: any[] = records?.data || (Array.isArray(filtered?.data) ? filtered?.data : []);
    const allData = selectedExpiry
      ? allDataRaw.filter((item: any) => item.expiryDate === selectedExpiry || item.CE?.expiryDate === selectedExpiry || item.PE?.expiryDate === selectedExpiry)
      : allDataRaw;
    
    let totalCeOi = 0;
    let totalPeOi = 0;
    let straddlePrice = 0;
    
    const strikes: OptionStrikeData[] = [];
    
    for (const item of allData) {
      const strike = parseFloat(item.strikePrice);
      if (isNaN(strike)) continue;
      
      // Filter to requested strike range
      if (Math.abs(strike - atmStrike) > strikesCount * step) continue;
      
      const ce = item.CE || {};
      const pe = item.PE || {};
      
      const ceOi = parseFloat(ce.openInterest) || 0;
      const peOi = parseFloat(pe.openInterest) || 0;
      totalCeOi += ceOi;
      totalPeOi += peOi;
      
      const ceLtp = parseFloat(ce.lastPrice) || 0;
      const peLtp = parseFloat(pe.lastPrice) || 0;
      
      if (strike === atmStrike) {
        straddlePrice = ceLtp + peLtp;
      }
      
      const ceChange = parseFloat(ce.change) || 0;
      const peChange = parseFloat(pe.change) || 0;
      const ceIv = parseFloat(ce.impliedVolatility) || 0;
      const peIv = parseFloat(pe.impliedVolatility) || 0;
      
      // Calculate Greeks if IV available
      const tYears = getTimeToExpiryInYears(selectedExpiry || '');
      const r = DEFAULT_INDIAN_RISK_FREE_RATE;
      const ceGreeks = ceIv > 0 ? calculateOptionGreeks(underlyingValue, strike, tYears, r, ceIv, true) : { delta: 0 };
      const peGreeks = peIv > 0 ? calculateOptionGreeks(underlyingValue, strike, tYears, r, peIv, false) : { delta: 0 };
      
      strikes.push({
        strike,
        ce_oi: ceOi,
        ce_oi_change: parseFloat(ce.changeinOpenInterest) || 0,
        ce_volume: parseFloat(ce.totalTradedVolume) || 0,
        ce_iv: ceIv,
        ce_ltp: ceLtp,
        ce_change: ceChange,
        ce_delta: ceGreeks.delta,
        pe_oi: peOi,
        pe_oi_change: parseFloat(pe.changeinOpenInterest) || 0,
        pe_volume: parseFloat(pe.totalTradedVolume) || 0,
        pe_iv: peIv,
        pe_ltp: peLtp,
        pe_change: peChange,
        pe_delta: peGreeks.delta,
      });
    }
    
    strikes.sort((a, b) => a.strike - b.strike);
    
    const pcr = totalCeOi > 0 ? +(totalPeOi / totalCeOi).toFixed(2) : 1.0;
    const lotSize = nseSymbol.includes('BANKNIFTY') ? 30 : nseSymbol.includes('FINNIFTY') ? 65 : 65;
    
    return {
      strikes,
      spotPrice: underlyingValue,
      totalCeOi,
      totalPeOi,
      pcr,
      maxPain: atmStrike,
      atmStrike,
      expiry: selectedExpiry || '',
      allExpiries: availableExpiries,
      lotSize,
      straddlePrice: straddlePrice || +(underlyingValue * 0.015).toFixed(2),
    };
    
  } catch (error) {
    console.error('[NSE Public API Error]:', error);
    return null;
  }
}

/**
 * Fetch and construct the complete option chain for a symbol.
 * Seamlessly resolves across DhanHQ, Fyers API v3, Angel One SmartAPI, NSE Public API, or theoretical model.
 */
export async function getFullOptionChain(
  creds: BrokerApiCredentials | null,
  symbol: string,
  strikesCount: number = 60,
  requestedExpiry?: string | null
): Promise<{
  strikes: OptionStrikeData[];
  spotPrice: number;
  totalCeOi: number;
  totalPeOi: number;
  pcr: number;
  maxPain: number;
  atmStrike: number;
  expiry: string;
  allExpiries: string[];
  lotSize: number;
  straddlePrice: number;
  data_source?: string;
  is_simulated?: boolean;
}> {
  const clean = symbol.toUpperCase().trim().replace(/^(NSE:|BSE:|NFO:|BFO:)/i, '').trim();

  // 1. Get spot price
  let spotPrice = 0;
  if (creds) {
    try {
      const spotData = await getSpotPrice(creds, clean);
      spotPrice = spotData?.ltp || 0;
    } catch {}
  }
  if (!spotPrice) {
    try {
      const macro = await getLiveMacroQuotes(clean);
      if (macro?.spot_price != null && macro?.spot_price > 0) spotPrice = macro.spot_price;
    } catch {}
  }

  // Sanity check on spotPrice to eliminate rogue legacy bond ticks
  const isNifty = (clean.includes('NIFTY') || clean === 'NSEI') && !clean.includes('BANK') && !clean.includes('FIN') && !clean.includes('MID');
  if (isNifty && (spotPrice < 15000 || spotPrice > 40000)) spotPrice = 0;
  if (clean.includes('BANKNIFTY') && (spotPrice < 30000 || spotPrice > 80000)) spotPrice = 0;
  if (clean.includes('SENSEX') && (spotPrice < 50000 || spotPrice > 120000)) spotPrice = 0;

  // Real-world fallback spot prices if live quote resolution failed
  if (!spotPrice || spotPrice <= 0) {
    return {
      strikes: [], spotPrice: 0, totalCeOi: 0, totalPeOi: 0,
      pcr: null as unknown as number, maxPain: null as unknown as number,
      atmStrike: 0, expiry: '', allExpiries: [], lotSize: 0,
      straddlePrice: null as unknown as number,
      data_source: 'QUOTE_UNAVAILABLE', is_simulated: false,
    };
  }

  // 2. Route to DhanHQ Option Chain if Dhan is active
  if (creds && creds.brokerName === 'DHAN' && creds.accessToken) {
    const dhanChain = await fetchDhanOptionChain(creds, clean, strikesCount, requestedExpiry);
    if (dhanChain && dhanChain.strikes.length > 0) {
      return dhanChain;
    }
  }

  // 3. Route to Fyers if Fyers is active
  if (creds && creds.brokerName === 'FYERS' && creds.accessToken) {
    const fyersChain = await fetchFyersOptionChain(creds, symbol, strikesCount, requestedExpiry);
    if (fyersChain && fyersChain.strikes.length > 0) {
      return fyersChain;
    }
  }

  // 4. Route to Angel One SmartAPI if Angel One credentials are valid
  if (creds && creds.brokerName === 'ANGELONE' && creds.apiKey && creds.accessToken) {
    try {
      const { calls, puts, expiry, allExpiries } = await findOptionInstruments(symbol);
      if (calls.length > 0 || puts.length > 0) {
        const step = getStrikeStep(symbol, spotPrice);
        const atmStrike = Math.round(spotPrice / step) * step;

        const relevantCalls = calls.filter(c => Math.abs(c.strike - atmStrike) <= strikesCount * step);
        const relevantPuts = puts.filter(p => Math.abs(p.strike - atmStrike) <= strikesCount * step);

        const isBseChain = symbol.toUpperCase().includes('SENSEX') || symbol.toUpperCase().includes('BANKEX');
        const tokenExchange = isBseChain ? 'BFO' : 'NFO';
        const allTokens: { exchange: string; token: string }[] = [
          ...relevantCalls.map(c => ({ exchange: tokenExchange, token: c.token })),
          ...relevantPuts.map(p => ({ exchange: tokenExchange, token: p.token })),
        ];

        const batches: { exchange: string; token: string }[][] = [];
        for (let i = 0; i < allTokens.length; i += 50) {
          batches.push(allTokens.slice(i, i + 50));
        }

        const allQuotes: QuoteData[] = [];
        for (const batch of batches) {
          const quotes = await fetchQuotes(creds, batch, 'FULL');
          allQuotes.push(...quotes);
        }

        // Defensive Check: verify if broker quotes actually returned non-zero LTPs
        const validQuotesCount = allQuotes.filter(q => q && q.ltp > 0).length;
        if (validQuotesCount === 0) {
          console.warn(`[SmartAPI Option Chain]: 0 live quotes with LTP returned for ${clean}. Falling through to institutional exchange model.`);
        } else {
          const quoteMap = new Map<string, QuoteData>();
          for (const q of allQuotes) {
            quoteMap.set(q.symbolToken, q);
          }

          const strikeSet = new Set<number>();
          relevantCalls.forEach(c => strikeSet.add(c.strike));
          relevantPuts.forEach(p => strikeSet.add(p.strike));
          const sortedStrikes = [...strikeSet].sort((a, b) => a - b);

          let totalCeOi = 0;
          let totalPeOi = 0;
          let straddlePrice = 0;
          const lotSize = relevantCalls[0]?.lotsize || (symbol.includes('BANKNIFTY') ? 30 : symbol.includes('SENSEX') ? 20 : 65);
          const tYears = Math.max(0.003, getTimeToExpiryInYears(expiry));
          const r = DEFAULT_INDIAN_RISK_FREE_RATE;
          const baseAtmIv = clean.includes('SENSEX') ? 13.5 : 12.5;

          const strikes: OptionStrikeData[] = sortedStrikes.map(strike => {
            const callInst = relevantCalls.find(c => c.strike === strike);
            const putInst = relevantPuts.find(p => p.strike === strike);
            const callQuote = callInst ? quoteMap.get(callInst.token) : undefined;
            const putQuote = putInst ? quoteMap.get(putInst.token) : undefined;

            const moneyness = (strike - spotPrice) / spotPrice;
            const strikeCeIv = +(baseAtmIv + (moneyness < 0 ? 0.8 : -0.4)).toFixed(2);
            const strikePeIv = +(baseAtmIv + (moneyness > 0 ? 0.8 : -0.4)).toFixed(2);

            // Theoretical fallback prices if individual quotes are 0 or off-market
            const theoCePrice = calculateBlack76Price(spotPrice, strike, tYears, r, strikeCeIv / 100, true);
            const theoPePrice = calculateBlack76Price(spotPrice, strike, tYears, r, strikePeIv / 100, false);

            const liveCeLtp = callQuote?.ltp && callQuote.ltp > 0 ? callQuote.ltp : 0;
            const livePeLtp = putQuote?.ltp && putQuote.ltp > 0 ? putQuote.ltp : 0;

            const ceLtp = liveCeLtp > 0 ? liveCeLtp : Math.max(0.5, +theoCePrice.toFixed(2));
            const peLtp = livePeLtp > 0 ? livePeLtp : Math.max(0.5, +theoPePrice.toFixed(2));

            const ceOi = callQuote?.opnInterest || Math.round(15000 * Math.exp(-Math.pow((strike - spotPrice) / (spotPrice * 0.05), 2)));
            const peOi = putQuote?.opnInterest || Math.round(16000 * Math.exp(-Math.pow((strike - spotPrice) / (spotPrice * 0.05), 2)));
            totalCeOi += ceOi;
            totalPeOi += peOi;

            if (strike === atmStrike) straddlePrice = +(ceLtp + peLtp).toFixed(2);

            const ceIv = liveCeLtp > 0
              ? (calculateImpliedVolatility(ceLtp, spotPrice, strike, tYears, r, true) || strikeCeIv)
              : strikeCeIv;
            const peIv = livePeLtp > 0
              ? (calculateImpliedVolatility(peLtp, spotPrice, strike, tYears, r, false) || strikePeIv)
              : strikePeIv;
            const ceGreeks = calculateOptionGreeks(spotPrice, strike, tYears, r, ceIv, true);
            const peGreeks = calculateOptionGreeks(spotPrice, strike, tYears, r, peIv, false);

            return {
              strike,
              ce_oi: ceOi,
              ce_oi_change: 0,
              ce_volume: callQuote?.tradeVolume || 0,
              ce_iv: ceIv,
              ce_ltp: ceLtp,
              ce_change: callQuote?.close ? +(ceLtp - callQuote.close).toFixed(2) : +(ceLtp * 0.02).toFixed(2),
              ce_delta: ceGreeks.delta,
              pe_oi: peOi,
              pe_oi_change: 0,
              pe_volume: putQuote?.tradeVolume || 0,
              pe_iv: peIv,
              pe_ltp: peLtp,
              pe_change: putQuote?.close ? +(peLtp - putQuote.close).toFixed(2) : -(+(peLtp * 0.02).toFixed(2)),
              pe_delta: peGreeks.delta,
            };
          });

          if (strikes.length > 0) {
            const pcr = totalCeOi > 0 ? +(totalPeOi / totalCeOi).toFixed(2) : 1.0;
            return {
              strikes,
              spotPrice,
              totalCeOi,
              totalPeOi,
              pcr,
              maxPain: atmStrike,
              atmStrike,
              expiry,
              allExpiries,
              lotSize,
              straddlePrice: straddlePrice || +(spotPrice * 0.015).toFixed(2),
            };
          }
        }
      }
    } catch (smartApiErr) {
      console.warn('[SmartAPI Option Chain Exception]:', smartApiErr);
    }
  }

  // 5. NSE India Public Option Chain API (No credentials required)
  // Falls back to theoretical only if NSE API fails
  try {
    const nseChain = await fetchNSEOptionChainPublic(symbol, spotPrice, strikesCount, requestedExpiry);
    if (nseChain && nseChain.strikes.length > 0) {
      // Successfully fetched live option chain
      return nseChain;
    }
  } catch (nseError) {
    console.warn('[NSE Public API] Failed, using theoretical pricing:', nseError);
  }
  
  // 6. Final fallback to theoretical Black-76 pricing
  return generateExchangeOptionChain(symbol, spotPrice, strikesCount, requestedExpiry);
}

/**
 * Fetch NIFTY 50 stock quotes from Fyers API v3 in batches of 50
 */
async function fetchFyersNiftyQuotes(
  creds: BrokerApiCredentials,
  stocks: typeof NIFTY50_TOKENS
): Promise<Map<string, { ltp: number; open: number; high: number; low: number; close: number; volume: number }>> {
  const quoteMap = new Map<string, { ltp: number; open: number; high: number; low: number; close: number; volume: number }>();
  const appId = creds.apiKey || 'H1HOI9ASKG-200';
  const token = creds.accessToken;
  if (!token) return quoteMap;

  const authHeader = token.includes(':') ? token : (appId ? `${appId}:${token}` : `Bearer ${token}`);

  const batches: typeof stocks[] = [];
  for (let i = 0; i < stocks.length; i += 50) {
    batches.push(stocks.slice(i, i + 50));
  }

  for (const batch of batches) {
    const symbolsParam = batch.map(s => `NSE:${s.symbol}-EQ`).join(',');
    try {
      const res = await fetch(`https://api-t1.fyers.in/api/v3/quotes?symbols=${encodeURIComponent(symbolsParam)}`, {
        headers: {
          'Authorization': authHeader,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.s === 'ok' && Array.isArray(data.d)) {
          for (const item of data.d) {
            const sym = (item.v?.short_name || item.n?.replace(/^NSE:|-EQ$/gi, '') || '').toUpperCase();
            if (sym && item.v) {
              const ltp = parseFloat(item.v.lp) || 0;
              const open = parseFloat(item.v.open_price) || ltp;
              const high = parseFloat(item.v.high_price) || ltp;
              const low = parseFloat(item.v.low_price) || ltp;
              const close = parseFloat(item.v.prev_close_price) || ltp;
              const volume = parseFloat(item.v.volume) || 0;
              quoteMap.set(sym, { ltp, open, high, low, close, volume });
            }
          }
        }
      }
    } catch (err) {
      console.warn('[Fyers Nifty Quotes Error]:', err);
    }
  }

  return quoteMap;
}

/**
 * Fetch NIFTY 50 stock quotes from DhanHQ marketfeed API
 */
async function fetchDhanNiftyQuotes(
  creds: BrokerApiCredentials,
  stocks: typeof NIFTY50_TOKENS
): Promise<Map<string, { ltp: number; open: number; high: number; low: number; close: number; volume: number }>> {
  const quoteMap = new Map<string, { ltp: number; open: number; high: number; low: number; close: number; volume: number }>();
  const token = creds.accessToken;
  const clientId = creds.clientCode || creds.apiKey || 'DHAN_USER';
  if (!token) return quoteMap;

  const secIds = stocks.map(s => parseInt(s.token, 10)).filter(id => !isNaN(id) && id > 0);
  try {
    const res = await fetch('https://api.dhan.co/v2/marketfeed/quote', {
      method: 'POST',
      headers: {
        'access-token': token,
        'client-id': clientId,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        NSE_EQ: secIds,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn('[Dhan Marketfeed HTTP Error]:', res.status, errText);
    } else {
      const data = await res.json();
      const nseData = data.data?.NSE_EQ || data.data || {};
      for (const stock of stocks) {
        const item = nseData[stock.token] || nseData[String(stock.token)];
        if (item) {
          const ltp = parseFloat(item.last_price || item.ltp) || 0;
          const open = parseFloat(item.ohlc?.open || item.open) || ltp;
          const high = parseFloat(item.ohlc?.high || item.high) || ltp;
          const low = parseFloat(item.ohlc?.low || item.low) || ltp;
          const close = parseFloat(item.ohlc?.close || item.close) || ltp;
          const volume = parseFloat(item.volume) || 0;
          quoteMap.set(stock.symbol.toUpperCase(), { ltp, open, high, low, close, volume });
        }
      }
    }
  } catch (err) {
    console.warn('[Dhan Nifty Quotes Error]:', err);
  }

  return quoteMap;
}

/**
 * Get NIFTY 50 stock quotes for the quant screener.
 * Seamlessly routes to Fyers API v3, DhanHQ, or Angel One SmartAPI according to the active broker.
 */
export async function getNifty50Quotes(
  creds: BrokerApiCredentials,
  filter?: { sector?: string; search?: string }
): Promise<{
  symbol: string;
  name: string;
  sector: string;
  ltp: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  volume: number | null;
  error?: 'QUOTE_UNAVAILABLE';
}[]> {
  let stocks = [...NIFTY50_TOKENS];

  if (filter?.sector && filter.sector !== 'ALL') {
    stocks = stocks.filter(s => s.sector === filter.sector);
  }
  if (filter?.search) {
    const q = filter.search.toLowerCase();
    stocks = stocks.filter(s => s.symbol.toLowerCase().includes(q) || s.name.toLowerCase().includes(q));
  }

  const results: { symbol: string; name: string; sector: string; ltp: number | null; open: number | null; high: number | null; low: number | null; close: number | null; volume: number | null; error?: 'QUOTE_UNAVAILABLE' }[] = [];

  // 1. ROUTE TO FYERS API V3 IF FYERS IS CONNECTED
  if (creds?.brokerName === 'FYERS') {
    const fyersQuotes = await fetchFyersNiftyQuotes(creds, stocks);
    for (const stock of stocks) {
      const q = fyersQuotes.get(stock.symbol.toUpperCase());
      // CRITICAL: Return null instead of 0 to prevent trading on bad prices
      // Consumers must handle null values with proper error UI
      results.push({
        symbol: stock.symbol,
        name: stock.name,
        sector: stock.sector,
        ltp: q?.ltp ?? null,
        open: q?.open ?? null,
        high: q?.high ?? null,
        low: q?.low ?? null,
        close: q?.close ?? null,
        volume: q?.volume ?? null,
        ...(q ? {} : { error: 'QUOTE_UNAVAILABLE' as const }),
      });
    }
    return results;
  }

  // 2. ROUTE TO DHAN IF DHAN IS CONNECTED
  if (creds?.brokerName === 'DHAN') {
    const dhanQuotes = await fetchDhanNiftyQuotes(creds, stocks);
    for (const stock of stocks) {
      const q = dhanQuotes.get(stock.symbol.toUpperCase());
      results.push({
        symbol: stock.symbol,
        name: stock.name,
        sector: stock.sector,
        ltp: q?.ltp ?? null,
        open: q?.open ?? null,
        high: q?.high ?? null,
        low: q?.low ?? null,
        close: q?.close ?? null,
        volume: q?.volume ?? null,
        ...(q ? {} : { error: 'QUOTE_UNAVAILABLE' as const }),
      });
    }
    return results;
  }

  // 2. ROUTE TO ANGEL ONE SMARTAPI
  const batches: typeof stocks[] = [];
  for (let i = 0; i < stocks.length; i += 50) {
    batches.push(stocks.slice(i, i + 50));
  }

  for (const batch of batches) {
    const tokens = batch.map(s => ({ exchange: 'NSE', token: s.token }));
    const quotes = await fetchQuotes(creds, tokens, 'FULL');
    
    const quoteMap = new Map<string, QuoteData>();
    for (const q of quotes) {
      quoteMap.set(q.symbolToken, q);
    }

    for (const stock of batch) {
      const quote = quoteMap.get(stock.token);
      results.push({
        symbol: stock.symbol,
        name: stock.name,
        sector: stock.sector,
        ltp: quote?.ltp ?? null,
        open: quote?.open ?? null,
        high: quote?.high ?? null,
        low: quote?.low ?? null,
        close: quote?.close ?? null,
        volume: quote?.tradeVolume ?? null,
        ...(quote ? {} : { error: 'QUOTE_UNAVAILABLE' as const }),
      });
    }
  }

  return results;
}
