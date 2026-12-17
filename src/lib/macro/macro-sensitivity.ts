import { fetchMacroSeries, type MacroObservation } from './macro-feed';
import type { MacroSeriesId } from './macro-catalog';

export interface PortfolioAssetWeight {
  sym: string;
  weightPct: number;
}

export interface MacroFactorSensitivity {
  series_id: MacroSeriesId;
  label: string;
  latest_value: number;
  latest_date: string;
  portfolio_correlation: number;
  portfolio_beta: number;
  shock_label: string;
  shock_episodes_count: number;
  shock_episode_dates: string[];
  median_portfolio_return_during_shock_pct: number | null;
  worst_portfolio_return_during_shock_pct: number | null;
  per_asset: Array<{
    sym: string;
    weightPct: number;
    correlation: number;
    beta: number;
    median_return_during_shock_pct: number | null;
  }>;
}

export interface PortfolioMacroSensitivityReport {
  is_us: boolean;
  lookback: '3y' | '5y' | '10y';
  sample_start: string;
  sample_end: string;
  aligned_trading_days: number;
  factors: MacroFactorSensitivity[];
  non_advisory_notice: string;
}

const INDEX_YAHOO_MAP: Record<string, string> = {
  NIFTY: '^NSEI',
  NIFTY50: '^NSEI',
  BANKNIFTY: '^NSEBANK',
  SENSEX: '^BSESN',
};

function yahooTickerForAsset(sym: string, isUS: boolean): string {
  const clean = String(sym || '').trim().toUpperCase().replace(/^US:|^NSE:|^BSE:/, '');
  if (INDEX_YAHOO_MAP[clean]) return INDEX_YAHOO_MAP[clean];
  if (clean.includes('.') || clean.startsWith('^')) return clean;
  return isUS ? clean : `${clean}.NS`;
}

async function fetchDailyCloses(yahooSym: string, range: string): Promise<Map<string, number>> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?range=${encodeURIComponent(range)}&interval=1d&events=history`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CrucibleAlgo/1.0' },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Unable to fetch daily history for ${yahooSym} (${res.status})`);
  const json = await res.json();
  const result = json?.chart?.result?.[0];
  const timestamps: number[] = Array.isArray(result?.timestamp) ? result.timestamp : [];
  const closes: number[] = result?.indicators?.quote?.[0]?.close || [];
  const map = new Map<string, number>();
  for (let i = 0; i < timestamps.length; i++) {
    const c = Number(closes[i]);
    if (!Number.isFinite(c) || c <= 0) continue;
    const date = new Date(timestamps[i] * 1000).toISOString().slice(0, 10);
    map.set(date, c);
  }
  return map;
}

export function pearsonCorrelation(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 10) return 0;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += x[i];
    sumY += y[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX;
    const dy = y[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  return den > 0 ? Number((num / den).toFixed(3)) : 0;
}

export function olsBeta(assetReturns: number[], factorChanges: number[]): number {
  const n = Math.min(assetReturns.length, factorChanges.length);
  if (n < 10) return 0;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += factorChanges[i];
    sumY += assetReturns[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let cov = 0;
  let varX = 0;
  for (let i = 0; i < n; i++) {
    const dx = factorChanges[i] - meanX;
    cov += dx * (assetReturns[i] - meanY);
    varX += dx * dx;
  }
  return varX > 0 ? Number((cov / varX).toFixed(3)) : 0;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const val = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return Number(val.toFixed(2));
}

export async function computePortfolioMacroSensitivity(options: {
  assets: PortfolioAssetWeight[];
  isUS: boolean;
  lookback?: '3y' | '5y' | '10y';
}): Promise<PortfolioMacroSensitivityReport> {
  const lookback = options.lookback || '5y';
  const assets = options.assets.filter((a) => Number(a.weightPct) > 0);
  if (assets.length === 0) {
    throw new Error('At least one portfolio holding with positive weight is required.');
  }
  const totalWeight = assets.reduce((s, a) => s + Number(a.weightPct), 0) || 100;
  const normAssets = assets.map((a) => ({
    sym: a.sym.toUpperCase(),
    weight: Number(a.weightPct) / totalWeight,
    weightPct: Number(a.weightPct),
  }));

  const factorConfigs: Array<{
    id: MacroSeriesId;
    shockLabel: string;
    isRateLevel?: boolean;
    isVolLevel?: boolean;
    shockThreshold: number;
  }> = [
    { id: 'DCOILBRENTEU', shockLabel: 'Brent Crude 20d spike >= +10%', shockThreshold: 0.1 },
    { id: 'DGS10', shockLabel: 'US 10Y Yield 20d jump >= +0.35%', isRateLevel: true, shockThreshold: 0.35 },
    { id: 'GC=F', shockLabel: 'Gold 20d rally >= +6%', shockThreshold: 0.06 },
    { id: options.isUS ? '^VIX' : '^INDIAVIX', shockLabel: 'Volatility Index >= 24', isVolLevel: true, shockThreshold: 24 },
    ...(!options.isUS ? [{ id: 'USDINR=X' as MacroSeriesId, shockLabel: 'USD/INR 20d move >= +2%', shockThreshold: 0.02 }] : []),
  ];

  const [assetMaps, macroSummaries] = await Promise.all([
    Promise.all(normAssets.map((a) => fetchDailyCloses(yahooTickerForAsset(a.sym, options.isUS), lookback))),
    Promise.all(
      factorConfigs.map((f) =>
        fetchMacroSeries(f.id, { range: lookback }).catch(() => null),
      ),
    ),
  ]);

  // Common trading dates across all portfolio holdings
  const baseDates = [...assetMaps[0].keys()].sort();
  const commonDates = baseDates.filter((d) => assetMaps.every((m) => m.has(d)));
  if (commonDates.length < 40) {
    throw new Error(`Insufficient overlapping history (${commonDates.length} days) for holdings.`);
  }

  // Daily simple returns per asset & weighted portfolio
  const assetDailyRets: number[][] = normAssets.map((_, idx) => {
    const map = assetMaps[idx];
    const rets: number[] = [];
    for (let i = 1; i < commonDates.length; i++) {
      const p0 = map.get(commonDates[i - 1])!;
      const p1 = map.get(commonDates[i])!;
      rets.push((p1 - p0) / p0);
    }
    return rets;
  });

  const retDates = commonDates.slice(1);
  const portfolioDailyRets = retDates.map((_, i) =>
    normAssets.reduce((sum, a, idx) => sum + a.weight * assetDailyRets[idx][i], 0),
  );

  const factors: MacroFactorSensitivity[] = [];

  for (let fIdx = 0; fIdx < factorConfigs.length; fIdx++) {
    const cfg = factorConfigs[fIdx];
    const summary = macroSummaries[fIdx];
    if (!summary || summary.observations.length < 40) continue;

    const macroByDate = new Map<string, number>();
    for (const obs of summary.observations) {
      macroByDate.set(obs.date, obs.value);
    }

    // Align macro observations on retDates using last-known value (forward fill, no lookahead)
    const alignedMacro: number[] = [];
    const alignedPortRets: number[] = [];
    const alignedAssetRets: number[][] = normAssets.map(() => []);
    const alignedDates: string[] = [];

    let lastMacro: number | null = null;
    let obsCursor = 0;
    const obsList = summary.observations;

    for (let i = 0; i < retDates.length; i++) {
      const d = retDates[i];
      while (obsCursor < obsList.length && obsList[obsCursor].date <= d) {
        lastMacro = obsList[obsCursor].value;
        obsCursor++;
      }
      if (lastMacro !== null) {
        alignedMacro.push(lastMacro);
        alignedPortRets.push(portfolioDailyRets[i]);
        alignedDates.push(d);
        for (let aIdx = 0; aIdx < normAssets.length; aIdx++) {
          alignedAssetRets[aIdx].push(assetDailyRets[aIdx][i]);
        }
      }
    }

    if (alignedMacro.length < 30) continue;

    // Daily factor changes (bps/level diff for rates/vol, % return for commodities/FX)
    const factorChanges: number[] = [];
    const portChanges: number[] = [];
    const assetChanges: number[][] = normAssets.map(() => []);

    for (let i = 1; i < alignedMacro.length; i++) {
      const m0 = alignedMacro[i - 1];
      const m1 = alignedMacro[i];
      const fc = cfg.isRateLevel || cfg.isVolLevel ? m1 - m0 : m0 !== 0 ? (m1 - m0) / m0 : 0;
      factorChanges.push(fc);
      portChanges.push(alignedPortRets[i]);
      for (let aIdx = 0; aIdx < normAssets.length; aIdx++) {
        assetChanges[aIdx].push(alignedAssetRets[aIdx][i]);
      }
    }

    // Scan non-overlapping 20-trading-day shock episodes
    const shockPortReturns: number[] = [];
    const shockAssetReturns: number[][] = normAssets.map(() => []);
    const shockDates: string[] = [];

    for (let i = 20; i < alignedMacro.length; i++) {
      const m0 = alignedMacro[i - 20];
      const m1 = alignedMacro[i];
      const triggered = cfg.isVolLevel
        ? m1 >= cfg.shockThreshold
        : cfg.isRateLevel
        ? m1 - m0 >= cfg.shockThreshold
        : m0 > 0 && (m1 - m0) / m0 >= cfg.shockThreshold;

      if (triggered) {
        // Compute 20-day cumulative return over [i-20, i]
        let portCum = 1;
        for (let k = i - 19; k <= i; k++) portCum *= 1 + alignedPortRets[k];
        shockPortReturns.push((portCum - 1) * 100);
        shockDates.push(`${alignedDates[i - 20]}..${alignedDates[i]}`);

        for (let aIdx = 0; aIdx < normAssets.length; aIdx++) {
          let aCum = 1;
          for (let k = i - 19; k <= i; k++) aCum *= 1 + alignedAssetRets[aIdx][k];
          shockAssetReturns[aIdx].push((aCum - 1) * 100);
        }
        i += 19; // non-overlapping 20d windows
      }
    }

    factors.push({
      series_id: cfg.id,
      label: summary.label,
      latest_value: summary.latest_value,
      latest_date: summary.latest_date,
      portfolio_correlation: pearsonCorrelation(portChanges, factorChanges),
      portfolio_beta: olsBeta(portChanges, factorChanges),
      shock_label: cfg.shockLabel,
      shock_episodes_count: shockPortReturns.length,
      shock_episode_dates: shockDates.slice(-5),
      median_portfolio_return_during_shock_pct: median(shockPortReturns),
      worst_portfolio_return_during_shock_pct: shockPortReturns.length
        ? Number(Math.min(...shockPortReturns).toFixed(2))
        : null,
      per_asset: normAssets.map((a, aIdx) => ({
        sym: a.sym,
        weightPct: a.weightPct,
        correlation: pearsonCorrelation(assetChanges[aIdx], factorChanges),
        beta: olsBeta(assetChanges[aIdx], factorChanges),
        median_return_during_shock_pct: median(shockAssetReturns[aIdx]),
      })),
    });
  }

  return {
    is_us: options.isUS,
    lookback,
    sample_start: commonDates[0],
    sample_end: commonDates[commonDates.length - 1],
    aligned_trading_days: commonDates.length,
    factors,
    non_advisory_notice:
      'Observed historical statistics only. Past correlations and episode returns do not predict future performance and are not investment advice.',
  };
}
