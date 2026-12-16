import assert from 'node:assert/strict';
import { offlinePortfolioRelease } from './fixtures/india-portfolio-release';
import { prepareResearchRelease, finalizeResearchRelease } from '../src/lib/universe/research-release';
import { conditionalPortfolioStrategySchema, conditionalPortfolioStrategyHash, resolveConditionalTargets } from '../src/lib/universe/conditional-portfolio-strategy';
import { evaluateConditionalAllocation } from '../src/lib/universe/conditional-portfolio-evaluator';
import { applyCorporateActionEvent, runIndiaPortfolioBacktest } from '../src/lib/universe/portfolio-backtest';
import { normalizeNseCorporateActions } from '../src/lib/universe/upstox-research-evidence';
import type { ExecutionLedger } from '../src/lib/universe/execution-engine';
import type { ResearchCorporateAction } from '../src/lib/universe/research-release';
import { indiaPortfolioFromLegacy, resolveLegacyPortfolioAliases } from '../src/lib/universe/portfolio-strategy';
import { deterministicUuid } from '../src/lib/universe/contracts';

const fixture = offlinePortfolioRelease({ dates: ['2025-12-26', '2025-12-29', '2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02', '2026-01-05', '2026-02-02'], pricesA: ['100', '100', '50', '200', '200', '200', '200', '200'] });
const strategy = conditionalPortfolioStrategySchema.parse({
  schema_version: 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1',
  portfolio_id: deterministicUuid('conditional-portfolio'),
  strategy_id: deterministicUuid('conditional-strategy'),
  strategy_revision: 1,
  base_currency: 'INR',
  root: {
    type: 'if', id: 'momentum',
    condition: { type: 'price_vs_sma', listing_id: fixture.a, lookback_sessions: 2, operator: 'GTE' },
    then: { type: 'allocation', id: 'risk-on', assets: [{ listing_id: fixture.a, target_weight: '1' }] },
    else: { type: 'allocation', id: 'defensive', assets: [{ listing_id: fixture.b, target_weight: '1' }] },
  },
  rebalance: { cadence: 'MONTHLY', drift_tolerance_weight: '0.000001', minimum_trade_value: '1', cash_reserve_weight: '0' },
  execution: { evidence: 'DAILY_RAW_OHLC', fill_policy: 'NEXT_SESSION_CONSERVATIVE_LIMIT', limit_buffer_weight: '0', max_participation_weight: '1', max_order_notional: null, short_selling: false, leverage: false, fractional_orders: false },
  data_policy: { adjustment: 'RAW_WITH_VERSIONED_CORPORATE_ACTIONS', missing_data: 'FAIL_CLOSED', point_in_time_listings: true, corporate_actions_required: true },
});
assert.equal(conditionalPortfolioStrategyHash(strategy), conditionalPortfolioStrategyHash(structuredClone(strategy)));
assert.throws(() => conditionalPortfolioStrategySchema.parse({ ...strategy, root: { ...strategy.root, else: { type: 'allocation', id: 'bad', assets: [{ listing_id: fixture.b, target_weight: '0.8' }] } } }), /cash reserve must equal exactly 1/);
assert.throws(() => conditionalPortfolioStrategySchema.parse({ ...strategy, root: { ...strategy.root, id: 'duplicate', then: { type: 'allocation', id: 'duplicate', assets: [{ listing_id: fixture.a, target_weight: '1' }] } } }), /Duplicate node ID/);

const firstPrepared = prepareResearchRelease(fixture.release, '2025-12-30', '2025-12-31', '2025-12-29');
const initial = evaluateConditionalAllocation(strategy, firstPrepared, '2025-12-29', '2025-12-30T10:03:00Z');
assert.deepEqual(initial.path, ['momentum:then', 'risk-on']);
assert.equal(initial.assets[0].listing_id, fixture.a);
assert.equal(initial.comparisons[0].close, '100');
assert.equal(initial.comparisons[0].average, '100');

const nextPrepared = prepareResearchRelease(fixture.release, '2025-12-30', '2026-01-02', '2025-12-29');
const next = evaluateConditionalAllocation(strategy, nextPrepared, '2025-12-30', '2025-12-31T10:03:00Z');
assert.deepEqual(next.path, ['momentum:else', 'defensive'], 'A falling close below SMA must select ELSE using only completed evidence');
assert.equal(next.comparisons[0].average, '75');
const later = evaluateConditionalAllocation(strategy, nextPrepared, '2025-12-31', '2026-01-01T10:03:00Z');
assert.deepEqual(later.path, ['momentum:then', 'risk-on'], 'A recovery above SMA must select THEN without current-session lookahead');
assert.equal(later.comparisons[0].average, '125');

const replayInput = { strategy, prepared: prepareResearchRelease(fixture.release, '2025-12-30', '2026-02-02', '2025-12-29'), initialCapital: '10000', startedAt: '2026-02-03T00:00:00Z' };
const first = runIndiaPortfolioBacktest(replayInput);
const second = runIndiaPortfolioBacktest(replayInput);
assert.equal(first.result_hash, second.result_hash, 'Conditional replay must be deterministic');
assert.equal(first.run_manifest.strategy_ir_hash, conditionalPortfolioStrategyHash(strategy), 'Run hashes the whole tree, not only its active branch');
assert.ok(first.conditional_strategy.resolutions.some((resolution: any) => resolution.path.includes('momentum:else')));
assert.ok(first.conditional_strategy.resolutions.some((resolution: any) => resolution.path.includes('momentum:then')));
assert.ok(first.proposals.some((proposal: any) => proposal.reason === 'CONDITIONAL_BRANCH_CHANGE'));
assert.ok(first.proposals.every((proposal: any) => proposal.conditional_resolution.resolution_hash));
assert.ok(first.proposals.every((proposal: any) => proposal.conditional_resolution.comparisons.every((comparison: any) => comparison.evidence_hashes.length === 2)));
assert.ok(first.positions.every((position: any) => [fixture.a, fixture.b].includes(position.listing_id)));

const shorterHistory = structuredClone(fixture.release);
shorterHistory.bars = shorterHistory.bars.filter(bar => !(bar.listing_id === fixture.a && bar.trade_date === '2025-12-29'));
const shorterPrepared = prepareResearchRelease(shorterHistory, '2025-12-30', '2025-12-31', '2025-12-29');
assert.throws(() => evaluateConditionalAllocation(strategy, shorterPrepared, '2025-12-29', '2025-12-30T10:03:00Z'), /CONDITIONAL_WARMUP_REQUIRED/, 'Missing moving-average history must fail closed');

const saved = indiaPortfolioFromLegacy({ conditional_root: strategy.root, rebalance: strategy.rebalance, execution: strategy.execution, data_policy: strategy.data_policy }, { strategy_id: strategy.strategy_id, strategy_revision: 1, portfolio_id: strategy.portfolio_id });
assert.equal(saved.schema_version, 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1');
assert.deepEqual(saved.root, strategy.root);
assert.equal(resolveConditionalTargets(strategy.root, () => false).assets[0].listing_id, fixture.b);

const uiConditional = {
  config_type: 'PORTFOLIO_REBALANCE',
  portfolio_assets: [{ sym: 'OFFLINEA', weightPct: 80 }, { sym: 'OFFLINEB', weightPct: 20 }],
  conditional_root: {
    type: 'if', id: 'ui-condition', symbol: 'OFFLINEA',
    condition: { type: 'price_vs_sma', listing_id: 'OFFLINEA', lookback_sessions: 30, operator: 'GTE' },
    then: { type: 'allocation', id: 'ui-then', assets: [{ listing_id: 'OFFLINEA', symbol: 'OFFLINEA', target_weight: '0.6' }, { listing_id: 'OFFLINEB', symbol: 'OFFLINEB', target_weight: '0.2' }] },
    else: { type: 'allocation', id: 'ui-else', assets: [{ listing_id: fixture.a, target_weight: '0.8' }] },
  },
  rebalance_cadence: 'QUARTERLY', drift_tolerance_pct: 3,
  rebalance_policy: { minimum_trade_value: '25', cash_reserve_weight: '0.2' },
};
const resolvedUi = resolveLegacyPortfolioAliases(uiConditional, fixture.release.listings) as any;
const canonicalUi: any = indiaPortfolioFromLegacy(resolvedUi, { strategy_id: strategy.strategy_id, strategy_revision: 1, portfolio_id: strategy.portfolio_id });
assert.equal(canonicalUi.root.condition.listing_id, fixture.a, 'A UI symbol in listing_id must resolve through the release');
assert.equal(canonicalUi.root.then.assets[1].listing_id, fixture.b);
assert.deepEqual(canonicalUi.root.then.assets[0], { listing_id: fixture.a, target_weight: '0.6' }, 'UI-only asset fields must not enter canonical IR');
assert.equal('symbol' in canonicalUi.root.condition, false);
assert.equal(canonicalUi.rebalance.cadence, 'QUARTERLY');
assert.equal(canonicalUi.rebalance.drift_tolerance_weight, '0.03');
assert.equal(canonicalUi.rebalance.cash_reserve_weight, '0.2');
assert.equal(canonicalUi.rebalance.minimum_trade_value, '25');
assert.throws(() => indiaPortfolioFromLegacy({ ...canonicalUi, root: { ...canonicalUi.root, then: { ...canonicalUi.root.then, assets: [{ listing_id: fixture.a, target_weight: '1' }] } } }), /cash reserve must equal exactly 1/, 'Branch weights must include the reserve');
const wrongListing = structuredClone(uiConditional);
wrongListing.conditional_root.else.assets[0].listing_id = deterministicUuid('not-in-release');
assert.throws(() => indiaPortfolioFromLegacy(resolveLegacyPortfolioAliases(wrongListing, fixture.release.listings), { strategy_id: strategy.strategy_id, strategy_revision: 1, portfolio_id: strategy.portfolio_id }), /INSTRUMENT_NOT_IN_RELEASE/);
const canonicalRoundTrip: any = indiaPortfolioFromLegacy(canonicalUi, { strategy_id: strategy.strategy_id, strategy_revision: 1, portfolio_id: strategy.portfolio_id });
assert.deepEqual(canonicalRoundTrip, canonicalUi, 'Canonical root/policy revisions survive an edit/save round trip');

function corporateAction(
  actionType: ResearchCorporateAction['action_type'],
  ratioNumerator: string,
  ratioDenominator: string,
): ResearchCorporateAction {
  return {
    action_id: `offline-${actionType.toLowerCase()}`,
    security_id: 'offline-security',
    action_type: actionType,
    known_at: '2026-01-01T10:00:00Z',
    ex_date: '2026-01-02',
    effective_date: '2026-01-02',
    ratio_numerator: ratioNumerator,
    ratio_denominator: ratioDenominator,
    cash_per_share: null,
    source_revision: 0,
    status: 'CONFIRMED',
  };
}

function quantityAfterCorporateAction(action: ResearchCorporateAction): number {
  const ledger: ExecutionLedger = {
    cash: '0',
    positions: [{ listing_id: 'offline-listing', quantity: 100, cost_basis: '10000' }],
    fills: [],
    reserved_buy_notional: '0',
  };
  applyCorporateActionEvent(ledger, 'offline-listing', action);
  return ledger.positions[0]!.quantity;
}

assert.equal(quantityAfterCorporateAction(corporateAction('BONUS', '1', '1')), 200, '1:1 bonus doubles held shares');
assert.equal(quantityAfterCorporateAction(corporateAction('BONUS', '2', '1')), 300, '2:1 bonus adds two shares per held share');
assert.equal(quantityAfterCorporateAction(corporateAction('BONUS', '1', '2')), 150, '1:2 bonus adds half a share per held share');

const splitIsin = 'INE00000001';
const [parsedSplit] = normalizeNseCorporateActions(
  [{
    symbol: 'OFFLINE',
    isin: splitIsin,
    exDate: '2026-01-02',
    subject: 'Split From Rs 10 Per Share To Rs 2',
    faceVal: '10',
  }],
  { [splitIsin]: 'offline-security' },
  '2026-01-02',
  '2026-01-02',
);
assert.equal(parsedSplit.ratio_numerator, '10', 'Split numerator is the pre-split face value');
assert.equal(parsedSplit.ratio_denominator, '2', 'Split denominator is the post-split face value');
assert.equal(
  quantityAfterCorporateAction(
    corporateAction('SPLIT', parsedSplit.ratio_numerator!, parsedSplit.ratio_denominator!),
  ),
  500,
  'A 10:2 face-value split multiplies held shares by five',
);

const slashSplitIsin = 'INE00000002';
const [parsedSlashSplit] = normalizeNseCorporateActions(
  [{
    symbol: 'OFFLINE',
    isin: slashSplitIsin,
    exDate: '2026-01-02',
    subject: 'Split From Rs 10/- Per Share To Rs 2/-',
    faceVal: '10',
  }],
  { [slashSplitIsin]: 'offline-security' },
  '2026-01-02',
  '2026-01-02',
);
assert.equal(parsedSlashSplit.ratio_numerator, '10', 'Rupee-denominated split subject with /- suffixes parses as 10:2');
assert.equal(parsedSlashSplit.ratio_denominator, '2', 'Rupee-denominated split subject with /- suffixes parses as 10:2');

const consolidationIsin = 'INE00000003';
const [parsedConsolidation] = normalizeNseCorporateActions(
  [{
    symbol: 'OFFLINE',
    isin: consolidationIsin,
    exDate: '2026-01-02',
    subject: 'CONSOLIDATION To Rs 10',
    faceVal: '1',
  }],
  { [consolidationIsin]: 'offline-security' },
  '2026-01-02',
  '2026-01-02',
);
assert.equal(parsedConsolidation.action_type, 'SPLIT', 'Consolidation announcements are retained as split actions');
assert.equal(parsedConsolidation.ratio_numerator, '1', 'Consolidation announcement parses as 1:10');
assert.equal(parsedConsolidation.ratio_denominator, '10', 'Consolidation announcement parses as 1:10');

const bonusIsin = 'INE00000004';
const [parsedBonus] = normalizeNseCorporateActions(
  [{
    symbol: 'OFFLINE',
    isin: bonusIsin,
    exDate: '2026-01-02',
    subject: 'Bonus Ncrps 3:1',
    faceVal: '1',
  }],
  { [bonusIsin]: 'offline-security' },
  '2026-01-02',
  '2026-01-02',
);
assert.equal(parsedBonus.action_type, 'BONUS', 'Bonus announcements remain bonus actions');
assert.equal(parsedBonus.ratio_numerator, '3', 'Multi-word bonus title parses as 3:1');
assert.equal(parsedBonus.ratio_denominator, '1', 'Multi-word bonus title parses as 3:1');

console.log('PASS conditional portfolio: strict tree, exact allocations, no-lookahead SMA branches, deterministic replay, UI conversion, canonical round-trip, branch-change proposals, fail-closed evidence, corporate-action multipliers, and real-format NSE announcement parsing.');
