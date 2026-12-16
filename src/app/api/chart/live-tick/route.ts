import { NextRequest, NextResponse } from 'next/server';
import { getActiveBrokerCredentials } from '@/lib/broker-data-bridge';
import { createClient } from '@/lib/supabase/server';
import { NIFTY50_TOKENS, getSpotPrice } from '@/lib/angelone-market-data';
import { isMarketSessionOpen, isUsMarketSymbol, getMarketSessionInfo } from '@/lib/market-hours';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface LiveTickResult {
  success: boolean;
  symbol: string;
  price: number;
  prevClose?: number | null;
  change?: number | null;
  changePct?: number | null;
  tickDelta?: number;
  time: number; // Unix seconds
  isMarketOpen: boolean;
  isHoliday?: boolean;
  holidayName?: string | null;
  statusBadgeText?: string;
  source: string;
  broker?: string | null;
  quoteTime?: number;
  isStale?: boolean;
  staleReason?: string;
}

const DHAN_SECURITY_MAP: Record<string, { id: string; seg: string; inst: string }> = {
  'NIFTY': { id: '13', seg: 'IDX_I', inst: 'INDEX' },
  'NIFTY50': { id: '13', seg: 'IDX_I', inst: 'INDEX' },
  'NIFTY 50': { id: '13', seg: 'IDX_I', inst: 'INDEX' },
  'BANKNIFTY': { id: '25', seg: 'IDX_I', inst: 'INDEX' },
  'BANK NIFTY': { id: '25', seg: 'IDX_I', inst: 'INDEX' },
  'FINNIFTY': { id: '27', seg: 'IDX_I', inst: 'INDEX' },
  'SENSEX': { id: '51', seg: 'IDX_I', inst: 'INDEX' },
  'MIDCPNIFTY': { id: '44', seg: 'IDX_I', inst: 'INDEX' },
  'RELIANCE': { id: '2885', seg: 'NSE_EQ', inst: 'EQUITY' },
  'HDFCBANK': { id: '1333', seg: 'NSE_EQ', inst: 'EQUITY' },
  'TCS': { id: '11536', seg: 'NSE_EQ', inst: 'EQUITY' },
  'INFY': { id: '1594', seg: 'NSE_EQ', inst: 'EQUITY' },
  'SBIN': { id: '3045', seg: 'NSE_EQ', inst: 'EQUITY' },
  'TATAMOTORS': { id: '3456', seg: 'NSE_EQ', inst: 'EQUITY' },
  'ICICIBANK': { id: '4963', seg: 'NSE_EQ', inst: 'EQUITY' },
  'AXISBANK': { id: '5900', seg: 'NSE_EQ', inst: 'EQUITY' },
  'WIPRO': { id: '3787', seg: 'NSE_EQ', inst: 'EQUITY' },
  'BAJFINANCE': { id: '317', seg: 'NSE_EQ', inst: 'EQUITY' },
  'TATASTEEL': { id: '3499', seg: 'NSE_EQ', inst: 'EQUITY' },
  'CRUDEOIL': { id: '6480', seg: 'MCX_COMM', inst: 'FUTCOM' },
  'GOLD': { id: '6481', seg: 'MCX_COMM', inst: 'FUTCOM' },
  'SILVER': { id: '6482', seg: 'MCX_COMM', inst: 'FUTCOM' },
};

function resolveDhanInstrument(cleanSymbol: string): { id: string; seg: string; inst: string } {
  const upper = cleanSymbol.toUpperCase().trim();
  if (DHAN_SECURITY_MAP[upper]) {
    return DHAN_SECURITY_MAP[upper];
  }
  // Check NIFTY 50 tokens
  const n50 = NIFTY50_TOKENS.find((s) => s.symbol === upper);
  if (n50) {
    return { id: n50.token, seg: 'NSE_EQ', inst: 'EQUITY' };
  }
  return { id: upper, seg: 'NSE_EQ', inst: 'EQUITY' };
}

const US_SYMBOLS = new Set([
  'SPY', 'QQQ', 'IWM', 'DIA', 'NVDA', 'AAPL', 'MSFT', 'AMZN', 'META', 'TSLA', 'GOOGL', 'GOOG',
  'AMD', 'NFLX', 'AVGO', 'JPM', 'GS', 'V', 'MA', 'XOM', 'CVX', 'LLY', 'UNH',
  'GLD', 'SLV', 'USO', 'UNG', 'TLT', 'SHY', 'XLK', 'XLF', 'XLE'
]);

function resolveYahooTicker(rawSymbol: string): string {
  const upper = rawSymbol.toUpperCase().trim();
  const stripped = upper.replace(/^NSE:|^BSE:|^MCX:|^BINANCE:|^US:|^NASDAQ:|^NYSE:|^AMEX:/i, '').trim();

  // 0. Macro Indices & Volatility (Broad market benchmarks)
  if (stripped === 'S&P500' || stripped === 'S&P 500' || stripped === 'SPX' || stripped === '^GSPC' || stripped === 'GSPC') return '^GSPC';
  if (stripped === 'NASDAQ' || stripped === 'COMP' || stripped === '^IXIC' || stripped === 'IXIC') return '^IXIC';
  if (stripped === 'DOW' || stripped === 'DJIA' || stripped === '^DJI' || stripped === 'DJI') return '^DJI';
  if (stripped === 'VIX' || stripped === '^VIX') return '^VIX';

  // 1. US Markets (NYSE / NASDAQ)
  if (
    upper.startsWith('US:') ||
    upper.startsWith('NASDAQ:') ||
    upper.startsWith('NYSE:') ||
    upper.startsWith('AMEX:') ||
    US_SYMBOLS.has(stripped)
  ) {
    return stripped;
  }

  if (stripped === 'NIFTY' || stripped === 'NIFTY50' || stripped === 'NIFTY 50') return '^NSEI';
  if (stripped === 'BANKNIFTY' || stripped === 'BANK NIFTY') return '^NSEBANK';
  if (stripped === 'FINNIFTY') return 'NIFTY_FIN_SERVICE.NS';
  if (stripped === 'SENSEX') return '^BSESN';
  if (stripped === 'CRUDEOIL') return 'CL=F';
  if (stripped === 'GOLD') return 'GC=F';
  if (stripped === 'SILVER') return 'SI=F';
  if (upper.startsWith('BSE:')) return `${stripped}.BO`;
  return `${stripped}.NS`;
}

function formatAuthenticTick(
  rawPrice: number,
  prevClosePrice: number | null
): { price: number; change: number | null; changePct: number | null; tickDelta: number } {
  const price = Math.round(rawPrice * 100) / 100;
  const prevClose = prevClosePrice && prevClosePrice > 0 ? Math.round(prevClosePrice * 100) / 100 : null;
  const change = prevClose !== null ? Math.round((price - prevClose) * 100) / 100 : null;
  const changePct = prevClose !== null && prevClose > 0 ? Math.round(((price - prevClose) / prevClose) * 10000) / 100 : null;
  return {
    price,
    change,
    changePct,
    tickDelta: 0,
  };
}

// 3-second cache for exchange anchor quotes
const yfAnchorCache = new Map<string, { price: number; prevClose: number; change: number; changePct: number; quoteTime?: number; expiresAt: number }>();

async function resolveSingleTick(
  rawSymbol: string,
  creds: any,
  nowSec: number
): Promise<LiveTickResult> {
  const clean = rawSymbol.toUpperCase().replace(/^NSE:|^BSE:|^MCX:|^BINANCE:/i, '').trim();

  // ── 1. CRYPTO FAST TICK (Binance) ──
  const isCrypto =
    rawSymbol.toUpperCase().includes('BTC') ||
    rawSymbol.toUpperCase().includes('ETH') ||
    rawSymbol.toUpperCase().includes('SOL') ||
    rawSymbol.toUpperCase().includes('USDT') ||
    rawSymbol.toUpperCase().startsWith('BINANCE:');

  if (isCrypto) {
    let binancePair = clean.replace(/[\/\-]/g, '');
    if (!binancePair.endsWith('USDT')) binancePair = `${binancePair}USDT`;
    try {
      const bRes = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(binancePair)}`, {
        signal: AbortSignal.timeout(2500),
      });
      if (bRes.ok) {
        const bJson = await bRes.json();
        const rawPrice = parseFloat(bJson.lastPrice) || 0;
        const prevClose = parseFloat(bJson.prevClosePrice) || rawPrice;
        const tickData = formatAuthenticTick(rawPrice, prevClose);

        const isMarketOpen = isMarketSessionOpen(rawSymbol);
        return {
          success: true,
          symbol: rawSymbol,
          price: tickData.price,
          prevClose,
          change: tickData.change,
          changePct: tickData.changePct,
          tickDelta: 0,
          time: typeof bJson.closeTime === 'number' ? Math.floor(bJson.closeTime / 1000) : nowSec,
          quoteTime: typeof bJson.closeTime === 'number' ? Math.floor(bJson.closeTime / 1000) : undefined,
          isMarketOpen,
          source: 'BINANCE_LIVE',
          broker: 'BINANCE',
        };
      }
    } catch {}
  }

  // ── 2. ACTIVE BROKER REAL-TIME TICK ──
  const sessionInfo = getMarketSessionInfo(rawSymbol);
  const isMarketOpen = sessionInfo.isOpen;

  if (creds && creds.isValid) {
    // ── DHAN REAL-TIME LTP ──
    if (creds.brokerName === 'DHAN') {
      const token = creds.accessToken;
      const clientId = creds.clientCode || 'DHAN_USER';
      const dhanSec = resolveDhanInstrument(clean);

      if (token && dhanSec.id) {
        try {
          const numericId = parseInt(dhanSec.id, 10);
          const bodyPayload = !isNaN(numericId)
            ? { [dhanSec.seg]: [numericId] }
            : { [dhanSec.seg]: [dhanSec.id] };

          const ltpRes = await fetch('https://api.dhan.co/v2/marketfeed/ohlc', {
            method: 'POST',
            headers: {
              'access-token': token,
              'client-id': clientId,
              'Content-Type': 'application/json',
              'Accept': 'application/json',
            },
            body: JSON.stringify(bodyPayload),
            signal: AbortSignal.timeout(2000),
          });

          if (ltpRes.ok) {
            const ltpJson = await ltpRes.json();
            const item =
              ltpJson.data?.[dhanSec.seg]?.[dhanSec.id] ||
              ltpJson.data?.[dhanSec.seg]?.[String(numericId)] ||
              ltpJson.data?.[dhanSec.seg];

            const rawLtp = item?.last_price ?? item?.ltp ?? (typeof item === 'number' ? item : null);
            if (typeof rawLtp === 'number' && rawLtp > 0) {
              const prevClose = typeof item?.ohlc?.close === 'number' ? item.ohlc.close : typeof item?.prev_close === 'number' ? item.prev_close : null;
              const tickData = formatAuthenticTick(rawLtp, prevClose);
              return {
                success: true,
                symbol: rawSymbol,
                price: tickData.price,
                prevClose,
                change: tickData.change,
                changePct: tickData.changePct,
                tickDelta: 0,
                time: nowSec,
                isMarketOpen,
                isHoliday: sessionInfo.isHoliday,
                holidayName: sessionInfo.holidayName,
                statusBadgeText: sessionInfo.statusBadgeText,
                source: isMarketOpen
                  ? 'DHAN_LIVE_FEED'
                  : sessionInfo.isHoliday
                    ? `DHAN_HOLIDAY_${sessionInfo.holidayName?.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`
                    : 'DHAN_POST_MARKET_CLOSE',
                broker: 'DHAN',
              };
            }
          }
        } catch (dhanErr: any) {
          console.warn('[Dhan Live Tick Warning]:', dhanErr.message);
        }
      }
    }

    // ── ANGEL ONE SMARTAPI LTP ──
    if (creds.brokerName === 'ANGELONE') {
      try {
        const spot = await getSpotPrice(creds, rawSymbol).catch(() => null);
        if (spot && spot.ltp > 0) {
          const prevClose = spot.close > 0 ? spot.close : null;
          const tickData = formatAuthenticTick(spot.ltp, prevClose);

          return {
            success: true,
            symbol: rawSymbol,
            price: tickData.price,
            prevClose,
            change: tickData.change,
            changePct: tickData.changePct,
            tickDelta: 0,
            time: nowSec,
            isMarketOpen,
            isHoliday: sessionInfo.isHoliday,
            holidayName: sessionInfo.holidayName,
            statusBadgeText: sessionInfo.statusBadgeText,
            source: isMarketOpen
              ? 'ANGELONE_LIVE_FEED'
              : sessionInfo.isHoliday
                ? `ANGELONE_HOLIDAY_${sessionInfo.holidayName?.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`
                : 'ANGELONE_POST_MARKET_CLOSE',
            broker: 'ANGELONE',
          };
        }
      } catch {}
    }
  }

  // ── 3. PUBLIC PROVIDER FALLBACK (never synthetic broker ticks) ──
  const yfTicker = resolveYahooTicker(rawSymbol);
  let anchorQuote = yfAnchorCache.get(yfTicker);

  if (!anchorQuote || Date.now() >= anchorQuote.expiresAt) {
    try {
      const yfRes = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yfTicker)}?interval=1d&range=2d`,
        {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
          signal: AbortSignal.timeout(4000),
        }
      );

      if (yfRes.ok) {
        const yfJson = await yfRes.json();
        const meta = yfJson?.chart?.result?.[0]?.meta;
        if (meta && typeof meta.regularMarketPrice === 'number') {
          const rawPrice = Math.round(meta.regularMarketPrice * 100) / 100;
          const rawPrevClose = Math.round((meta.chartPreviousClose || meta.previousClose || rawPrice) * 100) / 100;
          anchorQuote = {
            price: rawPrice,
            prevClose: rawPrevClose,
            change: Math.round((rawPrice - rawPrevClose) * 100) / 100,
            changePct: rawPrevClose > 0 ? Math.round(((rawPrice - rawPrevClose) / rawPrevClose) * 10000) / 100 : 0,
            quoteTime: typeof meta.regularMarketTime === 'number' ? meta.regularMarketTime : undefined,
            expiresAt: Date.now() + (isMarketOpen ? 3000 : 60000), // longer cache when market closed
          };
          yfAnchorCache.set(yfTicker, anchorQuote);
        }
      }
    } catch {}
  }

  if (anchorQuote && anchorQuote.price > 0) {
    const quoteAgeSeconds = anchorQuote.quoteTime ? nowSec - anchorQuote.quoteTime : null;
    const isStale = quoteAgeSeconds === null || quoteAgeSeconds < 0 || (isMarketOpen && quoteAgeSeconds > 60);
    if (isStale) {
      return {
        success: false,
        symbol: rawSymbol,
        price: 0,
        time: nowSec,
        isMarketOpen,
        isHoliday: sessionInfo.isHoliday,
        holidayName: sessionInfo.holidayName,
        statusBadgeText: sessionInfo.statusBadgeText,
        source: 'STALE_QUOTE',
        isStale: true,
        staleReason: quoteAgeSeconds === null ? 'The provider did not supply a quote timestamp.' : `The public quote is ${quoteAgeSeconds} seconds old.`,
        quoteTime: anchorQuote.quoteTime,
      };
    }

    const tickData = formatAuthenticTick(anchorQuote.price, anchorQuote.prevClose);
    const isUS = isUsMarketSymbol(rawSymbol);
    return {
      success: true,
      symbol: rawSymbol,
      price: tickData.price,
      prevClose: anchorQuote.prevClose,
      change: tickData.change,
      changePct: tickData.changePct,
      tickDelta: 0,
      time: anchorQuote.quoteTime || nowSec,
      quoteTime: anchorQuote.quoteTime,
      isMarketOpen,
      isHoliday: sessionInfo.isHoliday,
      holidayName: sessionInfo.holidayName,
      statusBadgeText: sessionInfo.statusBadgeText,
      source: 'YAHOO_FINANCE_PUBLIC_QUOTE',
      broker: null,
    };
  }

  return {
    success: false,
    symbol: rawSymbol,
    price: 0,
    time: nowSec,
    isMarketOpen,
    source: 'FEED_UNAVAILABLE',
  };
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const symbolsParam = searchParams.get('symbols');
    let userId: string | null = null;
    try {
      const supabase = await createClient();
      const { data: { user } } = await supabase.auth.getUser();
      userId = user?.id || null;
    } catch {
      // Public quotes do not require a broker session.
    }
    const creds = userId ? await getActiveBrokerCredentials(userId) : null;
    const nowSec = Math.floor(Date.now() / 1000);

    // ── BATCH SYMBOLS RESOLUTION ──
    if (symbolsParam) {
      const symbolsList = symbolsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const ticksArray = await Promise.all(
        symbolsList.map((sym) => resolveSingleTick(sym, creds, nowSec))
      );

      const ticksMap: Record<string, LiveTickResult> = {};
      symbolsList.forEach((sym, idx) => {
        ticksMap[sym] = ticksArray[idx];
      });

      return NextResponse.json({
        success: true,
        partial: ticksArray.some(tick => !tick.success),
        ticks: ticksMap,
        time: nowSec,
        unavailableCount: ticksArray.filter(tick => !tick.success).length,
      });
    }

    // ── SINGLE SYMBOL RESOLUTION ──
    const rawSymbol = (searchParams.get('symbol') || 'NSE:NIFTY').trim();
    const tick = await resolveSingleTick(rawSymbol, creds, nowSec);
    if (!tick.success && tick.price <= 0) {
      return NextResponse.json(
        { ...tick, error: tick.staleReason || 'Live tick quote unavailable' },
        { status: 503 }
      );
    }
    return NextResponse.json(tick);
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Internal live tick error',
      },
      { status: 500 }
    );
  }
}
