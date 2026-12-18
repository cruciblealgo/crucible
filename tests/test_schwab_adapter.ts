import assert from 'node:assert/strict';

/**
 * Charles Schwab execution adapter.
 *
 * These tests cover the Schwab-specific execution rules that differ from the
 * other brokers: whole-share-only orders, the Schwab order payload shape, the
 * `Location` order-id header, the encrypted account hash in every Trader API
 * path, and the HTTP status -> stable error code translation.
 */

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

// The Schwab adapter imports the credential vault and token manager for
// `getSchwabExecutionCredentials`. Neither is used by the pure adapter tests,
// but they are stubbed so the adapter module can be loaded in isolation.
cacheModule('../src/lib/credential-vault.ts', {
  credentialVault: {
    getAccount: async () => null,
    decryptCredentials: async () => ({ access_token: '', refresh_token: '' }),
  },
});
cacheModule('../src/lib/broker-token-manager.ts', {
  brokerTokenManager: { ensureFreshToken: async () => ({ success: false, error: 'not used in this test' }) },
});

type FetchCall = { url: string; init?: RequestInit };
const fetchCalls: FetchCall[] = [];
const originalFetch = globalThis.fetch;

let responder: (url: string, init?: RequestInit) => Response = () =>
  new Response(JSON.stringify({}), { status: 500, headers: { 'Content-Type': 'application/json' } });

globalThis.fetch = (async (url: any, init?: RequestInit) => {
  fetchCalls.push({ url: String(url), init });
  return responder(String(url), init);
}) as any;

const {
  SchwabExecutionAdapter,
  schwabExecutionAdapter,
  buildSchwabOrderPayload,
  extractSchwabOrderId,
  mapSchwabOrder,
  translateSchwabError,
} = require('../src/lib/execution/adapters/schwab-adapter.ts');
const { getUsBrokerAdapter } = require('../src/lib/execution/us-broker-adapter.ts');

const credentials: any = {
  accessToken: 'access-token-1',
  accountHash: 'encrypted-hash-abc',
  isPaper: false,
  account: { broker_metadata: { account_hash: 'encrypted-hash-abc' } },
};

function reset() {
  fetchCalls.length = 0;
  responder = () => new Response(JSON.stringify({}), { status: 500, headers: { 'Content-Type': 'application/json' } });
}

void (async () => {
  try {
    // ── Whole-share enforcement ────────────────────────────────────────────
    const wholeShares = buildSchwabOrderPayload({
      symbol: ' spy ',
      side: 'BUY',
      type: 'LIMIT',
      timeInForce: 'DAY',
      clientOrderId: 'schwab-test-001',
      quantity: 3,
      limitPrice: 500.256,
    });
    assert.deepEqual(wholeShares, {
      orderType: 'LIMIT',
      session: 'NORMAL',
      duration: 'DAY',
      orderStrategyType: 'SINGLE',
      price: 500.26,
      orderLegCollection: [
        { instruction: 'BUY', quantity: 3, instrument: { symbol: 'SPY', assetType: 'EQUITY' } },
      ],
    });

    // A fractional quantity is rejected outright, never silently rounded.
    assert.throws(
      () => buildSchwabOrderPayload({
        symbol: 'SPY', side: 'BUY', type: 'MARKET', timeInForce: 'DAY',
        clientOrderId: 'schwab-test-002', quantity: 1.5,
      }),
      (error: any) => error.code === 'SCHWAB_FRACTIONAL_QUANTITY_UNSUPPORTED',
    );

    // A notional intent needs a verified reference price to become whole shares.
    assert.throws(
      () => buildSchwabOrderPayload({
        symbol: 'SPY', side: 'BUY', type: 'MARKET', timeInForce: 'DAY',
        clientOrderId: 'schwab-test-003', notional: 500,
      }),
      (error: any) => error.code === 'SCHWAB_NOTIONAL_REQUIRES_REFERENCE_PRICE',
    );

    const notionalSized = buildSchwabOrderPayload({
      symbol: 'SPY', side: 'SELL', type: 'MARKET', timeInForce: 'GTC',
      clientOrderId: 'schwab-test-004', notional: 1000,
    }, { referencePrice: 300 });
    assert.equal(notionalSized.orderLegCollection[0].quantity, 3, 'notional must floor to whole shares');
    assert.equal(notionalSized.orderLegCollection[0].instruction, 'SELL');
    assert.equal(notionalSized.duration, 'GOOD_TILL_CANCEL');

    // A notional too small for one whole share is rejected.
    assert.throws(
      () => buildSchwabOrderPayload({
        symbol: 'SPY', side: 'BUY', type: 'MARKET', timeInForce: 'DAY',
        clientOrderId: 'schwab-test-005', notional: 10,
      }, { referencePrice: 300 }),
      (error: any) => error.code === 'SCHWAB_ORDER_TOO_SMALL',
    );

    // Exactly one of quantity or notional is required.
    assert.throws(
      () => buildSchwabOrderPayload({
        symbol: 'SPY', side: 'BUY', type: 'MARKET', timeInForce: 'DAY',
        clientOrderId: 'schwab-test-006', quantity: 1, notional: 10,
      }),
      (error: any) => error.code === 'SCHWAB_ORDER_SIZE_INVALID',
    );
    assert.throws(
      () => buildSchwabOrderPayload({
        symbol: 'SPY', side: 'BUY', type: 'LIMIT', timeInForce: 'DAY',
        clientOrderId: 'schwab-test-007', quantity: 1,
      }),
      (error: any) => error.code === 'SCHWAB_LIMIT_PRICE_INVALID',
    );

    // ── Order id extraction from the Location header ───────────────────────
    assert.equal(extractSchwabOrderId('https://api.schwabapi.com/v1/trader/v1/accounts/hash/orders/987654'), '987654');
    assert.equal(extractSchwabOrderId(null), '');

    // ── Normalized order mapping ───────────────────────────────────────────
    const mapped = mapSchwabOrder({
      orderId: 12345,
      status: 'FILLED',
      orderType: 'LIMIT',
      price: 500.25,
      quantity: 4,
      filledQuantity: 4,
      enteredTime: '2026-11-29T15:00:00Z',
      orderLegCollection: [
        { instruction: 'BUY', quantity: 4, instrument: { symbol: 'SPY', assetType: 'EQUITY' } },
      ],
      orderActivityCollection: [
        { executionLegs: [{ quantity: 4, price: 500.25 }] },
      ],
    });
    assert.equal(mapped.id, '12345');
    assert.equal(mapped.symbol, 'SPY');
    assert.equal(mapped.normalizedStatus, 'FILLED');
    assert.equal(mapped.normalizedSide, 'BUY');
    assert.equal(mapped.normalizedType, 'LIMIT');
    assert.equal(mapped.filledQuantity, 4);
    assert.equal(mapped.filledAveragePrice, 500.25);
    assert.equal(mapped.clientOrderId, '', 'Schwab does not expose a client order id');

    // ── Error translation ──────────────────────────────────────────────────
    const unauthorized = translateSchwabError(401, { message: 'expired' }, 'Schwab GET /trader');
    assert.equal(unauthorized.code, 'SCHWAB_TOKEN_EXPIRED');
    assert.equal(unauthorized.status, 401);
    assert.match(unauthorized.message, /expired/);

    assert.equal(translateSchwabError(403, {}, 'Schwab GET').code, 'SCHWAB_FORBIDDEN');
    assert.equal(translateSchwabError(404, {}, 'Schwab GET').code, 'SCHWAB_NOT_FOUND');
    assert.equal(translateSchwabError(429, {}, 'Schwab GET').code, 'SCHWAB_RATE_LIMITED');
    assert.equal(translateSchwabError(500, {}, 'Schwab GET').code, 'SCHWAB_UNAVAILABLE');
    assert.equal(translateSchwabError(503, {}, 'Schwab GET').code, 'SCHWAB_UNAVAILABLE');
    assert.equal(translateSchwabError(400, {}, 'Schwab GET').code, 'SCHWAB_REQUEST_FAILED');

    const withErrors = translateSchwabError(422, { errors: [{ message: 'Quantity must be a whole number' }] }, 'Schwab POST orders');
    assert.match(withErrors.message, /Quantity must be a whole number/);

    // ── Account state and positions use the encrypted account hash ─────────
    reset();
    responder = () => new Response(JSON.stringify({
      securitiesAccount: {
        accountType: 'CASH',
        currentBalances: {
          accountValue: 125000.5,
          cashAvailableForTrading: 25000.25,
          dayTradeCount: 1,
          patternDayTrader: false,
        },
        positions: [
          { symbol: 'SPY', longQuantity: 10, shortQuantity: 0, marketValue: 5000, averagePrice: 499.5 },
        ],
      },
      buyingPower: 25000.25,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });

    const account = await schwabExecutionAdapter.getAccountState(credentials);
    assert.equal(account.equity, 125000.5);
    assert.equal(account.cash, 25000.25);
    assert.equal(account.buyingPower, 25000.25);
    assert.equal(account.nonMarginableBuyingPower, 25000.25);
    assert.equal(account.accountType, 'cash');
    assert.equal(fetchCalls[0].url, 'https://api.schwabapi.com/v1/trader/v1/accounts/encrypted-hash-abc?fields=positions');

    const positions = await schwabExecutionAdapter.getPositions(credentials);
    assert.equal(positions.length, 1);
    assert.deepEqual(positions[0], {
      symbol: 'SPY', quantity: 10, marketValue: 5000, averageEntryPrice: 499.5, side: 'long',
    });

    // ── Decision quotes reject stale evidence ──────────────────────────────
    reset();
    const nowSeconds = Math.floor(Date.now() / 1000);
    responder = () => new Response(JSON.stringify({
      quotes: [{ symbol: 'SPY', bid: 499.9, ask: 500.1, quoteTime: nowSeconds }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    const quote = await schwabExecutionAdapter.getDecisionQuote(credentials, 'SPY');
    assert.equal(quote.symbol, 'SPY');
    assert.equal(quote.bid, 499.9);
    assert.equal(quote.ask, 500.1);
    assert.equal(quote.feed, 'sip');

    reset();
    responder = () => new Response(JSON.stringify({
      quotes: [{ symbol: 'SPY', bid: 499.9, ask: 500.1, quoteTime: nowSeconds - 600 }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    await assert.rejects(
      () => schwabExecutionAdapter.getDecisionQuote(credentials, 'SPY'),
      (error: any) => error.code === 'SCHWAB_QUOTE_STALE',
    );

    reset();
    responder = () => new Response(JSON.stringify({
      quotes: [{ symbol: 'SPY', bid: 499.9, ask: 500.1, quoteTime: nowSeconds + 600 }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    await assert.rejects(
      () => schwabExecutionAdapter.getDecisionQuote(credentials, 'SPY'),
      (error: any) => error.code === 'SCHWAB_QUOTE_STALE',
    );

    // ── Order submission reads the id from the Location header ─────────────
    reset();
    responder = () => new Response(JSON.stringify({ orderId: 987654, status: 'AWAITING_PARENT_ORDER' }), {
      status: 201,
      headers: { 'Content-Type': 'application/json', Location: 'https://api.schwabapi.com/v1/trader/v1/accounts/encrypted-hash-abc/orders/987654' },
    });
    const submitted = await schwabExecutionAdapter.submitOrder(credentials, {
      symbol: 'SPY', side: 'BUY', type: 'LIMIT', timeInForce: 'DAY',
      clientOrderId: 'schwab-test-010', quantity: 2, limitPrice: 500,
    });
    assert.equal(submitted.id, '987654');
    assert.equal(submitted.normalizedStatus, 'PENDING');
    assert.equal(submitted.symbol, 'SPY');
    assert.equal(submitted.quantity, 2);

    const postCall = fetchCalls[0];
    assert.equal(postCall.url, 'https://api.schwabapi.com/v1/trader/v1/accounts/encrypted-hash-abc/orders');
    assert.equal((postCall.init as any).method, 'POST');
    const sentPayload = JSON.parse(String((postCall.init as any).body));
    assert.deepEqual(sentPayload, {
      orderType: 'LIMIT',
      session: 'NORMAL',
      duration: 'DAY',
      orderStrategyType: 'SINGLE',
      price: 500,
      orderLegCollection: [
        { instruction: 'BUY', quantity: 2, instrument: { symbol: 'SPY', assetType: 'EQUITY' } },
      ],
    });
    assert.equal((postCall.init as any).headers.Authorization, 'Bearer access-token-1');

    // A submission without an order id fails closed as unknown.
    reset();
    responder = () => new Response(JSON.stringify({}), {
      status: 201, headers: { 'Content-Type': 'application/json' },
    });
    await assert.rejects(
      () => schwabExecutionAdapter.submitOrder(credentials, {
        symbol: 'SPY', side: 'BUY', type: 'LIMIT', timeInForce: 'DAY',
        clientOrderId: 'schwab-test-011', quantity: 2, limitPrice: 500,
      }),
      (error: any) => error.code === 'SCHWAB_SUBMISSION_UNKNOWN' && error.status === 503,
    );

    // ── Client-order-id lookup fails closed ────────────────────────────────
    await assert.rejects(
      () => schwabExecutionAdapter.getOrderByClientId(credentials, 'never-submitted'),
      (error: any) => error.code === 'SCHWAB_CLIENT_ORDER_LOOKUP_UNSUPPORTED' && error.status === 501,
    );

    // ── Order lookup by broker order id ────────────────────────────────────
    reset();
    responder = () => new Response(JSON.stringify({
      orderId: 987654,
      status: 'FILLED',
      orderType: 'LIMIT',
      quantity: 2,
      filledQuantity: 2,
      orderLegCollection: [
        { instruction: 'BUY', quantity: 2, instrument: { symbol: 'SPY', assetType: 'EQUITY' } },
      ],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    const lookedUp = await schwabExecutionAdapter.getOrderById(credentials, '987654');
    assert.equal(lookedUp.id, '987654');
    assert.equal(lookedUp.normalizedStatus, 'FILLED');
    assert.equal(fetchCalls[0].url, 'https://api.schwabapi.com/v1/trader/v1/accounts/encrypted-hash-abc/orders/987654');

    // ── Registry ───────────────────────────────────────────────────────────
    assert.equal(schwabExecutionAdapter.broker, 'SCHWAB');
    assert.equal(schwabExecutionAdapter.supportsFractionalNotional, false);
    const registered = getUsBrokerAdapter('SCHWAB');
    assert.equal(registered.broker, 'SCHWAB');
    assert.equal(registered.supportsFractionalNotional, false);

    console.log('PASS: Schwab adapter whole-share payloads, order-id handling, error translation, and normalized broker reads.');
  } finally {
    globalThis.fetch = originalFetch;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
