import { createHash } from 'node:crypto';
import { z } from 'zod';
import { canonicalJson } from '@/lib/execution/canonical-json';

export const UPSTOX_PORTFOLIO_CONTRACT = 'INDIA_UPSTOX_READONLY_V1';
export const UPSTOX_MAX_QUOTE_INSTRUMENTS = 500;

const finite = z.number().finite();
const quantity = z.number().int().nonnegative();
const indianIsin = z.string().regex(/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/);
const cashToken = z.string().regex(/^(NSE_EQ|BSE_EQ)\|[A-Z]{2}[A-Z0-9]{9}[0-9]$/);
const otherToken = z.string().min(3).max(160);
const isoTimestamp = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/).refine(value => Number.isFinite(Date.parse(value)), 'A valid unambiguous timestamp is required.');

const profileSchema = z.object({
  status: z.literal('success'),
  data: z.object({
    user_id: z.string().min(1).max(80),
    user_name: z.string().min(1).max(200).optional(),
    broker: z.literal('UPSTOX'),
    is_active: z.literal(true),
    poa: z.boolean().optional(),
    ddpi: z.boolean().optional(),
    exchanges: z.array(z.string()).optional(),
    products: z.array(z.string()).optional(),
  }).passthrough(),
}).passthrough();

const holdingSchema = z.object({
  isin: indianIsin,
  instrument_token: cashToken,
  trading_symbol: z.string().min(1).max(100).optional(),
  tradingsymbol: z.string().min(1).max(100).optional(),
  company_name: z.string().max(250).nullable().optional(),
  exchange: z.enum(['NSE', 'BSE']),
  product: z.string().min(1).max(10),
  quantity,
  t1_quantity: quantity,
  cnc_used_quantity: quantity,
  collateral_quantity: quantity,
  collateral_update_quantity: quantity,
  average_price: finite.nonnegative().nullable(),
  last_price: finite.nonnegative().nullable().optional(),
}).passthrough();

const positionSchema = z.object({
  instrument_token: otherToken,
  trading_symbol: z.string().min(1).max(150).optional(),
  tradingsymbol: z.string().min(1).max(150).optional(),
  exchange: z.string().min(1).max(20),
  product: z.string().min(1).max(10),
  quantity: z.number().int(),
  overnight_quantity: z.number().int(),
  day_buy_quantity: quantity,
  day_sell_quantity: quantity,
  average_price: finite.nonnegative().nullable(),
  last_price: finite.nonnegative().nullable().optional(),
}).passthrough();

const orderSchema = z.object({
  order_id: z.union([z.string().min(1), z.number().int()]),
  instrument_token: otherToken,
  trading_symbol: z.string().min(1).max(150).optional(),
  tradingsymbol: z.string().min(1).max(150).optional(),
  exchange: z.string().min(1).max(20),
  product: z.string().min(1).max(10),
  transaction_type: z.enum(['BUY', 'SELL']),
  order_type: z.string().min(1).max(20),
  quantity,
  filled_quantity: quantity,
  pending_quantity: quantity,
  price: finite.nonnegative(),
  average_price: finite.nonnegative(),
  status: z.string().min(1).max(80),
  status_message: z.string().max(1000).nullable().optional(),
  order_timestamp: z.string().max(80).nullable().optional(),
  exchange_timestamp: z.string().max(80).nullable().optional(),
}).passthrough();

const fundsSchema = z.object({
  status: z.literal('success'),
  data: z.object({
    available_to_trade: z.object({
      total: finite,
      cash_available_to_trade: z.object({ total: finite }).passthrough(),
      pledge_available_to_trade: z.object({ total: finite }).passthrough(),
    }).passthrough(),
    unavailable_to_trade: z.record(z.string(), z.unknown()),
  }).passthrough(),
}).passthrough();

const quoteSchema = z.object({
  instrument_token: cashToken,
  symbol: z.string().min(1).max(100),
  timestamp: isoTimestamp,
  last_trade_time: z.union([isoTimestamp, z.string().regex(/^\d+$/), z.number().int()]).nullable().optional(),
  last_price: finite.positive(),
  ohlc: z.object({ open: finite.nonnegative(), high: finite.nonnegative(), low: finite.nonnegative(), close: finite.nonnegative() }).passthrough(),
  lower_circuit_limit: finite.nonnegative().nullable().optional(),
  upper_circuit_limit: finite.nonnegative().nullable().optional(),
}).passthrough();

export interface UpstoxRawPortfolioEvidence {
  profile: unknown;
  holdings: unknown;
  positions: unknown;
  orders: unknown;
  funds: unknown;
  quotes: unknown;
}

export interface UpstoxEvidenceReceipts {
  profile: { started_at: string; received_at: string };
  holdings: { started_at: string; received_at: string };
  positions: { started_at: string; received_at: string };
  orders: { started_at: string; received_at: string };
  funds: { started_at: string; received_at: string };
  quotes: { started_at: string; received_at: string } | null;
}

function dataArray(value: unknown, name: string): unknown[] {
  const candidate = Array.isArray(value) ? value : (value as any)?.data;
  if (!Array.isArray(candidate)) throw new Error(`UPSTOX_EVIDENCE_INVALID: ${name} did not contain an array.`);
  return candidate;
}

function uniqueBy<T>(items: T[], key: (item: T) => string, name: string): T[] {
  const seen = new Set<string>();
  for (const item of items) {
    const id = key(item);
    if (seen.has(id)) throw new Error(`UPSTOX_EVIDENCE_INVALID: duplicate ${name} identity ${id}.`);
    seen.add(id);
  }
  return items;
}

function orderStatus(value: string): string {
  return value.trim().toUpperCase().replace(/[ -]+/g, '_');
}

function tradeTimestamp(value: unknown): string | null {
  if (value == null || value === '') return null;
  if (typeof value === 'string' && value.includes('T')) return new Date(value).toISOString();
  const raw = Number(value);
  if (!Number.isFinite(raw) || raw <= 0) throw new Error('UPSTOX_EVIDENCE_INVALID: invalid last_trade_time.');
  // Accept explicitly unit-bounded epoch seconds and milliseconds only.
  if (raw >= 1_000_000_000_000 && raw < 10_000_000_000_000) return new Date(raw).toISOString();
  if (raw >= 1_000_000_000 && raw < 10_000_000_000) return new Date(raw * 1000).toISOString();
  throw new Error('UPSTOX_EVIDENCE_INVALID: last_trade_time has an unsupported epoch unit.');
}

function assertHoldingIdentity(holding: z.infer<typeof holdingSchema>) {
  const [segment, isin] = holding.instrument_token.split('|');
  if (isin !== holding.isin || segment !== `${holding.exchange}_EQ`) throw new Error(`UPSTOX_EVIDENCE_INVALID: holding identity does not match its exchange and ISIN for ${holding.instrument_token}.`);
}

/** Preserves broker components without inventing a numeric sellable balance. */
export function normalizeUpstoxPortfolio(raw: UpstoxRawPortfolioEvidence, receipts: UpstoxEvidenceReceipts) {
  const parsedReceipts = z.object({
    profile: z.object({ started_at: isoTimestamp, received_at: isoTimestamp }),
    holdings: z.object({ started_at: isoTimestamp, received_at: isoTimestamp }),
    positions: z.object({ started_at: isoTimestamp, received_at: isoTimestamp }),
    orders: z.object({ started_at: isoTimestamp, received_at: isoTimestamp }),
    funds: z.object({ started_at: isoTimestamp, received_at: isoTimestamp }),
    quotes: z.object({ started_at: isoTimestamp, received_at: isoTimestamp }).nullable(),
  }).parse(receipts);
  const profile = profileSchema.parse(raw.profile).data;
  const holdings = uniqueBy(z.array(holdingSchema).parse(dataArray(raw.holdings, 'holdings')), item => item.instrument_token, 'holding');
  holdings.forEach(assertHoldingIdentity);
  const positions = uniqueBy(z.array(positionSchema).parse(dataArray(raw.positions, 'positions')), item => item.instrument_token, 'position');
  const orders = uniqueBy(z.array(orderSchema).parse(dataArray(raw.orders, 'orders')), item => String(item.order_id), 'order');
  const funds = fundsSchema.parse(raw.funds).data;
  const quoteData = (raw.quotes as any)?.data;
  if (!quoteData || typeof quoteData !== 'object' || Array.isArray(quoteData)) throw new Error('UPSTOX_EVIDENCE_INVALID: quotes did not contain a data object.');
  const quotes = uniqueBy(z.array(quoteSchema).parse(Object.values(quoteData)), item => item.instrument_token, 'quote');
  const quoteByToken = new Map(quotes.map(quote => [quote.instrument_token, quote]));

  const normalizedHoldings = holdings.map(holding => {
    const quote = quoteByToken.get(holding.instrument_token);
    if (!quote) throw new Error(`UPSTOX_QUOTE_MISSING: no quote returned for ${holding.instrument_token}.`);
    if (quote.instrument_token.split('|')[1] !== holding.isin) throw new Error(`UPSTOX_EVIDENCE_INVALID: quote identity mismatch for ${holding.instrument_token}.`);
    return {
      instrument_token: holding.instrument_token,
      isin: holding.isin,
      exchange: holding.exchange,
      trading_symbol: holding.trading_symbol || holding.tradingsymbol || quote.symbol,
      company_name: holding.company_name || null,
      product: holding.product,
      total_quantity: holding.quantity,
      t1_quantity: holding.t1_quantity,
      collateral_quantity: holding.collateral_quantity,
      collateral_update_quantity: holding.collateral_update_quantity,
      cnc_used_quantity: holding.cnc_used_quantity,
      unrestricted_quantity_estimate: null,
      sellability: 'UNKNOWN_BROKER_FIELD_COMPOSITION_UNVERIFIED' as const,
      unavailable_restriction_fields: ['COMPOSITION_OF_T1_CNC_USED_AND_COLLATERAL', 'PLEDGED_QUANTITY', 'OTHER_LOCKED_QUANTITY', 'SELL_AUTHORIZATION_PER_ISIN'],
      average_cost_broker: holding.average_price,
      quote: {
        source: 'UPSTOX_FULL_MARKET_QUOTE_V2',
        instrument_token: quote.instrument_token,
        observed_at: new Date(quote.timestamp).toISOString(),
        last_trade_at: tradeTimestamp(quote.last_trade_time),
        last_price: quote.last_price,
        ohlc: quote.ohlc,
        lower_circuit_limit: quote.lower_circuit_limit ?? null,
        upper_circuit_limit: quote.upper_circuit_limit ?? null,
        completeness: 'POINT_IN_TIME_QUOTE_NOT_CERTIFIED_SESSION_COMPLETE',
      },
    };
  }).sort((left, right) => left.instrument_token.localeCompare(right.instrument_token));

  const normalizedPositions = positions.map(position => ({
    instrument_token: position.instrument_token,
    exchange: position.exchange,
    trading_symbol: position.trading_symbol || position.tradingsymbol || null,
    product: position.product,
    quantity: position.quantity,
    overnight_quantity: position.overnight_quantity,
    day_buy_quantity: position.day_buy_quantity,
    day_sell_quantity: position.day_sell_quantity,
    average_price: position.average_price,
    scope: /^(NSE_EQ|BSE_EQ)\|/.test(position.instrument_token) ? 'CASH_POSITION_SEPARATE_FROM_HOLDINGS' : 'NON_CASH_EXPOSURE_READ_ONLY',
  })).sort((left, right) => left.instrument_token.localeCompare(right.instrument_token));

  const normalizedOrders = orders.map(order => ({
    order_id: String(order.order_id),
    instrument_token: order.instrument_token,
    exchange: order.exchange,
    trading_symbol: order.trading_symbol || order.tradingsymbol || null,
    product: order.product,
    transaction_type: order.transaction_type,
    order_type: order.order_type,
    quantity: order.quantity,
    filled_quantity: order.filled_quantity,
    pending_quantity: order.pending_quantity,
    price: order.price,
    average_price: order.average_price,
    status: orderStatus(order.status),
    status_message: order.status_message || null,
    order_timestamp: order.order_timestamp || null,
    exchange_timestamp: order.exchange_timestamp || null,
    reservation_treatment: 'REPORTED_SEPARATELY_NO_SUBTRACTION_FROM_HOLDINGS',
  })).sort((left, right) => left.order_id.localeCompare(right.order_id));

  return {
    contract_version: UPSTOX_PORTFOLIO_CONTRACT,
    broker: 'UPSTOX' as const,
    broker_account_id: profile.user_id,
    broker_profile: {
      user_name: profile.user_name || null,
      is_active: profile.is_active,
      poa: profile.poa ?? null,
      ddpi: profile.ddpi ?? null,
      exchanges: profile.exchanges || [],
      products: profile.products || [],
    },
    holdings: normalizedHoldings,
    positions: normalizedPositions,
    orders: normalizedOrders,
    funds: {
      available_cash_all_segments: funds.available_to_trade.cash_available_to_trade.total,
      available_pledge_margin_all_segments: funds.available_to_trade.pledge_available_to_trade.total,
      available_total_including_pledge: funds.available_to_trade.total,
      unavailable_to_trade: funds.unavailable_to_trade,
      treatment: 'UPSTOX_V3_AGGREGATE_NOT_EQUITY_ONLY_CASH_AND_PLEDGE_SEPARATE_NO_AGGREGATE_PORTFOLIO_VALUE',
    },
    provenance: {
      source: 'UPSTOX_ANALYTICS_TOKEN_GET_ONLY',
      token_capability: 'BROKER_ENFORCED_READ_ONLY_PER_UPSTOX_DOCUMENTATION',
      read_only: true,
      receipts: parsedReceipts,
      consistency: 'NON_ATOMIC_ENDPOINT_OBSERVATIONS_MANUAL_BROKER_ACTIVITY_MAY_CHANGE_BETWEEN_READS',
      quote_coverage: `${normalizedHoldings.length}/${holdings.length}`,
      raw_evidence_retained_server_side: true,
      holdings_positions_not_combined: true,
      valuation_not_computed: true,
      execution_enabled: false,
    },
  };
}

export type UpstoxPortfolioSnapshot = ReturnType<typeof normalizeUpstoxPortfolio>;

export function upstoxPortfolioEvidenceHash(raw: UpstoxRawPortfolioEvidence, receipts: UpstoxEvidenceReceipts): string {
  return `sha256:${createHash('sha256').update(canonicalJson({ contract_version: UPSTOX_PORTFOLIO_CONTRACT, receipts, raw }), 'utf8').digest('hex')}`;
}

export function upstoxQuoteTokens(rawHoldings: unknown): string[] {
  const holdings = uniqueBy(z.array(holdingSchema).parse(dataArray(rawHoldings, 'holdings')), item => item.instrument_token, 'holding');
  holdings.forEach(assertHoldingIdentity);
  if (holdings.length > UPSTOX_MAX_QUOTE_INSTRUMENTS) throw new Error('UPSTOX_QUOTE_BATCH_TOO_LARGE: more than 500 distinct holding instruments requires a reviewed batched snapshot.');
  return holdings.map(holding => holding.instrument_token).sort();
}

export function emptyUpstoxQuotes(): { status: 'success'; data: Record<string, never> } {
  return { status: 'success', data: {} };
}
