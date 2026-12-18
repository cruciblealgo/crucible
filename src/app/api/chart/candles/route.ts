// Route: /api/chart/candles - Authentic OHLCV historical and live candles
import { NextRequest, NextResponse } from 'next/server';
import { getActiveBrokerCredentials, type BrokerApiCredentials } from '@/lib/broker-data-bridge';
import { INDEX_TOKENS, NIFTY50_TOKENS, getSpotPrice } from '@/lib/angelone-market-data';
import { fetchRealMarketCandles } from '@/lib/commodity-market-data';
import { isUsMarketSymbol } from '@/lib/market-hours';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface CandleItem {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const FREE_BENCHMARK_SYMBOLS = new Set([
  'NSE:NIFTY',
  'NSE:BANKNIFTY',
  'NSE:FINNIFTY',
  'NSE:SENSEX',
  'NSE:RELIANCE',
  'NSE:HDFCBANK',
  'NSE:TCS',
  'MCX:CRUDEOIL',
  'MCX:GOLD',
  'MCX:SILVER',
  'BINANCE:BTCUSDT',
  'BINANCE:ETHUSDT',
  'BINANCE:SOLUSDT',
  // ── US Markets & Macro ETFs ──
  'US:SPY',
  'US:QQQ',
  'US:IWM',
  'US:DIA',
  'US:NVDA',
  'US:AAPL',
  'US:MSFT',
  'US:AMZN',
  'US:META',
  'US:TSLA',
  'US:GOOGL',
  'US:AMD',
  'US:GLD',
  'US:USO',
  'US:TLT',
]);

const US_BENCHMARK_TICKERS = new Set([
  'SPY', 'QQQ', 'IWM', 'DIA', 'NVDA', 'AAPL', 'MSFT', 'AMZN', 'META', 'TSLA', 'GOOGL', 'GOOG',
  'AMD', 'NFLX', 'AVGO', 'JPM', 'GS', 'V', 'MA', 'XOM', 'CVX', 'LLY', 'UNH',
  'GLD', 'SLV', 'USO', 'UNG', 'TLT', 'SHY', 'XLK', 'XLF', 'XLE'
]);

function isFreeBenchmarkSymbol(rawSymbol: string): boolean {
  if (!rawSymbol) return false;
  const upper = rawSymbol.toUpperCase().trim();
  if (FREE_BENCHMARK_SYMBOLS.has(upper)) return true;
  if (upper.startsWith('US:') || upper.startsWith('NASDAQ:') || upper.startsWith('NYSE:')) return true;
  const stripped = upper.replace(/^NSE:|^BSE:|^MCX:|^BINANCE:|^US:|^NASDAQ:|^NYSE:|^AMEX:/i, '').trim();
  if (US_BENCHMARK_TICKERS.has(stripped)) return true;
  const benchmarkKeys = [
    'NIFTY',
    'NIFTY50',
    'NIFTY 50',
    'BANKNIFTY',
    'BANK NIFTY',
    'NIFTY BANK',
    'FINNIFTY',
    'NIFTY FIN SERVICE',
    'SENSEX',
    'BSE SENSEX',
    'RELIANCE',
    'HDFCBANK',
    'TCS',
    'CRUDEOIL',
    'CRUDE OIL',
    'CRUDE',
    'GOLD',
    'SILVER',
    'BTCUSDT',
    'ETHUSDT',
    'SOLUSDT',
    'BTC',
    'ETH',
    'SOL',
  ];
  return benchmarkKeys.includes(stripped);
}

/**
 * Computes authentic day points change, day change percentage, and previous close
 * based on official exchange metadata or previous trading day's closing bar.
 */
function computeDayChangeAndPct(
  candles: CandleItem[],
  currentPrice: number,
  metaPrevClose?: number | null,
  metaChangePct?: number | null,
  metaChange?: number | null
): { change: number; changePct: number; prevClose: number } {
  // If the upstream provider provides explicit day change, calculate authentic prevClose directly from it:
  if (metaChange != null && !isNaN(metaChange) && metaChange !== 0) {
    const truePrevClose = Math.round((currentPrice - metaChange) * 100) / 100;
    const trueChangePct = metaChangePct != null && !isNaN(metaChangePct)
      ? Math.round(metaChangePct * 100) / 100
      : truePrevClose > 0
      ? Math.round(((currentPrice - truePrevClose) / truePrevClose) * 10000) / 100
      : 0;
    return {
      change: Math.round(metaChange * 100) / 100,
      changePct: trueChangePct,
      prevClose: truePrevClose,
    };
  }

  let prevClose: number | null = null;

  // Search historical candles for the actual previous trading session's final close (IST day boundary)
  if (candles.length > 0) {
    const last = candles[candles.length - 1];
    const getISTDate = (ts: number) => {
      const d = new Date((ts + 19800) * 1000);
      return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
    };
    const todayStr = getISTDate(last.time);

    for (let i = candles.length - 2; i >= 0; i--) {
      const cDate = getISTDate(candles[i].time);
      if (cDate !== todayStr) {
        prevClose = candles[i].close;
        break;
      }
    }

    if (!prevClose && candles.length > 0) {
      prevClose = candles[0].open;
    }
  }

  // Fallback to metaPrevClose only if candle search didn't find yesterday's close
  if (!prevClose && metaPrevClose && metaPrevClose > 0) {
    prevClose = metaPrevClose;
  }

  const effectivePrevClose = prevClose && prevClose > 0 ? prevClose : currentPrice;
  const change = Math.round((currentPrice - effectivePrevClose) * 100) / 100;
  const changePct =
    effectivePrevClose > 0
      ? Math.round(((currentPrice - effectivePrevClose) / effectivePrevClose) * 10000) / 100
      : 0;

  return {
    change: metaChange != null ? Math.round(metaChange * 100) / 100 : change,
    changePct: metaChangePct != null ? Math.round(metaChangePct * 100) / 100 : changePct,
    prevClose: Math.round(effectivePrevClose * 100) / 100,
  };
}

// Map user symbols to Angel One tokens and exchange
function resolveAngelOneInstrument(rawSymbol: string): { exchange: string; token: string; tradingSymbol: string } | null {
  const upper = rawSymbol.toUpperCase().replace(/^NSE:|^BSE:|^MCX:/i, '').trim();

  // 1. Check Indices
  if (INDEX_TOKENS[upper]) {
    const item = INDEX_TOKENS[upper];
    return { exchange: item.exchange, token: item.token, tradingSymbol: upper };
  }

  // 2. Check NIFTY 50 equities
  const equity = NIFTY50_TOKENS.find(e => e.symbol === upper);
  if (equity) {
    return { exchange: 'NSE', token: equity.token, tradingSymbol: equity.symbol };
  }

  // Common aliases
  if (upper === 'NIFTY' || upper === 'NIFTY50' || upper === 'NIFTY 50') {
    return { exchange: 'NSE', token: '99926000', tradingSymbol: 'NIFTY' };
  }
  if (upper === 'BANKNIFTY' || upper === 'BANK NIFTY' || upper === 'NIFTY BANK') {
    return { exchange: 'NSE', token: '99926009', tradingSymbol: 'BANKNIFTY' };
  }
  if (upper === 'FINNIFTY') {
    return { exchange: 'NSE', token: '99926037', tradingSymbol: 'FINNIFTY' };
  }
  if (upper === 'SENSEX') {
    return { exchange: 'BSE', token: '99919000', tradingSymbol: 'SENSEX' };
  }
  if (upper === 'CRUDEOIL') {
    return { exchange: 'MCX', token: '254413', tradingSymbol: 'CRUDEOIL' };
  }
  if (upper === 'GOLD') {
    return { exchange: 'MCX', token: '254420', tradingSymbol: 'GOLD' };
  }
  if (upper === 'SILVER') {
    return { exchange: 'MCX', token: '254430', tradingSymbol: 'SILVER' };
  }

  return null;
}

function getAngelOneInterval(timeframe: string): string {
  switch (timeframe.toLowerCase()) {
    case '1m': return 'ONE_MINUTE';
    case '5m': return 'FIVE_MINUTE';
    case '15m': return 'FIFTEEN_MINUTE';
    case '30m': return 'THIRTY_MINUTE';
    case '1h':
    case '60m': return 'ONE_HOUR';
    case '1d': return 'ONE_DAY';
    default: return 'FIVE_MINUTE';
  }
}

function formatDateIST(date: Date): string {
  const istOffset = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(date.getTime() + istOffset);
  const pad = (n: number) => String(n).padStart(2, '0');
  
  const yyyy = istDate.getUTCFullYear();
  const mm = pad(istDate.getUTCMonth() + 1);
  const dd = pad(istDate.getUTCDate());
  const hh = pad(istDate.getUTCHours());
  const min = pad(istDate.getUTCMinutes());

  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

/**
 * Fetches real historical OHLCV candles directly from Fyers API v3 data engine
 */
async function fetchFyersCandles(
  creds: BrokerApiCredentials,
  rawSymbol: string,
  timeframe: string,
  days: number = 30
): Promise<{ candles: CandleItem[]; currentPrice: number; change: number; changePct: number; prevClose: number } | null> {
  const appId = creds.apiKey || 'H1HOI9ASKG-200';
  const token = creds.accessToken;
  if (!token) return null;

  const clean = rawSymbol.toUpperCase().replace(/^NSE:|^BSE:|^MCX:/i, '').trim();
  let fyersSymbol = `NSE:${clean}-EQ`;
  if (clean === 'NIFTY' || clean === 'NIFTY50' || clean === 'NIFTY 50') {
    fyersSymbol = 'NSE:NIFTY50-INDEX';
  } else if (clean === 'BANKNIFTY' || clean === 'BANK NIFTY' || clean === 'NIFTY BANK') {
    fyersSymbol = 'NSE:NIFTYBANK-INDEX';
  } else if (clean === 'FINNIFTY' || clean === 'NIFTY FIN SERVICE') {
    fyersSymbol = 'NSE:FINNIFTY-INDEX';
  } else if (clean === 'SENSEX') {
    fyersSymbol = 'BSE:SENSEX-INDEX';
  }

  let resolution = '5';
  if (timeframe === '1m') resolution = '1';
  else if (timeframe === '5m') resolution = '5';
  else if (timeframe === '15m') resolution = '15';
  else if (timeframe === '30m') resolution = '30';
  else if (timeframe === '1h' || timeframe === '60m') resolution = '60';
  else if (timeframe === '1d') resolution = 'D';

  const toSec = Math.floor(Date.now() / 1000);
  const lookbackDays = Math.min(days, timeframe === '1d' ? 365 : 60);
  const fromSec = toSec - lookbackDays * 24 * 60 * 60;

  const authHeader = appId ? `${appId}:${token}` : `Bearer ${token}`;

  try {
    const url = `https://api-t1.fyers.in/data/history?symbol=${encodeURIComponent(fyersSymbol)}&resolution=${resolution}&date_format=0&range_from=${fromSec}&range_to=${toSec}&cont_flag=1`;
    const res = await fetch(url, {
      headers: {
        'Authorization': authHeader,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (res.ok) {
      const data = await res.json();
      if (data.s === 'ok' && Array.isArray(data.candles) && data.candles.length > 0) {
        const candles: CandleItem[] = data.candles.map((row: any[]) => ({
          time: Number(row[0]),
          open: parseFloat(row[1]) || 0,
          high: parseFloat(row[2]) || 0,
          low: parseFloat(row[3]) || 0,
          close: parseFloat(row[4]) || 0,
          volume: parseFloat(row[5]) || 0,
        })).filter((c: CandleItem) => !isNaN(c.time) && c.close > 0);

        const last = candles[candles.length - 1];
        const currentPrice = last?.close || 0;
        const { change, changePct, prevClose } = computeDayChangeAndPct(candles, currentPrice);

        return {
          candles,
          currentPrice,
          change,
          changePct,
          prevClose,
        };
      }
    }
  } catch (err: any) {
    console.warn('[Fyers Historical Candle Fetch Error]:', err.message);
  }

  return null;
}

/**
 * Fetches real OHLCV historical and intraday candles from DhanHQ API v2
 */
async function fetchDhanCandles(
  creds: BrokerApiCredentials,
  rawSymbol: string,
  timeframe: string,
  customDays?: number | null
): Promise<{ candles: CandleItem[]; currentPrice: number; change: number; changePct: number; prevClose: number } | null> {
  const token = creds.accessToken;
  const clientId = creds.clientCode || 'DHAN_USER';
  if (!token) return null;

  const clean = rawSymbol.toUpperCase().replace(/^NSE:|^BSE:|^MCX:/i, '').trim();
  const isIndex =
    clean === 'NIFTY' ||
    clean === 'NIFTY50' ||
    clean === 'NIFTY 50' ||
    clean === 'BANKNIFTY' ||
    clean === 'BANK NIFTY' ||
    clean === 'FINNIFTY' ||
    clean === 'SENSEX' ||
    clean === 'MIDCPNIFTY';

  const securityMap: Record<string, { id: string; seg: string; inst: string }> = {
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
    'NIFTYBEES': { id: '10599', seg: 'NSE_EQ', inst: 'EQUITY' },
    'GOLDBEES': { id: '14428', seg: 'NSE_EQ', inst: 'EQUITY' },
    'LIQUIDBEES': { id: '11006', seg: 'NSE_EQ', inst: 'EQUITY' },
    'BANKBEES': { id: '11439', seg: 'NSE_EQ', inst: 'EQUITY' },
    'BHARTIARTL': { id: '10604', seg: 'NSE_EQ', inst: 'EQUITY' },
  };

  let sec = securityMap[clean];
  if (!sec) {
    try {
      const { resolveBrokerInstrument } = await import('@/lib/portfolio/broker-instrument-resolver');
      const resolved = resolveBrokerInstrument(clean, 'NSE');
      if (resolved?.dhan?.securityId) {
        sec = { id: resolved.dhan.securityId, seg: resolved.dhan.exchangeSegment || 'NSE_EQ', inst: 'EQUITY' };
      }
    } catch {
      // Fall through to symbol fallback
    }
  }
  if (!sec) {
    sec = { id: clean, seg: isIndex ? 'IDX_I' : 'NSE_EQ', inst: isIndex ? 'INDEX' : 'EQUITY' };
  }

  const isDaily = timeframe.toLowerCase() === '1d';
  const now = new Date();
  const toDateStr = now.toISOString().split('T')[0];

  let lookbackDays = 10;
  if (customDays && customDays > 0) {
    lookbackDays = customDays;
  } else if (isDaily) {
    lookbackDays = 365;
  } else if (timeframe === '1m') {
    lookbackDays = 5;
  } else if (timeframe === '3m' || timeframe === '5m') {
    lookbackDays = 10;
  } else if (timeframe === '15m') {
    lookbackDays = 25;
  } else if (timeframe === '1h' || timeframe === '60m') {
    lookbackDays = 45;
  }

  const fromDate = new Date(Date.now() - lookbackDays * 86400000);
  const fromDateStr = fromDate.toISOString().split('T')[0];

  const headers = {
    'access-token': token,
    'client-id': clientId,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };

  try {
    let candles: CandleItem[] = [];

    if (isDaily) {
      // Daily historical endpoint
      const res = await fetch('https://api.dhan.co/v2/charts/historical', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          securityId: sec.id,
          exchangeSegment: sec.seg,
          instrument: sec.inst,
          fromDate: fromDateStr,
          toDate: toDateStr,
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (res.ok) {
        const json = await res.json();
        const rawData = json.data || json;
        if (rawData.open && Array.isArray(rawData.open) && rawData.open.length > 0) {
          const len = rawData.open.length;
          for (let i = 0; i < len; i++) {
            const t = rawData.start_Time?.[i] ?? rawData.timestamp?.[i];
            let timeSec: number;
            if (typeof t === 'number' && Number.isFinite(t)) {
              timeSec = t > 1e12 ? Math.floor(t / 1000) : Math.floor(t);
            } else if (typeof t === 'string' && t.trim()) {
              const num = Number(t);
              timeSec = Number.isFinite(num)
                ? (num > 1e12 ? Math.floor(num / 1000) : Math.floor(num))
                : Math.floor(new Date(t).getTime() / 1000);
            } else {
              timeSec = Math.floor(Date.now() / 1000) - (len - i) * 86400;
            }
            candles.push({
              time: timeSec,
              open: parseFloat(rawData.open[i]) || 0,
              high: parseFloat(rawData.high[i]) || 0,
              low: parseFloat(rawData.low[i]) || 0,
              close: parseFloat(rawData.close[i]) || 0,
              volume: parseFloat(rawData.volume?.[i]) || 0,
            });
          }
        }
      }
    } else {
      // Intraday minute endpoint
      let intervalVal = '5';
      if (timeframe === '1m') intervalVal = '1';
      else if (timeframe === '3m') intervalVal = '1';
      else if (timeframe === '5m') intervalVal = '5';
      else if (timeframe === '15m') intervalVal = '15';
      else if (timeframe === '1h' || timeframe === '60m') intervalVal = '60';

      const res = await fetch('https://api.dhan.co/v2/charts/intraday', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          securityId: sec.id,
          exchangeSegment: sec.seg,
          instrument: sec.inst,
          interval: intervalVal,
          fromDate: `${fromDateStr} 09:15:00`,
          toDate: `${toDateStr} 15:30:00`,
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (res.ok) {
        const json = await res.json();
        const rawData = json.data || json;
        if (rawData.open && Array.isArray(rawData.open) && rawData.open.length > 0) {
          const len = rawData.open.length;
          for (let i = 0; i < len; i++) {
            const t = rawData.start_Time?.[i] || rawData.timestamp?.[i];
            const timeSec = typeof t === 'number' && t > 10000000000 ? Math.floor(t / 1000) : typeof t === 'number' ? t : t ? Math.floor(new Date(t).getTime() / 1000) : (Math.floor(Date.now() / 1000) - (len - i) * 300);
            candles.push({
              time: timeSec,
              open: parseFloat(rawData.open[i]) || 0,
              high: parseFloat(rawData.high[i]) || 0,
              low: parseFloat(rawData.low[i]) || 0,
              close: parseFloat(rawData.close[i]) || 0,
              volume: parseFloat(rawData.volume?.[i]) || 0,
            });
          }
        }
      }
    }

    if (candles.length > 0) {
      candles.sort((a, b) => a.time - b.time);

      // Check Dhan live LTP for active bar real-time sync
      let livePrice = candles[candles.length - 1]?.close || 0;
      try {
        const numericId = parseInt(sec.id, 10);
        const ltpPayload = !isNaN(numericId) ? { [sec.seg]: [numericId] } : { [sec.seg]: [sec.id] };
        const ltpRes = await fetch('https://api.dhan.co/v2/marketfeed/ltp', {
          method: 'POST',
          headers,
          body: JSON.stringify(ltpPayload),
          signal: AbortSignal.timeout(2500),
        });
        if (ltpRes.ok) {
          const ltpJson = await ltpRes.json();
          const item =
            ltpJson.data?.[sec.seg]?.[sec.id] ||
            ltpJson.data?.[sec.seg]?.[String(numericId)] ||
            ltpJson.data?.[sec.seg];
          const rawLtp = item?.last_price ?? item?.ltp ?? (typeof item === 'number' ? item : null);
          if (typeof rawLtp === 'number' && rawLtp > 0) {
            livePrice = Math.round(rawLtp * 100) / 100;
            // Update active bar close, high, low
            const last = candles[candles.length - 1];
            last.close = livePrice;
            last.high = Math.max(last.high, livePrice);
            last.low = Math.min(last.low, livePrice);
          }
        }
      } catch {}

      const { change, changePct, prevClose } = computeDayChangeAndPct(candles, livePrice);

      return {
        candles,
        currentPrice: livePrice,
        change,
        changePct,
        prevClose,
      };
    }
  } catch (err: any) {
    console.warn('[Dhan Candle Fetch Warning]:', err.message);
  }

  return null;
}

/**
 * Fetches historical candles from Angel One SmartAPI in sequential chunks
 */
async function fetchSmartApiCandles(
  creds: BrokerApiCredentials,
  inst: { exchange: string; token: string },
  angelInterval: string,
  totalDays: number
): Promise<CandleItem[]> {
  let chunkDays = 25;
  if (angelInterval === 'ONE_DAY') chunkDays = 365;
  else if (angelInterval === 'ONE_HOUR') chunkDays = 60;
  else if (angelInterval === 'FIFTEEN_MINUTE') chunkDays = 30;
  else if (angelInterval === 'THIRTY_MINUTE') chunkDays = 30;
  else if (angelInterval === 'FIVE_MINUTE') chunkDays = 25;
  else if (angelInterval === 'ONE_MINUTE') chunkDays = 15;

  const now = Date.now();
  const chunks: { from: string; to: string }[] = [];
  let currentOffset = 0;

  while (currentOffset < totalDays) {
    const endOffset = currentOffset;
    const startOffset = Math.min(currentOffset + chunkDays, totalDays);

    const toDate = new Date(now - endOffset * 24 * 60 * 60 * 1000);
    const fromDate = new Date(now - startOffset * 24 * 60 * 60 * 1000);

    chunks.push({
      from: formatDateIST(fromDate),
      to: formatDateIST(toDate),
    });

    currentOffset = startOffset;
    if (chunks.length >= 3) break;
  }

  const smartHeaders = {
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

  const candleUrl = 'https://apiconnect.angelbroking.com/rest/secure/angelbroking/historical/v1/getCandleData';
  const allCandles: CandleItem[] = [];

  for (const chunk of chunks) {
    try {
      const res = await fetch(candleUrl, {
        method: 'POST',
        headers: smartHeaders,
        body: JSON.stringify({
          exchange: inst.exchange,
          symboltoken: inst.token,
          interval: angelInterval,
          fromdate: chunk.from,
          todate: chunk.to,
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (res.ok) {
        const json = await res.json();
        if (json.status === true && Array.isArray(json.data) && json.data.length > 0) {
          const parsed: CandleItem[] = json.data.map((row: any[]) => ({
            time: Math.floor(new Date(row[0]).getTime() / 1000),
            open: parseFloat(row[1]) || 0,
            high: parseFloat(row[2]) || 0,
            low: parseFloat(row[3]) || 0,
            close: parseFloat(row[4]) || 0,
            volume: parseFloat(row[5]) || 0,
          })).filter((c: CandleItem) => !isNaN(c.time) && c.close > 0);

          allCandles.push(...parsed);
        }
      }
    } catch (err: any) {
      console.warn(`[SmartAPI Chunk Warning] Error fetching ${chunk.from} to ${chunk.to}:`, err.message);
    }
  }

  // Deduplicate timestamps and sort chronological
  const map = new Map<number, CandleItem>();
  for (const c of allCandles) {
    map.set(c.time, c);
  }
  return Array.from(map.values()).sort((a, b) => a.time - b.time);
}

function resolveYahooFinanceTicker(rawSymbol: string): string {
  const upper = rawSymbol.toUpperCase().trim();
  const stripped = upper.replace(/^NSE:|^BSE:|^MCX:|^BINANCE:|^US:|^NASDAQ:|^NYSE:|^AMEX:/i, '').trim();

  // 0. Macro Indices & Volatility
  if (stripped === 'S&P500' || stripped === 'S&P 500' || stripped === 'SPX' || stripped === '^GSPC' || stripped === 'GSPC') return '^GSPC';
  if (stripped === 'NASDAQ' || stripped === 'COMP' || stripped === '^IXIC' || stripped === 'IXIC') return '^IXIC';
  if (stripped === 'DOW' || stripped === 'DJIA' || stripped === '^DJI' || stripped === 'DJI') return '^DJI';
  if (stripped === 'VIX' || stripped === '^VIX') return '^VIX';

  // 1. US Equities, Tech Giants & Macro ETFs (NYSE / NASDAQ)
  if (
    upper.startsWith('US:') ||
    upper.startsWith('NASDAQ:') ||
    upper.startsWith('NYSE:') ||
    upper.startsWith('AMEX:') ||
    US_BENCHMARK_TICKERS.has(stripped)
  ) {
    return stripped;
  }

  // 2. Major Indian Indices
  if (stripped === 'NIFTY' || stripped === 'NIFTY50' || stripped === 'NIFTY 50') return '^NSEI';
  if (stripped === 'BANKNIFTY' || stripped === 'BANK NIFTY' || stripped === 'NIFTY BANK') return '^NSEBANK';
  if (stripped === 'FINNIFTY' || stripped === 'NIFTY FIN SERVICE' || stripped === 'NIFTY_FIN_SERVICE') return 'NIFTY_FIN_SERVICE.NS';
  if (stripped === 'SENSEX' || stripped === 'BSE SENSEX') return '^BSESN';

  // 3. Commodities (MCX Futures / Global Parity)
  if (stripped === 'CRUDEOIL' || stripped === 'CRUDE OIL' || stripped === 'CRUDE') return 'CL=F';
  if (stripped === 'GOLD') return 'GC=F';
  if (stripped === 'SILVER') return 'SI=F';

  // 4. Indian Equities
  if (upper.startsWith('BSE:')) return `${stripped}.BO`;
  return `${stripped}.NS`;
}

function getYahooFinanceParams(timeframe: string, customDays?: number | null): { interval: string; range: string } {
  const tf = timeframe.toLowerCase();
  if (tf === '1m') {
    return { interval: '1m', range: '5d' };
  }
  if (tf === '3m' || tf === '5m') {
    if (customDays && customDays > 30) return { interval: '5m', range: '60d' };
    return { interval: '5m', range: '30d' };
  }
  if (tf === '15m') {
    return { interval: '15m', range: '60d' };
  }
  if (tf === '30m') {
    return { interval: '30m', range: '60d' };
  }
  if (tf === '1h' || tf === '60m') {
    return { interval: '60m', range: '180d' };
  }
  if (tf === '1d') {
    if (customDays && customDays > 1800) return { interval: '1d', range: '10y' };
    if (customDays && customDays > 365) return { interval: '1d', range: '5y' };
    return { interval: '1d', range: '2y' };
  }
  return { interval: '5m', range: '30d' };
}

const yfMemoryCache = new Map<string, { data: any; expiresAt: number }>();

async function fetchYahooFinanceHistoricalCandles(
  rawSymbol: string,
  timeframe: string,
  customDays?: number | null
): Promise<{
  candles: CandleItem[];
  currentPrice: number;
  change: number;
  changePct: number;
  prevClose: number;
  provider: string;
} | null> {
  const ticker = resolveYahooFinanceTicker(rawSymbol);
  const { interval, range } = getYahooFinanceParams(timeframe, customDays);
  const cacheKey = `${ticker}_${interval}_${range}`;

  const cached = yfMemoryCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=${interval}&range=${range}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      console.warn(`[Yahoo Finance Historical] Non-200 status (${res.status}) for ${ticker}`);
      return null;
    }

    const json = await res.json();
    const result = json?.chart?.result?.[0];
    if (!result) return null;

    const timestamps: number[] = result.timestamp || [];
    const quote = result.indicators?.quote?.[0] || {};
    const opens: (number | null)[] = quote.open || [];
    const highs: (number | null)[] = quote.high || [];
    const lows: (number | null)[] = quote.low || [];
    const closes: (number | null)[] = quote.close || [];
    const volumes: (number | null)[] = quote.volume || [];

    const candles: CandleItem[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const t = timestamps[i];
      const o = opens[i];
      const h = highs[i];
      const l = lows[i];
      const c = closes[i];
      const v = volumes[i];

      if (
        t &&
        o !== null &&
        h !== null &&
        l !== null &&
        c !== null &&
        !isNaN(o) &&
        !isNaN(h) &&
        !isNaN(l) &&
        !isNaN(c) &&
        c > 0
      ) {
        candles.push({
          time: t,
          open: Math.round(o * 100) / 100,
          high: Math.round(h * 100) / 100,
          low: Math.round(l * 100) / 100,
          close: Math.round(c * 100) / 100,
          volume: Math.round(v || 0),
        });
      }
    }

    if (candles.length === 0) return null;

    // Deduplicate and sort chronologically
    const map = new Map<number, CandleItem>();
    for (const c of candles) {
      map.set(c.time, c);
    }
    const sorted = Array.from(map.values()).sort((a, b) => a.time - b.time);

    const last = sorted[sorted.length - 1];
    const currentPrice = result.meta?.regularMarketPrice || last?.close || 0;

    const { change, changePct, prevClose } = computeDayChangeAndPct(
      sorted,
      currentPrice,
      result.meta?.previousClose ?? null,
      result.meta?.regularMarketChangePercent ?? null,
      result.meta?.fulldayChange ?? null
    );

    const isFree = isFreeBenchmarkSymbol(rawSymbol);

    const isUsAsset = isUsMarketSymbol(rawSymbol) || rawSymbol.toUpperCase().startsWith('US:') || rawSymbol.toUpperCase().startsWith('NASDAQ:') || rawSymbol.toUpperCase().startsWith('NYSE:');
    const providerLabel = 'YAHOO_FINANCE_PUBLIC_HISTORY';

    const output = {
      candles: sorted,
      currentPrice: Math.round(currentPrice * 100) / 100,
      change,
      changePct,
      prevClose,
      provider: providerLabel,
    };

    // Cache for 4s during trading hours so live tick polling stays fresh
    yfMemoryCache.set(cacheKey, { data: output, expiresAt: Date.now() + 4000 });

    return output;
  } catch (err: any) {
    console.warn(`[Yahoo Finance Historical Fetch Error]:`, err.message);
    return null;
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawSymbol = (searchParams.get('symbol') || 'NSE:NIFTY').trim();
    const timeframe = (searchParams.get('timeframe') || '5m').toLowerCase();
    const customDays = searchParams.get('days') ? parseInt(searchParams.get('days')!) : null;

    // ── 1. CRYPTO EXCEPTION (Authentic Historical Multi-Year Stream + Live Tick Sync) ──
    const isCrypto =
      rawSymbol.toUpperCase().includes('BTC') ||
      rawSymbol.toUpperCase().includes('ETH') ||
      rawSymbol.toUpperCase().includes('SOL') ||
      rawSymbol.toUpperCase().includes('USDT') ||
      rawSymbol.toUpperCase().startsWith('BINANCE:');

    if (isCrypto) {
      let binancePair = rawSymbol.replace(/^BINANCE:/i, '').replace(/[\/\-]/g, '').toUpperCase();
      if (!binancePair.endsWith('USDT')) binancePair = `${binancePair}USDT`;

      // Determine lookback period and days based on customDays or timeframe
      let period = '1Y';
      let lookbackDays = customDays || 365;
      if (customDays && customDays > 0) {
        if (customDays <= 35) period = '1M';
        else if (customDays <= 100) period = '3M';
        else if (customDays <= 200) period = '6M';
        else if (customDays <= 400) period = '1Y';
        else period = '3Y';
      } else {
        const normTf = timeframe.toLowerCase();
        if (normTf === '1m' || normTf === '3m' || normTf === '5m') {
          period = '1M';
          lookbackDays = 30;
        } else if (normTf === '15m' || normTf === '30m') {
          period = '3M';
          lookbackDays = 90;
        } else if (normTf === '1h' || normTf === '2h' || normTf === '4h' || normTf === '8h') {
          period = '1Y';
          lookbackDays = 365;
        } else if (normTf === '1d') {
          period = '3Y';
          lookbackDays = 1095;
        }
      }

      let candles: CandleItem[] = [];
      let currentPrice = 0;
      let priceChange = 0;
      let priceChangePct = 0;
      let prevClose = 0;

      // 1. Map timeframe to Binance interval
      const binanceIntervalMap: Record<string, string> = {
        '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '2h': '2h', '4h': '4h', '8h': '8h', '1d': '1d'
      };
      const bInterval = binanceIntervalMap[timeframe] || '15m';

      // 2. Fetch recent live klines directly from Binance API to guarantee 100% real-time candle currency up to the current minute
      let liveBinanceCandles: CandleItem[] = [];
      try {
        const limit = customDays && customDays > 30 ? 1000 : 1000;
        const binanceUrl = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(binancePair)}&interval=${bInterval}&limit=${limit}`;
        const bRes = await fetch(binanceUrl, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
        if (bRes.ok) {
          const rawData: any[][] = await bRes.json();
          liveBinanceCandles = rawData.map((k) => ({
            time: Math.floor(Number(k[0]) / 1000),
            open: parseFloat(k[1]),
            high: parseFloat(k[2]),
            low: parseFloat(k[3]),
            close: parseFloat(k[4]),
            volume: parseFloat(k[5]),
          }));
        }
      } catch (err: any) {
        console.warn(`[Chart API] Direct Binance klines fetch failed for ${binancePair}:`, err.message);
      }

      // 3. Fetch earlier historical candles to provide deep multi-year / multi-month backtesting depth
      let historicalCandles: CandleItem[] = [];
      try {
        const { candles: authenticCandles } = await fetchRealMarketCandles({
          symbol: binancePair,
          timeframe: timeframe,
          period: period,
          days: lookbackDays,
        });

        if (authenticCandles && authenticCandles.length > 0) {
          historicalCandles = authenticCandles.map((c) => ({
            time: Math.floor(c.timestamp / 1000),
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
            volume: c.volume || 0,
          }));
        }
      } catch (err: any) {
        console.warn(`[Chart API] Local candle fetch notice for ${binancePair}:`, err.message);
      }

      // Merge: Older historical candles + latest genuine live Binance klines
      if (liveBinanceCandles.length > 0) {
        const earliestLiveTime = liveBinanceCandles[0].time;
        const olderHistorical = historicalCandles.filter((c) => c.time < earliestLiveTime);
        candles = [...olderHistorical, ...liveBinanceCandles];
      } else {
        candles = historicalCandles;
      }

      // 4. Fetch live 24hr ticker from Binance to ensure real-time price alignment
      try {
        const tickerRes = await fetch(
          `https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(binancePair)}`,
          { signal: AbortSignal.timeout(3500) }
        );
        if (tickerRes.ok) {
          const tJson = await tickerRes.json();
          const livePrice = parseFloat(tJson.lastPrice) || 0;
          priceChange = parseFloat(tJson.priceChange) || 0;
          priceChangePct = parseFloat(tJson.priceChangePercent) || 0;
          prevClose = parseFloat(tJson.prevClosePrice) || 0;
          currentPrice = livePrice;

          // Align the very latest candle with the live ticker LTP
          if (candles.length > 0 && livePrice > 0) {
            const lastCandle = candles[candles.length - 1];
            lastCandle.close = livePrice;
            lastCandle.high = Math.max(lastCandle.high, livePrice);
            lastCandle.low = Math.min(lastCandle.low, livePrice);
          }
        }
      } catch {}

      if (candles.length > 0) {
        if (!currentPrice) {
          currentPrice = candles[candles.length - 1].close;
        }
        if (priceChange === 0) {
          const dayCalc = computeDayChangeAndPct(candles, currentPrice);
          priceChange = dayCalc.change;
          priceChangePct = dayCalc.changePct;
          prevClose = dayCalc.prevClose;
        }

        return NextResponse.json({
          connected: true,
          isLive: true,
          isHistoricalPreview: false,
          isOpenBenchmark: true,
          success: true,
          symbol: rawSymbol,
          timeframe,
          days: lookbackDays,
          currentPrice: Math.round(currentPrice * 100) / 100,
          change: Math.round(priceChange * 100) / 100,
          changePct: Math.round(priceChangePct * 100) / 100,
          prevClose: Math.round(prevClose * 100) / 100,
          candles,
          provider: 'Binance 24/7 Global Stream',
          broker: 'BINANCE',
        });
      }
    }

    // ── 1.5. US EQUITIES & BENCHMARK ETFS (NYSE / NASDAQ) ──
    const upperSym = rawSymbol.toUpperCase().trim();
    const strippedSym = upperSym.replace(/^NSE:|^BSE:|^MCX:|^BINANCE:|^US:|^NASDAQ:|^NYSE:|^AMEX:/i, '').trim();
    const isUsMarket =
      isUsMarketSymbol(rawSymbol) ||
      upperSym.startsWith('US:') ||
      upperSym.startsWith('NASDAQ:') ||
      upperSym.startsWith('NYSE:') ||
      upperSym.startsWith('AMEX:') ||
      US_BENCHMARK_TICKERS.has(strippedSym);

    if (isUsMarket) {
      // 1. Fetch authentic live / recent candles from Yahoo Finance
      let usData = await fetchYahooFinanceHistoricalCandles(rawSymbol, timeframe, customDays);

      // 2. Defensive fallback: if Yahoo Finance times out, is rate limited, or returns empty, load authentic cached candles
      if (!usData || usData.candles.length === 0) {
        try {
          const cacheTicker = strippedSym || 'SPY';
          const { candles: authenticCandles } = await fetchRealMarketCandles({
            symbol: `US:${cacheTicker}`,
            timeframe: timeframe,
            period: customDays ? `${Math.min(customDays, 365)}d` : '1Y',
            days: customDays || 365,
          });

          if (authenticCandles && authenticCandles.length > 0) {
            const formatted: CandleItem[] = authenticCandles.map((c: any) => {
              let tSec: number;
              if (typeof c.timestamp === 'number' && c.timestamp > 0) {
                tSec = c.timestamp > 1e11 ? Math.floor(c.timestamp / 1000) : c.timestamp;
              } else if (typeof c.time === 'number' && c.time > 0) {
                tSec = c.time > 1e11 ? Math.floor(c.time / 1000) : c.time;
              } else if (c.date && c.time && typeof c.time === 'string') {
                tSec = Math.floor(new Date(`${c.date}T${c.time}:00Z`).getTime() / 1000);
              } else {
                tSec = 0;
              }
              return {
                time: tSec,
                open: Number(c.open) || 0,
                high: Number(c.high) || 0,
                low: Number(c.low) || 0,
                close: Number(c.close) || 0,
                volume: Number(c.volume) || 0,
              };
            }).filter((c: CandleItem) => c.time > 0 && c.close > 0);

            // Deduplicate and sort chronologically
            const map = new Map<number, CandleItem>();
            for (const c of formatted) {
              map.set(c.time, c);
            }
            const sorted = Array.from(map.values()).sort((a, b) => a.time - b.time);

            if (sorted.length > 0) {
              const last = sorted[sorted.length - 1];
              const curPrice = last.close;
              const { change, changePct, prevClose } = computeDayChangeAndPct(sorted, curPrice);
              usData = {
                candles: sorted,
                currentPrice: Math.round(curPrice * 100) / 100,
                change: Math.round(change * 100) / 100,
                changePct: Math.round(changePct * 100) / 100,
                prevClose: Math.round(prevClose * 100) / 100,
                provider: 'LOCAL_HISTORICAL_ARCHIVE',
              };
            }
          }
        } catch (err: any) {
          console.warn(`[US Fallback Cache Notice for ${rawSymbol}]:`, err.message);
        }
      }

      if (usData && usData.candles.length > 0) {
        const isArchive = usData.provider === 'LOCAL_HISTORICAL_ARCHIVE';
        return NextResponse.json({
          connected: !isArchive,
          isLive: !isArchive,
          isHistoricalPreview: isArchive,
          isOpenBenchmark: !isArchive,
          success: true,
          symbol: rawSymbol.startsWith('US:') ? rawSymbol : `US:${strippedSym}`,
          timeframe,
          days: customDays || null,
          currentPrice: usData.currentPrice,
          change: usData.change,
          changePct: usData.changePct,
          prevClose: usData.prevClose,
          candles: usData.candles,
          provider: usData.provider || 'NYSE/NASDAQ Live Gateway (Open Benchmark)',
          broker: null,
          message: isArchive ? 'Historical US candles loaded from the local archive.' : 'Latest available public US market candles.',
        });
      }
    }

    // ── 2. OPEN BENCHMARK FEED / BROKER AUTHENTICATION GUARD ──
    const isFree = isFreeBenchmarkSymbol(rawSymbol);
    let userId: string | null = null;
    try {
      const supabase = await createClient();
      const { data: { user } } = await supabase.auth.getUser();
      userId = user?.id || null;
    } catch {
      // Public historical data does not require broker credentials.
    }
    const creds = userId ? await getActiveBrokerCredentials(userId) : null;

    // If it's a FREE BENCHMARK (NIFTY 50, BANKNIFTY, SENSEX, RELIANCE, GOLD, etc.) and no broker credentials exist:
    if (isFree && (!creds || !creds.isValid)) {
      const benchmarkData = await fetchYahooFinanceHistoricalCandles(rawSymbol, timeframe, customDays);
      if (benchmarkData && benchmarkData.candles.length > 0) {
        return NextResponse.json({
          connected: false,
          isHistoricalPreview: true,
          isOpenBenchmark: false,
          isLive: false,
          success: true,
          symbol: rawSymbol,
          timeframe,
          days: customDays || null,
          currentPrice: benchmarkData.currentPrice,
          change: benchmarkData.change,
          changePct: benchmarkData.changePct,
          prevClose: benchmarkData.prevClose,
          candles: benchmarkData.candles,
          provider: 'YAHOO_FINANCE_PUBLIC_HISTORY',
          broker: null,
          message: 'Latest available public historical candles. No broker stream is connected.',
        });
      }
    }

    if (!creds || !creds.isValid) {
      // Non-benchmark symbol without broker connection
      const historicalData = await fetchYahooFinanceHistoricalCandles(rawSymbol, timeframe, customDays);

      if (historicalData && historicalData.candles.length > 0) {
        return NextResponse.json({
          connected: false,
          isHistoricalPreview: true,
          isOpenBenchmark: false,
          isLive: false,
          success: true,
          symbol: rawSymbol,
          timeframe,
          days: customDays || null,
          currentPrice: historicalData.currentPrice,
          change: historicalData.change,
          changePct: historicalData.changePct,
          prevClose: historicalData.prevClose,
          candles: historicalData.candles,
          provider: historicalData.provider,
          broker: null,
          message: 'Historical market archive active. Connect broker to stream live ticks.',
        });
      }

      return NextResponse.json(
        {
          connected: false,
          isHistoricalPreview: false,
          error: 'NO_BROKER_CONNECTED',
          message: 'Connect your broker account (Fyers API v3, Angel One SmartAPI, Upstox, Dhan) to stream live candlestick charts.',
          candles: [],
          currentPrice: null,
          change: 0,
          changePct: 0,
        },
        { status: 401 }
      );
    }

    // ── 3. ANGEL ONE SMARTAPI CANDLE FETCHER ──
    if (creds.brokerName === 'ANGELONE') {
      const inst = resolveAngelOneInstrument(rawSymbol);
      if (!inst) {
        return NextResponse.json(
          {
            connected: true,
            error: 'UNKNOWN_INSTRUMENT',
            message: `Instrument ${rawSymbol} not recognized in SmartAPI master.`,
            candles: [],
          },
          { status: 400 }
        );
      }

      const angelInterval = getAngelOneInterval(timeframe);

      let totalDays = 90;
      if (customDays && customDays > 0) {
        totalDays = customDays;
      } else if (timeframe === '1m') {
        totalDays = 30;
      } else if (timeframe === '5m') {
        totalDays = 90;
      } else if (timeframe === '15m') {
        totalDays = 180;
      } else if (timeframe === '1h' || timeframe === '60m') {
        totalDays = 365;
      } else if (timeframe === '1d') {
        totalDays = 1825;
      }

      const uniqueCandles = await fetchSmartApiCandles(creds, inst, angelInterval, totalDays);

      if (uniqueCandles.length > 0) {
        const spot = await getSpotPrice(creds, rawSymbol).catch(() => null);
        const lastCandle = uniqueCandles[uniqueCandles.length - 1];
        const currentLtp = spot?.ltp || lastCandle?.close || 0;
        const { change, changePct, prevClose } = computeDayChangeAndPct(
          uniqueCandles,
          currentLtp,
          spot?.close ?? null
        );

        return NextResponse.json({
          connected: true,
          isLive: true,
          isHistoricalPreview: false,
          success: true,
          symbol: rawSymbol,
          timeframe,
          days: totalDays,
          currentPrice: currentLtp,
          change,
          changePct,
          prevClose,
          candles: uniqueCandles,
          provider: 'Angel One SmartAPI (Live)',
          broker: 'ANGELONE',
        });
      }
    }

    // ── 4. FYERS API v3 CANDLE FETCHER ──
    if (creds.brokerName === 'FYERS') {
      const fyersLookback = customDays && customDays > 0 ? customDays : (timeframe === '1d' ? 365 : 60);
      const fyersData = await fetchFyersCandles(creds, rawSymbol, timeframe, fyersLookback);

      if (fyersData && fyersData.candles.length > 0) {
        return NextResponse.json({
          connected: true,
          isLive: true,
          isHistoricalPreview: false,
          success: true,
          symbol: rawSymbol,
          timeframe,
          days: fyersLookback,
          currentPrice: fyersData.currentPrice,
          change: fyersData.change,
          changePct: fyersData.changePct,
          prevClose: fyersData.prevClose,
          candles: fyersData.candles,
          provider: 'Fyers API v3 (Live Feed)',
          broker: 'FYERS',
        });
      }
    }

    // ── 5. UPSTOX / DHAN / OTHER CONNECTED BROKERS ──
    if (creds.brokerName === 'UPSTOX') {
      try {
        const uIntervalMap: Record<string, string> = {
          '1m': '1minute', '5m': '5minute', '15m': '15minute', '30m': '30minute', '1d': 'day'
        };
        const uInterval = uIntervalMap[timeframe] || '5minute';
        const toDateStr = new Date().toISOString().split('T')[0];
        const lookbackDays = timeframe === '1d' ? 1825 : timeframe === '1m' ? 30 : 90;
        const fromDateStr = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        
        const cleanSym = rawSymbol.toUpperCase().replace(/^NSE:|^BSE:/i, '');
        const instKey = cleanSym === 'NIFTY' ? 'NSE_INDEX|Nifty 50' : cleanSym === 'BANKNIFTY' ? 'NSE_INDEX|Nifty Bank' : `NSE_EQ|${cleanSym}`;

        const upstoxUrl = `https://api.upstox.com/v2/historical-candle/${encodeURIComponent(instKey)}/${uInterval}/${toDateStr}/${fromDateStr}`;
        const uRes = await fetch(upstoxUrl, {
          headers: {
            'Authorization': `Bearer ${creds.accessToken}`,
            'Accept': 'application/json',
          },
          signal: AbortSignal.timeout(8000),
        });

        if (uRes.ok) {
          const uJson = await uRes.json();
          const rawCandles = uJson.data?.candles || [];
          const candles: CandleItem[] = rawCandles.map((row: any[]) => ({
            time: Math.floor(new Date(row[0]).getTime() / 1000),
            open: parseFloat(row[1]) || 0,
            high: parseFloat(row[2]) || 0,
            low: parseFloat(row[3]) || 0,
            close: parseFloat(row[4]) || 0,
            volume: parseFloat(row[5]) || 0,
          })).sort((a: CandleItem, b: CandleItem) => a.time - b.time);

          const last = candles[candles.length - 1];
          const currentPrice = last?.close || 0;
          const { change, changePct, prevClose } = computeDayChangeAndPct(candles, currentPrice);

          return NextResponse.json({
            connected: true,
            isLive: true,
            isHistoricalPreview: false,
            success: true,
            symbol: rawSymbol,
            timeframe,
            currentPrice,
            change,
            changePct,
            prevClose,
            candles,
            provider: 'Upstox Pro API v2 (Live)',
            broker: 'UPSTOX',
          });
        }
      } catch (uErr: any) {
        console.error('[Upstox Candle Fetch Error]:', uErr.message);
      }
    }

    // ── 6. DHAN HQ API v2 CANDLE FETCHER ──
    if (creds.brokerName === 'DHAN') {
      const dhanData = await fetchDhanCandles(creds, rawSymbol, timeframe, customDays);
      if (dhanData && dhanData.candles.length > 0) {
        return NextResponse.json({
          connected: true,
          isLive: true,
          isHistoricalPreview: false,
          success: true,
          symbol: rawSymbol,
          timeframe,
          days: customDays || null,
          currentPrice: dhanData.currentPrice,
          change: dhanData.change,
          changePct: dhanData.changePct,
          prevClose: dhanData.prevClose,
          candles: dhanData.candles,
          provider: 'DhanHQ API v2 (Live Feed)',
          broker: 'DHAN',
        });
      }
    }

    // Fallback: If broker stream is temporarily unavailable, serve authentic live benchmark or archive
    const fallbackData = await fetchYahooFinanceHistoricalCandles(rawSymbol, timeframe, customDays);
    if (fallbackData && fallbackData.candles.length > 0) {
      return NextResponse.json({
        connected: false,
        isHistoricalPreview: true,
        isOpenBenchmark: false,
        isLive: false,
        success: true,
        symbol: rawSymbol,
        timeframe,
        days: customDays || null,
        currentPrice: fallbackData.currentPrice,
        change: fallbackData.change,
        changePct: fallbackData.changePct,
        prevClose: fallbackData.prevClose,
        candles: fallbackData.candles,
        provider: 'YAHOO_FINANCE_PUBLIC_HISTORY',
        broker: null,
        message: 'The broker stream is unavailable. Public historical candles are shown instead.',
      });
    }

    // Authentic failure response if broker API call could not be fulfilled and no archive found
    return NextResponse.json(
      {
        connected: true,
        success: false,
        error: 'BROKER_FEED_UNAVAILABLE',
        message: `Live data feed for ${rawSymbol} is unavailable from connected broker ${creds.brokerName}. Please ensure your broker session is active during trading hours.`,
        candles: [],
        currentPrice: null,
        change: 0,
        changePct: 0,
      },
      { status: 502 }
    );
  } catch (err: any) {
    console.error('[Chart Candles Route Error]:', err);
    return NextResponse.json(
      {
        connected: false,
        error: 'INTERNAL_ERROR',
        message: err.message || 'Failed to fetch chart candles',
        candles: [],
      },
      { status: 500 }
    );
  }
}
