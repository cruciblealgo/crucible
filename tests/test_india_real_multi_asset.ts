import { prepareResearchRelease } from '../src/lib/universe/research-release';
import { runIndiaPortfolioBacktest } from '../src/lib/universe/portfolio-backtest';
import { indiaPortfolioFromLegacy } from '../src/lib/universe/portfolio-strategy';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

function testRealMultiAssetRelease() {
  const releasePath = path.resolve('data/india-research-evidence/india-top5-2025-12-29-2026-01-05/release.json');
  if (!existsSync(releasePath)) {
    console.log('SKIP: Top-5 release not present on disk');
    return;
  }
  const release = JSON.parse(readFileSync(releasePath, 'utf8'));
  const prepared = prepareResearchRelease(release, '2025-12-30', '2026-01-05', '2025-12-29');

  assert.equal(prepared.coverage.complete, true, 'Coverage must be complete for release window');
  assert.equal(prepared.coverage.issues.length, 0, 'No coverage issues allowed');

  const relListing = prepared.release.listings.find(l => l.tradingsymbol === 'RELIANCE')!;
  const tcsListing = prepared.release.listings.find(l => l.tradingsymbol === 'TCS')!;

  const strategy = indiaPortfolioFromLegacy({
    portfolio_assets: [
      { sym: 'RELIANCE', weight: 0.5, listing_id: relListing.listing_id },
      { sym: 'TCS', weight: 0.5, listing_id: tcsListing.listing_id },
    ],
    rebalance_frequency: 'MONTHLY',
    drift_threshold: 0.05,
    trend_shield_enabled: false,
  }, {
    strategy_id: '11111111-1111-4111-8111-111111111111',
    strategy_revision: 1,
    portfolio_id: '22222222-2222-4222-8222-222222222222',
  });

  const result = runIndiaPortfolioBacktest({
    strategy,
    prepared,
    initialCapital: '100000',
    startedAt: new Date().toISOString(),
  });

  assert.equal(result.success, true);
  assert.equal(result.fills.length, 2);
  assert.ok(result.metrics.total_return_pct > 0);
  console.log('PASS: real top-5 Indian equity research release backtest execution');
}

testRealMultiAssetRelease();
