import assert from 'node:assert/strict';
import { resolveBrokerInstrument } from '../src/lib/portfolio/broker-instrument-resolver';
import { createBrokerBasketPlan, createDhanBasket, createUpstoxBasket } from '../src/lib/portfolio/broker-basket-contract';

console.log('--- Testing Broker Instrument Token Resolution ---');

// 1. Check Canonical ETF & Bluechip mappings
const niftybees = resolveBrokerInstrument('NIFTYBEES', 'NSE');
assert.equal(niftybees.isin, 'INF204KB14I2');
assert.equal(niftybees.dhan.securityId, '10599');
assert.equal(niftybees.dhan.exchangeSegment, 'NSE_EQ');
assert.equal(niftybees.upstox.instrumentKey, 'NSE_EQ|INF204KB14I2');
assert.equal(niftybees.kite.tradingsymbol, 'NIFTYBEES');

// Correct ISIN verification for Nippon Gold BeES (INF204KB17I5)
const goldbees = resolveBrokerInstrument('GOLDBEES', 'NSE');
assert.equal(goldbees.isin, 'INF204KB17I5');
assert.equal(goldbees.dhan.securityId, '14428');
assert.equal(goldbees.upstox.instrumentKey, 'NSE_EQ|INF204KB17I5');

// BANKBEES verification (INF204KB15I9, Dhan securityId 11439)
const bankbees = resolveBrokerInstrument('BANKBEES', 'NSE');
assert.equal(bankbees.isin, 'INF204KB15I9');
assert.equal(bankbees.dhan.securityId, '11439');
assert.equal(bankbees.upstox.instrumentKey, 'NSE_EQ|INF204KB15I9');

// BHARTIARTL verification (INE397D01024, Dhan securityId 10604 on NSE)
const bhartiartl = resolveBrokerInstrument('BHARTIARTL', 'NSE');
assert.equal(bhartiartl.isin, 'INE397D01024');
assert.equal(bhartiartl.dhan.securityId, '10604', 'BHARTIARTL on NSE must resolve to Dhan securityId 10604');
assert.equal(bhartiartl.upstox.instrumentKey, 'NSE_EQ|INE397D01024');

const reliance = resolveBrokerInstrument('RELIANCE', 'NSE');
assert.equal(reliance.isin, 'INE002A01018');
assert.equal(reliance.dhan.securityId, '2885');
assert.equal(reliance.upstox.instrumentKey, 'NSE_EQ|INE002A01018');

// Exchange-specific securityId resolution (NSE vs BSE)
const relianceBse = resolveBrokerInstrument('RELIANCE', 'BSE');
assert.equal(relianceBse.isin, 'INE002A01018');
assert.equal(relianceBse.dhan.securityId, '500325', 'RELIANCE on BSE must resolve to Dhan securityId 500325');
assert.equal(relianceBse.dhan.exchangeSegment, 'BSE_EQ');
assert.equal(relianceBse.upstox.instrumentKey, 'BSE_EQ|INE002A01018');

const tcs = resolveBrokerInstrument('TCS', 'NSE');
assert.equal(tcs.isin, 'INE467B01029');
assert.equal(tcs.dhan.securityId, '11536');
assert.equal(tcs.upstox.instrumentKey, 'NSE_EQ|INE467B01029');

console.log('✓ Canonical instrument resolution verified for ETFs & equities on both NSE and BSE');

// 2. Check symbol normalization (.NS suffix removal)
const infyNormalized = resolveBrokerInstrument('INFY.NS', 'NSE');
assert.equal(infyNormalized.tradingsymbol, 'INFY');
assert.equal(infyNormalized.isin, 'INE009A01021');
assert.equal(infyNormalized.dhan.securityId, '1594');
assert.equal(infyNormalized.upstox.instrumentKey, 'NSE_EQ|INE009A01021');
console.log('✓ Symbol normalization (.NS suffix stripped) verified');

// 3. Fail-Closed check: Unresolved non-catalog symbols and unsupported exchanges must be rejected
assert.throws(
  () => resolveBrokerInstrument('UNKNOWNCO', 'NSE'),
  /UNRESOLVED_BROKER_INSTRUMENT/,
  'Unresolved symbols must throw UNRESOLVED_BROKER_INSTRUMENT'
);
assert.throws(
  () => resolveBrokerInstrument('RELIANCE', 'NASDAQ' as any),
  /UNSUPPORTED_EXCHANGE/,
  'Non-India exchange must throw UNSUPPORTED_EXCHANGE'
);
console.log('✓ Fail-closed rejection for unknown instruments & invalid exchanges verified');

// 4. Check integration in Dhan basket creation
const now = new Date('2026-11-23T10:00:00.000Z');
const items = [
  { symbol: 'NIFTYBEES', transaction_type: 'BUY' as const, quantity: 50, order_type: 'LIMIT' as const, price: 275.50 },
  { symbol: 'RELIANCE', transaction_type: 'SELL' as const, quantity: 10, order_type: 'LIMIT' as const, price: 1280.00 },
];

const dhanPlan = createBrokerBasketPlan('DHAN', items, now);
const dhanBasket = createDhanBasket(dhanPlan);
assert.equal(dhanBasket.basket.orders[0].securityId, '10599', 'NIFTYBEES must resolve to Dhan securityId 10599');
assert.equal(dhanBasket.basket.orders[1].securityId, '2885', 'RELIANCE must resolve to Dhan securityId 2885');
console.log('✓ Dhan basket correctly embeds numeric securityIds');

// 5. Check integration in Upstox basket creation
const upstoxPlan = createBrokerBasketPlan('UPSTOX', items, now);
const upstoxBasket = createUpstoxBasket(upstoxPlan);
assert.equal(upstoxBasket.basket.orders[0].instrument_token, 'NSE_EQ|INF204KB14I2', 'NIFTYBEES must resolve to Upstox instrument_token NSE_EQ|INF204KB14I2');
assert.equal(upstoxBasket.basket.orders[1].instrument_token, 'NSE_EQ|INE002A01018', 'RELIANCE must resolve to Upstox instrument_token NSE_EQ|INE002A01018');
console.log('✓ Upstox basket correctly embeds instrumentKey formatted instrument_tokens');

console.log('ALL BROKER TOKEN RESOLUTION TESTS PASSED ✅');
