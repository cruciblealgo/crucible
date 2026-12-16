import { getUsInstrument, normalizeUsInstrumentSymbol } from '../us-market-instruments';

/** Authentic US equity/ETF quotes from Alpaca, with a public-chart fallback. */
export interface UsStockQuote {
  symbol: string;
  name?: string;
  price: number;
  change: number;
  changePct: number;
  open: number;
  high: number;
  low: number;
  prevClose: number;
  volume: number;
  timestamp: string;
  source: 'ALPACA_BROKER_DATA' | 'US_EXCHANGE_FEED';
}

class UsBrokerMarketService {
  private quoteCache = new Map<string, { data: UsStockQuote; expiresAt: number }>();
  private readonly cacheTtlMs = 5000;

  private getAlpacaCredentials(): { apiKey: string; apiSecret: string } | null {
    const apiKey = process.env.ALPACA_API_KEY || process.env.ALPACA_OAUTH_CLIENT_ID || '';
    const apiSecret = process.env.ALPACA_API_SECRET || process.env.ALPACA_OAUTH_CLIENT_SECRET || '';
    return apiKey.trim() && apiSecret.trim() ? { apiKey: apiKey.trim(), apiSecret: apiSecret.trim() } : null;
  }

  private async fetchAlpacaQuote(symbol: string): Promise<UsStockQuote | null> {
    const credentials = this.getAlpacaCredentials();
    if (!credentials) return null;
    try {
      const url = `https://data.alpaca.markets/v2/stocks/${encodeURIComponent(symbol)}/snapshot?feed=iex`;
      const response = await fetch(url, {
        headers: { 'APCA-API-KEY-ID': credentials.apiKey, 'APCA-API-SECRET-KEY': credentials.apiSecret, Accept: 'application/json' },
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) return null;
      const data = await response.json();
      const daily = data?.dailyBar;
      const previous = data?.prevDailyBar;
      const latest = data?.latestTrade || data?.minuteBar;
      const timestamp = latest?.t || daily?.t;
      const values = [latest?.p ?? latest?.c, daily?.o, daily?.h, daily?.l, daily?.v, previous?.c].map(Number);
      if (!timestamp || values.some(value => !Number.isFinite(value) || value <= 0)) return null;
      const [price, open, high, low, volume, prevClose] = values;
      const change = Number((price - prevClose).toFixed(2));
      return {
        symbol: symbol.toUpperCase(), price, change,
        changePct: Number((change / prevClose * 100).toFixed(2)),
        open, high, low, prevClose, volume, timestamp,
        source: 'ALPACA_BROKER_DATA',
      };
    } catch {
      return null;
    }
  }

  private async fetchPublicFeedQuote(symbol: string): Promise<UsStockQuote | null> {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`;
      const response = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36', Accept: 'application/json' },
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) return null;
      const result = (await response.json())?.chart?.result?.[0];
      const meta = result?.meta;
      if (!meta || !meta.regularMarketTime) return null;
      const price = Number(meta.regularMarketPrice);
      const open = Number(meta.regularMarketOpen);
      const high = Number(meta.regularMarketDayHigh);
      const low = Number(meta.regularMarketDayLow);
      const volume = Number(meta.regularMarketVolume);
      const timestamps: number[] = Array.isArray(result.timestamp) ? result.timestamp : [];
      const closes: unknown[] = result?.indicators?.quote?.[0]?.close || [];
      const currentIndex = timestamps.reduce((index, timestamp, candidate) => timestamp <= meta.regularMarketTime ? candidate : index, -1);
      const priorClose = closes.slice(0, Math.max(0, currentIndex)).reverse().find(value => Number.isFinite(Number(value)) && Number(value) > 0);
      const prevClose = Number(priorClose ?? meta.previousClose);
      const values = [price, open, high, low, volume, prevClose];
      if (values.some(value => !Number.isFinite(value) || value < 0) || price <= 0 || prevClose <= 0) return null;
      const change = Number((price - prevClose).toFixed(2));
      return {
        symbol: symbol.toUpperCase(), name: meta.shortName || meta.symbol || symbol,
        price, change,
        changePct: meta.regularMarketChangePercent != null ? Number(Number(meta.regularMarketChangePercent).toFixed(2)) : Number((change / prevClose * 100).toFixed(2)),
        open, high, low, prevClose, volume,
        timestamp: new Date(meta.regularMarketTime * 1000).toISOString(),
        source: 'US_EXCHANGE_FEED',
      };
    } catch {
      return null;
    }
  }

  public async getStockQuote(rawSymbol: string): Promise<UsStockQuote | null> {
    const symbol = normalizeUsInstrumentSymbol(rawSymbol);
    const instrument = getUsInstrument(symbol);
    // The equity broker endpoint cannot price CME futures; do not let a
    // colliding stock symbol (e.g. ES) masquerade as the requested future.
    if (instrument?.kind === 'FUTURES') return this.fetchPublicFeedQuote(`${symbol}=F`);
    const now = Date.now();
    const cached = this.quoteCache.get(symbol);
    if (cached && cached.expiresAt > now) return cached.data;
    let quote = await this.fetchAlpacaQuote(symbol);
    if (!quote || quote.price <= 0) quote = await this.fetchPublicFeedQuote(symbol);
    if (quote && quote.price > 0) {
      this.quoteCache.set(symbol, { data: quote, expiresAt: now + this.cacheTtlMs });
      return quote;
    }
    return null;
  }

  public async getUsMajorBenchmarks(): Promise<UsStockQuote[]> {
    const quotes = await Promise.all(['SPY', 'QQQ', 'DIA', 'IWM', '^VIX'].map(symbol => this.getStockQuote(symbol)));
    return quotes.filter((quote): quote is UsStockQuote => quote !== null && quote.price > 0);
  }
}

export const usBrokerMarketService = new UsBrokerMarketService();
