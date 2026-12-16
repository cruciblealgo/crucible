/**
 * Offline paper-scoping and reconciliation coverage.
 * Run: npx tsx tests/test_audit_halt_coverage_executor.ts
 */
import assert from 'node:assert/strict';

const USER_ID = 'offline-halt-coverage-user';
type Row = Record<string, any>;
const ACTIVE = ['ACTIVE', 'RUNNING', 'QUEUED', 'INITIALIZING', 'PENDING'];
const stores: Record<string, Row[]> = {};
let accounts: Row[] = [];
let runnerResponse: Response | undefined;
let rejectRunner = false;
let failure: { table: string; operation: string; error: any } | undefined;
const operations: Array<{ table: string; operation: string; body?: any; filters: Record<string, any> }> = [];
const runnerRequests: Array<{ url: string; init: RequestInit }> = [];

function matches(filters: Record<string, any>, row: Row): boolean {
  return Object.entries(filters).every(([key, value]) => Array.isArray(value) ? value.includes(row[key]) : row[key] === value);
}

function query(table: string, operation: string, body?: Row) {
  const filters: Record<string, any> = {};
  let columns = '*';
  const finish = async (mutate = false): Promise<any> => {
    operations.push({ table, operation, body, filters: { ...filters } });
    if (failure?.table === table && failure.operation === operation) return { data: null, error: failure.error };
    if (!stores[table]) {
      return { data: null, error: { code: '42P01', message: `relation \"public.${table}\" does not exist` } };
    }
    const rows = stores[table].filter((row) => matches(filters, row));
    if (operation === 'select' || operation === 'maybeSingle') {
      const projected = rows.map((row) => columns === '*' ? { ...row } : Object.fromEntries(columns.split(',').map((field) => [field.trim(), row[field.trim()]])));
      return { data: operation === 'maybeSingle' ? projected[0] || null : projected, error: null };
    }
    if (operation === 'upsert') return { data: null, error: null };
    if (mutate) {
      for (const row of rows) Object.assign(row, body);
      return { data: rows.map((row) => ({ id: row.id, bot_id: row.bot_id })), error: null };
    }
    return { data: null, error: null };
  };
  const builder: any = {
    eq(column: string, value: any) { filters[column] = value; return builder; },
    in(column: string, value: any[]) { filters[column] = value; return builder; },
    select(selected = '*') {
      columns = selected;
      if (operation === 'update') return finish(true);
      return builder;
    },
    maybeSingle() { return finish(); },
    then(resolve: (value: any) => unknown, reject: (reason: any) => unknown) { return finish().then(resolve, reject); },
  };
  return builder;
}

const serviceClient = {
  from(table: string) {
    return {
      select: (columns?: string) => query(table, 'select').select(columns),
      update: (body: Row) => query(table, 'update', body),
      upsert: (body: Row) => query(table, 'upsert', body),
    };
  },
};

for (const [path, exports] of [
  ['../src/lib/supabase/service', { createServiceClient: () => serviceClient }],
  ['../src/lib/credential-vault', {
    credentialVault: {
      async getAllAccounts() {
        return [...accounts];
      },
      async decryptCredentials() {
        return { api_key: 'offline-key', api_secret: 'offline-secret' };
      },
    },
  }],
  ['../src/lib/pretrade-safety-gate', { ALL_TRADING_HALTED: '*ALL_TRADING_HALTED*' }],
  ['../src/lib/broker-credentials-store', { getBrokerDeveloperCredentials: () => ({ apiKey: 'offline' }) }],
] as const) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (!url.includes('/internal/kill-switch')) {
    throw new Error(`Offline test refused a live broker request: ${url}`);
  }
  runnerRequests.push({ url, init: init || {} });
  if (rejectRunner) throw new Error('offline runner unavailable');
  return runnerResponse || Response.json({ success: true, remaining_positions: 0, remaining_workers: 0 });
}) as typeof fetch;

function reset(config: { missing?: string[]; failure?: typeof failure; runner?: 'verified' | 'absent' | 'partial' } = {}) {
  delete process.env.GCP_BACKTEST_SERVICE_URL;
  delete process.env.BACKTEST_RUNNER_URL;
  delete process.env.BACKTEST_RUNNER_SECRET;
  if (config.runner !== 'absent') {
    process.env.BACKTEST_RUNNER_URL = 'https://runner.offline.invalid/';
    process.env.BACKTEST_RUNNER_SECRET = 'offline-runner-secret';
  }
  if (config.runner === 'partial') delete process.env.BACKTEST_RUNNER_SECRET;
  runnerResponse = Response.json({ success: true, remaining_positions: 0, remaining_workers: 0 });
  rejectRunner = false;
  runnerRequests.length = 0;
  accounts = [{ broker_name: 'ALPACA', account_id: 'PAPER-FIXTURE', is_active: true, broker_metadata: {} }];
  for (const key of Object.keys(stores)) delete stores[key];
  const missing = new Set(config.missing || []);
  const install = (name: string, rows: Row[]) => { if (!missing.has(name)) stores[name] = rows; };
  install('user_risk_limits', []);
  install('live_positions', [{ id: 'position-1', user_id: USER_ID, status: 'OPEN' }]);
  install('active_bots', [
    { id: 'bot-1', user_id: USER_ID, status: 'RUNNING', mode: 'PAPER' },
    { id: 'other-user-bot', user_id: 'other-user', status: 'ACTIVE', mode: 'PAPER' },
  ]);
  install('deployments', [{ id: 'deployment-1', user_id: USER_ID, status: 'ACTIVE' }]);
  install('paper_ledgers', [
    { bot_id: 'bot-1', open_positions: 4, current_balance: 12345 },
    { bot_id: 'other-user-bot', open_positions: 9, current_balance: 999 },
  ]);
  failure = config.failure;
  operations.length = 0;
}

async function run() {
  const { executeUniversalKillSwitch } = await import('../src/lib/broker-killswitch-executor');

  reset();
  let report = await executeUniversalKillSwitch(USER_ID, 'PAPER');
  assert.equal(report.overallSuccess, true, report.brokerResults.map((result) => result.error).join('\n'));
  assert.equal(stores.live_positions[0].status, 'CLOSED');
  assert.equal(stores.active_bots[0].status, 'PAUSED');
  assert.equal(stores.active_bots[0].pause_reason, 'KILL_SWITCH');
  assert.equal(stores.deployments[0].status, 'PAUSED');
  assert.equal(stores.deployments[0].pause_reason, 'KILL_SWITCH');
  assert.equal(stores.paper_ledgers[0].open_positions, 0);
  assert.equal(stores.paper_ledgers[0].current_balance, 12345, 'liquidation must not invent cash accounting');
  assert.equal(stores.active_bots[1].status, 'ACTIVE', 'another tenant must not be changed');
  assert.equal(stores.paper_ledgers[1].open_positions, 9, 'another tenant ledger must not be changed');
  assert.ok(operations.some((operation) => operation.table === 'paper_ledgers' && operation.operation === 'update'
    && Object.keys(operation.body).join(',') === 'open_positions'), 'only the inspected ledger exposure field may be written');
  console.log('PASS: paper reconciliation uses safe fields, pauses active states, and preserves other tenants');

  reset();
  report = await executeUniversalKillSwitch(USER_ID, 'ALPACA');
  assert.equal(report.brokerResults.some((result) => result.broker === 'PAPER_TRADING'), false);
  for (const table of ['live_positions', 'active_bots', 'deployments', 'paper_ledgers']) {
    assert.equal(operations.some((operation) => operation.table === table && operation.operation === 'update'), false, `${table} must be out of scope`);
  }
  assert.equal(stores.live_positions[0].status, 'OPEN');
  assert.equal(stores.active_bots[0].status, 'RUNNING');
  assert.equal(stores.deployments[0].status, 'ACTIVE');
  assert.equal(stores.paper_ledgers[0].open_positions, 4);
  console.log('PASS: a named broker never causes paper/all-account effects');

  reset({ missing: ['active_bots', 'deployments', 'paper_ledgers'] });
  report = await executeUniversalKillSwitch(USER_ID, 'PAPER');
  assert.equal(report.overallSuccess, true, report.brokerResults.map((result) => result.error).join('\n'));
  console.log('PASS: absent optional legacy stores are explicitly skipped');

  reset({ failure: { table: 'paper_ledgers', operation: 'update', error: new Error('offline ledger update denied') } });
  report = await executeUniversalKillSwitch(USER_ID, 'PAPER');
  assert.equal(report.overallSuccess, false);
  const ledgerFailure = report.brokerResults.find((result) => result.broker === 'PAPER_TRADING')!;
  assert.equal(ledgerFailure.verification?.positionsVerified, false);
  assert.match(ledgerFailure.error || '', /ledger liquidation failed/i);
  assert.equal(stores.paper_ledgers[0].open_positions, 4);
  console.log('PASS: an existing paper_ledgers update error prevents success');

  reset({ failure: { table: 'paper_ledgers', operation: 'select', error: new Error('offline ledger read denied') } });
  report = await executeUniversalKillSwitch(USER_ID, 'PAPER');
  assert.equal(report.overallSuccess, false);
  assert.match(report.brokerResults.find((result) => result.broker === 'PAPER_TRADING')?.error || '', /ledger reconciliation failed/i);
  console.log('PASS: an existing paper_ledgers read error prevents success');

  reset({ failure: { table: 'active_bots', operation: 'select', error: new Error('offline bot ownership read failed') } });
  report = await executeUniversalKillSwitch(USER_ID, 'PAPER');
  assert.equal(report.overallSuccess, false);
  assert.equal(stores.paper_ledgers[0].open_positions, 4, 'failed ownership discovery must not broaden ledger updates');
  console.log('PASS: bot ownership read errors fail closed without touching ledgers');

  reset();
  stores.deployments.push({ id: 'remaining', user_id: USER_ID, status: 'ACTIVE' });
  failure = {
    table: 'deployments', operation: 'update',
    error: { code: '42501', message: 'offline deployment update denied' },
  };
  report = await executeUniversalKillSwitch(USER_ID, 'PAPER');
  assert.equal(report.overallSuccess, false);
  assert.match(report.brokerResults.find((result) => result.broker === 'PAPER_TRADING')?.error || '', /deployment halt failed/i);
  console.log('PASS: existing deployment errors cannot be hidden by an empty read');

  reset();
  report = await executeUniversalKillSwitch(USER_ID, 'PAPER');
  assert.equal(report.overallSuccess, true);
  assert.equal(runnerRequests.length, 1);
  assert.equal(runnerRequests[0].url, 'https://runner.offline.invalid/internal/kill-switch');
  const headers = new Headers(runnerRequests[0].init.headers);
  assert.equal(headers.get('X-Service-Auth'), 'offline-runner-secret');
  assert.equal(headers.get('Authorization'), 'Bearer offline-runner-secret');
  assert.equal(headers.get('X-User-ID'), USER_ID);
  assert.equal(headers.has('X-KillSwitch-Auth'), false);
  assert.ok(!String(runnerRequests[0].init.body).includes('credentials'));
  assert.equal(report.brokerResults.find((result) => result.broker === 'PAPER_RUNNER')?.success, true);
  console.log('PASS: the shared executor uses only the authenticated internal runner contract');

  reset({ runner: 'absent' });
  report = await executeUniversalKillSwitch(USER_ID, 'PAPER');
  assert.equal(report.overallSuccess, true, 'an explicitly absent runner is not a configured execution scope');
  assert.equal(runnerRequests.length, 0);

  reset({ runner: 'partial' });
  report = await executeUniversalKillSwitch(USER_ID, 'PAPER');
  assert.equal(report.overallSuccess, false);
  assert.equal(runnerRequests.length, 0);
  assert.equal(report.brokerResults.find((result) => result.broker === 'PAPER_RUNNER')?.success, false);
  console.log('PASS: only a fully absent runner is skipped; partial configuration fails closed');

  for (const scenario of ['missing-count', 'remaining', 'http', 'network'] as const) {
    reset();
    if (scenario === 'missing-count') runnerResponse = Response.json({ success: true, remaining_positions: 0 });
    if (scenario === 'remaining') runnerResponse = Response.json({ success: true, remaining_positions: 1, remaining_workers: 0 });
    if (scenario === 'http') runnerResponse = Response.json({ success: false, error: 'offline rejected' }, { status: 503 });
    if (scenario === 'network') rejectRunner = true;
    report = await executeUniversalKillSwitch(USER_ID, 'PAPER');
    assert.equal(report.overallSuccess, false, `${scenario}: runner failure must prevent overall success`);
    assert.equal(report.brokerResults.find((result) => result.broker === 'PAPER_RUNNER')?.success, false);
    assert.match(report.brokerResults.find((result) => result.broker === 'PAPER_RUNNER')?.error || '', /GCP_INCOMPLETE/);
  }
  console.log('PASS: missing/nonzero runner counts, HTTP rejection, and network failure prevent success');

  reset();
  runnerResponse = Response.json({
    success: true,
    liquidation: { remaining_count: 0 },
    workers: { remaining_count: 0 },
  });
  report = await executeUniversalKillSwitch(USER_ID, 'PAPER');
  assert.equal(report.overallSuccess, true);
  console.log('PASS: supported nested runner count responses are reconciled');
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
