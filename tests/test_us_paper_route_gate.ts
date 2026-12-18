import assert from 'node:assert/strict';

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

class BrokerPaperRequiredError extends Error { readonly code = 'BROKER_PAPER_REQUIRED'; }

let verifiedPaper = false;
let verificationCalls = 0;
let runnerCalls = 0;
cacheModule('../src/lib/supabase/server.ts', {
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'us-owner' } }, error: null }) } }),
});
cacheModule('../src/lib/execution/broker-paper.ts', {
  BrokerPaperRequiredError,
  requireVerifiedAlpacaPaper: async () => {
    verificationCalls += 1;
    if (!verifiedPaper) {
      const error = new Error('Connect and verify your own broker-hosted Alpaca PAPER account.');
      (error as any).code = 'BROKER_PAPER_REQUIRED';
      throw new BrokerPaperRequiredError('Connect and verify your own broker-hosted Alpaca PAPER account.');
    }
  },
});
const { POST } = require('../src/app/api/deploy/paper/route.ts');
const strategy = structuredClone(require('../pilot/us_lean/ir_fixture.json'));
delete strategy.execution;
delete strategy.risk_management.breakeven_lock_threshold_pct;
const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

void (async () => {
  try {
    process.env.BACKTEST_RUNNER_URL = 'http://runner.offline.invalid';
    process.env.BACKTEST_RUNNER_SECRET = 'offline';
    globalThis.fetch = async () => { runnerCalls += 1; throw new Error('must not dispatch'); };
    const request = () => new Request('http://localhost/api/deploy/paper', {
      method: 'POST',
      body: JSON.stringify({ strategy_ir: strategy, strategy_name: strategy.meta.name, asset: 'SPY', timeframe: '1d', capital: 100000, broker: 'ALPACA' }),
    });
    const blocked = await POST(request());
    assert.equal(blocked.status, 403);
    const blockedBody = await blocked.json();
    assert.equal(blockedBody.code, 'BROKER_PAPER_REQUIRED');
    assert.equal(verificationCalls, 1);
    assert.equal(runnerCalls, 0, 'missing broker-paper credentials must not reach the runner');

    // US instruments are blocked by the earlier NSE/BSE scalar gate before any
    // Alpaca call; this proves the existing fail-closed boundary is unchanged.
    verifiedPaper = true;
    const unsupported = await POST(request());
    assert.equal(unsupported.status, 422);
    assert.equal((await unsupported.json()).code, 'SEMANTICS_UNSUPPORTED');
    assert.equal(verificationCalls, 2, 'the valid request verifies the paper account before the existing US semantic rejection');
    assert.equal(runnerCalls, 0);
    console.log('PASS: US/Alpaca paper requests require verified broker-paper credentials and never fall back to an internal runner dispatch.');
  } finally {
    globalThis.fetch = originalFetch;
    process.env = originalEnv;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
