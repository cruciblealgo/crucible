/**
 * src/lib/execution/adapters/tradier-adapter.ts
 *
 * Tradier implementation of the broker-agnostic `UsBrokerExecutionAdapter`.
 *
 * Tradier differences that matter for execution:
 * - US equities trade in whole shares only. A notional target is converted to
 *   `floor(notional / price)` shares and a leg below one whole share is never
 *   submitted.
 * - Client-order identity is carried in the order `tag` field, because Tradier
 *   has no separate client order id.
 * - The place-order endpoint answers `200` even when the broker rejects the
 *   order, so every submission is confirmed with a follow-up order read.
 *
 * The adapter only translates between the generic US execution vocabulary and
 * Tradier's REST API. It never simulates an order and never reports a fill the
 * broker did not confirm.
 */

import { createHash } from 'node:crypto';
import { isAmbiguousSubmissionError } from '@/lib/execution-idempotency';
import {
  tradierRequest,
  type UsExecutionCredentials,
} from '@/lib/us-execution-client';
import { UsExecutionError } from '../us-execution-error';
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

/** Tradier accepts a short user tag on every order. */
export const TRADIER_MAX_TAG_LENGTH = 20;

/** Stable failure code for a leg that cannot buy or sell one whole share. */
export const TRADIER_LEG_BELOW_ONE_SHARE = 'TRADIER_LEG_BELOW_ONE_SHARE';

export class TradierExecutionError extends UsExecutionError {
  constructor(message: string, status = 400, readonly code?: string) {
    super(message, status);
    this.name = 'TradierExecutionError';
  }
}

/** Legacy request shape accepted by the broker-agnostic adapter. */
export interface TradierOrderRequest {
  symbol: string;
  side: 'buy' | 'sell';
  clientOrderId: string;
  qty?: number;
  notional?: number;
  limitPrice?: number;
}

const TIME_IN_FORCE_DURATION: Record<string, string> = {
  DAY: 'day',
  GTC: 'gtc',
};

/** Normalizes and validates a US equity symbol. */
export function normalizeTradierSymbol(value: string): string {
  const symbol = String(value || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)) {
    throw new TradierExecutionError(`Invalid US symbol: ${value}`);
  }
  return symbol;
}

/**
 * Deterministic Tradier `tag` for a Crucible client order id.
 *
 * The tag is a pure function of the client order id so an ambiguous submission
 * can always be reconciled without persisting a second identifier.
 */
export function tradierOrderTag(clientOrderId: string): string {
  const raw = String(clientOrderId || '').trim();
  if (!raw) {
    throw new TradierExecutionError('A client order id is required to track a Tradier order.');
  }
  const digest = createHash('sha256').update(raw).digest('hex');
  return `cu${digest.slice(0, TRADIER_MAX_TAG_LENGTH - 2)}`;
}

/**
 * Whole-share sizing. Tradier equities cannot be bought or sold in fractions,
 * so the target notional is always rounded down to a whole share.
 */
export function sizeTradierWholeShares(notional: number, price: number): number {
  const amount = Number(notional);
  const unitPrice = Number(price);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new TradierExecutionError('Order notional must be a positive number.');
  }
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    throw new TradierExecutionError('A positive reference price is required for whole-share sizing.');
  }
  return Math.floor(amount / unitPrice);
}

export interface TradierPayloadOptions {
  /** Price used to size a notional intent when no limit price is supplied. */
  referencePrice?: number;
}

/**
 * Builds the Tradier order payload for a broker-agnostic order intent.
 *
 * Exported so payload construction can be unit tested without a network call.
 * Exact Tradier rules:
 * - Equities are always sent with a whole-share `quantity`.
 * - A notional intent is sized with `floor(notional / price)`; a leg below one
 *   whole share is rejected before anything is sent to the broker.
 * - Limit orders carry the limit price in `price`; market orders carry none.
 * - The client order identity is carried in `tag`.
 */
export function buildTradierOrderPayloadForIntent(
  intent: UsBrokerOrderIntent,
  options: TradierPayloadOptions = {},
): Record<string, string | number> {
  if (!intent || typeof intent !== 'object') {
    throw new TradierExecutionError('Order intent is required.');
  }

  const symbol = normalizeTradierSymbol(intent.symbol);
  const clientOrderId = String(intent.clientOrderId || '').trim();
  if (!clientOrderId) {
    throw new TradierExecutionError('Order intent requires a client_order_id.');
  }

  let side: UsOrderSide;
  if (intent.side === 'BUY') side = 'BUY';
  else if (intent.side === 'SELL') side = 'SELL';
  else throw new TradierExecutionError(`Unsupported order side: ${String(intent.side)}`);

  if (intent.type !== 'MARKET' && intent.type !== 'LIMIT') {
    throw new TradierExecutionError(`Unsupported order type: ${String(intent.type)}`);
  }

  const timeInForce = String(intent.timeInForce || '').trim().toUpperCase();
  const duration = TIME_IN_FORCE_DURATION[timeInForce];
  if (!duration) {
    throw new TradierExecutionError(`Unsupported time_in_force: ${String(intent.timeInForce)}`);
  }
  if (intent.type === 'MARKET' && duration !== 'day') {
    throw new TradierExecutionError('Tradier market orders must use a day duration.');
  }

  const hasQuantity = intent.quantity !== undefined && intent.quantity !== null;
  const hasNotional = intent.notional !== undefined && intent.notional !== null;
  if (hasQuantity === hasNotional) {
    throw new TradierExecutionError('Order intent requires exactly one of quantity or notional.');
  }

  const payload: Record<string, string | number> = {
    class: 'equity',
    symbol,
    side: side.toLowerCase(),
    type: intent.type.toLowerCase(),
    duration,
    tag: tradierOrderTag(clientOrderId),
  };

  if (hasQuantity) {
    const quantity = Number(intent.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new TradierExecutionError(`Order quantity for ${symbol} must be a positive number.`);
    }
    const wholeShares = Math.floor(quantity);
    if (wholeShares < 1) {
      throw new TradierExecutionError(
        `${TRADIER_LEG_BELOW_ONE_SHARE}: ${symbol} quantity ${quantity} is below one whole share. The leg was not submitted.`,
        422,
        TRADIER_LEG_BELOW_ONE_SHARE,
      );
    }
    payload.quantity = wholeShares;
  } else {
    const notional = Number(intent.notional);
    if (!Number.isFinite(notional) || notional <= 0) {
      throw new TradierExecutionError(`Order notional for ${symbol} must be a positive number.`);
    }
    const referencePrice =
      intent.type === 'LIMIT'
        ? Number(intent.limitPrice)
        : Number(options.referencePrice ?? intent.limitPrice);
    if (!Number.isFinite(referencePrice) || referencePrice <= 0) {
      throw new TradierExecutionError(
        `A positive reference price is required to size ${symbol} in whole shares.`,
        422,
      );
    }
    const wholeShares = sizeTradierWholeShares(notional, referencePrice);
    if (wholeShares < 1) {
      throw new TradierExecutionError(
        `${TRADIER_LEG_BELOW_ONE_SHARE}: notional $${notional.toFixed(2)} for ${symbol} is below one whole share at $${referencePrice.toFixed(2)}. The leg was not submitted.`,
        422,
        TRADIER_LEG_BELOW_ONE_SHARE,
      );
    }
    payload.quantity = wholeShares;
  }

  if (intent.type === 'LIMIT') {
    const limitPrice = Number(intent.limitPrice);
    if (!Number.isFinite(limitPrice) || limitPrice <= 0) {
      throw new TradierExecutionError(`LIMIT order for ${symbol} requires a positive price.`);
    }
    payload.price = Number(limitPrice.toFixed(2));
  }

  return payload;
}

function toNumberOrNull(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeTradierOrderStatus(value: unknown): UsBrokerOrderStatus {
  const status = String(value || '').trim().toLowerCase();
  switch (status) {
    case 'pending':
      return 'PENDING';
    case 'open':
    case 'accepted':
      return 'ACCEPTED';
    case 'partially_filled':
    case 'partiallyfilled':
      return 'PARTIALLY_FILLED';
    case 'filled':
      return 'FILLED';
    case 'canceled':
    case 'cancelled':
      return 'CANCELED';
    case 'expired':
      return 'EXPIRED';
    case 'rejected':
      return 'REJECTED';
    case 'replaced':
      return 'REPLACED';
    case 'suspended':
      return 'SUSPENDED';
    case 'new':
      return 'NEW';
    default:
      return 'UNKNOWN';
  }
}

export function normalizeTradierOrderType(value: unknown): UsBrokerOrderType {
  const type = String(value || '').trim().toLowerCase();
  if (type === 'market') return 'MARKET';
  if (type === 'limit') return 'LIMIT';
  return 'UNKNOWN';
}

/** Tradier order with the raw broker fields kept alongside normalized fields. */
export type TradierBrokerOrder = Record<string, any> & UsBrokerOrder;

export interface TradierOrderContext {
  /** Crucible client order id when the caller already knows it. */
  clientOrderId?: string;
  /** Whole-share quantity that was submitted. */
  submittedQuantity?: number | null;
}

/** Maps a raw Tradier order response onto the broker-agnostic order shape. */
export function mapTradierOrder(
  raw: Record<string, any>,
  context: TradierOrderContext = {},
): TradierBrokerOrder {
  const sideRaw = String(raw?.side || '').trim().toLowerCase();
  if (sideRaw !== 'buy' && sideRaw !== 'sell') {
    throw new TradierExecutionError(
      `Tradier returned an order with an unsupported side: ${sideRaw || 'missing'}`,
    );
  }

  const statusRaw = String(raw?.status || '').trim().toLowerCase();
  const typeRaw = String(raw?.type || '').trim().toLowerCase();
  const tag = String(raw?.tag || '').trim();

  return {
    // Raw broker fields (kept so existing paper/live code is unchanged).
    ...(raw || {}),
    id: String(raw?.id ?? ''),
    // Tradier carries client identity in `tag`, never in a client order id.
    client_order_id: tag,
    clientOrderId: context.clientOrderId || tag,
    clientOrderTag: tag,
    symbol: String(raw?.symbol || '').trim().toUpperCase(),
    status: statusRaw,
    side: sideRaw,
    type: typeRaw,
    qty: raw?.quantity ?? null,
    quantity: toNumberOrNull(raw?.quantity ?? raw?.quantity_requested),
    submittedQuantity: context.submittedQuantity ?? toNumberOrNull(raw?.quantity),
    notionalAmount: null,
    filled_qty: raw?.filled_quantity ?? null,
    filledQuantity: toNumberOrNull(raw?.filled_quantity),
    filled_avg_price: raw?.avg_fill_price ?? null,
    filledAveragePrice: toNumberOrNull(raw?.avg_fill_price ?? raw?.average_fill_price),
    created_at: raw?.created_at ?? raw?.request_date ?? null,
    submittedAt: raw?.created_at ?? raw?.request_date ?? null,
    updated_at: raw?.updated_at ?? raw?.executed_at ?? null,
    updatedAt: raw?.updated_at ?? raw?.executed_at ?? null,
    // Normalized, broker-agnostic fields.
    normalizedStatus: normalizeTradierOrderStatus(statusRaw),
    normalizedSide: sideRaw === 'sell' ? 'SELL' : 'BUY',
    normalizedType: normalizeTradierOrderType(typeRaw),
    raw: raw || {},
  } as TradierBrokerOrder;
}

/** Tradier may return a bare object instead of a single element array. */
function normalizeArray<T>(value: unknown): T[] {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value as T[];
  return [value as T];
}

function tradierAccountNumber(profile: Record<string, any> | undefined): string {
  if (!profile) return '';
  const direct = String(profile.account_number || profile.accountNumber || '').trim();
  if (direct) return direct;
  const accounts = normalizeArray<Record<string, any>>(profile.accounts);
  for (const account of accounts) {
    const number = String(account?.account_number || account?.accountNumber || '').trim();
    if (number) return number;
  }
  return '';
}

function mapAccountSnapshot(
  balances: Record<string, any>,
  profile: Record<string, any>,
): UsAccountSnapshot {
  const equity = toNumberOrNull(balances?.total_equity ?? balances?.equity) ?? 0;
  const cash = toNumberOrNull(balances?.cash) ?? 0;
  const buyingPower =
    toNumberOrNull(balances?.buying_power) ??
    toNumberOrNull(balances?.gross_buying_power) ??
    toNumberOrNull(balances?.daytrading_buying_power) ??
    equity;

  const accountType = String(balances?.account_type || profile?.account_type || '')
    .trim()
    .toLowerCase();
  const profileStatus = String(profile?.status || '').trim().toLowerCase();
  const tradingBlocked = ['disabled', 'inactive', 'suspended', 'closed'].includes(profileStatus);

  return {
    equity,
    cash,
    buyingPower,
    // Tradier does not publish a separate settled buying power figure; cash is
    // the settled, non-marginable value used for T+1 funding checks.
    nonMarginableBuyingPower: cash,
    daytradeCount: toNumberOrNull(balances?.daytrade_count ?? balances?.day_trade_count) ?? 0,
    patternDayTrader: balances?.pattern_day_trader === true,
    tradingBlocked,
    // Tradier does not publish an Alpaca style multiplier. Margin accounts are
    // treated as leveraged so the PDT guard still protects them.
    multiplier: accountType === 'cash' ? 1 : 2,
    accountType,
  };
}

function mapPositionSnapshot(position: Record<string, any>): UsPositionSnapshot {
  const quantity = toNumberOrNull(position?.quantity ?? position?.qty) ?? 0;
  const price = toNumberOrNull(position?.price ?? position?.last_price);
  const equity = toNumberOrNull(position?.equity ?? position?.market_value);
  const costBasis = toNumberOrNull(position?.cost_basis);
  const marketValue = equity ?? (price !== null ? price * quantity : 0);

  return {
    symbol: String(position?.symbol || '').trim().toUpperCase(),
    quantity,
    marketValue,
    averageEntryPrice:
      costBasis !== null && quantity !== 0 ? costBasis / quantity : toNumberOrNull(position?.avg_entry_price),
    side: quantity < 0 ? 'short' : 'long',
  };
}

/** Accepts either the broker-agnostic intent or the legacy Tradier request. */
function normalizeOrderIntent(input: UsBrokerOrderIntent | TradierOrderRequest): UsBrokerOrderIntent {
  if (input && typeof input === 'object' && 'timeInForce' in input && 'type' in input) {
    return input as UsBrokerOrderIntent;
  }
  const legacy = input as TradierOrderRequest;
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

export class TradierExecutionAdapter implements UsBrokerExecutionAdapter<UsExecutionCredentials> {
  readonly broker = 'TRADIER' as const;
  readonly supportsFractionalNotional = false;

  /** Resolved Tradier account numbers, cached per credential envelope. */
  private readonly accountIds = new WeakMap<UsExecutionCredentials, string>();

  // ── Broker-agnostic contract ──────────────────────────────────────────────

  async getAccountState(credentials: UsExecutionCredentials): Promise<UsAccountSnapshot> {
    const profile = await this.getProfile(credentials);
    const accountId = await this.resolveAccountId(credentials, profile);
    const balances = await tradierRequest<{ balances?: Record<string, any> }>(
      credentials,
      `/v1/accounts/${encodeURIComponent(accountId)}/balances`,
    );
    return mapAccountSnapshot(balances?.balances || {}, profile);
  }

  async getPositions(credentials: UsExecutionCredentials): Promise<UsPositionSnapshot[]> {
    const accountId = await this.resolveAccountId(credentials);
    const payload = await tradierRequest<{ positions?: { position?: unknown } | unknown }>(
      credentials,
      `/v1/accounts/${encodeURIComponent(accountId)}/positions`,
    );
    const raw = (payload?.positions as { position?: unknown } | undefined)?.position ?? payload?.positions;
    return normalizeArray<Record<string, any>>(raw).map(mapPositionSnapshot);
  }

  async getLatestQuote(credentials: UsExecutionCredentials, symbol: string): Promise<number> {
    const normalized = normalizeTradierSymbol(symbol);
    const quotes = await tradierRequest<{ quotes?: Record<string, any> }>(
      credentials,
      `/v1/markets/quotes?symbols=${encodeURIComponent(normalized)}`,
    );
    const quote = quotes?.quotes?.[normalized] || quotes?.quotes?.[normalized.toUpperCase()];
    const last = toNumberOrNull(quote?.last);
    if (last !== null && last > 0) return last;

    const bid = toNumberOrNull(quote?.bid);
    const ask = toNumberOrNull(quote?.ask);
    if (bid !== null && ask !== null && bid > 0 && ask > 0) return Number(((bid + ask) / 2).toFixed(4));
    throw new TradierExecutionError(`No reliable latest price available for ${normalized}.`, 502);
  }

  /**
   * Fetches fresh bid/ask evidence from the user's own Tradier market data.
   *
   * Tradier quotes are a consolidated feed and the response carries no quote
   * timestamp, so the retrieval time is recorded as the evidence timestamp.
   */
  async getDecisionQuote(
    credentials: UsExecutionCredentials,
    symbol: string,
    _feed: 'sip' | 'iex' = 'sip',
  ): Promise<UsBrokerDecisionQuote> {
    const normalized = normalizeTradierSymbol(symbol);
    const quotes = await tradierRequest<{ quotes?: Record<string, any> }>(
      credentials,
      `/v1/markets/quotes?symbols=${encodeURIComponent(normalized)}`,
    );
    const quote = quotes?.quotes?.[normalized] || quotes?.quotes?.[normalized.toUpperCase()];
    const bid = toNumberOrNull(quote?.bid);
    const ask = toNumberOrNull(quote?.ask);
    if (bid === null || ask === null || bid <= 0 || ask < bid) {
      throw new TradierExecutionError(
        `PRICE_EVIDENCE_REQUIRED: ${normalized} has no valid bid/ask decision quote.`,
        422,
      );
    }
    return {
      symbol: normalized,
      bid,
      ask,
      timestamp: new Date().toISOString(),
      feed: 'sip',
    };
  }

  /** Lists the open orders of the connected Tradier account. */
  async getOpenOrders(credentials: UsExecutionCredentials): Promise<TradierBrokerOrder[]> {
    const accountId = await this.resolveAccountId(credentials);
    const payload = await tradierRequest<unknown>(
      credentials,
      `/v1/accounts/${encodeURIComponent(accountId)}/orders?statuses=open,pending,partially_filled&includeTags=true&limit=1000`,
    );
    const orders = normalizeArray<Record<string, any>>(
      (payload as { orders?: { order?: unknown } })?.orders?.order ??
        (payload as { orders?: unknown })?.orders,
    );
    return orders.map(order => mapTradierOrder(order));
  }

  async submitOrder(
    credentials: UsExecutionCredentials,
    intent: UsBrokerOrderIntent | TradierOrderRequest,
  ): Promise<TradierBrokerOrder> {
    const normalizedIntent = normalizeOrderIntent(intent);
    const symbol = normalizeTradierSymbol(normalizedIntent.symbol);

    let payload: Record<string, string | number>;
    if (normalizedIntent.notional !== undefined && normalizedIntent.notional !== null) {
      const referencePrice =
        normalizedIntent.type === 'LIMIT'
          ? Number(normalizedIntent.limitPrice)
          : await this.getLatestQuote(credentials, symbol);
      payload = buildTradierOrderPayloadForIntent(normalizedIntent, { referencePrice });
    } else {
      payload = buildTradierOrderPayloadForIntent(normalizedIntent);
    }

    const accountId = await this.resolveAccountId(credentials);
    const submittedQuantity = Number(payload.quantity);

    let rawOrder: Record<string, any>;
    try {
      const response = await tradierRequest<{ order?: Record<string, any> }>(
        credentials,
        `/v1/accounts/${encodeURIComponent(accountId)}/orders`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams(
            Object.entries(payload).map(([key, value]) => [key, String(value)]),
          ).toString(),
        },
      );
      rawOrder = response?.order || {};
    } catch (error) {
      if (!isAmbiguousSubmissionError(error)) throw error;
      return this.reconcileSubmission(credentials, normalizedIntent.clientOrderId, symbol);
    }

    // Tradier answers 200 for downstream rejections as well, so the submitted
    // order is inspected before it is treated as accepted.
    const result = rawOrder.result;
    const status = String(rawOrder.status || '').trim().toLowerCase();
    if (result === false || (status && status !== 'ok' && status !== 'accepted')) {
      throw new TradierExecutionError(
        `Tradier rejected the order for ${symbol}: ${describeTradierOrderErrors(rawOrder)}`,
        422,
      );
    }

    const orderId = String(rawOrder.id ?? '').trim();
    if (!orderId) {
      return this.reconcileSubmission(credentials, normalizedIntent.clientOrderId, symbol);
    }

    // Confirm the real broker status with a follow-up read.
    try {
      const confirmed = await this.getOrderById(credentials, orderId);
      return mapTradierOrder(
        { ...rawOrder, ...confirmed.raw, id: orderId },
        { clientOrderId: normalizedIntent.clientOrderId, submittedQuantity },
      );
    } catch (error) {
      if (!isAmbiguousSubmissionError(error)) throw error;
      return this.reconcileSubmission(credentials, normalizedIntent.clientOrderId, symbol);
    }
  }

  async getOrderByClientId(
    credentials: UsExecutionCredentials,
    clientOrderId: string,
  ): Promise<TradierBrokerOrder | null> {
    const clientId = String(clientOrderId || '').trim();
    if (!clientId) {
      throw new TradierExecutionError('A client order id is required to look up an order.');
    }
    const tag = tradierOrderTag(clientId);
    const accountId = await this.resolveAccountId(credentials);

    let payload: unknown;
    try {
      payload = await tradierRequest<unknown>(
        credentials,
        `/v1/accounts/${encodeURIComponent(accountId)}/orders?includeTags=true&limit=1000`,
      );
    } catch (error) {
      const status = typeof error === 'object' && error !== null && 'status' in error
        ? Number((error as { status?: unknown }).status)
        : 500;
      if (status === 404) return null;
      throw error;
    }

    const orders = normalizeArray<Record<string, any>>(
      (payload as { orders?: { order?: unknown } })?.orders?.order ??
        (payload as { orders?: unknown })?.orders,
    );
    const match = orders.find(order => String(order?.tag || '').trim() === tag);
    if (!match) return null;
    return mapTradierOrder(match, { clientOrderId: clientId });
  }

  async getOrderById(credentials: UsExecutionCredentials, orderId: string): Promise<TradierBrokerOrder> {
    const id = String(orderId || '').trim();
    if (!id) {
      throw new TradierExecutionError('An order id is required to look up an order.');
    }
    const accountId = await this.resolveAccountId(credentials);
    const response = await tradierRequest<{ order?: Record<string, any> }>(
      credentials,
      `/v1/accounts/${encodeURIComponent(accountId)}/orders/${encodeURIComponent(id)}`,
    );
    const raw = response?.order;
    if (!raw) {
      throw new TradierExecutionError(`Tradier did not return order ${id}.`, 502);
    }
    return mapTradierOrder(raw);
  }

  async cancelOrder(credentials: UsExecutionCredentials, orderId: string): Promise<TradierBrokerOrder> {
    const id = String(orderId || '').trim();
    if (!id) {
      throw new TradierExecutionError('An order id is required to cancel an order.');
    }
    const accountId = await this.resolveAccountId(credentials);
    await tradierRequest<unknown>(
      credentials,
      `/v1/accounts/${encodeURIComponent(accountId)}/orders/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
    return this.getOrderById(credentials, id);
  }

  // ── Raw Tradier helpers ───────────────────────────────────────────────────

  async getProfile(credentials: UsExecutionCredentials): Promise<Record<string, any>> {
    const response = await tradierRequest<{ profile?: Record<string, any> }>(
      credentials,
      '/v1/user/profile',
    );
    const profile = response?.profile;
    if (!profile) {
      throw new TradierExecutionError('Tradier did not confirm the connected profile.', 502);
    }
    return profile;
  }

  /**
   * Resolves the Tradier account number for the connected token.
   *
   * The profile is authoritative because sandbox and live tokens resolve to
   * different accounts; the stored account id is only a fallback.
   */
  async resolveAccountId(
    credentials: UsExecutionCredentials,
    profile?: Record<string, any>,
  ): Promise<string> {
    const cached = this.accountIds.get(credentials);
    if (cached) return cached;

    const resolvedProfile = profile || (await this.getProfile(credentials));
    const fromProfile = tradierAccountNumber(resolvedProfile);
    const stored = String(credentials.account?.account_id || '').trim();
    const accountId = fromProfile || stored;
    if (!accountId) {
      throw new TradierExecutionError(
        'Tradier did not confirm an account number for the connected profile.',
        502,
      );
    }
    this.accountIds.set(credentials, accountId);
    return accountId;
  }

  /** Reconciles an ambiguous submission instead of placing a second order. */
  private async reconcileSubmission(
    credentials: UsExecutionCredentials,
    clientOrderId: string,
    symbol: string,
  ): Promise<TradierBrokerOrder> {
    let reconciled: TradierBrokerOrder | null = null;
    try {
      reconciled = await this.getOrderByClientId(credentials, clientOrderId);
    } catch {
      throw new TradierExecutionError(
        `SUBMISSION_UNKNOWN for ${symbol}. Broker order status could not be verified. Retry the same rebalance before submitting.`,
        503,
      );
    }
    if (!reconciled) {
      throw new TradierExecutionError(
        `SUBMISSION_UNKNOWN for ${symbol}. No broker order was confirmed. Retry the same rebalance to reconcile; do not place a new order.`,
        503,
      );
    }
    return reconciled;
  }
}

/** Extracts a readable reason from a Tradier order error payload. */
export function describeTradierOrderErrors(raw: Record<string, any>): string {
  const errors = raw?.errors;
  if (Array.isArray(errors) && errors.length) {
    return errors
      .map((error: any) =>
        typeof error === 'string'
          ? error
          : error?.description || error?.message || error?.code || JSON.stringify(error),
      )
      .join('; ');
  }
  if (errors && typeof errors === 'object') {
    return Object.values(errors)
      .map((error: any) =>
        typeof error === 'string' ? error : error?.description || error?.message || JSON.stringify(error),
      )
      .join('; ');
  }
  if (raw?.message) return String(raw.message);
  return 'the broker did not report a reason.';
}

export const tradierExecutionAdapter = new TradierExecutionAdapter();
