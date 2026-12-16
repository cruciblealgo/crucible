import assert from 'node:assert/strict';

function cacheModule(modulePath: string, exports: unknown) {
  const resolved = require.resolve(modulePath);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

let authenticated = true;
cacheModule('../src/lib/supabase/server.ts', {
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: authenticated ? { id: 'studio-owner' } : null },
        error: null,
      }),
    },
  }),
});

const { StrategyMasterSchema } = require('../src/schemas/masterSchema.ts');
const pilotIR = require('../pilot/us_lean/ir_fixture.json');
const { execution: _isolatedLeanOptions, ...studioIR } = pilotIR;
delete studioIR.risk_management.breakeven_lock_threshold_pct;
studioIR.market = { exchange: 'NSE', asset_class: 'EQUITY', symbols: ['RELIANCE'] };
studioIR.meta.name = 'Certified Indian scalar route fixture';
studioIR.risk_management.position_sizing = 'FIXED_QTY';
studioIR.risk_management.position_size_value = 10;
const parsedIR = StrategyMasterSchema.safeParse(studioIR);
assert.equal(parsedIR.success, true, JSON.stringify(parsedIR.success ? null : parsedIR.error.issues));
const strategyIR = parsedIR.data;
const { POST } = require('../src/app/api/ai-builder/execute/route.ts');
const originalFetch = globalThis.fetch;
const originalEnvironment = {
  runnerUrl: process.env.BACKTEST_RUNNER_URL,
  gcpUrl: process.env.GCP_BACKTEST_SERVICE_URL,
  secret: process.env.BACKTEST_RUNNER_SECRET,
};

function request(body: unknown): Request {
  return new Request('http://localhost/api/ai-builder/execute', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

async function main() {
  let fetchCalls = 0;
  let runnerURL = '';
  let runnerSecret = '';
  globalThis.fetch = async (input, init) => {
    fetchCalls += 1;
    runnerURL = String(input);
    runnerSecret = new Headers(init?.headers).get('X-Service-Auth') || '';
    throw new Error('Offline runner unavailable.');
  };

  try {
    process.env.BACKTEST_RUNNER_URL = 'http://runner.offline.invalid';
    delete process.env.GCP_BACKTEST_SERVICE_URL;
    authenticated = false;
    const unauthenticated = await POST(request({ strategy_spec: strategyIR }));
    assert.equal(unauthenticated.status, 401);
    assert.equal(fetchCalls, 0);

    authenticated = true;
    const sourcePayload = await POST(request({
      strategy_spec: strategyIR,
      nested: { pythonCode: 'raise RuntimeError("must not execute")' },
    }));
    assert.equal(sourcePayload.status, 422);
    assert.match((await sourcePayload.json()).error, /IR_MIGRATION_REQUIRED/);
    assert.equal(fetchCalls, 0);

    const usIR = structuredClone(strategyIR);
    usIR.market = { exchange: 'NASDAQ', asset_class: 'EQUITY', symbols: ['SPY'] };
    const unsupportedUS = await POST(request({ strategy_spec: usIR }));
    assert.equal(unsupportedUS.status, 422);
    assert.equal((await unsupportedUS.json()).code, 'SEMANTICS_UNSUPPORTED');
    assert.equal(fetchCalls, 0, 'US IR must never fall back to the Indian scalar runner.');

    delete process.env.BACKTEST_RUNNER_SECRET;
    const missingConfiguration = await POST(request({ strategy_spec: strategyIR }));
    assert.equal(missingConfiguration.status, 503);
    assert.equal(
      (await missingConfiguration.json()).error,
      'Canonical backtest runner authentication is not configured.',
    );
    assert.equal(fetchCalls, 0);

    process.env.BACKTEST_RUNNER_SECRET = 'offline-test-secret';
    const forwarded = await POST(request({ strategy_spec: strategyIR, period: '1Y' }));
    assert.equal(forwarded.status, 503);
    assert.equal(fetchCalls, 1, 'Valid IR must use only the configured canonical runner.');
    assert.equal(runnerURL, 'http://runner.offline.invalid/backtest');
    assert.equal(runnerSecret, 'offline-test-secret');

    const invalidPeriod = await POST(request({ strategy_spec: strategyIR, period: '6mo' }));
    assert.equal(invalidPeriod.status, 422);
    assert.equal((await invalidPeriod.json()).code, 'EXECUTION_PARAMETERS_INVALID');
    assert.equal(fetchCalls, 1, 'Unsupported periods must not silently execute one year.');
    const forged = { ...strategyIR, blueprint_id: 'UNCERTIFIED', legacy_blueprint: { opaque: true }, blueprint_support: { runnable: true, code: 'SUPPORTED', reasons: [] } };
    const uncertified = await POST(request({ strategy_spec: forged }));
    assert.equal(uncertified.status, 422);
    assert.equal(fetchCalls, 1, 'Client support metadata must not dispatch uncertified blueprints.');
    assert.ok((await uncertified.json()).issues.some((issue: any) => issue.code === 'BLUEPRINT_CERTIFICATION_REQUIRED'));

    console.log('PASS: Studio execute route preserves auth, IR-only, and fail-closed runner contracts.');
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
