/**
 * src/lib/execution/adapters/ibkr-adapter.ts
 *
 * Interactive Brokers (IBKR) Web API implementation of `UsBrokerExecutionAdapter`.
 *
 * IBKR Web API specifics:
 * - Uses OAuth 2.0 Bearer tokens (`private_key_jwt` flow) against `https://api.ibkr.com/v1/api`.
 * - Equities/ETFs are addressed by numeric `conid` (Contract ID) resolved via
 *   `/iserver/secdef/search` and cached in-process.
 * - Supports fractional US equity shares (`supportsFractionalNotional = true`).
 * - `/iserver/account/{accountId}/orders` may return a confirmation prompt
 *   `[{ id, message }]` which must be confirmed via `/iserver/reply/{id}`.
 */

import type { StoredBrokerAccount } from '@/lib/credential-vault';
import { isAmbiguousSubmissionError } from '@/lib/execution-idempotency';
import { UsExecutionError } from '../us-execution-error';
import type {
  UsAccountSnapshot,
  UsBrokerCredentials,
  UsBrokerDecisionQuote,
  UsBrokerExecutionAdapter,
  UsBrokerOrder,
  UsBrokerOrderIntent,
  UsBrokerOrderStatus,
  UsBrokerOrderType,
  UsPositionSnapshot,
} from '../us-broker-adapter';

export const IBKR_WEB_API_BASE = 'https://api.ibkr.com/v1/api';

export interface IbkrExecutionCredentials extends UsBrokerCredentials {
  readonly accessToken: string;
  readonly accountId: string;
  readonly isPaper: boolean;
  readonly account?: StoredBrokerAccount;
}

export class IbkrExecutionError extends UsExecutionError {
  constructor(
    message: string,
    status = 400,
    public readonly code = 'IBKR_ERROR',
    public readonly details?: unknown,
  ) {
    super(message, status);
    this.name = 'IbkrExecutionError';
  }
}

const conidCache = new Map<string, number>();

export function clearIbkrConidCache(): void {
  conidCache.clear();
}

function normalizeSymbol(value: string): string {
  const symbol = value.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)) {
    throw new IbkrExecutionError(`Invalid US symbol for IBKR: ${value}`, 422, 'IBKR_INVALID_SYMBOL');
  }
  return symbol;
}

function resolveIbkrToken(credentials: UsBrokerCredentials): string {
  const token = (credentials as IbkrExecutionCredentials).accessToken || credentials.oauthToken;
  if (!token) {
    throw new IbkrExecutionError('IBKR OAuth access token is missing. Reconnect your IBKR account.', 401, 'IBKR_TOKEN_MISSING');
  }
  return token;
}

function resolveIbkrAccountId(credentials: UsBrokerCredentials): string {
  const typed = credentials as IbkrExecutionCredentials;
  const accountId = typed.accountId
    || String(typed.account?.broker_metadata?.account_id || typed.account?.account_id || '').trim();
  if (!accountId) {
    throw new IbkrExecutionError('IBKR account ID is missing. Reconnect your IBKR account.', 403, 'IBKR_ACCOUNT_MISSING');
  }
  return accountId;
}

export async function ibkrRequest<T = any>(
  credentials: UsBrokerCredentials,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const token = resolveIbkrToken(credentials);
  const url = path.startsWith('http') ? path : `${IBKR_WEB_API_BASE}${path}`;
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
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
    const detail = String(body?.error || body?.message || `HTTP ${response.status}`).trim();
    const code = response.status === 401
      ? 'IBKR_TOKEN_EXPIRED'
      : response.status === 403
        ? 'IBKR_FORBIDDEN'
        : response.status === 429
          ? 'IBKR_RATE_LIMITED'
          : 'IBKR_REQUEST_FAILED';
    throw new IbkrExecutionError(`IBKR request failed (${path}): ${detail}`, response.status, code, body);
  }

  return body as T;
}

export function normalizeIbkrOrderStatus(rawStatus: unknown): UsBrokerOrderStatus {
  const s = String(rawStatus || '').trim().toUpperCase();
  if (s === 'FILLED') return 'FILLED';
  if (s === 'PARTIALLYFILLED' || s === 'PARTIAL') return 'PARTIALLY_FILLED';
  if (s === 'SUBMITTED' || s === 'PRESUBMITTED') return 'ACCEPTED';
  if (s === 'PENDINGSUBMIT' || s === 'PENDINGCANCEL') return 'PENDING';
  if (s === 'CANCELLED' || s === 'CANCELED') return 'CANCELED';
  if (s === 'INACTIVE' || s === 'REJECTED') return 'REJECTED';
  return 'UNKNOWN';
}

export function mapIbkrOrder(raw: Record<string, any>): UsBrokerOrder {
  const sideRaw = String(raw.side || raw.orderSide || 'BUY').toUpperCase();
  const normalizedSide = sideRaw === 'SELL' ? 'SELL' : 'BUY';
  const typeRaw = String(raw.orderType || raw.origOrderType || 'MKT').toUpperCase();
  const normalizedType: UsBrokerOrderType = typeRaw === 'LMT' || typeRaw === 'LIMIT'
    ? 'LIMIT'
    : typeRaw === 'MKT' || typeRaw === 'MARKET'
      ? 'MARKET'
      : 'UNKNOWN';

  const statusRaw = String(raw.order_status || raw.status || 'Submitted');
  const filledQty = raw.filledQuantity !== undefined
    ? Number(raw.filledQuantity)
    : raw.cumFill !== undefined
      ? Number(raw.cumFill)
      : null;
  const qty = raw.totalSize !== undefined
    ? Number(raw.totalSize)
    : raw.quantity !== undefined
      ? Number(raw.quantity)
      : null;
  const avgPrice = raw.avgPrice !== undefined && Number(raw.avgPrice) > 0
    ? Number(raw.avgPrice)
    : null;

  return {
    id: String(raw.orderId || raw.order_id || raw.id || ''),
    clientOrderId: String(raw.order_ref || raw.cOID || raw.clientOrderId || ''),
    symbol: String(raw.ticker || raw.symbol || '').toUpperCase(),
    status: statusRaw,
    normalizedStatus: normalizeIbkrOrderStatus(statusRaw),
    side: sideRaw,
    normalizedSide,
    type: typeRaw,
    normalizedType,
    quantity: Number.isFinite(qty) ? qty : null,
    notionalAmount: raw.cashQty !== undefined && Number.isFinite(Number(raw.cashQty)) ? Number(raw.cashQty) : null,
    filledQuantity: filledQty !== null && Number.isFinite(filledQty) ? filledQty : null,
    filledAveragePrice: avgPrice,
    submittedAt: raw.lastExecutionTime ? String(raw.lastExecutionTime) : null,
    updatedAt: raw.lastExecutionTime ? String(raw.lastExecutionTime) : null,
    raw,
  };
}

export function buildIbkrOrderPayload(
  accountId: string,
  conid: number,
  intent: UsBrokerOrderIntent,
): Record<string, unknown> {
  const isLimit = intent.type === 'LIMIT';
  if (isLimit && (!Number.isFinite(intent.limitPrice) || Number(intent.limitPrice) <= 0)) {
    throw new IbkrExecutionError(`IBKR LIMIT order for ${intent.symbol} requires a positive limitPrice.`, 422, 'IBKR_LIMIT_PRICE_REQUIRED');
  }

  const order: Record<string, unknown> = {
    acctId: accountId,
    conid,
    cOID: intent.clientOrderId,
    orderType: isLimit ? 'LMT' : 'MKT',
    side: intent.side,
    tif: intent.timeInForce,
  };

  if (isLimit) {
    order.price = Number(Number(intent.limitPrice).toFixed(2));
  }

  if (intent.quantity !== undefined && Number(intent.quantity) > 0) {
    order.quantity = Number(intent.quantity);
  } else if (intent.notional !== undefined && Number(intent.notional) > 0) {
    if (isLimit) {
      // IBKR LMT orders require explicit share quantity rather than cashQty.
      const qty = Number((Number(intent.notional) / Number(intent.limitPrice)).toFixed(4));
      if (!(qty > 0)) {
        throw new IbkrExecutionError(`Computed IBKR share quantity for ${intent.symbol} is not positive.`, 422, 'IBKR_INVALID_QUANTITY');
      }
      order.quantity = qty;
    } else {
      order.cashQty = Number(Number(intent.notional).toFixed(2));
    }
  } else {
    throw new IbkrExecutionError(`IBKR order for ${intent.symbol} requires quantity or notional.`, 422, 'IBKR_ORDER_SIZE_REQUIRED');
  }

  return order;
}

export class IbkrExecutionAdapter implements UsBrokerExecutionAdapter<UsBrokerCredentials> {
  readonly broker = 'IBKR' as const;
  readonly supportsFractionalNotional = true;

  async resolveConid(credentials: UsBrokerCredentials, symbol: string): Promise<number> {
    const normalized = normalizeSymbol(symbol);
    const cached = conidCache.get(normalized);
    if (cached) return cached;

    const results = await ibkrRequest<Array<Record<string, any>>>(
      credentials,
      `/iserver/secdef/search?symbol=${encodeURIComponent(normalized)}&secType=STK`,
    );

    const list = Array.isArray(results) ? results : [];
    const exact = list.find(
      item => String(item.symbol || '').toUpperCase() === normalized && Number(item.conid) > 0,
    ) || list.find(item => Number(item.conid) > 0);

    const conid = Number(exact?.conid || 0);
    if (!(conid > 0)) {
      throw new IbkrExecutionError(`Unable to resolve IBKR conid for symbol ${normalized}.`, 404, 'IBKR_CONID_NOT_FOUND');
    }

    conidCache.set(normalized, conid);
    return conid;
  }

  async getAccountState(credentials: UsBrokerCredentials): Promise<UsAccountSnapshot> {
    const accountId = resolveIbkrAccountId(credentials);
    const summary = await ibkrRequest<Record<string, any>>(
      credentials,
      `/portfolio/${encodeURIComponent(accountId)}/summary`,
    );

    const equity = Number(summary?.netliquidation?.amount ?? 0);
    const cash = Number(summary?.totalcashvalue?.amount ?? 0);
    const buyingPower = Number(summary?.buyingpower?.amount ?? cash);
    const settledCash = summary?.settledcash?.amount !== undefined ? Number(summary.settledcash.amount) : cash;
    const rawType = String(summary?.accounttype?.value || 'MARGIN').toUpperCase();
    const isCash = rawType.includes('CASH');

    return {
      equity,
      cash,
      buyingPower,
      nonMarginableBuyingPower: settledCash,
      daytradeCount: Number(summary?.daytradesremaining?.amount === 0 ? 3 : 0),
      patternDayTrader: false,
      tradingBlocked: false,
      multiplier: isCash ? 1 : 2,
      accountType: isCash ? 'cash' : 'margin',
    };
  }

  async getPositions(credentials: UsBrokerCredentials): Promise<UsPositionSnapshot[]> {
    const accountId = resolveIbkrAccountId(credentials);
    const rows = await ibkrRequest<Array<Record<string, any>>>(
      credentials,
      `/portfolio/${encodeURIComponent(accountId)}/positions/0`,
    );
    if (!Array.isArray(rows)) return [];

    return rows
      .filter(row => Number(row.position || 0) !== 0)
      .map(row => {
        const qty = Number(row.position || 0);
        return {
          symbol: String(row.contractDesc || row.ticker || '').toUpperCase(),
          quantity: Math.abs(qty),
          marketValue: Number(row.mktValue || 0),
          averageEntryPrice: row.avgCost !== undefined ? Number(row.avgCost) : null,
          side: qty < 0 ? 'short' : 'long',
        };
      });
  }

  async getDecisionQuote(
    credentials: UsBrokerCredentials,
    symbol: string,
  ): Promise<UsBrokerDecisionQuote> {
    const normalized = normalizeSymbol(symbol);
    const conid = await this.resolveConid(credentials, normalized);
    const snapshots = await ibkrRequest<Array<Record<string, any>>>(
      credentials,
      `/iserver/marketdata/snapshot?conids=${conid}&fields=84,86,31`,
    );
    const row = Array.isArray(snapshots) ? snapshots[0] : null;
    const bid = Number(row?.['84'] || row?.['31'] || 0);
    const ask = Number(row?.['86'] || row?.['31'] || 0);
    if (!(bid > 0) || !(ask > 0)) {
      throw new IbkrExecutionError(`No reliable IBKR bid/ask quote available for ${normalized}.`, 502, 'IBKR_QUOTE_UNAVAILABLE');
    }
    return {
      symbol: normalized,
      bid,
      ask,
      timestamp: row?._updated ? new Date(Number(row._updated)).toISOString() : new Date().toISOString(),
      feed: 'sip',
    };
  }

  async getLatestQuote(credentials: UsBrokerCredentials, symbol: string): Promise<number> {
    const quote = await this.getDecisionQuote(credentials, symbol);
    return Number(((quote.bid + quote.ask) / 2).toFixed(4));
  }

  async getOpenOrders(credentials: UsBrokerCredentials): Promise<UsBrokerOrder[]> {
    const accountId = resolveIbkrAccountId(credentials);
    const data = await ibkrRequest<{ orders?: Array<Record<string, any>> }>(
      credentials,
      '/iserver/account/orders',
    );
    const orders = Array.isArray(data?.orders) ? data.orders : [];
    return orders
      .filter(o => !o.acct || String(o.acct) === accountId)
      .filter(o => {
        const status = normalizeIbkrOrderStatus(o.status);
        return status !== 'FILLED' && status !== 'CANCELED' && status !== 'REJECTED' && status !== 'EXPIRED';
      })
      .map(mapIbkrOrder);
  }

  async submitOrder(credentials: UsBrokerCredentials, intent: UsBrokerOrderIntent): Promise<UsBrokerOrder> {
    const accountId = resolveIbkrAccountId(credentials);
    const symbol = normalizeSymbol(intent.symbol);
    const conid = await this.resolveConid(credentials, symbol);
    const payload = buildIbkrOrderPayload(accountId, conid, { ...intent, symbol });

    try {
      let response = await ibkrRequest<Array<Record<string, any>>>(
        credentials,
        `/iserver/account/${encodeURIComponent(accountId)}/orders`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orders: [payload] }),
        },
      );

      // IBKR returns interactive confirmation prompts [{ id, message }] up to 2 hops
      let hops = 0;
      while (Array.isArray(response) && response[0]?.id && !response[0]?.order_id && hops < 3) {
        hops += 1;
        response = await ibkrRequest<Array<Record<string, any>>>(
          credentials,
          `/iserver/reply/${encodeURIComponent(String(response[0].id))}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ confirmed: true }),
          },
        );
      }

      const first = Array.isArray(response) ? response[0] : response;
      if (!first || (!first.order_id && !first.orderId && !first.id)) {
        throw new IbkrExecutionError(`SUBMISSION_UNKNOWN for ${symbol}: IBKR did not return an order id.`, 503, 'SUBMISSION_UNKNOWN');
      }

      return mapIbkrOrder({
        ...first,
        ticker: symbol,
        side: intent.side,
        orderType: payload.orderType,
        cOID: intent.clientOrderId,
      });
    } catch (error) {
      if (!isAmbiguousSubmissionError(error)) throw error;
      const existing = await this.getOrderByClientId(credentials, intent.clientOrderId).catch(() => null);
      if (existing) return existing;
      throw new IbkrExecutionError(
        `SUBMISSION_UNKNOWN for ${symbol}. IBKR order status could not be verified.`,
        503,
        'SUBMISSION_UNKNOWN',
      );
    }
  }

  async getOrderByClientId(credentials: UsBrokerCredentials, clientOrderId: string): Promise<UsBrokerOrder | null> {
    const data = await ibkrRequest<{ orders?: Array<Record<string, any>> }>(
      credentials,
      '/iserver/account/orders',
    );
    const orders = Array.isArray(data?.orders) ? data.orders : [];
    const match = orders.find(o => String(o.order_ref || o.cOID || '') === clientOrderId);
    return match ? mapIbkrOrder(match) : null;
  }

  async getOrderById(credentials: UsBrokerCredentials, orderId: string): Promise<UsBrokerOrder> {
    const data = await ibkrRequest<Record<string, any>>(
      credentials,
      `/iserver/account/order/status/${encodeURIComponent(orderId)}`,
    );
    return mapIbkrOrder(data);
  }
}

export const ibkrExecutionAdapter = new IbkrExecutionAdapter();
