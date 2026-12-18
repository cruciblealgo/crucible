/**
 * Shared 10Y+ Corporate-Action-Adjusted Historical OHLCV Fetcher
 *
 * Fetches Yahoo Finance v8 chart data with `events=div,splits` and applies
 * `adjclose / close` total-return scaling to daily/weekly OHLC bars so
 * stock splits, bonus share issues, and cash dividends are accurately
 * reflected in backtest returns and technical indicators.
 */

export interface AdjustedOhlcBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SplitOrBonusEvent {
  date: string;
  ratio: string;
  numerator: number;
  denominator: number;
}

export interface YahooAdjustedResult {
  bars: AdjustedOhlcBar[];
  splits: SplitOrBonusEvent[];
  dividendCount: number;
  adjustmentBasis: 'TOTAL_RETURN_SPLIT_BONUS_DIVIDEND' | 'SPLIT_AND_BONUS_ONLY';
}

function buildYahooChartUrl(yahooSym: string, range: string, interval: string, warmupDays = 0): string {
  const iv = interval.toLowerCase();
  const base = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}`;

  // For multi-year daily/weekly requests (especially 10y + 200-bar warmup), use exact period1/period2
  const yearMatch = /^(\d+)y$/i.exec(range.trim());
  if (yearMatch && (iv === '1d' || iv === '1wk' || iv === '1w')) {
    const years = Number(yearMatch[1]);
    const nowSec = Math.floor(Date.now() / 1000);
    const totalDays = Math.ceil(years * 365.25) + Math.max(0, warmupDays);
    const startSec = nowSec - totalDays * 86400;
    return `${base}?period1=${startSec}&period2=${nowSec}&interval=${encodeURIComponent(interval)}&events=div,splits`;
  }

  return `${base}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}&events=div,splits`;
}

export async function fetchYahooAdjustedOhlcv(options: {
  yahooSymbol: string;
  range: string;
  interval?: string;
  warmupDays?: number;
  timeoutMs?: number;
  userAgent?: string;
}): Promise<YahooAdjustedResult> {
  const {
    yahooSymbol,
    range,
    interval = '1d',
    warmupDays = 0,
    timeoutMs = 15000,
    userAgent = 'Mozilla/5.0 (compatible; CrucibleQuant/1.0)',
  } = options;

  const url = buildYahooChartUrl(yahooSymbol, range, interval, warmupDays);
  const res = await fetch(url, {
    headers: { 'User-Agent': userAgent },
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    throw new Error(`Market data unavailable for ${yahooSymbol} (HTTP ${res.status})`);
  }

  const json = await res.json().catch(() => null);
  const result = json?.chart?.result?.[0];
  const timestamps: number[] = Array.isArray(result?.timestamp) ? result.timestamp : [];
  const quote = result?.indicators?.quote?.[0];
  if (!timestamps.length || !quote) {
    throw new Error(`No historical bars returned for ${yahooSymbol}`);
  }

  const adjCloses: Array<number | null> = Array.isArray(result?.indicators?.adjclose?.[0]?.adjclose)
    ? result.indicators.adjclose[0].adjclose
    : [];
  const isDailyOrWeekly = interval === '1d' || interval === '1wk' || interval === '1w';
  let usedAdjClose = false;

  const byDate = new Map<string, AdjustedOhlcBar>();
  for (let i = 0; i < timestamps.length; i += 1) {
    const rawC = Number(quote.close?.[i]);
    if (!Number.isFinite(rawC) || rawC <= 0) continue;

    const rawO = Number(quote.open?.[i] ?? rawC);
    const rawH = Number(quote.high?.[i] ?? Math.max(rawO, rawC));
    const rawL = Number(quote.low?.[i] ?? Math.min(rawO, rawC));
    const v = Number(quote.volume?.[i] ?? 0);

    const adjC = Number(adjCloses[i]);
    let factor = 1;
    if (isDailyOrWeekly && Number.isFinite(adjC) && adjC > 0) {
      factor = adjC / rawC;
      usedAdjClose = true;
    }

    const c = rawC * factor;
    const o = (Number.isFinite(rawO) && rawO > 0 ? rawO : rawC) * factor;
    const hRaw = (Number.isFinite(rawH) && rawH > 0 ? rawH : Math.max(rawO, rawC)) * factor;
    const lRaw = (Number.isFinite(rawL) && rawL > 0 ? rawL : Math.min(rawO, rawC)) * factor;

    const iso = new Date(timestamps[i] * 1000).toISOString();
    const dateKey = isDailyOrWeekly ? iso.slice(0, 10) : iso.slice(0, 16).replace('T', ' ');
    byDate.set(dateKey, {
      date: dateKey,
      open: o,
      high: Math.max(hRaw, o, c),
      low: Math.min(lRaw, o, c),
      close: c,
      volume: Number.isFinite(v) && v >= 0 ? Math.round(v) : 0,
    });
  }

  const rawSplits = result?.events?.splits && typeof result.events.splits === 'object'
    ? Object.values(result.events.splits) as Array<Record<string, unknown>>
    : [];
  const splits: SplitOrBonusEvent[] = rawSplits
    .map((s) => ({
      date: new Date(Number(s.date || 0) * 1000).toISOString().slice(0, 10),
      ratio: String(s.splitRatio || `${s.numerator || 1}:${s.denominator || 1}`),
      numerator: Number(s.numerator || 1),
      denominator: Number(s.denominator || 1),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const dividendCount =
    result?.events?.dividends && typeof result.events.dividends === 'object'
      ? Object.keys(result.events.dividends).length
      : 0;

  const bars = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  return {
    bars,
    splits,
    dividendCount,
    adjustmentBasis: usedAdjClose ? 'TOTAL_RETURN_SPLIT_BONUS_DIVIDEND' : 'SPLIT_AND_BONUS_ONLY',
  };
}
