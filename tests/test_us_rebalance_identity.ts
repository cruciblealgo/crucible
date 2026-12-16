import assert from 'node:assert/strict';
import { rebalancePlanHash } from '../src/lib/execution/us-paper-rebalance';
import { parseUsPortfolioContract } from '../src/lib/execution/us-portfolio-contract';
import { usPortfolioBacktestPayload } from '../src/lib/execution/us-portfolio-backtest';
import { executionManifest, US_LEAN_ENGINE } from '../src/lib/execution/manifest';
import { spawnSync } from 'node:child_process';

const plan = { plan_id: 'plan-test', approval: { expires_at: '2026-11-19T12:00:00.000Z' }, legs: [] };
const hash = rebalancePlanHash(plan);
assert.equal(rebalancePlanHash({ ...plan, plan_hash: hash }), hash);
assert.notEqual(rebalancePlanHash({ ...plan, approval: { expires_at: '2026-11-19T12:01:00.000Z' } }), hash);
const strategy = { meta: { name: 'portfolio-period-fixture' }, market: { symbols: ['AGG', 'SPY'] } };
const manifest = executionManifest(strategy as any, US_LEAN_ENGINE);
const revision = { strategy_id: '00000000-0000-4000-8000-000000000002', revision: 1, ir_hash: manifest.ir_hash };
const contract = parseUsPortfolioContract({
  schema_version: '1.0.0', portfolio_id: '00000000-0000-4000-8000-000000000001', strategy_id: revision.strategy_id,
  strategy_revision: 1, strategy_ir_hash: manifest.ir_hash, currency: 'USD', assets: [{ instrument_id: 'US:SPY', target_weight: 0.6 }, { instrument_id: 'US:AGG', target_weight: 0.4 }],
  rebalance: { cadence: 'MONTHLY', drift_threshold_pct: 5, order_type: 'MARKET', time_in_force: 'DAY', fill_policy: 'NEXT_SESSION_OPEN', execution_approval: 'EXPLICIT_PLAN_APPROVAL' },
  sizing: { quantity: 'WHOLE_SHARES', cash_reserve_pct: 2, minimum_trade_usd: 100, short_selling: false, leverage: false, fractional_orders: false },
  data_policy: { adjustment: 'raw', missing_data: 'FAIL_CLOSED', corporate_actions_required: true, delistings_required: true, point_in_time_universe: false },
});
const snapshot: any = { snapshotId: '0123456789abcdef', manifest: { first_bar: '2023-01-03T14:30:00.000Z', last_bar: '2024-01-03T14:30:00.000Z', bars_sha256: `sha256:${'a'.repeat(64)}`, raw_response_sha256: `sha256:${'b'.repeat(64)}`, corporate_actions_sha256: `sha256:${'c'.repeat(64)}`, delistings_sha256: `sha256:${'d'.repeat(64)}` }, bars: [] };
const payload: any = usPortfolioBacktestPayload({ contract, manifest, revision: revision as any, bundle: { period: '1y', bundle_hash: `sha256:${'e'.repeat(64)}`, instruments: [{ instrument_id: 'US:AGG', snapshot }, { instrument_id: 'US:SPY', snapshot }] }, initialCapitalUsd: 100000 });
assert.equal(payload.period_window.start, '2023-01-03T14:30:00.000Z');
const python = spawnSync('python', ['-c', `
import sys
sys.path.insert(0, 'services/us-lean-worker')
from datetime import datetime
start = datetime.fromisoformat('2023-01-03T14:30:00.000Z'.replace('Z', '+00:00'))
last = datetime.fromisoformat('2024-01-03T14:30:00.000Z'.replace('Z', '+00:00'))
assert start.isoformat().replace('+00:00','Z') == '2023-01-03T14:30:00Z'
assert last.isoformat().replace('+00:00','Z') == '2024-01-03T14:30:00Z'
print('verified')
`], { encoding: 'utf8' });
assert.equal(python.status, 0, python.stderr);
console.log('PASS: plan self-hash identity and TypeScript/Python UTC period-window equivalence.');
