import assert from 'node:assert/strict';
import {
  Decimal, buildPortfolioProposal, portfolioProposalHash, splitPortfolioProposal,
  type HoldingEvidence, type InstrumentTerms,
} from '../src/lib/universe/portfolio-allocator';
import { createRunManifest, runManifestHash, assertForwardPaperManifest } from '../src/lib/universe/run-manifest';

const listingId = crypto.randomUUID();
const secondId = crypto.randomUUID();
const instrument: InstrumentTerms = { listing_id: listingId, exchange: 'NSE', tradingsymbol: 'NIFTYBEES', tick_size: '0.01', board_lot: 1 };
const secondInstrument: InstrumentTerms = { ...instrument, listing_id: secondId, tradingsymbol: 'GOLDBEES' };
const holding: HoldingEvidence = {
  listing_id: listingId, quantity: 10, sellable_quantity: 10,
  quote: { bid: '99.90', ask: '100.10', source_event_at: '2026-01-05T04:00:00Z', received_at: '2026-01-05T04:00:01Z', quality_flags: [] },
};
const constraints = {
  available_cash: '10000.00', safety_reserve: '100.00', min_trade_value: '1.00', drift_tolerance_weight: '0.01',
  max_order_participation_pct: '0.05', median_traded_value_by_listing: { [listingId]: '1000000.00', [secondId]: '1000000.00' },
  max_notional_per_order: '50000.00', require_sellable_evidence: true as const,
  fee_schedule: { schedule_id: 'offline-zero', version: '1', effective_from: '2020-01-01T00:00:00Z', effective_to: null, proportional_rate: '0', per_fill_fee: '0', rounding_mode: 'HALF_UP' as const, currency_minor_unit_scale: 2 as const },
  quote_max_age_ms: 120000,
};
const base = {
  targets: [{ listing_id: listingId, target_weight: '0.50' }], holdings: [holding], instruments: [instrument], constraints,
  universeSnapshotHash: `sha256:${'a'.repeat(64)}`, strategyIrHash: `sha256:${'b'.repeat(64)}`,
  proposalId: crypto.randomUUID(), createdAt: '2026-01-05T04:01:00Z', expiresAt: '2026-01-05T04:11:00Z',
};
const proposal = buildPortfolioProposal(base);
assert.equal(proposal.contract_version, 'CRUCIBLE_PORTFOLIO_CASH_V1');
assert.equal(proposal.execution_enabled, false);
assert.equal(proposal.legs[0].current_quantity, 10);
assert.equal(proposal.legs[0].side, 'BUY');
assert.equal(proposal.legs[0].limit_price, '100.10');
assert.equal(proposal.legs[0].tick_size, '0.01');
assert.equal(proposal.blocked, false);
assert.equal(portfolioProposalHash(proposal), portfolioProposalHash(structuredClone(proposal)));
assert.ok(Number(proposal.cash_after_estimated_orders) <= 10000);
assert.throws(() => splitPortfolioProposal({ ...proposal, legs: Array.from({ length: 11 }, (_, i) => ({ ...proposal.legs[0], leg_id: `L${i + 1}` })) }), /REQUIRES_REALLOCATION/);

assert.equal(new Decimal('0.1').add('0.2').toString(), '0.3');
assert.equal(new Decimal('100.10').mul(40).toString(), '4004');
assert.equal(new Decimal('100.00').sub('0.01').toString(), '99.99');
assert.equal(new Decimal('100').div('0.01').toString(), '10000');
assert.equal(new Decimal('1.00').div('0.03', 6).toString(), '33.333333');
assert.equal(new Decimal('100').floorDiv('3'), 33n);
assert.equal(new Decimal('-0.50').abs().toString(), '0.5');

const missingSellable = buildPortfolioProposal({ ...base, targets: [{ listing_id: listingId, target_weight: '0.00' }], holdings: [{ ...holding, sellable_quantity: null }] });
assert.ok(missingSellable.legs[0].blocked_reason_codes.includes('SELLABLE_EVIDENCE_UNAVAILABLE'));
assert.throws(() => buildPortfolioProposal({ ...base, holdings: [{ ...holding, quote: { ...holding.quote, quality_flags: ['STALE'] } }] }), /QUOTE_QUALITY_BLOCKED/);
assert.throws(() => buildPortfolioProposal({ ...base, targets: [{ listing_id: secondId, target_weight: '0.50' }], holdings: [], instruments: [instrument, secondInstrument] }), /HOLDING_EVIDENCE_REQUIRED/);
assert.throws(() => buildPortfolioProposal({ ...base, holdings: [holding, { ...holding, listing_id: secondId }] }), /UNMAPPED_HOLDINGS/);
assert.throws(() => buildPortfolioProposal({ ...base, targets: [{ listing_id: listingId, target_weight: '1.50' }] }));
assert.throws(() => buildPortfolioProposal({ ...base, expiresAt: '2026-01-05T04:00:00Z' }), /PROPOSAL_EXPIRY_INVALID/);
const sellProposal = buildPortfolioProposal({ ...base, targets: [{ listing_id: listingId, target_weight: '0.00' }] });
assert.equal(sellProposal.legs[0].side, 'SELL');
assert.equal(sellProposal.legs[0].limit_price, '99.90');
assert.throws(() => buildPortfolioProposal({ ...base, targets: [{ listing_id: listingId, target_weight: '1.00' }], holdings: [{ ...holding, quantity: 0, sellable_quantity: 0 }], constraints: { ...constraints, available_cash: '0', median_traded_value_by_listing: { [listingId]: '1000000.00' } } }), /INSUFFICIENT_PORTFOLIO_VALUE/);
const blockedAdv = buildPortfolioProposal({ ...base, constraints: { ...constraints, max_order_participation_pct: '0.00001' } });
assert.ok(blockedAdv.legs.some(leg => leg.blocked_reason_codes.includes('EXCEEDS_ADV_PARTICIPATION')));
assert.equal(blockedAdv.cash_after_estimated_orders, '10000', 'Blocked legs cannot consume cash');
assert.equal(sellProposal.cash_after_estimated_orders, '10999', 'Sale proceeds are included in gross cash');
const charged = buildPortfolioProposal({ ...base, constraints: { ...constraints, fee_schedule: { ...constraints.fee_schedule, proportional_rate: '0.001', per_fill_fee: '0.005' } } });
assert.equal(charged.legs[0].quantity, 44);
assert.equal(charged.estimated_fees, '4.41', 'Explicit fee schedule is rounded half-up to minor currency units');
assert.equal(charged.cash_after_estimated_orders, '5591.19');
assert.throws(() => buildPortfolioProposal({ ...base, holdings: [{ ...holding, quote: { ...holding.quote, source_event_at: '2026-01-05T03:55:00Z' } }] }), /QUOTE_STALE/);
assert.throws(() => buildPortfolioProposal({ ...base, constraints: { ...constraints, fee_schedule: { ...constraints.fee_schedule, effective_from: '2027-01-01T00:00:00Z' } } }), /FEE_SCHEDULE_NOT_EFFECTIVE/);
const lots = buildPortfolioProposal({ ...base, targets: [{ listing_id: listingId, target_weight: '0.12' }], holdings: [{ ...holding, quantity: 15, sellable_quantity: 15 }], instruments: [{ ...instrument, board_lot: 5 }] });
assert.equal(lots.legs[0].raw_target_quantity, 13);
assert.equal(lots.legs[0].target_quantity, 10);
assert.equal(lots.legs[0].quantity, 5);
assert.ok(!lots.legs[0].blocked_reason_codes.includes('ORDER_DELTA_NOT_BOARD_LOT_MULTIPLE'));
const nonLotDelta = buildPortfolioProposal({ ...base, targets: [{ listing_id: listingId, target_weight: '0.15' }], holdings: [{ ...holding, quantity: 12, sellable_quantity: 12 }], instruments: [{ ...instrument, board_lot: 5 }] });
assert.ok(nonLotDelta.legs[0].blocked_reason_codes.includes('ORDER_DELTA_NOT_BOARD_LOT_MULTIPLE'));
const fullLotLiquidation = buildPortfolioProposal({ ...base, targets: [{ listing_id: listingId, target_weight: '0' }], holdings: [{ ...holding, quantity: 15, sellable_quantity: 15 }], instruments: [{ ...instrument, board_lot: 5 }] });
assert.equal(fullLotLiquidation.legs[0].target_quantity, 0);
assert.equal(fullLotLiquidation.legs[0].quantity, 15);
assert.equal(fullLotLiquidation.cash_after_estimated_orders, '11498.5');

const secondHolding = { ...holding, listing_id: secondId, quantity: 0, sellable_quantity: 0 };
const cashOnlyRebalance = buildPortfolioProposal({ ...base, targets: [{ listing_id: listingId, target_weight: '0' }, { listing_id: secondId, target_weight: '1' }], holdings: [holding, secondHolding], instruments: [instrument, secondInstrument], constraints: { ...constraints, available_cash: '900', safety_reserve: '0' } });
const rebalancedBuy = cashOnlyRebalance.legs.find(leg => leg.side === 'BUY');
assert.ok(rebalancedBuy && rebalancedBuy.blocked_reason_codes.length === 0, 'Executable sale proceeds can fund a planned paired rebalance');
assert.ok(cashOnlyRebalance.legs.find(leg => leg.side === 'SELL')?.blocked_reason_codes.length === 0);
assert.equal(cashOnlyRebalance.cash_after_estimated_orders, '97.2', 'Paired rebalance cash equals available cash plus proceeds minus buys and fees');
const feeHeavySell = buildPortfolioProposal({ ...base, targets: [{ listing_id: listingId, target_weight: '0.05' }], constraints: { ...constraints, available_cash: '0', safety_reserve: '0', fee_schedule: { ...constraints.fee_schedule, per_fill_fee: '10000' } } });
assert.equal(feeHeavySell.blocked, true);
assert.equal(feeHeavySell.cash_after_estimated_orders, '0');

const manifest = createRunManifest({
  run_id: crypto.randomUUID(), mode: 'FORWARD_PAPER', strategy_revision: 1, strategy_ir_hash: base.strategyIrHash,
  engine_contract: 'CRUCIBLE_PORTFOLIO_CASH_V1', engine_source_digest: `sha256:${'c'.repeat(64)}`,
  dataset_id: crypto.randomUUID(), data_release_hash: `sha256:${'d'.repeat(64)}`, universe_snapshot_hash: base.universeSnapshotHash,
  execution_policy_hash: `sha256:${'e'.repeat(64)}`, cost_schedule_version: 'offline-cost-v1', tax_schedule_version: 'offline-tax-v1', calendar_version: 'offline-calendar-v1',
  parameters: { fixture: true }, deterministic_seed: 42, started_at: '2026-01-05T04:00:00Z', input_event_hashes: [base.universeSnapshotHash], decision_event_hashes: [],
});
assert.equal(runManifestHash(manifest), runManifestHash(structuredClone(manifest)));
assertForwardPaperManifest(manifest, '2026-01-05T04:00:00Z');
assert.throws(() => assertForwardPaperManifest(manifest, '2026-01-05T03:59:00Z'), /BACKFILL_FORBIDDEN/);
console.log('PASS: exact portfolio allocation, cash/sellability/ADV gates, run manifests and decimal arithmetic');
