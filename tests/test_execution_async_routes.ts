import assert from 'node:assert/strict';

function cacheModule(modulePath: string, exports: unknown) {
  const resolved = require.resolve(modulePath);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

cacheModule('../src/lib/supabase/server.ts', {
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'task-owner' } }, error: null }) } }),
});

let revisionRecord: any;
cacheModule('../src/lib/execution/revisions.ts', {
  revisionRepository: () => ({
    getRevision: async (userId: string, strategyId: string, revision: number) => (
      revisionRecord && userId === 'task-owner' && strategyId === revisionRecord.strategy_id && revision === revisionRecord.revision
        ? revisionRecord
        : null
    ),
  }),
});

const { preflightStrategy } = require('../src/lib/execution/preflight.ts');
const { executionManifest } = require('../src/lib/execution/manifest.ts');
const { POST: submit } = require('../src/app/api/ai-builder/execute/submit/route.ts');
const { GET: status, DELETE: cancel } = require('../src/app/api/ai-builder/execute/status/[taskId]/route.ts');

const strategy = preflightStrategy({
  meta: { name: 'Async route fixture', version: '1.0.0' },
  market: { exchange: 'NSE', asset_class: 'EQUITY', symbols: ['RELIANCE'] },
  timeframe: { candle_interval: '5m' },
  entry_conditions: [{ logic: 'AND', conditions: [{ indicator: 'PRICE', operator: 'GREATER_THAN', compare_to: 0 }] }],
  execution_legs: [{ leg_id: 'L1', instrument_type: 'EQUITY', action: 'BUY' }],
  risk_management: { target_profit: { mode: 'PERCENTAGE', value: 2 }, stop_loss: { mode: 'PERCENTAGE', value: 1 } },
});
assert.equal(strategy.ok, true);
if (!strategy.ok) throw new Error('Invalid fixture');

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
const calls: Array<{ url: string; init?: RequestInit }> = [];

async function main() {
  process.env.BACKTEST_RUNNER_URL = 'http://only-runner.invalid';
  delete process.env.GCP_BACKTEST_SERVICE_URL;
  delete process.env.NEXT_PUBLIC_GCP_BACKTEST_SERVICE_URL;
  delete process.env.BACKTEST_API_URL;
  delete process.env.NEXT_PUBLIC_API_URL;
  process.env.BACKTEST_RUNNER_SECRET = 'test-secret';
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    if (String(input).endsWith('/backtest/async')) {
      const headers = new Headers(init?.headers);
      if (calls.length === 1) assert.equal(headers.get('Idempotency-Key'), 'client-operation-1');
      const body = JSON.parse(String(init?.body));
      assert.equal(body.execution_manifest.engine, 'CRUCIBLE_SCALAR_V1');
      return new Response(JSON.stringify({ task_id: 'task-1', status: 'PENDING', backend: 'database' }), { status: 202, headers: { 'Content-Type': 'application/json' } });
    }
    if (String(input).endsWith('/backtest/status/task-1')) {
      return new Response(JSON.stringify({ task_id: 'task-1', status: 'PENDING', backend: 'database' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error(`Unexpected runner ${input}`);
  };
  try {
    const response = await submit(new Request('http://localhost/api/ai-builder/execute/submit', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'client-operation-1' },
      body: JSON.stringify({ strategy_spec: strategy.strategyIR }),
    }));
    assert.equal(response.status, 202);
    const body = await response.json();
    assert.equal(body.task_id, 'task-1');
    assert.equal(body.preflight.BACKTEST.engine, 'CRUCIBLE_SCALAR_V1');
    const statusResponse = await status(new Request('http://localhost/api/ai-builder/execute/status/task-1'), { params: Promise.resolve({ taskId: 'task-1' }) });
    assert.equal(statusResponse.status, 200);
    assert.equal(calls.length, 2);
    assert.ok(calls.every(call => call.url.startsWith('http://only-runner.invalid/')));

    globalThis.fetch = async (input, init) => {
      calls.push({ url: String(input), init });
      if (String(input).endsWith('/backtest/async')) {
        return new Response(JSON.stringify({ task_id: 'task-1', status: 'PENDING', backend: 'database' }), { status: 202 });
      }
      if (String(input).endsWith('/backtest/cancel/task-1') && init?.method === 'DELETE') {
        const headers = new Headers(init.headers);
        assert.equal(headers.get('X-User-ID'), 'task-owner');
        assert.equal(headers.get('X-Service-Auth'), 'test-secret');
        return new Response(JSON.stringify({ task_id: 'task-1', status: 'CANCELLED', cancelled: true }), { status: 200 });
      }
      throw new Error(`Unexpected cancellation target ${input}`);
    };
    const cancelled = await cancel(new Request('http://localhost/api/ai-builder/execute/status/task-1', { method: 'DELETE' }), { params: Promise.resolve({ taskId: 'task-1' }) });
    assert.equal(cancelled.status, 200);
    assert.equal((await cancelled.json()).cancelled, true);
    assert.equal(calls.length, 3);
    calls.length = 2;

    const manifest = executionManifest(strategy.strategyIR);
    revisionRecord = { strategy_id: 'strategy-1', revision: 3, ir_hash: manifest.ir_hash };
    const revised = await submit(new Request('http://localhost/api/ai-builder/execute/submit', {
      method: 'POST',
      body: JSON.stringify({ strategy_spec: strategy.strategyIR, strategy_id: 'strategy-1', strategy_revision: 3 }),
    }));
    assert.equal(revised.status, 202);
    const revisedPayload = JSON.parse(String(calls[2].init?.body));
    assert.equal(revisedPayload.strategy_id, 'strategy-1');
    assert.equal(revisedPayload.strategy_revision, 3);

    const missing = await submit(new Request('http://localhost/api/ai-builder/execute/submit', {
      method: 'POST',
      body: JSON.stringify({ strategy_spec: strategy.strategyIR, strategy_id: 'strategy-2', strategy_revision: 1 }),
    }));
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).code, 'REVISION_NOT_FOUND');
    assert.equal(calls.length, 3);

    const changed = structuredClone(strategy.strategyIR);
    changed.meta.name = 'Changed after revision';
    const mismatch = await submit(new Request('http://localhost/api/ai-builder/execute/submit', {
      method: 'POST',
      body: JSON.stringify({ strategy_spec: changed, strategy_id: 'strategy-1', strategy_revision: 3 }),
    }));
    assert.equal(mismatch.status, 409);
    assert.equal((await mismatch.json()).code, 'STRATEGY_REVISION_MISMATCH');
    const partial = await submit(new Request('http://localhost/api/ai-builder/execute/submit', {
      method: 'POST',
      body: JSON.stringify({ strategy_spec: strategy.strategyIR, strategy_id: 'strategy-1' }),
    }));
    assert.equal(partial.status, 422);
    assert.equal((await partial.json()).code, 'REVISION_REFERENCE_INVALID');
    assert.equal(calls.length, 3);
    revisionRecord = undefined;

    globalThis.fetch = async (input, init) => {
      if (String(input).endsWith('/backtest/status/task-1')) {
        return new Response(JSON.stringify({ task_id: 'task-1', status: 'PENDING', backend: 'database' }), { status: 200 });
      }
      calls.push({ url: String(input), init });
      throw new Error('queue offline');
    };
    const callsBeforeQueueCheck = calls.length;
    assert.ok(calls.every(call => call.url.startsWith('http://only-runner.invalid/')));

    const unavailable = await submit(new Request('http://localhost/api/ai-builder/execute/submit', { method: 'POST', body: JSON.stringify({ strategy_spec: strategy.strategyIR }) }));
    assert.equal(unavailable.status, 503);
    assert.equal((await unavailable.json()).code, 'QUEUE_UNAVAILABLE');
    assert.equal(calls.length, callsBeforeQueueCheck + 1);

    const us = structuredClone(strategy.strategyIR);
    us.market.exchange = 'NASDAQ';
    const blocked = await submit(new Request('http://localhost/api/ai-builder/execute/submit', { method: 'POST', body: JSON.stringify({ strategy_spec: us }) }));
    assert.equal(blocked.status, 422);
    assert.equal((await blocked.json()).code, 'SEMANTICS_UNSUPPORTED');
    console.log('PASS: Stage 2 submit/status uses one runner, manifest, idempotency, preflight, and explicit queue errors.');
  } finally {
    globalThis.fetch = originalFetch;
    process.env = originalEnv;
  }
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
