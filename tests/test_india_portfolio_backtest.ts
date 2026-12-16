import assert from 'node:assert/strict';
import { offlinePortfolioRelease } from './fixtures/india-portfolio-release';
import { prepareResearchRelease, finalizeResearchRelease, assertResearchReleaseEligibility, type ResearchRelease } from '../src/lib/universe/research-release';
import { indiaPortfolioStrategySchema } from '../src/lib/universe/portfolio-strategy';
import { runIndiaPortfolioBacktest } from '../src/lib/universe/portfolio-backtest';
import { deterministicUuid } from '../src/lib/universe/contracts';

function reseal(release: ResearchRelease): ResearchRelease {
  const { release_hash: _release, security_master_hash: _master, corporate_action_hash: _actions, normalized_evidence_hash: _normalized, ...payload } = release;
  return finalizeResearchRelease(payload);
}

const fixture = offlinePortfolioRelease();
const strategy = indiaPortfolioStrategySchema.parse({
  schema_version: 'CRUCIBLE_PORTFOLIO_CASH_IR_V1', portfolio_id: deterministicUuid('portfolio'), strategy_id: deterministicUuid('strategy'), strategy_revision: 1, base_currency: 'INR',
  assets: [{ listing_id: fixture.a, target_weight: '0.5' }, { listing_id: fixture.b, target_weight: '0.5' }],
  rebalance: { cadence: 'MONTHLY', drift_tolerance_weight: '0.01', minimum_trade_value: '1', cash_reserve_weight: '0' },
  execution: { evidence: 'DAILY_RAW_OHLC', fill_policy: 'NEXT_SESSION_CONSERVATIVE_LIMIT', limit_buffer_weight: '0', max_participation_weight: '1', max_order_notional: null, short_selling: false, leverage: false, fractional_orders: false },
  data_policy: { adjustment: 'RAW_WITH_VERSIONED_CORPORATE_ACTIONS', missing_data: 'FAIL_CLOSED', point_in_time_listings: true, corporate_actions_required: true },
});
const prepared = prepareResearchRelease(fixture.release, '2025-12-30', '2026-02-02', '2025-12-29');
const input = { strategy, prepared, initialCapital: '10000', startedAt: '2026-02-03T00:00:00Z' };
const first = runIndiaPortfolioBacktest(input);
const second = runIndiaPortfolioBacktest(input);
assert.equal(first.result_hash, second.result_hash, 'Cold replay must produce identical result identity');
assert.equal(first.run_manifest_hash, second.run_manifest_hash);
assert.equal(first.fills.length, 4, 'Initial 50/50 target allocates two instruments');
assert.equal(first.fills[0].occurred_at, '2025-12-31T10:00:00Z');
assert.equal(first.proposals[0].evidence_date, '2025-12-29', 'Initial decision uses only warmup close');
assert.equal(first.fills[0].price, '100');
assert.equal(first.fills[1].price, '100');
assert.equal(first.positions.find(position => position.listing_id === fixture.a)?.quantity, 47);
assert.equal(first.positions.find(position => position.listing_id === fixture.b)?.quantity, 52);
assert.equal(first.coverage.complete, true);
assert.equal(first.metrics.total_return_pct, 5);
assert.ok(first.proposals.length > 1, 'January drift should trigger a scheduled rebalance');
assert.ok(first.proposals.some(proposal => proposal.reason === 'REPRICE_AFTER_REALIZED_SELLS'));
assert.ok(Date.parse(first.fills[2].occurred_at) < Date.parse(first.fills[3].occurred_at), 'Paired BUY executes only after realized SELL and a later reprice decision');
assert.equal(first.open_intents.length, 0, 'Original paired BUY is dormant, not an active order');
assert.equal(first.hypothetical_backtest, true);
assert.equal(first.run_manifest.data_release_hash, fixture.release.release_hash);

const missing = structuredClone(fixture.release);
missing.bars = missing.bars.filter(bar => !(bar.listing_id === fixture.a && bar.trade_date === '2026-01-02'));
const missingPrepared = prepareResearchRelease(missing, '2025-12-30', '2026-02-02', '2025-12-29');
assert.equal(missingPrepared.coverage.complete, false);
assert.ok(missingPrepared.coverage.issues.some(issue => issue.code === 'BAR_UNAVAILABLE'));
assert.throws(() => runIndiaPortfolioBacktest({ ...input, prepared: missingPrepared }), /DATA_COVERAGE_BLOCKED/);

const withFees = structuredClone(fixture.release);
withFees.fee_schedule.proportional_rate = '0.0001';
withFees.fee_schedule.per_fill_fee = '1';
const feeResult = runIndiaPortfolioBacktest({ ...input, strategy: { ...strategy, assets: strategy.assets.map(asset => ({ ...asset, target_weight: '0.4' })), rebalance: { ...strategy.rebalance, cash_reserve_weight: '0.2' } }, initialCapital: '10000', prepared: prepareResearchRelease(reseal(withFees), '2025-12-30', '2025-12-31', '2025-12-29') });
assert.ok(Number(feeResult.total_fees) > 0);
assert.equal(feeResult.fills[0].fee, '1.4');

const dividendFixture = offlinePortfolioRelease({ corporateActions: [{ action_id: 'offline-dividend', security_id: fixture.securityA, action_type: 'DIVIDEND', known_at: '2025-12-29T10:00:00Z', ex_date: '2026-01-02', effective_date: '2026-01-02', ratio_numerator: null, ratio_denominator: null, cash_per_share: '2', source_revision: 0, status: 'CONFIRMED' }] });
const dividendResult = runIndiaPortfolioBacktest({ ...input, prepared: prepareResearchRelease(dividendFixture.release, '2025-12-30', '2026-02-02', '2025-12-29') });
assert.equal(dividendResult.corporate_actions.length, 1);
assert.ok(Number(dividendResult.cash) > 0);
assert.throws(() => prepareResearchRelease({ ...fixture.release, corporate_action_coverage: 'NOT_LICENSED' }, '2025-12-30', '2026-02-02', '2025-12-29'), /CORPORATE_ACTION_COVERAGE_REQUIRED/);
console.log('PASS: deterministic portfolio replay, no-lookahead warmup, coverage, fee ledger and corporate-action evidence');

const reservedStrategy = { ...strategy, assets: strategy.assets.map(asset => ({ ...asset, target_weight: '0.4' })), rebalance: { ...strategy.rebalance, cash_reserve_weight: '0.2' } };
const reserved = runIndiaPortfolioBacktest({ ...input, strategy: reservedStrategy, prepared: prepareResearchRelease(fixture.release, '2025-12-30', '2025-12-31', '2025-12-29') });
const reservedEquity = reserved.positions.reduce((sum, position) => sum + position.quantity * 100, 0);
assert.equal(reservedEquity, 8000, '40/40 targets size from gross equity, not equity net of reserve');
assert.ok(Number(reserved.cash) >= 1900 && Number(reserved.cash) <= 2000, 'Cash reserve is a post-trade constraint');
const reserveFees = structuredClone(fixture.release);
reserveFees.fee_schedule.proportional_rate = '0.000001';
const nonzeroFee = runIndiaPortfolioBacktest({ ...input, prepared: prepareResearchRelease(reseal(reserveFees), '2025-12-30', '2025-12-31', '2025-12-29') });
assert.ok(nonzeroFee.fills.length > 0, 'A 100% target is resized for explicit fees rather than always blocked');

const splitFixture = offlinePortfolioRelease({ corporateActions: [{ action_id: 'split', security_id: fixture.securityA, action_type: 'SPLIT', known_at: '2026-01-01T10:00:00Z', ex_date: '2026-01-02', effective_date: '2026-01-02', ratio_numerator: '2', ratio_denominator: '1', cash_per_share: null, source_revision: 0, status: 'CONFIRMED' }] });
const split = runIndiaPortfolioBacktest({ ...input, prepared: prepareResearchRelease(splitFixture.release, '2025-12-30', '2026-01-02', '2025-12-29') });
const splitPosition = split.positions.find(position => position.listing_id === fixture.a)!;
assert.equal(splitPosition.quantity, 100);
assert.equal(splitPosition.cost_basis, '5000', 'Whole-share split preserves aggregate cost basis');
const duplicateDividend = offlinePortfolioRelease({ corporateActions: [
  { action_id: 'dividend', security_id: fixture.securityA, action_type: 'DIVIDEND', known_at: '2025-12-30T10:00:00Z', ex_date: '2026-01-02', effective_date: '2026-01-02', ratio_numerator: null, ratio_denominator: null, cash_per_share: '1', source_revision: 0, status: 'CONFIRMED' },
  { action_id: 'dividend', security_id: fixture.securityA, action_type: 'DIVIDEND', known_at: '2025-12-31T10:00:00Z', ex_date: '2026-01-02', effective_date: '2026-01-02', ratio_numerator: null, ratio_denominator: null, cash_per_share: '2', source_revision: 1, status: 'CONFIRMED' },
] });
const revisedDividend = runIndiaPortfolioBacktest({ ...input, prepared: prepareResearchRelease(duplicateDividend.release, '2025-12-30', '2026-02-02', '2025-12-29') });
assert.equal(revisedDividend.corporate_actions.length, 1);
assert.equal(revisedDividend.corporate_actions[0].cash_per_share, '2');
const futureBar = structuredClone(fixture.release);
futureBar.bars.find(bar => bar.listing_id === fixture.a && bar.trade_date === '2026-01-01')!.received_at = '2026-01-02T10:01:00Z';
const futurePrepared = prepareResearchRelease(futureBar, '2025-12-30', '2026-02-02', '2025-12-29');
assert.ok(futurePrepared.coverage.issues.some(issue => issue.code === 'BAR_FUTURE_EVIDENCE'));
const differentPeriod = runIndiaPortfolioBacktest({ ...input, prepared: prepareResearchRelease(fixture.release, '2025-12-30', '2025-12-31', '2025-12-29') });
assert.notEqual(differentPeriod.run_manifest.run_id, first.run_manifest.run_id);
console.log('PASS: reserve exposure, fee investment, revision-aware actions, future evidence and unique run identity');

const paired = runIndiaPortfolioBacktest(input);
const firstRebalanceIndex = paired.proposals.findIndex(proposal => proposal.proposal.legs.some(leg => leg.side === 'SELL'));
if (firstRebalanceIndex >= 0) {
  const firstRebalance = paired.proposals[firstRebalanceIndex];
  const buyIntentIds = new Set(firstRebalance.proposal.legs.filter(leg => leg.side === 'BUY').map(leg => leg.listing_id));
  for (const fill of paired.fills.filter(fill => buyIntentIds.has(fill.listing_id))) {
    assert.ok(paired.proposals.some(proposal => proposal.reason === 'REPRICE_AFTER_REALIZED_SELLS'), 'Paid BUYs require a post-sale reprice proposal');
  }
}
const expiryFixture = offlinePortfolioRelease({ pricesA: ['100', '100', '100', '200', '200', '200', '200'] });
const expiryResult = runIndiaPortfolioBacktest({ ...input, prepared: prepareResearchRelease(expiryFixture.release, '2025-12-30', '2026-02-02', '2025-12-29') });
assert.ok(expiryResult.daily.some(day => day.status === 'EXPIRED_SIMULATED'), 'Unmarketable orders expire rather than filling at stale limits');
const dateRevision = offlinePortfolioRelease({ corporateActions: [
  { action_id: 'date-change', security_id: fixture.securityA, action_type: 'DIVIDEND', known_at: '2025-12-29T10:00:00Z', ex_date: '2026-01-02', effective_date: '2026-01-02', ratio_numerator: null, ratio_denominator: null, cash_per_share: '1', source_revision: 0, status: 'CONFIRMED' },
  { action_id: 'date-change', security_id: fixture.securityA, action_type: 'DIVIDEND', known_at: '2026-01-01T10:00:00Z', ex_date: '2026-01-05', effective_date: '2026-01-05', ratio_numerator: null, ratio_denominator: null, cash_per_share: '1', source_revision: 1, status: 'CONFIRMED' },
] });
const noOldDividend = runIndiaPortfolioBacktest({ ...input, prepared: prepareResearchRelease(dateRevision.release, '2025-12-30', '2026-01-02', '2025-12-29') });
assert.equal(noOldDividend.corporate_actions.length, 0, 'A revised effective date supersedes the old revision');
assert.ok(first.equity_curve[0].equity === '10000', 'Metrics include initial capital before first execution');
console.log('PASS: paired sell-first lifecycle, expiry, revised effective dates and complete return baseline');

const pendingSplit = offlinePortfolioRelease({ corporateActions: [{ action_id: 'pending-split', security_id: fixture.securityA, action_type: 'SPLIT', known_at: '2025-12-30T09:00:00Z', ex_date: '2025-12-31', effective_date: '2025-12-31', ratio_numerator: '2', ratio_denominator: '1', cash_per_share: null, source_revision: 0, status: 'CONFIRMED' }] });
assert.throws(() => runIndiaPortfolioBacktest({ ...input, prepared: prepareResearchRelease(pendingSplit.release, '2025-12-30', '2026-01-02', '2025-12-29') }), /CORPORATE_ACTION_REQUIRES_ORDER_REPRICE/, 'Pre-split quantities and limits must never remain executable across a corporate action');
const lateDividend = offlinePortfolioRelease({ corporateActions: [{ action_id: 'late-dividend', security_id: fixture.securityA, action_type: 'DIVIDEND', known_at: '2026-01-02T10:03:00Z', ex_date: '2026-01-02', effective_date: '2026-01-02', ratio_numerator: null, ratio_denominator: null, cash_per_share: '2', source_revision: 0, status: 'CONFIRMED' }] });
assert.throws(() => runIndiaPortfolioBacktest({ ...input, prepared: prepareResearchRelease(lateDividend.release, '2025-12-30', '2026-01-05', '2025-12-29') }), /CORPORATE_ACTION_KNOWN_AFTER_EFFECTIVE_CUTOFF/, 'Late-known entitlements must fail explicitly rather than disappear');
const differentInvocation = runIndiaPortfolioBacktest({ ...input, startedAt: '2026-02-03T00:00:01Z' });
assert.notEqual(differentInvocation.run_manifest.run_id, first.run_manifest.run_id, 'Different valid invocations must not collide on run identity');
const laterDiscoveredDividend = offlinePortfolioRelease({ corporateActions: [{ action_id: 'later-discovered-dividend', security_id: fixture.securityA, action_type: 'DIVIDEND', known_at: '2026-01-05T10:03:00Z', ex_date: '2026-01-02', effective_date: '2026-01-02', ratio_numerator: null, ratio_denominator: null, cash_per_share: '2', source_revision: 0, status: 'CONFIRMED' }] });
assert.throws(() => runIndiaPortfolioBacktest({ ...input, prepared: prepareResearchRelease(laterDiscoveredDividend.release, '2025-12-30', '2026-02-02', '2025-12-29') }), /CORPORATE_ACTION_KNOWN_AFTER_EFFECTIVE_CUTOFF/, 'A late discovery after the effective session must still fail closed');
console.log('PASS: corporate-action order lifecycle, late-known evidence rejection and distinct invocation identity');

// Test research release eligibility function - force production mode for testing
const originalNodeEnv = process.env.NODE_ENV;
process.env.NODE_ENV = 'production';

const zeroCostRelease = structuredClone(fixture.release);
zeroCostRelease.fee_schedule.schedule_id = 'UNVERIFIED_ZERO_COST_NOT_FOR_PRODUCTION';
assert.throws(() => prepareResearchRelease(zeroCostRelease, '2025-12-30', '2026-02-02', '2025-12-29'), /RELEASE_INELIGIBLE: UNVERIFIED_ZERO_COST_NOT_FOR_PRODUCTION is forbidden in production/);

const notLicensedActions = structuredClone(fixture.release);
notLicensedActions.corporate_action_coverage = 'NOT_LICENSED';
assert.throws(() => prepareResearchRelease(notLicensedActions, '2025-12-30', '2026-02-02', '2025-12-29'), /CORPORATE_ACTION_COVERAGE_REQUIRED/);

const emptySourceEvidence = structuredClone(fixture.release);
emptySourceEvidence.source_evidence_hashes = [];
assert.throws(() => prepareResearchRelease(emptySourceEvidence, '2025-12-30', '2026-02-02', '2025-12-29'), /RELEASE_INELIGIBLE/);

const invalidHashFormat = structuredClone(fixture.release);
invalidHashFormat.source_evidence_hashes = ['invalid-hash'];
assert.throws(() => prepareResearchRelease(invalidHashFormat, '2025-12-30', '2026-02-02', '2025-12-29'), /RELEASE_INELIGIBLE: source_evidence_hashes must contain valid sha256 hashes/);

// Test valid release passes
const validRelease = structuredClone(fixture.release);
const finalValidRelease = structuredClone(fixture.release);
assert.doesNotThrow(() => prepareResearchRelease(finalValidRelease, '2025-12-30', '2026-02-02', '2025-12-29'));

// Restore original environment
process.env.NODE_ENV = originalNodeEnv;
console.log('PASS: research release eligibility enforcement');