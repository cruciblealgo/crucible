import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

/**
 * Dispatch HTTP semantics for the broker-neutral US async engine.
 *
 * A durable batch is not the same thing as a completed request:
 *  - 202: the batch is still working and the reconciler cron continues it;
 *  - 200: the batch completed;
 *  - 409: the batch needs broker reconciliation, so the caller must not treat
 *    the request as successfully executed.
 */

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

const executionResults: any[] = [];

cacheModule('../src/lib/supabase/server.ts', {
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-dispatch-1', email: 'trader@example.com' } }, error: null }) },
  }),
});
cacheModule('../src/lib/us-execution-client.ts', {
  getAuthenticatedUserId: async () => 'user-dispatch-1',
  getUsAutomationSettings: async () => ({ enabled: true, isPaper: false }),
});
cacheModule('../src/lib/rebalance-email-dispatcher.ts', {
  buildRebalancePayload: () => ({
    rebalanceId: 'rebalance-dispatch-1',
    orders: [{ symbol: 'SPY', action: 'BUY', targetWeightPct: 60, currentWeightPct: 50, deltaWeightPct: 10 }],
  }),
  dispatchRebalanceEmail: async () => {
    throw new Error('the email dispatcher must not run for a broker-backed US dispatch');
  },
});
cacheModule('../src/lib/execution/us-execution-mode-adapter.ts', {
  UsExecutionModeAdapter: class {
    constructor(readonly mode: string, readonly broker: string) {}
    async executeRebalance() {
      const result = executionResults.shift();
      return result;
    }
  },
});

const { POST } = require('../src/app/api/rebalance/dispatch/route.ts');

function request() {
  return new NextRequest('http://localhost/api/rebalance/dispatch', {
    method: 'POST',
    body: JSON.stringify({
      isUS: true,
      broker: 'SCHWAB',
      portfolioId: 'portfolio-1',
      plan_id: 'plan-1',
      plan_hash: `sha256:${'a'.repeat(64)}`,
      state_version: 1,
    }),
    headers: { 'content-type': 'application/json' },
  });
}

async function main() {
  // ── In-flight handoff: 202 Accepted ─────────────────────────────────────
  executionResults.push({
    status: 'SELL_IN_FLIGHT',
    asyncHandoff: true,
    runId: 'batch-1',
    message: 'sells are still working',
  });
  let response = await POST(request());
  let body = await response.json();
  assert.equal(response.status, 202, 'an in-flight handoff must be reported as 202');
  assert.equal(body.success, true);
  assert.equal(body.status, 'ACCEPTED_FOR_RECONCILIATION');
  assert.equal(body.broker, 'SCHWAB');
  assert.equal(body.executionMode, 'LIVE', 'a Schwab dispatch is always LIVE');

  // ── Completed batch: 200 OK ──────────────────────────────────────────────
  executionResults.push({
    status: 'COMPLETED',
    asyncHandoff: false,
    runId: 'batch-1',
    message: 'completed',
  });
  response = await POST(request());
  body = await response.json();
  assert.equal(response.status, 200, 'a completed batch must be reported as 200');
  assert.equal(body.success, true);
  assert.equal(body.status, 'COMPLETED');

  // ── Recovery required: 409 Conflict, never a successful 200 ─────────────
  executionResults.push({
    status: 'NEEDS_RECOVERY',
    asyncHandoff: false,
    runId: 'batch-1',
    message: 'the sell order reached a terminal failure',
  });
  response = await POST(request());
  body = await response.json();
  assert.equal(response.status, 409, 'a recovery-required batch must not be reported as a successful 200');
  assert.equal(body.success, false);
  assert.equal(body.status, 'NEEDS_RECOVERY');
  assert.match(String(body.error || ''), /reconciliation/i);

  console.log('PASS: dispatch reports 202 for an async handoff, 200 for completion, and 409 when the batch needs recovery.');
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
