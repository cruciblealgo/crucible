import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canonicalRevisionIR, revisionExecutionFields, revisionFromSaveResponse } from '../src/lib/execution/client-revision';
import { preflightStrategy } from '../src/lib/execution/preflight';

const strategy = {
  meta: { name: 'Studio client revision', version: '1.0.0' },
  market: { exchange: 'NSE', asset_class: 'EQUITY', symbols: ['RELIANCE'] },
  timeframe: { candle_interval: '5m' },
  entry_conditions: [{ logic: 'AND', conditions: [{ indicator: 'PRICE', operator: 'GREATER_THAN', compare_to: 0 }] }],
  execution_legs: [{ leg_id: 'L1', instrument_type: 'EQUITY', action: 'BUY' }],
  risk_management: { target_profit: { mode: 'PERCENTAGE', value: 2 }, stop_loss: { mode: 'PERCENTAGE', value: 1 } },
};
const decorated = {
  ...strategy,
  strategyName: 'Display only', strategy_name: 'Display only', symbol: 'RELIANCE', asset: 'RELIANCE', timeframeDisplay: '5m',
  pythonCode: 'never executable', python_code: 'never executable', generatedCode: 'never executable',
  metrics: { fabricated: true }, trades: [], equityCurve: [], drawdownCurve: [],
  strategy_id: 'blueprint-or-legacy-id', strategy_revision: 7, ir_hash: 'untrusted',
};
const ir = canonicalRevisionIR(decorated);
for (const forbidden of ['pythonCode', 'python_code', 'generatedCode', 'metrics', 'trades', 'strategy_id', 'strategy_revision', 'strategyName', 'symbol', 'asset', 'timeframeDisplay']) {
  assert.ok(!(forbidden in ir), `${forbidden} must not enter the canonical revision payload`);
}
assert.ok(preflightStrategy(ir, 'BACKTEST').ok);
assert.ok(!preflightStrategy(decorated, 'BACKTEST').ok, 'decorated legacy payload must not bypass the execution gate');

const revision = revisionFromSaveResponse({ success: true, strategy_id: '00000000-0000-0000-0000-000000000001', strategy_revision: 3, ir_hash: 'sha256:reviewed' });
assert.deepEqual(revisionExecutionFields(revision), { strategy_id: revision.strategy_id, strategy_revision: 3 });
assert.deepEqual(revisionExecutionFields(null), {});
assert.throws(() => revisionFromSaveResponse({ success: true, strategy_id: '00000000-0000-0000-0000-000000000001' }), /canonical strategy revision/);

const builder = fs.readFileSync('src/app/(dashboard)/builder/page.tsx', 'utf8');
assert.ok(builder.includes('canonicalRevisionIR(strategyConfig)'));
assert.ok(builder.includes('...revisionExecutionFields(canonicalRevision)'));
assert.ok(builder.includes('canonicalRevision={canonicalRevision}'));
assert.ok(builder.includes('if (parsed.canonicalRevision) setCanonicalRevision(parsed.canonicalRevision)'));
const broker = fs.readFileSync('src/components/deploy/DeployBrokerModal.tsx', 'utf8');
assert.ok(!broker.includes('pythonCode:'));
assert.ok(!broker.includes('python_code:'));
assert.ok(broker.includes('...revisionExecutionFields(canonicalRevision || null)'));
console.log('PASS: Studio saves canonical IR only, validates returned revision identity, and propagates it through paper deployment forms.');
