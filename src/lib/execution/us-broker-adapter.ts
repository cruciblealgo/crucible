/**
 * src/lib/execution/us-broker-adapter.ts
 *
 * Broker-agnostic US execution contract.
 *
 * This module defines the vocabulary the US execution layer uses to talk to a
 * broker: account state, positions, quotes, order intents, and broker orders.
 * It deliberately contains no broker-specific HTTP calls. Broker behaviour is
 * provided by an implementation of `UsBrokerExecutionAdapter` (see
 * `src/lib/execution/adapters/alpaca-adapter.ts` and
 * `src/lib/execution/adapters/schwab-adapter.ts`).
 *
 * The transactional async rebalancer and API dispatch routes use this
 * contract so PAPER and LIVE orders share the same broker payload and
 * idempotency rules regardless of which broker is connected.
 */

import { alpacaExecutionAdapter } from './adapters/alpaca-adapter';
import { ibkrExecutionAdapter } from './adapters/ibkr-adapter';
import { publicExecutionAdapter } from './adapters/public-adapter';
import { schwabExecutionAdapter } from './adapters/schwab-adapter';
import { tradierExecutionAdapter } from './adapters/tradier-adapter';

/** US brokers that may back an execution adapter. */
export type UsBrokerId = 'ALPACA' | 'TRADIER' | 'SCHWAB' | 'IBKR' | 'PUBLIC';

/** US brokers that can actually execute an order today. */
export type UsExecutableBrokerId = 'ALPACA' | 'SCHWAB' | 'TRADIER' | 'IBKR' | 'PUBLIC';

/**
 * Minimal credential envelope every broker adapter can rely on. Broker
 * specific fields (account metadata, refresh tokens, ...) stay on the concrete
 * credential object owned by the broker client.
 */
export interface UsBrokerCredentials {
  readonly apiKey?: string;
  readonly apiSecret?: string;
  readonly oauthToken?: string;
  /** OAuth bearer token used by brokers such as Charles Schwab. */
  readonly accessToken?: string;
  /** Schwab's encrypted account hash. */
  readonly accountHash?: string;
  readonly isPaper: boolean;
}

export type UsOrderSide = 'BUY' | 'SELL';
export type UsBrokerOrderType = 'MARKET' | 'LIMIT' | 'UNKNOWN';
export type UsOrderTimeInForce = 'DAY' | 'GTC' | 'IOC' | 'FOK' | 'OPG' | 'GTX';

/** Broker order status after normalization. */
export type UsBrokerOrderStatus =
  | 'NEW'
  | 'PENDING'
  | 'ACCEPTED'
  | 'PARTIALLY_FILLED'
  | 'FILLED'
  | 'CANCELED'
  | 'EXPIRED'
  | 'REJECTED'
  | 'REPLACED'
  | 'SUSPENDED'
  | 'UNKNOWN';

/**
 * Broker-agnostic order intent. Exactly one of `quantity` or `notional` must
 * be supplied. `limitPrice` is required for `LIMIT` intents and ignored for
 * `MARKET` intents.
 */
export interface UsBrokerOrderIntent {
  readonly symbol: string;
  readonly side: UsOrderSide;
  readonly type: 'MARKET' | 'LIMIT';
  readonly timeInForce: UsOrderTimeInForce;
  readonly clientOrderId: string;
  readonly quantity?: number;
  readonly notional?: number;
  readonly limitPrice?: number;
}

/**
 * Normalized account snapshot.
 *
 * `buyingPower` is the broker reported spendable buying power. For cash
 * accounts brokers normally report the settled (non-marginable) value, so
 * callers that need T+1 settlement semantics can compare it with `cash`.
 */
export interface UsAccountSnapshot {
  readonly equity: number;
  readonly cash: number;
  readonly buyingPower: number;
  /**
   * Settled, non-marginable buying power. Cash accounts must fund buys from
   * this value; margin accounts fall back to `cash` when it is not reported.
   */
  readonly nonMarginableBuyingPower?: number;
  readonly daytradeCount: number;
  readonly patternDayTrader: boolean;
  readonly tradingBlocked: boolean;
  readonly multiplier: number;
  readonly accountType: string;
}

/** Normalized broker position. */
export interface UsPositionSnapshot {
  readonly symbol: string;
  readonly quantity: number;
  readonly marketValue: number;
  readonly averageEntryPrice: number | null;
  readonly side: 'long' | 'short';
}

/**
 * Broker bid/ask decision evidence used to size a rebalance plan.
 *
 * `timestamp` is the broker quote timestamp. Callers must reject stale or
 * future-dated quotes rather than substituting a fallback price.
 */
export interface UsBrokerDecisionQuote {
  readonly symbol: string;
  readonly bid: number;
  readonly ask: number;
  readonly timestamp: string;
  readonly feed: 'sip' | 'iex';
}

/**
 * Normalized broker order.
 *
 * `status`, `side` and `type` keep the broker's own token so existing paper
 * and live code keeps comparing the same values. The normalized, broker
 * agnostic values are exposed as `normalizedStatus`, `normalizedSide` and
 * `normalizedType`. `raw` preserves the untouched broker response.
 */
export interface UsBrokerOrder {
  readonly id: string;
  readonly clientOrderId: string;
  readonly symbol: string;
  readonly status: string;
  readonly normalizedStatus: UsBrokerOrderStatus;
  readonly side: string;
  readonly normalizedSide: UsOrderSide;
  readonly type: string;
  readonly normalizedType: UsBrokerOrderType;
  readonly quantity: number | null;
  readonly notionalAmount: number | null;
  readonly filledQuantity: number | null;
  readonly filledAveragePrice: number | null;
  readonly submittedAt: string | null;
  readonly updatedAt: string | null;
  readonly raw: Record<string, unknown>;
}

/**
 * The single contract every US broker integration must implement.
 *
 * Implementations must never simulate a broker order, never fabricate fills,
 * and must fail closed (throw) when the broker cannot confirm state.
 */
export interface UsBrokerExecutionAdapter<TCredentials = UsBrokerCredentials> {
  readonly broker: UsBrokerId;
  readonly supportsFractionalNotional: boolean;

  getAccountState(credentials: TCredentials): Promise<UsAccountSnapshot>;
  getPositions(credentials: TCredentials): Promise<UsPositionSnapshot[]>;
  getLatestQuote(credentials: TCredentials, symbol: string): Promise<number>;
  /** Live open orders of the connected account. */
  getOpenOrders(credentials: TCredentials): Promise<UsBrokerOrder[]>;
  /** Broker-specific bid/ask decision evidence for plan sizing. */
  getDecisionQuote(
    credentials: TCredentials,
    symbol: string,
    feed?: 'sip' | 'iex',
  ): Promise<UsBrokerDecisionQuote>;
  submitOrder(credentials: TCredentials, intent: UsBrokerOrderIntent): Promise<UsBrokerOrder>;
  getOrderByClientId(credentials: TCredentials, clientOrderId: string): Promise<UsBrokerOrder | null>;
  getOrderById(credentials: TCredentials, orderId: string): Promise<UsBrokerOrder>;
}

/** Raised when a broker has no approved execution adapter yet. */
export class UsBrokerAdapterNotImplementedError extends Error {
  readonly code = 'US_BROKER_ADAPTER_NOT_IMPLEMENTED';
  constructor(readonly broker: string) {
    super(
      `US_BROKER_ADAPTER_NOT_IMPLEMENTED: US execution for ${broker} is not implemented. No broker order was dispatched.`,
    );
    this.name = 'UsBrokerAdapterNotImplementedError';
  }
}

/** Raised when an unknown broker identifier is requested. */
export class UsBrokerAdapterUnknownError extends Error {
  readonly code = 'US_BROKER_ADAPTER_UNKNOWN';
  constructor(readonly broker: string) {
    super(
      `US_BROKER_ADAPTER_UNKNOWN: "${broker}" is not a supported US broker. No broker order was dispatched.`,
    );
    this.name = 'UsBrokerAdapterUnknownError';
  }
}

/**
 * Registry of approved US broker execution adapters.
 *
 * Only brokers with a reviewed adapter are resolvable. Everything else fails
 * closed with a clear error so no caller can silently dispatch an order
 * through an unimplemented integration.
 */
export function getUsBrokerAdapter(
  broker: UsBrokerId | string,
): UsBrokerExecutionAdapter<UsBrokerCredentials> {
  const normalized = String(broker || '').trim().toUpperCase();

  switch (normalized) {
    case 'ALPACA':
      return alpacaExecutionAdapter;
    case 'SCHWAB':
      return schwabExecutionAdapter;
    case 'TRADIER':
      return tradierExecutionAdapter;
    case 'IBKR':
      return ibkrExecutionAdapter;
    case 'PUBLIC':
      return publicExecutionAdapter;
    default:
      throw new UsBrokerAdapterUnknownError(String(broker || ''));
  }
}
