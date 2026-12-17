import assert from 'node:assert/strict';
import { synthesizeRebalanceStrategy } from '../src/lib/rebalance-prompt-synthesizer';
import { indiaPortfolioFromLegacy, resolveLegacyPortfolioAliases } from '../src/lib/universe/portfolio-strategy';
import { runIndiaPortfolioBacktest } from '../src/lib/universe/portfolio-backtest';
import { deployIndiaPortfolioProposal } from '../src/lib/universe/portfolio-client';
import { offlinePortfolioRelease } from './fixtures/india-portfolio-release';
import { prepareResearchRelease } from '../src/lib/universe/research-release';

void (async () => {
// Test error cases first
assert.throws(() => synthesizeRebalanceStrategy('Rebalance my portfolio'), /PORTFOLIO_ASSETS_REQUIRED/);
assert.throws(() => synthesizeRebalanceStrategy('Rebalance NIFTYBEES and GOLDBEES monthly'), /PORTFOLIO_WEIGHTS_REQUIRED/);
assert.throws(() => synthesizeRebalanceStrategy('Rebalance 60% NIFTYBEES and 40% GOLDBEES weekly'), /PORTFOLIO_CADENCE_UNSUPPORTED/);

// Test valid case continues to work
const base = synthesizeRebalanceStrategy('Rebalance 60% NIFTYBEES and 40% GOLDBEES monthly with 5% drift threshold');
assert.deepEqual(base.portfolio_assets.map(asset => [asset.sym, asset.weightPct]), [['NIFTYBEES', 60], ['GOLDBEES', 40]]);
assert.equal(base.rebalance_policy.cash_reserve_weight, '0');
assert.equal(base.trend_shield_enabled, false);
assert.equal(base.rebalance_cadence, 'MONTHLY');
assert.equal(base.drift_tolerance_pct, 5);

const withReserve = synthesizeRebalanceStrategy('Rebalance 58% NIFTYBEES and 40% GOLDBEES monthly with 5% drift threshold and 2% cash reserve');
assert.equal(withReserve.rebalance_policy.cash_reserve_weight, '0.02');
assert.deepEqual(withReserve.portfolio_assets.map(asset => asset.weightPct), [58, 40]);
const alternate = synthesizeRebalanceStrategy('Rebalance 58% NIFTYBEES and 40% GOLDBEES monthly with 5% drift threshold and cash reserve of 2%');
assert.equal(alternate.rebalance_policy.cash_reserve_weight, '0.02');
assert.throws(() => synthesizeRebalanceStrategy('Rebalance 60% NIFTYBEES and 40% GOLDBEES monthly with 5% drift threshold and 2% cash reserve'), /PORTFOLIO_WEIGHT_SUM_INVALID/);

const fixture = offlinePortfolioRelease();
const prepared = prepareResearchRelease(fixture.release, '2025-12-30', '2025-12-31', '2025-12-29');
assert.throws(() => resolveLegacyPortfolioAliases(base, fixture.release.listings), /INSTRUMENT_NOT_IN_RELEASE: NSE:NIFTYBEES/);
const strategy = indiaPortfolioFromLegacy(resolveLegacyPortfolioAliases({ ...base, portfolio_assets: base.portfolio_assets.map((asset, index) => ({ ...asset, sym: fixture.release.listings[index].tradingsymbol })) }, fixture.release.listings), { strategy_id: crypto.randomUUID(), strategy_revision: 1 });
const result = runIndiaPortfolioBacktest({ strategy, prepared, initialCapital: '10000', startedAt: '2026-01-01T00:00:00Z' });
assert.equal(result.hypothetical_backtest, true);
assert.equal(result.fills.length, 2);
assert.ok(result.equity_curve.length >= 2);
assert.ok(result.metrics.annualized_volatility_pct >= 0);
assert.ok(result.proposals.length > 0);

let captured: any;
const originalFetch = globalThis.fetch;
const originalKiteKey = process.env.ZERODHA_PUBLISHER_API_KEY;
try {
  process.env.ZERODHA_PUBLISHER_API_KEY = originalKiteKey || 'test-kite-publisher-key';
  globalThis.fetch = async (url: any, init: any) => {
    captured = { url: String(url), body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ success: true, plan: captured.body, plan_hash: 'sha256:test', handoff: { handoff_id: 'single-use-handoff' } }), { status: 201 });
  };
  const proposal = result.proposals.at(-1)!.proposal;
  const deployed = await deployIndiaPortfolioProposal({ proposal, listings: fixture.release.listings, confirmed: true });
  assert.equal(deployed.handoff.handoff_id, 'single-use-handoff');
  assert.equal(captured.url, '/api/portfolio/baskets/handoff');
  assert.equal(captured.body.items.length, 2);
  for (const item of captured.body.items) {
    assert.ok(Number.isSafeInteger(item.quantity) && item.quantity > 0);
    assert.ok(Number.isFinite(item.price) && item.price > 0);
    assert.equal(item.order_type, 'LIMIT');
    assert.equal(item.product, 'CNC');
  }

  // Also test native 1-click Zerodha Kite deep link generation
  const { generateKiteBasketUrl } = await import('../src/lib/broker-deep-links');
  const kiteUrl = generateKiteBasketUrl(captured.body.items.map((i: any) => ({
    symbol: i.symbol,
    transaction_type: i.transaction_type,
    quantity: i.quantity,
    price: i.price,
    order_type: 'LIMIT',
    product: 'CNC',
  })));
  assert.ok(kiteUrl.startsWith('https://kite.zerodha.com/connect/basket?api_key='));
  assert.ok(kiteUrl.includes(encodeURIComponent('CNC')));
} finally {
  globalThis.fetch = originalFetch;
  if (originalKiteKey === undefined) delete process.env.ZERODHA_PUBLISHER_API_KEY;
  else process.env.ZERODHA_PUBLISHER_API_KEY = originalKiteKey;
}
console.log('PASS: rebalance prompt -> canonical IR -> real backtest/tearsheet -> proposal-based Kite handoff');
})().catch(error => { console.error(error); process.exitCode = 1; });
