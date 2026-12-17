import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { preflightStrategy } from '../src/lib/execution/preflight';
import { executionManifest } from '../src/lib/execution/manifest';

const strategy = preflightStrategy({
  meta: { name: 'RELIANCE manifest fixture', version: '1.0.0', archetype: 'CUSTOM' },
  market: { exchange: 'NSE', asset_class: 'EQUITY', symbols: ['RELIANCE'] },
  timeframe: { candle_interval: '5m', entry_window: { start_time: '09:15', end_time: '15:00' }, mandatory_square_off: '15:15' },
  entry_conditions: [{ logic: 'AND', conditions: [{ indicator: 'PRICE', operator: 'GREATER_THAN', compare_to: 0 }] }],
  execution_legs: [{ leg_id: 'L1', instrument_type: 'EQUITY', action: 'BUY', order_type: 'MARKET' }],
  risk_management: {
    target_profit: { mode: 'PERCENTAGE', value: 2 },
    stop_loss: { mode: 'PERCENTAGE', value: 1 },
    position_sizing: 'FIXED_QTY', position_size_value: 10,
  },
});
assert.equal(strategy.ok, true);
if (!strategy.ok) throw new Error('Valid fixture rejected');
const manifest = executionManifest(strategy.strategyIR);
if (process.env.MANIFEST_DEBUG) console.log(JSON.stringify(manifest, null, 2));
assert.match(manifest.ir_hash, /^sha256:[0-9a-f]{64}$/);
assert.deepEqual(manifest, executionManifest(strategy.strategyIR));
const python = spawnSync('python', ['-c', `
import json,sys
sys.path.insert(0, 'services/backtest-runner')
from execution_contract import build_execution_manifest, assert_execution_manifest
manifest = json.loads(sys.argv[1])
validated = assert_execution_manifest(manifest)
assert build_execution_manifest(validated) == manifest
print(manifest['ir_hash'])
`, JSON.stringify(manifest)], { encoding: 'utf8' });
assert.equal(python.status, 0, `${python.stdout}\n${python.stderr}`);
assert.equal(python.stdout.trim(), manifest.ir_hash);

const unicodeIR = structuredClone(strategy.strategyIR);
unicodeIR.entry_conditions[0].conditions[0].params = { a: 1, A: 2, '\uE000': 3, '\uFFFD': 4, '😀': 5 };
const unicodeManifest = executionManifest(unicodeIR);
const unicodePython = spawnSync('python', ['-c', `
import json,sys
sys.path.insert(0, 'services/backtest-runner')
from execution_contract import assert_execution_manifest
assert_execution_manifest(json.loads(sys.argv[1]))
print('verified')
`, JSON.stringify(unicodeManifest)], { encoding: 'utf8' });
assert.equal(unicodePython.status, 0, unicodePython.stderr);
assert.equal(unicodePython.stdout.trim(), 'verified');
const lifecycle = structuredClone(strategy.strategyIR) as any;
lifecycle.re_entry_rules = { opaque: true };
assert.equal(executionManifest(lifecycle).strategy_ir.re_entry_rules.opaque, true);
assert.notEqual(executionManifest(lifecycle).ir_hash, executionManifest(strategy.strategyIR).ir_hash);
for (const value of [1e-7, 1e-6, 1e20, 1e21, 0, -0, 0.1, 10000000]) {
  const numeric = structuredClone(strategy.strategyIR);
  numeric.entry_conditions[0].conditions[0].compare_to = value;
  const numericManifest = executionManifest(numeric);
  const check = spawnSync('python', ['-c', `import json,sys
sys.path.insert(0, 'services/backtest-runner')
from execution_contract import assert_execution_manifest
assert_execution_manifest(json.loads(sys.argv[1]))`, JSON.stringify(numericManifest)], { encoding: 'utf8' });
  assert.equal(check.status, 0, `numeric ${value}: ${check.stderr}`);
}
console.log(`PASS: TypeScript/Python execution manifest is deterministic and bound (${manifest.ir_hash}).`);
