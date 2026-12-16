import assert from 'node:assert/strict';

function cacheModule(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

class MockAlpacaExecutionError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
    this.name = 'AlpacaExecutionError';
  }
}

type Handler = (path: string, init?: RequestInit) => unknown;
const handlers: Record<string, Handler> = {};
const calls: Array<{ path: string; init?: RequestInit }> = [];

function resolveHandler(path: string): Handler | undefined {
  if (handlers[path]) return handlers[path];
  const match = Object.keys(handlers).find(key => path.startsWith(`${key}?`));
  return match ? handlers[match] : undefined;
}

cacheModule('../src/lib/us-execution-client.ts', {
  AlpacaExecutionError: MockAlpacaExecutionError,
  alpacaRequest: async (_credentials: unknown, path: string, init?: RequestInit) => {
    calls.push({ path, init });
    const handler = resolveHandler(path);
    if (!handler) throw new Error(`Unexpected broker request ${path}`);
    return handler(path, init);
  },
});

const {
  AlpacaExecutionAdapter,
  alpacaExecutionAdapter,
  buildAlpacaOrderPayloadForIntent,
  mapAlpacaOrder,
} = require('../src/lib/execution/adapters/alpaca-adapter.ts');
const { getUsBrokerAdapter } = require('../src/lib/execution/us-broker-adapter.ts');

const credentials: any = { apiKey: 'key', apiSecret: 'secret', isPaper: true, account: {} };
const adapter = new AlpacaExecutionAdapter();

function reset() {
  for (const key of Object.keys(handlers)) delete handlers[key];
  calls.length = 0;
}

void (async () => {
  // ── Order payload construction ────────────────────────────────────────────
  reset();
  const marketPayload = buildAlpacaOrderPayloadForIntent({
    symbol: ' spy ',
    side: 'BUY',
    type: 'MARKET',
    timeInForce: 'DAY',
    clientOrderId: 'crucible-test-001',
    notional: 123.456,
  });
  assert.deepEqual(marketPayload, {
    symbol: 'SPY',
    side: 'buy',
    type: 'market',
    time_in_force: 'day',
    client_order_id: 'crucible-test-001',
    notional: 123.46,
  });
  assert.equal('qty' in marketPayload, false, 'notional orders must not also send qty');

  const limitPayload = buildAlpacaOrderPayloadForIntent({
    symbol: 'AGG',
    side: 'SELL',
    type: 'LIMIT',
    timeInForce: 'GTC',
    clientOrderId: 'crucible-test-002',
    quantity: 3,
    limitPrice: 100.356,
  });
  assert.deepEqual(limitPayload, {
    symbol: 'AGG',
    side: 'sell',
    type: 'limit',
    time_in_force: 'gtc',
    client_order_id: 'crucible-test-002',
    qty: 3,
    limit_price: 100.36,
  });
  assert.equal('notional' in limitPayload, false, 'quantity orders must not also send notional');

  assert.throws(() => buildAlpacaOrderPayloadForIntent({
    symbol: 'SPY', side: 'BUY', type: 'MARKET', timeInForce: 'DAY', clientOrderId: 'x',
    quantity: 1, notional: 10,
  }), /exactly one of quantity or notional/);
  assert.throws(() => buildAlpacaOrderPayloadForIntent({
    symbol: 'SPY', side: 'BUY', type: 'MARKET', timeInForce: 'DAY', clientOrderId: 'x',
  }), /exactly one of quantity or notional/);
  assert.throws(() => buildAlpacaOrderPayloadForIntent({
    symbol: 'SPY', side: 'BUY', type: 'LIMIT', timeInForce: 'DAY', clientOrderId: 'x', quantity: 1,
  }), /positive limit_price/);
  assert.throws(() => buildAlpacaOrderPayloadForIntent({
    symbol: 'SPY', side: 'BUY', type: 'LIMIT', timeInForce: 'DAY', clientOrderId: 'x',
    quantity: 1.5, limitPrice: 100,
  }), /whole number/);
  assert.throws(() => buildAlpacaOrderPayloadForIntent({
    symbol: 'not a symbol!', side: 'BUY', type: 'MARKET', timeInForce: 'DAY', clientOrderId: 'x', quantity: 1,
  }), /Invalid US symbol/);
  assert.throws(() => buildAlpacaOrderPayloadForIntent({
    symbol: 'SPY', side: 'BUY', type: 'MARKET', timeInForce: 'DAY', clientOrderId: '', quantity: 1,
  }), /client_order_id/);

  // A notional LIMIT intent must never combine `notional` with `limit_price`.
  const notionalLimitPayload = buildAlpacaOrderPayloadForIntent({
    symbol: 'AGG', side: 'BUY', type: 'LIMIT', timeInForce: 'DAY',
    clientOrderId: 'crucible-test-limit-notional', notional: 250.5, limitPrice: 100,
  });
  assert.deepEqual(notionalLimitPayload, {
    symbol: 'AGG',
    side: 'buy',
    type: 'limit',
    time_in_force: 'day',
    client_order_id: 'crucible-test-limit-notional',
    qty: 2,
    limit_price: 100,
  });
  assert.equal('notional' in notionalLimitPayload, false, 'limit orders must not send notional');

  // The submitted POST body must be exactly the constructed payload.
  reset();
  handlers['/v2/orders'] = () => ({
    id: 'order-1', client_order_id: 'crucible-test-001', symbol: 'SPY', status: 'accepted',
    side: 'buy', type: 'market', qty: null, notional: '123.46', filled_qty: '0', filled_avg_price: null,
    created_at: '2026-11-28T14:30:00Z', updated_at: '2026-11-28T14:30:01Z',
  });
  const submitted = await adapter.submitOrder(credentials, {
    symbol: 'SPY', side: 'BUY', type: 'MARKET', timeInForce: 'DAY',
    clientOrderId: 'crucible-test-001', notional: 123.456,
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/v2/orders');
  assert.equal((calls[0].init as any).method, 'POST');
  assert.deepEqual(JSON.parse(String((calls[0].init as any).body)), marketPayload);
  assert.equal(submitted.id, 'order-1');
  assert.equal(submitted.clientOrderId, 'crucible-test-001');
  assert.equal(submitted.client_order_id, 'crucible-test-001');
  assert.equal(submitted.side, 'buy');
  assert.equal(submitted.normalizedSide, 'BUY');
  assert.equal(submitted.status, 'accepted');
  assert.equal(submitted.normalizedStatus, 'ACCEPTED');
  assert.equal(submitted.notionalAmount, 123.46);
  assert.equal(submitted.filledQuantity, 0);

  // ── Ambiguity reconciliation ──────────────────────────────────────────────
  reset();
  let submissions = 0;
  handlers['/v2/orders'] = () => {
    submissions += 1;
    const error = new Error('socket hang up');
    error.name = 'AbortError';
    throw error;
  };
  handlers['/v2/orders:by_client_order_id'] = path => {
    assert.match(path, /client_order_id=crucible-test-003/);
    return {
      id: 'order-ambiguous',
      client_order_id: 'crucible-test-003',
      symbol: 'SPY',
      status: 'new',
      side: 'buy',
      type: 'market',
      qty: null,
      notional: '50.00',
      filled_qty: '0',
      filled_avg_price: null,
    };
  };
  const reconciled = await adapter.submitOrder(credentials, {
    symbol: 'SPY', side: 'BUY', type: 'MARKET', timeInForce: 'DAY',
    clientOrderId: 'crucible-test-003', notional: 50,
  });
  assert.equal(submissions, 1, 'an ambiguous submission must never be retried automatically');
  assert.equal(reconciled.id, 'order-ambiguous');
  assert.equal(reconciled.clientOrderId, 'crucible-test-003');
  assert.equal(reconciled.status, 'new');
  assert.equal(reconciled.normalizedStatus, 'NEW');
  assert.equal(calls.filter(call => call.path.startsWith('/v2/orders:by_client_order_id')).length, 1);

  // Ambiguous submission with no confirmed broker order must fail closed.
  reset();
  handlers['/v2/orders'] = () => {
    const error = new Error('network error');
    error.name = 'TypeError';
    throw error;
  };
  handlers['/v2/orders:by_client_order_id'] = () => [];
  await assert.rejects(
    () => adapter.submitOrder(credentials, {
      symbol: 'SPY', side: 'BUY', type: 'MARKET', timeInForce: 'DAY',
      clientOrderId: 'crucible-test-004', notional: 50,
    }),
    (error: any) => /SUBMISSION_UNKNOWN/.test(error.message) && error.status === 503,
  );

  // A reconciliation lookup that itself fails must also fail closed.
  reset();
  handlers['/v2/orders'] = () => {
    const error = new Error('fetch failed');
    error.name = 'TypeError';
    throw error;
  };
  handlers['/v2/orders:by_client_order_id'] = () => {
    throw new MockAlpacaExecutionError('Alpaca request failed (500)', 500);
  };
  await assert.rejects(
    () => adapter.submitOrder(credentials, {
      symbol: 'SPY', side: 'BUY', type: 'MARKET', timeInForce: 'DAY',
      clientOrderId: 'crucible-test-005', notional: 50,
    }),
    (error: any) => /SUBMISSION_UNKNOWN/.test(error.message) && error.status === 503,
  );

  // Non-ambiguous broker errors must be surfaced without a reconciliation call.
  reset();
  handlers['/v2/orders'] = () => {
    throw new MockAlpacaExecutionError('insufficient buying power', 422);
  };
  await assert.rejects(
    () => adapter.submitOrder(credentials, {
      symbol: 'SPY', side: 'BUY', type: 'MARKET', timeInForce: 'DAY',
      clientOrderId: 'crucible-test-006', notional: 50,
    }),
    /insufficient buying power/,
  );
  assert.equal(calls.filter(call => call.path.startsWith('/v2/orders:by_client_order_id')).length, 0);

  // ── Account, position, quote and lookup mapping ───────────────────────────
  reset();
  handlers['/v2/account'] = () => ({
    id: 'acc-1', status: 'ACTIVE', equity: '100000.55', cash: '25000.25',
    buying_power: '40000.10', non_marginable_buying_power: '25000.25',
    daytrade_count: 2, pattern_day_trader: false, trading_blocked: false,
    multiplier: '2', account_type: 'margin',
  });
  const account = await adapter.getAccountState(credentials);
  assert.deepEqual(account, {
    equity: 100000.55,
    cash: 25000.25,
    buyingPower: 40000.1,
    nonMarginableBuyingPower: 25000.25,
    daytradeCount: 2,
    patternDayTrader: false,
    tradingBlocked: false,
    multiplier: 2,
    accountType: 'margin',
  });

  reset();
  handlers['/v2/positions'] = () => ([
    { symbol: 'spy', qty: '2.5', market_value: '1250.00', avg_entry_price: '499.12', side: 'long' },
    { symbol: 'TSLA', qty: '-1', market_value: '-220.50', avg_entry_price: '215.00', side: 'short' },
  ]);
  const positions = await adapter.getPositions(credentials);
  assert.equal(positions.length, 2);
  assert.deepEqual(positions[0], {
    symbol: 'SPY', quantity: 2.5, marketValue: 1250, averageEntryPrice: 499.12, side: 'long',
  });
  assert.deepEqual(positions[1], {
    symbol: 'TSLA', quantity: -1, marketValue: -220.5, averageEntryPrice: 215, side: 'short',
  });

  reset();
  handlers['/v2/stocks/SPY/bars/latest'] = () => ({ bar: { c: 501.25 } });
  assert.equal(await adapter.getLatestQuote(credentials, 'spy'), 501.25);
  assert.equal(calls[0].path, '/v2/stocks/SPY/bars/latest?feed=iex');

  reset();
  handlers['/v2/stocks/MISSING/bars/latest'] = () => ({ bar: undefined });
  await assert.rejects(() => adapter.getLatestQuote(credentials, 'MISSING'), /No reliable latest price/);

  reset();
  handlers['/v2/orders:by_client_order_id'] = () => ({
    id: 'order-7', client_order_id: 'crucible-test-007', symbol: 'SPY', status: 'filled',
    side: 'sell', type: 'limit', qty: '1', notional: null, filled_qty: '1', filled_avg_price: '499.99',
  });
  const byClientId = await adapter.getOrderByClientId(credentials, 'crucible-test-007');
  assert.equal(byClientId?.id, 'order-7');
  assert.equal(byClientId?.status, 'filled');
  assert.equal(byClientId?.normalizedStatus, 'FILLED');
  assert.equal(byClientId?.side, 'sell');
  assert.equal(byClientId?.normalizedSide, 'SELL');
  assert.equal(byClientId?.type, 'limit');
  assert.equal(byClientId?.normalizedType, 'LIMIT');
  assert.equal(byClientId?.filledAveragePrice, 499.99);

  reset();
  handlers['/v2/orders:by_client_order_id'] = () => { throw new MockAlpacaExecutionError('order not found', 404); };
  assert.equal(await adapter.getOrderByClientId(credentials, 'missing-order'), null);

  reset();
  handlers['/v2/orders/order-9'] = () => ({
    id: 'order-9', client_order_id: 'crucible-test-009', symbol: 'AGG', status: 'partially_filled',
    side: 'buy', type: 'market', qty: '4', notional: null, filled_qty: '1', filled_avg_price: '100.10',
  });
  const byId = await adapter.getOrderById(credentials, 'order-9');
  assert.equal(byId.id, 'order-9');
  assert.equal(byId.status, 'partially_filled');
  assert.equal(byId.normalizedStatus, 'PARTIALLY_FILLED');
  assert.equal(byId.filledQuantity, 1);

  // ── Registry ──────────────────────────────────────────────────────────────
  assert.equal(alpacaExecutionAdapter.broker, 'ALPACA');
  assert.equal(alpacaExecutionAdapter.supportsFractionalNotional, true);
  const registered = getUsBrokerAdapter('ALPACA');
  assert.equal(registered.broker, 'ALPACA');
  assert.equal(registered.supportsFractionalNotional, true);

  // Schwab, Tradier, and IBKR now have reviewed execution adapters and must resolve
  // through the same registry instead of failing closed as unimplemented.
  const schwab = getUsBrokerAdapter('SCHWAB');
  assert.equal(schwab.broker, 'SCHWAB');
  assert.equal(schwab.supportsFractionalNotional, false);
  const tradier = getUsBrokerAdapter('TRADIER');
  assert.equal(tradier.broker, 'TRADIER');
  const ibkr = getUsBrokerAdapter('IBKR');
  assert.equal(ibkr.broker, 'IBKR');
  assert.equal(ibkr.supportsFractionalNotional, true);
  assert.throws(
    () => getUsBrokerAdapter('ROBINHOOD'),
    (error: any) => error.code === 'US_BROKER_ADAPTER_UNKNOWN',
  );

  assert.equal(mapAlpacaOrder({ id: 'x', side: 'buy', status: 'new' }).normalizedStatus, 'NEW');
  console.log('PASS: Alpaca adapter payload construction, ambiguity reconciliation, normalized reads, and fail-closed broker registry.');
})().catch(error => { console.error(error); process.exitCode = 1; });
