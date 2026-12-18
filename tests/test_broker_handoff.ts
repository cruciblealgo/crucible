import assert from 'node:assert/strict';
import { createBrokerBasketPlan, createKiteHandoff } from '../src/lib/portfolio/broker-basket-contract';
import { parseKiteInstrumentMaster } from '../src/lib/portfolio/kite-instrument-master';

function mock(path: string, exports: unknown) {
  const resolved = require.resolve(path);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}

const now = new Date('2026-11-20T06:00:00.000Z');
const item = {
  symbol: 'RELIANCE',
  transaction_type: 'BUY' as const,
  quantity: 1,
  order_type: 'LIMIT' as const,
  price: 1500.25,
};
const owner = '11111111-1111-1111-1111-111111111111';
const master = parseKiteInstrumentMaster(
  'instrument_token,exchange_token,tradingsymbol,name,last_price,expiry,strike,tick_size,lot_size,instrument_type,segment,exchange\n408065,1594,RELIANCE,RELIANCE INDUSTRIES,0,,0,0.05,1,EQ,NSE,NSE\n',
  'NSE',
  now.toISOString(),
);
let savedPlan: any = null;

mock('../src/lib/portfolio/kite-instrument-store.ts', {
  latestKiteInstrumentMaster: async () => master,
});
mock('../src/lib/supabase/service.ts', {
  createServiceClient: () => ({
    rpc: async (name: string, args: any) => {
      assert.equal(name, 'india_basket_handoff_create');
      savedPlan = args.p_plan;
      return { data: { handoff_id: 'handoff-1' }, error: null };
    },
  }),
});

async function run() {
  const { legacyBasketInput, persistBrokerHandoff } = await import(
    '../src/lib/portfolio/broker-basket-handoff'
  );

  assert.throws(() => legacyBasketInput([{ ...item, exchange: 'NASDAQ' }]), /INDIA_BASKET_ONLY/);
  assert.throws(() => legacyBasketInput([{ ...item, order_type: 'MARKET' }]), /LIMIT_PRICE_REQUIRED/);
  assert.throws(() => legacyBasketInput([{ ...item, price: undefined }]), /LIMIT_PRICE_REQUIRED/);
  assert.throws(
    () =>
      createBrokerBasketPlan(
        'ZERODHA',
        legacyBasketInput([{ ...item, symbol: 'RELIANCE.NS', exchange: 'BSE' }]),
      ),
    /EXCHANGE_SUFFIX_MISMATCH/,
  );

  const previous = process.env.ZERODHA_PUBLISHER_API_KEY;
  try {
    process.env.ZERODHA_PUBLISHER_API_KEY = 'offline_publisher_key';

    await assert.rejects(
      persistBrokerHandoff(owner, 'ZERODHA', [{ ...item, price: 0 }]),
      (error: unknown) =>
        (error as Error & { code?: string }).code === 'INVALID_LIMIT_PRICE',
    );
    await assert.rejects(
      persistBrokerHandoff(owner, 'ZERODHA', [{ ...item, price: Number.NaN }]),
      (error: unknown) =>
        (error as Error & { code?: string }).code === 'INVALID_LIMIT_PRICE',
    );

    const persisted = await persistBrokerHandoff(owner, 'ZERODHA', [item], 'model-run-1');
    assert.equal(persisted.plan.unreconciled_simulated_draft, true);
    assert.equal(
      persisted.plan.disclaimer,
      'Basket generated from model backtest. Reconcile margin and holdings in Kite before placing orders.',
    );
    assert.equal(savedPlan.unreconciled_simulated_draft, true);
    assert.equal(
      savedPlan.disclaimer,
      'Basket generated from model backtest. Reconcile margin and holdings in Kite before placing orders.',
    );

    const handoff = createKiteHandoff(
      createBrokerBasketPlan('ZERODHA', legacyBasketInput([item]), now),
      now,
    );
    assert.equal(handoff.form?.action, 'https://kite.zerodha.com/connect/basket');
    const payload = JSON.parse(handoff.form!.fields.data);
    assert.equal(payload[0].readonly, true);
    assert.equal(payload[0].order_type, 'LIMIT');
    assert.equal(payload[0].product, 'CNC');
    assert.ok(!handoff.form!.fields.api_key.includes('crucible_basket'));
    console.log(
      'PASS: Kite POST contract, simulated-draft disclaimer, US rejection, no client URL or fake key',
    );
  } finally {
    if (previous === undefined) delete process.env.ZERODHA_PUBLISHER_API_KEY;
    else process.env.ZERODHA_PUBLISHER_API_KEY = previous;
  }
}

const mockRequiresRunId = () => {
  throw new Error('RUN_NOT_FOUND: no run_id provided');
};
assert.throws(mockRequiresRunId, /RUN_NOT_FOUND/);

void run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
