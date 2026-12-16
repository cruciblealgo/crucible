import assert from 'node:assert/strict';
import {
  containsSource,
  preflightStrategy,
  type ExecutionIssue,
  type ExecutionMode,
  type PreflightFailure,
  type PreflightSuccess,
} from '../src/lib/execution/preflight';

const SUPERVISOR_LIMITATION =
  'Supervisor drawdown/cooldown/open-position limits are not certified execution controls; do not rely on them as enforced risk limits.';

function validIR(): Record<string, any> {
  return {
    meta: {
      name: 'RELIANCE EMA pullback',
      version: '1.0.0',
      author: 'Execution preflight test',
      description: 'Single-symbol Indian cash-equity regression fixture.',
      tags: ['equity', 'ema'],
      archetype: 'CUSTOM',
    },
    market: { exchange: 'NSE', asset_class: 'EQUITY', symbols: ['RELIANCE'] },
    timeframe: {
      candle_interval: '15m',
      entry_window: { start_time: '09:30', end_time: '14:30' },
      mandatory_square_off: '15:15',
    },
    regime_filters: [],
    entry_conditions: [{
      logic: 'AND',
      direction: 'LONG',
      conditions: [{
        indicator: 'EMA',
        params: { period: 20 },
        field: 'value',
        operator: 'GREATER_THAN',
        compare_to: { indicator: 'EMA', params: { period: 50 }, field: 'value' },
      }],
    }],
    exit_conditions: [],
    exit_rules: [],
    execution_legs: [{
      leg_id: 'L1',
      instrument_type: 'EQUITY',
      action: 'BUY',
      order_type: 'MARKET',
      lot_multiplier: 1,
      margin_sequence_priority: 1,
    }],
    risk_management: {
      target_profit: { mode: 'PERCENTAGE', value: 2 },
      stop_loss: { mode: 'PERCENTAGE', value: 1 },
      trailing_sl: null,
      max_daily_loss: { mode: 'RUPEES', value: 5000 },
      max_trades_per_day: 3,
      position_sizing: 'FIXED_QTY',
      position_size_value: 10,
    },
    supervisor_limits: {
      max_strategy_drawdown_pct: 15,
      auto_kill_switch_drawdown_pct: 25,
      max_open_positions: 1,
      cooldown_after_sl_minutes: 5,
    },
    regime_adaptive: false,
  };
}

function changed(mutate: (strategy: Record<string, any>) => void): Record<string, any> {
  const strategy = validIR();
  mutate(strategy);
  return strategy;
}

function success(raw: unknown, mode: ExecutionMode = 'BACKTEST', options?: Parameters<typeof preflightStrategy>[2]): PreflightSuccess {
  const result = preflightStrategy(raw, mode, options);
  assert.equal(result.ok, true, JSON.stringify(result, null, 2));
  return result as PreflightSuccess;
}

function unsupported(raw: unknown, mode: 'BACKTEST' | 'PAPER' = 'BACKTEST'): PreflightFailure {
  const result = preflightStrategy(raw, mode);
  assert.equal(result.ok, false, JSON.stringify(result, null, 2));
  const failed = result as PreflightFailure;
  assert.equal(failed.status, 422);
  assert.equal(failed.code, 'SEMANTICS_UNSUPPORTED');
  assert.match(failed.error, /^SEMANTICS_UNSUPPORTED:/);
  assert.ok(failed.issues.length > 0);
  assert.ok(failed.issues.every(item => item.code === 'SEMANTICS_UNSUPPORTED'));
  return failed;
}

function assertPath(issues: ExecutionIssue[], path: string): void {
  assert.ok(issues.some(item => item.path === path), `Expected ${path}; received ${JSON.stringify(issues)}`);
}

// Realistic NSE/EQUITY/RELIANCE IR: supported backtest and paper, never live.
const baseline = success(validIR());
assert.equal(baseline.strategyIR.market.symbols[0], 'RELIANCE');
assert.equal(baseline.strategyIR.execution_legs[0].instrument_type, 'EQUITY');
assert.deepEqual(Object.keys(baseline.decisions), ['BACKTEST', 'PAPER', 'LIVE']);
for (const mode of ['BACKTEST', 'PAPER'] as const) {
  assert.equal(baseline.decisions[mode].status, 'SUPPORTED');
  assert.equal(baseline.decisions[mode].engine, 'CRUCIBLE_SCALAR_V1');
  assert.deepEqual(baseline.decisions[mode].issues, []);
  assert.ok(baseline.decisions[mode].limitations.includes(SUPERVISOR_LIMITATION));
}
assert.ok(baseline.decisions.BACKTEST.limitations.includes(
  'Limited single-symbol scalar semantics; only the declared indicator/risk subset is evaluated.',
));
assert.ok(baseline.decisions.PAPER.limitations.includes(
  'Paper execution does not provide full broker fill, borrow, cost, or margin fidelity.',
));
assert.equal(baseline.decisions.LIVE.status, 'LIVE_UNAVAILABLE');
assert.equal(baseline.decisions.LIVE.engine, null);
assert.equal(baseline.decisions.LIVE.issues[0].code, 'LIVE_DEPLOYMENT_NOT_IMPLEMENTED');

const paper = success(validIR(), 'PAPER');
assert.equal(paper.decisions.PAPER.status, 'SUPPORTED');
const live = success(validIR(), 'LIVE');
assert.equal(live.decisions.LIVE.status, 'LIVE_UNAVAILABLE', 'LIVE preflight returns a decision; the route owns HTTP 501.');
assert.equal(live.decisions.BACKTEST.status, 'SUPPORTED');

// The schema itself is untouched and strips unrelated keys, but recursive source
// detection runs first so a hidden source key can never be discarded into support.
for (const key of ['python_code', 'pythonCode', 'generated-code', 'SOURCE CODE', 'userCode']) {
  assert.equal(containsSource({ nested: [{ [key]: 'print(1)' }] }), true);
  const result = preflightStrategy(changed(strategy => { strategy.extension = { [key]: null }; }));
  assert.deepEqual(result, {
    ok: false,
    status: 422,
    code: 'IR_MIGRATION_REQUIRED',
    error: 'IR_MIGRATION_REQUIRED: Python/source-code strategies are not accepted or executed. Migrate to StrategyMasterSchema IR.',
    issues: [{
      code: 'IR_MIGRATION_REQUIRED',
      path: `/extension/${key}`,
      message: 'Python/source-code strategies are not accepted or executed. Migrate to StrategyMasterSchema IR.',
    }],
  });
}
assert.equal(containsSource({ source: 'not itself a forbidden source-code key' }), false);
assert.equal(containsSource(validIR()), false);

for (const raw of [undefined, null]) {
  assert.deepEqual(preflightStrategy(raw), {
    ok: false,
    status: 422,
    code: 'IR_REQUIRED',
    error: 'IR_REQUIRED: A StrategyMasterSchema JSON object is required.',
    issues: [{ code: 'IR_REQUIRED', path: '/', message: 'A StrategyMasterSchema JSON object is required.' }],
  });
}
for (const raw of ['print(1)', [], 42]) {
  assert.deepEqual(preflightStrategy(raw), {
    ok: false,
    status: 422,
    code: 'IR_INVALID',
    error: 'IR_INVALID: Malformed strategy IR: expected a non-array StrategyMasterSchema JSON object.',
    issues: [{ code: 'IR_INVALID', path: '/', message: 'Malformed strategy IR: expected a non-array StrategyMasterSchema JSON object.' }],
  });
}

const invalid = preflightStrategy({ ...validIR(), market: { exchange: 'NSE', asset_class: 'EQUITY' } });
assert.equal(invalid.ok, false);
assert.equal(invalid.status, 422);
assert.equal(invalid.code, 'IR_INVALID');
assert.match(invalid.error, /^IR_INVALID:/);
assertPath(invalid.issues, '/market/symbols');
assert.ok(invalid.issues.every(item => item.path.startsWith('/')));

assert.deepEqual(preflightStrategy(changed(strategy => { strategy.entry_conditions = []; })), {
  ok: false,
  status: 422,
  code: 'IR_INVALID',
  error: 'IR_INVALID: At least one explicit entry condition is required; scheduled/no-entry interpretation is not allowed.',
  issues: [{
    code: 'IR_INVALID',
    path: '/entry_conditions',
    message: 'At least one explicit entry condition is required; scheduled/no-entry interpretation is not allowed.',
  }],
});

assertPath(unsupported(changed(strategy => { strategy.market.exchange = 'NASDAQ'; })).issues, '/market/exchange');
assertPath(unsupported(changed(strategy => { strategy.execution_legs[0].action = 'SELL'; })).issues, '/execution_legs/0/action');
assertPath(unsupported(changed(strategy => { strategy.entry_conditions[0].direction = 'SHORT'; })).issues, '/entry_conditions/0/direction');

for (const [field, value] of [
  ['pairs_config', { entry_zscore: 2 }],
  ['rebalance_cadence', 'MONTHLY'],
] as const) {
  const failure = unsupported(changed(strategy => { strategy[field] = value; }));
  assertPath(failure.issues, `/${field}`);
  const paperFailure = preflightStrategy(changed(strategy => { strategy[field] = value; }), 'PAPER');
  assert.equal(paperFailure.ok, false);
  assert.equal(paperFailure.code, 'SEMANTICS_UNSUPPORTED');
}
assertPath(unsupported(changed(strategy => { strategy.market.symbols = ['RELIANCE', 'TCS']; })).issues, '/market/symbols');
assertPath(unsupported(changed(strategy => { strategy.market.symbols = ['NIFTY50']; })).issues, '/market/symbols/0');
assertPath(unsupported(changed(strategy => { strategy.execution_legs[0].order_type = 'LIMIT'; })).issues, '/execution_legs/0/order_type');

for (const indicator of ['PCR', 'OI_CHANGE', 'CVD']) {
  const failure = unsupported(changed(strategy => { strategy.entry_conditions[0].conditions[0].indicator = indicator; }));
  assertPath(failure.issues, '/entry_conditions/0/conditions/0/indicator');
}
const trailing = success(changed(strategy => {
  strategy.risk_management.trailing_sl = { mode: 'PERCENTAGE', value: 1, activation_profit: 1 };
}));
assert.equal(trailing.decisions.BACKTEST.status, 'SUPPORTED');
assertPath(unsupported(changed(strategy => {
  strategy.risk_management.trailing_sl = { mode: 'SL_MULTIPLIER', value: 1 };
})).issues, '/risk_management/trailing_sl/mode');

for (const [field, value] of [['wing_relief_sequencing', true], ['drift_tolerance_pct', 5], ['trend_shield_enabled', true]] as const) {
  assertPath(unsupported(changed(strategy => { strategy[field] = value; })).issues, `/${field}`);
}
const forgedBlueprint = changed(strategy => {
  strategy.blueprint_id = 'UNCERTIFIED';
  strategy.legacy_blueprint = { opaque: 'unverified' };
  strategy.blueprint_support = { runnable: true, code: 'SUPPORTED', reasons: [] };
});
const forged = preflightStrategy(forgedBlueprint, 'BACKTEST', {
  legacyBlueprint: { errors: [], support: forgedBlueprint.blueprint_support },
  blueprintCertification: { engineVersion: '1.0.0', dataSnapshotHash: 'sha256:client-controlled' },
});
assert.equal(forged.ok, false);
assertPath(forged.ok ? [] : forged.issues, '/blueprint');

const opaqueFields = [
  'spread_structure', 're_entry_rules', 'strike_recenter_threshold_pct', 'straddle_width_pct',
  'initial_adjustment_trigger', 'adjustment_strategy', 'dte_mode', 'confirmation_timeframe',
  'entry_timeframe', 'vcp_contraction_count', 'oi_change_threshold_pct', 'price_oi_correlation', 'buildup_type',
  'market_segment', 'in_session_microstructure', 'us_session_microstructure',
];
const opaqueValues: Record<string, unknown> = {
  spread_structure: {}, re_entry_rules: {}, strike_recenter_threshold_pct: 2, straddle_width_pct: 1,
  initial_adjustment_trigger: 1, adjustment_strategy: 'DO_NOTHING', dte_mode: 'WEEKLY',
  confirmation_timeframe: '1h', entry_timeframe: '5m', vcp_contraction_count: 3,
  oi_change_threshold_pct: 1, price_oi_correlation: 'POSITIVE', buildup_type: 'LONG_BUILDUP',
  market_segment: 'NSE_CASH', in_session_microstructure: {}, us_session_microstructure: {},
};
for (const field of opaqueFields) {
  assertPath(unsupported(changed(strategy => { strategy[field] = opaqueValues[field]; })).issues, `/${field}`);
}
assertPath(unsupported(changed(strategy => {
  strategy.execution_legs[0].leg_risk_mechanics = { trail_sl: { enabled: true } };
})).issues, '/execution_legs/0/leg_risk_mechanics');

// Conservative ORB and unimplemented volume gating; breakeven remains supported.
for (const mutate of [
  (strategy: Record<string, any>) => { strategy.orb_period_minutes = 15; },
  (strategy: Record<string, any>) => { strategy.meta.archetype = 'EQUITY_INTRADAY_ORB'; },
  (strategy: Record<string, any>) => { strategy.entry_conditions[0].conditions[0].compare_to = 'ORB_HIGH'; },
]) {
  assert.equal(unsupported(changed(mutate)).code, 'SEMANTICS_UNSUPPORTED');
}
assertPath(unsupported(changed(strategy => { strategy.volume_multiplier_threshold = 2; })).issues, '/volume_multiplier_threshold');
assertPath(unsupported(changed(strategy => { strategy.atr_trailing_multiplier = 2; })).issues, '/atr_trailing_multiplier');
const breakeven = success(changed(strategy => { strategy.risk_management.breakeven_lock_threshold_pct = 40; }));
assert.equal(breakeven.decisions.BACKTEST.status, 'SUPPORTED');
assert.equal(breakeven.decisions.PAPER.status, 'SUPPORTED');

// Other explicitly unsupported execution/lifecycle declarations fail closed.
for (const [path, mutate] of [
  ['/market/universe_filter', (s: Record<string, any>) => { s.market.universe_filter = { source: 'NIFTY_50' }; }],
  ['/scanner_universe', (s: Record<string, any>) => { s.scanner_universe = { source: 'CUSTOM' }; }],
  ['/market/asset_class', (s: Record<string, any>) => { s.market.asset_class = 'INDEX_OPTIONS'; }],
  ['/execution_legs', (s: Record<string, any>) => { s.execution_legs = []; }],
  ['/execution_legs', (s: Record<string, any>) => { s.execution_legs.push({ ...s.execution_legs[0], leg_id: 'L2' }); }],
  ['/execution_legs/0/instrument_type', (s: Record<string, any>) => { s.execution_legs[0].instrument_type = 'CE'; }],
  ['/regime_adaptive', (s: Record<string, any>) => { s.regime_adaptive = true; }],
  ['/regime_adaptive', (s: Record<string, any>) => { s.regime_adaptive = true; }],
  ['/exit_rules', (s: Record<string, any>) => { s.exit_rules = [{ type: 'EARLY_CUT', params: { min_bars_held: 3, max_loss_pct: 0.5 }, conditions: [] }]; }],
  ['/risk_management/stop_loss/mode', (s: Record<string, any>) => { s.risk_management.stop_loss.mode = 'SL_MULTIPLIER'; }],
  ['/timeframe/entry_time', (s: Record<string, any>) => { s.timeframe.entry_time = '10:00'; }],
  ['/timeframe/dte_target', (s: Record<string, any>) => { s.timeframe.dte_target = 2; }],
  ['/timeframe/dte_days', (s: Record<string, any>) => { s.timeframe.dte_days = 2; }],
  ['/execution_legs/0/dte_days', (s: Record<string, any>) => { s.execution_legs[0].dte_days = 2; }],
  ['/execution_legs/0/days_to_expiry', (s: Record<string, any>) => { s.execution_legs[0].days_to_expiry = 2; }],
  ['/entry_conditions/0/conditions/0/field', (s: Record<string, any>) => {
    s.entry_conditions[0].conditions[0].indicator = 'SUPERTREND';
    s.entry_conditions[0].conditions[0].field = 'direction';
  }],
] as const) {
  assertPath(unsupported(changed(mutate)).issues, path);
}

// Legacy errors and reasons are independent blockers and survive US blockers.
const legacyErrors = preflightStrategy(validIR(), 'BACKTEST', {
  legacyBlueprint: { errors: ['Normalizer could not preserve entry semantics.'] },
});
assert.deepEqual(legacyErrors, {
  ok: false,
  status: 422,
  code: 'SEMANTICS_UNSUPPORTED',
  error: 'SEMANTICS_UNSUPPORTED: /blueprint: Normalizer could not preserve entry semantics.',
  issues: [{ code: 'SEMANTICS_UNSUPPORTED', path: '/blueprint', message: 'Normalizer could not preserve entry semantics.' }],
  preflight: (legacyErrors as PreflightFailure).preflight,
});
const usLegacy = preflightStrategy(changed(strategy => { strategy.market.exchange = 'NASDAQ'; }), 'BACKTEST', {
  legacyBlueprint: {
    errors: ['Normalization remained incomplete.'],
    support: { runnable: false, code: 'SEMANTICS_UNSUPPORTED', reasons: ['Original lifecycle is inspection-only.'] },
  },
});
assert.equal(usLegacy.ok, false);
assertPath(usLegacy.issues, '/market/exchange');
assert.equal(usLegacy.issues.filter(item => item.path === '/blueprint').length, 2);

// Client support declarations never override server-derived semantic blockers.
const spoofed = unsupported(changed(strategy => {
  strategy.semantic_status = 'SUPPORTED';
  strategy.atr_trailing_multiplier = 2;
}));
assertPath(spoofed.issues, '/atr_trailing_multiplier');
const marked = unsupported(changed(strategy => { strategy.semantic_status = 'SEMANTICS_UNSUPPORTED'; }));
assertPath(marked.issues, '/semantic_status');
const markedLive = success(changed(strategy => { strategy.semantic_status = 'SEMANTICS_UNSUPPORTED'; }), 'LIVE');
assert.equal(markedLive.decisions.LIVE.status, 'LIVE_UNAVAILABLE');
assert.equal(markedLive.decisions.BACKTEST.status, 'SEMANTICS_UNSUPPORTED');

// All decisions and failures are deterministic, with independent issue arrays.
const first = preflightStrategy(validIR(), 'BACKTEST');
const second = preflightStrategy(validIR(), 'BACKTEST');
assert.deepEqual(first, second);
assert.notStrictEqual(preflightStrategy(validIR()), preflightStrategy(validIR()));
assert.notStrictEqual(success(validIR()).decisions.BACKTEST.issues, success(validIR()).decisions.PAPER.issues);
const badUS = changed(strategy => { strategy.market.exchange = 'NASDAQ'; });
assert.deepEqual(preflightStrategy(badUS), preflightStrategy(badUS));
assert.deepEqual(preflightStrategy(badUS, 'PAPER'), preflightStrategy(badUS, 'PAPER'));

// Paper permits evaluated exit_conditions; it is not a blanket backtest-only gate.
const paperExit = success(changed(strategy => {
  strategy.exit_conditions = [{
    logic: 'AND',
    conditions: [{ indicator: 'PRICE', params: {}, field: 'value', operator: 'LESS_THAN', compare_to: 1000 }],
  }];
}), 'PAPER');
assert.equal(paperExit.decisions.PAPER.status, 'SUPPORTED');

console.log('PASS: Stage 1 execution preflight validates IR, derives deterministic decisions, and fails closed.');
