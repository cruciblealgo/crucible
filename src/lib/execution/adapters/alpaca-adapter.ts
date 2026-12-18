/**
 * src/lib/execution/adapters/alpaca-adapter.ts
 *
 * Alpaca implementation of the broker-agnostic `UsBrokerExecutionAdapter`.
 *
 * The adapter only translates between the generic US execution vocabulary and
 * Alpaca's REST API. It never simulates an order and never reports a fill the
 * broker did not confirm.
 */

import { findOrderByClientId, isAmbiguousSubmissionError } from '@/lib/execution-idempotency';
import {
  AlpacaExecutionError,
  alpacaRequest,
  type UsExecutionCredentials,
} from '@/lib/us-execution-client';
import type {
  UsAccountSnapshot,
  UsBrokerDecisionQuote,
  UsBrokerExecutionAdapter,
  UsBrokerOrder,
  UsBrokerOrderIntent,
  UsBrokerOrderStatus,
  UsBrokerOrderType,
  UsOrderSide,
  UsPositionSnapshot,
} from '../us-broker-adapter';

export interface AlpacaOrderRequest {
  symbol: string;
  side: 'buy' | 'sell';
  clientOrderId: string;
  qty?: number;
  notional?: number;
  limitPrice?: number;
}

const TIME_IN_FORCE_VALUES = new Set(['day', 'gtc', 'ioc', 'fok', 'opg', 'gtx']);

/** Normalizes and validates a US equity symbol. */
export function normalizeAlpacaSymbol(value: string): string {
  const symbol = String(value || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)) {
    throw new AlpacaExecutionError(`Invalid US symbol: ${value}`);
  }
  return symbol;
}

/**
 * Builds the Alpaca order payload for a broker-agnostic order intent.
 *
 * Exported so payload construction can be unit tested without a network call.
 * Exact Alpaca rule:
 * - MARKET + notional is the supported fractional-notional form and never has
 *   `limit_price`.
 * - LIMIT + quantity sends a positive whole-share `qty` and `limit_price`.
 * - LIMIT + notional is conservatively converted to
 *   `floor(notional / limitPrice)` whole shares; `notional` is omitted.
 * Fractional LIMIT quantity is rejected until an asset is separately verified
 * as fractionable and supported for limit-qty orders.
 */
export function buildAlpacaOrderPayloadForIntent(intent: UsBrokerOrderIntent): Record<string, unknown> {
  if (!intent || typeof intent !== 'object') {
    throw new AlpacaExecutionError('Order intent is required.');
  }

  const symbol = normalizeAlpacaSymbol(intent.symbol);
  const clientOrderId = String(intent.clientOrderId || '').trim();
  if (!clientOrderId) {
    throw new AlpacaExecutionError('Order intent requires a client_order_id.');
  }

  let side: UsOrderSide;
  if (intent.side === 'BUY') side = 'BUY';
  else if (intent.side === 'SELL') side = 'SELL';
  else throw new AlpacaExecutionError(`Unsupported order side: ${String(intent.side)}`);

  if (intent.type !== 'MARKET' && intent.type !== 'LIMIT') {
    throw new AlpacaExecutionError(`Unsupported order type: ${String(intent.type)}`);
  }

  const timeInForce = String(intent.timeInForce || '').trim().toLowerCase();
  if (!TIME_IN_FORCE_VALUES.has(timeInForce)) {
    throw new AlpacaExecutionError(`Unsupported time_in_force: ${String(intent.timeInForce)}`);
  }

  const hasQuantity = intent.quantity !== undefined && intent.quantity !== null;
  const hasNotional = intent.notional !== undefined && intent.notional !== null;
  if (hasQuantity === hasNotional) {
    throw new AlpacaExecutionError('Order intent requires exactly one of quantity or notional.');
  }

  const payload: Record<string, unknown> = {
    symbol,
    side: side.toLowerCase(),
    type: intent.type.toLowerCase(),
    time_in_force: timeInForce,
    client_order_id: clientOrderId,
  };

  if (hasQuantity) {
    const quantity = Number(intent.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new AlpacaExecutionError(`Order quantity for ${symbol} must be a positive number.`);
    }
    if (intent.type === 'LIMIT' && !Number.isSafeInteger(quantity)) {
      throw new AlpacaExecutionError(
        `LIMIT order quantity for ${symbol} must be a whole number. Fractional limit-qty requires separate asset certification.`,
      );
    }
    payload.qty = quantity;
  } else {
    const notional = Number(intent.notional);
    if (!Number.isFinite(notional) || notional <= 0) {
      throw new AlpacaExecutionError(`Order notional for ${symbol} must be a positive number.`);
    }
    if (intent.type === 'LIMIT') {
      const limitPrice = Number(intent.limitPrice);
      if (!Number.isFinite(limitPrice) || limitPrice <= 0) {
        throw new AlpacaExecutionError(`LIMIT order for ${symbol} requires a positive limit_price.`);
      }
      const wholeShareQty = Math.floor(notional / limitPrice);
      if (wholeShareQty < 1) {
        throw new AlpacaExecutionError(
          `ALPACA_LIMIT_QTY_TOO_SMALL: notional for ${symbol} is too small for a whole-share limit order.`,
        );
      }
      payload.qty = wholeShareQty;
    } else {
      payload.notional = Number(notional.toFixed(2));
    }
  }

  if (intent.type === 'LIMIT') {
    const limitPrice = Number(intent.limitPrice);
    if (!Number.isFinite(limitPrice) || limitPrice <= 0) {
      throw new AlpacaExecutionError(`LIMIT order for ${symbol} requires a positive limit_price.`);
    }
    payload.limit_price = Number(limitPrice.toFixed(2));
  }

  return payload;
}

/** Alpaca order with the raw broker fields kept alongside normalized fields. */
export type AlpacaBrokerOrder = Record<string, any> & UsBrokerOrder;

function toNumberOrNull(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeOrderStatus(value: unknown): UsBrokerOrderStatus {
  const status = String(value || '').trim().toUpperCase();
  switch (status) {
    case 'NEW':
    case 'PENDING':
    case 'ACCEPTED':
    case 'PARTIALLY_FILLED':
    case 'FILLED':
    case 'CANCELED':
    case 'EXPIRED':
    case 'REJECTED':
    case 'REPLACED':
    case 'SUSPENDED':
      return status;
    default:
      return 'UNKNOWN';
  }
}

function normalizeOrderType(value: unknown): UsBrokerOrderType {
  const type = String(value || '').trim().toUpperCase();
  if (type === 'MARKET' || type === 'LIMIT') return type;
  return 'UNKNOWN';
}

/** Maps a raw Alpaca order response onto the broker-agnostic order shape. */
export function mapAlpacaOrder(
  raw: Record<string, any>,
  context: { submittedQuantity?: number | null } = {},
): AlpacaBrokerOrder {
  const sideRaw = String(raw?.side || '').trim().toLowerCase();
  if (sideRaw !== 'buy' && sideRaw !== 'sell') {
    throw new AlpacaExecutionError(`Alpaca returned an order with an unsupported side: ${sideRaw || 'missing'}`);
  }

  const statusRaw = String(raw?.status || '').trim().toLowerCase();
  const typeRaw = String(raw?.type || '').trim().toLowerCase();

  return {
    // Raw broker fields (kept so existing paper/live code is unchanged).
    ...(raw || {}),
    id: String(raw?.id || ''),
    client_order_id: String(raw?.client_order_id || ''),
    clientOrderId: String(raw?.client_order_id || ''),
    symbol: String(raw?.symbol || '').trim().toUpperCase(),
    status: statusRaw,
    side: sideRaw,
    type: typeRaw,
    qty: raw?.qty ?? null,
    notional: raw?.notional ?? null,
    filled_qty: raw?.filled_qty ?? null,
    filled_avg_price: raw?.filled_avg_price ?? null,
    created_at: raw?.created_at ?? null,
    updated_at: raw?.updated_at ?? null,
    // Normalized, broker-agnostic fields.
    normalizedStatus: normalizeOrderStatus(statusRaw),
    normalizedSide: sideRaw === 'sell' ? 'SELL' : 'BUY',
    normalizedType: normalizeOrderType(typeRaw),
    quantity: toNumberOrNull(raw?.qty),
    notionalAmount: toNumberOrNull(raw?.notional),
    submittedQuantity:
      context.submittedQuantity !== undefined
        ? context.submittedQuantity
        : toNumberOrNull(raw?.qty),
    filledQuantity: toNumberOrNull(raw?.filled_qty),
    filledAveragePrice: toNumberOrNull(raw?.filled_avg_price),
    submittedAt: raw?.created_at ? String(raw.created_at) : null,
    updatedAt: raw?.updated_at ? String(raw.updated_at) : null,
    raw: raw || {},
  } as AlpacaBrokerOrder;
}

/**
 * Maps an open Alpaca order leniently.
 *
 * A malformed open order must not make the whole account snapshot unusable,
 * so an unknown side is reported instead of throwing.
 */
export function mapAlpacaOpenOrder(raw: Record<string, any>): UsBrokerOrder {
  try {
    return mapAlpacaOrder(raw);
  } catch {
    const sideRaw = String(raw?.side || '').trim().toLowerCase();
    const statusRaw = String(raw?.status || '').trim().toLowerCase();
    return {
      ...(raw || {}),
      id: String(raw?.id || ''),
      client_order_id: String(raw?.client_order_id || ''),
      clientOrderId: String(raw?.client_order_id || ''),
      symbol: String(raw?.symbol || '').trim().toUpperCase(),
      status: statusRaw,
      side: sideRaw,
      type: String(raw?.type || '').trim().toLowerCase(),
      qty: raw?.qty ?? null,
      notional: raw?.notional ?? null,
      filled_qty: raw?.filled_qty ?? null,
      filled_avg_price: raw?.filled_avg_price ?? null,
      created_at: raw?.created_at ?? null,
      updated_at: raw?.updated_at ?? null,
      normalizedStatus: normalizeOrderStatus(statusRaw),
      normalizedSide: sideRaw === 'sell' ? 'SELL' : sideRaw === 'buy' ? 'BUY' : ('UNKNOWN' as UsOrderSide),
      normalizedType: normalizeOrderType(String(raw?.type || '').trim().toUpperCase()),
      quantity: toNumberOrNull(raw?.qty),
      notionalAmount: toNumberOrNull(raw?.notional),
      filledQuantity: toNumberOrNull(raw?.filled_qty),
      filledAveragePrice: toNumberOrNull(raw?.filled_avg_price),
      submittedAt: raw?.created_at ? String(raw.created_at) : null,
      updatedAt: raw?.updated_at ? String(raw.updated_at) : null,
      raw: raw || {},
    } as UsBrokerOrder;
  }
}

function mapAccountSnapshot(account: Record<string, any>): UsAccountSnapshot {
  const equity = toNumberOrNull(account?.equity) ?? 0;
  const cash = toNumberOrNull(account?.cash) ?? 0;
  const buyingPower =
    toNumberOrNull(account?.buying_power) ??
    toNumberOrNull(account?.non_marginable_buying_power) ??
    cash;
  const multiplier = toNumberOrNull(account?.multiplier);

  return {
    equity,
    cash,
    buyingPower,
    nonMarginableBuyingPower: toNumberOrNull(account?.non_marginable_buying_power) ?? cash,
    daytradeCount: toNumberOrNull(account?.daytrade_count) ?? 0,
    patternDayTrader: account?.pattern_day_trader === true,
    tradingBlocked: account?.trading_blocked === true,
    multiplier: multiplier === null ? 1 : multiplier,
    accountType: String(account?.account_type || '').trim().toLowerCase(),
  };
}

function mapPositionSnapshot(position: Record<string, any>): UsPositionSnapshot {
  return {
    symbol: String(position?.symbol || '').trim().toUpperCase(),
    quantity: toNumberOrNull(position?.qty) ?? 0,
    marketValue: toNumberOrNull(position?.market_value) ?? 0,
    averageEntryPrice: toNumberOrNull(position?.avg_entry_price),
    side: String(position?.side || '').trim().toLowerCase() === 'short' ? 'short' : 'long',
  };
}

/** Accepts either the broker-agnostic intent or the legacy Alpaca request. */
function normalizeOrderIntent(input: UsBrokerOrderIntent | AlpacaOrderRequest): UsBrokerOrderIntent {
  if (input && typeof input === 'object' && 'timeInForce' in input && 'type' in input) {
    return input as UsBrokerOrderIntent;
  }
  const legacy = input as AlpacaOrderRequest;
  return {
    symbol: legacy.symbol,
    side: legacy.side === 'sell' ? 'SELL' : 'BUY',
    type: legacy.limitPrice !== undefined ? 'LIMIT' : 'MARKET',
    timeInForce: 'DAY',
    clientOrderId: legacy.clientOrderId,
    quantity: legacy.qty,
    notional: legacy.notional,
    limitPrice: legacy.limitPrice,
  };
}

export class AlpacaExecutionAdapter implements UsBrokerExecutionAdapter<UsExecutionCredentials> {
  readonly broker = 'ALPACA' as const;
  readonly supportsFractionalNotional = true;

  // ── Broker-agnostic contract ──────────────────────────────────────────────

  async getAccountState(credentials: UsExecutionCredentials): Promise<UsAccountSnapshot> {
    const account = await alpacaRequest<Record<string, any>>(credentials, '/v2/account');
    return mapAccountSnapshot(account || {});
  }

  async getPositions(credentials: UsExecutionCredentials): Promise<UsPositionSnapshot[]> {
    const positions = await alpacaRequest<Record<string, any>[]>(credentials, '/v2/positions');
    return (positions || []).map(mapPositionSnapshot);
  }

  async getLatestQuote(credentials: UsExecutionCredentials, symbol: string): Promise<number> {
    const normalized = normalizeAlpacaSymbol(symbol);
    const data = await alpacaRequest<{ bar?: { c?: number } }>(
      credentials,
      `/v2/stocks/${encodeURIComponent(normalized)}/bars/latest?feed=iex`,
    ).catch(() => ({ bar: undefined }));
    const price = Number(data.bar?.c || 0);
    if (!(price > 0)) {
      throw new AlpacaExecutionError(`No reliable latest price available for ${normalized}.`, 502);
    }
    return price;
  }

  /**
   * Fetches fresh bid/ask evidence from the user's own entitled Alpaca data
   * feed. No shared feed, cached price, or fallback quote is used.
   */
  async getDecisionQuote(
    credentials: UsExecutionCredentials,
    symbol: string,
    feed: 'sip' | 'iex' = 'iex',
  ): Promise<UsBrokerDecisionQuote> {
    const normalized = normalizeAlpacaSymbol(symbol);
    if (credentials.oauthToken || !credentials.apiKey || !credentials.apiSecret) {
      throw new AlpacaExecutionError(
        'USER_DATA_CREDENTIALS_REQUIRED: Alpaca data API credentials are required for decision quotes.',
        403,
      );
    }

    const query = new URLSearchParams({ symbols: normalized, feed, currency: 'USD' });
    const response = await fetch(`https://data.alpaca.markets/v2/stocks/quotes/latest?${query}`, {
      headers: {
        'APCA-API-KEY-ID': credentials.apiKey!,
        'APCA-API-SECRET-KEY': credentials.apiSecret!,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body?.quotes) {
      throw new AlpacaExecutionError('PRICE_EVIDENCE_UNAVAILABLE: Alpaca decision quotes are unavailable.', 503);
    }

    const quote = body.quotes?.[normalized];
    const bid = Number(quote?.bp);
    const ask = Number(quote?.ap);
    const timestamp = String(quote?.t || '');
    const timestampMs = Date.parse(timestamp);
    if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask < bid || !Number.isFinite(timestampMs)) {
      throw new AlpacaExecutionError(`PRICE_EVIDENCE_REQUIRED: ${normalized} has no valid bid/ask decision quote.`, 422);
    }

    const retrievedAt = Date.now();
    if (timestampMs > retrievedAt || retrievedAt - timestampMs > 120_000) {
      throw new AlpacaExecutionError(`STALE_DECISION_QUOTE: ${normalized} has stale or future-dated quote evidence.`, 503);
    }

    return { symbol: normalized, bid, ask, timestamp, feed };
  }

  /** Lists the open orders of the connected Alpaca account. */
  async getOpenOrders(credentials: UsExecutionCredentials): Promise<UsBrokerOrder[]> {
    const orders = await alpacaRequest<any[]>(credentials, '/v2/orders?status=open&limit=500');
    return (orders || []).map((order) => mapAlpacaOpenOrder(order));
  }

  /**
   * Submits a broker-agnostic order intent.
   *
   * The generic overload is retained for callers that expect the raw Alpaca
   * response shape (for example the legacy rebalance paths); it resolves to
   * the same merged order object.
   */
  submitOrder(
    credentials: UsExecutionCredentials,
    intent: UsBrokerOrderIntent,
  ): Promise<UsBrokerOrder>;
  submitOrder<T = AlpacaBrokerOrder>(
    credentials: UsExecutionCredentials,
    intent: UsBrokerOrderIntent | AlpacaOrderRequest,
  ): Promise<T>;
  async submitOrder(
    credentials: UsExecutionCredentials,
    intent: UsBrokerOrderIntent | AlpacaOrderRequest,
  ): Promise<AlpacaBrokerOrder> {
    const normalizedIntent = normalizeOrderIntent(intent);
    const payload = buildAlpacaOrderPayloadForIntent(normalizedIntent);
    const symbol = String(payload.symbol);

    try {
      const raw = await alpacaRequest<Record<string, any>>(credentials, '/v2/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return mapAlpacaOrder(raw || {}, {
        submittedQuantity: payload.qty !== undefined ? Number(payload.qty) : null,
      });
    } catch (error) {
      if (!isAmbiguousSubmissionError(error)) throw error;

      // The broker may have accepted the order even though the response never
      // reached us. Reconcile by client_order_id instead of resubmitting.
      let reconciled: AlpacaBrokerOrder | null = null;
      try {
        reconciled = await this.getOrderByClientId(credentials, normalizedIntent.clientOrderId);
      } catch {
        throw new AlpacaExecutionError(
          `SUBMISSION_UNKNOWN for ${symbol}. Broker order status could not be verified. Retry the same rebalance before submitting.`,
          503,
        );
      }
      if (!reconciled) {
        throw new AlpacaExecutionError(
          `SUBMISSION_UNKNOWN for ${symbol}. No broker order was confirmed. Retry the same rebalance to reconcile; do not place a new order.`,
          503,
        );
      }
      return reconciled;
    }
  }

  async getOrderByClientId(
    credentials: UsExecutionCredentials,
    clientOrderId: string,
  ): Promise<AlpacaBrokerOrder | null> {
    const clientId = String(clientOrderId || '').trim();
    if (!clientId) {
      throw new AlpacaExecutionError('client_order_id is required to look up an order.');
    }

    let payload: unknown;
    try {
      payload = await alpacaRequest<unknown>(
        credentials,
        `/v2/orders:by_client_order_id?client_order_id=${encodeURIComponent(clientId)}`,
      );
    } catch (error) {
      const status = typeof error === 'object' && error !== null && 'status' in error
        ? Number((error as { status?: unknown }).status)
        : 500;
      if (status === 404) return null;
      throw error;
    }

    const match = findOrderByClientId(payload, clientId);
    if (!match) return null;
    return mapAlpacaOrder(match);
  }

  async getOrderById(credentials: UsExecutionCredentials, orderId: string): Promise<AlpacaBrokerOrder> {
    const id = String(orderId || '').trim();
    if (!id) {
      throw new AlpacaExecutionError('order id is required to look up an order.');
    }
    const raw = await alpacaRequest<Record<string, any>>(
      credentials,
      `/v2/orders/${encodeURIComponent(id)}`,
    );
    return mapAlpacaOrder(raw || {});
  }

  // ── Raw Alpaca helpers retained for existing callers ─────────────────────

  /** Submits an order using the raw Alpaca request/payload contract. */
  async submitRawOrder<T = Record<string, any>>(
    credentials: UsExecutionCredentials,
    request: AlpacaOrderRequest,
  ): Promise<T> {
    const payload = buildAlpacaOrderPayloadForIntent(normalizeOrderIntent(request));
    return alpacaRequest<T>(credentials, '/v2/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }

  async getOrder<T = Record<string, any>>(
    credentials: UsExecutionCredentials,
    brokerOrderId: string,
  ): Promise<T> {
    return alpacaRequest<T>(credentials, `/v2/orders/${encodeURIComponent(brokerOrderId)}`);
  }

  async getAccount<T = Record<string, any>>(credentials: UsExecutionCredentials): Promise<T> {
    return alpacaRequest<T>(credentials, '/v2/account');
  }
}

export const alpacaExecutionAdapter = new AlpacaExecutionAdapter();
