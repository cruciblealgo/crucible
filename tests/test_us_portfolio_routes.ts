import assert from 'node:assert/strict';

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}
let user: any = { id: 'owner-1' };
cacheModule('../src/lib/supabase/server.ts', { createClient: async () => ({ auth: { getUser: async () => ({ data: { user }, error: null }) } }) });
cacheModule('../src/lib/execution/backtest-contract.ts', { loadRequestedRevision: async () => null });
const { POST } = require('../src/app/api/us/portfolio/backtest/route.ts');
const { PUT } = require('../src/app/api/us/paper/rebalance/route.ts');

void (async () => {
  user = null;
  const unauthenticated = await POST(new Request('http://localhost/api/us/portfolio/backtest', { method: 'POST', body: '{}' }));
  assert.equal(unauthenticated.status, 401);
  user = { id: 'owner-1' };
  const invalid = await POST(new Request('http://localhost/api/us/portfolio/backtest', { method: 'POST', body: '{}' }));
  assert.equal(invalid.status, 422);
  assert.equal((await invalid.json()).success, false);
  const dispatch = await PUT(new Request('http://localhost/api/us/paper/rebalance', { method: 'PUT', body: '{}' }));
  assert.equal(dispatch.status, 422);
  assert.equal((await dispatch.json()).code, 'MISSING_REBALANCE_IDENTIFIERS');
  console.log('PASS: portfolio route authentication/input validation and PAPER dispatch fail closed without simulated results or orders.');
})().catch(error => { console.error(error); process.exitCode = 1; });
