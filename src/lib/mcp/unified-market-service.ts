/**
 * Unified Dual-Market Quantitative Service
 * =========================================
 * Integrates:
 * 1. Official NSE Model Context Protocol (MCP) Stream (Indian Cash & F&O)
 * 2. US Broker & Consolidated Market Data Bridge (NYSE, NASDAQ, CBOE)
 * 
 * Provides normalized real-time ground truth across Wall Street and Dalal Street.
 */

import { nseMcpClient, type NseStockQuote, type NseIndexQuote, type NseMarketMoversResult } from './nse-mcp-client';
import { usBrokerMarketService, type UsStockQuote } from './us-broker-market-service';

export interface MarketQuoteProvenance {
  symbol: string;
  source: string;
  quote_timestamp: string;
  retrieved_at: string;
  stale: boolean;
  age_ms: number | null;
}

export interface UnifiedMarketQuote {
  symbol: string;
  name?: string;
  price: number;
  change: number;
  changePct: number;
  high: number;
  low: number;
  prevClose: number;
  volume?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  market: 'US' | 'INDIA';
  source: 'NSE_OFFICIAL_MCP' | 'ALPACA_BROKER_DATA' | 'US_EXCHANGE_FEED' | 'YAHOO_PUBLIC_FEED';
  timestamp: string;
}

export interface MarketPromptSummary {
  text: string;
  quotes: MarketQuoteProvenance[];
}

// Known common US symbols
const US_EQUITIES_SET = new Set([
  'SPY', 'QQQ', 'DIA', 'IWM', 'VIX', '^VIX', 'NVDA', 'AAPL', 'MSFT', 'AMZN', 'GOOGL', 'GOOG',
  'META', 'TSLA', 'AMD', 'NFLX', 'PLTR', 'COIN', 'ARM', 'SMCI', 'UBER', 'DIS', 'BA', 'BABA',
  'INTC', 'CRM', 'ORCL', 'AVGO', 'QCOM', 'TXN', 'CSCO', 'IBM', 'NOW', 'SNOW', 'ABNB',
]);

// Known Indian indices
const INDIAN_INDICES_SET = new Set([
  'NIFTY', 'NIFTY 50', 'NIFTY50', 'BANKNIFTY', 'BANK NIFTY', 'NIFTY BANK',
  'FINNIFTY', 'FIN NIFTY', 'MIDCPNIFTY', 'SENSEX', 'INDIA VIX', 'INDIAVIX',
]);

export class UnifiedMarketService {
  /**
   * Identifies whether a given symbol belongs to the US or Indian market.
   */
  public detectMarket(rawSymbol: string, hint?: 'US' | 'INDIA'): 'US' | 'INDIA' {
    if (hint) return hint;
    const s = rawSymbol.trim().toUpperCase().replace(/^(NSE:|BSE:|NASDAQ:|NYSE:|AMEX:)/i, '');
    if (US_EQUITIES_SET.has(s) || s.startsWith('^')) {
      return 'US';
    }
    if (INDIAN_INDICES_SET.has(s)) {
      return 'INDIA';
    }
    // If symbol has exchange prefix
    if (/^(NASDAQ|NYSE|AMEX):/i.test(rawSymbol)) return 'US';
    if (/^(NSE|BSE):/i.test(rawSymbol)) return 'INDIA';

    // Default to INDIA if unknown single-word equity unless explicitly US context
    return 'INDIA';
  }

  /**
   * Retrieves an authentic real-time quote across Wall Street and Dalal Street.
   */
  public async getRealTimeQuote(rawSymbol: string, hint?: 'US' | 'INDIA'): Promise<UnifiedMarketQuote | null> {
    const clean = rawSymbol.trim().toUpperCase();
    const market = this.detectMarket(clean, hint);

    if (market === 'INDIA') {
      // 1. Check if it's an Indian index
      const isIndex = INDIAN_INDICES_SET.has(clean) || clean.includes('NIFTY') || clean.includes('SENSEX') || clean.includes('VIX');
      if (isIndex) {
        const indexQuote: NseIndexQuote | null = await nseMcpClient.getIndexQuote(clean);
        if (indexQuote && indexQuote.last > 0) {
          return {
            symbol: indexQuote.indexName,
            price: indexQuote.last,
            change: indexQuote.variation,
            changePct: indexQuote.percentChange,
            high: indexQuote.high,
            low: indexQuote.low,
            prevClose: indexQuote.previousClose,
            fiftyTwoWeekHigh: indexQuote.yearHigh,
            fiftyTwoWeekLow: indexQuote.yearLow,
            market: 'INDIA',
            source: 'NSE_OFFICIAL_MCP',
            timestamp: indexQuote.updatedAt,
          };
        }
      }

      // 2. Query NSE Stock Quote
      const stockQuote: NseStockQuote | null = await nseMcpClient.getStockQuote(clean);
      if (stockQuote && stockQuote.lastTradedPrice > 0) {
        return {
          symbol: stockQuote.symbol,
          price: stockQuote.lastTradedPrice,
          change: stockQuote.change,
          changePct: stockQuote.perChange,
          high: stockQuote.highPrice,
          low: stockQuote.lowPrice,
          prevClose: stockQuote.preClosePrice,
          volume: stockQuote.volume,
          fiftyTwoWeekHigh: stockQuote.fiftyTwoWeekHigh,
          fiftyTwoWeekLow: stockQuote.fiftyTwoWeekLow,
          market: 'INDIA',
          source: 'NSE_OFFICIAL_MCP',
          timestamp: stockQuote.latestTimestamp || stockQuote.updatedAt,
        };
      }
    }

    // US Market (Alpaca / US Exchange Feed)
    const usQuote: UsStockQuote | null = await usBrokerMarketService.getStockQuote(clean);
    if (usQuote && usQuote.price > 0) {
      return {
        symbol: usQuote.symbol,
        name: usQuote.name,
        price: usQuote.price,
        change: usQuote.change,
        changePct: usQuote.changePct,
        high: usQuote.high,
        low: usQuote.low,
        prevClose: usQuote.prevClose,
        volume: usQuote.volume,
        market: 'US',
        source: usQuote.source,
        timestamp: usQuote.timestamp,
      };
    }

    return null;
  }

  /**
   * Retrieves top market gainers and losers from the official NSE MCP server.
   */
  public async getNseMarketMovers(): Promise<NseMarketMoversResult | null> {
    return nseMcpClient.getMarketMovers();
  }

  /**
   * Scans a user query or strategy context and enriches it with real-time exchange ground truth.
   * Injects live numbers directly into the Copilot context before LLM reasoning.
   */
  public async getRealTimeMarketSummaryForPrompt(prompt: string, marketContext?: string): Promise<MarketPromptSummary | null> {
    const lp = prompt.toLowerCase();
    const insights: string[] = [];
    const quoteMetadata: MarketQuoteProvenance[] = [];

    // 1. Detect if asking about Market Movers / Gainers / Losers
    const isAskingMovers = /\b(gainers?|losers?|market\s*movers?|top\s*stocks?|advances?|declines?)\b/i.test(lp);
    if (isAskingMovers) {
      try {
        const movers = await this.getNseMarketMovers();
        if (movers && (movers.gainers.length > 0 || movers.losers.length > 0)) {
          const topGainersStr = movers.gainers.slice(0, 3).map(g => `${g.symbol}: ₹${g.lastPrice.toFixed(2)} (+${g.pChange.toFixed(2)}%)`).join(', ');
          const topLosersStr = movers.losers.slice(0, 3).map(l => `${l.symbol}: ₹${l.lastPrice.toFixed(2)} (${l.pChange.toFixed(2)}%)`).join(', ');
          insights.push(`[NSE MCP OFFICIAL MARKET MOVERS]:\n• Top Gainers: ${topGainersStr || 'N/A'}\n• Top Losers: ${topLosersStr || 'N/A'}`);
        }
      } catch {}
    }

    // 2. Detect Specific Symbols in Prompt
    const potentialSymbols = [
      // Indices
      'NIFTY', 'BANKNIFTY', 'FINNIFTY', 'SENSEX', 'INDIA VIX', 'SPY', 'QQQ', 'IWM', 'DIA', 'VIX',
      // Common Equities
      'RELIANCE', 'TCS', 'HDFCBANK', 'ICICIBANK', 'INFY', 'SBIN', 'TATAMOTORS', 'BAJFINANCE',
      'NVDA', 'AAPL', 'MSFT', 'AMZN', 'TSLA', 'META', 'PLTR', 'COIN', 'ARM', 'SMCI'
    ];

    const matchedSymbols = potentialSymbols.filter(sym => {
      const pattern = new RegExp(`\\b${sym.replace('^', '\\^')}\\b`, 'i');
      return pattern.test(prompt);
    });

    if (matchedSymbols.length > 0) {
      const quotes = await Promise.all(
        matchedSymbols.slice(0, 4).map(s => this.getRealTimeQuote(s))
      );

      const validQuotes = quotes.filter((q): q is UnifiedMarketQuote => q !== null && q.price > 0);
      if (validQuotes.length > 0) {
        const retrievedAt = new Date().toISOString();
        const quoteLines = validQuotes.map(q => {
          const curr = q.market === 'US' ? '$' : '₹';
          const sign = q.change >= 0 ? '+' : '';
          const highLow = q.fiftyTwoWeekHigh ? ` (52W H: ${curr}${q.fiftyTwoWeekHigh} / L: ${curr}${q.fiftyTwoWeekLow})` : '';
          const timestamp = String(q.timestamp || '');
          const ageMs = timestamp && Number.isFinite(Date.parse(timestamp)) ? Math.max(0, Date.now() - Date.parse(timestamp)) : null;
          const stale = ageMs === null || ageMs > 60_000;
          quoteMetadata.push({ symbol: q.symbol, source: q.source, quote_timestamp: timestamp, retrieved_at: retrievedAt, stale, age_ms: ageMs });
          return `• ${q.symbol} (${q.market}): ${curr}${q.price.toFixed(2)} [${sign}${q.change.toFixed(2)} / ${sign}${q.changePct.toFixed(2)}%]${highLow} via ${q.source}; source_timestamp=${timestamp || 'UNKNOWN'}; retrieved_at=${retrievedAt}; stale=${stale}`;
        });
        insights.push(`[AUTHENTIC REAL-TIME EXCHANGE/BROKER QUOTES]:\n${quoteLines.join('\n')}`);
      }
    }

    if (insights.length === 0) return null;
    return { text: insights.join('\n\n'), quotes: quoteMetadata };
  }
}

// Export singleton instance
export const unifiedMarketService = new UnifiedMarketService();
