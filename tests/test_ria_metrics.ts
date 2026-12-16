import assert from 'node:assert/strict';
import {
  computeConcentrationMetrics,
  computeRiaPortfolioMetrics,
} from '../src/lib/portfolio/ria-metrics';
import {
  computeAnnualizedRateFromCloses,
  sanitizeRiskFreeRatePct,
} from '../src/lib/portfolio/fundamentals-cache';

function buildSyntheticSeries(days: number, dailyReturns: number[], startValue = 100000): number[] {
  const curve = [startValue];
  for (let i = 0; i < days - 1; i += 1) {
    const r = dailyReturns[i % dailyReturns.length];
    curve.push(curve[curve.length - 1] * (1 + r));
  }
  return curve;
}

function main() {
  // 1. HHI Effective Bets & Top-3 Concentration
  const equal4 = computeConcentrationMetrics({ A: 25, B: 25, C: 25, D: 25 });
  assert.equal(equal4.hhiEffectiveBets, 4);
  assert.equal(equal4.top3ConcentrationPct, 75);

  const concentrated = computeConcentrationMetrics({ A: 80, B: 10, C: 10 });
  assert.ok(concentrated.hhiEffectiveBets !== null && concentrated.hhiEffectiveBets < 1.6);
  assert.equal(concentrated.top3ConcentrationPct, 100);

  const emptyConc = computeConcentrationMetrics({});
  assert.equal(emptyConc.hhiEffectiveBets, null);
  assert.equal(emptyConc.top3ConcentrationPct, 0);

  // 2. Non-zero Rf Sharpe, Sortino, Beta/Alpha, Tracking Error, Up/Down Capture, Risk Contribution
  const days = 253; // 1 trading year
  const dates = Array.from({ length: days }, (_, i) => {
    const d = new Date(Date.UTC(2025, 0, 1 + i));
    return d.toISOString().slice(0, 10);
  });

  // Alternating positive & negative returns so both upside and downside exist
  const benchDaily = [0.012, -0.008, 0.01, -0.006, 0.009, -0.005];
  const assetADaily = benchDaily.map((r) => r * 1.2 + 0.0003); // higher beta + positive alpha
  const assetBDaily = benchDaily.map((r) => r * 0.6 + 0.0002); // lower beta

  const assetARets = Array.from({ length: days - 1 }, (_, i) => assetADaily[i % assetADaily.length]);
  const assetBRets = Array.from({ length: days - 1 }, (_, i) => assetBDaily[i % assetBDaily.length]);
  const portRets = assetARets.map((ra, i) => 0.5 * ra + 0.5 * assetBRets[i]);

  const portfolioCurve = buildSyntheticSeries(days, portRets, 500000);
  const benchmarkCloses = buildSyntheticSeries(days, benchDaily, 20000);

  const metricsWithRf = computeRiaPortfolioMetrics({
    dates,
    portfolioEquityCurve: portfolioCurve,
    benchmarkCloses,
    benchmarkSymbol: 'NIFTY 50',
    riskFreeRateAnnualPct: 6.7,
    weightsBySymbol: { ASSET_A: 50, ASSET_B: 50 },
    assetReturnsBySymbol: { ASSET_A: assetARets, ASSET_B: assetBRets },
  });

  const metricsZeroRf = computeRiaPortfolioMetrics({
    dates,
    portfolioEquityCurve: portfolioCurve,
    benchmarkCloses,
    benchmarkSymbol: 'NIFTY 50',
    riskFreeRateAnnualPct: 0,
    weightsBySymbol: { ASSET_A: 50, ASSET_B: 50 },
    assetReturnsBySymbol: { ASSET_A: assetARets, ASSET_B: assetBRets },
  });

  assert.equal(metricsWithRf.riskFreeRateUsed, 6.7);
  assert.ok(metricsWithRf.cagr !== null);
  assert.ok(metricsWithRf.annualizedVolatility !== null && metricsWithRf.annualizedVolatility > 0);
  assert.ok(metricsWithRf.sharpe !== null && metricsZeroRf.sharpe !== null);
  assert.ok(
    metricsWithRf.sharpe! < metricsZeroRf.sharpe!,
    `Expected Rf-adjusted Sharpe (${metricsWithRf.sharpe}) < zero-Rf Sharpe (${metricsZeroRf.sharpe})`
  );
  assert.ok(metricsWithRf.sortino !== null);
  assert.ok(metricsWithRf.calmar !== null);
  assert.ok(metricsWithRf.beta !== null && Math.abs(metricsWithRf.beta - 0.9) < 0.08);
  assert.ok(metricsWithRf.alpha !== null && metricsWithRf.alpha > 0);
  assert.ok(metricsWithRf.rSquared !== null && metricsWithRf.rSquared > 0.95);
  assert.ok(metricsWithRf.trackingError !== null && metricsWithRf.trackingError > 0);
  assert.ok(metricsWithRf.informationRatio !== null);
  assert.ok(metricsWithRf.upCapture !== null && metricsWithRf.downCapture !== null);
  assert.ok(metricsWithRf.var95 !== null && metricsWithRf.cvar95 !== null);
  assert.ok(metricsWithRf.cvar95! >= metricsWithRf.var95!);
  assert.equal(metricsWithRf.benchmarkCurve.length, days);
  assert.equal(metricsWithRf.drawdownSeries.length, days);

  // Risk contribution should sum to ~100% and ASSET_A (higher beta/vol) > ASSET_B
  const rcA = metricsWithRf.riskContributionBySymbol.ASSET_A!;
  const rcB = metricsWithRf.riskContributionBySymbol.ASSET_B!;
  assert.ok(rcA > rcB, `Expected ASSET_A risk contrib (${rcA}) > ASSET_B (${rcB})`);
  assert.ok(Math.abs(rcA + rcB - 100) < 0.5);

  // 3. Fail-closed null handling for insufficient data & flat benchmark
  const emptyMetrics = computeRiaPortfolioMetrics({
    dates: ['2025-01-01'],
    portfolioEquityCurve: [100000],
    benchmarkCloses: [20000],
    benchmarkSymbol: 'SPY',
    riskFreeRateAnnualPct: 4.3,
    weightsBySymbol: { SPY: 100 },
    assetReturnsBySymbol: { SPY: [] },
  });
  assert.equal(emptyMetrics.cagr, null);
  assert.equal(emptyMetrics.sharpe, null);
  assert.equal(emptyMetrics.sortino, null);
  assert.equal(emptyMetrics.beta, null);
  assert.equal(emptyMetrics.alpha, null);

  const flatBench = computeRiaPortfolioMetrics({
    dates: ['2025-01-01', '2025-01-02', '2025-01-03', '2025-01-04', '2025-01-05', '2025-01-06'],
    portfolioEquityCurve: [100, 102, 98, 97, 99, 98], // unrecovered drawdown
    benchmarkCloses: [100, 100, 100, 100, 100, 100], // zero variance
    benchmarkSymbol: 'SPY',
    riskFreeRateAnnualPct: 4.3,
    weightsBySymbol: { A: 100 },
    assetReturnsBySymbol: { A: [0.02, -0.039, -0.01, 0.02, -0.01] },
  });
  assert.equal(flatBench.beta, null);
  assert.equal(flatBench.alpha, null);
  assert.equal(flatBench.recoveryDays, null);

  // 4. Risk-Free Rate sanity guard (flat 0% series & out-of-bounds rejection -> fallback)
  const flatNavSeries = Array.from({ length: 252 }, () => 1000);
  assert.equal(
    computeAnnualizedRateFromCloses(flatNavSeries, 'IN'),
    null,
    'Flat ₹1000 NAV series (e.g. LIQUIDBEES) must fail sanity guard and trigger REFERENCE_FALLBACK'
  );
  assert.equal(sanitizeRiskFreeRatePct(0, 'IN'), null);
  assert.equal(sanitizeRiskFreeRatePct(1.5, 'IN'), null); // below 3.0% IN bound
  assert.equal(sanitizeRiskFreeRatePct(15.0, 'IN'), null); // above 12.0% IN bound
  assert.equal(sanitizeRiskFreeRatePct(6.85, 'IN'), 6.85);

  assert.equal(sanitizeRiskFreeRatePct(0, 'US'), null);
  assert.equal(sanitizeRiskFreeRatePct(0.2, 'US'), null); // below 0.5% US bound
  assert.equal(sanitizeRiskFreeRatePct(12.0, 'US'), null); // above 10.0% US bound
  assert.equal(sanitizeRiskFreeRatePct(4.35, 'US'), 4.35);

  // Valid ~6.8% compounding Growth-NAV liquid ETF series passes sanity guard
  const compoundingSeries = Array.from({ length: 253 }, (_, i) =>
    1000 * Math.pow(1.068, i / 252)
  );
  const computedRf = computeAnnualizedRateFromCloses(compoundingSeries, 'IN');
  assert.ok(computedRf !== null && Math.abs(computedRf - 6.8) < 0.05);

  console.log('PASS: all RIA metrics & Rf sanity-guard tests passed.');
}

main();
