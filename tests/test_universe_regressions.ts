import assert from 'node:assert/strict';
import { Decimal, buildPortfolioProposal, type HoldingEvidence, type InstrumentTerms } from '../src/lib/universe/portfolio-allocator';
import { emptyExecutionLedger, executeNextBar, type CashOrderIntent, type ExecutionPolicy } from '../src/lib/universe/execution-engine';
import { createUniverseSnapshot } from '../src/lib/universe/security-master';
import { assertForwardPaperManifest } from '../src/lib/universe/run-manifest';
import { assertBrokerCapability } from '../src/lib/universe/contracts';
import { INDIA_BROKER_CAPABILITIES } from '../src/lib/universe/broker-capabilities';
import type { MarketBar } from '../src/lib/universe/contracts';

assert.equal(new Decimal('-0.50').toString(), '-0.5');
assert.equal(new Decimal('1').div('2').toString(), '0.5');
assert.equal(new Decimal('1').div('3', 6).toString(), '0.333333');
assert.equal(new Decimal('100').div('0.01').toString(), '10000');
assert.equal(new Decimal('100.00').sub('0.01').toString(), '99.99');
assert.equal(new Decimal('100.00').mul(new Decimal('0.0001')).div('10000').toString(), '0.000001');
assert.equal(new Decimal('0.1').add('0.2').toString(), '0.3');

const id = crypto.randomUUID();
const instrument: InstrumentTerms = { listing_id: id, exchange: 'NSE', tradingsymbol: 'NIFTYBEES', tick_size: '0.01', board_lot: 1 };
const holding: HoldingEvidence = { listing_id: id, quantity: 10, sellable_quantity: 10, quote: { bid: '99.90', ask: '100.10', source_event_at: '2026-01-05T04:00:00Z', received_at: '2026-01-05T04:00:01Z', quality_flags: [] } };
const base = {
  targets: [{ listing_id: id, target_weight: '0.00' }], holdings: [holding], instruments: [instrument],
  constraints: { available_cash: '10000', safety_reserve: '0', min_trade_value: '0', drift_tolerance_weight: '0', max_order_participation_pct: '1', median_traded_value_by_listing: { [id]: '1000000' }, max_notional_per_order: null, require_sellable_evidence: true as const, fee_schedule: { schedule_id: 'offline-zero', version: '1', effective_from: '2020-01-01T00:00:00Z', effective_to: null, proportional_rate: '0', per_fill_fee: '0', rounding_mode: 'HALF_UP' as const, currency_minor_unit_scale: 2 as const }, quote_max_age_ms: 120000 },
  universeSnapshotHash: `sha256:${'a'.repeat(64)}`, strategyIrHash: `sha256:${'b'.repeat(64)}`, proposalId: crypto.randomUUID(), createdAt: '2026-01-05T04:01:00Z', expiresAt: '2026-01-05T04:11:00Z',
};
assert.throws(() => buildPortfolioProposal({ ...base, targets: [base.targets[0], base.targets[0]] }), /DUPLICATE_TARGET_LISTING_ID/);
assert.throws(() => buildPortfolioProposal({ ...base, targets: [{ listing_id: id, target_weight: '-0.50' }] }), /Target weight|target_weight|DECIMAL/);
assert.throws(() => buildPortfolioProposal({ ...base, constraints: { ...base.constraints, available_cash: '-10000' } }), /Cash cannot be negative/);
const sell = buildPortfolioProposal(base);
assert.equal(sell.legs[0].quantity, 10, 'One zero target cannot liquidate twice');

const policy: ExecutionPolicy = { mode: 'BACKTEST', next_event_only: true, max_participation_pct: new Decimal('0.01'), allow_partial_fills: true, require_completed_observation: true, fee_bps: new Decimal('0'), per_fill_fee: new Decimal('0'), fee_precision: 2, require_quote_sequence: true, quote_max_age_ms: 1000 };
const intent: CashOrderIntent = { intent_id: crypto.randomUUID(), listing_id: id, side: 'BUY', quantity: 15, limit_price: '100.00', tick_size: '0.01', created_at: '2026-01-05T04:00:00Z' };
const bar: MarketBar = { listing_id: id, interval: '1d', bar_start_at: '2026-01-05T04:00:00Z', bar_end_at: '2026-01-05T10:00:00Z', open_raw: '99', high_raw: '102', low_raw: '98', close_raw: '101', volume: 1000, vwap: '100', source_event_at: '2026-01-05T10:00:00Z', received_at: '2026-01-05T10:01:00Z', ingested_at: '2026-01-05T10:02:00Z', source_revision: 0, quality_flags: [] };
assert.throws(() => executeNextBar(emptyExecutionLedger('10000'), { ...intent, created_at: '2026-01-05T03:45:01Z' }, { ...bar, bar_start_at: '2026-01-05T03:45:00Z' }, policy), /PRE_INTENT_BAR_CONTENT_FORBIDDEN/);
const once = executeNextBar(emptyExecutionLedger('10000'), intent, bar, policy);
const replay = executeNextBar(once.ledger, intent, bar, policy);
assert.equal(replay.ledger.cash, once.ledger.cash, 'Replay cannot charge cash twice');
assert.equal(replay.ledger.fills.length, 1);
assert.equal(replay.reason_codes[0], 'REPLAY_NOOP');
const secondEvent = executeNextBar(once.ledger, intent, { ...bar, bar_start_at: '2026-01-06T04:00:00Z', bar_end_at: '2026-01-06T10:00:00Z', source_event_at: '2026-01-06T10:00:00Z', received_at: '2026-01-06T10:01:00Z', ingested_at: '2026-01-06T10:02:00Z' }, policy);
assert.equal(secondEvent.ledger.positions[0].quantity, 15);
assert.equal(secondEvent.ledger.remaining_quantities[intent.intent_id], 0);
assert.equal(secondEvent.ledger.fills.length, 2);
const completed = executeNextBar(secondEvent.ledger, intent, { ...bar, bar_start_at: '2026-01-07T04:00:00Z', bar_end_at: '2026-01-07T10:00:00Z', source_event_at: '2026-01-07T10:00:00Z', received_at: '2026-01-07T10:01:00Z', ingested_at: '2026-01-07T10:02:00Z' }, policy);
assert.equal(completed.status, 'WORKING_SIMULATED');
assert.equal(completed.ledger.cash, secondEvent.ledger.cash, 'Completed order cannot create another fill');

const offsetManifest: any = { mode: 'FORWARD_PAPER', started_at: '2026-01-05T05:00:00+05:30' };
assert.doesNotThrow(() => assertForwardPaperManifest(offsetManifest, '2026-01-05T05:00:00+05:30'));
assert.throws(() => assertForwardPaperManifest(offsetManifest, '2026-01-05T04:00:00+05:30'), /BACKFILL_FORBIDDEN/);
for (const capability of Object.values(INDIA_BROKER_CAPABILITIES)) assert.throws(() => assertBrokerCapability(capability, 'DIRECT_EXECUTION'), /BROKER_CAPABILITY_BLOCKED/);
assert.throws(() => assertBrokerCapability({ ...INDIA_BROKER_CAPABILITIES.ZERODHA, hosted_basket: 'CERTIFIED', connection: 'UNVERIFIED', approval_reference: null }, 'HOSTED_BASKET'), /BROKER_CAPABILITY_BLOCKED/);
console.log('PASS: negative/fractional decimals, duplicate targets, replay idempotency, next-bar and capability regressions');
