import assert from 'node:assert/strict';

/**
 * Interactive Brokers (IBKR) Web API execution adapter tests.
 *
 * Covers conid resolution & caching, order payload building (MKT cashQty vs LMT qty),
 * confirmation prompt reply hops, normalized account/positions/orders, and fail-closed
 * OAuth env checks.
 */

const fetchCalls: Array<{ url: string; init?: RequestInit }> = [];
let responder: (url: string, init?: RequestInit) => Response = () =>
  new Response(JSON.stringify({}), { status: 500, headers: { 'Content-Type': 'application/json' } });

globalThis.fetch = (async (url: any, init?: RequestInit) => {
  fetchCalls.push({ url: String(url), init });
  return responder(String(url), init);
}) as any;

const {
  IbkrExecutionAdapter,
  ibkrExecutionAdapter,
  buildIbkrOrderPayload,
  clearIbkrConidCache,
  IbkrExecutionError,
} = require('../src/lib/execution/adapters/ibkr-adapter.ts');
const { getUsBrokerAdapter } = require('../src/lib/execution/us-broker-adapter.ts');
const { exchangeBrokerOAuthCode } = require('../src/lib/broker-oauth-config.ts');

const creds: any = {
  accessToken: 'ibkr_test_token',
  accountId: 'U1234567',
  isPaper: false,
};

async function run() {
  // 1. Registry resolves IBKR to ibkrExecutionAdapter
  assert.equal(getUsBrokerAdapter('IBKR'), ibkrExecutionAdapter);
  assert.equal(ibkrExecutionAdapter.supportsFractionalNotional, true);

  // 2. Payload builder: MKT with notional uses cashQty; LMT with notional computes fractional qty
  const mktPayload = buildIbkrOrderPayload('U1234567', 265598, {
    symbol: 'AAPL',
    side: 'BUY',
    type: 'MARKET',
    timeInForce: 'DAY',
    clientOrderId: 'coid-mkt-1',
    notional: 500,
  });
  assert.equal(mktPayload.orderType, 'MKT');
  assert.equal(mktPayload.cashQty, 500);
  assert.equal(mktPayload.cOID, 'coid-mkt-1');

  const lmtPayload = buildIbkrOrderPayload('U1234567', 265598, {
    symbol: 'AAPL',
    side: 'BUY',
    type: 'LIMIT',
    timeInForce: 'DAY',
    clientOrderId: 'coid-lmt-1',
    notional: 500,
    limitPrice: 200,
  });
  assert.equal(lmtPayload.orderType, 'LMT');
  assert.equal(lmtPayload.price, 200);
  assert.equal(lmtPayload.quantity, 2.5);
  assert.equal(lmtPayload.cashQty, undefined);

  // 3. Conid resolution + caching + confirmation reply hop on submitOrder
  clearIbkrConidCache();
  let searchCount = 0;
  let replyCalled = false;
  responder = (url, init) => {
    if (url.includes('/iserver/secdef/search')) {
      searchCount += 1;
      return new Response(JSON.stringify([{ symbol: 'QQQ', conid: 320227571 }]), { status: 200 });
    }
    if (url.includes('/iserver/account/U1234567/orders') && init?.method === 'POST') {
      return new Response(JSON.stringify([{ id: 'confirm-99', message: ['Confirm order?'] }]), { status: 200 });
    }
    if (url.includes('/iserver/reply/confirm-99')) {
      replyCalled = true;
      return new Response(JSON.stringify([{ order_id: '888111', order_status: 'Submitted' }]), { status: 200 });
    }
    if (url.includes('/portfolio/U1234567/summary')) {
      return new Response(JSON.stringify({
        netliquidation: { amount: 50000 },
        totalcashvalue: { amount: 12000 },
        buyingpower: { amount: 24000 },
        settledcash: { amount: 12000 },
        accounttype: { value: 'MARGIN' },
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: 'unexpected url' }), { status: 404 });
  };

  const adapter = new IbkrExecutionAdapter();
  const acct = await adapter.getAccountState(creds);
  assert.equal(acct.equity, 50000);
  assert.equal(acct.buyingPower, 24000);

  const submitted = await adapter.submitOrder(creds, {
    symbol: 'QQQ',
    side: 'BUY',
    type: 'MARKET',
    timeInForce: 'DAY',
    clientOrderId: 'coid-qqq-1',
    notional: 1000,
  });
  assert.equal(replyCalled, true);
  assert.equal(submitted.id, '888111');
  assert.equal(submitted.normalizedStatus, 'ACCEPTED');

  // Second conid lookup hits cache (no second /secdef/search call)
  const cachedConid = await adapter.resolveConid(creds, 'QQQ');
  assert.equal(cachedConid, 320227571);
  assert.equal(searchCount, 1);

  // 4. Missing conid fails closed with IbkrExecutionError
  responder = () => new Response(JSON.stringify([]), { status: 200 });
  await assert.rejects(
    () => adapter.resolveConid(creds, 'ZZZZZZ'),
    (err: any) => err instanceof IbkrExecutionError && err.code === 'IBKR_CONID_NOT_FOUND',
  );

  // 5. OAuth exchange fails closed when IBKR env credentials are not set
  delete process.env.IBKR_OAUTH_CLIENT_ID;
  delete process.env.IBKR_CONSUMER_KEY;
  delete process.env.IBKR_OAUTH_PRIVATE_KEY;
  await assert.rejects(
    () => exchangeBrokerOAuthCode('IBKR', 'auth-code-123', 'https://example.com/callback'),
    /not configured/i,
  );

  console.log('PASS: IBKR Web API adapter, conid cache, confirmation hop, and fail-closed OAuth checks.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
