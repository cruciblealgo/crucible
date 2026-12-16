import { sha256Evidence, timestampSchema, deterministicUuid } from './contracts';
import { portfolioEngineSourceDigest } from './source-digest';
import { Decimal } from './decimal';
import { buildPortfolioProposal, portfolioProposalHash, type HoldingEvidence, type InstrumentTerms } from './portfolio-allocator';
import { emptyExecutionLedger, executeNextBar, executionLedgerHash, type CashOrderIntent, type ExecutionLedger, type ExecutionPolicy } from './execution-engine';
import { createRunManifest, runManifestHash, type RunManifest } from './run-manifest';
import type { PreparedResearchRelease, ResearchCorporateAction, ResearchDailyBar, ResearchSession } from './research-release';
import { indiaPortfolioStrategySchema, portfolioStrategyHash, type IndiaPortfolioStrategy } from './portfolio-strategy';
import { INDIA_CONDITIONAL_PORTFOLIO_IR_VERSION, conditionalPortfolioStrategyHash, conditionalPortfolioStrategySchema, type ConditionalPortfolioStrategy } from './conditional-portfolio-strategy';
import { activeFlatStrategy, evaluateConditionalAllocation, requiredConditionalListings } from './conditional-portfolio-evaluator';
import { anyPortfolioStrategyHash } from './portfolio-identity';

export const INDIA_PORTFOLIO_ENGINE = 'CRUCIBLE_PORTFOLIO_CASH_V1' as const;
const ENGINE_VERSION = 'india-portfolio-backtest-2026-11-20.1';

export interface PortfolioBacktestRequest {
  strategy: IndiaPortfolioStrategy | ConditionalPortfolioStrategy;
  prepared: PreparedResearchRelease;
  initialCapital: string;
  startedAt: string;
}

interface ActiveOrder { intent: CashOrderIntent; decisionAt: string; expiresAt: string; proposalId: string; }
function money(value: Decimal | string): string { return new Decimal(value).div('1', 2).toString(); }
function scheduled(current: string, previous: string, cadence: IndiaPortfolioStrategy['rebalance']['cadence']): boolean {
  if (cadence === 'MONTHLY') return current.slice(0, 7) !== previous.slice(0, 7);
  if (cadence === 'QUARTERLY') return Math.floor((Number(current.slice(5, 7)) - 1) / 3) !== Math.floor((Number(previous.slice(5, 7)) - 1) / 3) || current.slice(0, 4) !== previous.slice(0, 4);
  return current.slice(0, 4) !== previous.slice(0, 4);
}
function barFor(prepared: PreparedResearchRelease, listingId: string, date: string): ResearchDailyBar {
  const bar = prepared.barsByKey.get(`${listingId}:${date}`);
  if (!bar) throw new Error(`DATA_COVERAGE_BLOCKED: ${listingId} ${date} BAR_UNAVAILABLE`);
  return bar;
}
function marketBar(session: ResearchSession, bar: ResearchDailyBar) {
  return {
    listing_id: bar.listing_id, interval: '1d' as const,
    bar_start_at: session.execution_bar_start_at, bar_end_at: session.execution_bar_end_at,
    open_raw: bar.open, high_raw: bar.high, low_raw: bar.low, close_raw: bar.close,
    volume: bar.volume, vwap: null, source_event_at: bar.source_event_at,
    received_at: bar.received_at, ingested_at: session.execution_received_at,
    source_revision: bar.source_revision, quality_flags: bar.quality_flags,
  };
}
function quoteFor(bar: ResearchDailyBar, bufferWeight: string, tickSize: string): HoldingEvidence['quote'] {
  // No spread is inferred from daily bars. A declared buffer creates a
  // decision-time limit from known prior-session evidence, never a next-open.
  const close = new Decimal(bar.close);
  const buffer = close.mul(bufferWeight);
  const tick = new Decimal(tickSize);
  const quantize = (price: Decimal) => tick.mul(price.floorDiv(tick)).toString();
  return {
    bid: quantize(close.sub(buffer)), ask: quantize(close.add(buffer)),
    source_event_at: bar.source_event_at, received_at: bar.received_at, quality_flags: bar.quality_flags,
  };
}
function valuation(ledger: ExecutionLedger, prepared: PreparedResearchRelease, date: string): Decimal {
  return ledger.positions.reduce((total, position) => total.add(new Decimal(position.quantity).mul(barFor(prepared, position.listing_id, date).close)), new Decimal(ledger.cash));
}
function applyCorporateActions(ledger: ExecutionLedger, prepared: PreparedResearchRelease, sessions: ResearchSession[], sessionIndex: number, applied: ResearchCorporateAction[], appliedKeys: Set<string>, orderListings: Set<string>, exposureByListingDate: Map<string, Set<string>>): void {
  const session = sessions[sessionIndex];
  const hasExposure = exposureByListingDate.size > 0 || ledger.positions.length > 0 || orderListings.size > 0;
  const currentDate = session.session_date;
  const executionCutoffAt = session.execution_bar_start_at;
  for (const listing of prepared.release.listings) {
    const hasExposure = (ledger.positions.some(position => position.listing_id === listing.listing_id) || orderListings.has(listing.listing_id));
    const priorSessionDates = hasExposure ? new Set([prepared.warmup.session_date, ...sessions.slice(0, sessionIndex + 1).map(item => item.session_date)]) : new Set<string>();
    for (const effectiveDate of priorSessionDates) {
      const sessionIndexAtEffectiveDate = sessions.findIndex(item => item.session_date === effectiveDate);
      if (sessionIndexAtEffectiveDate < 0) continue;
      const effectiveSession = sessions[sessionIndexAtEffectiveDate];
      const wasHeldAtCutoff = exposureByListingDate.get(effectiveDate)?.has(listing.listing_id);
      const wasOrderedAtCutoff = sessionIndexAtEffectiveDate === sessionIndex && orderListings.has(listing.listing_id);
      if (!wasHeldAtCutoff && !wasOrderedAtCutoff) continue;
      if ([...prepared.actionsById.values()].flat().some(action => action.security_id === listing.security_id && action.effective_date === effectiveDate && Date.parse(action.known_at) > Date.parse(effectiveSession.execution_bar_start_at))) {
        throw new Error(`CORPORATE_ACTION_KNOWN_AFTER_EFFECTIVE_CUTOFF: ${listing.listing_id} ${effectiveDate}`);
      }
    }
    const position = ledger.positions.find(item => item.listing_id === listing.listing_id);
    const actions = [...prepared.actionsById.values()].flat().filter(action => action.security_id === listing.security_id && Date.parse(action.known_at) <= Date.parse(executionCutoffAt));
    const latest = new Map<string, ResearchCorporateAction>();
    for (const action of actions) {
      const existing = latest.get(action.action_id);
      if (!existing || action.source_revision > existing.source_revision || (action.source_revision === existing.source_revision && Date.parse(action.known_at) > Date.parse(existing.known_at))) latest.set(action.action_id, action);
    }
    for (const action of [...latest.values()].sort((a, b) => a.action_id.localeCompare(b.action_id))) {
      if (action.effective_date !== currentDate) continue;
      if (orderListings.has(listing.listing_id)) throw new Error(`CORPORATE_ACTION_REQUIRES_ORDER_REPRICE: ${action.action_id} ${currentDate}`);
      if (!position) continue;
      if (appliedKeys.has(`${listing.listing_id}:${action.action_id}`)) throw new Error('CORPORATE_ACTION_DUPLICATE_APPLICATION');
      applyCorporateActionEvent(ledger, position.listing_id, action, prepared, currentDate);
      appliedKeys.add(`${listing.listing_id}:${action.action_id}`);
      applied.push(action);
    }
  }
}
export function applyCorporateActionEvent(
  ledger: ExecutionLedger,
  listingId: string,
  action: ResearchCorporateAction,
  prepared?: PreparedResearchRelease,
  date?: string,
): void {
  const position = ledger.positions.find(item => item.listing_id === listingId);
  if (!position) return;
  if (action.action_type === 'DIVIDEND') {
    if (action.cash_per_share === null) throw new Error('DIVIDEND_CASH_TERMS_REQUIRED');
    ledger.cash = new Decimal(ledger.cash).add(new Decimal(position.quantity).mul(action.cash_per_share)).toString();
    return;
  }
  if (action.ratio_numerator === null || action.ratio_denominator === null) throw new Error('CORPORATE_ACTION_RATIO_REQUIRED');
  const numerator = new Decimal(action.ratio_numerator);
  const denominator = new Decimal(action.ratio_denominator);
  const exactQuantity = action.action_type === 'BONUS'
    ? new Decimal(position.quantity).mul(denominator.add(numerator)).div(denominator)
    : new Decimal(position.quantity).mul(numerator).div(denominator);
  const newQuantity = exactQuantity.floorDiv('1');
  const residual = exactQuantity.sub(newQuantity.toString());
  if (residual.gt('0')) {
    if (action.cash_per_share !== null) {
      ledger.cash = new Decimal(ledger.cash).add(residual.mul(action.cash_per_share)).toString();
    } else {
      if (!prepared || !date) throw new Error('FRACTIONAL_ENTITLEMENT_CLOSE_PRICE_UNAVAILABLE');
      const closePrice = barFor(prepared, listingId, date).close;
      ledger.cash = new Decimal(ledger.cash).add(residual.mul(closePrice)).toString();
    }
  }
  position.cost_basis = residual.gt('0') ? new Decimal(position.cost_basis).mul(newQuantity.toString()).div(exactQuantity).toString() : position.cost_basis;
  position.quantity = Number(newQuantity);
}
function driftExceeded(ledger: ExecutionLedger, strategy: IndiaPortfolioStrategy, prepared: PreparedResearchRelease, date: string, assets = strategy.assets): boolean {
  const total = valuation(ledger, prepared, date);
  if (total.lte('0')) throw new Error('PORTFOLIO_VALUATION_INVALID');
  const drift = assets.some(asset => {
    const quantity = ledger.positions.find(position => position.listing_id === asset.listing_id)?.quantity || 0;
    const currentValue = new Decimal(quantity).mul(barFor(prepared, asset.listing_id, date).close);
    return currentValue.sub(total.mul(asset.target_weight)).abs().gte(total.mul(strategy.rebalance.drift_tolerance_weight));
  });
  if (drift) return true;
  const targets = new Set(assets.map(asset => asset.listing_id));
  return ledger.positions.some(position => !targets.has(position.listing_id) && position.quantity > 0);
}
function metricSeries(points: Array<{ date: string; value: Decimal }>) {
  const initial = points[0].value;
  const final = points[points.length - 1].value;
  if (initial.lte('0') || final.lt('0')) throw new Error('RETURN_SERIES_INVALID');
  const returns = points.slice(1).map((point, index) => Number(point.value.div(points[index].value).sub('1')));
  const days = Math.max(1, (Date.parse(points[points.length - 1].date) - Date.parse(points[0].date)) / 86_400_000);
  const years = days / 365.25;
  const totalReturn = final.div(initial).sub('1');
  const annualizedReturn = years > 0 && final.gt('0') ? Math.pow(Number(final.div(initial)), 1 / years) - 1 : null;
  const mean = returns.length ? returns.reduce((sum, value) => sum + value, 0) / returns.length : 0;
  const variance = returns.length > 1 ? returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1) : 0;
  const volatility = Math.sqrt(variance) * Math.sqrt(252);
  let peak = initial;
  let maxDrawdown = Decimal.zero();
  for (const point of points) {
    if (point.value.gt(peak)) peak = point.value;
    maxDrawdown = Decimal.max(maxDrawdown, new Decimal(1).sub(point.value.div(peak)));
  }
  return {
    total_return_pct: Number(totalReturn.mul('100').div('1', 6)),
    annualized_return_pct: annualizedReturn === null ? null : Number((annualizedReturn * 100).toFixed(6)),
    annualized_volatility_pct: Number((volatility * 100).toFixed(6)),
    sharpe_zero_risk_free: volatility > 0 && annualizedReturn !== null ? Number((annualizedReturn / volatility).toFixed(6)) : null,
    max_drawdown_pct: Number(maxDrawdown.mul('100').div('1', 6)),
  };
}

export function runIndiaPortfolioBacktest(request: PortfolioBacktestRequest) {
  const isConditional = (request.strategy as any).schema_version === INDIA_CONDITIONAL_PORTFOLIO_IR_VERSION;
  const conditional = isConditional ? conditionalPortfolioStrategySchema.parse(request.strategy) : null;
  const strategy = conditional ? activeFlatStrategy(conditional, evaluateConditionalAllocation(conditional, request.prepared, request.prepared.warmup.session_date, request.prepared.sessions[0].decision_at).assets) : indiaPortfolioStrategySchema.parse(request.strategy);
  const canonicalStrategy = conditional || strategy;
  const prepared = request.prepared;
  const initialCapital = new Decimal(request.initialCapital);
  if (initialCapital.lte('0')) throw new Error('INITIAL_CAPITAL_INVALID');
  timestampSchema.parse(request.startedAt);
  const listingIds = conditional ? requiredConditionalListings(conditional) : new Set(strategy.assets.map(asset => asset.listing_id));
  let activeAssets = strategy.assets;
  let conditionalResolution: ReturnType<typeof evaluateConditionalAllocation> | null = null;
  const conditionalResolutions: Array<Record<string, unknown>> = [];
  let previousConditionalPath: string | null = null;
  const listings = prepared.release.listings.filter(listing => listingIds.has(listing.listing_id));
  if (listings.length !== listingIds.size) throw new Error('STRATEGY_LISTING_NOT_IN_RELEASE');
  if (!prepared.coverage.complete) throw new Error(`DATA_COVERAGE_BLOCKED: ${prepared.coverage.issues.length} reason-coded listing-session issues; no silent omissions are allowed.`);
  const sessions = prepared.sessions;
  const instruments: InstrumentTerms[] = listings.map(listing => ({ listing_id: listing.listing_id, exchange: listing.exchange, tradingsymbol: listing.tradingsymbol, tick_size: listing.tick_size, board_lot: listing.board_lot }));
  let ledger = emptyExecutionLedger(initialCapital.toString());
  const engineSource = portfolioEngineSourceDigest();
  const executionPolicy: ExecutionPolicy = {
    mode: 'BACKTEST', next_event_only: true, max_participation_pct: new Decimal(strategy.execution.max_participation_weight),
    allow_partial_fills: true, require_completed_observation: true, fee_bps: new Decimal(prepared.release.fee_schedule.proportional_rate).mul('10000'), per_fill_fee: new Decimal(prepared.release.fee_schedule.per_fill_fee),
    fee_precision: prepared.release.fee_schedule.currency_minor_unit_scale, require_quote_sequence: true, quote_max_age_ms: null,
  };
  const decisionHashes: string[] = [];
  const orderByListing = new Map<string, ActiveOrder>();
  const dormantBuys = new Map<string, ActiveOrder>();
  const corporateActionEvents: ResearchCorporateAction[] = [];
  const appliedCorporateActionKeys = new Set<string>();
  const exposureByListingDate = new Map<string, Set<string>>();
  const proposals: Array<Record<string, unknown>> = [];
  const points: Array<{ date: string; value: Decimal }> = [{ date: `${prepared.warmup.session_date}T23:59:59Z`, value: initialCapital }];
  const daily: Array<Record<string, unknown>> = [];
  let previous: ResearchSession | null = null;
  let intentCounter = 0;
  let proposalCounter = 0;
  let repriceAfterSession: string | null = null;
  let lastReview: ResearchSession | null = null;

  for (const [sessionIndex, session] of sessions.entries()) {
    applyCorporateActions(ledger, prepared, sessions, sessionIndex, corporateActionEvents, appliedCorporateActionKeys, new Set([...orderByListing.keys(), ...dormantBuys.keys()]), exposureByListingDate);
    exposureByListingDate.set(session.session_date, new Set(ledger.positions.map(position => position.listing_id)));
    for (const active of dormantBuys.values()) {
      if (Date.parse(active.expiresAt) < Date.parse(session.execution_bar_start_at)) {
        daily.push({ session_date: session.session_date, intent_id: active.intent.intent_id, status: 'EXPIRED_SIMULATED', reason_codes: ['PROPOSAL_EXPIRED'] });
        dormantBuys.delete(active.intent.listing_id);
      }
    }
    for (const active of [...orderByListing.values()].sort((left, right) => left.intent.side === right.intent.side ? left.intent.listing_id.localeCompare(right.intent.listing_id) : left.intent.side === 'SELL' ? -1 : 1)) {
      if (Date.parse(active.expiresAt) < Date.parse(session.execution_bar_start_at)) {
        orderByListing.delete(active.intent.listing_id);
        dormantBuys.delete(active.intent.listing_id);
        daily.push({ session_date: session.session_date, intent_id: active.intent.intent_id, status: 'EXPIRED_SIMULATED', reason_codes: ['PROPOSAL_EXPIRED'] });
        continue;
      }
      const terms = prepared.termsByKey.get(`${active.intent.listing_id}:${session.session_date}`);
      if (!terms || terms.trading_status !== 'ACTIVE') {
        daily.push({ session_date: session.session_date, intent_id: active.intent.intent_id, status: 'PAUSED_DATA', reason_codes: ['TRADING_NOT_ACTIVE'] });
        continue;
      }
      if (active.intent.side === 'BUY') {
        const remaining = ledger.remaining_quantities?.[active.intent.intent_id] || active.intent.quantity;
        const estimate = new Decimal(active.intent.limit_price).mul(remaining).mul(new Decimal(1).add(prepared.release.fee_schedule.proportional_rate)).add(prepared.release.fee_schedule.per_fill_fee);
        if (estimate.gt(ledger.cash)) {
          daily.push({ session_date: session.session_date, intent_id: active.intent.intent_id, status: 'WORKING_SIMULATED', reason_codes: ['DEFERRED_UNFUNDED'] });
          continue;
        }
      }
      const executionIntent = { ...active.intent, tick_size: terms.tick_size, board_lot: terms.board_lot };
      if (active.intent.quantity % terms.board_lot !== 0) throw new Error(`ORDER_LOT_TERMS_CHANGED: ${active.intent.intent_id}`);
      const result = executeNextBar(ledger, executionIntent, marketBar(session, barFor(prepared, active.intent.listing_id, session.session_date)), executionPolicy);
      ledger = result.ledger;
      decisionHashes.push(result.decision_event_hash);
      daily.push({ session_date: session.session_date, intent_id: active.intent.intent_id, status: result.status, reason_codes: result.reason_codes, decision_event_hash: result.decision_event_hash });
      if (result.status === 'FILLED_SIMULATED' || (result.ledger.remaining_quantities?.[active.intent.intent_id] || 0) === 0) orderByListing.delete(active.intent.listing_id);
    }
    const equity = valuation(ledger, prepared, session.session_date);
    points.push({ date: session.session_date, value: equity });
    daily.push({ session_date: session.session_date, cash: money(ledger.cash), equity: money(equity), fills: ledger.fills.length });
    if (session === sessions[sessions.length - 1]) break;
    if (lastReview && repriceAfterSession === null && !scheduled(session.session_date, lastReview.session_date, strategy.rebalance.cadence) && !conditional) { previous = session; continue; }
    const decisionBarDate = previous?.session_date || prepared.warmup.session_date;
    if (conditional) {
      conditionalResolution = evaluateConditionalAllocation(conditional, prepared, decisionBarDate, session.decision_at);
      activeAssets = conditionalResolution.assets;
      conditionalResolutions.push({ decision_at: session.decision_at, evidence_date: decisionBarDate, ...conditionalResolution });
    }
    const reviewSession = session;
    const isReprice = repriceAfterSession !== null && Date.parse(repriceAfterSession) < Date.parse(session.decision_at) && orderByListing.size === 0;
    if (isReprice) repriceAfterSession = null;
    if (!isReprice && (orderByListing.size > 0 || !driftExceeded(ledger, strategy, prepared, decisionBarDate, activeAssets))) { previous = session; continue; }
    const targetIds = new Set(activeAssets.map(asset => asset.listing_id));
    const proposalTargets = [
      ...activeAssets,
      ...ledger.positions.filter(position => !targetIds.has(position.listing_id) && position.quantity > 0).map(position => ({ listing_id: position.listing_id, target_weight: '0' })),
    ];
    const holdings: HoldingEvidence[] = proposalTargets.map(asset => {
      const position = ledger.positions.find(item => item.listing_id === asset.listing_id);
      const quoteBar = barFor(prepared, asset.listing_id, decisionBarDate);
      return { listing_id: asset.listing_id, quantity: position?.quantity || 0, sellable_quantity: position?.quantity || 0, quote: quoteFor(quoteBar, strategy.execution.limit_buffer_weight, prepared.termsByKey.get(`${asset.listing_id}:${decisionBarDate}`)?.tick_size || listings.find(listing => listing.listing_id === asset.listing_id)!.tick_size) };
    });
    const quoteMaxAge = Math.min(3_600_000, Math.max(1, Date.parse(session.decision_at) - Date.parse(prepared.warmup.execution_bar_end_at) + 1));
    const decisionEquity = valuation(ledger, prepared, decisionBarDate);
    const reserve = decisionEquity.mul(strategy.rebalance.cash_reserve_weight);
    const branchChanged = conditionalResolution !== null && previousConditionalPath !== null && conditionalResolution.path.join('/') !== previousConditionalPath;
    const proposalId = deterministicUuid({ strategy: canonicalStrategy, release: prepared.release.release_hash, decision_at: session.decision_at, counter: proposalCounter });
    const proposal = buildPortfolioProposal({
      targets: proposalTargets, holdings, instruments: proposalTargets.map(target => instruments.find(instrument => instrument.listing_id === target.listing_id)!).map(instrument => {
        const terms = prepared.termsByKey.get(`${instrument.listing_id}:${decisionBarDate}`);
        if (!terms) throw new Error(`TERMS_UNAVAILABLE: ${instrument.listing_id} ${decisionBarDate}`);
        return { ...instrument, tick_size: terms.tick_size, board_lot: terms.board_lot };
      }),
      constraints: {
        available_cash: ledger.cash, safety_reserve: reserve.toString(), min_trade_value: strategy.rebalance.minimum_trade_value,
        drift_tolerance_weight: strategy.rebalance.drift_tolerance_weight, max_order_participation_pct: strategy.execution.max_participation_weight,
        median_traded_value_by_listing: Object.fromEntries(proposalTargets.map(asset => [asset.listing_id, prepared.liquidityByKey.get(`${asset.listing_id}:${decisionBarDate}`)?.median_traded_value ?? null])),
        max_notional_per_order: strategy.execution.max_order_notional, fee_schedule: prepared.release.fee_schedule,
        quote_evidence_mode: 'COMPLETED_HISTORICAL', quote_max_age_ms: quoteMaxAge, require_sellable_evidence: true,
      },
      universeSnapshotHash: sha256Evidence({ release: prepared.release.release_hash, session: session.session_date, listings: [...listingIds].sort() }),
      strategyIrHash: anyPortfolioStrategyHash(canonicalStrategy), proposalId,
      createdAt: session.decision_at, expiresAt: sessions[sessions.indexOf(session) + 1].execution_bar_start_at,
    });
    proposalCounter += 1;
    const proposalHash = portfolioProposalHash(proposal);
    proposals.push({ proposal_id: proposalId, proposal_hash: proposalHash, decision_at: session.decision_at, evidence_date: decisionBarDate, reason: isReprice ? 'REPRICE_AFTER_REALIZED_SELLS' : conditional && branchChanged ? 'CONDITIONAL_BRANCH_CHANGE' : 'SCHEDULED_DRIFT', proposal, ...(conditionalResolution ? { conditional_resolution: conditionalResolution } : {}) });
    decisionHashes.push(proposalHash);
    if (proposal.legs.some(leg => leg.side === 'SELL' && leg.blocked_reason_codes.length === 0)) repriceAfterSession = session.decision_at;
    for (const leg of proposal.legs) {
      if (leg.side === null || leg.blocked_reason_codes.length > 0) continue;
      intentCounter += 1;
      (leg.side === 'BUY' && proposal.legs.some(other => other.side === 'SELL' && other.blocked_reason_codes.length === 0) ? dormantBuys : orderByListing).set(leg.listing_id, {
        proposalId, decisionAt: session.decision_at, expiresAt: proposal.expires_at,
        intent: { intent_id: `${proposalId}:L${intentCounter}`, listing_id: leg.listing_id, side: leg.side, quantity: leg.quantity, limit_price: leg.limit_price!, tick_size: leg.tick_size, created_at: session.decision_at },
      });
    }
    if (conditionalResolution) previousConditionalPath = conditionalResolution.path.join('/');
    lastReview = reviewSession;
    previous = session;
  }

  const metrics = metricSeries(points);
  const finalDate = sessions[sessions.length - 1].session_date;
  const finalEquity = valuation(ledger, prepared, finalDate);
  const totalFees = ledger.fills.reduce((sum, fill) => sum.add(fill.fee), Decimal.zero());
  const result = {
    schema_version: 'INDIA_PORTFOLIO_BACKTEST_RESULT_V1', success: true as const, hypothetical_backtest: true as const,
    engine: INDIA_PORTFOLIO_ENGINE, engine_source: ENGINE_VERSION, strategy_id: strategy.strategy_id,
    strategy_revision: strategy.strategy_revision, portfolio_id: strategy.portfolio_id,
    period: { start: sessions[0].session_date, end: finalDate, sessions: sessions.length, warmup: prepared.warmup.session_date },
    initial_capital: initialCapital.toString(), final_equity: money(finalEquity), cash: money(ledger.cash), total_fees: money(totalFees),
    metrics, positions: ledger.positions.map(position => ({ ...position, cost_basis: money(position.cost_basis) })),
    equity_curve: points.map(point => ({ date: point.date, equity: money(point.value) })), daily,
    fills: ledger.fills, proposals, corporate_actions: corporateActionEvents, open_intents: [...orderByListing.values()], dormant_intents: [...dormantBuys.values()],
    coverage: prepared.coverage, final_ledger_hash: executionLedgerHash(ledger),
    conditional_strategy: conditional ? { schema_version: INDIA_CONDITIONAL_PORTFOLIO_IR_VERSION, resolutions: conditionalResolutions } : null,
  };
  const manifest: RunManifest = createRunManifest({
    run_id: deterministicUuid({ strategy: canonicalStrategy, release: prepared.release.release_hash, initial_capital: initialCapital.toString(), period: { start: sessions[0].session_date, end: sessions[sessions.length - 1].session_date, warmup: prepared.warmup.session_date }, engine_source: engineSource, started_at: request.startedAt }),
    mode: 'BACKTEST', strategy_revision: strategy.strategy_revision, strategy_ir_hash: anyPortfolioStrategyHash(canonicalStrategy),
    engine_contract: INDIA_PORTFOLIO_ENGINE, engine_source_digest: engineSource, data_release_hash: prepared.release.release_hash, dataset_id: prepared.release.dataset_id,
    universe_snapshot_hash: sha256Evidence({ release: prepared.release.release_hash, listings: [...listingIds].sort() }),
    execution_policy_hash: sha256Evidence({ ...executionPolicy, max_participation_pct: executionPolicy.max_participation_pct.toString(), fee_bps: executionPolicy.fee_bps.toString(), per_fill_fee: executionPolicy.per_fill_fee.toString() }), cost_schedule_version: prepared.release.fee_schedule.version,
    tax_schedule_version: prepared.release.fee_schedule.version, calendar_version: prepared.release.calendar_version,
    parameters: { initial_capital: initialCapital.toString(), cadence: strategy.rebalance.cadence, drift_tolerance_weight: strategy.rebalance.drift_tolerance_weight },
    deterministic_seed: 0, started_at: request.startedAt,
    input_event_hashes: [...prepared.release.source_evidence_hashes].sort(), decision_event_hashes: decisionHashes,
  });
  return {
    ...result, run_manifest: manifest, run_manifest_hash: runManifestHash(manifest), result_hash: sha256Evidence(result),
    limitations: [
      'Historical simulation only; not broker evidence, investment advice, or a live-performance claim.',
      'Daily raw OHLC supports only the declared decision-limit next-session model; intrabar path and queue priority are not inferred.',
      'Only confirmed cash dividends and split/bonus/consolidation ratios are supported; all other lifecycle events require a separate reviewed handler.',
      ...(conditional ? ['Conditional allocations evaluate only completed-session close versus simple moving average, with no macro, intraday, or client-substituted price evidence.'] : []),
    ],
  };
}

export type IndiaPortfolioBacktestResult = ReturnType<typeof runIndiaPortfolioBacktest>;
