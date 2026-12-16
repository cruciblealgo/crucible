/**
 * Official NSE Model Context Protocol (MCP) Client
 * =================================================
 * Connects directly to the National Stock Exchange of India (NSE) official
 * MCP server: https://mcp.nseindia.in/cmmkt/mcp
 * 
 * Transport: Streamable HTTP / Server-Sent Events (SSE) with JSON-RPC 2.0
 * Authentication: Zero API key / no auth required by NSE
 * 
 * Capabilities:
 * - Real-time equity quotes (LTP, OHLC, volume, 52-week range)
 * - Real-time indices (NIFTY 50, NIFTY BANK, INDIA VIX)
 * - Top gainers, losers, and market movers
 * - Active listed equities security master
 */

export interface NseStockQuote {
  symbol: string;
  series?: string;
  openPrice: number;
  highPrice: number;
  lowPrice: number;
  preClosePrice: number;
  lastTradedPrice: number;
  change: number;
  perChange: number;
  volume: number;
  fiftyTwoWeekHigh: number;
  fiftyTwoWeekLow: number;
  latestTimestamp?: string;
  updatedAt: string;
  source: 'NSE_OFFICIAL_MCP';
}

export interface NseIndexQuote {
  indexName: string;
  last: number;
  variation: number;
  percentChange: number;
  open: number;
  high: number;
  low: number;
  previousClose: number;
  yearHigh?: number;
  yearLow?: number;
  indicativeClose?: number;
  updatedAt: string;
  source: 'NSE_OFFICIAL_MCP';
}

export interface NseMarketMover {
  symbol: string;
  series: string;
  lastPrice: number;
  prevClose: number;
  change: number;
  pChange: number;
  totalTradedVolume: number;
}

export interface NseMarketMoversResult {
  gainers: NseMarketMover[];
  losers: NseMarketMover[];
  updatedAt: string;
  source: 'NSE_OFFICIAL_MCP';
}

class NseMcpClient {
  private readonly baseUrl = 'https://mcp.nseindia.in/cmmkt/mcp';
  private sessionId: string | null = null;
  private sessionCookies: string | null = null;
  private lastSessionInitTime: number = 0;
  private readonly sessionTtlMs = 15 * 60 * 1000; // 15 minutes session reuse

  // In-memory cache to prevent redundant exchange network requests
  private quoteCache = new Map<string, { data: NseStockQuote; expiresAt: number }>();
  private indexCache = new Map<string, { data: NseIndexQuote; expiresAt: number }>();
  private moversCache: { data: NseMarketMoversResult; expiresAt: number } | null = null;
  private readonly cacheTtlMs = 5000; // 5-second live cache

  /**
   * Initializes or refreshes an active MCP session with the official NSE endpoint.
   */
  private async ensureSession(): Promise<boolean> {
    const now = Date.now();
    if (this.sessionId && (now - this.lastSessionInitTime < this.sessionTtlMs)) {
      return true;
    }

    try {
      const initPayload = {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: {
            name: 'crucible-quant-engine',
            version: '2.0.0'
          }
        }
      };

      const res = await fetch(this.baseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json, text/event-stream',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        },
        body: JSON.stringify(initPayload),
        signal: AbortSignal.timeout(6000),
      });

      if (!res.ok) {
        console.warn(`[NseMcpClient] Session init failed with status: ${res.status}`);
        return false;
      }

      this.sessionId = res.headers.get('mcp-session-id') || null;
      this.sessionCookies = res.headers.get('set-cookie') || null;
      this.lastSessionInitTime = now;
      return Boolean(this.sessionId);
    } catch (err) {
      console.warn('[NseMcpClient] Error initializing MCP session:', err);
      return false;
    }
  }

  /**
   * Executes a tool call over the established MCP session.
   */
  private async callTool(toolName: string, args: Record<string, any>): Promise<any | null> {
    const hasSession = await this.ensureSession();
    if (!hasSession) return null;

    try {
      const payload = {
        jsonrpc: '2.0',
        id: Math.floor(Math.random() * 100000),
        method: 'tools/call',
        params: {
          name: toolName,
          arguments: args
        }
      };

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Accept': 'application/json, text/event-stream',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Mcp-Session-Id': this.sessionId || '',
      };
      if (this.sessionCookies) {
        headers['Cookie'] = this.sessionCookies;
      }

      const res = await fetch(this.baseUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(6000),
      });

      if (res.status === 400 || res.status === 401) {
        // Session expired; reset and retry once
        this.sessionId = null;
        const reinit = await this.ensureSession();
        if (!reinit) return null;
        headers['Mcp-Session-Id'] = this.sessionId || '';
        const retryRes = await fetch(this.baseUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(6000),
        });
        if (!retryRes.ok) return null;
        return this.parseMcpResponse(await retryRes.text());
      }

      if (!res.ok) return null;
      return this.parseMcpResponse(await res.text());
    } catch (err) {
      console.warn(`[NseMcpClient] Error executing tool '${toolName}':`, err);
      return null;
    }
  }

  /**
   * Parses the MCP stream or JSON-RPC text response.
   */
  private parseMcpResponse(rawText: string): any | null {
    if (!rawText) return null;

    // Handle SSE event stream format (event: message \n data: {...})
    let jsonStr = rawText;
    if (rawText.includes('data:')) {
      const dataLines = rawText
        .split('\n')
        .filter(l => l.startsWith('data:'))
        .map(l => l.replace(/^data:\s*/, ''));
      jsonStr = dataLines.join('');
    }

    try {
      const parsed = JSON.parse(jsonStr);
      const textContent = parsed?.result?.content?.[0]?.text;
      if (textContent) {
        try {
          return JSON.parse(textContent);
        } catch {
          return textContent;
        }
      }
      return parsed?.result || null;
    } catch {
      return null;
    }
  }

  /**
   * Fetch real-time stock quote from official NSE MCP.
   */
  public async getStockQuote(rawSymbol: string): Promise<NseStockQuote | null> {
    const symbol = rawSymbol.trim().toUpperCase().replace(/^NSE:/i, '');
    const now = Date.now();

    const cached = this.quoteCache.get(symbol);
    if (cached && cached.expiresAt > now) {
      return cached.data;
    }

    const res = await this.callTool('cm_get_stock_quote', { symbol });
    if (!res || !res.stock) return null;

    const stock = res.stock;
    const quote: NseStockQuote = {
      symbol: stock.symbol || symbol,
      series: stock.series || 'EQ',
      openPrice: Number(stock.openPrice ?? stock.open ?? 0),
      highPrice: Number(stock.highPrice ?? stock.high ?? 0),
      lowPrice: Number(stock.lowPrice ?? stock.low ?? 0),
      preClosePrice: Number(stock.preClosePrice ?? stock.prevClose ?? 0),
      lastTradedPrice: Number(stock.lastTradedPrice ?? stock.ltp ?? stock.lastPrice ?? 0),
      change: Number(stock.change ?? ((stock.lastTradedPrice || 0) - (stock.preClosePrice || 0))),
      perChange: Number(stock.perChange ?? stock.pChange ?? 0),
      volume: Number(stock.volume ?? stock.totalTradedVolume ?? 0),
      fiftyTwoWeekHigh: Number(stock.fiftyTwoWeekHigh ?? stock.yearHigh ?? 0),
      fiftyTwoWeekLow: Number(stock.fiftyTwoWeekLow ?? stock.yearLow ?? 0),
      latestTimestamp: stock.latestTimestamp || res.updatedAt,
      updatedAt: res.updatedAt || new Date().toISOString(),
      source: 'NSE_OFFICIAL_MCP',
    };

    this.quoteCache.set(symbol, { data: quote, expiresAt: now + this.cacheTtlMs });
    return quote;
  }

  /**
   * Fetch real-time index quote from official NSE MCP (e.g. NIFTY 50, NIFTY BANK, INDIA VIX).
   */
  public async getIndexQuote(rawIndex: string): Promise<NseIndexQuote | null> {
    let indexName = rawIndex.trim().toUpperCase();
    if (indexName === 'NIFTY' || indexName === 'NIFTY50') indexName = 'NIFTY 50';
    if (indexName === 'BANKNIFTY' || indexName === 'BANK NIFTY') indexName = 'NIFTY BANK';
    if (indexName === 'FINNIFTY') indexName = 'NIFTY FINANCIAL SERVICES';
    if (indexName === 'VIX' || indexName === 'INDIAVIX') indexName = 'INDIA VIX';

    const now = Date.now();
    const cached = this.indexCache.get(indexName);
    if (cached && cached.expiresAt > now) {
      return cached.data;
    }

    const res = await this.callTool('cm_get_index_quote', { indexName });
    if (!res) return null;

    const data = res.index || res.data || res;
    const quote: NseIndexQuote = {
      indexName: data.indexName || data.name || indexName,
      last: Number(data.last ?? data.lastPrice ?? data.ltp ?? 0),
      variation: Number(data.variation ?? data.change ?? 0),
      percentChange: Number(data.percentChange ?? data.percChange ?? data.perChange ?? data.pChange ?? 0),
      open: Number(data.open ?? 0),
      high: Number(data.high ?? 0),
      low: Number(data.low ?? 0),
      previousClose: Number(data.previousClose ?? data.prevClose ?? 0),
      yearHigh: Number(data.yearHigh ?? 0),
      yearLow: Number(data.yearLow ?? 0),
      indicativeClose: Number(data.indicativeClose ?? 0),
      updatedAt: res.updatedAt || new Date().toISOString(),
      source: 'NSE_OFFICIAL_MCP',
    };

    if (quote.last > 0) {
      this.indexCache.set(indexName, { data: quote, expiresAt: now + this.cacheTtlMs });
      return quote;
    }
    return null;
  }

  /**
   * Fetch top gainers and losers across the cash market.
   */
  public async getMarketMovers(): Promise<NseMarketMoversResult | null> {
    const now = Date.now();
    if (this.moversCache && this.moversCache.expiresAt > now) {
      return this.moversCache.data;
    }

    const [gainersRes, losersRes] = await Promise.all([
      this.callTool('cm_get_live_gainers', {}),
      this.callTool('cm_get_live_losers', {}),
    ]);

    const parseList = (res: any): NseMarketMover[] => {
      if (!res) return [];
      const list = res.data || res.gainers || res.losers || (Array.isArray(res) ? res : []);
      if (!Array.isArray(list)) return [];
      return list.slice(0, 10).map((item: any) => ({
        symbol: item.symbol || '',
        series: item.series || 'EQ',
        lastPrice: Number(item.lastPrice || item.ltp || 0),
        prevClose: Number(item.prevClose || 0),
        change: Number(item.change || 0),
        pChange: Number(item.pChange || item.perChange || 0),
        totalTradedVolume: Number(item.totalTradedVolume || item.volume || 0),
      }));
    };

    const result: NseMarketMoversResult = {
      gainers: parseList(gainersRes),
      losers: parseList(losersRes),
      updatedAt: new Date().toISOString(),
      source: 'NSE_OFFICIAL_MCP',
    };

    this.moversCache = { data: result, expiresAt: now + (30 * 1000) }; // 30-sec cache for movers
    return result;
  }
}

// Export singleton instance
export const nseMcpClient = new NseMcpClient();
