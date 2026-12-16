import assert from 'node:assert/strict';

const owner = '11111111-1111-1111-1111-111111111111';
const other = '22222222-2222-2222-2222-222222222222';
const token = 'a'.repeat(64);
const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
const calls: string[] = [];

void (async () => {
  try {
    const { readOwnedUpstoxPortfolio, ownedUpstoxConnection } = await import('../src/lib/portfolio/upstox-readonly');
    await assert.rejects(readOwnedUpstoxPortfolio(owner), /not enabled/);
    assert.equal(ownedUpstoxConnection(owner).connected, false, 'Unset provisioning fails closed');

    process.env.UPSTOX_ANALYTICS_PROVISIONING = 'CONTROLLED_PILOT';
    process.env.UPSTOX_ANALYTICS_BINDINGS_JSON = JSON.stringify({
      [owner]: { account_id: 'UCC123', credential_env: 'UPSTOX_ANALYTICS_TOKEN_PILOT_USER', expires_at: new Date(Date.now() + 100 * 86400000).toISOString() },
    });
    await assert.rejects(readOwnedUpstoxPortfolio(other), /not provisioned/);
    process.env.UPSTOX_ANALYTICS_TOKEN_PILOT_USER = token;
    globalThis.fetch = (async (input: any) => {
      const url = String(input);
      calls.push(url);
      const path = new URL(url).pathname;
      const ok = (data: any) => new Response(JSON.stringify({ status: 'success', data }), { status: 200 });
      if (path === '/v2/user/profile') return ok({ user_id: 'UCC123', broker: 'UPSTOX', is_active: true });
      if (path === '/v2/portfolio/long-term-holdings') return ok([]);
      if (path === '/v2/portfolio/short-term-positions') return ok([]);
      if (path === '/v2/order/retrieve-all') return ok([]);
      if (path === '/v3/user/get-funds-and-margin') return ok({ available_to_trade: { total: 100, cash_available_to_trade: { total: 80 }, pledge_available_to_trade: { total: 20 } }, unavailable_to_trade: {} });
      throw new Error(`Unexpected ${url}`);
    }) as typeof fetch;
    const evidence = await readOwnedUpstoxPortfolio(owner);
    assert.equal(evidence.accountId, 'UCC123');
    assert.equal(evidence.normalized.holdings.length, 0);
    assert.equal(evidence.normalized.provenance.token_capability, 'BROKER_ENFORCED_READ_ONLY_PER_UPSTOX_DOCUMENTATION');
    assert.equal(calls.length, 5);
    assert.equal(calls.every(url => !url.includes(token)), true);
    assert.equal(ownedUpstoxConnection(owner).provisioning, 'CONTROLLED_PILOT_SERVER_SECRET');
    assert.equal(ownedUpstoxConnection(other).connected, false);

    process.env.UPSTOX_ANALYTICS_BINDINGS_JSON = '{invalid';
    await assert.rejects(readOwnedUpstoxPortfolio(owner), /mapping is invalid/);
    process.env.UPSTOX_ANALYTICS_BINDINGS_JSON = JSON.stringify({
      [owner]: { account_id: 'UCC123', credential_env: 'PATH', expires_at: new Date(Date.now() + 100 * 86400000).toISOString() },
    });
    await assert.rejects(readOwnedUpstoxPortfolio(owner), /credential is unavailable|mapping is invalid|not provisioned/);
    assert.equal(calls.length, 5, 'Invalid configuration causes no broker request');
    console.log('Controlled Analytics Token provisioning and isolation tests: 15 passed');
  } finally {
    globalThis.fetch = originalFetch;
    process.env = originalEnv;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
