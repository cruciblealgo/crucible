/**
 * Model Context Protocol (MCP) & Broker Market Data Gateway API
 * ==============================================================
 * Exposes real-time dual-market feeds across:
 * - Indian Markets via Official NSE Model Context Protocol (MCP)
 * - US Markets via Broker & Consolidated Feeds (Alpaca / Exchange)
 */

import { NextRequest, NextResponse } from 'next/server';
import { unifiedMarketService } from '@/lib/mcp/unified-market-service';
import { nseMcpClient } from '@/lib/mcp/nse-mcp-client';
import { usBrokerMarketService } from '@/lib/mcp/us-broker-market-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const symbol = searchParams.get('symbol')?.trim();
  const action = searchParams.get('action')?.trim().toLowerCase();
  const marketHint = (searchParams.get('market')?.toUpperCase() as 'US' | 'INDIA') || undefined;

  try {
    // 1. Action: Market Movers (Gainers & Losers from NSE MCP)
    if (action === 'movers') {
      const movers = await nseMcpClient.getMarketMovers();
      return NextResponse.json({
        success: true,
        data: movers,
        source: 'NSE_OFFICIAL_MCP',
        timestamp: new Date().toISOString(),
      });
    }

    // 2. Action: Major Benchmarks (Dual-Market)
    if (action === 'benchmarks') {
      const [nifty, banknifty, vix, usBenchmarks] = await Promise.all([
        nseMcpClient.getIndexQuote('NIFTY 50'),
        nseMcpClient.getIndexQuote('NIFTY BANK'),
        nseMcpClient.getIndexQuote('INDIA VIX'),
        usBrokerMarketService.getUsMajorBenchmarks(),
      ]);

      return NextResponse.json({
        success: true,
        data: {
          india: {
            nifty,
            banknifty,
            indiaVix: vix,
          },
          us: usBenchmarks,
        },
        timestamp: new Date().toISOString(),
      });
    }

    // 3. Single Instrument Real-Time Quote
    if (symbol) {
      const quote = await unifiedMarketService.getRealTimeQuote(symbol, marketHint);
      if (!quote) {
        return NextResponse.json(
          { success: false, error: `Quote not found for symbol: ${symbol}` },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        quote,
      });
    }

    return NextResponse.json(
      {
        success: false,
        error: 'Missing required query parameter. Provide ?symbol=<TICKER> or ?action=movers|benchmarks',
      },
      { status: 400 }
    );
  } catch (err: any) {
    console.error('[API /api/mcp/market-data Error]:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Internal server error querying market data' },
      { status: 500 }
    );
  }
}
