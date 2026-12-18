import { NextResponse } from 'next/server';

interface YahooChartResult {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      indicators?: { quote?: Array<{ close?: Array<number | null> }> };
    }>;
    error?: { description?: string };
  };
}

function tickerFor(symbol: string): string {
  const clean = symbol.trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
  const aliases: Record<string, string> = {
    NIFTY: '^NSEI',
    NIFTY50: '^NSEI',
    BANKNIFTY: '^NSEBANK',
  };
  if (aliases[clean]) return aliases[clean];
  if (clean.startsWith('^') || clean.endsWith('.NS')) return clean;
  const usSymbols = new Set(['SPY', 'QQQ', 'TLT', 'IEF', 'GLD', 'DBC', 'BIL', 'EFA', 'IWM', 'TQQQ', 'SVXY', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA']);
  return usSymbols.has(clean) ? clean : `${clean}.NS`;
}

/**
 * Server-side daily historical prices. No invented/proxy prices are returned.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const symbol = searchParams.get('symbol')?.trim();
  const range = searchParams.get('range') || '5y';
  if (!symbol) return NextResponse.json({ error: 'symbol is required' }, { status: 400 });
  if (!['1y', '2y', '5y', '10y'].includes(range)) {
    return NextResponse.json({ error: 'range must be 1y, 2y, 5y, or 10y' }, { status: 400 });
  }

  try {
    const ticker = tickerFor(symbol);
    const endpoint = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=${range}&interval=1d&events=history`;
    const response = await fetch(endpoint, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CrucibleMarketData/1.0)' },
      signal: AbortSignal.timeout(12000),
      cache: 'no-store',
    });
    if (!response.ok) {
      return NextResponse.json({ error: `Historical market data unavailable for ${symbol}` }, { status: 502 });
    }
    const payload = await response.json() as YahooChartResult;
    const result = payload.chart?.result?.[0];
    const timestamps = result?.timestamp || [];
    const closes = result?.indicators?.quote?.[0]?.close || [];
    const prices: Record<string, number> = {};
    for (let i = 0; i < timestamps.length; i++) {
      const close = closes[i];
      if (typeof close === 'number' && Number.isFinite(close) && close > 0) {
        const date = new Date(timestamps[i] * 1000).toISOString().slice(0, 10);
        prices[date] = close;
      }
    }
    if (!Object.keys(prices).length) {
      return NextResponse.json({ error: `No valid daily history found for ${symbol}` }, { status: 404 });
    }
    return NextResponse.json({ symbol: symbol.toUpperCase(), ticker, interval: '1d', prices });
  } catch {
    return NextResponse.json({ error: `Unable to retrieve daily history for ${symbol}` }, { status: 502 });
  }
}
