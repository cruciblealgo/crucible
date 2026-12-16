import assert from 'node:assert/strict';

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}
cacheModule('../src/lib/supabase/server.ts', { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'us-owner' } }, error: null }) } }) });
let workerConfigured = false;
let snapshot: any;
cacheModule('../src/lib/execution/us-data-readiness.ts', {
  usWorkerConfiguration: () => workerConfigured ? { url: 'http://us-lean.offline.invalid', secret: 'us-secret' } : null,
  loadVerifiedUsSnapshot: async () => snapshot,
});
const strategy = structuredClone(require('../pilot/us_lean/ir_fixture.json'));
delete strategy.execution;
delete strategy.risk_management.breakeven_lock_threshold_pct;
snapshot = {
  snapshotId: '0123456789abcdef',
  manifest: { instrument_id: 'US:SPY', bars_sha256: `sha256:${'a'.repeat(64)}`, entitlement: { status: 'INTERNAL_APPROVED' } },
  bars: [
    { timestamp: '2023-01-01T05:00:00Z', open: 100, high: 103, low: 99, close: 102, volume: 1000 },
    { timestamp: '2024-01-02T05:00:00Z', open: 100, high: 103, low: 99, close: 102, volume: 1000 },
  ],
};
const { POST } = require('../src/app/api/us/backtest/route.ts');
const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
const calls: any[] = [];

void (async () => {
  try {
    const request = () => new Request('http://localhost/api/us/backtest', {
      method: 'POST',
      body: JSON.stringify({ strategy_ir: strategy, data_snapshot_id: snapshot.snapshotId }),
    });
    globalThis.fetch = async (input, init) => { calls.push({ url: String(input), init }); throw new Error('offline worker'); };
    const missing = await POST(request());
    assert.equal(missing.status, 503);
    assert.equal((await missing.json()).code, 'US_LEAN_NOT_CONFIGURED');
    assert.equal(calls.length, 0);

    workerConfigured = true;
    const result = await POST(request());
    assert.equal(result.status, 503, 'offline worker must not produce a simulated result');
    assert.equal((await result.json()).code, 'US_LEAN_UNAVAILABLE');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'http://us-lean.offline.invalid/backtest');
    const headers = new Headers(calls[0].init.headers);
    assert.equal(headers.get('X-Service-Auth'), 'us-secret');
    assert.equal(headers.get('X-User-ID'), 'us-owner');
    const payload = JSON.parse(String(calls[0].init.body));
    assert.equal(payload.execution_manifest.engine, 'US_LEAN_RESEARCH');
    assert.equal(payload.strategy_ir.market.symbols[0], 'SPY');
    assert.deepEqual(payload.strategy_ir, payload.execution_manifest.strategy_ir);
    assert.equal(payload.period, '1y');
    assert.equal(payload.initial_capital_usd, 100000);
    assert.equal(payload.risk_pct, 0.01);
    assert.equal(payload.snapshot.snapshot_id, snapshot.snapshotId);
    assert.equal(payload.live, false);
    console.log('PASS: private US backtest route binds exact manifest, snapshot, owner, and fails closed without a worker or simulated fallback.');
  } finally {
    globalThis.fetch = originalFetch;
    process.env = originalEnv;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
