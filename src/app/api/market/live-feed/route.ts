export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import {
  marketStreamManager,
  normalizeBrokerTick,
  validateTickForExecution,
  isTickFresh,
  SupportedBrokerStream,
} from '@/lib/broker-websocket-feed';
import { getLiveMacroQuotes, fetchPublicExchangeQuote } from '@/lib/official-nse-market-data';

const KNOWN_US_SYMBOLS = new Set([
  'SPY', 'VOO', 'IVV', 'QQQ', 'TQQQ', 'SQQQ', 'DIA', 'IWM', 'GLD', 'IAU',
  'TLT', 'IEF', 'BND', 'SHY', 'AGG', 'BIL', 'USO', 'VTI', 'XLF', 'XLK',
  'XLE', 'XLV', 'XLY', 'XLI', 'XLP', 'XLU', 'VGT', 'VDE', 'SMH', 'SOXX',
  'NVDA', 'AAPL', 'MSFT', 'AMZN', 'META', 'GOOGL', 'TSLA', 'JPM', 'BAC', 'PG', 'XOM',
]);

async function fetchBatchPublicQuote(rawSym: string, marketHint: string | null) {
  const cleanSym = rawSym.replace(/^(US:|NSE:|BSE:|NASDAQ:|NYSE:)/i, '').trim().toUpperCase();
  const isUsSymbol =
    rawSym.startsWith('US:') ||
    rawSym.startsWith('NASDAQ:') ||
    rawSym.startsWith('NYSE:') ||
    marketHint === 'US' ||
    KNOWN_US_SYMBOLS.has(cleanSym);

  try {
    if (isUsSymbol) {
      const q = await fetchPublicExchangeQuote(cleanSym);
      if (q?.price && q.price > 0) {
        return {
          symbol: cleanSym,
          price: q.price,
          changePct: q.changePct ?? null,
          quoteTime: q.marketTime,
          source: 'EXCHANGE_LIVE_QUOTE',
        };
      }
      return null;
    }

    const macroData = await getLiveMacroQuotes(cleanSym);
    if (macroData?.spot_price && macroData.spot_price > 0) {
      return {
        symbol: cleanSym,
        price: macroData.spot_price,
        changePct: macroData.change_pct ?? null,
        quoteTime: macroData.market_time,
        source: macroData.data_source,
      };
    }
  } catch {
    // Public feed fallback failed for symbol
  }
  return null;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const symbol = searchParams.get('symbol');
    const symbolsParam = searchParams.get('symbols');
    const marketHint = searchParams.get('market')?.toUpperCase() || null;

    const status = marketStreamManager.getStatus();

    if (symbol) {
      const tick = marketStreamManager.getLatestTick(symbol);

      // REST failover is read-only and remains public-provider data, never broker execution input.
      let publicQuote: Record<string, unknown> | null = null;
      if (!tick) {
        try {
          const macroData = await getLiveMacroQuotes(symbol);
          if (macroData && macroData.spot_price) {
            const fallbackTick = normalizeBrokerTick('SIMULATED', {
              symbol,
              ltp: macroData.spot_price,
              open: macroData.spot_price,
              high: macroData.high ?? macroData.spot_price,
              low: macroData.low ?? macroData.spot_price,
              close: macroData.prev_close ?? macroData.spot_price,
              volume: 0,
              timestamp: macroData.market_time,
            });
            const quoteTime = new Date(fallbackTick.timestamp).getTime();
            publicQuote = {
              symbol,
              price: macroData.spot_price,
              source: macroData.data_source,
              quoteTime: macroData.market_time,
              isStale: !Number.isFinite(quoteTime) || !isTickFresh(fallbackTick),
              executionEligible: false,
            };
          }
        } catch (fetchErr) {
          console.warn('[LiveFeed API] Fallback quote fetch failed for', symbol, fetchErr);
        }
      }

      const validation = tick ? validateTickForExecution(tick) : null;

      return NextResponse.json({
        success: Boolean(tick || publicQuote),
        publicQuote,
        streamStatus: status,
        tick,
        executionSafety: validation,
      });
    }

    if (symbolsParam) {
      const requestedList = Array.from(
        new Set(
          symbolsParam
            .split(',')
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean)
        )
      ).slice(0, 20);
      const allTicks = marketStreamManager.getAllTicks();
      const filtered: Record<string, any> = {};
      const publicQuotes: Record<string, any> = {};
      const missing: string[] = [];

      for (const sym of requestedList) {
        if (allTicks[sym]) {
          filtered[sym] = allTicks[sym];
        } else {
          missing.push(sym);
        }
      }

      if (missing.length > 0) {
        const fetched = await Promise.all(
          missing.map((sym) => fetchBatchPublicQuote(sym, marketHint))
        );
        for (const item of fetched) {
          if (item) {
            publicQuotes[item.symbol] = item;
          }
        }
      }

      return NextResponse.json({
        success: true,
        streamStatus: status,
        ticks: filtered,
        publicQuotes,
        count: Object.keys(filtered).length + Object.keys(publicQuotes).length,
      });
    }

    // Default: Return all cached ticks and stream status
    const allTicks = marketStreamManager.getAllTicks();
    return NextResponse.json({
      success: true,
      streamStatus: status,
      ticks: allTicks,
      totalCached: Object.keys(allTicks).length,
    });
  } catch (error: any) {
    console.error('[LiveFeed API] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action, symbols, broker, rawTick } = body;
    const ingestionSecret = process.env.MARKET_FEED_INGEST_SECRET;
    const suppliedSecret = request.headers.get('x-market-feed-key') || request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!ingestionSecret || suppliedSecret !== ingestionSecret) {
      return NextResponse.json({ success: false, error: 'Internal market-feed authentication required.' }, { status: 401 });
    }

    if (action === 'ingest' && rawTick) {
      const supportedBroker = (broker as SupportedBrokerStream) || 'SIMULATED';
      if (supportedBroker === 'SIMULATED') {
        return NextResponse.json({ success: false, error: 'Simulated ticks cannot enter the live execution stream.' }, { status: 422 });
      }
      const normalized = normalizeBrokerTick(supportedBroker, rawTick);
      const validation = validateTickForExecution(normalized);
      if (!validation.safe || !isTickFresh(normalized)) {
        return NextResponse.json({ success: false, error: validation.message || 'The tick is stale or lacks a valid provider timestamp.', validation }, { status: 422 });
      }
      marketStreamManager.ingestTick(normalized);

      return NextResponse.json({
        success: true,
        message: 'Tick ingested into stream cache',
        tick: normalized,
        validation,
      });
    }

    if (action === 'subscribe' && Array.isArray(symbols)) {
      const current = marketStreamManager.getStatus().subscribedSymbols;
      const merged = Array.from(new Set([...current, ...symbols.map((s: string) => s.toUpperCase())]));
      marketStreamManager.updateStatus({
        subscribedSymbols: merged,
        state: 'CONNECTED',
      });

      return NextResponse.json({
        success: true,
        message: `Subscribed to ${symbols.length} symbols`,
        subscribedSymbols: merged,
      });
    }

    return NextResponse.json(
      { success: false, error: 'Invalid action. Supported actions: ingest, subscribe' },
      { status: 400 }
    );
  } catch (error: any) {
    console.error('[LiveFeed API] POST Error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
