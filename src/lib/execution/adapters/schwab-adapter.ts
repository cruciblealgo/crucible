/**
 * src/lib/execution/adapters/schwab-adapter.ts
 *
 * Charles Schwab implementation of the broker-agnostic `UsBrokerExecutionAdapter`.
 *
 * The adapter only translates between the generic US execution vocabulary and
 * the Schwab Trader/Market Data APIs. It never simulates an order and never
 * reports a fill the broker did not confirm.
 *
 * Schwab specifics that shape this implementation:
 * - OAuth access tokens live for 30 minutes and are refreshed with a rotating
 *   refresh token (see `broker-token-manager.ts`).
 * - Every Trader API path uses Schwab's *encrypted* account hash, never the
 *   plain account number. The hash is stored in `broker_metadata.account_hash`.
 * - The Trader API has no fractional notional order support and no client
 *   order id, so orders are always whole shares and idempotency is carried by
 *   the persisted `broker_order_id` of each rebalance leg.
 */

import { credentialVault, type StoredBrokerAccount } from '@/lib/credential-vault';
import { brokerTokenManager } from '@/lib/broker-token-manager';
import type {
  UsAccountSnapshot,
  UsBrokerDecisionQuote,
  UsBrokerExecutionAdapter,
  UsBrokerOrder,
  UsBrokerOrderIntent,
  UsBrokerOrderStatus,
  UsBrokerOrderType,
  UsPositionSnapshot,
} from '../us-broker-adapter';

export const SCHWAB_API_BASE = 'https://api.schwabapi.com/v1';
export const SCHWAB_TRADER_BASE = `${SCHWAB_API_BASE}/trader/v1`;
export const SCHWAB_MARKET_DATA_BASE = `${SCHWAB_API_BASE}/marketdata/v1`;

export interface SchwabExecutionCredentials {
  readonly accessToken: string;
  readonly refreshToken?: string;
  /** Schwab's encrypted account hash. */
  readonly accountHash: string;
  readonly isPaper: false;
  readonly account: StoredBrokerAccount;
}

/** Error raised for every failed Schwab API interaction. */
export class SchwabExecutionError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
    public readonly code = 'SCHWAB_ERROR',
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'SchwabExecutionError';
  }
}

/**
 * Translates a Schwab HTTP failure into a typed error with a stable code.
 *
 * 401 -> the access token is expired/invalid, 403 -> the app or account is not
 * permitted, 404 -> unknown account/order, 429 -> throttled, 5xx -> Schwab is
 * unavailable. Nothing is retried automatically for an order submission.
 */
export function translateSchwabError(status: number, body: unknown, context: string): SchwabExecutionError {
  const payload = (body && typeof body === 'object' ? body : {}) as Record<string, any>;
  const brokerErrors: string[] = Array.isArray(payload.errors)
    ? payload.errors
        .map((entry: any) => String(entry?.message || entry?.error || entry?.detail || '').trim())
        .filter(Boolean)
    : [];
  const detail = brokerErrors.join('; ')
    || String(payload.message || payload.error_description || payload.error || '').trim();

  let code = 'SCHWAB_REQUEST_FAILED';
  if (status === 401) code = 'SCHWAB_TOKEN_EXPIRED';
  else if (status === 403) code = 'SCHWAB_FORBIDDEN';
  else if (status === 404) code = 'SCHWAB_NOT_FOUND';
  else if (status === 429) code = 'SCHWAB_RATE_LIMITED';
  else if (status >= 500) code = 'SCHWAB_UNAVAILABLE';

  const message = `${context}: ${detail || `request failed with HTTP ${status}`}`;
  return new SchwabExecutionError(message, status, code, payload);
}

interface SchwabHttpResponse<T> {
  status: number;
  headers: Headers;
  body: T;
}

async function schwabRequest<T = any>(
  credentials: SchwabExecutionCredentials,
  path: string,
  init?: RequestInit,
): Promise<SchwabHttpResponse<T>> {
  const url = path.startsWith('http') ? path : `${SCHWAB_API_BASE}${path}`;
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${credentials.accessToken}`,
      ...(init?.headers || {}),
    },
    signal: init?.signal || AbortSignal.timeout(15000),
    cache: 'no-store',
  });

  const text = response.status === 204 ? '' : await response.text();
  let body: any = {};
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { message: text.slice(0, 500) };
    }
  }

  if (!response.ok) {
    throw translateSchwabError(response.status, body, `Schwab ${init?.method || 'GET'} ${path}`);
  }

  return { status: response.status, headers: response.headers, body: body as T };
}

/** Normalizes and validates a US equity symbol. */
export function normalizeSchwabSymbol(value: string): string {
  const symbol = String(value || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)) {
    throw new SchwabExecutionError(`Invalid US symbol: ${value}`, 422, 'SCHWAB_SYMBOL_INVALID');
  }
  return symbol;
}

export interface SchwabOrderLeg {
  instruction: 'BUY' | 'SELL';
  quantity: number;
  instrument: { symbol: string; assetType: 'EQUITY' };
}

export interface SchwabOrderPayload {
  orderType: 'MARKET' | 'LIMIT';
  session: 'NORMAL';
  duration: 'DAY' | 'GOOD_TILL_CANCEL' | 'IMMEDIATE_OR_CANCEL' | 'FILL_OR_KILL';
  orderStrategyType: 'SINGLE';
  price?: number;
  orderLegCollection: SchwabOrderLeg[];
}

const DURATION_MAP: Record<string, SchwabOrderPayload['duration']> = {
  DAY: 'DAY',
  GTC: 'GOOD_TILL_CANCEL',
  IOC: 'IMMEDIATE_OR_CANCEL',
  FOK: 'FILL_OR_KILL',
};

/**
 * Builds the Schwab order payload for a broker-agnostic order intent.
 *
 * Schwab equity orders are whole-share only:
 * - an explicit quantity must be a positive integer;
 * - a notional intent is converted to `floor(notional / referencePrice)` whole
 *   shares and requires a verified reference price;
 * - fractional quantities are rejected instead of being silently rounded.
 */
export function buildSchwabOrderPayload(
  intent: UsBrokerOrderIntent,
  options: { referencePrice?: number } = {},
): SchwabOrderPayload {
  if (!intent || typeof intent !== 'object') {
    throw new SchwabExecutionError('Order intent is required.', 422, 'SCHWAB_ORDER_INTENT_INVALID');
  }

  const symbol = normalizeSchwabSymbol(intent.symbol);
  if (intent.side !== 'BUY' && intent.side !== 'SELL') {
    throw new SchwabExecutionError(`Unsupported order side: ${String(intent.side)}`, 422, 'SCHWAB_SIDE_INVALID');
  }
  if (intent.type !== 'MARKET' && intent.type !== 'LIMIT') {
    throw new SchwabExecutionError(`Unsupported order type: ${String(intent.type)}`, 422, 'SCHWAB_ORDER_TYPE_INVALID');
  }

  const duration = DURATION_MAP[String(intent.timeInForce || '').trim().toUpperCase()];
  if (!duration) {
    throw new SchwabExecutionError(
      `Unsupported Schwab time in force: ${String(intent.timeInForce)}`,
      422,
      'SCHWAB_TIME_IN_FORCE_INVALID',
    );
  }

  const hasQuantity = intent.quantity !== undefined && intent.quantity !== null;
  const hasNotional = intent.notional !== undefined && intent.notional !== null;
  if (hasQuantity === hasNotional) {
    throw new SchwabExecutionError(
      'Order intent requires exactly one of quantity or notional.',
      422,
      'SCHWAB_ORDER_SIZE_INVALID',
    );
  }

  let quantity: number;
  if (hasQuantity) {
    quantity = Number(intent.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new SchwabExecutionError(
        `Order quantity for ${symbol} must be a positive number.`,
        422,
        'SCHWAB_QTY_INVALID',
      );
    }
    if (!Number.isSafeInteger(quantity)) {
      throw new SchwabExecutionError(
        `SCHWAB_FRACTIONAL_QUANTITY_UNSUPPORTED: ${symbol} orders are whole shares only.`,
        422,
        'SCHWAB_FRACTIONAL_QUANTITY_UNSUPPORTED',
      );
    }
  } else {
    const notional = Number(intent.notional);
    if (!Number.isFinite(notional) || notional <= 0) {
      throw new SchwabExecutionError(
        `Order notional for ${symbol} must be a positive number.`,
        422,
        'SCHWAB_NOTIONAL_INVALID',
      );
    }
    const referencePrice = Number(options.referencePrice);
    if (!Number.isFinite(referencePrice) || referencePrice <= 0) {
      throw new SchwabExecutionError(
        `SCHWAB_NOTIONAL_REQUIRES_REFERENCE_PRICE: ${symbol} notional orders need a verified quote to size whole shares.`,
        422,
        'SCHWAB_NOTIONAL_REQUIRES_REFERENCE_PRICE',
      );
    }
    quantity = Math.floor(notional / referencePrice);
    if (quantity < 1) {
      throw new SchwabExecutionError(
        `SCHWAB_ORDER_TOO_SMALL: notional for ${symbol} is too small for a whole-share order.`,
        422,
        'SCHWAB_ORDER_TOO_SMALL',
      );
    }
  }

  const payload: SchwabOrderPayload = {
    orderType: intent.type,
    session: 'NORMAL',
    duration,
    orderStrategyType: 'SINGLE',
    orderLegCollection: [
      {
        instruction: intent.side,
        quantity,
        instrument: { symbol, assetType: 'EQUITY' },
      },
    ],
  };

  if (intent.type === 'LIMIT') {
    const limitPrice = Number(intent.limitPrice);
    if (!Number.isFinite(limitPrice) || limitPrice <= 0) {
      throw new SchwabExecutionError(
        `LIMIT order for ${symbol} requires a positive limit price.`,
        422,
        'SCHWAB_LIMIT_PRICE_INVALID',
      );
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

export function normalizeSchwabOrderStatus(value: unknown): UsBrokerOrderStatus {
  const status = String(value || '').trim().toUpperCase();
  switch (status) {
    case 'FILLED':
      return 'FILLED';
    case 'CANCELED':
    case 'CANCELLED':
      return 'CANCELED';
    case 'REJECTED':
      return 'REJECTED';
    case 'EXPIRED':
      return 'EXPIRED';
    case 'REPLACED':
      return 'REPLACED';
    case 'ACCEPTED':
      return 'ACCEPTED';
    case 'WORKING':
    case 'NEW':
      return 'NEW';
    case 'AWAITING_PARENT_ORDER':
    case 'AWAITING_CONDITION':
    case 'AWAITING_STOP_CONDITION':
    case 'AWAITING_MANUAL_REVIEW':
    case 'AWAITING_UR_OUT':
    case 'AWAITING_RELEASE_TIME':
    case 'PENDING_ACKNOWLEDGEMENT':
    case 'PENDING_ACTIVATION':
    case 'PENDING_CANCEL':
    case 'PENDING_RECALL':
    case 'PENDING_REPLACE':
    case 'QUEUED':
      return 'PENDING';
    default:
      return 'UNKNOWN';
  }
}

export function normalizeSchwabOrderType(value: unknown): UsBrokerOrderType {
  const type = String(value || '').trim().toUpperCase();
  if (type === 'MARKET' || type === 'LIMIT') return type;
  return 'UNKNOWN';
}

function normalizeSchwabSide(value: unknown): 'BUY' | 'SELL' {
  const instruction = String(value || '').trim().toUpperCase();
  if (instruction === 'BUY' || instruction === 'BUY_TO_COVER') return 'BUY';
  if (instruction === 'SELL' || instruction === 'SELL_SHORT') return 'SELL';
  throw new SchwabExecutionError(
    `Schwab returned an order with an unsupported side: ${instruction || 'missing'}`,
    502,
    'SCHWAB_ORDER_SIDE_INVALID',
  );
}

/** Maps a raw Schwab order response onto the broker-agnostic order shape. */
export function mapSchwabOrder(raw: Record<string, any>): UsBrokerOrder {
  const leg = Array.isArray(raw?.orderLegCollection) ? (raw.orderLegCollection[0] || {}) : {};
  const instrument = leg.instrument || raw?.requestedSymbol || {};
  const symbol = String(instrument.symbol || '').trim().toUpperCase();
  const side = normalizeSchwabSide(leg.instruction || raw?.side);
  const statusRaw = String(raw?.status || '').trim().toUpperCase();
  const typeRaw = String(raw?.orderType || raw?.type || '').trim().toUpperCase();

  const executions: any[] = Array.isArray(raw?.orderActivityCollection)
    ? raw.orderActivityCollection.flatMap((activity: any) =>
        Array.isArray(activity?.executionLegs) ? activity.executionLegs : [],
      )
    : [];
  const executedQuantity = executions.reduce(
    (sum: number, execution: any) => sum + (Number(execution?.quantity) || 0),
    0,
  );
  const executedValue = executions.reduce(
    (sum: number, execution: any) => sum + (Number(execution?.quantity) || 0) * (Number(execution?.price) || 0),
    0,
  );
  const filledQuantity = toNumberOrNull(raw?.filledQuantity) ?? (executedQuantity || null);
  const filledAveragePrice = executedQuantity > 0 ? Number((executedValue / executedQuantity).toFixed(4)) : null;
  const quantity = toNumberOrNull(raw?.quantity) ?? toNumberOrNull(leg.quantity);
  const price = toNumberOrNull(raw?.price);

  return {
    ...(raw || {}),
    id: String(raw?.orderId ?? raw?.id ?? ''),
    clientOrderId: String(raw?.clientOrderId ?? ''),
    symbol,
    status: statusRaw,
    normalizedStatus: normalizeSchwabOrderStatus(statusRaw),
    side: side.toLowerCase(),
    normalizedSide: side,
    type: typeRaw.toLowerCase(),
    normalizedType: normalizeSchwabOrderType(typeRaw),
    quantity,
    notionalAmount: quantity !== null && price !== null ? Number((quantity * price).toFixed(2)) : null,
    filledQuantity,
    filledAveragePrice,
    submittedAt: raw?.enteredTime ? String(raw.enteredTime) : null,
    updatedAt: raw?.closeTime ? String(raw.closeTime) : null,
    raw: raw || {},
  } as UsBrokerOrder;
}

/** Extracts the Schwab order id from the `Location` response header. */
export function extractSchwabOrderId(location: string | null): string {
  if (!location) return '';
  const match = location.match(/orders\/(\d+)/);
  if (match) return match[1];
  const trimmed = location.replace(/\/+$/, '');
  return trimmed.split('/').pop() || '';
}

function mapSchwabAccountSnapshot(account: Record<string, any>): UsAccountSnapshot {
  const securities = (account?.securitiesAccount || {}) as Record<string, any>;
  const balances = (securities.currentBalances || securities.marginBalances || {}) as Record<string, any>;

  const equity = toNumberOrNull(balances.accountValue)
    ?? toNumberOrNull(balances.totalMarketValue)
    ?? toNumberOrNull(account?.totalMarketValue)
    ?? 0;
  const cashAvailable = toNumberOrNull(balances.cashAvailableForTrading)
    ?? toNumberOrNull(balances.cashBalance)
    ?? toNumberOrNull(account?.availableCashAmount)
    ?? 0;
  const buyingPower = toNumberOrNull(account?.buyingPower)
    ?? toNumberOrNull(securities.buyingPower)
    ?? cashAvailable;

  return {
    equity,
    cash: cashAvailable,
    buyingPower,
    nonMarginableBuyingPower: cashAvailable,
    daytradeCount: toNumberOrNull(balances.dayTradeCount) ?? 0,
    patternDayTrader: balances.patternDayTrader === true || securities.patternDayTrader === true,
    tradingBlocked: false,
    multiplier: 1,
    accountType: String(securities.accountType || account?.accountType || '').trim().toLowerCase(),
  };
}

function mapSchwabPositionSnapshot(position: Record<string, any>): UsPositionSnapshot {
  const longQuantity = toNumberOrNull(position?.longQuantity) ?? 0;
  const shortQuantity = toNumberOrNull(position?.shortQuantity) ?? 0;
  const quantity = longQuantity !== 0 ? longQuantity : shortQuantity;
  return {
    symbol: String(position?.symbol || '').trim().toUpperCase(),
    quantity,
    marketValue: toNumberOrNull(position?.marketValue) ?? 0,
    averageEntryPrice: toNumberOrNull(position?.averagePrice),
    side: longQuantity !== 0 || shortQuantity === 0 ? 'long' : 'short',
  };
}

export class SchwabExecutionAdapter implements UsBrokerExecutionAdapter<SchwabExecutionCredentials> {
  readonly broker = 'SCHWAB' as const;
  readonly supportsFractionalNotional = false;

  /**
   * Schwab's Trader API does not expose a client order id, so a submitted
   * order can only be correlated with our own request inside this process.
   */
  private readonly orderIdByClientId = new Map<string, string>();

  async getAccountState(credentials: SchwabExecutionCredentials): Promise<UsAccountSnapshot> {
    const response = await schwabRequest<Record<string, any>>(
      credentials,
      `/trader/v1/accounts/${encodeURIComponent(credentials.accountHash)}?fields=positions`,
    );
    const body = response.body || {};
    if (!body.securitiesAccount && !body.currentBalances) {
      throw new SchwabExecutionError(
        'Schwab did not return a usable securities account snapshot.',
        502,
        'SCHWAB_ACCOUNT_EVIDENCE_INVALID',
      );
    }
    return mapSchwabAccountSnapshot(body);
  }

  async getPositions(credentials: SchwabExecutionCredentials): Promise<UsPositionSnapshot[]> {
    const response = await schwabRequest<Record<string, any>>(
      credentials,
      `/trader/v1/accounts/${encodeURIComponent(credentials.accountHash)}?fields=positions`,
    );
    const positions = response.body?.securitiesAccount?.positions;
    if (!Array.isArray(positions)) {
      throw new SchwabExecutionError(
        'Schwab did not return a positions array.',
        502,
        'SCHWAB_POSITION_EVIDENCE_INVALID',
      );
    }
    return positions.map(mapSchwabPositionSnapshot);
  }

  /**
   * Fetches fresh bid/ask decision evidence from the Schwab market-data API.
   *
   * Schwab reports the quote timestamp in epoch seconds. A stale or
   * future-dated quote is rejected instead of being used for sizing.
   */
  async getDecisionQuote(
    credentials: SchwabExecutionCredentials,
    symbol: string,
    feed: 'sip' | 'iex' = 'sip',
  ): Promise<UsBrokerDecisionQuote> {
    const normalized = normalizeSchwabSymbol(symbol);
    const query = new URLSearchParams({ symbols: normalized });
    const response = await schwabRequest<Record<string, any>>(
      credentials,
      `/marketdata/v1/quotes?${query.toString()}`,
    );
    const quotes = Array.isArray(response.body?.quotes) ? response.body.quotes : [];
    const quote = quotes.find((entry: any) => String(entry?.symbol || '').toUpperCase() === normalized);
    if (!quote) {
      throw new SchwabExecutionError(
        `PRICE_EVIDENCE_REQUIRED: ${normalized} has no Schwab decision quote.`,
        502,
        'SCHWAB_QUOTE_UNAVAILABLE',
      );
    }

    const bid = toNumberOrNull(quote.bid);
    const ask = toNumberOrNull(quote.ask);
    if (!bid || !ask || bid <= 0 || ask < bid) {
      throw new SchwabExecutionError(
        `PRICE_EVIDENCE_REQUIRED: ${normalized} has no valid bid/ask decision quote.`,
        502,
        'SCHWAB_QUOTE_UNAVAILABLE',
      );
    }

    const rawTime = quote.quoteTime ?? quote.quoteTimeInEpochSeconds ?? quote.lastTime;
    const numericTime = Number(rawTime);
    const timestampMs = Number.isFinite(numericTime)
      ? (numericTime < 1e12 ? numericTime * 1000 : numericTime)
      : Date.parse(String(rawTime || ''));
    if (!Number.isFinite(timestampMs)) {
      throw new SchwabExecutionError(
        `PRICE_EVIDENCE_REQUIRED: ${normalized} has no usable Schwab quote timestamp.`,
        502,
        'SCHWAB_QUOTE_UNAVAILABLE',
      );
    }

    const retrievedAt = Date.now();
    if (timestampMs > retrievedAt || retrievedAt - timestampMs > 120_000) {
      throw new SchwabExecutionError(
        `STALE_DECISION_QUOTE: ${normalized} has stale or future-dated Schwab quote evidence.`,
        503,
        'SCHWAB_QUOTE_STALE',
      );
    }

    return {
      symbol: normalized,
      bid,
      ask,
      timestamp: new Date(timestampMs).toISOString(),
      feed,
    };
  }

  /** Lists the open orders of the connected Schwab account. */
  async getOpenOrders(credentials: SchwabExecutionCredentials): Promise<UsBrokerOrder[]> {
    const response = await schwabRequest<Record<string, any>[]>(
      credentials,
      `/trader/v1/accounts/${encodeURIComponent(credentials.accountHash)}/orders?status=ACTIVE`,
    );
    const orders = Array.isArray(response.body) ? response.body : [];
    return orders.map(order => mapSchwabOrder(order));
  }

  async getLatestQuote(credentials: SchwabExecutionCredentials, symbol: string): Promise<number> {
    const normalized = normalizeSchwabSymbol(symbol);
    const query = new URLSearchParams({ symbols: normalized, fields: 'quote' });
    const response = await schwabRequest<Record<string, any>>(
      credentials,
      `/marketdata/v1/quotes?${query.toString()}`,
    );
    const quotes = Array.isArray(response.body?.quotes) ? response.body.quotes : [];
    const quote = quotes.find((entry: any) => String(entry?.symbol || '').toUpperCase() === normalized);
    if (!quote) {
      throw new SchwabExecutionError(
        `No reliable latest price available for ${normalized}.`,
        502,
        'SCHWAB_QUOTE_UNAVAILABLE',
      );
    }

    const bid = toNumberOrNull(quote.bid);
    const ask = toNumberOrNull(quote.ask);
    const last = toNumberOrNull(quote.lastPrice);
    const price = last && last > 0
      ? last
      : ask && ask > 0
        ? ask
        : bid && bid > 0
          ? bid
          : null;
    if (!price) {
      throw new SchwabExecutionError(
        `No reliable latest price available for ${normalized}.`,
        502,
        'SCHWAB_QUOTE_UNAVAILABLE',
      );
    }
    return price;
  }

  async submitOrder(
    credentials: SchwabExecutionCredentials,
    intent: UsBrokerOrderIntent,
  ): Promise<UsBrokerOrder> {
    const referencePrice = intent.quantity === undefined || intent.quantity === null
      ? await this.getLatestQuote(credentials, intent.symbol)
      : undefined;
    const payload = buildSchwabOrderPayload(intent, { referencePrice });

    const response = await schwabRequest<Record<string, any>>(
      credentials,
      `/trader/v1/accounts/${encodeURIComponent(credentials.accountHash)}/orders`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );

    const orderId = extractSchwabOrderId(response.headers.get('location'));
    if (!orderId) {
      throw new SchwabExecutionError(
        `SUBMISSION_UNKNOWN for ${payload.orderLegCollection[0].instrument.symbol}. Schwab accepted the request without returning an order id.`,
        503,
        'SCHWAB_SUBMISSION_UNKNOWN',
      );
    }

    if (intent.clientOrderId) {
      this.orderIdByClientId.set(String(intent.clientOrderId), orderId);
    }

    const raw: Record<string, any> = {
      ...(response.body || {}),
      orderId,
      orderType: payload.orderType,
      session: payload.session,
      duration: payload.duration,
      orderStrategyType: payload.orderStrategyType,
      price: payload.price,
      quantity: payload.orderLegCollection[0].quantity,
      filledQuantity: 0,
      remainingQuantity: payload.orderLegCollection[0].quantity,
      status: response.body?.status || 'AWAITING_PARENT_ORDER',
      enteredTime: response.body?.enteredTime || new Date().toISOString(),
      orderLegCollection: payload.orderLegCollection.map(leg => ({
        instruction: leg.instruction,
        quantity: leg.quantity,
        instrument: leg.instrument,
      })),
    };
    return mapSchwabOrder(raw);
  }

  async getOrderByClientId(
    credentials: SchwabExecutionCredentials,
    clientOrderId: string,
  ): Promise<UsBrokerOrder | null> {
    const clientId = String(clientOrderId || '').trim();
    if (!clientId) {
      throw new SchwabExecutionError('client_order_id is required to look up an order.', 422, 'SCHWAB_CLIENT_ORDER_ID_REQUIRED');
    }
    const orderId = this.orderIdByClientId.get(clientId);
    if (!orderId) {
      // Schwab's Trader API has no client order id, so an order cannot be
      // recovered by our own request id after a process restart. Fail closed
      // instead of pretending that no order exists.
      throw new SchwabExecutionError(
        'SCHWAB_CLIENT_ORDER_LOOKUP_UNSUPPORTED: Schwab does not expose client order ids. Reconcile this leg with its persisted broker_order_id.',
        501,
        'SCHWAB_CLIENT_ORDER_LOOKUP_UNSUPPORTED',
      );
    }
    return this.getOrderById(credentials, orderId);
  }

  async getOrderById(credentials: SchwabExecutionCredentials, orderId: string): Promise<UsBrokerOrder> {
    const id = String(orderId || '').trim();
    if (!id) {
      throw new SchwabExecutionError('order id is required to look up an order.', 422, 'SCHWAB_ORDER_ID_REQUIRED');
    }
    const response = await schwabRequest<Record<string, any>>(
      credentials,
      `/trader/v1/accounts/${encodeURIComponent(credentials.accountHash)}/orders/${encodeURIComponent(id)}`,
    );
    return mapSchwabOrder(response.body || {});
  }
}

export const schwabExecutionAdapter = new SchwabExecutionAdapter();

/**
 * Loads the user's Schwab credentials from the encrypted vault and refreshes
 * the 30-minute access token when it is expired or within two minutes of
 * expiry. The rotated token is persisted back into the vault.
 */
export async function getSchwabExecutionCredentials(userId: string): Promise<SchwabExecutionCredentials> {
  const refresh = await brokerTokenManager.ensureFreshToken(userId, 'SCHWAB');
  if (!refresh.success) {
    throw new SchwabExecutionError(
      refresh.error || 'Schwab token refresh failed. Reconnect your Schwab account.',
      403,
      'SCHWAB_TOKEN_REFRESH_FAILED',
    );
  }

  const account = await credentialVault.getAccount(userId, 'SCHWAB');
  if (!account || !account.is_active) {
    throw new SchwabExecutionError(
      'Connect an active Schwab account before enabling US execution.',
      403,
      'SCHWAB_ACCOUNT_REQUIRED',
    );
  }

  const decrypted = await credentialVault.decryptCredentials(account);
  const accessToken = decrypted.access_token;
  const accountHash = String(account.broker_metadata?.account_hash || '');
  if (!accessToken || !accountHash) {
    throw new SchwabExecutionError(
      'Schwab credentials are incomplete. Reconnect your account.',
      403,
      'SCHWAB_CREDENTIALS_INCOMPLETE',
    );
  }

  return {
    accessToken,
    refreshToken: decrypted.refresh_token,
    accountHash,
    isPaper: false,
    account,
  };
}
