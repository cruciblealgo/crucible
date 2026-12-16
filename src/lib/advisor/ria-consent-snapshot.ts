import { runLiveOhlcvPortfolioBacktest } from '@/lib/universe/live-ohlcv-backtest';
import { getInstrumentFundamentals } from '@/lib/portfolio/fundamentals-cache';
import { computeConcentrationMetrics } from '@/lib/portfolio/ria-metrics';

export interface AdvisorConsentRiaSnapshot {
  cagr: number | null;
  volatility: number | null;
  sharpe: number | null;
  sortino: number | null;
  beta: number | null;
  maxDrawdown: number | null;
  weightedTerPct: number | null;
  hhiEffectiveBets: number | null;
  riskFreeRateUsed: number | null;
  benchmarkSymbol: string;
  asOf: string;
}

export async function buildAdvisorConsentRiaSnapshot(params: {
  market: 'IN' | 'US';
  allocations: Array<{ symbol: string; weightPct: number }>;
}): Promise<AdvisorConsentRiaSnapshot> {
  const isUS = params.market === 'US';
  const benchmarkSymbol = isUS ? 'SPY' : 'NIFTY 50';
  const asOf = new Date().toISOString();

  const cleanAllocs = params.allocations
    .map((a) => ({
      symbol: String(a.symbol || '').trim().toUpperCase(),
      weightPct: Number(a.weightPct) || 0,
    }))
    .filter((a) => a.symbol.length > 0 && a.weightPct > 0);

  const weightsMap: Record<string, number> = {};
  for (const a of cleanAllocs) {
    weightsMap[a.symbol] = (weightsMap[a.symbol] ?? 0) + a.weightPct;
  }
  const { hhiEffectiveBets } = computeConcentrationMetrics(weightsMap);

  if (cleanAllocs.length === 0) {
    return {
      cagr: null,
      volatility: null,
      sharpe: null,
      sortino: null,
      beta: null,
      maxDrawdown: null,
      weightedTerPct: null,
      hhiEffectiveBets,
      riskFreeRateUsed: null,
      benchmarkSymbol,
      asOf,
    };
  }

  // Fetch fundamentals for weighted TER and 5Y OHLCV backtest for RIA metrics concurrently
  const [fundamentals, backtest] = await Promise.all([
    Promise.all(
      cleanAllocs.map((a) => getInstrumentFundamentals(a.symbol, params.market))
    ).catch(() => []),
    Promise.race([
      runLiveOhlcvPortfolioBacktest({
        assets: cleanAllocs.map((a) => ({
          sym: a.symbol,
          weightPct: a.weightPct,
        })),
        cadence: 'MONTHLY',
        driftTolerancePct: 5,
        cashReservePct: 0,
        initialCapital: isUS ? 25000 : 500000,
        lookbackRange: '5y',
        isUS,
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 6500)),
    ]).catch(() => null),
  ]);

  let terWeightSum = 0;
  let terWeighted = 0;
  for (const a of cleanAllocs) {
    const f = fundamentals.find((item) => item.symbol === a.symbol);
    if (f && typeof f.expenseRatioPct === 'number' && Number.isFinite(f.expenseRatioPct)) {
      terWeightSum += a.weightPct;
      terWeighted += a.weightPct * f.expenseRatioPct;
    }
  }
  const weightedTerPct =
    terWeightSum > 0 ? Number((terWeighted / terWeightSum).toFixed(2)) : null;

  const ria = backtest?.ria_metrics ?? null;

  return {
    cagr: ria?.cagr ?? null,
    volatility: ria?.annualizedVolatility ?? null,
    sharpe: ria?.sharpe ?? null,
    sortino: ria?.sortino ?? null,
    beta: ria?.beta ?? null,
    maxDrawdown: ria?.maxDrawdown ?? null,
    weightedTerPct,
    hhiEffectiveBets: ria?.hhiEffectiveBets ?? hhiEffectiveBets,
    riskFreeRateUsed:
      typeof backtest?.risk_free_rate_used === 'number'
        ? backtest.risk_free_rate_used
        : null,
    benchmarkSymbol: backtest?.benchmark_symbol || benchmarkSymbol,
    asOf,
  };
}
