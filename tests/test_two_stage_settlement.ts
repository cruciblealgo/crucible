import assert from 'node:assert/strict';
import {
  partitionRebalanceProposal,
  transitionToSettlementWait,
  checkSettlementUnlock,
  calculateLegsValue,
} from '../src/lib/portfolio/two-stage-rebalance';
import { BrokerBasketLegInput } from '../src/lib/portfolio/broker-basket-contract';

console.log('--- Testing Two-Stage Settlement & SEBI 80/20 Margin Partitioner ---');

const testLegs: BrokerBasketLegInput[] = [
  // Sells: 10 TCS @ 3500 = ₹35,000; 20 INF_BEES @ 250 = ₹5,000. Total Sell = ₹40,000
  { symbol: 'TCS', exchange: 'NSE', transaction_type: 'SELL', quantity: 10, order_type: 'LIMIT', price: 3500 },
  { symbol: 'NIFTYBEES', exchange: 'NSE', transaction_type: 'SELL', quantity: 20, order_type: 'LIMIT', price: 250 },
  // Buys: 15 RELIANCE @ 2000 = ₹30,000; 10 GOLDBEES @ 700 = ₹7,000. Total Buy = ₹37,000
  { symbol: 'RELIANCE', exchange: 'NSE', transaction_type: 'BUY', quantity: 15, order_type: 'LIMIT', price: 2000 },
  { symbol: 'GOLDBEES', exchange: 'NSE', transaction_type: 'BUY', quantity: 10, order_type: 'LIMIT', price: 700 },
];

// 1. Scenario A: High Available Cash (₹50,000) >= Gross Buy (₹37,000)
// Must resolve to UNIFIED mode without partitioning
const highCashPlan = partitionRebalanceProposal(testLegs, {
  availableCash: 50000,
  now: new Date('2026-11-23T10:00:00.000Z'),
});

assert.equal(highCashPlan.mode, 'UNIFIED');
assert.equal(highCashPlan.availableCash, 50000);
assert.equal(highCashPlan.grossSellValue, 40000);
assert.equal(highCashPlan.grossBuyValue, 37000);
assert.equal(highCashPlan.shortfall, 0);
assert.ok(highCashPlan.unified);
assert.equal(highCashPlan.unified.legs.length, 4);
assert.equal(highCashPlan.tranche1_sell, undefined);
assert.equal(highCashPlan.tranche2_buy, undefined);
console.log('✓ Scenario A: High cash correctly yields UNIFIED single basket');

// 2. Scenario B: Low Available Cash (₹5,000) < Gross Buy (₹37,000)
// With conservative 80% credit ratio: Total Sell = ₹40,000 -> 80% Released Margin = ₹32,000
// Buying Power = ₹5,000 + ₹32,000 = ₹37,000 == Gross Buy (Zero Shortfall)
// Must resolve to TWO_STAGE mode
const twoStagePlan = partitionRebalanceProposal(testLegs, {
  availableCash: 5000,
  settlementCreditRatio: 0.80,
  settlementWaitMinutes: 15,
  now: new Date('2026-11-23T10:00:00.000Z'),
});

assert.equal(twoStagePlan.mode, 'TWO_STAGE');
assert.equal(twoStagePlan.status, 'TRANCHE_1_PENDING');
assert.equal(twoStagePlan.availableCash, 5000);
assert.equal(twoStagePlan.grossSellValue, 40000);
assert.equal(twoStagePlan.grossBuyValue, 37000);
assert.equal(twoStagePlan.projectedCredit, 32000, '80% conservative early pay-in margin must equal ₹32,000');
assert.equal(twoStagePlan.projectedAvailableBuyingPower, 37000);
assert.equal(twoStagePlan.shortfall, 0);
assert.ok(twoStagePlan.tranche1_sell);
assert.ok(twoStagePlan.tranche2_buy);
assert.equal(twoStagePlan.tranche1_sell.legs.length, 2);
assert.equal(twoStagePlan.tranche1_sell.transaction_type, 'SELL');
assert.equal(twoStagePlan.tranche1_sell.totalValue, 40000);
assert.equal(twoStagePlan.tranche2_buy.legs.length, 2);
assert.equal(twoStagePlan.tranche2_buy.transaction_type, 'BUY');
assert.equal(twoStagePlan.tranche2_buy.totalValue, 37000);
console.log('✓ Scenario B: Low cash correctly partitions into TWO_STAGE with 80% conservative credit');

// 2b. Check Explicit 100% credit override (where broker RMS confirms full credit)
const fullCreditPlan = partitionRebalanceProposal(testLegs, {
  availableCash: 5000,
  settlementCreditRatio: 1.00,
  now: new Date('2026-11-23T10:00:00.000Z'),
});
assert.equal(fullCreditPlan.projectedCredit, 40000, 'Explicit 100% Demat CNC credit must be ₹40,000');
assert.equal(fullCreditPlan.projectedAvailableBuyingPower, 45000);
console.log('✓ Scenario B2: Explicit 100% credit override verified');

// 3. Scenario C: Shortfall Detection
// Available Cash = ₹1,000. Conservative Credit (80%) = ₹32,000. Total Buying Power = ₹33,000.
// Gross Buy = ₹37,000. Shortfall = ₹4,000.
const shortfallPlan = partitionRebalanceProposal(testLegs, {
  availableCash: 1000,
  now: new Date('2026-11-23T10:00:00.000Z'),
});

assert.equal(shortfallPlan.mode, 'TWO_STAGE');
assert.equal(shortfallPlan.shortfall, 4000, 'Must accurately flag ₹4,000 cash shortfall');
console.log('✓ Scenario C: Accurately flags required capital injection/shortfall');

// 4. Scenario D: State Transitions & Settlement Unlock Timer
const baseTime = new Date('2026-11-23T10:00:00.000Z');

// Must reject moving to SETTLEMENT_WAIT before Tranche 1 is submitted
assert.throws(
  () => transitionToSettlementWait(twoStagePlan, baseTime),
  /INVALID_STATUS_FOR_SETTLEMENT_WAIT/,
  'Plan must be in TRANCHE_1_SUBMITTED status to enter SETTLEMENT_WAIT'
);

const submittedPlan = { ...twoStagePlan, status: 'TRANCHE_1_SUBMITTED' as const };
const waitingPlan = transitionToSettlementWait(submittedPlan, baseTime);

assert.equal(waitingPlan.status, 'SETTLEMENT_WAIT');
assert.equal(waitingPlan.settlementReleaseAt, '2026-11-23T10:15:00.000Z');

// 5 minutes in: still locked
const fiveMinsIn = new Date('2026-11-23T10:05:00.000Z');
const checkLocked = checkSettlementUnlock(waitingPlan, fiveMinsIn);
assert.equal(checkLocked.readyForStage2, false);
assert.equal(checkLocked.remainingWaitSeconds, 600); // 10 minutes left

// 15 minutes in: unlocked
const fifteenMinsIn = new Date('2026-11-23T10:15:00.000Z');
const checkUnlocked = checkSettlementUnlock(waitingPlan, fifteenMinsIn);
assert.equal(checkUnlocked.readyForStage2, true);
assert.equal(checkUnlocked.remainingWaitSeconds, 0);

// 20 minutes in: unlocked
const twentyMinsIn = new Date('2026-11-23T10:20:00.000Z');
const checkPast = checkSettlementUnlock(waitingPlan, twentyMinsIn);
assert.equal(checkPast.readyForStage2, true);
assert.equal(checkPast.remainingWaitSeconds, 0);

console.log('✓ Scenario D: Settlement timer and unlock transitions verified');

console.log('ALL TWO-STAGE SETTLEMENT TESTS PASSED ✅');
