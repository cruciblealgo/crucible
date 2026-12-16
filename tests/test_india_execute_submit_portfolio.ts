import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { offlinePortfolioRelease } from './fixtures/india-portfolio-release';

// Mock the filesystem and other modules
function mock(file: string, exports: unknown) { 
  const resolved = require.resolve(file); 
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any; 
}

const fixture = offlinePortfolioRelease();
const directory = mkdtempSync(path.join(tmpdir(), 'india-submit-portfolio-'));
writeFileSync(path.join(directory, `${fixture.release.dataset_id}.json`), JSON.stringify(fixture.release));
const previous = { ...process.env };
process.env.INDIA_RESEARCH_RELEASE_STORE = 'offline';
process.env.INDIA_ALLOW_OFFLINE_RELEASES = 'true';
process.env.INDIA_RESEARCH_RELEASE_DIR = directory;

const user = '11111111-1111-1111-1111-111111111111';
let authenticated = false;
let storedRevision: any = null;

mock('../src/lib/supabase/server.ts', { 
  createClient: async () => ({ 
    auth: { 
      getUser: async () => ({ 
        data: { user: authenticated ? { id: user } : null }, 
        error: null 
      }) 
    } 
  }) 
});

mock('../src/lib/universe/portfolio-revisions.ts', {
  saveIndiaPortfolioRevision: async (userId: string, strategy: any, parent: number | null) => {
    assert.equal(userId, user);
    storedRevision = { 
      strategy_id: strategy.strategy_id, 
      revision: strategy.strategy_revision, 
      portfolio_id: strategy.portfolio_id, 
      canonical_ir: strategy, 
      ir_hash: require('../src/lib/universe/portfolio-strategy').portfolioStrategyHash(strategy) 
    };
    return storedRevision;
  },
  loadIndiaPortfolioRevision: async (userId: string, strategyId: string, revision: number) => {
    if (userId !== user || !storedRevision || storedRevision.strategy_id !== strategyId || storedRevision.revision !== revision) return null;
    return storedRevision;
  },
});

mock('../src/lib/universe/portfolio-backtest-store.ts', {
  persistIndiaPortfolioBacktest: async (userId: string, result: any) => {
    if (userId !== user) throw new Error('PERSISTENCE_NOT_ALLOWED');
    if (result.result_hash === 'TRIGGER_FAILURE') throw new Error('PERSISTENCE_FAILED');
    return 'CREATED';
  },
});

const submitRoute = require('../src/app/api/ai-builder/execute/submit/route.ts');

const releaseReference = { dataset_id: fixture.release.dataset_id, release_hash: fixture.release.release_hash };
const period = { start_date: '2025-12-30', end_date: '2025-12-31', warmup_date: '2025-12-29' };

function post(url: string, body: unknown) { 
  return new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); 
}

// Test strategy that includes instruments found in the fixture
const strategyWithValidSymbols = {
  schema_version: 'CRUCIBLE_PORTFOLIO_CASH_IR_V1',
  base_currency: 'INR',
  portfolio_id: 'a91cd550-b223-4808-948c-8005cdb049b1',
  strategy_id: 'a91cd550-b223-4808-948c-8005cdb049b1',
  strategy_revision: 1,
  assets: [{ listing_id: fixture.a, target_weight: '0.5' }, { listing_id: fixture.b, target_weight: '0.5' }],
  rebalance: {
    cadence: 'MONTHLY',
    drift_tolerance_weight: '0.05',
    minimum_trade_value: '0',
    cash_reserve_weight: '0',
  },
  execution: {
    evidence: 'DAILY_RAW_OHLC',
    fill_policy: 'NEXT_SESSION_CONSERVATIVE_LIMIT',
    limit_buffer_weight: '0',
    max_participation_weight: '1',
    max_order_notional: null,
    short_selling: false,
    leverage: false,
    fractional_orders: false,
  },
  data_policy: {
    adjustment: 'RAW_WITH_VERSIONED_CORPORATE_ACTIONS',
    missing_data: 'FAIL_CLOSED',
    point_in_time_listings: true,
    corporate_actions_required: true,
  },
  trend_shield_enabled: false,
};

// Test strategy that includes an instrument NOT in the fixture
const strategyWithInvalidSymbol = {
  schema_version: 'CRUCIBLE_PORTFOLIO_CASH_IR_V1',
  base_currency: 'INR',
  portfolio_id: 'b91cd550-b223-4808-948c-8005cdb049b2',
  strategy_id: 'b91cd550-b223-4808-948c-8005cdb049b2',
  strategy_revision: 1,
  assets: [{ listing_id: '00000000-0000-0000-0000-000000000001', target_weight: '1' }],
  rebalance: {
    cadence: 'MONTHLY',
    drift_tolerance_weight: '0.05',
    minimum_trade_value: '0',
    cash_reserve_weight: '0',
  },
  execution: {
    evidence: 'DAILY_RAW_OHLC',
    fill_policy: 'NEXT_SESSION_CONSERVATIVE_LIMIT',
    limit_buffer_weight: '0',
    max_participation_weight: '1',
    max_order_notional: null,
    short_selling: false,
    leverage: false,
    fractional_orders: false,
  },
  data_policy: {
    adjustment: 'RAW_WITH_VERSIONED_CORPORATE_ACTIONS',
    missing_data: 'FAIL_CLOSED',
    point_in_time_listings: true,
    corporate_actions_required: true,
  },
};

void (async () => {
  // Test 1: Unauthenticated requests return 401
  let response = await submitRoute.POST(post('http://localhost/api/ai-builder/execute/submit', {
    strategy_ir: strategyWithValidSymbols,
    data_release: releaseReference,
    period,
  }));
  assert.equal(response.status, 401);
  console.log('PASS: Unauthenticated requests return 401');

  // Test 2: Missing strategy revision / strategy_id returns 422 REVISION_REQUIRED
  authenticated = true;
  response = await submitRoute.POST(post('http://localhost/api/ai-builder/execute/submit', {
    strategy_ir: {
      config_type: 'PORTFOLIO_REBALANCE',
      portfolio_assets: [{ sym: 'OFFLINEA', weightPct: 50 }],
    },
    data_release: releaseReference,
    period,
    initial_capital: '10000'
  }));
  assert.equal(response.status, 422);
  const body = await response.json();
  assert.equal(body.code, 'REVISION_REQUIRED');
  console.log('PASS: Missing revision returns 422 REVISION_REQUIRED');

  // Test 3: Unowned strategy revision returns 422 REVISION_REQUIRED
  response = await submitRoute.POST(post('http://localhost/api/ai-builder/execute/submit', {
    strategy_ir: {
      config_type: 'PORTFOLIO_REBALANCE',
      portfolio_assets: [{ sym: 'OFFLINEA', weightPct: 50 }],
    },
    strategy_id: 'b91cd550-b223-4808-948c-8005cdb049b6',
    strategy_revision: 42,
    data_release: releaseReference,
    period,
    initial_capital: '10000'
  }));
  assert.equal(response.status, 422);
  const body2 = await response.json();
  assert.equal(body2.code, 'REVISION_REQUIRED');
  console.log('PASS: Unowned strategy revision returns 422 REVISION_REQUIRED');

  // Test 4: Missing data release returns 422 RELEASE_REQUIRED
  const mockRevision = await require('../src/lib/universe/portfolio-revisions').saveIndiaPortfolioRevision(user, {
    strategy_id: 'a91cd550-b223-4808-948c-8005cdb049a1',
    strategy_revision: 1,
    portfolio_id: 'a91cd550-b223-4808-948c-8005cdb049a1',
    schema_version: 'CRUCIBLE_PORTFOLIO_CASH_IR_V1',
    base_currency: 'INR',
    assets: [{ listing_id: fixture.a, target_weight: '0.5' }, { listing_id: fixture.b, target_weight: '0.5' }],
    rebalance: {
      cadence: 'MONTHLY',
      drift_tolerance_weight: '0.05',
      minimum_trade_value: '0',
      cash_reserve_weight: '0',
    },
    execution: {
      evidence: 'DAILY_RAW_OHLC',
      fill_policy: 'NEXT_SESSION_CONSERVATIVE_LIMIT',
      limit_buffer_weight: '0',
      max_participation_weight: '1',
      max_order_notional: null,
      short_selling: false,
      leverage: false,
      fractional_orders: false,
    },
    data_policy: {
      adjustment: 'RAW_WITH_VERSIONED_CORPORATE_ACTIONS',
      missing_data: 'FAIL_CLOSED',
      point_in_time_listings: true,
      corporate_actions_required: true,
    },
  }, null);
  
  response = await submitRoute.POST(post('http://localhost/api/ai-builder/execute/submit', {
    strategy_ir: {
      config_type: 'PORTFOLIO_REBALANCE',
      portfolio_assets: [{ sym: 'OFFLINEA', weightPct: 50 }],
    },
    strategy_id: mockRevision.strategy_id,
    strategy_revision: mockRevision.revision,
  }));
  assert.equal(response.status, 422);
  const body3 = await response.json();
  assert.equal(body3.code, 'RELEASE_REQUIRED');
  console.log('PASS: Missing data release returns 422 RELEASE_REQUIRED');

  // Test 5: Invalid symbol (not in release listings) returns 422 INSTRUMENT_NOT_IN_RELEASE
  await require('../src/lib/universe/portfolio-revisions').saveIndiaPortfolioRevision(user, {
    strategy_id: 'b91cd550-b223-4808-948c-8005cdb049a2',
    strategy_revision: 1,
    portfolio_id: 'b91cd550-b223-4808-948c-8005cdb049a2',
    schema_version: 'CRUCIBLE_PORTFOLIO_CASH_IR_V1',
    base_currency: 'INR',
    assets: [{ listing_id: fixture.a, target_weight: '0.5' }, { listing_id: fixture.b, target_weight: '0.5' }],
    rebalance: {
      cadence: 'MONTHLY',
      drift_tolerance_weight: '0.05',
      minimum_trade_value: '0',
      cash_reserve_weight: '0',
    },
    execution: {
      evidence: 'DAILY_RAW_OHLC',
      fill_policy: 'NEXT_SESSION_CONSERVATIVE_LIMIT',
      limit_buffer_weight: '0',
      max_participation_weight: '1',
      max_order_notional: null,
      short_selling: false,
      leverage: false,
      fractional_orders: false,
    },
    data_policy: {
      adjustment: 'RAW_WITH_VERSIONED_CORPORATE_ACTIONS',
      missing_data: 'FAIL_CLOSED',
      point_in_time_listings: true,
      corporate_actions_required: true,
    },
  }, null);
  
  response = await submitRoute.POST(post('http://localhost/api/ai-builder/execute/submit', {
    strategy_ir: {
      config_type: 'PORTFOLIO_REBALANCE',
      portfolio_assets: [{ sym: 'UNKNOWNSYM', weightPct: 100 }],
    },
    strategy_id: 'b91cd550-b223-4808-948c-8005cdb049a2',
    strategy_revision: 1,
    data_release: releaseReference,
    period,
    initial_capital: '10000'
  }));
  assert.equal(response.status, 422);
  const body4 = await response.json();
  assert.equal(body4.code, 'INSTRUMENT_NOT_IN_RELEASE');
  console.log('PASS: Invalid symbol returns 422 INSTRUMENT_NOT_IN_RELEASE');

  // Test 6: Database persistence failure returns 503 PERSISTENCE_FAILED
  const strategyWithValidRevision = {
    strategy_id: require('../src/lib/universe/contracts').deterministicUuid('test-strategy-persistence-failure'),
    strategy_revision: 11,
    portfolio_id: require('../src/lib/universe/contracts').deterministicUuid('test-portfolio-persistence-failure'),
    schema_version: 'CRUCIBLE_PORTFOLIO_CASH_IR_V1',
    base_currency: 'INR',
    assets: [{ listing_id: fixture.a, target_weight: '0.5' }, { listing_id: fixture.b, target_weight: '0.5' }],
    rebalance: {
      cadence: 'MONTHLY',
      drift_tolerance_weight: '0.05',
      minimum_trade_value: '0',
      cash_reserve_weight: '0',
    },
    execution: {
      evidence: 'DAILY_RAW_OHLC',
      fill_policy: 'NEXT_SESSION_CONSERVATIVE_LIMIT',
      limit_buffer_weight: '0',
      max_participation_weight: '1',
      max_order_notional: null,
      short_selling: false,
      leverage: false,
      fractional_orders: false,
    },
      data_policy: {
      adjustment: 'RAW_WITH_VERSIONED_CORPORATE_ACTIONS',
      missing_data: 'FAIL_CLOSED',
      point_in_time_listings: true,
      corporate_actions_required: true,
    },
  };
  
  // Fix the validation issue - ensure target weights equal exactly 1
  const validatedStrategy = {
    ...strategyWithValidRevision,
    assets: [{ listing_id: fixture.a, target_weight: '1.0' }],  // Use one asset with full weight
    rebalance: {
      cadence: 'MONTHLY',
      drift_tolerance_weight: '0.05',
      minimum_trade_value: '0',
      cash_reserve_weight: '0',
    },
  };
  
  await require('../src/lib/universe/portfolio-revisions').saveIndiaPortfolioRevision(user, validatedStrategy, null);
  
  // Mock the persist function to fail
  const originalPersist = require('../src/lib/universe/portfolio-backtest-store').persistIndiaPortfolioBacktest;
  require('../src/lib/universe/portfolio-backtest-store').persistIndiaPortfolioBacktest = async () => { 
    throw new Error('PERSISTENCE_FAILED'); 
  };
  
  response = await submitRoute.POST(post('http://localhost/api/ai-builder/execute/submit', {
    strategy_ir: {
      config_type: 'PORTFOLIO_REBALANCE',
      portfolio_assets: [{ sym: 'OFFLINEA', weightPct: 100 }],
    },
    strategy_id: validatedStrategy.strategy_id,
    strategy_revision: validatedStrategy.strategy_revision,
    data_release: releaseReference,
    period,
    initial_capital: '10000'
  }));
  
  require('../src/lib/universe/portfolio-backtest-store').persistIndiaPortfolioBacktest = originalPersist;
  
  assert.equal(response.status, 503);
  const body5 = await response.json();
  assert.equal(body5.code, 'PERSISTENCE_FAILED');
  console.log('PASS: Persistence failure returns 503 PERSISTENCE_FAILED');

  // Test 7: Valid request returns 200 with formatted tearsheet metrics
  response = await submitRoute.POST(post('http://localhost/api/ai-builder/execute/submit', {
    strategy_ir: {
      config_type: 'PORTFOLIO_REBALANCE',
      portfolio_assets: [{ sym: 'OFFLINEA', weightPct: 100 }],
    },
    strategy_id: validatedStrategy.strategy_id,
    strategy_revision: validatedStrategy.strategy_revision,
    data_release: releaseReference,
    period,
    initial_capital: '10000'
  }));
  assert.equal(response.status, 200);
  const body6 = await response.json();
  assert.ok(body6.success);
  assert.ok(body6.metrics);
  assert.ok(body6.metrics.sharpe_ratio !== undefined);
  assert.ok(body6.metrics.total_return_pct !== undefined);
  assert.ok(body6.equity_curve);
  assert.ok(Array.isArray(body6.equity_curve));
  console.log('PASS: Valid request returns 200 with formatted tearsheet metrics');
  
  console.log('\nAll tests passed!');
})().catch(error => { 
  console.error(error); 
  process.exitCode = 1; 
}).finally(() => { 
  process.env = previous; 
});