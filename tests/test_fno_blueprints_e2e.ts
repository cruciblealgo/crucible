import assert from 'node:assert/strict';
import {
  US_DERIVATIVES_BLUEPRINTS,
  INDIA_DERIVATIVES_BLUEPRINTS,
  type DerivativesBlueprintItem,
} from '../src/lib/derivatives-blueprint-catalog';
import { getUnsetFieldsFromStrategy } from '../src/lib/compliance/requiredFields';
import { fetchYahooDailyCandles } from '../src/lib/execution/daily-equity-backtest';
import { runOptionsBacktest } from '../src/lib/options/options-backtester';
import { runOhlcvStrategyBacktest } from '../src/lib/execution/ohlcv-strategy-backtest';

async function stressTestTemplate(bp: DerivativesBlueprintItem, expectedRegion: 'US' | 'INDIA') {
  const ir = bp.resolved_strategy as Record<string, any>;
  const symbol = String(ir?.market?.symbols?.[0] || '').toUpperCase();
  const exchange = String(ir?.market?.exchange || '').toUpperCase();
  const assetClass = String(ir?.market?.asset_class || '').toUpperCase();

  // 1. Segregation & Scope assertions
  assert.notEqual(bp.structure, 'CALENDAR', `${bp.strategy_id}: CALENDAR must be excluded`);
  assert.ok(!/\b(MCX|CRUDE|GOLD|SILVER|BTC|ETH|SOL|CRYPTO)\b/i.test(JSON.stringify(bp)), `${bp.strategy_id}: MCX/Crypto must be excluded`);

  if (expectedRegion === 'US') {
    assert.equal(bp.market, 'us_equities', `${bp.strategy_id}: expected us_equities`);
    assert.ok(['US_OPTIONS', 'CME', 'CBOT', 'NYMEX'].includes(exchange), `${bp.strategy_id}: unexpected US exchange ${exchange}`);
    assert.ok(!['NIFTY', 'BANKNIFTY', 'SENSEX', 'FINNIFTY'].includes(symbol), `${bp.strategy_id}: India symbol leaked into US`);
  } else {
    assert.equal(bp.market, 'india_equity_fo', `${bp.strategy_id}: expected india_equity_fo`);
    assert.ok(['NFO', 'BFO'].includes(exchange), `${bp.strategy_id}: unexpected India exchange ${exchange}`);
    assert.ok(!['SPX', 'SPY', 'QQQ', 'MES', 'MNQ'].includes(symbol), `${bp.strategy_id}: US symbol leaked into India`);
  }

  // 2. Required-field gate (ensures Run Backtest button is NOT disabled)
  const unset = getUnsetFieldsFromStrategy(ir);
  assert.deepEqual(unset, [], `${bp.strategy_id}: has unset required fields: ${unset.join(', ')}`);

  // 3. Real end-to-end backtest execution
  if (assetClass === 'OPTIONS') {
    const endDate = new Date().toISOString().slice(0, 10);
    const startDate = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
    const exchHint = expectedRegion === 'US' ? 'NASDAQ' : 'NSE';
    const candles = await fetchYahooDailyCandles(symbol, exchHint, '1y', '1d');
    assert.ok(candles.length >= 60, `${bp.strategy_id} (${symbol}): expected >=60 Yahoo spot candles, got ${candles.length}`);
    const spotSeries = candles
      .filter((c) => c.date >= startDate && c.date <= endDate)
      .map((c) => ({ date: c.date, close: c.close }));
    assert.ok(spotSeries.length >= 40, `${bp.strategy_id} (${symbol}): insufficient filtered spotSeries (${spotSeries.length})`);

    const res = await runOptionsBacktest({
      underlying: symbol,
      market: expectedRegion,
      structure: String(ir.meta.structure).toUpperCase() as any,
      dteMode: String(ir.market.dte_mode || 'WEEKLY').toUpperCase() as any,
      startDate,
      endDate,
      timeframe: '15Min',
      initialCapital: expectedRegion === 'US' ? 25000 : 500000,
      lots: Number(ir.execution?.legs?.[0]?.lots || 1),
      combinedTargetProfitPct: ir.risk?.combined_target_profit_pct,
      combinedStopLossPct: ir.risk?.combined_stop_loss_pct,
      maxNetDelta: ir.risk?.max_net_delta,
      allowModelledFallback: true,
      spotSeries,
    });

    assert.equal(res.ok, true, `${bp.strategy_id}: options backtest failed: ${(res as any).error || (res as any).error_code}`);
    if (!res.ok) return;
    assert.ok(res.trades.length > 0, `${bp.strategy_id}: 0 trades produced`);
    assert.ok(res.equityCurve.length > 0, `${bp.strategy_id}: empty equityCurve`);
    assert.ok(Number.isFinite(res.metrics.cagrPct), `${bp.strategy_id}: non-finite cagrPct`);
    assert.ok(Number.isFinite(res.metrics.sharpeRatio), `${bp.strategy_id}: non-finite sharpeRatio`);
    assert.ok(Number.isFinite(res.metrics.maxDrawdownPct), `${bp.strategy_id}: non-finite maxDrawdownPct`);
    assert.ok(res.metrics.totalStatutoryFees > 0, `${bp.strategy_id}: statutory fees must be > 0`);

    console.log(
      `PASS [OPTIONS ${expectedRegion}] ${bp.strategy_id} (${symbol} ${ir.market.dte_mode}) -> trades=${res.trades.length}, ret=${res.metrics.totalReturnPct.toFixed(2)}%, cagr=${res.metrics.cagrPct.toFixed(2)}%, sharpe=${res.metrics.sharpeRatio.toFixed(2)}, dd=${res.metrics.maxDrawdownPct.toFixed(2)}%, fees=${res.metrics.totalStatutoryFees.toFixed(2)} ${res.currency}`
    );
  } else if (assetClass === 'FUTURES') {
    const res: any = await runOhlcvStrategyBacktest({
      strategyIR: ir,
      period: '1Y',
    });
    assert.equal(res.success, true, `${bp.strategy_id}: futures backtest failed: ${res.error || 'unknown error'}`);
    const data = res.data;
    assert.ok(data && Array.isArray(data.equityCurve) && data.equityCurve.length > 10, `${bp.strategy_id}: insufficient equityCurve`);
    assert.ok(Array.isArray(data.trades) && data.trades.length > 0, `${bp.strategy_id}: 0 futures trades produced`);
    assert.ok(Number.isFinite(data.metrics.totalReturn), `${bp.strategy_id}: non-finite totalReturn`);
    assert.ok(Number.isFinite(data.metrics.sharpeRatio), `${bp.strategy_id}: non-finite sharpeRatio`);
    assert.ok(Number.isFinite(data.metrics.maxDrawdown), `${bp.strategy_id}: non-finite maxDrawdown`);

    console.log(
      `PASS [FUTURES ${expectedRegion}] ${bp.strategy_id} (${symbol} @ ${exchange}) -> trades=${data.trades.length}, ret=${Number(data.metrics.totalReturn).toFixed(2)}%, sharpe=${Number(data.metrics.sharpeRatio).toFixed(2)}, dd=${Number(data.metrics.maxDrawdown).toFixed(2)}%`
    );
  } else {
    assert.fail(`${bp.strategy_id}: unexpected asset_class ${assetClass}`);
  }
}

async function main() {
  assert.equal(US_DERIVATIVES_BLUEPRINTS.length, 8, 'Expected 8 US F&O templates');
  assert.equal(INDIA_DERIVATIVES_BLUEPRINTS.length, 8, 'Expected 8 India F&O templates');

  console.log('--- Stress-testing US Options & Futures Blueprints (8) ---');
  for (const bp of US_DERIVATIVES_BLUEPRINTS) {
    await stressTestTemplate(bp, 'US');
  }

  console.log('--- Stress-testing India Options & Futures Blueprints (8) ---');
  for (const bp of INDIA_DERIVATIVES_BLUEPRINTS) {
    await stressTestTemplate(bp, 'INDIA');
  }

  console.log('\nPASS: All 16 market-segregated US & India Options & Futures blueprints verified end-to-end.');
}

main().catch((err) => {
  console.error('F&O BLUEPRINT STRESS TEST FAILED:', err);
  process.exit(1);
});
