// This is a simple test file to verify the dispatch endpoint structure
// In a real scenario, this would be an integration test with a mock database

import assert from 'node:assert/strict';
import { createBrokerBasketPlan, createDhanBasket, createUpstoxBasket } from '../src/lib/portfolio/broker-basket-contract';

console.log('Testing dispatch endpoint payload structure...');

const testDate = new Date('2026-11-20T06:00:00.000Z');
const testItems = [
  { symbol: 'RELIANCE', transaction_type: 'BUY' as const, quantity: 1, order_type: 'LIMIT' as const, price: 1500.25 },
  { symbol: 'TCS', transaction_type: 'SELL' as const, quantity: 2, order_type: 'LIMIT' as const, price: 2000.50 },
];

// Test Dhan dispatch payload
const dhanPlan = createBrokerBasketPlan('DHAN', testItems, testDate);
const dhanBasket = createDhanBasket(dhanPlan);

assert.ok(dhanBasket.payload);
assert.ok(dhanBasket.payload.orders);
assert.equal(dhanBasket.payload.orders.length, 2);
assert.ok(Array.isArray(dhanBasket.payload.orders));

const dhanOrder = dhanBasket.payload.orders[0];
assert.ok(dhanOrder.transactionType);
assert.ok(dhanOrder.exchangeSegment);
assert.ok(dhanOrder.price);
assert.ok(dhanOrder.quantity);
assert.ok(dhanOrder.tag);

console.log('✓ Dhan dispatch payload structure is correct');

// Test Upstox dispatch payload
const upstoxPlan = createBrokerBasketPlan('UPSTOX', testItems, testDate);
const upstoxBasket = createUpstoxBasket(upstoxPlan);

assert.ok(upstoxBasket.payload);
assert.ok(upstoxBasket.payload.orders);
assert.equal(upstoxBasket.payload.orders.length, 2);
assert.ok(Array.isArray(upstoxBasket.payload.orders));

const upstoxOrder = upstoxBasket.payload.orders[0];
assert.ok(upstoxOrder.quantity);
assert.ok(upstoxOrder.price);
assert.ok(upstoxOrder.tag);
assert.ok(upstoxOrder.instrument_token);
assert.ok(upstoxOrder.order_type);
assert.ok(upstoxOrder.transaction_type);

console.log('✓ Upstox dispatch payload structure is correct');

// Verify limits and validations
const invalidDhanPlan = { ...dhanPlan, broker: 'UPSTOX' } as any;
const invalidUpstoxPlan = { ...upstoxPlan, broker: 'DHAN' } as any;

assert.throws(() => createDhanBasket(invalidDhanPlan), /BASKET_NOT_DHAN/);
assert.throws(() => createUpstoxBasket(invalidUpstoxPlan), /BASKET_NOT_UPSTOX/);

console.log('✓ Broker validation works correctly');

console.log('PASS: Dispatch endpoint payloads are correctly structured');