import assert from 'node:assert/strict';
import { brokerBasketPlanHash, brokerIds, createBrokerBasketPlan, createBrokerHandoff } from '../src/lib/portfolio/broker-basket-contract';

const now = new Date('2026-11-20T06:00:00.000Z');
const items = [{ symbol: 'NIFTYBEES', exchange: 'NSE' as const, transaction_type: 'BUY' as const, quantity: 10, order_type: 'LIMIT' as const, price: 312.45 }];
const plan = createBrokerBasketPlan('ZERODHA', items, now);
assert.equal((plan.legs[0] as unknown as Record<string, unknown>).readonly, undefined);
assert.equal(plan.legs[0].product, 'CNC');
assert.equal(plan.legs[0].validity, 'DAY');
assert.equal(plan.legs[0].price, 312.45);
assert.equal(plan.expires_at, '2026-11-20T06:10:00.000Z');
assert.equal(plan.execution_enabled, false);
assert.equal(brokerBasketPlanHash(plan), brokerBasketPlanHash(structuredClone(plan)));
assert.throws(() => createBrokerBasketPlan('ZERODHA', [{ ...items[0], price: 312.456 }], now), /TICK_SIZE_UNVERIFIED/);
assert.throws(() => createBrokerBasketPlan('ZERODHA', [{ ...items[0], order_type: 'MARKET' } as any], now));
assert.throws(() => createBrokerBasketPlan('ZERODHA', [items[0], items[0]], now), /DUPLICATE_INSTRUMENT/);
assert.throws(() => createBrokerBasketPlan('ZERODHA', Array.from({ length: 11 }, (_, i) => ({ ...items[0], symbol: `STOCK${i}` })), now), /BASKET_SIZE_INVALID/);

const previous = process.env.ZERODHA_PUBLISHER_API_KEY;
try {
  delete process.env.ZERODHA_PUBLISHER_API_KEY;
  assert.equal(createBrokerHandoff(plan, now).mode, 'DISABLED');
  process.env.ZERODHA_PUBLISHER_API_KEY = 'offline_publisher_key';
  const kite = createBrokerHandoff(plan, now);
  assert.throws(() => createBrokerHandoff(plan, new Date('2026-11-20T06:10:00.000Z')), /BASKET_PLAN_EXPIRED/);
  assert.equal(kite.mode, 'BROKER_HOSTED_REVIEW');
  assert.equal(kite.form?.method, 'POST');
  const orders = JSON.parse(kite.form!.fields.data);
  assert.equal(orders[0].readonly, true);
  assert.equal(orders[0].order_type, 'LIMIT');
  assert.equal(orders[0].product, 'CNC');
  assert.ok(orders[0].tag.length === 19);
} finally {
  if (previous === undefined) delete process.env.ZERODHA_PUBLISHER_API_KEY;
  else process.env.ZERODHA_PUBLISHER_API_KEY = previous;
}

for (const broker of brokerIds.filter(id => id !== 'ZERODHA' && id !== 'DHAN' && id !== 'UPSTOX')) {
  const handoff = createBrokerHandoff(createBrokerBasketPlan(broker, items, now), now);
  assert.equal(handoff.mode, 'MANUAL_BROKER_APP', `${broker} cannot masquerade as a hosted basket`);
  assert.ok(handoff.official_url?.startsWith('https://'));
  assert.ok(!handoff.explanation.includes('successfully placed'));
}
assert.equal(createBrokerHandoff(createBrokerBasketPlan('DHAN', items, now), now).mode, 'DIRECT_BATCH_EXECUTION');
assert.equal(createBrokerHandoff(createBrokerBasketPlan('UPSTOX', items, now), now).mode, 'DIRECT_BATCH_EXECUTION');
console.log('PASS: broker-neutral plans, Kite official form and 8 truthful manual broker routes');
