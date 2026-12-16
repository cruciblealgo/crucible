/**
 * Offline universal kill-switch verification tests.
 * Run: npx tsx tests/test_audit_killswitch_executor.ts
 * No environment files, credentials, network, or live broker/database calls are used.
 */
import assert from 'node:assert/strict';

const USER_ID = 'offline-audit-user';
type Broker = 'ALPACA' | 'ANGELONE' | 'UPSTOX' | 'DHAN';
type Phase = 'orderPreRead' | 'cancel' | 'positionPreRead' | 'liquidate' | 'orderReconcile' | 'positionReconcile';
interface BrokerMock {
  orders: any[];
  positions: any[];
  remainingOrders: any[];
  remainingPositions: any[];
  failures: Partial<Record<Phase, Error>>;
  orderReads: number;
  positionReads: number;
}
interface AccountMock {
  broker_name: string;
  account_id: string;
  is_active: boolean;
  broker_metadata: Record<string, unknown>;
  credentials?: Record<string, string>;
}

let accounts: AccountMock[] = [];
let accountDiscoveryError: Error | undefined;
let paperPositionError: Error | undefined;
let paperDeploymentError: Error | undefined;
let activeBotError: Error | undefined;
let riskReadError: Error | undefined;
let riskWriteError: Error | undefined;
let paperPositions: any[] = [];
let paperDeployments: any[] = [];
let activeBots: any[] = [];
let paperLedgers: any[] = [];
let paperLedgerError: Error | undefined;
let paperOwnershipReadError: Error | undefined;
let riskUpserts = 0;
let alpacaBatchOverride: 'cancel' | 'liquidate' | undefined;
let dhanHttp200Rejection = false;
let runnerFailure = false;
const brokerMocks = new Map<Broker, BrokerMock>();
const requests: Array<{ url: string; method: string; body?: any }> = [];

function baseBrokerMock(orders: any[], positions: any[]): BrokerMock {
  return {
    orders, positions, remainingOrders: [], remainingPositions: [], failures: {},
    orderReads: 0, positionReads: 0,
  };
}

function reset(overrides: {
  accounts?: AccountMock[];
  paperPositions?: any[];
  paperDeployments?: any[];
  activeBots?: any[];
  paperLedgers?: any[];
  paperPositionError?: Error;
  paperDeploymentError?: Error;
  paperLedgerError?: Error;
  paperOwnershipReadError?: Error;
  activeBotError?: Error;
  riskReadError?: Error;
  riskWriteError?: Error;
  accountDiscoveryError?: Error;
  runnerFailure?: boolean;
} = {}) {
  accounts = overrides.accounts || [];
  paperPositions = overrides.paperPositions || [];
  paperDeployments = overrides.paperDeployments || [];
  activeBots = overrides.activeBots || [];
  paperLedgers = overrides.paperLedgers || [];
  paperPositionError = overrides.paperPositionError;
  paperDeploymentError = overrides.paperDeploymentError;
  paperLedgerError = overrides.paperLedgerError;
  paperOwnershipReadError = overrides.paperOwnershipReadError;
  activeBotError = overrides.activeBotError;
  riskReadError = overrides.riskReadError;
  riskWriteError = overrides.riskWriteError;
  accountDiscoveryError = overrides.accountDiscoveryError;
  riskUpserts = 0;
  brokerMocks.clear();
  requests.length = 0;
  alpacaBatchOverride = undefined;
  dhanHttp200Rejection = false;
  runnerFailure = overrides.runnerFailure || false;
  delete process.env.BACKTEST_RUNNER_URL;
  delete process.env.GCP_BACKTEST_SERVICE_URL;
  delete process.env.BACKTEST_RUNNER_SECRET;
  if (runnerFailure) {
    process.env.BACKTEST_RUNNER_URL = 'https://runner.offline.invalid';
    process.env.BACKTEST_RUNNER_SECRET = 'offline-runner-secret';
  }
}

function matches(filters: Record<string, unknown>, row: any): boolean {
  return Object.entries(filters).every(([key, value]) => Array.isArray(value) ? value.includes(row[key]) : row[key] === value);
}

function tableQuery(table: string, operation: 'select' | 'update' | 'upsert', body?: any) {
  const filters: Record<string, unknown> = {};
  const finish = async (mutate = false): Promise<any> => {
    if (table === 'user_risk_limits') {
      if (operation === 'select') return { data: { blocked_symbols: [] }, error: riskReadError || null };
      riskUpserts++;
      return { data: null, error: riskWriteError || null };
    }
    if (table === 'active_bots') {
      if (operation === 'select') {
        if (paperOwnershipReadError && Object.keys(filters).length === 1) return { data: null, error: paperOwnershipReadError };
        return { data: activeBots.filter((row) => matches(filters, row)).map((row) => ({ id: row.id })), error: null };
      }
      if (activeBotError) return { data: null, error: activeBotError };
      const changed = activeBots.filter((row) => matches(filters, row));
      if (mutate) {
        for (const row of changed) Object.assign(row, body);
        return { data: changed.map((row) => ({ id: row.id })), error: null };
      }
      return { data: null, error: null };
    }
    if (table === 'live_positions') {
      if (operation === 'select') {
        return { data: paperPositions.filter((row) => matches(filters, row)).map((row) => ({ id: row.id })), error: null };
      }
      if (paperPositionError) return { data: null, error: paperPositionError };
      const changed = paperPositions.filter((row) => matches(filters, row));
      if (mutate) {
        for (const row of changed) Object.assign(row, body);
        return { data: changed.map((row) => ({ id: row.id })), error: null };
      }
    }
    if (table === 'deployments') {
      if (operation === 'select') {
        if (paperOwnershipReadError && Object.keys(filters).length === 1) return { data: null, error: paperOwnershipReadError };
        return { data: paperDeployments.filter((row) => matches(filters, row)).map((row) => ({ id: row.id })), error: null };
      }
      if (paperDeploymentError) return { data: null, error: paperDeploymentError };
      const changed = paperDeployments.filter((row) => matches(filters, row));
      if (mutate) {
        for (const row of changed) Object.assign(row, body);
        return { data: changed.map((row) => ({ id: row.id })), error: null };
      }
    }
    if (table === 'paper_ledgers') {
      if (operation === 'select') {
        return {
          data: paperLedgers.filter((row) => matches(filters, row)).map((row) => ({ bot_id: row.bot_id, open_positions: row.open_positions })),
          error: paperLedgerError || null,
        };
      }
      if (paperLedgerError) return { data: null, error: paperLedgerError };
      const changed = paperLedgers.filter((row) => matches(filters, row));
      if (mutate) {
        for (const row of changed) Object.assign(row, body);
        return { data: changed.map((row) => ({ bot_id: row.bot_id })), error: null };
      }
    }
    throw new Error(`Unexpected offline database operation: ${table}/${operation}`);
  };

  const builder: any = {
    eq(column: string, value: unknown) { filters[column] = value; return builder; },
    in(column: string, values: unknown[]) { filters[column] = values; return builder; },
    maybeSingle() { return finish(); },
    select() {
      // Supabase update().select() is terminal; read select().eq() is a query builder.
      if (operation === 'update') return finish(true);
      return builder;
    },
    then(resolve: (value: any) => unknown, reject: (reason: any) => unknown) {
      return finish().then(resolve, reject);
    },
  };
  return builder;
}

const serviceClient = {
  from(table: string) {
    return {
      select: () => tableQuery(table, 'select'),
      update: (body: any) => tableQuery(table, 'update', body),
      upsert: (body: any) => tableQuery(table, 'upsert', body),
    };
  },
};

const servicePath = require.resolve('../src/lib/supabase/service');
require.cache[servicePath] = {
  id: servicePath, filename: servicePath, loaded: true,
  exports: { createServiceClient: () => serviceClient },
} as any;
const vaultPath = require.resolve('../src/lib/credential-vault');
require.cache[vaultPath] = {
  id: vaultPath, filename: vaultPath, loaded: true,
  exports: {
    credentialVault: {
      async getAllAccounts(userId: string) {
        assert.equal(userId, USER_ID);
        if (accountDiscoveryError) throw accountDiscoveryError;
        return accounts;
      },
      async decryptCredentials(account: AccountMock) {
        return account.credentials || {
          api_key: 'offline-key', api_secret: 'offline-secret', access_token: 'offline-token', client_id: account.account_id,
        };
      },
    },
  },
} as any;
const safetyPath = require.resolve('../src/lib/pretrade-safety-gate');
require.cache[safetyPath] = {
  id: safetyPath, filename: safetyPath, loaded: true,
  exports: { ALL_TRADING_HALTED: '*ALL_TRADING_HALTED*' },
} as any;
const developerCredentialsPath = require.resolve('../src/lib/broker-credentials-store');
require.cache[developerCredentialsPath] = {
  id: developerCredentialsPath, filename: developerCredentialsPath, loaded: true,
  exports: { getBrokerDeveloperCredentials: () => ({ apiKey: 'offline-developer-key' }) },
} as any;

function json(data: any, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

function failureResponse(error: Error): Response {
  return json({ status: false, message: error.message }, 500);
}

function alpacaFetch(url: string, method: string, mock: BrokerMock): Response {
  if (url.endsWith('/v2/orders?status=open&limit=500') && method === 'GET') {
    mock.orderReads++;
    const failure = mock.failures[mock.orderReads === 1 ? 'orderPreRead' : 'orderReconcile'];
    if (failure) return failureResponse(failure);
    return json(mock.orderReads === 1 ? mock.orders : mock.remainingOrders);
  }
  if (url.endsWith('/v2/orders') && method === 'DELETE') {
    if (mock.failures.cancel) return failureResponse(mock.failures.cancel);
    if (alpacaBatchOverride === 'cancel') return json([{ id: 'order-1', status: 500, body: { message: 'HTTP batch item rejected' } }]);
    return json(mock.orders.map((order) => ({ id: order.id, status: 200, body: { id: order.id } })));
  }
  if (url.endsWith('/v2/positions') && method === 'GET') {
    mock.positionReads++;
    const failure = mock.failures[mock.positionReads === 1 ? 'positionPreRead' : 'positionReconcile'];
    if (failure) return failureResponse(failure);
    return json(mock.positionReads === 1 ? mock.positions : mock.remainingPositions);
  }
  if (url.endsWith('/v2/positions?cancel_orders=true') && method === 'DELETE') {
    if (mock.failures.liquidate) return failureResponse(mock.failures.liquidate);
    return json(mock.positions.map((position) => ({ symbol: position.symbol, status: 200, body: { symbol: position.symbol } })));
  }
  throw new Error(`Unexpected Alpaca request: ${method} ${url}`);
}

function angelFetch(url: string, method: string, mock: BrokerMock): Response {
  if (url.endsWith('/getOrderBook')) {
    mock.orderReads++;
    const failure = mock.failures[mock.orderReads === 1 ? 'orderPreRead' : 'orderReconcile'];
    if (failure) return failureResponse(failure);
    return json({ status: true, message: 'SUCCESS', data: mock.orderReads === 1 ? mock.orders : mock.remainingOrders });
  }
  if (url.endsWith('/cancelOrder')) {
    if (mock.failures.cancel) return json({ status: false, message: mock.failures.cancel.message, errorcode: 'AB1004' });
    return json({ status: true, message: 'SUCCESS', data: { orderid: 'offline-order' } });
  }
  if (url.endsWith('/getPosition')) {
    mock.positionReads++;
    const failure = mock.failures[mock.positionReads === 1 ? 'positionPreRead' : 'positionReconcile'];
    if (failure) return failureResponse(failure);
    return json({ status: true, message: 'SUCCESS', data: mock.positionReads === 1 ? mock.positions : mock.remainingPositions });
  }
  if (url.endsWith('/placeOrder')) {
    if (mock.failures.liquidate) return json({ status: false, message: mock.failures.liquidate.message, errorcode: 'AB1005' });
    return json({ status: true, message: 'SUCCESS', data: { orderid: 'offline-close' } });
  }
  throw new Error(`Unexpected AngelOne request: ${method} ${url}`);
}

function upstoxFetch(url: string, method: string, mock: BrokerMock): Response {
  if (url.endsWith('/order/retrieve-all')) {
    mock.orderReads++;
    const failure = mock.failures[mock.orderReads === 1 ? 'orderPreRead' : 'orderReconcile'];
    if (failure) return failureResponse(failure);
    return json({ status: 'success', data: mock.orderReads === 1 ? mock.orders : mock.remainingOrders });
  }
  if (url.endsWith('/order/multi/cancel')) {
    if (mock.failures.cancel) return json({ status: 'error', errors: [{ message: mock.failures.cancel.message }] });
    return json({ status: 'success', data: {} });
  }
  if (url.endsWith('/portfolio/short-term-positions')) {
    mock.positionReads++;
    const failure = mock.failures[mock.positionReads === 1 ? 'positionPreRead' : 'positionReconcile'];
    if (failure) return failureResponse(failure);
    return json({ status: 'success', data: mock.positionReads === 1 ? mock.positions : mock.remainingPositions });
  }
  if (url.endsWith('/order/place')) {
    if (mock.failures.liquidate) return json({ status: 'error', errors: [{ message: mock.failures.liquidate.message }] });
    return json({ status: 'success', data: { order_id: 'offline-close' } });
  }
  throw new Error(`Unexpected Upstox request: ${method} ${url}`);
}

function dhanFetch(url: string, method: string, mock: BrokerMock): Response {
  if (url.endsWith('/v2/orders') && method === 'GET') {
    mock.orderReads++;
    const failure = mock.failures[mock.orderReads === 1 ? 'orderPreRead' : 'orderReconcile'];
    if (failure) return failureResponse(failure);
    return json(mock.orderReads === 1 ? mock.orders : mock.remainingOrders);
  }
  if (/\/v2\/orders\/[^/]+$/.test(url) && method === 'DELETE') {
    if (mock.failures.cancel) return failureResponse(mock.failures.cancel);
    return json({ orderId: 'offline-order', orderStatus: 'CANCELLED' });
  }
  if (url.endsWith('/v2/positions') && method === 'GET') {
    mock.positionReads++;
    const failure = mock.failures[mock.positionReads === 1 ? 'positionPreRead' : 'positionReconcile'];
    if (failure) return failureResponse(failure);
    return json(mock.positionReads === 1 ? mock.positions : mock.remainingPositions);
  }
  if (url.endsWith('/v2/orders') && method === 'POST') {
    if (mock.failures.liquidate) return failureResponse(mock.failures.liquidate);
    if (dhanHttp200Rejection) return json({ orderId: 'offline-close', orderStatus: 'REJECTED', message: 'HTTP 200 rejection' });
    return json({ orderId: 'offline-close', orderStatus: 'TRANSIT' });
  }
  throw new Error(`Unexpected Dhan request: ${method} ${url}`);
}

global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  const method = init?.method || 'GET';
  if (url.includes('/internal/kill-switch')) return json({ success: false, error: 'offline runner failure' }, 503);
  requests.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
  if (url.includes('alpaca.markets')) return alpacaFetch(url, method, brokerMocks.get('ALPACA')!);
  if (url.includes('angelbroking.com')) return angelFetch(url, method, brokerMocks.get('ANGELONE')!);
  if (url.includes('upstox.com')) return upstoxFetch(url, method, brokerMocks.get('UPSTOX')!);
  if (url.includes('dhan.co')) return dhanFetch(url, method, brokerMocks.get('DHAN')!);
  throw new Error(`Refusing unexpected/live URL in offline test: ${url}`);
}) as typeof fetch;

const brokerFixtures: Record<Broker, { order: any; position: any }> = {
  ALPACA: {
    order: { id: 'order-1', status: 'open' },
    position: { symbol: 'AAPL', qty: '5' },
  },
  ANGELONE: {
    order: { orderid: 'order-1', status: 'open', variety: 'NORMAL' },
    position: { tradingsymbol: 'NIFTY', symboltoken: '1', netqty: '5', exchange: 'NFO' },
  },
  UPSTOX: {
    order: { order_id: 'order-1', status: 'open' },
    position: { instrument_token: 'NSE_FO|1', quantity: 5, product: 'I' },
  },
  DHAN: {
    order: { orderId: 'order-1', orderStatus: 'PENDING' },
    position: { securityId: '1', netQty: 5, exchangeSegment: 'NSE_FNO', productType: 'INTRADAY' },
  },
};

async function run() {
  const { executeUniversalKillSwitch } = await import('../src/lib/broker-killswitch-executor');

  for (const broker of Object.keys(brokerFixtures) as Broker[]) {
    const fixture = brokerFixtures[broker];
    const configure = (scenario: 'preRead' | 'cancel' | 'remaining' | 'success') => {
      const mock = baseBrokerMock([{ ...fixture.order }], [{ ...fixture.position }]);
      if (scenario === 'preRead') mock.failures.orderPreRead = new Error('offline order pre-read unavailable');
      if (scenario === 'cancel') mock.failures.cancel = new Error('offline cancellation rejected');
      if (scenario === 'remaining') mock.remainingPositions = [{ ...fixture.position }];
      brokerMocks.set(broker, mock);
      reset({
        accounts: [{ broker_name: broker, account_id: `${broker}-ACCOUNT`, is_active: true, broker_metadata: {} }],
        paperPositions: [{ id: 'paper-position', user_id: USER_ID, status: 'OPEN' }],
        paperDeployments: [{ id: 'paper-deployment', user_id: USER_ID, status: 'ACTIVE' }],
      });
      // reset clears broker mocks, so install the configured mock after it.
      brokerMocks.set(broker, mock);
    };

    configure('preRead');
    let report = await executeUniversalKillSwitch(USER_ID);
    let result = report.brokerResults.find((entry) => entry.broker === broker)!;
    assert.equal(report.overallSuccess, false, `${broker}: pre-read failure must fail overall`);
    assert.equal(result.success, false, `${broker}: pre-read failure must fail broker`);
    assert.equal(result.verification?.ordersVerified, false);
    assert.match(result.error || '', /pre-read/i);

    configure('cancel');
    report = await executeUniversalKillSwitch(USER_ID);
    result = report.brokerResults.find((entry) => entry.broker === broker)!;
    assert.equal(report.overallSuccess, false, `${broker}: cancel failure must fail overall`);
    assert.equal(result.success, false, `${broker}: cancel failure must fail even when a later read is empty`);
    assert.equal(result.verification?.ordersVerified, false);
    assert.equal(result.ordersCancelled, 0, `${broker}: failed cancellation is not a confirmed outcome`);
    assert.match(result.error || '', /cancel/i);

    configure('remaining');
    report = await executeUniversalKillSwitch(USER_ID);
    result = report.brokerResults.find((entry) => entry.broker === broker)!;
    assert.equal(report.overallSuccess, false, `${broker}: accepted close with remaining exposure must fail overall`);
    assert.equal(result.success, false, `${broker}: accepted close request is not confirmed flat`);
    assert.equal(result.verification?.positionsVerified, false);
    assert.equal(result.positionsFlattened, 0, `${broker}: remaining exposure cannot count as flattened`);
    assert.match(result.error || '', /remain open/i);
    assert.ok(requests.some((request) => request.method === 'POST' && /place|orders/.test(request.url)) || broker === 'ALPACA');

    configure('success');
    report = await executeUniversalKillSwitch(USER_ID);
    result = report.brokerResults.find((entry) => entry.broker === broker)!;
    assert.equal(result.success, true, `${broker}: successful reconciliation should succeed: ${result.error}`);
    assert.equal(result.verification?.ordersVerified, true);
    assert.equal(result.verification?.positionsVerified, true);
    assert.equal(result.ordersCancelled, 1);
    assert.equal(result.positionsFlattened, 1);
    assert.ok(result.verification?.details.some((detail) => /zero/i.test(detail)));
    assert.equal(report.overallSuccess, true, `${broker}: paper and broker both reconciled successfully`);
    assert.equal(report.totalOrdersCancelled, 2, 'one broker order plus one confirmed paper deployment halt');
    assert.equal(report.totalPositionsFlattened, 2, 'one broker position plus one confirmed paper close');
    assert.equal(report.deploymentsHalted, 1);
    assert.equal(riskUpserts, 2);
    console.log(`PASS: ${broker} pre-read failure, cancel failure, accepted-but-open liquidation, and success reconciliation`);
  }

  // A position pre-read failure must independently fail even with no orders.
  reset({ accounts: [{ broker_name: 'ALPACA', account_id: 'A1', is_active: true, broker_metadata: {} }] });
  const positionReadFailure = baseBrokerMock([], [brokerFixtures.ALPACA.position]);
  positionReadFailure.failures.positionPreRead = new Error('position endpoint unavailable');
  brokerMocks.set('ALPACA', positionReadFailure);
  let report = await executeUniversalKillSwitch(USER_ID);
  assert.equal(report.overallSuccess, false);
  assert.equal(report.brokerResults.find((entry) => entry.broker === 'ALPACA')?.verification?.positionsVerified, false);

  // No configured account is an explicit no-op, never a claim that all brokers are flat.
  reset();
  report = await executeUniversalKillSwitch(USER_ID);
  assert.equal(report.overallSuccess, false);
  assert.equal(report.noOp, true);
  const noAccount = report.brokerResults.find((entry) => entry.broker === 'NO_BROKER_ACCOUNT')!;
  assert.equal(noAccount.success, false);
  assert.match(noAccount.error || '', /no active configured broker/i);
  assert.equal(report.totalOrdersCancelled, 0);
  assert.equal(report.totalPositionsFlattened, 0);

  // Unsupported brokers fail in place; no request may be routed to another integration.
  reset({ accounts: [{ broker_name: 'UNSUPPORTED_BROKER', account_id: 'U1', is_active: true, broker_metadata: {} }] });
  report = await executeUniversalKillSwitch(USER_ID);
  assert.equal(report.overallSuccess, false);
  assert.match(report.brokerResults.find((entry) => entry.broker === 'UNSUPPORTED_BROKER')?.error || '', /no verified kill-switch integration/i);
  assert.equal(requests.length, 0);

  // Account discovery and persistence failures are returned as incomplete reports.
  reset({ accountDiscoveryError: new Error('offline vault unavailable') });
  report = await executeUniversalKillSwitch(USER_ID);
  assert.equal(report.overallSuccess, false);
  assert.match(report.brokerResults.find((entry) => entry.broker === 'ACCOUNT_DISCOVERY')?.error || '', /discovery failed/i);
  reset({ riskWriteError: new Error('offline risk write failed') });
  report = await executeUniversalKillSwitch(USER_ID);
  assert.equal(report.overallSuccess, false);
  assert.equal(report.brokerResults.filter((entry) => entry.broker === 'RISK_STATE').length, 2);
  reset({ activeBotError: new Error('offline active bot update failed') });
  report = await executeUniversalKillSwitch(USER_ID);
  assert.equal(report.overallSuccess, false);
  assert.match(report.brokerResults.find((entry) => entry.broker === 'RISK_STATE')?.error || '', /active bots/i);

  // Paper outcomes and deployment counts come only from successful DB row confirmations.
  reset({
    paperPositions: [{ id: 'paper-position', user_id: USER_ID, status: 'OPEN' }],
    paperDeployments: [{ id: 'paper-deployment', user_id: USER_ID, status: 'ACTIVE' }],
    paperPositionError: new Error('offline paper position update failed'),
    paperDeploymentError: new Error('offline paper deployment update failed'),
  });
  report = await executeUniversalKillSwitch(USER_ID);
  const paperFailure = report.brokerResults.find((entry) => entry.broker === 'PAPER_TRADING')!;
  assert.equal(paperFailure.success, false);
  assert.equal(paperFailure.ordersCancelled, 0);
  assert.equal(paperFailure.positionsFlattened, 0);
  assert.equal(report.deploymentsHalted, 0);
  assert.match(paperFailure.error || '', /position close failed/i);
  assert.match(paperFailure.error || '', /deployment halt failed/i);
  assert.match(paperFailure.error || '', /remain OPEN/i);
  assert.match(paperFailure.error || '', /remain ACTIVE/i);

  reset({
    paperPositions: [{ id: 'paper-position', user_id: USER_ID, status: 'OPEN' }],
    paperDeployments: [{ id: 'paper-deployment', user_id: USER_ID, status: 'ACTIVE' }],
  });
  report = await executeUniversalKillSwitch(USER_ID);
  const paperSuccess = report.brokerResults.find((entry) => entry.broker === 'PAPER_TRADING')!;
  assert.equal(paperSuccess.success, true);
  assert.equal(paperSuccess.ordersCancelled, 1);
  assert.equal(paperSuccess.positionsFlattened, 1);
  assert.equal(paperSuccess.verification?.ordersVerified, true);
  assert.equal(paperSuccess.verification?.positionsVerified, true);
  assert.equal(paperPositions[0].status, 'CLOSED');
  assert.equal(paperDeployments[0].status, 'PAUSED');
  assert.equal(paperDeployments[0].pause_reason, 'KILL_SWITCH');

  // A rejected per-item Alpaca batch result cannot be hidden by HTTP 200 and empty later reads.
  reset({ accounts: [{ broker_name: 'ALPACA', account_id: 'A2', is_active: true, broker_metadata: {} }] });
  brokerMocks.set('ALPACA', baseBrokerMock([brokerFixtures.ALPACA.order], []));
  alpacaBatchOverride = 'cancel';
  report = await executeUniversalKillSwitch(USER_ID);
  assert.equal(report.overallSuccess, false);
  assert.equal(report.brokerResults.find((entry) => entry.broker === 'ALPACA')?.success, false);
  assert.match(report.brokerResults.find((entry) => entry.broker === 'ALPACA')?.error || '', /rejected cancellation/i);
  console.log('PASS: no-account fail-closed no-op, unsupported broker isolation, discovery/persistence failures, paper DB outcomes, and HTTP-200 batch rejection');

  reset({ accounts: [{ broker_name: 'DHAN', account_id: 'D2', is_active: true, broker_metadata: {} }] });
  brokerMocks.set('DHAN', baseBrokerMock([], [brokerFixtures.DHAN.position]));
  dhanHttp200Rejection = true;
  report = await executeUniversalKillSwitch(USER_ID);
  assert.equal(report.overallSuccess, false);
  assert.equal(report.brokerResults.find((entry) => entry.broker === 'DHAN')?.success, false);
  assert.match(report.brokerResults.find((entry) => entry.broker === 'DHAN')?.error || '', /liquidation.*failed/i);

  reset({ accounts: [{ broker_name: 'ANGELONE', account_id: 'A3', is_active: true, broker_metadata: {} }] });
  brokerMocks.set('ANGELONE', baseBrokerMock([], [{ ...brokerFixtures.ANGELONE.position, netqty: null }]));
  report = await executeUniversalKillSwitch(USER_ID);
  assert.equal(report.overallSuccess, false);
  assert.match(report.brokerResults.find((entry) => entry.broker === 'ANGELONE')?.error || '', /invalid net quantity/i);
  assert.equal(requests.some((request) => request.url.endsWith('/placeOrder')), false);
  console.log('PASS: Dhan HTTP-200 rejection and null-quantity exposure cannot report success');

  reset({
    activeBots: [{ id: 'paper-deployment', user_id: USER_ID, status: 'ACTIVE' }],
    paperLedgers: [{ bot_id: 'paper-deployment', open_positions: 3 }],
    paperLedgerError: new Error('offline paper ledger update failed'),
  });
  report = await executeUniversalKillSwitch(USER_ID);
  assert.equal(report.overallSuccess, false);
  assert.match(report.brokerResults.find((entry) => entry.broker === 'PAPER_TRADING')?.error || '', /ledger liquidation failed/i);

  reset({ runnerFailure: true });
  report = await executeUniversalKillSwitch(USER_ID);
  assert.equal(report.overallSuccess, false);
  assert.equal(report.brokerResults.find((entry) => entry.broker === 'PAPER_RUNNER')?.success, false);
  assert.match(report.brokerResults.find((entry) => entry.broker === 'PAPER_RUNNER')?.error || '', /GCP_INCOMPLETE/);
  console.log('PASS: paper ledger and runner failures prevent overall success');
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
