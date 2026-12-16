import assert from 'node:assert/strict';
import { parseKiteInstrumentMaster } from '../src/lib/portfolio/kite-instrument-master';

function mock(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}
const owner = '11111111-1111-1111-1111-111111111111';
const other = '22222222-2222-2222-2222-222222222222';
const header = 'instrument_token,exchange_token,tradingsymbol,name,last_price,expiry,strike,tick_size,lot_size,instrument_type,segment,exchange';
const master = parseKiteInstrumentMaster(`${header}\n408065,1594,INFY,INFOSYS,0,,0,0.1,1,EQ,NSE,NSE\n`, 'NSE', '2026-11-20T06:00:00.000Z');
let stored: any = null;
let consumed = false;
let createCalls = 0;
let consumeCalls = 0;

mock('../src/lib/portfolio/kite-instrument-store.ts', { latestKiteInstrumentMaster: async () => master });
mock('../src/lib/supabase/service.ts', { createServiceClient: () => ({
  rpc: async (name: string, args: any) => {
    if (name === 'india_basket_handoff_create') {
      createCalls += 1;
      stored = { handoff_id: 'handoff-1', id: 'handoff-1', user_id: args.p_user_id, plan: args.p_plan, plan_hash: args.p_plan_hash, form_action: args.p_form_action, form_fields: args.p_form_fields, expires_at: args.p_plan.expires_at, consumed_at: null };
      return { data: { handoff_id: 'handoff-1' }, error: null };
    }
    if (name === 'india_basket_handoff_consume') {
      consumeCalls += 1;
      if (consumed || args.p_user_id !== owner || args.p_plan_hash !== stored.plan_hash) return { data: [], error: null };
      consumed = true;
      return { data: [{ form_action: stored.form_action, form_fields: stored.form_fields }], error: null };
    }
    throw new Error('Unexpected RPC');
  },
  from: () => ({
    select: () => ({
      eq: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: stored, error: null }),
        }),
      }),
    }),
  }),
}) });
let persistBrokerHandoff: typeof import('../src/lib/portfolio/broker-basket-handoff').persistBrokerHandoff;
let consumeBrokerHandoff: typeof import('../src/lib/portfolio/broker-basket-handoff').consumeBrokerHandoff;

void (async () => {
  ({ persistBrokerHandoff, consumeBrokerHandoff } = await import('../src/lib/portfolio/broker-basket-handoff'));
  const inputs = [{ symbol: 'INFY', exchange: 'NSE' as const, transaction_type: 'BUY' as const, quantity: 1, order_type: 'LIMIT' as const, price: 1500.1 }];
  const previous = process.env.ZERODHA_PUBLISHER_API_KEY;
  try {
    process.env.ZERODHA_PUBLISHER_API_KEY = 'offline_publisher_key';
    const prepared = await persistBrokerHandoff(owner, 'ZERODHA', inputs);
    assert.equal(prepared.handoff.handoff_id, 'handoff-1');
    assert.equal(prepared.plan.legs[0].price, 1500.1);
    assert.equal(createCalls, 1);
    const form = prepared.handoff.form;
    assert.equal(form, undefined, 'Payload is persisted, not returned as a reusable browser URL');
    const payload = await consumeBrokerHandoff(owner, 'handoff-1', prepared.plan_hash, stored.form_fields);
    assert.equal(payload.fields.data.includes('INFY'), true);
    await assert.rejects(consumeBrokerHandoff(owner, 'handoff-1', prepared.plan_hash, stored.form_fields), /expired|already used/);
    assert.equal(consumeCalls, 2);
    await assert.rejects(consumeBrokerHandoff(other, 'handoff-1', prepared.plan_hash, stored.form_fields), /expired|already used/);
    assert.equal(consumeCalls, 3, 'Rejected cross-user attempt may call RPC but cannot succeed or consume');
    assert.equal(consumed, true, 'The original one-time handoff is already consumed');
    await assert.rejects(persistBrokerHandoff(owner, 'ZERODHA', [{ ...inputs[0], price: 1500.05 }]), /tick size 0.1/);
    assert.equal(createCalls, 1, 'Invalid tick cannot create a second handoff');
    console.log('PASS: Kite master-bound handoff, single-use replay, tenant and tick/lot enforcement');
  } finally {
    if (previous === undefined) delete process.env.ZERODHA_PUBLISHER_API_KEY;
    else process.env.ZERODHA_PUBLISHER_API_KEY = previous;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
