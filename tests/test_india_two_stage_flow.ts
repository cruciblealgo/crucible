/**
 * tests/test_india_two_stage_flow.ts
 *
 * End-to-end integration test suite for the India Two-Stage Rebalance Pipeline:
 * - SEBI 80/20 Peak Margin partitioning
 * - Fail-closed multi-broker token resolution
 * - Anti-margin-shortfall Tranche 1 verification gate
 * - Settlement wait transitions and reconciler cron maturation
 * - Abnormal overnight drift circuit breaker
 */

import assert from 'node:assert/strict';
import { partitionRebalanceProposal, transitionToSettlementWait, checkSettlementUnlock } from '../src/lib/portfolio/two-stage-rebalance';
import { resolveBrokerInstrument } from '../src/lib/portfolio/broker-instrument-resolver';
import { createBrokerBasketPlan, brokerBasketPlanHash } from '../src/lib/portfolio/broker-basket-contract';
import { assertCorporateActionDriftSanity } from '../src/lib/portfolio/system-guard';

async function runTests() {
  console.log('--- STARTING INDIA TWO-STAGE FLOW INTEGRATION SUITE ---');

  // Test 1: Sufficient Cash yields UNIFIED single basket
  console.log('Test 1: Unified single basket with sufficient cash...');
  const highCashPartition = partitionRebalanceProposal([
    { symbol: 'RELIANCE', exchange: 'NSE', transaction_type: 'SELL', quantity: 10, order_type: 'LIMIT', price: 2885, product: 'CNC' },
    { symbol: 'NIFTYBEES', exchange: 'NSE', transaction_type: 'BUY', quantity: 50, order_type: 'LIMIT', price: 270, product: 'CNC' },
  ], { availableCash: 50000 });

  assert.equal(highCashPartition.mode, 'UNIFIED');
  assert.equal(highCashPartition.status, 'TRANCHE_1_PENDING');
  assert.equal(highCashPartition.shortfall, 0);
  assert.ok(highCashPartition.unified);
  assert.equal(highCashPartition.unified.legs.length, 2);
  console.log('  PASS: High cash creates unified single basket.');

  // Test 2: Low Cash partitions into SEBI 80/20 Two-Stage Plan
  console.log('Test 2: Low cash partitions into SEBI 80/20 Two-Stage Plan...');
  const lowCashPartition = partitionRebalanceProposal([
    { symbol: 'RELIANCE', exchange: 'NSE', transaction_type: 'SELL', quantity: 10, order_type: 'LIMIT', price: 2885, product: 'CNC' }, // 28,850
    { symbol: 'NIFTYBEES', exchange: 'NSE', transaction_type: 'BUY', quantity: 100, order_type: 'LIMIT', price: 270, product: 'CNC' },  // 27,000
  ], { availableCash: 1000, settlementCreditRatio: 0.80 });

  assert.equal(lowCashPartition.mode, 'TWO_STAGE');
  assert.equal(lowCashPartition.status, 'TRANCHE_1_PENDING');
  assert.equal(lowCashPartition.grossSellValue, 28850);
  assert.equal(lowCashPartition.grossBuyValue, 27000);
  assert.equal(lowCashPartition.projectedCredit, 23080); // 80% of 28850
  assert.equal(lowCashPartition.projectedAvailableBuyingPower, 24080); // 1000 + 23080
  assert.equal(lowCashPartition.shortfall, 2920); // 27000 - 24080
  assert.ok(lowCashPartition.tranche1_sell);
  assert.ok(lowCashPartition.tranche2_buy);
  assert.equal(lowCashPartition.tranche1_sell.legs[0].symbol, 'RELIANCE');
  assert.equal(lowCashPartition.tranche2_buy.legs[0].symbol, 'NIFTYBEES');
  console.log('  PASS: Low cash correctly partitioned with conservative 80% early pay-in margin.');

  // Test 3: Tranche 1 Execution Verification & Settlement Wait Gate
  console.log('Test 3: Tranche 1 verification and settlement release window...');
  const submittedPlan = { ...lowCashPartition, status: 'TRANCHE_1_SUBMITTED' as const };
  const mockNow = new Date('2026-11-23T10:00:00Z');
  const settlementPlan = transitionToSettlementWait(submittedPlan, mockNow);

  assert.equal(settlementPlan.status, 'SETTLEMENT_WAIT');
  assert.equal(settlementPlan.settlementReleaseAt, '2026-11-23T10:15:00.000Z');

  // Verify settlement has NOT matured at 10:10
  assert.equal(checkSettlementUnlock(settlementPlan, new Date('2026-11-23T10:10:00Z')).readyForStage2, false);
  // Verify settlement HAS matured at 10:15:01
  assert.equal(checkSettlementUnlock(settlementPlan, new Date('2026-11-23T10:15:01Z')).readyForStage2, true);
  console.log('  PASS: Settlement cooling window (15 mins) enforced before Tranche 2 release.');

  // Test 4: Broker Instrument Resolution & Token Mapping
  console.log('Test 4: Broker Instrument Resolution on Dhan, Kite & Upstox...');
  const reliance = resolveBrokerInstrument('RELIANCE', 'NSE');
  assert.equal(reliance.tradingsymbol, 'RELIANCE');
  assert.equal(reliance.exchange, 'NSE');
  assert.equal(reliance.isin, 'INE002A01018');
  assert.equal(reliance.kite.tradingsymbol, 'RELIANCE');
  assert.equal(reliance.dhan.securityId, '2885');
  assert.equal(reliance.dhan.exchangeSegment, 'NSE_EQ');
  assert.equal(reliance.upstox.instrumentKey, 'NSE_EQ|INE002A01018');

  // Fail-closed test on unlisted symbol
  assert.throws(
    () => resolveBrokerInstrument('UNKNOWN_TICKER_XYZ'),
    /UNRESOLVED_BROKER_INSTRUMENT/
  );
  console.log('  PASS: Multi-broker token mapping verified; unknown symbol fails closed.');

  // Test 5: Hash-Locked Canonical Baskets
  console.log('Test 5: Hash-locked canonical basket plans...');
  const basketPlan = createBrokerBasketPlan('ZERODHA', lowCashPartition.tranche1_sell!.legs);
  const hash1 = brokerBasketPlanHash(basketPlan);
  const hash2 = brokerBasketPlanHash(structuredClone(basketPlan));
  assert.equal(hash1, hash2);
  assert.match(hash1, /^sha256:[a-f0-9]{64}$/);
  console.log('  PASS: SHA-256 basket plan hash is deterministic and tamper-evident.');

  // Test 6: Corporate Action & Overnight Abnormal Drift Circuit Breaker
  console.log('Test 6: Corporate Action / Overnight Drift Circuit Breaker...');
  // Normal 2% drift: should NOT throw
  assert.doesNotThrow(() => {
    assertCorporateActionDriftSanity([{ symbol: 'TCS', previous_close_price: 3500, current_price: 3430 }]);
  });

  // Abnormal 50% price drop (uncredited 1:1 stock split): MUST throw circuit breaker error
  assert.throws(
    () => {
      assertCorporateActionDriftSanity([{ symbol: 'TCS', previous_close_price: 3500, current_price: 1750 }]);
    },
    (err: any) => err.code === 'ABNORMAL_DRIFT_CIRCUIT_BREAKER' || /Abnormal overnight price discontinuity/.test(err.message)
  );
  console.log('  PASS: Overnight abnormal drift correctly triggers safety circuit breaker.');

  console.log('\n======================================================');
  console.log('ALL SPRINT 2 INDIA TWO-STAGE FLOW TESTS PASSED (100% OK)');
  console.log('======================================================');
}

runTests().catch(err => {
  console.error('Test failure:', err);
  process.exit(1);
});
