import { MACRO_CATALOG, type MacroSeriesId, type MacroTransform } from './macro-catalog';

export interface MacroObservation {
  date: string; // YYYY-MM-DD
  value: number;
  published_at: string; // ISO timestamp (for zero-lookahead vintage filtering)
  source: 'FRED_ALFRED' | 'YAHOO_FINANCE';
}

export interface MacroSeriesSummary {
  series_id: MacroSeriesId;
  label: string;
  unit: string;
  latest_date: string;
  latest_value: number;
  change_pct_20d: number | null;
  change_bps_30d: number | null;
  sma_200: number | null;
  source: string;
  observations: MacroObservation[];
}

function lookbackStartDate(range: string): string {
  const now = new Date();
  const years = range === '10y' ? 10 : range === '5y' ? 5 : range === '3y' ? 3 : range === '2y' ? 2 : 1;
  now.setUTCFullYear(now.getUTCFullYear() - years);
  return now.toISOString().slice(0, 10);
}

async function fetchFredSeries(seriesId: string, startDate: string, asOfDate?: string): Promise<MacroObservation[]> {
  const apiKey = process.env.FRED_API_KEY;
  if (!apiKey) {
    throw new Error('FRED_API_KEY is not configured');
  }
  const params = new URLSearchParams({
    series_id: seriesId,
    api_key: apiKey,
    file_type: 'json',
    observation_start: startDate,
    sort_order: 'asc',
  });
  if (asOfDate) {
    params.set('realtime_start', asOfDate);
    params.set('realtime_end', asOfDate);
  }
  const res = await fetch(`https://api.stlouisfed.org/fred/series/observations?${params}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`FRED returned HTTP ${res.status} for ${seriesId}`);
  }
  const json = await res.json();
  const rows: any[] = Array.isArray(json?.observations) ? json.observations : [];
  const out: MacroObservation[] = [];
  for (const row of rows) {
    const val = Number(row?.value);
    if (!row?.date || !Number.isFinite(val)) continue;
    out.push({
      date: String(row.date).slice(0, 10),
      value: val,
      published_at: `${String(row.date).slice(0, 10)}T23:59:59Z`,
      source: 'FRED_ALFRED',
    });
  }
  return out;
}

async function fetchYahooMacroSeries(yahooSym: string, range: string): Promise<MacroObservation[]> {
  const validRange = ['1y', '2y', '3y', '5y', '10y'].includes(range) ? range : '5y';
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?range=${validRange}&interval=1d&events=history`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CrucibleAlgo/1.0' },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`Yahoo Finance returned HTTP ${res.status} for ${yahooSym}`);
  }
  const json = await res.json();
  const result = json?.chart?.result?.[0];
  const timestamps: number[] = Array.isArray(result?.timestamp) ? result.timestamp : [];
  const closes: number[] = result?.indicators?.quote?.[0]?.close || [];
  const out: MacroObservation[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const val = Number(closes[i]);
    if (!Number.isFinite(val)) continue;
    const date = new Date(timestamps[i] * 1000).toISOString().slice(0, 10);
    out.push({
      date,
      value: val,
      published_at: `${date}T21:00:00Z`,
      source: 'YAHOO_FINANCE',
    });
  }
  return out;
}

export async function fetchMacroSeries(
  seriesId: MacroSeriesId,
  options?: { range?: '1y' | '2y' | '3y' | '5y' | '10y'; asOfDate?: string },
): Promise<MacroSeriesSummary> {
  const meta = MACRO_CATALOG[seriesId];
  if (!meta) {
    throw new Error(`MACRO_SERIES_UNSUPPORTED: Unknown macro series "${seriesId}"`);
  }
  const range = options?.range || '5y';
  const startDate = lookbackStartDate(range);

  let observations: MacroObservation[] = [];
  if (meta.source === 'FRED' && process.env.FRED_API_KEY) {
    try {
      observations = await fetchFredSeries(seriesId, startDate, options?.asOfDate);
    } catch (err) {
      if (!meta.yahooFallback) throw err;
    }
  }

  if (observations.length === 0) {
    const yahooTarget = meta.source === 'YAHOO' ? seriesId : meta.yahooFallback;
    if (!yahooTarget) {
      throw new Error(`MACRO_DATA_UNAVAILABLE: ${seriesId} requires FRED_API_KEY to be configured.`);
    }
    observations = await fetchYahooMacroSeries(yahooTarget, range);
  }

  if (options?.asOfDate) {
    const cutoff = Date.parse(`${options.asOfDate}T23:59:59Z`);
    observations = observations.filter((obs) => Date.parse(obs.published_at) <= cutoff);
  }

  if (observations.length === 0) {
    throw new Error(`MACRO_DATA_UNAVAILABLE: No observations returned for ${seriesId}.`);
  }

  const latest = observations[observations.length - 1];
  const idx20 = Math.max(0, observations.length - 21);
  const idx30 = Math.max(0, observations.length - 31);
  const prev20 = observations[idx20]?.value;
  const prev30 = observations[idx30]?.value;

  const changePct20d =
    observations.length > 20 && prev20 !== 0
      ? Number((((latest.value - prev20) / Math.abs(prev20)) * 100).toFixed(2))
      : null;

  const changeBps30d =
    observations.length > 30
      ? Number(((latest.value - prev30) * 100).toFixed(1))
      : null;

  const smaSlice = observations.slice(-200);
  const sma200 =
    smaSlice.length >= 200
      ? Number((smaSlice.reduce((s, o) => s + o.value, 0) / 200).toFixed(4))
      : null;

  return {
    series_id: seriesId,
    label: meta.label,
    unit: meta.unit,
    latest_date: latest.date,
    latest_value: Number(latest.value.toFixed(4)),
    change_pct_20d: changePct20d,
    change_bps_30d: changeBps30d,
    sma_200: sma200,
    source: latest.source,
    observations,
  };
}

export function computeMacroTransformValue(
  observations: MacroObservation[],
  transform: MacroTransform,
  asOfIndex?: number,
): number | null {
  const end = asOfIndex !== undefined ? Math.min(observations.length - 1, asOfIndex) : observations.length - 1;
  if (end < 0) return null;
  const latest = observations[end].value;

  if (transform === 'LEVEL') return latest;

  if (transform === 'CHANGE_PCT_20D') {
    if (end < 20) return null;
    const prev = observations[end - 20].value;
    if (prev === 0) return null;
    return ((latest - prev) / Math.abs(prev)) * 100;
  }

  if (transform === 'CHANGE_BPS_30D') {
    if (end < 30) return null;
    const prev = observations[end - 30].value;
    return (latest - prev) * 100;
  }

  if (transform === 'VS_SMA_200') {
    if (end < 199) return null;
    let sum = 0;
    for (let i = end - 199; i <= end; i++) sum += observations[i].value;
    const sma = sum / 200;
    if (sma === 0) return null;
    return ((latest - sma) / sma) * 100;
  }

  return null;
}
