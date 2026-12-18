import { z } from 'zod';
import { isIndexSymbol, StrategyMasterSchema } from '@/schemas/masterSchema';
import { assertBlueprintCertification } from './blueprint-certification';
import { SCALAR_ENGINE } from './manifest';
import { collectConditionSemanticIssues } from './condition-semantics';

export type ExecutionMode = 'BACKTEST' | 'PAPER' | 'LIVE';

export type ExecutionErrorCode =
  | 'IR_REQUIRED'
  | 'IR_MIGRATION_REQUIRED'
  | 'IR_INVALID'
  | 'SEMANTICS_UNSUPPORTED'
  | 'BLUEPRINT_CERTIFICATION_REQUIRED'
  | 'LIVE_DEPLOYMENT_NOT_IMPLEMENTED'
  | 'STRATEGY_REVISION_MISMATCH'
  | 'US_LEAN_NOT_CONFIGURED'
  | 'US_DATA_SNAPSHOT_REQUIRED'
  | 'US_INSTRUMENT_UNSUPPORTED'
  | 'US_DATA_PERIOD_NOT_COVERED'
  | 'BROKER_PAPER_REQUIRED';

export interface ExecutionIssue {
  code: ExecutionErrorCode;
  path: string;
  message: string;
}

export interface ExecutionDecision {
  mode: ExecutionMode;
  status: 'SUPPORTED' | 'SEMANTICS_UNSUPPORTED' | 'LIVE_UNAVAILABLE';
  engine: 'CRUCIBLE_SCALAR_V1' | null;
  issues: ExecutionIssue[];
  limitations: string[];
}

export interface PreflightSuccess {
  ok: true;
  strategyIR: z.infer<typeof StrategyMasterSchema>;
  decisions: Record<ExecutionMode, ExecutionDecision>;
}

export interface PreflightFailure {
  ok: false;
  status: 400 | 422;
  code: string;
  error: string;
  issues: ExecutionIssue[];
  preflight?: Record<ExecutionMode, ExecutionDecision>;
}

type StrategyIR = z.infer<typeof StrategyMasterSchema>;
type ConditionBlock = StrategyIR['entry_conditions'][number];
type Condition = ConditionBlock['conditions'][number];

const SOURCE_KEYS = new Set(['pythoncode', 'generatedcode', 'sourcecode', 'usercode']);
const UNSUPPORTED_DATA_INDICATORS = new Set(['PCR', 'OI_CHANGE', 'CVD']);
const SUPPORTED_RISK_MODES = new Set(['PERCENTAGE', 'POINTS', 'RUPEES', 'ATR_MULTIPLE']);

const SUPERVISOR_LIMITATION =
  'Supervisor drawdown/cooldown/open-position limits are not certified execution controls; do not rely on them as enforced risk limits.';
const BACKTEST_LIMITATION =
  'Limited single-symbol scalar semantics; only the declared indicator/risk subset is evaluated.';
const PAPER_LIMITATION =
  'Paper execution does not provide full broker fill, borrow, cost, or margin fidelity.';

const UNSUPPORTED_ROOT_FIELDS = {
  pairs_config: 'Pairs and cross-instrument spread accounting require a dedicated runner.',
  config_type: 'Alternate configuration types are not implemented by the scalar runner.',
  market_segment: 'Alternate market-segment configuration is not implemented by the scalar runner.',
  in_session_microstructure: 'Raw session records are not executable; use canonical timeframe fields.',
  us_session_microstructure: 'Raw US session records are not executable; use canonical timeframe fields.',
  portfolio_assets: 'Multi-asset portfolio execution requires a dedicated runner.',
  rebalance_cadence: 'Portfolio rebalancing semantics are not implemented by the scalar runner.',
  macro_trigger: 'Macro-trigger execution semantics are not implemented by the scalar runner.',
  spread_structure: 'Opaque spread lifecycle semantics are not implemented by the scalar runner.',
  wing_relief_sequencing: 'Wing-relief sequencing is not implemented by the scalar runner.',
  drift_tolerance_pct: 'Portfolio drift tolerance is not implemented by the scalar runner.',
  trend_shield_enabled: 'Portfolio trend shields are not implemented by the scalar runner.',
  re_entry_rules: 'Opaque re-entry lifecycle semantics are not implemented by the scalar runner.',
  strike_recenter_threshold_pct: 'Strike recentering is not implemented by the scalar runner.',
  straddle_width_pct: 'Straddle width lifecycle semantics are not implemented by the scalar runner.',
  initial_adjustment_trigger: 'Position adjustment triggers are not implemented by the scalar runner.',
  adjustment_strategy: 'Position adjustment strategies are not implemented by the scalar runner.',
  dte_mode: 'DTE lifecycle semantics are not implemented by the scalar runner.',
  confirmation_timeframe: 'Multi-timeframe confirmation is not implemented by the scalar runner.',
  entry_timeframe: 'A separate entry timeframe is not implemented by the scalar runner.',
  vcp_contraction_count: 'VCP contraction semantics are not implemented by the scalar runner.',
  oi_change_threshold_pct: 'Opaque OI threshold semantics are not implemented by the scalar runner.',
  price_oi_correlation: 'Price/OI correlation buildup semantics are not implemented by the scalar runner.',
  buildup_type: 'Opaque OI buildup lifecycle semantics are not implemented by the scalar runner.',
  orb_period_minutes: 'Opening-range execution is blocked by the current ORB timestamp/lookahead defect.',
  breakout_confirmation: 'Opening-range breakout confirmation is not implemented by the scalar runner.',
  volume_multiplier_threshold: 'The scalar engine does not implement the volume multiplier extension.',
  atr_trailing_multiplier: 'The ATR trailing extension is not implemented by the scalar runner.',
} as const;

type UnsupportedRootField = keyof typeof UNSUPPORTED_ROOT_FIELDS;

function escapePathSegment(segment: string | number): string {
  return String(segment).replace(/~/g, '~0').replace(/\//g, '~1');
}

function findSourcePath(value: unknown, path = '', seen = new WeakSet<object>()): string | null {
  if (!value || typeof value !== 'object') return null;
  if (seen.has(value)) return null;
  seen.add(value);

  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const result = findSourcePath(value[index], `${path}/${index}`, seen);
      if (result !== null) return result;
    }
    return null;
  }

  for (const [key, nested] of Object.entries(value)) {
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    const nestedPath = `${path}/${escapePathSegment(key)}`;
    if (SOURCE_KEYS.has(normalizedKey)) return nestedPath;
    const result = findSourcePath(nested, nestedPath, seen);
    if (result !== null) return result;
  }
  return null;
}

/** Reject source-bearing keys recursively, including snake/camel/mixed-case aliases. */
export function containsSource(value: unknown): boolean {
  return findSourcePath(value) !== null;
}

function issue(code: ExecutionErrorCode, path: string, message: string): ExecutionIssue {
  return { code, path, message };
}

function failure(code: ExecutionErrorCode, error: string, issues: ExecutionIssue[], preflight?: Record<ExecutionMode, ExecutionDecision>): PreflightFailure {
  return { ok: false, status: 422, code, error, issues, ...(preflight ? { preflight } : {}) };
}

function unsupported(path: string, message: string): ExecutionIssue {
  return issue('SEMANTICS_UNSUPPORTED', path, message);
}

function schemaPath(path: PropertyKey[]): string {
  if (path.length === 0) return '/';
  return `/${path.map(segment => escapePathSegment(String(segment))).join('/')}`;
}

function legacyBlueprintIssues(
  strategy: StrategyIR,
  legacy?: { errors?: string[]; support?: { runnable: boolean; code: string; reasons: string[] } },
  certification?: { engineVersion?: string; dataSnapshotHash?: string },
): ExecutionIssue[] {
  const source = (strategy as Record<string, any>).legacy_blueprint;
  const id = (strategy as Record<string, any>).blueprint_id;
  const issues: ExecutionIssue[] = [];
  for (const error of legacy?.errors ?? []) {
    issues.push(unsupported('/blueprint', error || 'Legacy blueprint normalization failed.'));
  }
  for (const reason of legacy?.support?.reasons ?? []) {
    issues.push(unsupported('/blueprint', reason || 'Legacy blueprint execution semantics are incomplete.'));
  }
  if (source === undefined && id === undefined) return issues;
  if (!source || typeof source !== 'object' || Array.isArray(source) || typeof id !== 'string') {
    issues.push(issue('BLUEPRINT_CERTIFICATION_REQUIRED', '/blueprint_id', 'Legacy blueprint execution requires a server-recognized blueprint ID and reviewed source evidence.'));
    return issues;
  }
  try {
    // Client support metadata never grants execution. Only an exact source/IR/
    // engine/data match in the server-owned registry can certify a blueprint.
    assertBlueprintCertification({
      blueprintId: id,
      source,
      strategyIR: strategy,
      engine: SCALAR_ENGINE,
      engineVersion: certification?.engineVersion || '',
      dataSnapshotHash: certification?.dataSnapshotHash || '',
    });
  } catch (error) {
    issues.push(issue('BLUEPRINT_CERTIFICATION_REQUIRED', '/blueprint', error instanceof Error ? error.message : 'Reviewed blueprint certification is required.'));
  }
  return issues;
}

function collectConditionIssues(path: string, blocks: ConditionBlock[], issues: ExecutionIssue[]): void {
  blocks.forEach((block, blockIndex) => {
    const blockPath = `${path}/${blockIndex}`;
    if (block.direction === 'SHORT') {
      issues.push(unsupported(`${blockPath}/direction`, 'SHORT condition blocks are unsupported for long-only cash equity.'));
    }

    block.conditions.forEach((condition: Condition, conditionIndex) => {
      const conditionPath = `${blockPath}/conditions/${conditionIndex}`;
      if (UNSUPPORTED_DATA_INDICATORS.has(condition.indicator)) {
        issues.push(unsupported(
          `${conditionPath}/indicator`,
          `${condition.indicator} has substituted or incomplete market-data semantics in the scalar engine.`,
        ));
      }
      if (condition.indicator === 'SUPERTREND' && condition.field.toLowerCase() === 'direction') {
        issues.push(unsupported(`${conditionPath}/field`, 'The SUPERTREND direction field is not implemented by the scalar engine.'));
      }

      const comparison = condition.compare_to;
      if (typeof comparison === 'string') {
        const normalized = comparison.toUpperCase();
        if (normalized === 'ORB_HIGH' || normalized === 'ORB_LOW') {
          issues.push(unsupported(
            `${conditionPath}/compare_to`,
            'Opening-range comparisons are blocked by the current ORB timestamp/lookahead defect.',
          ));
        }
        if (UNSUPPORTED_DATA_INDICATORS.has(normalized)) {
          issues.push(unsupported(
            `${conditionPath}/compare_to`,
            `${normalized} string references have substituted or incomplete market-data semantics.`,
          ));
        }
        return;
      }

      if (typeof comparison === 'object' && comparison !== null) {
        if (UNSUPPORTED_DATA_INDICATORS.has(comparison.indicator)) {
          issues.push(unsupported(
            `${conditionPath}/compare_to/indicator`,
            `${comparison.indicator} has substituted or incomplete market-data semantics in the scalar engine.`,
          ));
        }
        if (comparison.indicator === 'SUPERTREND' && comparison.field.toLowerCase() === 'direction') {
          issues.push(unsupported(
            `${conditionPath}/compare_to/field`,
            'The SUPERTREND direction field is not implemented by the scalar engine.',
          ));
        }
      }
    });
  });
}

function collectCommonIssues(
  strategy: StrategyIR,
  options?: {
    legacyBlueprint?: {
      errors?: string[];
      support?: { runnable: boolean; code: string; reasons: string[] };
    };
    blueprintCertification?: { engineVersion?: string; dataSnapshotHash?: string };
  },
  requestedMode: ExecutionMode = 'BACKTEST',
): ExecutionIssue[] {
  const issues: ExecutionIssue[] = [];

  // A client-provided SUPPORTED value is never an execution grant. Conversely,
  // an explicit unsupported marker must remain authoritative after validation.
  if (strategy.semantic_status === 'SEMANTICS_UNSUPPORTED') {
    issues.push(unsupported('/semantic_status', 'The strategy is marked inspection-only; complete execution semantics are required.'));
  }
  issues.push(...legacyBlueprintIssues(strategy, options?.legacyBlueprint, options?.blueprintCertification));

  const { market, timeframe, risk_management: risk } = strategy;
  const isUsVenue = market.exchange === 'NASDAQ' || market.exchange === 'NYSE' || market.exchange === 'NYSE_ARCA' || market.exchange === 'NYSE_AMERICAN' || market.exchange === 'BATS';
  if (isUsVenue && requestedMode !== 'LIVE') {
    issues.push(unsupported('/market/exchange', 'NASDAQ/US execution is unavailable; no production US LEAN worker is certified for this gate.'));
  } else if (!isUsVenue && market.exchange !== 'NSE' && market.exchange !== 'BSE') {
    issues.push(unsupported('/market/exchange', 'This Stage 1 scalar gate supports only NSE/BSE cash equity venues.'));
  }
  if (market.symbols.length !== 1) {
    issues.push(unsupported('/market/symbols', 'Exactly one explicitly selected symbol is required; universe and multi-symbol execution are unsupported.'));
  }
  if (market.universe_filter != null) {
    issues.push(unsupported('/market/universe_filter', 'Universe filtering requires a dedicated scanner runner.'));
  }
  if (strategy.scanner_universe != null) {
    issues.push(unsupported('/scanner_universe', 'Scanner universes require a dedicated scanner runner.'));
  }
  if (market.asset_class !== 'EQUITY') {
    issues.push(unsupported('/market/asset_class', 'Only cash EQUITY is supported by this Stage 1 scalar gate.'));
  }

  for (const field of Object.keys(UNSUPPORTED_ROOT_FIELDS) as UnsupportedRootField[]) {
    if (strategy[field] !== undefined) {
      issues.push(unsupported(`/${field}`, UNSUPPORTED_ROOT_FIELDS[field]));
    }
  }
  if (strategy.meta.archetype === 'EQUITY_INTRADAY_ORB') {
    issues.push(unsupported('/meta/archetype', 'Opening-range execution is blocked by the current ORB timestamp/lookahead defect.'));
  }
  if (strategy.regime_adaptive) {
    issues.push(unsupported('/regime_adaptive', 'Regime-adaptive execution is not implemented by the scalar runner.'));
  }
  if (strategy.exit_rules.length > 0) {
    issues.push(unsupported('/exit_rules', 'Stateful exit_rules are not implemented by the scalar runtime.'));
  }

  if (strategy.execution_legs.length !== 1) {
    issues.push(unsupported('/execution_legs', 'Exactly one execution leg is required; missing or multi-leg interpretations are unsupported.'));
  }
  strategy.execution_legs.forEach((leg, index) => {
    const legPath = `/execution_legs/${index}`;
    if (leg.instrument_type !== 'EQUITY') {
      issues.push(unsupported(`${legPath}/instrument_type`, 'Option and futures legs are not supported by this cash-equity scalar gate.'));
    }
    if (leg.order_type !== 'MARKET') {
      issues.push(unsupported(`${legPath}/order_type`, 'Only MARKET orders have certified scalar execution semantics.'));
    }
    if (leg.lot_size_override !== undefined) {
      issues.push(unsupported(`${legPath}/lot_size_override`, 'Lot-size overrides are not certified by the scalar runner.'));
    }
    if (leg.leg_risk_mechanics !== undefined) {
      issues.push(unsupported(`${legPath}/leg_risk_mechanics`, 'Opaque per-leg risk mechanics are not implemented; use canonical risk_management fields.'));
    }
    if (leg.strike_selection !== undefined || leg.strike !== undefined || leg.strike_price !== undefined || leg.expiry_preference !== undefined || leg.expiry !== undefined) {
      issues.push(unsupported(`${legPath}/contract`, 'Strike and expiry declarations require a contract-aware derivatives runner.'));
    }
    if (leg.dte_days !== undefined) {
      issues.push(unsupported(`${legPath}/dte_days`, 'Per-leg DTE semantics are not implemented by the scalar runner.'));
    }
    if (leg.days_to_expiry !== undefined) {
      issues.push(unsupported(`${legPath}/days_to_expiry`, 'Per-leg expiry-day semantics are not implemented by the scalar runner.'));
    }
  });
  if (market.asset_class === 'EQUITY') {
    market.symbols.forEach((symbol, index) => {
      if (isIndexSymbol(symbol)) {
        issues.push(unsupported(`/market/symbols/${index}`, `${symbol} is a spot index and cannot be traded as cash equity.`));
      }
    });
  }

  if (strategy.execution_legs[0]?.action === 'SELL') {
    issues.push(unsupported('/execution_legs/0/action', 'A first SELL equity leg is unsupported; scalar backtests force a long entry and paper cannot certify equity shorts.'));
  }

  if (risk.trailing_sl != null && !SUPPORTED_RISK_MODES.has(risk.trailing_sl.mode)) {
    issues.push(unsupported('/risk_management/trailing_sl/mode', `${risk.trailing_sl.mode} lacks certified scalar trailing-stop semantics.`));
  }
  for (const [field, config] of [['stop_loss', risk.stop_loss], ['target_profit', risk.target_profit]] as const) {
    if (!config) {
      issues.push(unsupported(`/risk_management/${field}`, `Explicit ${field} is required for Stage 1 execution.`));
      continue;
    }
    if (!SUPPORTED_RISK_MODES.has(config.mode)) {
      issues.push(unsupported(`/risk_management/${field}/mode`, `${config.mode} lacks certified scalar stop/target semantics.`));
    }
  }
  if (risk.max_daily_loss && risk.max_daily_loss.mode !== 'RUPEES' && risk.max_daily_loss.mode !== 'PERCENTAGE') {
    issues.push(unsupported('/risk_management/max_daily_loss/mode', 'Daily loss limits must use RUPEES or PERCENTAGE.'));
  }

  if (timeframe.entry_time != null) {
    issues.push(unsupported('/timeframe/entry_time', 'Explicit entry_time scheduling is not implemented by the scalar runtime.'));
  }
  if (timeframe.square_off_time !== undefined && timeframe.square_off_time !== timeframe.mandatory_square_off) {
    issues.push(unsupported('/timeframe/square_off_time', 'Conflicting square_off_time and mandatory_square_off declarations are not executable.'));
  }
  if (timeframe.base_timeframe !== undefined && timeframe.base_timeframe !== timeframe.candle_interval) {
    issues.push(unsupported('/timeframe/base_timeframe', 'Separate base and execution timeframes are not implemented by the scalar runtime.'));
  }
  if (timeframe.expiry_date !== undefined) {
    issues.push(unsupported('/timeframe/expiry_date', 'Explicit expiry-date semantics require a contract-aware runner.'));
  }
  if (timeframe.dte_target !== undefined) {
    issues.push(unsupported('/timeframe/dte_target', 'DTE target semantics are not implemented by the scalar runner.'));
  }
  if (timeframe.dte_days !== undefined) {
    issues.push(unsupported('/timeframe/dte_days', 'DTE day semantics are not implemented by the scalar runner.'));
  }

  collectConditionIssues('/regime_filters', strategy.regime_filters, issues);
  collectConditionIssues('/entry_conditions', strategy.entry_conditions, issues);
  collectConditionIssues('/exit_conditions', strategy.exit_conditions, issues);
  for (const [path, blocks] of [['/regime_filters', strategy.regime_filters], ['/entry_conditions', strategy.entry_conditions], ['/exit_conditions', strategy.exit_conditions]] as const) {
    const semanticIssues: Array<{ path: string; message: string }> = [];
    collectConditionSemanticIssues(path, blocks, semanticIssues);
    for (const item of semanticIssues) issues.push(unsupported(item.path, item.message));
  }
  return issues;
}

function limitationsFor(mode: ExecutionMode): string[] {
  if (mode === 'BACKTEST') {
    return [
      BACKTEST_LIMITATION,
      'Backtest slippage and statutory costs are modeled approximations, not broker-certified fills or a complete cost ledger.',
      SUPERVISOR_LIMITATION,
    ];
  }
  if (mode === 'PAPER') {
    return [
      PAPER_LIMITATION,
      'Paper fills use simplified prices with zero transaction costs and no broker execution guarantee.',
      SUPERVISOR_LIMITATION,
    ];
  }
  return ['Live deployment is not implemented; no live worker, broker dispatch, or order placement is available.'];
}

function scalarDecision(mode: 'BACKTEST' | 'PAPER', issues: ExecutionIssue[]): ExecutionDecision {
  return {
    mode,
    status: issues.length > 0 ? 'SEMANTICS_UNSUPPORTED' : 'SUPPORTED',
    engine: 'CRUCIBLE_SCALAR_V1',
    issues: issues.map(item => ({ ...item })),
    limitations: limitationsFor(mode),
  };
}

function liveDecision(): ExecutionDecision {
  return {
    mode: 'LIVE',
    status: 'LIVE_UNAVAILABLE',
    engine: null,
    issues: [issue(
      'LIVE_DEPLOYMENT_NOT_IMPLEMENTED',
      '/mode',
      'Live deployment is not implemented. No live worker is dispatched and no orders are placed.',
    )],
    limitations: limitationsFor('LIVE'),
  };
}

/**
 * Validate canonical IR and derive execution support on the server.
 *
 * Schema validity is not an execution grant. This gate intentionally certifies
 * only the conservative NSE/BSE single-symbol cash-equity scalar subset.
 */
export function preflightStrategy(
  raw: unknown,
  requestedMode: ExecutionMode = 'BACKTEST',
  options?: {
    legacyBlueprint?: {
      errors?: string[];
      support?: { runnable: boolean; code: string; reasons: string[] };
    };
    blueprintCertification?: { engineVersion?: string; dataSnapshotHash?: string };
  },
): PreflightSuccess | PreflightFailure {
  const sourcePath = findSourcePath(raw);
  if (sourcePath !== null) {
    const message = 'Python/source-code strategies are not accepted or executed. Migrate to StrategyMasterSchema IR.';
    return failure(
      'IR_MIGRATION_REQUIRED',
      `IR_MIGRATION_REQUIRED: ${message}`,
      [issue('IR_MIGRATION_REQUIRED', sourcePath, message)],
    );
  }

  let candidate = raw;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const envelope = raw as Record<string, any>;
    const wrapped = envelope.strategy_ir ?? envelope.strategy_spec ?? envelope.strategy_schema ?? envelope.schema ?? envelope.resolved_strategy ?? envelope.strategy;
    if (wrapped !== undefined) {
      candidate = wrapped?.resolved_strategy ?? wrapped?.strategy_ir ?? wrapped;
    }
  }
  if (candidate === undefined || candidate === null) {
    const message = 'A StrategyMasterSchema JSON object is required.';
    return failure('IR_REQUIRED', `IR_REQUIRED: ${message}`, [issue('IR_REQUIRED', '/', message)]);
  }
  if (typeof candidate !== 'object' || Array.isArray(candidate)) {
    const message = 'Malformed strategy IR: expected a non-array StrategyMasterSchema JSON object.';
    return failure('IR_INVALID', `IR_INVALID: ${message}`, [issue('IR_INVALID', '/', message)]);
  }

  const parsed = StrategyMasterSchema.safeParse(candidate);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(item => issue('IR_INVALID', schemaPath(item.path), item.message));
    return failure('IR_INVALID', 'IR_INVALID: StrategyMasterSchema validation failed.', issues);
  }
  if (parsed.data.entry_conditions.length === 0) {
    const message = 'At least one explicit entry condition is required; scheduled/no-entry interpretation is not allowed.';
    return failure('IR_INVALID', `IR_INVALID: ${message}`, [issue('IR_INVALID', '/entry_conditions', message)]);
  }

  const commonIssues = collectCommonIssues(parsed.data, options, requestedMode);
  if ((candidate as Record<string, unknown>).legacy_blueprint !== undefined) {
    const evidenceIssues = legacyBlueprintIssues(candidate as StrategyIR, options?.legacyBlueprint, options?.blueprintCertification);
    for (const evidence of evidenceIssues) {
      if (!commonIssues.some(existing => existing.path === evidence.path && existing.message === evidence.message)) commonIssues.push(evidence);
    }
  }

  const decisions: Record<ExecutionMode, ExecutionDecision> = {
    BACKTEST: scalarDecision('BACKTEST', commonIssues),
    PAPER: scalarDecision('PAPER', commonIssues),
    LIVE: liveDecision(),
  };

  // LIVE remains a successful IR preflight with an unavailable decision. The
  // route owns the 501 response; malformed IR still fails above for every mode.
  if (requestedMode !== 'LIVE') {
    const selected = decisions[requestedMode];
    if (selected.status === 'SEMANTICS_UNSUPPORTED') {
      const detail = selected.issues.map(item => `${item.path}: ${item.message}`).join(' ');
      return failure('SEMANTICS_UNSUPPORTED', `SEMANTICS_UNSUPPORTED: ${detail}`, selected.issues, decisions);
    }
  }

  return { ok: true, strategyIR: parsed.data, decisions };
}
