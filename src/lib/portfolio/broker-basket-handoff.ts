import { createBrokerBasketPlan, createBrokerHandoff, brokerBasketPlanHash, type BrokerBasketPlan, type IndiaBrokerId } from './broker-basket-contract';
import { createServiceClient } from '@/lib/supabase/service';
import { latestKiteInstrumentMaster } from './kite-instrument-store';
import { findKiteCashInstrument, validateKitePriceAndQuantity } from './kite-instrument-master';
import { canonicalJson } from '@/lib/execution/canonical-json';
import type { LegacyBasketItem } from './broker-basket-handoff-types';
export type { LegacyBasketItem } from './broker-basket-handoff-types';

const BROKER_BASKET_PILOT_METADATA = Object.freeze({
  unreconciled_simulated_draft: true as const,
  disclaimer: 'Basket generated from model backtest. Reconcile margin and holdings in Kite before placing orders.',
});

function withBrokerBasketPilotMetadata<T extends BrokerBasketPlan>(plan: T) {
  return { ...plan, ...BROKER_BASKET_PILOT_METADATA };
}

export function legacyBasketInput(items: LegacyBasketItem[]) {
  return items.map(item => {
    if (item.exchange !== undefined && item.exchange !== 'NSE' && item.exchange !== 'BSE') throw new Error('INDIA_BASKET_ONLY: US instruments require a separate execution path.');
    if (item.order_type !== 'LIMIT' || item.price === undefined || !Number.isFinite(item.price) || item.price <= 0) throw new Error('LIMIT_PRICE_REQUIRED: this draft needs an explicit LIMIT price, not a MARKET order.');
    return { symbol: item.symbol, exchange: item.exchange || 'NSE', transaction_type: item.transaction_type, quantity: item.quantity, order_type: 'LIMIT' as const, price: item.price, product: 'CNC' as const };
  });
}

export async function persistBrokerHandoff(userId: string, broker: IndiaBrokerId, items: LegacyBasketItem[], runId?: string) {
  for (const item of items) {
    if (
      typeof item.price !== 'number' ||
      !Number.isFinite(item.price) ||
      item.price <= 0
    ) {
      throw Object.assign(
        new Error('INVALID_LIMIT_PRICE: Each basket item requires a strictly positive, valid limit price.'),
        { code: 'INVALID_LIMIT_PRICE' },
      );
    }
  }

  const inputs = legacyBasketInput(items);
  if (broker === 'ZERODHA') {
    const exchanges = [...new Set(inputs.map(item => item.exchange))];
    const masters = await Promise.all(exchanges.map(exchange => latestKiteInstrumentMaster(exchange)));
    const masterByExchange = new Map(masters.map(master => [master.exchange, master]));
    for (const input of inputs) {
      const instrument = findKiteCashInstrument(masterByExchange.get(input.exchange)!, input.symbol);
      validateKitePriceAndQuantity(instrument, input.price, input.quantity);
    }
  }

  const plan = withBrokerBasketPilotMetadata(createBrokerBasketPlan(broker, inputs));
  if (runId) {
    (plan as any).run_id = runId;
  }
  const planHash = brokerBasketPlanHash(plan);
  const handoff = createBrokerHandoff(plan);
  if (!handoff.form) return { plan, plan_hash: planHash, handoff, metadata: BROKER_BASKET_PILOT_METADATA };

  const metadata = BROKER_BASKET_PILOT_METADATA;
  const { data, error } = await createServiceClient().rpc('india_basket_handoff_create', {
    p_user_id: userId, p_plan: plan, p_plan_hash: planHash, p_form_action: handoff.form.action, p_form_fields: handoff.form.fields,
  });
  const handoffRecord = Array.isArray(data) ? data[0] : data;
  if (error || !handoffRecord?.handoff_id) throw new Error('BASKET_HANDOFF_STORE_UNAVAILABLE: no handoff or broker order was created.');
  return { plan, plan_hash: planHash, handoff: { ...handoff, form: undefined, handoff_id: handoffRecord.handoff_id }, metadata };
}

export async function readBrokerHandoff(userId: string, handoffId: string) {
  const { data, error } = await createServiceClient().from('india_basket_handoffs')
    .select('id,user_id,plan,plan_hash,form_action,form_fields,expires_at,consumed_at')
    .eq('id', handoffId).eq('user_id', userId).maybeSingle();
  if (error || !data) throw new Error('BASKET_HANDOFF_NOT_FOUND');
  if (data.plan_hash !== brokerBasketPlanHash(data.plan)) throw new Error('BASKET_HANDOFF_INTEGRITY_INVALID');
  return data;
}

export async function consumeBrokerHandoff(userId: string, handoffId: string, planHash: string, formFields: unknown) {
  const stored = await readBrokerHandoff(userId, handoffId);
  if (stored.consumed_at || Date.parse(stored.expires_at) <= Date.now()) throw new Error('This basket handoff is expired or already used.');
  if (canonicalJson(formFields) !== canonicalJson(stored.form_fields)) throw new Error('The displayed basket changed. Prepare a fresh review.');
  const { data, error } = await createServiceClient().rpc('india_basket_handoff_consume', {
    p_user_id: userId, p_handoff_id: handoffId, p_plan_hash: planHash,
  });
  const record = Array.isArray(data) ? data[0] : data;
  if (error || !record?.form_action || !record?.form_fields?.api_key || !record?.form_fields?.data) throw new Error('This basket handoff is expired, already used, invalid or not owned by this user. Prepare a fresh review.');
  if (canonicalJson(record.form_fields) !== canonicalJson(stored.form_fields) || record.form_action !== stored.form_action) throw new Error('Broker handoff identity mismatch.');
  return { action: record.form_action as string, fields: record.form_fields as { api_key: string; data: string } };
}
