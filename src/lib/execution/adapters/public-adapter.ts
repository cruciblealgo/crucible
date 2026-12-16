/**
 * src/lib/execution/adapters/public-adapter.ts
 *
 * Public.com implementation of the broker-agnostic `UsBrokerExecutionAdapter`.
 *
 * Public.com API specifics:
 * - Self-serve BYOK Secret Key is exchanged for a 60-minute Bearer JWT via
 *   `POST https://api.public.com/userapiauthservice/personal/access-tokens`.
 * - Tokens are cached in memory per secret and refreshed proactively 5 minutes
 *   before expiry.
 * - Trading & market data endpoints live under
 *   `https://api.public.com/userapigateway/trading/...`.
 * - Public.com supports fractional notional equity orders (`supportsFractionalNotional = true`).
 */

import { createHash } from 'node:crypto';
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

export const PUBLIC_API_BASE = 'https://api.public.com';
const TOKEN_TTL_MINUTES = 60;
const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;

export interface PublicExecutionCredentials extends UsBrokerCredentials {
  readonly apiSecret?: string;
  readonly accessToken?: string;
  readonly oauthToken?: string;
  readonly accountId?: string;
  readonly isPaper: boolean;
  readonly account?: StoredBrokerAccount;
}

export class PublicExecutionError extends UsExecutionError {
  constructor(
    message: string,
    status = 400,
    public readonly code = 'PUBLIC_ERROR',
    public readonly details?: unknown,
  ) {
    super(message, status);
    this.name = 'PublicExecutionError';
  }
}

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

const tokenCache = new Map<string, CachedToken>();

export function clearPublicTokenCache(): void {
  tokenCache.clear();
}

function secretCacheKey(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

function toNumberOrNull(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeSymbol(value: string): string {
  const symbol = String(value || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)) {
    throw new PublicExecutionError(`Invalid US symbol for Public.com: ${value}`, 422, 'PUBLIC_INVALID_SYMBOL');
  }
  return symbol;
}

/**
 * Exchanges a Public.com BYOK Secret Key for a short-lived Bearer JWT,
 * caching the token in memory until 5 minutes before expiry.
 */
export async function getPublicAccessToken(credentials: PublicExecutionCredentials): Promise<string> {
  const secret = String(credentials.apiSecret || '').trim();
  const directToken = String(credentials.accessToken || credentials.oauthToken || '').trim();

  if (!secret) {
    if (directToken) return directToken;
    throw new PublicExecutionError(
      'Public.com API Secret Key is missing. Reconnect your Public.com account.',
      401,
      'PUBLIC_SECRET_MISSING',
    );
  }

  const key = secretCacheKey(secret);
  const cached = tokenCache.get(key);
  if (cached && cached.expiresAtMs - Date.now() > TOKEN_REFRESH_BUFFER_MS) {
    return cached.accessToken;
  }

  const response = await fetch(`${PUBLIC_API_BASE}/userapiauthservice/personal/access-tokens`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ validityInMinutes: TOKEN_TTL_MINUTES, secret }),
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  });

  const payload = await response.json().catch(() => ({} as Record<string, any>));
  if (!response.ok || !payload?.accessToken) {
    const msg =
      payload?.message ||
      payload?.error ||
      (response.status === 401 || response.status === 403
        ? 'Public.com Secret Key rejected. Generate a fresh API Secret Key in Public.com Account Settings.'
        : `Public.com token exchange failed (${response.status}).`);
    throw new PublicExecutionError(String(msg), response.status === 403 ? 401 : response.status || 401, 'PUBLIC_AUTH_FAILED', payload);
  }

  const accessToken = String(payload.accessToken);
  tokenCache.set(key, {
    accessToken,
    expiresAtMs: Date.now() + TOKEN_TTL_MINUTES * 60 * 1000,
  });
  return accessToken;
}

export async function publicRequest<T = any>(
  credentials: PublicExecutionCredentials,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const token = await getPublicAccessToken(credentials);
  const url = path.startsWith('http') ? path : `${PUBLIC_API_BASE}${path}`;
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

  const text = await response.text();
  let data: any = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!response.ok) {
    const msg = data?.message || data?.error || `Public.com API request failed (${response.status})`;
    throw new PublicExecutionError(String(msg), response.status, 'PUBLIC_API_ERROR', data);
  }

  return data as T;
}

function normalizePublicOrderStatus(statusRaw: string): UsBrokerOrderStatus {
  const s = statusRaw.trim().toUpperCase();
  if (s === 'NEW' || s === 'QUEUED') return 'NEW';
  if (s === 'PENDING' || s === 'PENDING_CANCEL' || s === 'PENDING_NEW') return 'PENDING';
  if (s === 'ACCEPTED' || s === 'OPEN') return 'ACCEPTED';
  if (s === 'PARTIALLY_FILLED') return 'PARTIALLY_FILLED';
  if (s === 'FILLED' || s === 'EXECUTED') return 'FILLED';
  if (s === 'CANCELLED' || s === 'CANCELED') return 'CANCELED';
  if (s === 'EXPIRED') return 'EXPIRED';
  if (s === 'REJECTED' || s === 'FAILED') return 'REJECTED';
  return 'UNKNOWN';
}

function mapPublicOrder(raw: Record<string, any>, fallbackClientOrderId?: string): UsBrokerOrder {
  const statusRaw = String(raw?.status || 'UNKNOWN');
  const sideRaw = String(raw?.orderSide || raw?.side || 'BUY').toUpperCase();
  const typeRaw = String(raw?.orderType || raw?.type || 'MARKET').toUpperCase();
  const id = String(raw?.orderId || raw?.id || '');
  const clientOrderId = String(raw?.clientOrderId || fallbackClientOrderId || id);
  const symbol = String(raw?.instrument?.symbol || raw?.symbol || '').trim().toUpperCase();

  return {
    id,
    clientOrderId,
    symbol,
    status: statusRaw.toLowerCase(),
    normalizedStatus: normalizePublicOrderStatus(statusRaw),
    side: sideRaw.toLowerCase(),
    normalizedSide: sideRaw === 'SELL' ? 'SELL' : 'BUY',
    type: typeRaw.toLowerCase(),
    normalizedType: (typeRaw === 'LIMIT' ? 'LIMIT' : typeRaw === 'MARKET' ? 'MARKET' : 'UNKNOWN') as UsBrokerOrderType,
    quantity: toNumberOrNull(raw?.quantity),
    notionalAmount: toNumberOrNull(raw?.amount ?? raw?.notionalAmount),
    filledQuantity: toNumberOrNull(raw?.filledQuantity),
    filledAveragePrice: toNumberOrNull(raw?.averagePrice ?? raw?.filledAveragePrice),
    submittedAt: raw?.createdAt ? String(raw.createdAt) : null,
    updatedAt: raw?.updatedAt ? String(raw.updatedAt) : null,
    raw: raw || {},
  };
}

export class PublicExecutionAdapter implements UsBrokerExecutionAdapter<PublicExecutionCredentials> {
  readonly broker = 'PUBLIC' as const;
  readonly supportsFractionalNotional = true;

  private readonly accountIds = new WeakMap<object, string>();

  async resolveAccountId(credentials: PublicExecutionCredentials): Promise<string> {
    const cached = this.accountIds.get(credentials);
    if (cached) return cached;

    const direct = String(
      credentials.accountId ||
      credentials.accountHash ||
      credentials.account?.broker_metadata?.account_number ||
      credentials.account?.account_id ||
      '',
    ).trim();

    if (direct && !direct.startsWith('PUBLIC_')) {
      this.accountIds.set(credentials, direct);
      return direct;
    }

    const res = await publicRequest<{ accounts?: Array<Record<string, any>> }>(
      credentials,
      '/userapigateway/trading/account',
    );
    const accounts = Array.isArray(res?.accounts) ? res.accounts : [];
    const primary = accounts[0];
    const resolved = String(primary?.accountId || '').trim();
    if (!resolved) {
      throw new PublicExecutionError(
        'Public.com did not return an active trading account ID.',
        403,
        'PUBLIC_ACCOUNT_MISSING',
      );
    }
    this.accountIds.set(credentials, resolved);
    return resolved;
  }

  async getPortfolio(credentials: PublicExecutionCredentials): Promise<Record<string, any>> {
    const accountId = await this.resolveAccountId(credentials);
    return publicRequest<Record<string, any>>(
      credentials,
      `/userapigateway/trading/${encodeURIComponent(accountId)}/portfolio/v2`,
    );
  }

  async getAccountState(credentials: PublicExecutionCredentials): Promise<UsAccountSnapshot> {
    const portfolio = await this.getPortfolio(credentials);
    const bp = portfolio?.buyingPower || {};
    const cash = toNumberOrNull(bp.cashOnlyBuyingPower ?? portfolio?.cash) ?? 0;
    const buyingPower = toNumberOrNull(bp.buyingPower ?? cash) ?? 0;
    const equityArray = Array.isArray(portfolio?.equity) ? portfolio.equity : [];
    const totalEquityFromRows = equityArray.reduce(
      (sum: number, item: Record<string, any>) => sum + (toNumberOrNull(item?.value) ?? 0),
      0,
    );
    const equity = toNumberOrNull(portfolio?.totalEquity ?? portfolio?.equityValue) ?? (totalEquityFromRows || buyingPower);

    return {
      equity,
      cash,
      buyingPower,
      nonMarginableBuyingPower: cash,
      daytradeCount: Number(portfolio?.dayTradeCount || 0),
      patternDayTrader: Boolean(portfolio?.patternDayTrader),
      tradingBlocked: Boolean(portfolio?.tradingBlocked),
      multiplier: String(portfolio?.accountType || '').toUpperCase() === 'CASH' ? 1 : 2,
      accountType: String(portfolio?.accountType || 'margin').toLowerCase(),
    };
  }

  async getPositions(credentials: PublicExecutionCredentials): Promise<UsPositionSnapshot[]> {
    const portfolio = await this.getPortfolio(credentials);
    const positions = Array.isArray(portfolio?.positions) ? portfolio.positions : [];
    return positions.map((pos: Record<string, any>): UsPositionSnapshot => {
      const quantity = toNumberOrNull(pos?.quantity) ?? 0;
      const marketValue = toNumberOrNull(pos?.currentValue ?? pos?.marketValue) ?? 0;
      const costBasis = toNumberOrNull(pos?.costBasis?.totalCost ?? pos?.costBasis);
      const avgEntry =
        toNumberOrNull(pos?.costBasis?.unitCost) ??
        (costBasis !== null && quantity !== 0 ? costBasis / quantity : null);

      return {
        symbol: String(pos?.instrument?.symbol || pos?.symbol || '').trim().toUpperCase(),
        quantity,
        marketValue,
        averageEntryPrice: avgEntry,
        side: quantity < 0 ? 'short' : 'long',
      };
    });
  }

  async getLatestQuote(credentials: PublicExecutionCredentials, symbol: string): Promise<number> {
    const decision = await this.getDecisionQuote(credentials, symbol);
    if (decision.bid > 0 && decision.ask > 0) {
      return Number(((decision.bid + decision.ask) / 2).toFixed(4));
    }
    return decision.ask || decision.bid;
  }

  async getDecisionQuote(
    credentials: PublicExecutionCredentials,
    symbol: string,
    _feed: 'sip' | 'iex' = 'sip',
  ): Promise<UsBrokerDecisionQuote> {
    const normalized = normalizeSymbol(symbol);
    const accountId = await this.resolveAccountId(credentials);
    const res = await publicRequest<{ quotes?: Array<Record<string, any>> }>(
      credentials,
      `/userapigateway/marketdata/${encodeURIComponent(accountId)}/quotes`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruments: [{ symbol: normalized, type: 'EQUITY' }] }),
      },
    );
    const quote = (Array.isArray(res?.quotes) ? res.quotes : []).find(
      (q) => String(q?.instrument?.symbol || q?.symbol || '').toUpperCase() === normalized,
    );
    const last = toNumberOrNull(quote?.last) ?? 0;
    const bid = toNumberOrNull(quote?.bid) ?? last;
    const ask = toNumberOrNull(quote?.ask) ?? last;

    if (bid <= 0 || ask <= 0) {
      throw new PublicExecutionError(`No valid bid/ask quote available for ${normalized} on Public.com.`, 502, 'PUBLIC_QUOTE_UNAVAILABLE');
    }

    return {
      symbol: normalized,
      bid,
      ask,
      timestamp: String(quote?.lastTimestamp || new Date().toISOString()),
      feed: 'sip',
    };
  }

  async getOpenOrders(credentials: PublicExecutionCredentials): Promise<UsBrokerOrder[]> {
    const portfolio = await this.getPortfolio(credentials);
    const orders = Array.isArray(portfolio?.orders) ? portfolio.orders : [];
    return orders
      .map((o: Record<string, any>) => mapPublicOrder(o))
      .filter((o: UsBrokerOrder) =>
        ['NEW', 'PENDING', 'ACCEPTED', 'PARTIALLY_FILLED'].includes(o.normalizedStatus),
      );
  }

  async submitOrder(
    credentials: PublicExecutionCredentials,
    intent: UsBrokerOrderIntent,
  ): Promise<UsBrokerOrder> {
    const symbol = normalizeSymbol(intent.symbol);
    const accountId = await this.resolveAccountId(credentials);
    const orderId = String(intent.clientOrderId || '').trim();
    if (!orderId) {
      throw new PublicExecutionError('clientOrderId is required for Public.com order submission.', 422, 'PUBLIC_ORDER_ID_REQUIRED');
    }

    const body: Record<string, unknown> = {
      orderId,
      instrument: { symbol, type: 'EQUITY' },
      orderSide: intent.side === 'SELL' ? 'SELL' : 'BUY',
      orderType: intent.type === 'LIMIT' ? 'LIMIT' : 'MARKET',
      expiration: {
        timeInForce: intent.timeInForce === 'GTC' ? 'GTC' : 'DAY',
      },
    };

    if (intent.quantity !== undefined) {
      body.quantity = String(intent.quantity);
    } else if (intent.notional !== undefined) {
      body.amount = String(Number(intent.notional).toFixed(2));
    } else {
      throw new PublicExecutionError('Either quantity or notional is required.', 422, 'PUBLIC_ORDER_SIZE_REQUIRED');
    }

    if (intent.type === 'LIMIT') {
      if (!intent.limitPrice || intent.limitPrice <= 0) {
        throw new PublicExecutionError('limitPrice is required for LIMIT orders.', 422, 'PUBLIC_LIMIT_PRICE_REQUIRED');
      }
      body.limitPrice = String(Number(intent.limitPrice).toFixed(2));
    }

    let placed: Record<string, any>;
    try {
      placed = await publicRequest<Record<string, any>>(
        credentials,
        `/userapigateway/trading/${encodeURIComponent(accountId)}/order`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
    } catch (err) {
      if (!isAmbiguousSubmissionError(err)) throw err;
      const existing = await this.getOrderByClientId(credentials, orderId);
      if (!existing) throw err;
      return existing;
    }

    const resolvedOrderId = String(placed?.orderId || orderId);
    try {
      return await this.getOrderById(credentials, resolvedOrderId);
    } catch {
      return mapPublicOrder({ ...placed, orderId: resolvedOrderId, instrument: { symbol } }, orderId);
    }
  }

  async getOrderById(credentials: PublicExecutionCredentials, orderId: string): Promise<UsBrokerOrder> {
    const accountId = await this.resolveAccountId(credentials);
    const raw = await publicRequest<Record<string, any>>(
      credentials,
      `/userapigateway/trading/${encodeURIComponent(accountId)}/order/${encodeURIComponent(orderId)}`,
    );
    return mapPublicOrder(raw, orderId);
  }

  async getOrderByClientId(
    credentials: PublicExecutionCredentials,
    clientOrderId: string,
  ): Promise<UsBrokerOrder | null> {
    try {
      return await this.getOrderById(credentials, clientOrderId);
    } catch (err: any) {
      if (err?.status === 404) return null;
      throw err;
    }
  }

  async cancelOrder(credentials: PublicExecutionCredentials, orderId: string): Promise<void> {
    const accountId = await this.resolveAccountId(credentials);
    await publicRequest<unknown>(
      credentials,
      `/userapigateway/trading/${encodeURIComponent(accountId)}/order/${encodeURIComponent(orderId)}`,
      { method: 'DELETE' },
    );
  }
}

export const publicExecutionAdapter = new PublicExecutionAdapter();
