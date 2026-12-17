import { nseMcpClient, type NseStockQuote } from '@/lib/mcp/nse-mcp-client';
import { latestKiteInstrumentMaster } from '@/lib/portfolio/kite-instrument-store';
import { STOCK_DICTIONARY } from '@/lib/stockDictionary';
import {
  getInstrumentFundamentals,
  type InstrumentFundamentals,
} from '@/lib/portfolio/fundamentals-cache';

export type LiveUniverseIndex =
  | 'NIFTY50'
  | 'NIFTY100'
  | 'NIFTY500'
  | 'MIDCAP150'
  | 'ETFS'
  | 'ALL';

export type LiveUniverseInstrumentType = 'EQ' | 'ETF';

export interface UniverseInstrumentMeta {
  symbol: string;
  name: string;
  type: LiveUniverseInstrumentType;
  exchange: 'NSE';
  sector: string | null;
}

export interface LiveUniverseInstrument extends UniverseInstrumentMeta {
  instrumentType: LiveUniverseInstrumentType;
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
  quoteSource: 'NSE_OFFICIAL_MCP' | 'UNAVAILABLE';
  updatedAt: string | null;
  fundamentalsSource: 'YAHOO_FINANCE' | 'UNAVAILABLE';
  fundamentalsAsOf: string | null;
}

export interface LiveUniverseResponse {
  success: true;
  index: LiveUniverseIndex;
  query: string;
  total: number;
  count: number;
  universeSource: 'KITE_INSTRUMENT_MASTER' | 'NSE_CURATED_FALLBACK';
  fetchedAt: string;
  instruments: LiveUniverseInstrument[];
}

export const NIFTY50_SYMBOLS: readonly string[] = [
  'HDFCBANK', 'RELIANCE', 'ICICIBANK', 'INFY', 'TCS',
  'BHARTIARTL', 'LT', 'ITC', 'SBIN', 'AXISBANK',
  'KOTAKBANK', 'HINDUNILVR', 'BAJFINANCE', 'MARUTI', 'SUNPHARMA',
  'M&M', 'NTPC', 'HCLTECH', 'TITAN', 'TATAMOTORS',
  'ULTRACEMCO', 'ONGC', 'POWERGRID', 'TATASTEEL', 'TRENT',
  'BEL', 'BAJAJ-AUTO', 'JSWSTEEL', 'COALINDIA', 'ADANIPORTS',
  'ASIANPAINT', 'GRASIM', 'HINDALCO', 'TECHM', 'WIPRO',
  'NESTLEIND', 'SHRIRAMFIN', 'ADANIENT', 'CIPLA', 'DRREDDY',
  'SBILIFE', 'EICHERMOT', 'APOLLOHOSP', 'HDFCLIFE', 'TATACONSUM',
  'HEROMOTOCO', 'INDUSINDBK', 'JIOFIN', 'ZOMATO', 'BPCL',
];

export const NIFTY_NEXT50_SYMBOLS: readonly string[] = [
  'ABB', 'ADANIENSOL', 'ADANIGREEN', 'ADANIPOWER', 'AMBUJACEM',
  'ATGL', 'BAJAJHLDNG', 'BAJFINSV', 'BANKBARODA', 'BOSCHLTD',
  'BRITANNIA', 'CANBK', 'CGPOWER', 'CHOLAFIN', 'DABUR',
  'DIVISLAB', 'DLF', 'DMART', 'GAIL', 'GODREJCP',
  'HAL', 'HAVELLS', 'HYUNDAI', 'ICICIGI', 'ICICIPRULI',
  'INDHOTEL', 'INDIGO', 'IOC', 'IRFC', 'JINDALSTEL',
  'JSWENERGY', 'LICI', 'LODHA', 'LTIM', 'MAZDOCK',
  'MOTHERSON', 'NAUKRI', 'NHPC', 'PFC', 'PIDILITIND',
  'PNB', 'RECLTD', 'SHREECEM', 'SIEMENS', 'SWIGGY',
  'TATAPOWER', 'TORNTPHARM', 'TVSMOTOR', 'UNITDSPR', 'VBL',
  'VEDL', 'ZYDUSLIFE',
];

export const MIDCAP150_SYMBOLS: readonly string[] = [
  'ABCAPITAL', 'ABFRL', 'ACC', 'AIAENG', 'AJANTPHARM',
  'ALKEM', 'APLAPOLLO', 'APOLLOTYRE', 'ASHOKLEY', 'ASTRAL',
  'AUBANK', 'AUROPHARMA', 'BALKRISIND', 'BANDHANBNK', 'BANKINDIA',
  'BATAINDIA', 'BDL', 'BERGEPAINT', 'BHARATFORG', 'BHEL',
  'BIOCON', 'BLUESTARCO', 'BSE', 'CARBORUNIV', 'CASTROLIND',
  'CDSL', 'CENTRALBK', 'CESC', 'CHAMBLFERT', 'CLEAN',
  'COCHINSHIP', 'COFORGE', 'COLPAL', 'CONCOR', 'COROMANDEL',
  'CROMPTON', 'CUB', 'CUMMINSIND', 'CYIENT', 'DALBHARAT',
  'DEEPAKNTR', 'DELHIVERY', 'DEVYANI', 'DIXON', 'EMAMILTD',
  'ENDURANCE', 'ESCORTS', 'EXIDEIND', 'FACT', 'FEDERALBNK',
  'FINCABLES', 'FLUOROCHEM', 'FORTIS', 'FSL', 'GICRE',
  'GILLETTE', 'GLAND', 'GLAXO', 'GLENMARK', 'GMRINFRA',
  'GODREJIND', 'GODREJPROP', 'GRANULES', 'GSPL', 'GUJGASLTD',
  'HDFCAMC', 'HINDPETRO', 'HONAUT', 'HUDCO', 'IDBI',
  'IDFCFIRSTB', 'IGL', 'IIFL', 'INDIANB', 'INDIGOPNTS',
  'INDUSTOWER', 'IPCALAB', 'IRCTC', 'IREDA', 'ISEC',
  'JBCHEPHARM', 'JKCEMENT', 'JSL', 'JSWINFRA', 'JUBLFOOD',
  'KALYANKJIL', 'KANSAINER', 'KEI', 'KIMS', 'KPITTECH',
  'KPRMILL', 'LALPATHLAB', 'LAURUSLABS', 'LICHSGFIN', 'LINDEINDIA',
  'LLOYDSME', 'LTTS', 'LUPIN', 'M&MFIN', 'MAHABANK',
  'MANAPPURAM', 'MANKIND', 'MARICO', 'MAXHEALTH', 'METROPOLIS',
  'MFSL', 'MGL', 'MPHASIS', 'MRF', 'MUTHOOTFIN',
  'NAM-INDIA', 'NATIONALUM', 'NAVINFLUOR', 'NBCC', 'NLCINDIA',
  'NMDC', 'NYKAA', 'OBEROIRLTY', 'OFSS', 'OIL',
  'PAGEIND', 'PATANJALI', 'PAYTM', 'PERSISTENT', 'PETRONET',
  'PHOENIXLTD', 'PIIND', 'POLICYBZR', 'POLYCAB', 'POONAWALLA',
  'PRESTIGE', 'RADICO', 'RAILTEL', 'RAMCOCEM', 'RATNAMANI',
  'RVNL', 'SAIL', 'SBICARD', 'SCHAEFFLER', 'SJVN',
  'SKFINDIA', 'SOLARINDS', 'SONACOMS', 'STARHEALTH', 'SUMICHEM',
  'SUNDARMFIN', 'SUNDRMFAST', 'SUNTV', 'SUPREMEIND', 'SUZLON',
  'SYNGENE', 'TATACHEM', 'TATACOMM', 'TATAELXSI', 'TATATECH',
  'THERMAX', 'TIINDIA', 'TIMKEN', 'TORNTPOWER', 'TRIDENT',
  'UBL', 'UCOBANK', 'UNIONBANK', 'UPL', 'VOLTAS',
  'WHIRLPOOL', 'YESBANK', 'ZEEL',
];

export const NSE_EQUITY_ETFS: ReadonlyArray<{ symbol: string; name: string; sector?: string }> = [
  { symbol: 'NIFTYBEES', name: 'Nippon India ETF Nifty 50 BeES', sector: 'Broad Market ETF' },
  { symbol: 'BANKBEES', name: 'Nippon India ETF Nifty Bank BeES', sector: 'Banking ETF' },
  { symbol: 'JUNIORBEES', name: 'Nippon India ETF Nifty Next 50 Junior BeES', sector: 'Large Cap ETF' },
  { symbol: 'ITBEES', name: 'Nippon India ETF Nifty IT', sector: 'IT ETF' },
  { symbol: 'MID150BEES', name: 'Nippon India ETF Nifty Midcap 150', sector: 'Midcap ETF' },
  { symbol: 'PSUBNKBEES', name: 'Nippon India ETF Nifty PSU Bank BeES', sector: 'Banking ETF' },
  { symbol: 'PHARMABEES', name: 'Nippon India ETF Nifty Pharma', sector: 'Pharma ETF' },
  { symbol: 'AUTOBEES', name: 'Nippon India ETF Nifty Auto', sector: 'Auto ETF' },
  { symbol: 'INFRABEES', name: 'Nippon India ETF Nifty Infrastructure BeES', sector: 'Infra ETF' },
  { symbol: 'CONSUMBEES', name: 'Nippon India ETF Nifty India Consumption', sector: 'Consumption ETF' },
  { symbol: 'DIVOPPBEES', name: 'Nippon India ETF Nifty Dividend Opportunities 50', sector: 'Factor ETF' },
  { symbol: 'CPSEETF', name: 'CPSE ETF', sector: 'PSU ETF' },
  { symbol: 'ICICIB22', name: 'Bharat 22 ETF', sector: 'PSU ETF' },
  { symbol: 'SETFNIF50', name: 'SBI Nifty 50 ETF', sector: 'Broad Market ETF' },
  { symbol: 'SETFNIFBK', name: 'SBI Nifty Bank ETF', sector: 'Banking ETF' },
  { symbol: 'HDFCNIFTY', name: 'HDFC Nifty 50 ETF', sector: 'Broad Market ETF' },
  { symbol: 'HDFCSENSEX', name: 'HDFC BSE Sensex ETF', sector: 'Broad Market ETF' },
  { symbol: 'HDFCMID150', name: 'HDFC Nifty Midcap 150 ETF', sector: 'Midcap ETF' },
  { symbol: 'HDFCSML250', name: 'HDFC Nifty Smallcap 250 ETF', sector: 'Smallcap ETF' },
  { symbol: 'KOTAKNIFTY', name: 'Kotak Nifty 50 ETF', sector: 'Broad Market ETF' },
  { symbol: 'KOTAKBKETF', name: 'Kotak Nifty Bank ETF', sector: 'Banking ETF' },
  { symbol: 'UTINIFTETF', name: 'UTI Nifty 50 ETF', sector: 'Broad Market ETF' },
  { symbol: 'UTINEXT50', name: 'UTI Nifty Next 50 ETF', sector: 'Large Cap ETF' },
  { symbol: 'NIFTYIETF', name: 'ICICI Prudential Nifty 50 ETF', sector: 'Broad Market ETF' },
  { symbol: 'BANKIETF', name: 'ICICI Prudential Nifty Bank ETF', sector: 'Banking ETF' },
  { symbol: 'PVTBANIETF', name: 'ICICI Prudential Nifty Private Bank ETF', sector: 'Banking ETF' },
  { symbol: 'FINIETF', name: 'ICICI Prudential Nifty Financial Services Ex-Bank ETF', sector: 'Financials ETF' },
  { symbol: 'HEALTHY', name: 'ICICI Prudential Nifty Healthcare ETF', sector: 'Healthcare ETF' },
  { symbol: 'FMCGIETF', name: 'ICICI Prudential Nifty FMCG ETF', sector: 'FMCG ETF' },
  { symbol: 'METALIETF', name: 'ICICI Prudential Nifty Metal ETF', sector: 'Metals ETF' },
  { symbol: 'OILIETF', name: 'ICICI Prudential Nifty Oil & Gas ETF', sector: 'Energy ETF' },
  { symbol: 'NETFIT', name: 'Nippon India Nifty IT ETF', sector: 'IT ETF' },
  { symbol: 'MOM50', name: 'Motilal Oswal Nifty 50 ETF', sector: 'Broad Market ETF' },
  { symbol: 'MOM100', name: 'Motilal Oswal Nifty Midcap 100 ETF', sector: 'Midcap ETF' },
  { symbol: 'MOM30IETF', name: 'ICICI Prudential Nifty 200 Momentum 30 ETF', sector: 'Factor ETF' },
  { symbol: 'LOWVOLIETF', name: 'ICICI Prudential Nifty 100 Low Volatility 30 ETF', sector: 'Factor ETF' },
  { symbol: 'ALPHA', name: 'Kotak Nifty Alpha 50 ETF', sector: 'Factor ETF' },
  { symbol: 'ALPHAETF', name: 'Mirae Asset Nifty 200 Alpha 30 ETF', sector: 'Factor ETF' },
  { symbol: 'NV20BEES', name: 'Nippon India ETF Nifty 50 Value 20', sector: 'Factor ETF' },
  { symbol: 'NV20', name: 'Kotak Nifty 50 Value 20 ETF', sector: 'Factor ETF' },
  { symbol: 'QUAL30IETF', name: 'ICICI Prudential Nifty 200 Quality 30 ETF', sector: 'Factor ETF' },
  { symbol: 'MOVALUE', name: 'Motilal Oswal S&P BSE Enhanced Value ETF', sector: 'Factor ETF' },
  { symbol: 'SHARIABEES', name: 'Nippon India ETF Nifty 50 Shariah BeES', sector: 'Thematic ETF' },
  { symbol: 'MODEFENCE', name: 'Motilal Oswal Nifty India Defence ETF', sector: 'Defence ETF' },
  { symbol: 'EVINDIA', name: 'Mirae Asset Nifty EV & New Age Automotive ETF', sector: 'Thematic ETF' },
  { symbol: 'MAKEINDIA', name: 'Mirae Asset Nifty India Manufacturing ETF', sector: 'Thematic ETF' },
  { symbol: 'BFSI', name: 'Mirae Asset Nifty Financial Services ETF', sector: 'Financials ETF' },
  { symbol: 'TOP100CASE', name: 'Zerodha Nifty 100 ETF', sector: 'Large Cap ETF' },
  { symbol: 'MID150CASE', name: 'Zerodha Nifty Midcap 150 ETF', sector: 'Midcap ETF' },
  { symbol: 'MIDCAPETF', name: 'Mirae Asset Nifty Midcap 150 ETF', sector: 'Midcap ETF' },
  { symbol: 'SMALLCAP', name: 'Mirae Asset Nifty Smallcap 250 Momentum Quality 100 ETF', sector: 'Smallcap ETF' },
  { symbol: 'NEXT50IETF', name: 'ICICI Prudential Nifty Next 50 ETF', sector: 'Large Cap ETF' },
  { symbol: 'ABSLNN50ET', name: 'Aditya Birla Sun Life Nifty Next 50 ETF', sector: 'Large Cap ETF' },
  { symbol: 'AXISNIFTY', name: 'Axis Nifty 50 ETF', sector: 'Broad Market ETF' },
  { symbol: 'SBINEQWETF', name: 'SBI Nifty 50 Equal Weight ETF', sector: 'Factor ETF' },
  { symbol: 'MIDQ50ADD', name: 'DSP Nifty Midcap 150 Quality 50 ETF', sector: 'Factor ETF' },
];

const NIFTY50_SET = new Set(NIFTY50_SYMBOLS);
const NIFTY100_SET = new Set([...NIFTY50_SYMBOLS, ...NIFTY_NEXT50_SYMBOLS]);
const MIDCAP150_SET = new Set(MIDCAP150_SYMBOLS);
const ETF_SYMBOL_MAP = new Map(NSE_EQUITY_ETFS.map((e) => [e.symbol, e]));

const EXCLUDED_GLOBAL_SYMBOLS = new Set([
  'MON100', 'MAFANG', 'MASPTOP50', 'MONQ50', 'HNGSNGBEES', 'MAHKTECH',
  'SPY', 'QQQ', 'DIA', 'IWM', 'GLD', 'SLV', 'USO', 'UNG', 'TLT',
  'NVDA', 'AAPL', 'MSFT', 'AMZN', 'GOOGL', 'GOOG', 'META', 'TSLA',
]);

const EXCLUDED_COMMODITY_ETF_SYMBOLS = new Set([
  'GOLDBEES', 'SILVERBEES', 'GOLD1', 'SILVER1', 'GOLDSHARE', 'GOLDETF',
  'SILVERETF', 'HDFCGOLD', 'HDFCSILVER', 'ICICIGOLD', 'ICICISILV',
  'KOTAKGOLD', 'KOTAKSILV', 'SBIGOLD', 'SBISILVER', 'AXISGOLD',
  'AXISSILVER', 'NIPPONGOLD', 'SETFGOLD', 'IVZINGOLD', 'QGOLDHALF',
  'TATAGOLD', 'TATSILV', 'ZERODHAGOLD', 'BBNPPAGOLD', 'EGOLD', 'ESILVER',
]);

/**
 * Excludes G-Secs, SDLs, T-Bills, SGBs, Liquid funds, Gold/Silver commodity ETFs,
 * and US/Global trackers so only pure NSE Equities (EQ) and Equity ETFs (ETF) remain.
 */
export function isAllowedNseEquityOrEtf(symbol: string, name: string): boolean {
  const sym = symbol.trim().toUpperCase();
  const nm = name.trim().toUpperCase();

  if (!sym || sym.length > 24) return false;
  if (EXCLUDED_GLOBAL_SYMBOLS.has(sym) || EXCLUDED_COMMODITY_ETF_SYMBOLS.has(sym)) return false;

  // Sovereign Gold Bonds, G-Secs, SDLs, T-Bills, Debt/NCDs
  if (/^SGB/.test(sym)) return false;
  if (/^\d+(GS|SDL|TBILL|GOI)/i.test(sym) || /\d{4}GS\d{2}/i.test(sym)) return false;
  if (/^IN\d{10}/.test(sym)) return false;
  if (/-(N\d+|Y\d+|Z\d+|GS|SG)$/i.test(sym)) return false;
  if (/(LIQUID|GILT|GSEC|BHARATBOND|EBBETF|TBILL|OVERNIGHT|SDL)/i.test(sym)) return false;
  if (/\b(LIQUID|G-?SEC|GILT|SDL|T-?BILL|SOVEREIGN GOLD|BHARAT BOND|DEBT ETF|MONEY MARKET|OVERNIGHT)\b/i.test(nm)) {
    return false;
  }

  // Gold / Silver commodity ETFs & trackers (avoid false-positive on equities like GOLDIAM)
  const looksLikeEtfOrFund =
    /(ETF|BEES|IETF|FUND|SHARE|TRUST|CASE)/i.test(sym) ||
    /\b(ETF|EXCHANGE TRADED|BEES|FUND|TRUST)\b/i.test(nm);
  if (looksLikeEtfOrFund && /(GOLD|SILVER|COMMODITY)/i.test(`${sym} ${nm}`)) {
    return false;
  }

  // US / Global ETFs
  if (looksLikeEtfOrFund && /\b(NASDAQ|S&P\s*500|S&P500|HANG\s*SENG|FANG\+?|NYSE|US\s+EQUITY|GLOBAL)\b/i.test(nm)) {
    return false;
  }

  return true;
}

export function classifyInstrumentType(symbol: string, name: string): LiveUniverseInstrumentType {
  const sym = symbol.trim().toUpperCase();
  if (ETF_SYMBOL_MAP.has(sym)) return 'ETF';
  if (/(BEES|IETF|ETF)$/i.test(sym)) return 'ETF';
  if (/\b(ETF|EXCHANGE TRADED FUND|BEES)\b/i.test(name)) return 'ETF';
  return 'EQ';
}

// ── Cached Universe Store ──────────────────────────────────────────────────────

interface CachedUniverse {
  instruments: UniverseInstrumentMeta[];
  bySymbol: Map<string, UniverseInstrumentMeta>;
  nifty500Set: Set<string>;
  source: 'KITE_INSTRUMENT_MASTER' | 'NSE_CURATED_FALLBACK';
  fetchedAt: string;
  expiresAt: number;
}

let cachedUniverse: CachedUniverse | null = null;
const UNIVERSE_CACHE_TTL_MS = 5 * 60 * 1000;

function buildCuratedFallbackEntries(): Map<string, UniverseInstrumentMeta> {
  const map = new Map<string, UniverseInstrumentMeta>();

  // 1. Seed from STOCK_DICTIONARY (NSE EQUITY & ETF only)
  for (const entry of STOCK_DICTIONARY) {
    if (entry.exchange !== 'NSE') continue;
    if (entry.assetClass !== 'EQUITY' && entry.assetClass !== 'ETF') continue;
    const sym = entry.symbol.trim().toUpperCase();
    if (!isAllowedNseEquityOrEtf(sym, entry.name)) continue;
    map.set(sym, {
      symbol: sym,
      name: entry.name,
      type: classifyInstrumentType(sym, entry.name),
      exchange: 'NSE',
      sector: entry.sector ?? null,
    });
  }

  // 2. Ensure all curated NSE Equity ETFs are present
  for (const etf of NSE_EQUITY_ETFS) {
    if (!map.has(etf.symbol)) {
      map.set(etf.symbol, {
        symbol: etf.symbol,
        name: etf.name,
        type: 'ETF',
        exchange: 'NSE',
        sector: etf.sector ?? 'ETF',
      });
    } else {
      const existing = map.get(etf.symbol)!;
      map.set(etf.symbol, { ...existing, type: 'ETF', sector: existing.sector ?? etf.sector ?? 'ETF' });
    }
  }

  // 3. Ensure all NIFTY 50, NEXT 50, MIDCAP 150 symbols exist even if missing from dictionary
  for (const sym of [...NIFTY50_SYMBOLS, ...NIFTY_NEXT50_SYMBOLS, ...MIDCAP150_SYMBOLS]) {
    if (!map.has(sym)) {
      map.set(sym, {
        symbol: sym,
        name: sym,
        type: 'EQ',
        exchange: 'NSE',
        sector: null,
      });
    }
  }

  return map;
}

async function getUniverse(): Promise<CachedUniverse> {
  const now = Date.now();
  if (cachedUniverse && cachedUniverse.expiresAt > now) {
    return cachedUniverse;
  }

  const curatedMap = buildCuratedFallbackEntries();
  const instruments: UniverseInstrumentMeta[] = [];
  const bySymbol = new Map<string, UniverseInstrumentMeta>();
  let source: 'KITE_INSTRUMENT_MASTER' | 'NSE_CURATED_FALLBACK' = 'NSE_CURATED_FALLBACK';
  let fetchedAt = new Date().toISOString();

  try {
    const snapshot = await Promise.race([
      latestKiteInstrumentMaster('NSE'),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('KITE_MASTER_TIMEOUT')), 2500)
      ),
    ]);

    if (snapshot?.instruments?.length > 0) {
      source = 'KITE_INSTRUMENT_MASTER';
      fetchedAt = snapshot.fetched_at || fetchedAt;

      for (const item of snapshot.instruments) {
        const sym = item.tradingsymbol.trim().toUpperCase();
        const rawName = (item.name || '').trim() || curatedMap.get(sym)?.name || sym;
        if (!isAllowedNseEquityOrEtf(sym, rawName)) continue;

        const curated = curatedMap.get(sym);
        const meta: UniverseInstrumentMeta = {
          symbol: sym,
          name: curated?.name && curated.name !== sym ? curated.name : rawName,
          type: classifyInstrumentType(sym, rawName),
          exchange: 'NSE',
          sector: curated?.sector ?? null,
        };
        bySymbol.set(sym, meta);
        instruments.push(meta);
      }

      // Merge any curated ETFs or index constituents not yet in snapshot
      for (const [sym, meta] of curatedMap.entries()) {
        if (!bySymbol.has(sym)) {
          bySymbol.set(sym, meta);
          instruments.push(meta);
        }
      }
    }
  } catch {
    // Fallback to curated NSE universe
  }

  if (instruments.length === 0) {
    for (const [sym, meta] of curatedMap.entries()) {
      bySymbol.set(sym, meta);
      instruments.push(meta);
    }
  }

  const nifty500Set = new Set<string>([
    ...NIFTY50_SYMBOLS,
    ...NIFTY_NEXT50_SYMBOLS,
    ...MIDCAP150_SYMBOLS,
    ...Array.from(curatedMap.values())
      .filter((m) => m.type === 'EQ')
      .map((m) => m.symbol),
  ]);

  cachedUniverse = {
    instruments,
    bySymbol,
    nifty500Set,
    source,
    fetchedAt,
    expiresAt: now + UNIVERSE_CACHE_TTL_MS,
  };

  return cachedUniverse;
}

// ── Concurrency-Capped Live Quote Enrichment ───────────────────────────────────

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function worker() {
    while (true) {
      const current = nextIndex++;
      if (current >= items.length) break;
      results[current] = await fn(items[current]);
    }
  }

  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

const NSE_QUOTE_CACHE_TTL_MS = 20 * 1000;
const nseQuoteCache = new Map<string, { quote: NseStockQuote | null; expiresAt: number }>();

async function fetchLiveQuoteWithTimeout(symbol: string, timeoutMs = 3500): Promise<NseStockQuote | null> {
  const now = Date.now();
  const cached = nseQuoteCache.get(symbol);
  if (cached && cached.expiresAt > now) {
    return cached.quote;
  }
  try {
    const quote = await Promise.race([
      nseMcpClient.getStockQuote(symbol),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
    nseQuoteCache.set(symbol, { quote, expiresAt: Date.now() + NSE_QUOTE_CACHE_TTL_MS });
    return quote;
  } catch {
    return null;
  }
}

async function enrichWithLiveQuotes(metas: UniverseInstrumentMeta[]): Promise<LiveUniverseInstrument[]> {
  if (metas.length === 0) return [];

  // Run live quotes and decoupled slow fundamentals concurrently (never let fundamentals block quotes)
  const [quotes, fundamentalsList] = await Promise.all([
    mapWithConcurrency(metas, 8, (meta) => fetchLiveQuoteWithTimeout(meta.symbol, 3500)),
    Promise.all(metas.map((meta) => getInstrumentFundamentals(meta.symbol, 'IN'))),
  ]);

  const fundBySym = new Map<string, InstrumentFundamentals>(
    fundamentalsList.map((f) => [f.symbol, f])
  );

  return metas.map((meta, idx) => {
    const quote = quotes[idx];
    const f = fundBySym.get(meta.symbol);
    // Last Close fallback: usable even when live ticks are unavailable (weekends / after-hours)
    const lastClose =
      quote && Number.isFinite(quote.preClosePrice) && quote.preClosePrice > 0
        ? +quote.preClosePrice.toFixed(2)
        : null;
    const fiftyTwoWeekHigh =
      quote && Number.isFinite(quote.fiftyTwoWeekHigh) && quote.fiftyTwoWeekHigh > 0
        ? +quote.fiftyTwoWeekHigh.toFixed(2)
        : f?.fiftyTwoWeekHigh ?? null;
    const fiftyTwoWeekLow =
      quote && Number.isFinite(quote.fiftyTwoWeekLow) && quote.fiftyTwoWeekLow > 0
        ? +quote.fiftyTwoWeekLow.toFixed(2)
        : f?.fiftyTwoWeekLow ?? null;
    const sector = meta.sector ?? f?.sector ?? null;

    if (quote && Number.isFinite(quote.lastTradedPrice) && quote.lastTradedPrice > 0) {
      return {
        ...meta,
        sector,
        instrumentType: meta.type,
        ltp: +quote.lastTradedPrice.toFixed(2),
        lastClose,
        changePct: Number.isFinite(quote.perChange) ? +quote.perChange.toFixed(2) : null,
        volume: Number.isFinite(quote.volume) ? quote.volume : null,
        fiftyTwoWeekHigh,
        fiftyTwoWeekLow,
        peRatio: f?.peRatio ?? null,
        pbRatio: f?.pbRatio ?? null,
        dividendYieldPct: f?.dividendYieldPct ?? null,
        expenseRatioPct: f?.expenseRatioPct ?? null,
        beta: f?.beta ?? null,
        quoteSource: 'NSE_OFFICIAL_MCP',
        updatedAt: quote.latestTimestamp || quote.updatedAt || null,
        fundamentalsSource: f?.fundamentalsSource ?? 'UNAVAILABLE',
        fundamentalsAsOf: f?.fundamentalsAsOf ?? null,
      };
    }

    return {
      ...meta,
      sector,
      instrumentType: meta.type,
      ltp: null,
      lastClose,
      changePct: null,
      volume: null,
      fiftyTwoWeekHigh,
      fiftyTwoWeekLow,
      peRatio: f?.peRatio ?? null,
      pbRatio: f?.pbRatio ?? null,
      dividendYieldPct: f?.dividendYieldPct ?? null,
      expenseRatioPct: f?.expenseRatioPct ?? null,
      beta: f?.beta ?? null,
      quoteSource: lastClose !== null ? 'NSE_OFFICIAL_MCP' : 'UNAVAILABLE',
      updatedAt: quote?.latestTimestamp || quote?.updatedAt || null,
      fundamentalsSource: f?.fundamentalsSource ?? 'UNAVAILABLE',
      fundamentalsAsOf: f?.fundamentalsAsOf ?? null,
    };
  });
}

// ── Search & Index Selection ───────────────────────────────────────────────────

function rankSearchMatches(items: UniverseInstrumentMeta[], query: string): UniverseInstrumentMeta[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;

  const scored: Array<{ item: UniverseInstrumentMeta; score: number }> = [];
  for (const item of items) {
    const sym = item.symbol.toLowerCase();
    const name = item.name.toLowerCase();
    const sector = (item.sector || '').toLowerCase();

    let score = 0;
    if (sym === q) score = 1000;
    else if (sym.startsWith(q)) score = 800 - sym.length;
    else if (sym.includes(q)) score = 600 - sym.indexOf(q);
    else if (name.startsWith(q)) score = 500;
    else if (name.split(/\s+/).some((w) => w.startsWith(q))) score = 400;
    else if (name.includes(q)) score = 300;
    else if (sector.includes(q)) score = 150;

    if (score > 0) {
      // Slightly boost NIFTY 50 / NIFTY 100 / ETFs for better relevance
      if (NIFTY50_SET.has(item.symbol)) score += 40;
      else if (NIFTY100_SET.has(item.symbol)) score += 20;
      else if (item.type === 'ETF') score += 10;
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.symbol.localeCompare(b.item.symbol));
  return scored.map((s) => s.item);
}

function orderByList(
  items: UniverseInstrumentMeta[],
  orderedSymbols: readonly string[]
): UniverseInstrumentMeta[] {
  const orderMap = new Map(orderedSymbols.map((s, idx) => [s, idx]));
  return [...items].sort((a, b) => {
    const ia = orderMap.get(a.symbol) ?? Number.MAX_SAFE_INTEGER;
    const ib = orderMap.get(b.symbol) ?? Number.MAX_SAFE_INTEGER;
    if (ia !== ib) return ia - ib;
    return a.symbol.localeCompare(b.symbol);
  });
}

export interface QueryLiveUniverseParams {
  index?: LiveUniverseIndex;
  q?: string;
  limit?: number;
  offset?: number;
  symbols?: string[];
}

export async function queryLiveUniverse(params: QueryLiveUniverseParams): Promise<LiveUniverseResponse> {
  const universe = await getUniverse();
  const query = (params.q || '').trim();
  const index: LiveUniverseIndex = params.index || 'NIFTY50';
  const limit = Math.max(1, Math.min(100, params.limit ?? 25));
  const offset = Math.max(0, Math.floor(params.offset ?? 0));

  // 1. Batch symbol lookup mode
  if (params.symbols && params.symbols.length > 0) {
    const uniqueSymbols = Array.from(
      new Set(
        params.symbols
          .map((s) => s.trim().toUpperCase().replace(/^NSE:/i, ''))
          .filter(Boolean)
      )
    ).slice(0, 100);

    const requestedMetas: UniverseInstrumentMeta[] = [];
    for (const sym of uniqueSymbols) {
      const existing = universe.bySymbol.get(sym);
      if (existing) {
        requestedMetas.push(existing);
      } else if (isAllowedNseEquityOrEtf(sym, sym)) {
        requestedMetas.push({
          symbol: sym,
          name: sym,
          type: classifyInstrumentType(sym, sym),
          exchange: 'NSE',
          sector: null,
        });
      }
    }

    const enriched = await enrichWithLiveQuotes(requestedMetas);
    return {
      success: true,
      index: 'ALL',
      query: '',
      total: enriched.length,
      count: enriched.length,
      universeSource: universe.source,
      fetchedAt: new Date().toISOString(),
      instruments: enriched,
    };
  }

  // 2. Index / Universe filtering
  let pool: UniverseInstrumentMeta[];
  switch (index) {
    case 'NIFTY50':
      pool = orderByList(
        universe.instruments.filter((m) => NIFTY50_SET.has(m.symbol)),
        NIFTY50_SYMBOLS
      );
      break;
    case 'NIFTY100':
      pool = orderByList(
        universe.instruments.filter((m) => NIFTY100_SET.has(m.symbol)),
        [...NIFTY50_SYMBOLS, ...NIFTY_NEXT50_SYMBOLS]
      );
      break;
    case 'MIDCAP150':
      pool = orderByList(
        universe.instruments.filter((m) => MIDCAP150_SET.has(m.symbol)),
        MIDCAP150_SYMBOLS
      );
      break;
    case 'NIFTY500':
      pool = orderByList(
        universe.instruments.filter((m) => m.type === 'EQ' && universe.nifty500Set.has(m.symbol)),
        [...NIFTY50_SYMBOLS, ...NIFTY_NEXT50_SYMBOLS, ...MIDCAP150_SYMBOLS]
      );
      break;
    case 'ETFS':
      pool = orderByList(
        universe.instruments.filter((m) => m.type === 'ETF'),
        NSE_EQUITY_ETFS.map((e) => e.symbol)
      );
      break;
    case 'ALL':
    default:
      pool = orderByList(universe.instruments, [
        ...NIFTY50_SYMBOLS,
        ...NIFTY_NEXT50_SYMBOLS,
        ...NSE_EQUITY_ETFS.map((e) => e.symbol),
        ...MIDCAP150_SYMBOLS,
      ]);
      break;
  }

  // 3. Search filtering
  const filtered = query ? rankSearchMatches(pool, query) : pool;
  const page = filtered.slice(offset, offset + limit);
  const enriched = await enrichWithLiveQuotes(page);

  return {
    success: true,
    index,
    query,
    total: filtered.length,
    count: enriched.length,
    universeSource: universe.source,
    fetchedAt: new Date().toISOString(),
    instruments: enriched,
  };
}
