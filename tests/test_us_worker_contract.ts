import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { StrategyMasterSchema } from '../src/schemas/masterSchema';
import { executionManifest, US_LEAN_ENGINE } from '../src/lib/execution/manifest';
import { createSnapshotManifest } from '../src/lib/market-data/snapshot';

const raw = structuredClone(require('../pilot/us_lean/ir_fixture.json'));
delete raw.execution;
delete raw.risk_management.breakeven_lock_threshold_pct;
raw.market = { ...raw.market, symbols: ['NVDA'], exchange: 'NASDAQ' };
const strategy = StrategyMasterSchema.parse(raw);
const manifest = executionManifest(strategy, US_LEAN_ENGINE);
const bars = [
  { timestamp: '2024-01-02T14:30:00Z', open: 100, high: 103, low: 99, close: 102, volume: 1000, tradeCount: 10, vwap: 101 },
  { timestamp: '2024-01-03T14:30:00Z', open: 102, high: 104, low: 101, close: 103, volume: 1100, tradeCount: 11, vwap: 102 },
];
const snapshotManifest = createSnapshotManifest({
  instrumentId: 'US:NVDA', listingVenue: 'NASDAQ', feed: 'ALPACA_SIP_HISTORICAL',
  timeframe: '1Day', start: '2024-01-01', end: '2024-01-04', adjustment: 'raw', bars,
  rawResponses: [{ source: 'offline-contract-fixture' }], entitlement: { status: 'INTERNAL_APPROVED', reference: 'fixture-only' },
});
const payload = {
  execution_manifest: manifest, strategy_ir: manifest.strategy_ir, strategy_id: null,
  strategy_revision: null, initial_capital_usd: 100000, risk_pct: 0.01,
  period: '1y', snapshot: { snapshot_id: snapshotManifest.bars_sha256.slice(7, 23), manifest: snapshotManifest, bars },
  adapter_contract: { symbol: 'NVDA', implementation: 'CONTROLLED_EMA_SINGLE_ASSET', adapterVersion: 'us-equity-ema-1.0.0', contractVersion: '1.2.0', semantics: 'DAILY_LONG_WHOLE_SHARE_EMA_9_21' }, live: false,
};
const python = spawnSync('python', ['-c', `
import json,sys
sys.path.insert(0, 'services/us-lean-worker')
from contract import validate_us_request, sha256_json, USExecutionError
payload = json.loads(sys.argv[1])
validated = validate_us_request(payload)
assert validated['period'] == '1y'
assert sha256_json(payload['snapshot']['bars']) == payload['snapshot']['manifest']['bars_sha256']
changed = json.loads(json.dumps(payload))
changed['period'] = '2y'
try:
    # Unsupported periods cannot be silently substituted.
    validate_us_request(changed)
    raise AssertionError('unsupported period accepted')
except USExecutionError:
    pass
wrong_engine = json.loads(json.dumps(payload))
wrong_engine['execution_manifest']['engine'] = 'CRUCIBLE_SCALAR_V1'
try:
    validate_us_request(wrong_engine)
    raise AssertionError('scalar manifest accepted by US worker')
except USExecutionError:
    pass
wrong_symbol = json.loads(json.dumps(payload))
wrong_symbol['adapter_contract']['symbol'] = 'QQQ'
try:
    validate_us_request(wrong_symbol)
    raise AssertionError('adapter/snapshot symbol mismatch accepted')
except USExecutionError:
    pass
print('verified')
`, JSON.stringify(payload)], { encoding: 'utf8' });
assert.equal(python.status, 0, `${python.stdout}\n${python.stderr}`);
assert.equal(python.stdout.trim(), 'verified');
console.log('PASS: US worker shares canonical 1.2 manifest/snapshot identity and validates full period/parameter/data boundaries.');
