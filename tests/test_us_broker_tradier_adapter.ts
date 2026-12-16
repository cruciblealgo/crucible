import assert from 'node:assert/strict';

const {
  TradierExecutionAdapter,
  TradierExecutionError,
  TRADIER_LEG_BELOW_ONE_SHARE,
  buildTradierOrderPayloadForIntent,
  tradierOrderTag,
} = require('../src/lib/execution/adapters/tradier-adapter.ts');
const {
  tradierBaseUrl,
  tradierRequest,
  UsExecutionError,
} = require('../src/lib/us-execution-client.ts');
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
  const textBody = typeof spec.body === 'string' ? spec.body : JSON.stringify(spec.body);
  return new Response(textBody, {
    status: spec.status,
    headers: { 'Content-Type': typeof spec.body === 'string' ? 'text/plain' : 'application/json' },
  });
}) as typeof fetch;

const sandboxCreds: any = {
  oauthToken: 'tradier-sandbox-token-123',
  isPaper: true,
  account: { account_id: 'VA123456' },
};

const liveCreds: any = {
  oauthToken: 'tradier-live-token-999',
  isPaper: false,
  account: { account_id: '6YA99999' },
};

const adapter = new TradierExecutionAdapter();

void (async () => {
  try {
    // 1. Environment routing (Sandbox vs Live) & Bearer auth
    assert.equal(tradierBaseUrl(sandboxCreds), 'https://sandbox.tradier.com');
    assert.equal(tradierBaseUrl(liveCreds), 'https://api.tradier.com');
    assert.equal(getUsBrokerAdapter('TRADIER').broker, 'TRADIER');

    // 2. Account state & balances parsing (Sandbox)
    resetFetchMocks();
    mockRoute(
      (url, method) => method === 'GET' && url === 'https://sandbox.tradier.com/v1/user/profile',
      () => ({ status: 200, body: { profile: { account: { account_number: 'VA123456', status: 'active' } } } }),
    );
    mockRoute(
      (url, method) => method === 'GET' && url === 'https://sandbox.tradier.com/v1/accounts/VA123456/balances',
      () => ({
        status: 200,
        body: {
          balances: {
            total_equity: 25400.5,
            cash: 12000.25,
            account_type: 'margin',
            buying_power: 48000.0,
          },
        },
      }),
    );

    const accountState = await adapter.getAccountState(sandboxCreds);
    assert.equal(accountState.equity, 25400.5);
    assert.equal(accountState.cash, 12000.25);
    assert.equal(accountState.buyingPower, 48000.0);
    assert.equal(accountState.accountType, 'margin');
    assert.equal(fetchCalls[0].headers.Authorization, 'Bearer tradier-sandbox-token-123');

    // 3. Positions parsing (single object normalization on Live endpoint)
    resetFetchMocks();
    mockRoute(
      (url, method) => method === 'GET' && url === 'https://api.tradier.com/v1/user/profile',
      () => ({ status: 200, body: { profile: { account: [{ account_number: '6YA99999' }] } } }),
    );
    mockRoute(
      (url, method) => method === 'GET' && url === 'https://api.tradier.com/v1/accounts/6YA99999/positions',
      () => ({
        status: 200,
        body: {
          positions: {
            position: { symbol: 'SPY', quantity: 10, cost_basis: 5200, market_value: 5500 },
          },
        },
      }),
    );
    mockRoute(
      (url, method) => method === 'GET' && url.startsWith('https://api.tradier.com/v1/markets/quotes?symbols=SPY'),
      () => ({
        status: 200,
        body: { quotes: { quote: { symbol: 'SPY', last: 550.0, bid: 549.9, ask: 550.1 } } },
      }),
    );

    const positions = await adapter.getPositions(liveCreds);
    assert.equal(positions.length, 1);
    assert.equal(positions[0].symbol, 'SPY');
    assert.equal(positions[0].quantity, 10);
    assert.equal(positions[0].marketValue, 5500);
    assert.equal(positions[0].averageEntryPrice, 520);

    // 4. Whole-share sizing & below-1-share guard
    assert.throws(
      () =>
        buildTradierOrderPayloadForIntent(
          {
            symbol: 'SPY',
            side: 'BUY',
            type: 'MARKET',
            timeInForce: 'DAY',
            clientOrderId: 'tradier-small-001',
            notional: 100,
          },
          { referencePrice: 550 },
        ),
      (err: any) => err instanceof TradierExecutionError && err.code === TRADIER_LEG_BELOW_ONE_SHARE,
    );

    // 5. Order placement + follow-up getOrderById confirmation
    resetFetchMocks();
    mockRoute(
      (url, method) => method === 'POST' && url === 'https://sandbox.tradier.com/v1/accounts/VA123456/orders',
      () => ({ status: 200, body: { order: { id: 987654, status: 'ok' } } }),
    );
    mockRoute(
      (url, method) => method === 'GET' && url === 'https://sandbox.tradier.com/v1/accounts/VA123456/orders/987654',
      () => ({
        status: 200,
        body: {
          order: {
            id: 987654,
            symbol: 'SPY',
            side: 'buy',
            type: 'market',
            status: 'filled',
            quantity: 2,
            filled_quantity: 2,
            avg_fill_price: 550.25,
            tag: tradierOrderTag('tradier-order-001'),
          },
        },
      }),
    );

    const placed = await adapter.submitOrder(sandboxCreds, {
      symbol: 'SPY',
      side: 'BUY',
      type: 'MARKET',
      timeInForce: 'DAY',
      quantity: 2,
      clientOrderId: 'tradier-order-001',
    });
    assert.equal(placed.id, '987654');
    assert.equal(placed.normalizedStatus, 'FILLED');
    assert.equal(placed.filledQuantity, 2);
    assert.equal(placed.filledAveragePrice, 550.25);

    // 6. HTTP 200 downstream-rejected order must throw (never report success)
    resetFetchMocks();
    mockRoute(
      (url, method) => method === 'POST' && url === 'https://sandbox.tradier.com/v1/accounts/VA123456/orders',
      () => ({
        status: 200,
        body: { order: { id: 0, status: 'error', errors: ['Insufficient buying power'] } },
      }),
    );
    await assert.rejects(
      () =>
        adapter.submitOrder(sandboxCreds, {
          symbol: 'SPY',
          side: 'BUY',
          type: 'MARKET',
          timeInForce: 'DAY',
          quantity: 2,
          clientOrderId: 'tradier-order-reject',
        }),
      (err: any) => err instanceof TradierExecutionError && /Insufficient buying power/i.test(err.message),
    );

    // 7. Rate-limit HTTP 400 "Quota Violation" maps to 429 UsExecutionError
    resetFetchMocks();
    mockRoute(
      (url, method) => method === 'GET' && url === 'https://api.tradier.com/v1/user/profile',
      () => ({ status: 400, body: 'Quota Violation' }),
    );
    await assert.rejects(
      () => tradierRequest(liveCreds, '/v1/user/profile'),
      (err: any) => err instanceof UsExecutionError && err.status === 429 && /Quota Violation/i.test(err.message),
    );

    // 8. Order cancellation
    resetFetchMocks();
    mockRoute(
      (url, method) => method === 'DELETE' && url === 'https://sandbox.tradier.com/v1/accounts/VA123456/orders/987654',
      () => ({ status: 200, body: { order: { id: 987654, status: 'ok' } } }),
    );
    mockRoute(
      (url, method) => method === 'GET' && url === 'https://sandbox.tradier.com/v1/accounts/VA123456/orders/987654',
      () => ({
        status: 200,
        body: {
          order: {
            id: 987654,
            symbol: 'SPY',
            side: 'buy',
            type: 'limit',
            status: 'canceled',
            quantity: 2,
          },
        },
      }),
    );

    const canceled = await adapter.cancelOrder(sandboxCreds, '987654');
    assert.equal(canceled.normalizedStatus, 'CANCELED');

    console.log('PASS: Tradier adapter auth/env routing, balances/positions, whole-share sizing, follow-up confirmation, Quota Violation handling, and cancellation.');
  } finally {
    globalThis.fetch = originalFetch;
  }
})();
