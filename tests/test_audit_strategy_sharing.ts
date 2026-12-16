/** Offline strategy-sharing regression tests.
 * Run: npx tsx tests/test_audit_strategy_sharing.ts
 * No network, credentials, live database, or Supabase service is used.
 */
import assert from 'node:assert/strict';

interface SessionUser { id: string }
let sessionUser: SessionUser | null = { id: 'verified-owner' };
let authError: Error | null = null;
let persistedRows: Record<string, any>[] = [];
let nextInsertError: Error | null = null;
let nextSelectError: Error | null = null;
let insertedPayload: Record<string, any> | null = null;
let authCalls = 0;
let insertCalls = 0;
let selectCalls = 0;

function rowFromPayload(payload: Record<string, any>) {
  return {
    id: 'database-row-id',
    owner_id: payload.owner_id,
    slug: payload.slug,
    strategy_name: payload.strategy_name,
    asset: payload.asset,
    timeframe: payload.timeframe,
    metrics: payload.metrics,
    rules: payload.rules,
    equity_curve: payload.equity_curve,
    audit_hash: payload.audit_hash,
    created_at: payload.created_at,
  };
}

const supabase = {
  auth: {
    async getUser() {
      authCalls += 1;
      return { data: { user: sessionUser }, error: authError };
    },
  },
  from(table: string) {
    assert.equal(table, 'shared_strategies');
    return {
      async insert(payload: Record<string, any>) {
        insertCalls += 1;
        insertedPayload = payload;
        if (nextInsertError) return { data: null, error: nextInsertError };
        persistedRows.push(rowFromPayload(payload));
        // Insert-only RLS is supported: no follow-up SELECT is needed.
        return { data: null, error: null };
      },
      select() {
        return {
          eq(column: string, value: string) {
            assert.equal(column, 'slug');
            return {
              async maybeSingle() {
                selectCalls += 1;
                if (nextSelectError) return { data: null, error: nextSelectError };
                return { data: persistedRows.find((row) => row.slug === value) || null, error: null };
              },
            };
          },
        };
      },
    };
  },
};

const serverPath = require.resolve('../src/lib/supabase/server');
require.cache[serverPath] = {
  id: serverPath,
  filename: serverPath,
  loaded: true,
  exports: { createClient: async () => supabase },
} as any;

function validStrategy() {
  return {
    id: 'attacker-selected-id',
    slug: 'attacker-selected-slug',
    owner_id: 'victim',
    strategyName: 'Supplied Momentum Result',
    asset: 'NSE:TEST',
    timeframe: '15m',
    description: 'Only supplied result values are shared.',
    metrics: {
      totalReturnPct: 12.5,
      cagrPct: 4.2,
      sharpeRatio: 0.8,
      sortinoRatio: 1.1,
      maxDrawdownPct: -7.2,
      winRatePct: 51,
      profitFactor: 1.3,
      totalTrades: 20,
      netOfTaxReturnPct: null,
      benchmarkOutperformancePct: null,
    },
    equityCurve: [
      { date: '2026-01-01', equity: 100000, benchmark: null, drawdown: null },
      { date: '2026-02-01', equity: 112500, benchmark: null, drawdown: null },
    ],
    provenance: {
      source: 'BACKTEST',
      resultId: 'supplied-result-123',
      generatedAt: '2026-02-01T00:00:00.000Z',
      dataSource: 'author-uploaded-fixture',
    },
    rules: { entryRules: ['Supplied entry'], exitRules: [], riskManagement: {} },
  };
}

function request(body?: unknown) {
  return new Request('http://local/api/strategies/share', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? { strategy: validStrategy() }),
  });
}

async function run() {
  const store = await import('../src/lib/shared-strategies-store');
  const route = await import('../src/app/api/strategies/share/route');

  sessionUser = null;
  let response = await route.POST(request());
  assert.equal(response.status, 401);
  assert.equal(authCalls, 1);
  assert.equal(insertCalls, 0, 'unauthenticated sharing must not write');

  sessionUser = { id: 'verified-owner' };
  response = await route.POST(request({ strategy: { ...validStrategy(), metrics: {} } }));
  assert.equal(response.status, 422);
  assert.equal(insertCalls, 0, 'missing metrics must fail before persistence');

  response = await route.POST(request({ strategy: { ...validStrategy(), provenance: null } }));
  assert.equal(response.status, 422);
  assert.equal(insertCalls, 0, 'missing provenance must fail before persistence');

  response = await route.POST(request({ strategy: { ...validStrategy(), equityCurve: null } }));
  assert.equal(response.status, 422);
  assert.equal(insertCalls, 0, 'non-zero return cannot invent an absent curve');

  response = await route.POST(request({
    strategy: { ...validStrategy(), metrics: { ...validStrategy().metrics, cagrPct: '   ' } },
  }));
  assert.equal(response.status, 422, 'blank metrics cannot silently become zero');
  response = await route.POST(request({
    strategy: { ...validStrategy(), provenance: { ...validStrategy().provenance, resultId: {} } },
  }));
  assert.equal(response.status, 422, 'non-string provenance identifiers are invalid');
  assert.equal(insertCalls, 0);

  nextInsertError = new Error('offline simulated outage');
  response = await route.POST(request());
  assert.equal(response.status, 503);
  assert.equal((await response.json()).success, false);
  assert.equal(persistedRows.length, 0, 'failed inserts cannot create public records');
  nextInsertError = null;

  response = await route.POST(request());
  assert.equal(response.status, 201);
  const created = await response.json();
  assert.equal(created.success, true);
  assert.notEqual(created.slug, 'attacker-selected-slug');
  assert.ok(created.url.startsWith('/s/'));
  assert.ok(insertedPayload);
  assert.equal(insertedPayload.rules._crucibleShare.ownerId, 'verified-owner');
  assert.equal(insertedPayload.owner_id, 'verified-owner', 'required owner_id column must not be inserted');
  assert.equal(insertedPayload.provenance, undefined, 'provenance stays in JSON metadata must not be inserted');
  assert.equal(insertedPayload.description, undefined, 'description stays in JSON metadata must not be inserted');
  assert.equal(insertedPayload.id, undefined, 'database controls row identity');
  assert.deepEqual(insertedPayload.rules._crucibleShare.provenance, validStrategy().provenance);
  assert.equal(persistedRows.length, 1);
  assert.equal(created.strategy.provenance.dataSource, 'author-uploaded-fixture');

  // The public page and GET both read the durable row, never a process-memory map.
  const direct = await store.getSharedStrategy(created.slug);
  assert.equal(direct?.strategyName, validStrategy().strategyName);
  assert.equal(selectCalls, 1);
  response = await route.GET(new Request(`http://local/api/strategies/share?slug=${created.slug}`));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).strategy.slug, created.slug);
  const postAuthCalls = authCalls;
  response = await route.GET(new Request('http://local/api/strategies/share?slug=public-read-auth-check'));
  assert.equal(response.status, 404);
  assert.equal(authCalls, postAuthCalls, 'public GET must not call auth.getUser');

  response = await route.GET(new Request('http://local/api/strategies/share?slug=does-not-exist'));
  assert.equal(response.status, 404);
  nextSelectError = new Error('offline simulated unavailable store');
  response = await route.GET(new Request(`http://local/api/strategies/share?slug=${created.slug}`));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).success, false);
  nextSelectError = null;

  const page = await import('../src/app/s/[slug]/page');
  const unavailablePage = await page.default({ params: Promise.resolve({ slug: created.slug }) });
  assert.ok(unavailablePage, 'database outage must render an unavailable state');
  nextSelectError = null;
  await assert.rejects(
    () => page.default({ params: Promise.resolve({ slug: 'missing-public-route' }) }),
    (error: any) => String(error?.digest || error?.message).includes('NEXT_HTTP_ERROR_FALLBACK;404'),
    'unknown public routes must use the real not-found flow',
  );

  console.log('PASS: strategy sharing auth, ownership, validation, durable persistence, public reads, and truthful failures');
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
