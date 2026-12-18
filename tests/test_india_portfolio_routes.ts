import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { offlinePortfolioRelease } from './fixtures/india-portfolio-release';

function mock(file: string, exports: unknown) { const resolved = require.resolve(file); require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any; }
const fixture = offlinePortfolioRelease({ dates: ['2025-12-26', '2025-12-29', '2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02', '2026-01-05', '2026-02-02'], pricesA: ['100', '100', '100', '100', '110', '110', '110', '110'] });
const directory = mkdtempSync(path.join(tmpdir(), 'india-portfolio-route-'));
writeFileSync(path.join(directory, `${fixture.release.dataset_id}.json`), JSON.stringify(fixture.release));
const previous = { ...process.env };
process.env.INDIA_RESEARCH_RELEASE_STORE = 'offline';
process.env.INDIA_ALLOW_OFFLINE_RELEASES = 'true';
process.env.INDIA_RESEARCH_RELEASE_DIR = directory;
const user = '11111111-1111-1111-1111-111111111111';
let authenticated = false;
let storedRevision: any = null;
const revisions = new Map<string, any>();
const { anyPortfolioStrategyHash } = require('../src/lib/universe/portfolio-identity');
mock('../src/lib/supabase/server.ts', { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: authenticated ? { id: user } : null }, error: null }) } }) });
mock('../src/lib/universe/portfolio-revisions.ts', {
  saveIndiaPortfolioRevision: async (userId: string, strategy: any, parent: number | null) => {
    assert.equal(userId, user);
    if (parent !== null) {
      const parentRevision = revisions.get(`${strategy.strategy_id}:${parent}`);
      assert.ok(parentRevision, 'A parent revision must exist');
      assert.equal(strategy.portfolio_id, parentRevision.portfolio_id, 'A child keeps its portfolio identity');
      assert.equal(strategy.strategy_revision, parent + 1);
    }
    storedRevision = { strategy_id: strategy.strategy_id, revision: strategy.strategy_revision, portfolio_id: strategy.portfolio_id, canonical_ir: strategy, ir_hash: anyPortfolioStrategyHash(strategy) };
    revisions.set(`${strategy.strategy_id}:${strategy.strategy_revision}`, storedRevision);
    return storedRevision;
  },
  loadIndiaPortfolioRevision: async (userId: string, strategyId: string, revision: number) => {
    if (userId !== user || !storedRevision || storedRevision.strategy_id !== strategyId || storedRevision.revision !== revision) return null;
    return storedRevision;
  },
});
const releasesRoute = require('../src/app/api/india/portfolio/research-releases/route.ts');
const revisionsRoute = require('../src/app/api/india/portfolio/revisions/route.ts');
const backtestRoute = require('../src/app/api/india/portfolio/backtest/route.ts');
const releaseReference = { dataset_id: fixture.release.dataset_id, release_hash: fixture.release.release_hash };
const period = { start_date: '2025-12-30', end_date: '2025-12-31', warmup_date: '2025-12-29' };
const strategy = { portfolio_assets: [{ sym: 'OFFLINEA', weightPct: 50 }, { sym: 'OFFLINEB', weightPct: 50 }], rebalance_cadence: 'MONTHLY', drift_tolerance_pct: 5, trend_shield_enabled: false, max_participation_weight: '1' };
function post(url: string, body: unknown) { return new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }

void (async () => {
  let response = await releasesRoute.GET();
  assert.equal(response.status, 401);
  authenticated = true;
  response = await releasesRoute.GET();
  const releaseBody = await response.json();
  assert.equal(releaseBody.releases.length, 1);
  response = await revisionsRoute.POST(post('http://localhost/api/india/portfolio/revisions', { strategy_ir: strategy, data_release: releaseReference, period, parent_revision: null }));
    assert.equal(response.status, 201);
  const saved = await response.json();
  assert.equal(saved.portfolio_ir.assets.length, 2);
  assert.equal(saved.portfolio_ir.assets[0].listing_id, fixture.a);
  // Extraneous IR override is rejected
  const extraneous = await backtestRoute.POST(post('http://localhost/api/india/portfolio/backtest', { strategy_ir: saved.portfolio_ir, strategy_id: saved.revision.strategy_id, strategy_revision: saved.revision.revision, data_release: releaseReference, period, initial_capital: '10000' }));
  assert.equal(extraneous.status, 422);

  response = await backtestRoute.POST(post('http://localhost/api/india/portfolio/backtest', { strategy_id: saved.revision.strategy_id, strategy_revision: saved.revision.revision, data_release: releaseReference, period, initial_capital: '10000' }));
  assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
  const result = await response.json();
  assert.equal(result.fills.length, 2);
  assert.equal(result.hypothetical_backtest, true);
  assert.equal(result.run_manifest.dataset_id, fixture.release.dataset_id);
  const runsDirectory = path.join(directory, 'runs', user);
  assert.ok(existsSync(runsDirectory));
  assert.equal(readdirSync(runsDirectory).length, 1);
  const persisted = JSON.parse(readFileSync(path.join(runsDirectory, readdirSync(runsDirectory)[0]), 'utf8'));
  assert.equal(persisted.result_hash, result.result_hash);
  const persistence = require('../src/lib/universe/portfolio-backtest-store');
  assert.equal(await persistence.persistIndiaPortfolioBacktest(user, result), 'MATCHED', 'An exact retry is idempotent');
  assert.equal(readdirSync(runsDirectory).length, 1, 'An exact retry must not create another run');
  await assert.rejects(async () => {
    const divergent = structuredClone(result);
    divergent.result_hash = `sha256:${'1'.repeat(64)}`;
    return persistence.persistIndiaPortfolioBacktest(user, divergent);
  }, /RUN_IDENTITY_CONFLICT/, 'A different result under the same run ID must fail closed');
  response = await backtestRoute.POST(post('http://localhost/api/india/portfolio/backtest', { strategy_id: saved.revision.strategy_id, strategy_revision: saved.revision.revision, data_release: { ...releaseReference, release_hash: `sha256:${'0'.repeat(64)}` }, period, initial_capital: '10000' }));
  assert.equal(response.status, 422, 'Tampered release reference must fail closed');
  assert.match((await response.json()).error, /IDENTITY_INVALID|INTEGRITY|NOT_FOUND/);

  const conditional = {
    config_type: 'PORTFOLIO_REBALANCE', rebalance_cadence: 'MONTHLY', drift_tolerance_pct: 1,
    rebalance_policy: { minimum_trade_value: '1', cash_reserve_weight: '0' },
    conditional_root: {
      type: 'if', id: 'condition-1', symbol: 'OFFLINEA', condition: { type: 'price_vs_sma', listing_id: 'OFFLINEA', lookback_sessions: 2, operator: 'GTE' },
      then: { type: 'allocation', id: 'allocation-then', assets: [{ listing_id: 'OFFLINEA', symbol: 'OFFLINEA', target_weight: '1' }] },
      else: { type: 'allocation', id: 'allocation-else', assets: [{ listing_id: 'OFFLINEB', symbol: 'OFFLINEB', target_weight: '1' }] },
    },
  };
  response = await revisionsRoute.POST(post('http://localhost/api/india/portfolio/revisions', { strategy_ir: conditional, data_release: releaseReference, period, parent_revision: null }));
  assert.equal(response.status, 201, JSON.stringify(await response.clone().json()));
  const conditionalSaved = await response.json();
  assert.equal(conditionalSaved.portfolio_ir.schema_version, 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1');
  assert.equal(conditionalSaved.portfolio_ir.root.condition.listing_id, fixture.a);
  assert.equal(conditionalSaved.portfolio_ir.rebalance.cadence, 'MONTHLY');
  const edited = structuredClone(conditional);
  edited.conditional_root.condition.listing_id = '';
  edited.conditional_root.condition.symbol = 'OFFLINEA';
  edited.conditional_root.then.assets[0].target_weight = '0.5';
  edited.conditional_root.then.assets.push({ listing_id: 'OFFLINEB', symbol: 'OFFLINEB', target_weight: '0.5' });
  response = await revisionsRoute.POST(post('http://localhost/api/india/portfolio/revisions', { strategy_ir: edited, strategy_id: conditionalSaved.revision.strategy_id, data_release: releaseReference, period, parent_revision: 1 }));
  assert.equal(response.status, 201, JSON.stringify(await response.clone().json()));
  const child = await response.json();
  assert.equal(child.revision.revision, 2);
  assert.equal(child.revision.portfolio_id, conditionalSaved.revision.portfolio_id);
  assert.equal(child.portfolio_ir.root.then.assets.length, 2);
  response = await backtestRoute.POST(post('http://localhost/api/india/portfolio/backtest', { strategy_id: child.revision.strategy_id, strategy_revision: child.revision.revision, data_release: releaseReference, period, initial_capital: '10000' }));
  assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
  const conditionalResult = await response.json();
  assert.equal(conditionalResult.run_manifest.strategy_ir_hash, child.revision.ir_hash);
  assert.ok(conditionalResult.conditional_strategy.resolutions.length > 0);
  console.log('PASS: authenticated fixed/conditional portfolio revisions, parent lineage, release aliases, backtest, offline persistence and tamper rejection');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => { process.env = previous; });
