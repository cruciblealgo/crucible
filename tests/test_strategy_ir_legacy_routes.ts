import assert from 'node:assert/strict';
const supabaseModulePath = require.resolve('../src/lib/supabase/server.ts');
require.cache[supabaseModulePath] = {
  id: supabaseModulePath, filename: supabaseModulePath, loaded: true,
  exports: { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'verified-owner' } }, error: null }) } }) },
} as any;


const dag = {
  nodes: [
    { id: 'price', op: 'field', field: 'close' },
    { id: 'zero', op: 'constant', value: 0 },
    { id: 'signal', op: 'gt', inputs: ['price', 'zero'] },
  ],
  entry: 'signal', exit: 'signal',
};

const strategyIR = {
  meta: { name: 'IR route test', version: '1.0.0', archetype: 'CUSTOM' },
  market: { exchange: 'NSE', asset_class: 'EQUITY', symbols: ['RELIANCE'] },
  timeframe: { candle_interval: '15m' },
  entry_conditions: [{ logic: 'AND', conditions: [{ indicator: 'PRICE', params: {}, operator: 'GREATER_THAN', compare_to: 0 }] }],
  execution_legs: [{ leg_id: 'L1', instrument_type: 'EQUITY', action: 'BUY', order_type: 'MARKET', lot_multiplier: 1, margin_sequence_priority: 1 }],
  risk_management: {
    target_profit: { mode: 'PERCENTAGE', value: 2 },
    stop_loss: { mode: 'PERCENTAGE', value: 1 },
  },
};

function request(body: unknown): Request {
  return new Request('http://localhost/api/test', { method: 'POST', body: JSON.stringify(body) });
}

async function main() {
  const originalFetch = globalThis.fetch;
  const supabasePath = require.resolve('../src/lib/supabase/server.ts');
  require.cache[supabasePath] = {
    id: supabasePath, filename: supabasePath, loaded: true,
    exports: { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'verified-owner' } }, error: null }) } }) },
  } as any;
  const { POST: committeePOST } = require('../src/app/api/committee/route');
  const { POST: recomputePOST } = require('../src/app/api/ai-builder/recompute/route');
  let fetchCalls = 0;
  globalThis.fetch = async (_input, init) => {
    fetchCalls++;
    const payload = JSON.parse(String(init?.body));
    assert.equal('python_code' in payload, false);
    assert.equal('pythonCode' in payload, false);
    assert.equal(payload.strategy_ir.meta.name, 'IR route test');
    assert.equal(payload.strategy_spec.meta.name, 'IR route test');
    assert.equal(payload.asset, 'RELIANCE');
    return new Response(JSON.stringify({ success: true, total_trades: 0 }), { status: 200 });
  };
  const originalRunner = { url: process.env.BACKTEST_RUNNER_URL, gcp: process.env.GCP_BACKTEST_SERVICE_URL, secret: process.env.BACKTEST_RUNNER_SECRET };
  process.env.BACKTEST_RUNNER_URL = 'http://runner.offline.invalid';
  process.env.BACKTEST_RUNNER_SECRET = 'offline-test-secret';
  delete process.env.GCP_BACKTEST_SERVICE_URL;
  try {
    for (const key of ['python_code', 'pythonCode', 'code', 'source_code']) {
      const malicious = `${key} payload: open('must_not_execute', 'w')`;
      const committee = await committeePOST(request({ [key]: malicious, dag }));
      assert.equal(committee.status, 422);
      assert.match(await committee.text(), /IR_MIGRATION_REQUIRED/);
      const recompute = await recomputePOST(request({ strategy_spec: strategyIR, [key]: malicious }));
      assert.equal(recompute.status, 422);
      assert.match(await recompute.text(), /IR_MIGRATION_REQUIRED/);
    }
    assert.equal(fetchCalls, 0, 'Python payloads must never reach a backend');

    const committeeIR = await committeePOST(request({ dag }));
    assert.equal(committeeIR.status, 200);
    assert.equal((await committeeIR.json()).audit.checks.find((check: any) => check.id === 'causal_timing').status, 'NOT_EVALUATED');

    const recomputeIR = await recomputePOST(request({ strategy_spec: { resolved_strategy: strategyIR } }));
    assert.equal(recomputeIR.status, 200);
    assert.equal(fetchCalls, 1);

    const legacyOnly = await recomputePOST(request({ python_code: 'print(1)' }));
    assert.equal(legacyOnly.status, 422);
    const missingIR = await recomputePOST(request({ asset: 'NIFTY50' }));
    assert.equal(missingIR.status, 422);
    assert.equal(fetchCalls, 1);
    console.log('Strategy IR legacy route tests passed.');
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries({ BACKTEST_RUNNER_URL: originalRunner.url, GCP_BACKTEST_SERVICE_URL: originalRunner.gcp, BACKTEST_RUNNER_SECRET: originalRunner.secret })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
