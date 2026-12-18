import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { canonicalJson } from '@/lib/execution/canonical-json';
import { brokerDisplayName, brokerIds, type BasketHandoff, type IndiaBrokerId } from './broker-capabilities';
import { resolveBrokerInstrument } from './broker-instrument-resolver';
export { brokerIds, brokerDisplayName } from './broker-capabilities';
export type { BasketHandoff, IndiaBrokerId } from './broker-capabilities';

export const BROKER_BASKET_CONTRACT = 'INDIA_HOSTED_BASKET_V1';
export const MAX_BASKET_LEGS = 10;
export const MAX_UPSTOX_BASKET_LEGS = 25;
export interface BrokerBasketLegInput {
  symbol: string;
  exchange?: 'NSE' | 'BSE';
  transaction_type: 'BUY' | 'SELL';
  quantity: number;
  order_type: 'LIMIT';
  price: number;
  product?: 'CNC';
}

export interface BrokerBasketLeg {
  leg_id: string;
  symbol: string;
  exchange: 'NSE' | 'BSE';
  transaction_type: 'BUY' | 'SELL';
  quantity: number;
  order_type: 'LIMIT';
  price: number;
  product: 'CNC';
  validity: 'DAY';
  correlation_tag: string;
}

export interface BrokerBasketPlan {
  contract_version: typeof BROKER_BASKET_CONTRACT;
  broker: IndiaBrokerId;
  plan_id: string;
  created_at: string;
  expires_at: string;
  legs: BrokerBasketLeg[];
  evidence_basis: 'USER_ENTERED_TARGET_NOT_PORTFOLIO_RECONCILIATION';
  execution_enabled: false;
}

export const brokerBasketLegInputSchema = z.object({
  symbol: z.string().trim().regex(/^[A-Z][A-Z0-9&._-]{0,79}$/),
  exchange: z.enum(['NSE', 'BSE']).default('NSE'),
  transaction_type: z.enum(['BUY', 'SELL']),
  quantity: z.number().int().positive().max(1_000_000_000),
  order_type: z.literal('LIMIT'),
  price: z.number().finite().positive().max(100_000_000),
  product: z.literal('CNC').default('CNC'),
});

export function normalizeBrokerBasketLegs(items: BrokerBasketLegInput[]): BrokerBasketLeg[] {
  if (items.length < 1 || items.length > MAX_BASKET_LEGS) throw new Error(`BASKET_SIZE_INVALID: 1–${MAX_BASKET_LEGS} legs are supported for most brokers. For Upstox (max ${MAX_UPSTOX_BASKET_LEGS}), split larger lists into separately reviewed proposals.`);
  if (items.length > MAX_UPSTOX_BASKET_LEGS) {
    console.warn(`Warning: This basket would exceed Upstox's ${MAX_UPSTOX_BASKET_LEGS} order limit. Split into multiple proposals if targeting Upstox.`);
  }
  const normalized = items.map((item, index) => {
    const symbol = item.symbol.toUpperCase();
    if (symbol.endsWith('.BO') && item.exchange !== 'BSE' || symbol.endsWith('.NS') && item.exchange === 'BSE') throw new Error('BASKET_EXCHANGE_SUFFIX_MISMATCH');
    const leg = brokerBasketLegInputSchema.parse({ ...item, symbol: symbol.replace(/\.(NS|BO)$/i, ''), exchange: item.exchange || 'NSE', product: 'CNC' });
    const price = Number(leg.price.toFixed(2));
    if (price <= 0 || Math.abs(price - leg.price) > 0.000001) throw new Error('BASKET_TICK_SIZE_UNVERIFIED: supply prices already rounded to the instrument’s valid tick size; automatic two-decimal rounding is not certified.');
    return { leg_id: `L${index + 1}`, ...leg, price, validity: 'DAY' as const, correlation_tag: `CRB${randomBytes(8).toString('hex')}` };
  });
  const duplicate = normalized.find((leg, index) => normalized.findIndex(other => other.exchange === leg.exchange && other.symbol === leg.symbol) !== index);
  if (duplicate) throw new Error(`BASKET_DUPLICATE_INSTRUMENT: ${duplicate.symbol} appears more than once. Aggregate explicitly before review.`);
  return normalized;
}

export function createBrokerBasketPlan(broker: IndiaBrokerId, items: BrokerBasketLegInput[], now = new Date()): BrokerBasketPlan {
  if (!brokerIds.includes(broker)) throw new Error('BROKER_UNSUPPORTED');
  return {
    contract_version: BROKER_BASKET_CONTRACT, broker,
    plan_id: `bp_${randomBytes(16).toString('hex')}`,
    created_at: now.toISOString(), expires_at: new Date(now.getTime() + 10 * 60 * 1000).toISOString(),
    legs: normalizeBrokerBasketLegs(items),
    evidence_basis: 'USER_ENTERED_TARGET_NOT_PORTFOLIO_RECONCILIATION', execution_enabled: false,
  };
}

export function brokerBasketPlanHash(plan: BrokerBasketPlan): string {
  return `sha256:${createHash('sha256').update(canonicalJson(plan), 'utf8').digest('hex')}`;
}

export function createKiteHandoff(plan: BrokerBasketPlan, now = new Date()): BasketHandoff {
  if (plan.broker !== 'ZERODHA') throw new Error('BROKER_HANDOFF_MISMATCH');
  if (Date.parse(plan.expires_at) <= now.getTime()) throw new Error('BASKET_PLAN_EXPIRED: revalidate the portfolio and prices before creating a new proposal.');
  const apiKey = process.env.ZERODHA_PUBLISHER_API_KEY;
  if (!apiKey || !/^[a-zA-Z0-9_-]{6,100}$/.test(apiKey)) {
    return { mode: 'DISABLED', status: 'PILOT_CONFIGURATION_REQUIRED', broker: plan.broker, label: 'Configure Kite Publisher', explanation: 'A genuine Publisher app API key and registered redirect URL are required. No demo key or order was created.' };
  }
  return {
    mode: 'BROKER_HOSTED_REVIEW', status: 'PILOT_CONFIGURATION_REQUIRED', broker: plan.broker,
    label: 'Review basket in Zerodha Kite',
    explanation: 'Your browser will post the exact LIMIT/CNC proposal to Kite. You review and place it there; Crucible has not placed or filled an order.',
    form: {
      action: 'https://kite.zerodha.com/connect/basket', method: 'POST',
      fields: {
        api_key: apiKey,
        data: JSON.stringify(plan.legs.map(leg => ({
          variety: 'regular', tradingsymbol: leg.symbol, exchange: leg.exchange,
          transaction_type: leg.transaction_type, order_type: 'LIMIT', price: leg.price,
          quantity: leg.quantity, product: 'CNC', validity: 'DAY', readonly: true, tag: leg.correlation_tag,
        }))),
      },
    },
  };
}

const manualDestinations: Record<Exclude<IndiaBrokerId, 'ZERODHA'>, { url: string; note: string; status: BasketHandoff['status'] }> = {
  UPSTOX: { url: 'https://pro.upstox.com', note: 'Uplink Business requires partner approval. The read-only Analytics Token cannot execute this basket.', status: 'PARTNER_APPROVAL_REQUIRED' },
  FYERS: { url: 'https://trade.fyers.in', note: 'FYERS API Connect requires a Third-Party App. Open FYERS and enter the reviewed orders manually until that integration is verified.', status: 'PARTNER_APPROVAL_REQUIRED' },
  DHAN: { url: 'https://web.dhan.co', note: 'No official hosted Crucible basket is configured. Dhan’s direct multi-order API is not a user-confirmation shortcut.', status: 'INTEGRATION_UNVERIFIED' },
  ANGELONE: { url: 'https://trade.angelone.in', note: 'Angel documents a Publisher basket API, but its exact current third-party integration contract is not configured. Enter orders manually until verified.', status: 'INTEGRATION_UNVERIFIED' },
  KOTAK_NEO: { url: 'https://trade.kotaksecurities.com', note: 'Kotak’s official Trade API is not a hosted multi-client basket. Open Neo and enter orders manually.', status: 'INTEGRATION_UNVERIFIED' },
  SHOONYA: { url: 'https://trade.shoonya.com', note: 'No official hosted basket integration is configured. Open Shoonya and enter orders manually.', status: 'INTEGRATION_UNVERIFIED' },
  ICICI_DIRECT: { url: 'https://www.icicidirect.com', note: 'Breeze is a direct API, not a hosted multi-client basket. Open ICICI Direct and enter orders manually.', status: 'INTEGRATION_UNVERIFIED' },
  GROWW: { url: 'https://groww.in', note: 'Groww’s ordinary API is not an approved multi-client Crucible basket. Enter orders manually unless a separate partner route is approved.', status: 'INTEGRATION_UNVERIFIED' },
};

export function createDhanBasket(plan: BrokerBasketPlan): { basket: any; payload: any } {
  if (plan.broker !== 'DHAN') throw new Error('BASKET_NOT_DHAN');
  if (!plan.legs.length) throw new Error('BASKET_ORDERS_EMPTY');

  const basket = {
    orders: plan.legs.map(leg => {
      const resolved = resolveBrokerInstrument(leg.symbol, leg.exchange);
      return {
        transactionType: leg.transaction_type,
        exchangeSegment: resolved.dhan.exchangeSegment,
        productType: leg.product as 'CNC',
        orderType: leg.order_type as 'LIMIT',
        validity: leg.validity as 'DAY',
        price: leg.price,
        quantity: leg.quantity,
        securityId: resolved.dhan.securityId,
        tag: leg.correlation_tag,
      };
    }),
  };

  return {
    basket,
    payload: {
      orders: basket.orders,
    },
  };
}

export function createUpstoxBasket(plan: BrokerBasketPlan): { basket: any; payload: any } {
  if (plan.broker !== 'UPSTOX') throw new Error('BASKET_NOT_UPSTOX');
  if (!plan.legs.length) throw new Error('BASKET_ORDERS_EMPTY');
  if (plan.legs.length > MAX_BASKET_LEGS) throw new Error(`BASKET_SIZE_INVALID: Upstox supports up to ${MAX_UPSTOX_BASKET_LEGS} orders, but Crucible limits baskets to ${MAX_BASKET_LEGS} for uniform review`);

  const basket = {
    orders: plan.legs.map(leg => {
      const resolved = resolveBrokerInstrument(leg.symbol, leg.exchange);
      return {
        quantity: leg.quantity,
        product: 'D',
        validity: leg.validity as 'DAY',
        price: leg.price,
        tag: leg.correlation_tag,
        instrument_token: resolved.upstox.instrumentKey,
        order_type: leg.order_type as 'LIMIT',
        transaction_type: leg.transaction_type === 'BUY' ? 'BUY' : 'SELL',
        trading_symbol: leg.symbol,
        exchange: leg.exchange === 'BSE' ? 'BSE' : 'NSE',
      };
    }),
  };

  return {
    basket,
    payload: {
      orders: basket.orders,
    },
  };
}

export function createBrokerHandoff(plan: BrokerBasketPlan, now = new Date()): BasketHandoff {
  if (plan.broker === 'ZERODHA') return createKiteHandoff(plan, now);
  if (plan.broker === 'DHAN') {
    return {
      mode: 'DIRECT_BATCH_EXECUTION',
      status: 'DIRECT_EXECUTION_AVAILABLE',
      broker: plan.broker,
      label: `Execute via ${brokerDisplayName(plan.broker)}`,
      explanation: `${brokerDisplayName(plan.broker)} supports direct batch order execution and mobile deep-link launch. Review the proposal and execute when ready.`,
      official_url: 'https://web.dhan.co',
      mobile_deep_link: 'dhan://orders?open=true',
    };
  }
  if (plan.broker === 'UPSTOX') {
    return {
      mode: 'DIRECT_BATCH_EXECUTION',
      status: 'DIRECT_EXECUTION_AVAILABLE',
      broker: plan.broker,
      label: `Execute via ${brokerDisplayName(plan.broker)}`,
      explanation: `${brokerDisplayName(plan.broker)} supports direct batch order execution and Uplink mobile app launch. Review the proposal and execute when ready.`,
      official_url: 'https://pro.upstox.com',
      mobile_deep_link: 'upstox://orders',
    };
  }
  const destination = manualDestinations[plan.broker];
  return { mode: 'MANUAL_BROKER_APP', status: destination.status, broker: plan.broker, label: `Open ${brokerDisplayName(plan.broker)} for manual entry`, explanation: destination.note, official_url: destination.url };
}

