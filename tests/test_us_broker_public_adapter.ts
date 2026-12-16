import assert from 'node:assert/strict';

const {
  PublicExecutionAdapter,
  PublicExecutionError,
  clearPublicTokenCache,
  getPublicAccessToken,
  publicExecutionAdapter,
} = require('../src/lib/execution/adapters/public-adapter.ts');
const { getUsBrokerAdapter } = require('../src/lib/execution/us-broker-adapter.ts');

type MockResponseSpec = {
  status: number;
  body: unknown;
};

const originalFetch = globalThis.fetch;
const fetchCalls: Array<{ url: string; method: string; headers: Record<string, string>; body?: string }> = [];
const routes: Array<{ match: (url: string, method: string) => boolean; reply: () => MockResponseSpec }> = [];

function resetFetchMocks() {
  fetchCalls.length = 0;
  routes.length = 0;
  clearPublicTokenCache();
}

function mockRoute(
  match: (url: string, method: string) => boolean,
  reply: () => MockResponseSpec,
) {
  routes.push({ match, reply });
}

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = String(init?.method || 'GET').toUpperCase();
  const headers = Object.fromEntries(
    Object.entries((init?.headers as Record<string, string>) || {}),
  );
  fetchCalls.push({
    url,
    method,
    headers,
    body: typeof init?.body === 'string' ? init.body : undefined,
  });

  const hit = routes.find((r) => r.match(url, method));
  if (!hit) {
    throw new Error(`Unexpected fetch call: ${method} ${url}`);
  }
  const spec = hit.reply();
  const textBody = spec.status === 204 ? null : typeof spec.body === 'string' ? spec.body : JSON.stringify(spec.body);
  return new Response(textBody, {
    status: spec.status,
    headers: spec.status === 204 ? {} : { 'Content-Type': typeof spec.body === 'string' ? 'text/plain' : 'application/json' },
  });
}) as typeof fetch;

const publicCreds: any = {
  apiSecret: 'pub-secret-key-xyz',
  isPaper: false,
  account: { broker_metadata: {} },
};

const adapter = new PublicExecutionAdapter();

void (async () => {
  try {
    // 1. Registry resolves PUBLIC
    assert.equal(publicExecutionAdapter.broker, 'PUBLIC');
    assert.equal(publicExecutionAdapter.supportsFractionalNotional, true);
    assert.equal(getUsBrokerAdapter('PUBLIC').broker, 'PUBLIC');

    // 2. Secret-to-access-token exchange + in-memory caching
    resetFetchMocks();
    let tokenCalls = 0;
    mockRoute(
      (url, method) => method === 'POST' && url === 'https://api.public.com/userapiauthservice/personal/access-tokens',
      () => {
        tokenCalls += 1;
        return { status: 200, body: { accessToken: 'jwt-public-token-1' } };
      },
    );

    const tok1 = await getPublicAccessToken(publicCreds);
    const tok2 = await getPublicAccessToken(publicCreds);
    assert.equal(tok1, 'jwt-public-token-1');
    assert.equal(tok2, 'jwt-public-token-1');
    assert.equal(tokenCalls, 1, 'Access token should be cached in memory for repeat calls');

    // 3. Account discovery + portfolio/account state + positions
    mockRoute(
      (url, method) => method === 'GET' && url === 'https://api.public.com/userapigateway/trading/account',
      () => ({
        status: 200,
        body: { accounts: [{ accountId: 'PUB-ACC-777', accountType: 'MARGIN' }] },
      }),
    );
    mockRoute(
      (url, method) => method === 'GET' && url === 'https://api.public.com/userapigateway/trading/PUB-ACC-777/portfolio/v2',
      () => ({
        status: 200,
        body: {
          accountType: 'MARGIN',
          buyingPower: { cashOnlyBuyingPower: 4200.5, buyingPower: 8401.0 },
          equity: [{ type: 'CASH', value: 4200.5 }, { type: 'EQUITY', value: 5800.0 }],
          positions: [
            {
              instrument: { symbol: 'AAPL', type: 'EQUITY' },
              quantity: '25',
              currentValue: '5800.00',
              costBasis: { totalCost: '5000.00', unitCost: '200.00' },
            },
          ],
          orders: [
            {
              orderId: 'ord-open-1',
              instrument: { symbol: 'MSFT' },
              orderSide: 'BUY',
              orderType: 'LIMIT',
              status: 'OPEN',
              quantity: '2',
            },
          ],
        },
      }),
    );

    const state = await adapter.getAccountState(publicCreds);
    assert.equal(state.cash, 4200.5);
    assert.equal(state.buyingPower, 8401.0);
    assert.equal(state.equity, 10000.5);

    const positions = await adapter.getPositions(publicCreds);
    assert.equal(positions.length, 1);
    assert.equal(positions[0].symbol, 'AAPL');
    assert.equal(positions[0].quantity, 25);
    assert.equal(positions[0].marketValue, 5800);
    assert.equal(positions[0].averageEntryPrice, 200);

    const openOrders = await adapter.getOpenOrders(publicCreds);
    assert.equal(openOrders.length, 1);
    assert.equal(openOrders[0].normalizedStatus, 'ACCEPTED');

    // 4. Order placement + status + cancel
    mockRoute(
      (url, method) => method === 'POST' && url === 'https://api.public.com/userapigateway/trading/PUB-ACC-777/order',
      () => ({ status: 200, body: { orderId: 'crucible-pub-001' } }),
    );
    mockRoute(
      (url, method) => method === 'GET' && url === 'https://api.public.com/userapigateway/trading/PUB-ACC-777/order/crucible-pub-001',
      () => ({
        status: 200,
        body: {
          orderId: 'crucible-pub-001',
          instrument: { symbol: 'NVDA', type: 'EQUITY' },
          orderSide: 'BUY',
          orderType: 'MARKET',
          status: 'FILLED',
          quantity: '3',
          filledQuantity: '3',
          averagePrice: '135.50',
        },
      }),
    );
    mockRoute(
      (url, method) => method === 'DELETE' && url === 'https://api.public.com/userapigateway/trading/PUB-ACC-777/order/crucible-pub-001',
      () => ({ status: 204, body: '' }),
    );

    const placed = await adapter.submitOrder(publicCreds, {
      symbol: 'NVDA',
      side: 'BUY',
      type: 'MARKET',
      timeInForce: 'DAY',
      quantity: 3,
      clientOrderId: 'crucible-pub-001',
    });
    assert.equal(placed.id, 'crucible-pub-001');
    assert.equal(placed.normalizedStatus, 'FILLED');
    assert.equal(placed.filledQuantity, 3);
    assert.equal(placed.filledAveragePrice, 135.5);

    await adapter.cancelOrder(publicCreds, 'crucible-pub-001');

    // 5. 401 & 400 error handling on rejected secret or bad order
    resetFetchMocks();
    mockRoute(
      (url, method) => method === 'POST' && url === 'https://api.public.com/userapiauthservice/personal/access-tokens',
      () => ({ status: 401, body: { message: 'Invalid secret key' } }),
    );
    await assert.rejects(
      () => getPublicAccessToken({ apiSecret: 'bad-secret', isPaper: false }),
      (err: any) => err instanceof PublicExecutionError && err.status === 401 && /Invalid secret key/i.test(err.message),
    );

    resetFetchMocks();
    mockRoute(
      (url, method) => method === 'POST' && url === 'https://api.public.com/userapiauthservice/personal/access-tokens',
      () => ({ status: 200, body: { accessToken: 'jwt-public-token-2' } }),
    );
    mockRoute(
      (url, method) => method === 'POST' && url === 'https://api.public.com/userapigateway/trading/PUB-ACC-777/order',
      () => ({ status: 400, body: { message: 'Insufficient buying power' } }),
    );
    await assert.rejects(
      () =>
        adapter.submitOrder(
          { apiSecret: 'valid-secret', accountId: 'PUB-ACC-777', isPaper: false },
          {
            symbol: 'NVDA',
            side: 'BUY',
            type: 'MARKET',
            timeInForce: 'DAY',
            notional: 50000,
            clientOrderId: 'crucible-pub-fail',
          },
        ),
      (err: any) => err instanceof PublicExecutionError && err.status === 400 && /Insufficient buying power/i.test(err.message),
    );

    console.log('PASS: Public.com adapter token exchange/caching, account discovery, portfolio/positions, order placement/status/cancel, and 401/400 error handling.');
  } finally {
    globalThis.fetch = originalFetch;
  }
})();
