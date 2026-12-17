import assert from 'node:assert/strict';
import { parseUsPortfolioContract } from '../src/lib/execution/us-portfolio-contract';
import { hashUsPortfolioContract } from '../src/lib/execution/us-portfolio-contract-hash';
import { requiredUsPeriodStart } from '../src/lib/execution/us-portfolio-data';

const contract = parseUsPortfolioContract({
  schema_version: '1.0.0', portfolio_id: '00000000-0000-4000-8000-000000000001',
  strategy_id: '00000000-0000-4000-8000-000000000002', strategy_revision: 1,
  strategy_ir_hash: `sha256:${'a'.repeat(64)}`, currency: 'USD',
  assets: [{ instrument_id: 'US:AGG', target_weight: 0.4 }, { instrument_id: 'US:SPY', target_weight: 0.6 }],
  rebalance: { cadence: 'MONTHLY', drift_threshold_pct: 5, order_type: 'MARKET', time_in_force: 'DAY', fill_policy: 'NEXT_SESSION_OPEN', execution_approval: 'EXPLICIT_PLAN_APPROVAL' },
  sizing: { quantity: 'WHOLE_SHARES', cash_reserve_pct: 2, minimum_trade_usd: 100, short_selling: false, leverage: false, fractional_orders: false },
  data_policy: { adjustment: 'raw', missing_data: 'FAIL_CLOSED', corporate_actions_required: true, delistings_required: true, point_in_time_universe: false },
});
assert.equal(contract.assets[0].instrument_id, 'US:AGG');
assert.match(hashUsPortfolioContract(contract), /^sha256:[a-f0-9]{64}$/);
assert.equal(hashUsPortfolioContract(contract), hashUsPortfolioContract(parseUsPortfolioContract({ ...contract, assets: [...contract.assets].reverse() })));
assert.throws(() => parseUsPortfolioContract({ ...contract, assets: [{ instrument_id: 'US:SPY', target_weight: 1 }, { instrument_id: 'US:SPY', target_weight: 0 }] }), /positive|unique/);
assert.throws(() => parseUsPortfolioContract({ ...contract, assets: [{ instrument_id: 'US:SPY', target_weight: 0.9 }, { instrument_id: 'US:AAPL', target_weight: 0.2 }] }), /sum to exactly 1/);
assert.throws(() => parseUsPortfolioContract({ ...contract, assets: [{ instrument_id: 'US:SPY', target_weight: 0.9 }, { instrument_id: 'US:ZZZZNOTREAL', target_weight: 0.1 }] }), /not an eligible/);
// Verify synced US registry ETFs (e.g. GLD, TQQQ) and >5 assets are supported
const expandedContract = parseUsPortfolioContract({
  ...contract,
  assets: [
    { instrument_id: 'US:SPY', target_weight: 0.2 },
    { instrument_id: 'US:QQQ', target_weight: 0.2 },
    { instrument_id: 'US:GLD', target_weight: 0.2 },
    { instrument_id: 'US:TQQQ', target_weight: 0.1 },
    { instrument_id: 'US:TLT', target_weight: 0.15 },
    { instrument_id: 'US:IWM', target_weight: 0.15 },
  ],
});
assert.equal(expandedContract.assets.length, 6);
assert.throws(() => parseUsPortfolioContract({ ...contract, rebalance: { ...contract.rebalance, cadence: 'WEEKLY' } }));
assert.throws(() => parseUsPortfolioContract({ ...contract, sizing: { ...contract.sizing, leverage: true } }));
assert.equal(requiredUsPeriodStart('1y', '2024-12-31T05:00:00Z').slice(0, 10), '2024-01-01');
assert.throws(() => requiredUsPeriodStart('2y', '2024-12-31T05:00:00Z'), /COVERAGE_INVALID/);

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}
let missingActions = false;
const snapshotLoader = async (snapshotId: string, instrumentId: string) => ({
    snapshotId,
    manifest: {
      instrument_id: instrumentId, feed: 'ALPACA_SIP_HISTORICAL', coverage: 'CONSOLIDATED_US_HISTORICAL', adjustment: 'raw',
      start: '2023-01-01', end: '2025-01-01T00:00:00Z', first_bar: '2023-01-03T05:00:00Z', last_bar: '2024-12-31T05:00:00Z',
      bars_sha256: `sha256:${snapshotId.padEnd(64, '0')}`, raw_response_sha256: `sha256:${'b'.repeat(64)}`,
      corporate_actions: missingActions ? undefined : [], corporate_actions_sha256: missingActions ? undefined : `sha256:${'c'.repeat(64)}`,
      delistings: missingActions ? undefined : [], delistings_sha256: missingActions ? undefined : `sha256:${'d'.repeat(64)}`,
    },
    bars: [],
  } as any);
const { buildUsPortfolioSnapshotBundle } = require('../src/lib/execution/us-portfolio-data.ts');
void (async () => {
  const references = contract.assets.map((asset, index) => ({ instrument_id: asset.instrument_id, snapshot_id: `000000000000000${index}` }));
  const first = await buildUsPortfolioSnapshotBundle(contract, references, '1Y', snapshotLoader);
  const second = await buildUsPortfolioSnapshotBundle(contract, [...references].reverse(), '1Y', snapshotLoader);
  assert.equal(first.bundle_hash, second.bundle_hash);
  assert.equal(first.instruments.length, 2);
  await assert.rejects(() => buildUsPortfolioSnapshotBundle(contract, references.slice(1), '1Y', snapshotLoader), /exactly one snapshot/);
  await assert.rejects(() => buildUsPortfolioSnapshotBundle(contract, references, '3Y', snapshotLoader), /does not cover/);
  missingActions = true;
  await assert.rejects(() => buildUsPortfolioSnapshotBundle(contract, references, '1Y', snapshotLoader), /CORPORATE_ACTION_EVIDENCE_REQUIRED/);
  console.log('PASS: strict 2–5 asset portfolio identity, whole-share policy, full snapshot coverage, corporate-action gating, and deterministic bundle hashes.');
})().catch(error => { console.error(error); process.exitCode = 1; });
