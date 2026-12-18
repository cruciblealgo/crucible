import { createStableOrderIntentId, findOrderByClientId, isAmbiguousSubmissionError } from '@/lib/execution-idempotency';
import { createServiceClient } from '@/lib/supabase/service';
import {
  alpacaRequest,
  AlpacaExecutionError,
  requireUsAutomation,
  UsExecutionCredentials,
} from '@/lib/us-execution-client';
import {
  AlpacaExecutionAdapter,
  buildAlpacaOrderPayloadForIntent,
} from '@/lib/execution/adapters/alpaca-adapter';
import type { UsBrokerOrderIntent } from '@/lib/execution/us-broker-adapter';

export interface UsRebalanceOrder {
  symbol: string;
  side: 'BUY' | 'SELL';
  targetVal: number;
  currentVal: number;
  diffVal: number;
}

interface AlpacaOrder {
  id: string;
  client_order_id: string;
  symbol: string;
  status: string;
  side: string;
  qty?: string | null;
  notional?: string | null;
  filled_qty?: string | null;
  filled_avg_price?: string | null;
  created_at?: string;
  updated_at?: string;
}

interface UsAccount {
  equity: string;
  buying_power: string;
  daytrade_count: number;
  pattern_day_trader: boolean;
  trading_blocked: boolean;
  multiplier?: string;
}

interface UsPosition {
  symbol: string;
  qty: string;
  market_value?: string;
}

export interface ExecutedUsOrder extends AlpacaOrder {
  requestedNotional: number;
  submittedQty?: number;
}

export interface UsRebalanceResult {
  status: 'SUBMITTED' | 'PARTIAL' | 'REJECTED';
  orders: ExecutedUsOrder[];
  totalSubmittedNotional: number;
  sellFirst: boolean;
  isPaper: boolean;
}

export interface UsRebalanceDependencies {
  getCredentials?: typeof requireUsAutomation;
  insertAudit?: (row: Record<string, unknown>) => Promise<{ error: { message: string } | null } | void>;
}

const SELL_FILL_TIMEOUT_MS = 30_000;
const SELL_POLL_INTERVAL_MS = 1_000;
const MIN_ORDER_NOTIONAL_CENTS = 100;

interface PreparedUsOrder {
  order: UsRebalanceOrder;
  clientOrderId: string;
}

interface SellSettlement {
  order: ExecutedUsOrder;
  filled: boolean;
  error?: string;
}

function normalizeSymbol(value: string): string {
  const symbol = value.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)) throw new AlpacaExecutionError(`Invalid US symbol: ${value}`);
  return symbol;
}

async function lastPrice(credentials: UsExecutionCredentials, symbol: string): Promise<number> {
  const data = await alpacaRequest<{ bar?: { c?: number } }>(
    credentials,
    `/v2/stocks/${encodeURIComponent(symbol)}/bars/latest?feed=iex`,
  ).catch(() => ({ bar: undefined }));
  const price = Number(data.bar?.c || 0);
  if (!(price > 0)) throw new AlpacaExecutionError(`No reliable latest price available for ${symbol}.`, 502);
  return price;
}

async function submitOrder(
  credentials: UsExecutionCredentials,
  input: UsRebalanceOrder,
  clientOrderId: string,
): Promise<ExecutedUsOrder> {
  const symbol = normalizeSymbol(input.symbol);
  const amount = Math.abs(input.diffVal);
  if (amount < 1) throw new AlpacaExecutionError(`Rebalance amount for ${symbol} is below Alpaca's $1 minimum.`);

  let livePrice: number | undefined;
  let limitPrice: number | undefined;
  if (!credentials.isPaper) {
    livePrice = await lastPrice(credentials, symbol);
    limitPrice = Number((livePrice * (input.side === 'BUY' ? 1.005 : 0.995)).toFixed(2));
  }

  // Alpaca does not accept `type: limit` together with fractional `notional`.
  // The shared adapter encodes the conservative rule: limit orders carry a
  // positive whole-share `qty`, while market fractional orders carry
  // `notional` without `limit_price`.
  const orderIntent: UsBrokerOrderIntent = input.side === 'SELL' && input.currentVal <= 0
    ? {
        symbol,
        side: 'SELL',
        type: limitPrice === undefined ? 'MARKET' : 'LIMIT',
        timeInForce: 'DAY',
        clientOrderId,
        quantity: Math.floor(amount / (livePrice ?? await lastPrice(credentials, symbol))),
        limitPrice,
      }
    : {
        symbol,
        side: input.side,
        type: limitPrice === undefined ? 'MARKET' : 'LIMIT',
        timeInForce: 'DAY',
        clientOrderId,
        notional: Number(amount.toFixed(2)),
        limitPrice,
      };
  const payload = buildAlpacaOrderPayloadForIntent(orderIntent);

  try {
    const adapter = new AlpacaExecutionAdapter();
    const order = await adapter.submitOrder<AlpacaOrder>(credentials, orderIntent);
    return { ...order, requestedNotional: amount, submittedQty: payload.qty as number | undefined };
  } catch (error) {
    if (!isAmbiguousSubmissionError(error)) throw error;
    let reconciled: AlpacaOrder | null = null;
    try {
      reconciled = findOrderByClientId(
        await alpacaRequest<unknown>(credentials, `/v2/orders:by_client_order_id?client_order_id=${encodeURIComponent(clientOrderId)}`),
        clientOrderId,
      ) as AlpacaOrder | null;
    } catch {
      throw new AlpacaExecutionError(`SUBMISSION_UNKNOWN for ${symbol}. Broker order status could not be verified. Retry the same rebalance before submitting.`, 503);
    }
    if (!reconciled) {
      throw new AlpacaExecutionError(`SUBMISSION_UNKNOWN for ${symbol}. No broker order was confirmed. Retry the same rebalance to reconcile; do not place a new order.`, 503);
    }
    return { ...reconciled, requestedNotional: amount, submittedQty: payload.qty as number | undefined };
  }
}

function prepareOrders(portfolioId: string, orders: UsRebalanceOrder[]): PreparedUsOrder[] {
  return orders.map(order => ({
    order,
    clientOrderId: createStableOrderIntentId(
      'rebalance-leg',
      JSON.stringify({
        portfolioId,
        symbol: order.symbol,
        side: order.side,
        notional: Math.abs(order.diffVal),
      }),
    ),
  }));
}

async function findExistingOrder(
  credentials: UsExecutionCredentials,
  clientOrderId: string,
  symbol: string,
): Promise<ExecutedUsOrder | null> {
  try {
    return findOrderByClientId(
      await alpacaRequest<unknown>(credentials, `/v2/orders:by_client_order_id?client_order_id=${encodeURIComponent(clientOrderId)}`),
      clientOrderId,
    ) as ExecutedUsOrder | null;
  } catch (error) {
    const status = typeof error === 'object' && error !== null && 'status' in error ? Number(error.status) : 500;
    if (status !== 404) {
      throw new AlpacaExecutionError(`Order status for ${symbol} could not be verified. Retry the same rebalance before submitting.`, 503);
    }
    return null;
  }
}

async function writeAudit(
  insertAudit: NonNullable<UsRebalanceDependencies['insertAudit']>,
  row: Record<string, unknown>,
): Promise<void> {
  const result = await insertAudit(row);
  const auditError = result && typeof result === 'object' && 'error' in result
    ? (result as { error: { message: string } | null }).error
    : null;
  if (auditError) throw new Error(auditError.message);
}

async function waitForSellFill(
  credentials: UsExecutionCredentials,
  submitted: ExecutedUsOrder,
): Promise<SellSettlement> {
  const deadline = Date.now() + SELL_FILL_TIMEOUT_MS;
  let latest = submitted;
  let lastPollingError = '';

  while (Date.now() < deadline) {
    try {
      const requestTimeoutMs = Math.max(1, deadline - Date.now());
      const polled = await alpacaRequest<AlpacaOrder>(
        credentials,
        `/v2/orders/${encodeURIComponent(submitted.id)}`,
        { signal: AbortSignal.timeout(requestTimeoutMs) },
      );
      latest = {
        ...latest,
        ...polled,
        requestedNotional: submitted.requestedNotional,
        submittedQty: submitted.submittedQty,
      };
    } catch (error) {
      lastPollingError = error instanceof Error ? error.message : String(error);
    }

    const status = String(latest.status || '').toLowerCase();
    if (status === 'filled') return { order: latest, filled: true };
    if (status === 'canceled' || status === 'rejected' || status === 'expired') {
      return {
        order: latest,
        filled: false,
        error: `Sell order ${submitted.id} reached terminal status ${status}.`,
      };
    }

    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    await new Promise(resolve => setTimeout(resolve, Math.min(SELL_POLL_INTERVAL_MS, remaining)));
  }

  return {
    order: latest,
    filled: false,
    error: `Sell order ${submitted.id} did not fill within ${SELL_FILL_TIMEOUT_MS / 1_000}s.${lastPollingError ? ` Last polling error: ${lastPollingError}` : ''}`,
  };
}

function scaleBuyOrders(
  orders: UsRebalanceOrder[],
  buyingPower: number,
): { orders: UsRebalanceOrder[]; scaled: boolean } | null {
  const requestedCents = orders.map(order => Math.max(0, Math.round(Math.abs(order.diffVal) * 100)));
  const totalCents = requestedCents.reduce((sum, cents) => sum + cents, 0);
  const availableCents = Number.isFinite(buyingPower) ? Math.max(0, Math.floor(buyingPower * 100)) : 0;

  if (totalCents <= availableCents) return { orders, scaled: false };
  if (availableCents <= 0 || totalCents <= 0) return null;

  const scaledCents = requestedCents.map(cents => Math.floor((cents * availableCents) / totalCents));
  if (scaledCents.some(cents => cents < MIN_ORDER_NOTIONAL_CENTS)) return null;

  return {
    orders: orders.map((order, index) => ({
      ...order,
      diffVal: order.diffVal < 0 ? -(scaledCents[index] / 100) : scaledCents[index] / 100,
    })),
    scaled: true,
  };
}

function buildResult(
  status: UsRebalanceResult['status'],
  orders: ExecutedUsOrder[],
  isPaper: boolean,
): UsRebalanceResult {
  return {
    status,
    orders,
    totalSubmittedNotional: orders.reduce((sum, order) => sum + order.requestedNotional, 0),
    sellFirst: true,
    isPaper,
  };
}

/**
 * Executes an explicitly enabled US rebalance through a sell-first outbox.
 * Dependent buys are submitted only after every sell is confirmed filled and
 * fresh buying power has been checked. Broker submissions are never reported
 * as fills optimistically.
 */
export async function executeUsRebalanceOrders(params: {
  userId: string;
  portfolioId: string;
  broker: 'ALPACA';
  orders: UsRebalanceOrder[];
  dependencies?: UsRebalanceDependencies;
}): Promise<UsRebalanceResult> {
  if (params.broker !== 'ALPACA') throw new AlpacaExecutionError('Only Alpaca US execution is supported.');
  if (!params.orders.length) throw new AlpacaExecutionError('No rebalance orders were provided.');
  if (params.orders.some(order => order.side !== 'BUY' && order.side !== 'SELL')) {
    throw new AlpacaExecutionError('Rebalance order side must be BUY or SELL.');
  }

  const credentials = await (params.dependencies?.getCredentials || requireUsAutomation)(params.userId);
  const insertAudit = params.dependencies?.insertAudit || (async (row: Record<string, unknown>) => {
    return createServiceClient().from('us_execution_orders').insert(row);
  });
  const sells = params.orders.filter(order => order.side === 'SELL');
  const buys = params.orders.filter(order => order.side === 'BUY');
  const preparedSells = prepareOrders(params.portfolioId, sells);
  const preparedBuys = prepareOrders(params.portfolioId, buys);

  const [account, positions] = await Promise.all([
    alpacaRequest<UsAccount>(credentials, '/v2/account'),
    alpacaRequest<UsPosition[]>(credentials, '/v2/positions'),
  ]);
  const positionBySymbol = new Map(positions.map(position => [position.symbol.toUpperCase(), position]));

  if (account.trading_blocked) throw new AlpacaExecutionError('Alpaca account is blocked from trading.', 403);
  if (Number(account.multiplier || '1') > 1 && Number(account.equity) < 25000 && account.daytrade_count >= 3) {
    throw new AlpacaExecutionError('PDT protection blocked this rebalance: day-trade limit reached for this account.', 403);
  }

  // Reconcile prior sell intents before validating new sells. A previously
  // submitted sell may already have changed the broker position, so replaying
  // that intent must not fail the stale original position-value check.
  const sellCandidates: Array<{ prepared: PreparedUsOrder; submitted: ExecutedUsOrder | null }> = [];
  for (const prepared of preparedSells) {
    const existing = await findExistingOrder(credentials, prepared.clientOrderId, prepared.order.symbol);
    sellCandidates.push({
      prepared,
      submitted: existing
        ? { ...existing, requestedNotional: Math.abs(prepared.order.diffVal) }
        : null,
    });
  }

  // Validate every new sell before submitting any leg so a malformed rebalance
  // cannot leave an avoidable one-sided execution behind.
  for (const candidate of sellCandidates) {
    if (candidate.submitted) continue;
    const { order } = candidate.prepared;
    const position = positionBySymbol.get(normalizeSymbol(order.symbol));
    if (!position || !(Number(position.qty) > 0)) {
      throw new AlpacaExecutionError(`Cannot sell ${order.symbol}: no long broker position was confirmed.`, 422);
    }
    if (order.currentVal > 0 && position.market_value != null && Math.abs(order.diffVal) > Math.abs(Number(position.market_value)) + 0.01) {
      throw new AlpacaExecutionError(`Sell amount for ${order.symbol} exceeds its confirmed broker position.`, 422);
    }
  }

  // Stage 1: submit every sell before any dependent buy.
  const submittedSells: ExecutedUsOrder[] = [];
  let sellSubmissionFailed = false;
  for (const candidate of sellCandidates) {
    const prepared = candidate.prepared;
    if (candidate.submitted) {
      submittedSells.push(candidate.submitted);
      continue;
    }

    let submitted: ExecutedUsOrder;
    try {
      submitted = await submitOrder(credentials, prepared.order, prepared.clientOrderId);
    } catch (error) {
      const submissionUnknown = isAmbiguousSubmissionError(error) || (error instanceof Error && error.message.startsWith('SUBMISSION_UNKNOWN'));
      await insertAudit({
        user_id: params.userId,
        portfolio_id: params.portfolioId,
        client_order_id: prepared.clientOrderId,
        symbol: prepared.order.symbol,
        side: prepared.order.side,
        status: submissionUnknown ? 'SUBMISSION_UNKNOWN' : 'REJECTED',
        requested_notional: Math.abs(prepared.order.diffVal),
        error_message: error instanceof Error ? error.message : String(error),
        is_paper: credentials.isPaper,
      });
      if (submissionUnknown) throw error;
      sellSubmissionFailed = true;
      continue;
    }

    try {
      await writeAudit(insertAudit, {
        user_id: params.userId,
        portfolio_id: params.portfolioId,
        alpaca_order_id: submitted.id,
        client_order_id: submitted.client_order_id,
        symbol: submitted.symbol,
        side: submitted.side,
        status: submitted.status,
        requested_notional: submitted.requestedNotional,
        submitted_qty: submitted.submittedQty ?? null,
        is_paper: credentials.isPaper,
        raw_response: submitted,
      });
    } catch {
      throw new AlpacaExecutionError(`AUDIT_WRITE_FAILED: Broker order ${submitted.client_order_id} was accepted with status ${submitted.status}, but its audit record could not be saved. Reconcile before continuing.`, 503);
    }
    submittedSells.push(submitted);
  }

  // Stage 2: wait for every sell to reach a filled terminal state. A failed,
  // canceled, rejected, expired, or timed-out sell blocks all buys.
  const sellSettlements = await Promise.all(
    submittedSells.map(order => waitForSellFill(credentials, order)),
  );
  const executedSells = sellSettlements.map(settlement => settlement.order);
  if (sellSubmissionFailed || sellSettlements.some(settlement => !settlement.filled)) {
    return buildResult('PARTIAL', executedSells, credentials.isPaper);
  }

  // Stage 3: use buying power only after sell proceeds have reached Alpaca.
  const freshAccount = await alpacaRequest<UsAccount>(credentials, '/v2/account');
  if (freshAccount.trading_blocked) throw new AlpacaExecutionError('Alpaca account is blocked from trading.', 403);
  if (Number(freshAccount.multiplier || '1') > 1 && Number(freshAccount.equity) < 25000 && freshAccount.daytrade_count >= 3) {
    throw new AlpacaExecutionError('PDT protection blocked this rebalance: day-trade limit reached for this account.', 403);
  }

  // Reconcile prior buy intents before calculating the notional that still
  // needs funding. Existing orders have already affected buying power.
  const existingBuys: ExecutedUsOrder[] = [];
  const pendingBuys: PreparedUsOrder[] = [];
  let existingBuyFailed = false;
  for (const prepared of preparedBuys) {
    const existing = await findExistingOrder(credentials, prepared.clientOrderId, prepared.order.symbol);
    if (existing) {
      existingBuys.push({
        ...existing,
        requestedNotional: Math.abs(prepared.order.diffVal),
      });
      const status = String(existing.status || '').toLowerCase();
      if (status === 'canceled' || status === 'rejected' || status === 'expired') {
        existingBuyFailed = true;
      }
    } else {
      pendingBuys.push(prepared);
    }
  }

  const scaling = scaleBuyOrders(
    pendingBuys.map(prepared => prepared.order),
    Number(freshAccount.buying_power),
  );
  if (!scaling) {
    return buildResult('PARTIAL', [...executedSells, ...existingBuys], credentials.isPaper);
  }

  const buyOrdersToSubmit = scaling.orders.map((order, index) => ({
    prepared: pendingBuys[index],
    order,
  }));

  // Stage 4: submit buys only after sells filled and fresh buying power was
  // checked. Scale-down executions remain partial because they do not express
  // the complete target notional.
  const submittedBuys: ExecutedUsOrder[] = [];
  let buySubmissionFailed = false;
  for (const { prepared, order } of buyOrdersToSubmit) {
    let submitted: ExecutedUsOrder;
    try {
      submitted = await submitOrder(credentials, order, prepared.clientOrderId);
    } catch (error) {
      const submissionUnknown = isAmbiguousSubmissionError(error) || (error instanceof Error && error.message.startsWith('SUBMISSION_UNKNOWN'));
      await insertAudit({
        user_id: params.userId,
        portfolio_id: params.portfolioId,
        client_order_id: prepared.clientOrderId,
        symbol: order.symbol,
        side: order.side,
        status: submissionUnknown ? 'SUBMISSION_UNKNOWN' : 'REJECTED',
        requested_notional: Math.abs(order.diffVal),
        error_message: error instanceof Error ? error.message : String(error),
        is_paper: credentials.isPaper,
      });
      if (submissionUnknown) throw error;
      buySubmissionFailed = true;
      continue;
    }

    try {
      await writeAudit(insertAudit, {
        user_id: params.userId,
        portfolio_id: params.portfolioId,
        alpaca_order_id: submitted.id,
        client_order_id: submitted.client_order_id,
        symbol: submitted.symbol,
        side: submitted.side,
        status: submitted.status,
        requested_notional: submitted.requestedNotional,
        submitted_qty: submitted.submittedQty ?? null,
        is_paper: credentials.isPaper,
        raw_response: submitted,
      });
    } catch {
      throw new AlpacaExecutionError(`AUDIT_WRITE_FAILED: Broker order ${submitted.client_order_id} was accepted with status ${submitted.status}, but its audit record could not be saved. Reconcile before continuing.`, 503);
    }
    submittedBuys.push(submitted);
  }

  const status = buySubmissionFailed || existingBuyFailed || scaling.scaled ? 'PARTIAL' : 'SUBMITTED';
  return buildResult(
    status,
    [...executedSells, ...existingBuys, ...submittedBuys],
    credentials.isPaper,
  );
}
