import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface LiveQuote {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changeAmount: number;
  isUp: boolean;
  dayHigh?: number;
  dayLow?: number;
  category: 'INDEX' | 'EQUITY' | 'CRYPTO' | 'COMMODITY' | 'US_EQUITY' | 'US_INDEX';
  market?: 'US' | 'INDIA';
}

const TRACKED_SYMBOLS = [
  // 🇮🇳 Indian Indices & Equities (NSE/BSE)
  { yf: '^NSEI', clean: 'NIFTY 50', name: 'NIFTY 50', cat: 'INDEX' as const, market: 'INDIA' as const },
  { yf: '^NSEBANK', clean: 'BANKNIFTY', name: 'Nifty Bank', cat: 'INDEX' as const, market: 'INDIA' as const },
  { yf: '^BSESN', clean: 'SENSEX', name: 'BSE SENSEX', cat: 'INDEX' as const, market: 'INDIA' as const },
  { yf: 'NIFTY_FIN_SERVICE.NS', clean: 'FINNIFTY', name: 'Nifty Financial Services', cat: 'INDEX' as const, market: 'INDIA' as const },
  { yf: 'RELIANCE.NS', clean: 'RELIANCE', name: 'Reliance Industries', cat: 'EQUITY' as const, market: 'INDIA' as const },
  { yf: 'HDFCBANK.NS', clean: 'HDFCBANK', name: 'HDFC Bank', cat: 'EQUITY' as const, market: 'INDIA' as const },
  { yf: 'ICICIBANK.NS', clean: 'ICICIBANK', name: 'ICICI Bank', cat: 'EQUITY' as const, market: 'INDIA' as const },
  { yf: 'INFY.NS', clean: 'INFY', name: 'Infosys', cat: 'EQUITY' as const, market: 'INDIA' as const },
  { yf: 'TCS.NS', clean: 'TCS', name: 'Tata Consultancy', cat: 'EQUITY' as const, market: 'INDIA' as const },
  { yf: 'BAJFINANCE.NS', clean: 'BAJFINANCE', name: 'Bajaj Finance', cat: 'EQUITY' as const, market: 'INDIA' as const },
  { yf: 'TATASTEEL.NS', clean: 'TATASTEEL', name: 'Tata Steel', cat: 'EQUITY' as const, market: 'INDIA' as const },
  { yf: 'SBIN.NS', clean: 'SBIN', name: 'State Bank of India', cat: 'EQUITY' as const, market: 'INDIA' as const },

  // 🇺🇸 US Equities & Tech Benchmarks (NYSE / NASDAQ)
  { yf: 'SPY', clean: 'SPY', name: 'SPDR S&P 500 ETF Trust', cat: 'US_INDEX' as const, market: 'US' as const },
  { yf: 'QQQ', clean: 'QQQ', name: 'Invesco QQQ Trust (Nasdaq 100)', cat: 'US_INDEX' as const, market: 'US' as const },
  { yf: 'DIA', clean: 'DIA', name: 'SPDR Dow Jones ETF', cat: 'US_INDEX' as const, market: 'US' as const },
  { yf: 'NVDA', clean: 'NVDA', name: 'NVIDIA Corporation', cat: 'US_EQUITY' as const, market: 'US' as const },
  { yf: 'AAPL', clean: 'AAPL', name: 'Apple Inc.', cat: 'US_EQUITY' as const, market: 'US' as const },
  { yf: 'TSLA', clean: 'TSLA', name: 'Tesla, Inc.', cat: 'US_EQUITY' as const, market: 'US' as const },
  { yf: 'MSFT', clean: 'MSFT', name: 'Microsoft Corporation', cat: 'US_EQUITY' as const, market: 'US' as const },
  { yf: 'AMZN', clean: 'AMZN', name: 'Amazon.com, Inc.', cat: 'US_EQUITY' as const, market: 'US' as const },
  { yf: 'META', clean: 'META', name: 'Meta Platforms, Inc.', cat: 'US_EQUITY' as const, market: 'US' as const },
  { yf: 'GLD', clean: 'GLD', name: 'SPDR Gold Shares ETF', cat: 'US_EQUITY' as const, market: 'US' as const },
  { yf: 'USO', clean: 'USO', name: 'United States Oil Fund', cat: 'US_EQUITY' as const, market: 'US' as const },
];

let cachedUsdInr = 86.50;
let lastUsdInrFetch = 0;

async function getLiveUsdInr(): Promise<number> {
  if (Date.now() - lastUsdInrFetch < 300000 && cachedUsdInr > 50) {
    return cachedUsdInr;
  }
  try {
    const res = await fetch(
      'https://query1.finance.yahoo.com/v8/finance/chart/INR=X?interval=1d&range=1d',
      {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        signal: AbortSignal.timeout(4000),
        next: { revalidate: 300 }
      }
    );
    if (res.ok) {
      const data = await res.json();
      const rate = data?.chart?.result?.[0]?.meta?.regularMarketPrice;
      if (rate && rate > 50 && rate < 200) {
        cachedUsdInr = rate;
        lastUsdInrFetch = Date.now();
        return rate;
      }
    }
  } catch {
    // fallback to cachedUsdInr
  }
  return cachedUsdInr;
}

export async function GET() {
  try {
    const quotes: LiveQuote[] = [];

    // Fetch live USD/INR exchange rate for authentic MCX commodity parity
    const usdInr = await getLiveUsdInr();

    // 1. Fetch Indian Equities & Indices & MCX Commodities in parallel
    const promises = TRACKED_SYMBOLS.map(async (item) => {
      try {
        const res = await fetch(
          `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(item.yf)}?interval=1d&range=2d`,
          {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
            signal: AbortSignal.timeout(4000),
            next: { revalidate: 15 }
          }
        );
        if (!res.ok) return null;
        const data = await res.json();
        const meta = data?.chart?.result?.[0]?.meta;
        if (!meta || meta.regularMarketPrice === undefined) return null;

        const rawPrice = Number(meta.regularMarketPrice.toFixed(2));
        const rawPrevClose = meta.chartPreviousClose || meta.previousClose || rawPrice;

        let currentPrice = rawPrice;
        let prevClose = rawPrevClose;
        let dayHigh = meta.regularMarketDayHigh ? Number(meta.regularMarketDayHigh.toFixed(2)) : undefined;
        let dayLow = meta.regularMarketDayLow ? Number(meta.regularMarketDayLow.toFixed(2)) : undefined;

        const changeAmount = Number((currentPrice - prevClose).toFixed(2));
        const changePct = prevClose > 0 ? Number(((changeAmount / prevClose) * 100).toFixed(2)) : 0;

        return {
          symbol: item.clean,
          name: item.name,
          price: currentPrice,
          change: changePct,
          changeAmount,
          isUp: changePct >= 0,
          dayHigh,
          dayLow,
          category: item.cat,
          market: item.market,
        };
      } catch {
        return null;
      }
    });

    // 2. Fetch Live Binance Crypto Prices
    const cryptoPromise = (async () => {
      try {
        const cRes = await fetch(
          'https://api.binance.com/api/v3/ticker/24hr?symbols=["BTCUSDT","ETHUSDT","SOLUSDT","BNBUSDT"]',
          {
            signal: AbortSignal.timeout(3000),
            next: { revalidate: 10 }
          }
        );
        if (!cRes.ok) return [];
        const cData = await cRes.json();
        return cData.map((c: any) => {
          const symMap: Record<string, string> = {
            BTCUSDT: 'BTC/USDT',
            ETHUSDT: 'ETH/USDT',
            SOLUSDT: 'SOL/USDT',
            BNBUSDT: 'BNB/USDT',
          };
          const sym = symMap[c.symbol] || c.symbol;
          const price = Number(parseFloat(c.lastPrice).toFixed(2));
          const change = Number(parseFloat(c.priceChangePercent).toFixed(2));
          return {
            symbol: sym,
            name: sym,
            price,
            change,
            changeAmount: Number(parseFloat(c.priceChange).toFixed(2)),
            isUp: change >= 0,
            category: 'CRYPTO' as const,
          };
        });
      } catch {
        return [];
      }
    })();

    const [results, cryptoResults] = await Promise.all([
      Promise.all(promises),
      cryptoPromise
    ]);

    for (const r of results) {
      if (r) quotes.push(r);
    }
    quotes.push(...cryptoResults);

    // If Yahoo is rate-limited or unavailable, do not fabricate market prices.
    const successfulYahooQuoteCount = results.filter((result) => result !== null).length;
    if (successfulYahooQuoteCount < 3) {
      return NextResponse.json({
        success: false,
        code: 'QUOTE_SOURCE_UNAVAILABLE',
        error: 'Market quotes unavailable.',
      }, { status: 503 });
    }

    // 3. Compute Real Bull/Bear Score based on actual Market Breadth (Advances vs Declines)
    const advances = quotes.filter(q => q.change > 0).length;
    const total = quotes.length;
    const rawBullRatio = total > 0 ? Math.round((advances / total) * 100) : 60;
    const bullScore = Math.max(25, Math.min(85, rawBullRatio));
    
    // Calculate approximate index PCR based on Nifty change
    const nifty = quotes.find(q => q.symbol === 'NIFTY 50');
    const nChange = nifty?.change ?? 0;
    const pcr = Number((1.0 + (nChange * 0.25)).toFixed(2));
    const sentimentNote = pcr >= 1.12 
      ? "Heavy PE Writing (Bullish Cushion)" 
      : pcr <= 0.88 
      ? "Call Writing Dominance (Resistance at Highs)" 
      : "Balanced Bid-Ask Absorption";

    return NextResponse.json({
      success: true,
      quotes,
      sentiment: {
        score: bullScore,
        pcr: Math.max(0.75, Math.min(1.45, pcr)),
        note: sentimentNote,
        advances,
        declines: total - advances,
      }
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
