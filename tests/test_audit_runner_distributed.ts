/** Offline runner kill-switch response reconciliation. Run with: npx tsx tests/test_audit_runner_distributed.ts */
import assert from 'node:assert/strict';

type Row = Record<string, any>;
const userId = 'offline-runner-verifier';
const stores: Record<string, Row[]> = {
  user_risk_limits: [], active_bots: [], live_positions: [], paper_ledgers: [],
};
const serviceClient = {
  from(table: string) {
    const filters: Record<string, any> = {};
    let selected = '*';
    const run = async (operation: string, body?: Row) => {
      if (!stores[table]) return { data: null, error: { code: '42P01', message: 'missing optional table' } };
      const rows = stores[table].filter((row) => Object.entries(filters).every(([key, value]) => Array.isArray(value) ? value.includes(row[key]) : row[key] === value));
      if (operation === 'select') return { data: rows.map((row) => selected === '*' ? { ...row } : Object.fromEntries(selected.split(',').map((key) => [key.trim(), row[key.trim()]]))), error: null };
      for (const row of rows) Object.assign(row, body);
      return { data: rows.map((row) => ({ id: row.id, bot_id: row.bot_id })), error: null };
    };
    const builder: any = {
      eq(key: string, value: any) { filters[key] = value; return builder; },
      in(key: string, value: any[]) { filters[key] = value; return builder; },
      select(columns = '*') { selected = columns; return run('select'); },
      maybeSingle() { return run('select').then((result) => ({ data: result.data[0] || null, error: null })); },
      then(resolve: (value: any) => unknown, reject: (reason: any) => unknown) { return run('select').then(resolve, reject); },
    };
    return {
      select: (columns?: string) => { selected = columns || '*'; return builder; },
      update: (body: Row) => {
        const updateBuilder: any = {
          eq(key: string, value: any) { filters[key] = value; return updateBuilder; },
          in(key: string, value: any[]) { filters[key] = value; return updateBuilder; },
          select() { return run('update', body); },
          then(resolve: (value: any) => unknown, reject: (reason: any) => unknown) { return run('update', body).then(resolve, reject); },
        };
        return updateBuilder;
      },
      upsert: async () => ({ data: null, error: null }),
    };
  },
};
for (const [path, exports] of [
  ['../src/lib/supabase/service', { createServiceClient: () => serviceClient }],
  ['../src/lib/credential-vault', { credentialVault: { async getAllAccounts() { return []; } } }],
  ['../src/lib/pretrade-safety-gate', { ALL_TRADING_HALTED: '*ALL_TRADING_HALTED*' }],
  ['../src/lib/broker-credentials-store', { getBrokerDeveloperCredentials: () => ({}) }],
] as const) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

let response: any = {};
process.env.BACKTEST_RUNNER_URL = 'https://runner.offline.invalid';
process.env.BACKTEST_RUNNER_SECRET = 'offline-secret';
global.fetch = (async (input: string | URL | Request) => {
  assert.equal(String(input), 'https://runner.offline.invalid/internal/kill-switch');
  return Response.json(response);
}) as typeof fetch;

async function run() {
  const { executeUniversalKillSwitch } = await import('../src/lib/broker-killswitch-executor');
  const scenarios = [
    { response: { success: true, remaining_open_positions: 0, remaining_active_deployments: 0, remaining_workers: 0 }, success: true },
    { response: { success: true, remaining_open_positions: [], remaining_active_deployments: [] }, success: true },
    { response: { success: true, remaining_open_positions: 0, remaining_active_deployments: 0 }, success: true },
    { response: { success: true, remaining_open_positions: 0, remaining_active_deployments: 1 }, success: false },
    { response: { success: true, remaining_open_positions: 0, remaining_active_deployments: 0, remaining_workers: ['still-active'] }, success: false },
    { response: { success: true, remaining_open_positions: 0, remaining_active_deployments: 0, remaining_workers: 'not-a-count' }, success: false },
    { response: { success: true, remaining_open_positions: 0 }, success: false },
    { response: { success: false, remaining_open_positions: 0, remaining_active_deployments: 0 }, success: false },
  ];
  for (const scenario of scenarios) {
    response = scenario.response;
    const report = await executeUniversalKillSwitch(userId, 'PAPER');
    const runner = report.brokerResults.find((result) => result.broker === 'PAPER_RUNNER')!;
    assert.equal(runner.success, scenario.success, JSON.stringify(scenario.response));
    assert.equal(report.overallSuccess, scenario.success, JSON.stringify(scenario.response));
  }
  console.log('PASS: numeric zero counts, empty legacy arrays, aliases, and invalid/nonzero runner responses reconcile fail-closed');
}
void run().catch((error) => { console.error(error); process.exitCode = 1; });
