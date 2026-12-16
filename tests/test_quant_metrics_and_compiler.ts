import assert from 'node:assert/strict';
import { computeExtendedQuantMetrics } from '../src/lib/execution/quant-metrics';
import { getMarketSessionInfo } from '../src/lib/market-hours';
import { normalizeToMasterSchema } from '../src/lib/strategyCompiler';

// 1. Test computeExtendedQuantMetrics on a realistic 30-day equity + benchmark series
{
  const equityCurve: Array<{ date: string; equity: number; benchmark: number }> = [];
  let eq = 100000;
  let bench = 100000;
  const dailyRets = [
    0.012, -0.008, 0.015, 0.006, -0.014, 0.021, -0.005, 0.009, 0.011, -0.019,
    0.007, 0.016, -0.004, 0.013, -0.011, 0.018, 0.004, -0.007, 0.014, -0.012,
    0.019, -0.006, 0.008, 0.011, -0.009, 0.015, 0.005, -0.003, 0.010, 0.007,
  ];
  const benchRets = dailyRets.map((r, i) => (i % 3 === 0 ? r * 0.5 : r * 0.7));

  const start = new Date('2026-01-05T00:00:00Z');
  for (let i = 0; i <= dailyRets.length; i++) {
    const d = new Date(start.getTime() + i * 86400_000).toISOString().slice(0, 10);
    if (i > 0) {
      eq *= 1 + dailyRets[i - 1];
      bench *= 1 + benchRets[i - 1];
    }
    equityCurve.push({ date: d, equity: Number(eq.toFixed(2)), benchmark: Number(bench.toFixed(2)) });
  }

  const trades = [
    { pnl: 1800, pnlPct: 4.5, returnPct: 4.5, fees: 0.42, entryDate: '2026-01-05', exitDate: '2026-01-12', holdingBars: 5, holdingDays: 7 },
    { pnl: -900, pnlPct: -2.2, returnPct: -2.2, fees: 0.35, entryDate: '2026-01-14', exitDate: '2026-01-19', holdingBars: 4, holdingDays: 5 },
    { pnl: 2400, pnlPct: 6.0, returnPct: 6.0, fees: 0.48, entryDate: '2026-01-21', exitDate: '2026-01-30', holdingBars: 7, holdingDays: 9 },
  ];

  const bundle = computeExtendedQuantMetrics({
    equityCurve,
    trades,
    initialCapital: 100000,
    cagrPct: 24.5,
    maxDrawdownPct: -2.5,
    barsPerYear: 252,
    totalBars: equityCurve.length,
    barsInPosition: 16,
  });

  const q = bundle.quantstats_metrics;
  const inv = bundle.investor_metrics;

  assert.ok(q.sortino_ratio !== null && q.sortino_ratio > 0, 'Sortino should be positive');
  assert.equal(q.calmar_ratio, 9.8);
  assert.ok(q.omega_ratio !== null && q.omega_ratio > 1, 'Omega should be > 1');
  assert.ok(q.tail_ratio !== null && q.tail_ratio > 0, 'Tail ratio should be populated');
  assert.ok(q.gain_pain_ratio !== null && q.gain_pain_ratio > 1, 'Gain/Pain should be > 1');
  assert.ok(q.var_95 !== null && q.var_95 < 0, 'VaR 95% should be negative');
  assert.ok(q.cvar_95 !== null && q.cvar_95 <= q.var_95!, 'CVaR 95% should be <= VaR 95%');
  assert.equal(q.max_dd_duration_trades, 1);
  assert.equal(q.avg_trade_return_pct, 2.77);
  assert.ok(q.skew !== null && Number.isFinite(q.skew), 'Skewness should be populated');
  assert.ok(q.kurtosis !== null && Number.isFinite(q.kurtosis), 'Kurtosis should be populated');

  assert.ok(inv.expectancy_usd !== null && inv.expectancy_usd > 0);
  assert.ok(inv.payoff_ratio !== null && inv.payoff_ratio > 2);
  assert.ok(inv.exposure_pct !== null && inv.exposure_pct > 45);
  assert.equal(inv.avg_holding_days, 7);
  assert.ok(inv.benchmark_beta !== null && inv.benchmark_beta > 0);
  assert.ok(inv.benchmark_alpha_pct !== null);
  assert.ok(inv.ulcer_index !== null && inv.ulcer_index >= 0);
  assert.equal(inv.total_fees_paid, 1.25);

  // Small-sample fail-closed test (< 20 returns -> var_95, cvar_95, tail_ratio must be null)
  const smallBundle = computeExtendedQuantMetrics({
    equityCurve: equityCurve.slice(0, 6),
    trades: trades.slice(0, 1),
    initialCapital: 100000,
    cagrPct: 10,
    maxDrawdownPct: -1,
  });
  assert.equal(smallBundle.quantstats_metrics.var_95, null);
  assert.equal(smallBundle.quantstats_metrics.cvar_95, null);
  assert.equal(smallBundle.quantstats_metrics.tail_ratio, null);
  assert.equal(smallBundle.quantstats_metrics.skew, null);
  assert.equal(smallBundle.quantstats_metrics.kurtosis, null);
}

// 2. Test 23/5 US Market Hours in getMarketSessionInfo
{
  // Sunday 21:30 ET -> Open (OVERNIGHT 23/5)
  const sunOvernight = getMarketSessionInfo('NVDA', new Date('2026-12-06T21:30:00-05:00'));
  assert.equal(sunOvernight.isOpen, true);
  assert.equal(sunOvernight.reason, 'OVERNIGHT');

  // Monday 20:30 ET -> Closed (MAINTENANCE_PAUSE 20:00-21:00 ET)
  const monMaint = getMarketSessionInfo('NVDA', new Date('2026-12-07T20:30:00-05:00'));
  assert.equal(monMaint.isOpen, false);
  assert.equal(monMaint.reason, 'MAINTENANCE_PAUSE');

  // Monday 11:00 ET -> Open (Core)
  const monCore = getMarketSessionInfo('NVDA', new Date('2026-12-07T11:00:00-05:00'));
  assert.equal(monCore.isOpen, true);
  assert.equal(monCore.reason, 'OPEN');

  // Saturday 12:00 ET -> Closed (WEEKEND)
  const sat = getMarketSessionInfo('NVDA', new Date('2026-12-12T12:00:00-05:00'));
  assert.equal(sat.isOpen, false);
  assert.equal(sat.reason, 'WEEKEND');
}

// 3. Test strategyCompiler leg deduplication, multi-symbol preservation, and SPY regime filter
{
  const normalized = normalizeToMasterSchema(
    {
      meta: { name: 'NVDA & MSFT Daily EMA-RSI Positional', archetype: 'CUSTOM' },
      market: { exchange: 'NASDAQ', asset_class: 'EQUITY', symbols: ['NVDA', 'MSFT'] },
      timeframe: { candle_interval: '1d', mandatory_square_off: null },
      entry_conditions: [
        {
          logic: 'AND',
          direction: 'LONG',
          conditions: [
            { indicator: 'EMA', params: { period: 20 }, field: 'value', operator: 'CROSSES_ABOVE', compare_to: { indicator: 'EMA', params: { period: 50 }, field: 'value' } },
            { indicator: 'RSI', params: { period: 14 }, field: 'value', operator: 'LESS_THAN', compare_to: 70 },
          ],
        },
      ],
      execution_legs: [
        { leg_id: 'L1', instrument_type: 'EQUITY', action: 'BUY', order_type: 'MARKET', lot_multiplier: 1, margin_sequence_priority: 1 },
        { leg_id: 'L2', instrument_type: 'EQUITY', action: 'BUY', order_type: 'MARKET', lot_multiplier: 1, margin_sequence_priority: 1 },
      ],
      risk_management: {
        stop_loss: { mode: 'PERCENTAGE', value: 4 },
        target_profit: { mode: 'PERCENTAGE', value: 10 },
        position_sizing: 'RISK_PERCENTAGE',
        position_size_value: 15,
      },
    },
    {
      rawPrompt: 'Trade NVDA and MSFT on daily bars. Enter long when 20 EMA crosses above 50 EMA and 14 RSI < 70. Cap allocation at 15% per stock, 4% SL, 10% TP, close all positions if SPY closes below its 200-day SMA.',
      asset: 'NVDA',
      indicators: ['EMA', 'RSI', 'SMA'],
      timeframe: '1d',
      strategyType: 'crossover',
      direction: 'BUY',
      isSwing: true,
      isOptions: false,
      isFutures: false,
      isCommodity: false,
      isCrypto: false,
    } as any,
  );

  assert.equal(normalized.execution_legs.length, 1, 'Duplicate BUY EQUITY legs must deduplicate to 1');
  assert.deepEqual(normalized.market.symbols, ['NVDA', 'MSFT'], 'Both NVDA and MSFT must be preserved');
  assert.equal(normalized.regime_filters.length, 1, 'SPY 200-SMA regime filter must be extracted');
  assert.equal(normalized.regime_filters[0].conditions[0].symbol, 'SPY');
}

console.log('PASS: quant-metrics, 23/5 market hours, leg deduplication, multi-symbol, and SPY regime compiler checks.');
