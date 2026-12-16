/**
 * Broker Kill-Switch Executor
 * High-velocity, deterministic account-level position liquidation and order cancellation
 * across AngelOne, Upstox, Dhan, Alpaca, and Internal Paper Trading.
 *
 * A transport success or an accepted closing order is not proof of a flat account.
 * Every supported integration reconciles both orders and positions after liquidation.
 */

import { credentialVault, BrokerCredentials } from './credential-vault';
import { createServiceClient } from '@/lib/supabase/service';
import { secureLog } from './secure-logger';
import { ALL_TRADING_HALTED } from '@/lib/pretrade-safety-gate';
import { getBrokerDeveloperCredentials } from './broker-credentials-store';

export const RUNNER_NOT_CONFIGURED = 'GCP_NOT_CONFIGURED';
export const RUNNER_VERIFIED = 'GCP_VERIFIED';
export const RUNNER_INCOMPLETE = 'GCP_INCOMPLETE';

interface RunnerExecutionResult {
  status: string;
  data?: any;
}

export interface BrokerVerification {
  ordersVerified: boolean;
  positionsVerified: boolean;
  details: string[];
}

export interface BrokerExecutionResult {
  broker: string;
  accountId: string;
  ordersCancelled: number;
  positionsFlattened: number;
  success: boolean;
  error?: string;
  latencyMs: number;
  verification?: BrokerVerification;
}

export interface KillSwitchReport {
  userId: string;
  triggeredAt: string;
  totalOrdersCancelled: number;
  totalPositionsFlattened: number;
  deploymentsHalted: number;
  brokerResults: BrokerExecutionResult[];
  overallSuccess: boolean;
  totalLatencyMs: number;
  /** True only when account discovery succeeded and no active account matched. */
  noOp?: boolean;
}

interface OperationState {
  errors: string[];
  details: string[];
  orderFailed: boolean;
  positionFailed: boolean;
  ordersReconciled: boolean;
  positionsReconciled: boolean;
  ordersCancelled: number;
  positionsFlattened: number;
}

interface BrokerResponse {
  ok: boolean;
  status?: number;
  data?: any;
  error?: string;
}

function newOperationState(): OperationState {
  return {
    errors: [],
    details: [],
    orderFailed: false,
    positionFailed: false,
    ordersReconciled: false,
    positionsReconciled: false,
    ordersCancelled: 0,
    positionsFlattened: 0,
  };
}

/** An older failure remains fatal even if a later read happens to be empty. */
function reconcileOrderState(state: OperationState): boolean {
  return !state.orderFailed;
}

function reconcilePositionState(state: OperationState): boolean {
  return !state.positionFailed;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error || 'Unknown error');
}

function responseError(data: any): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const candidates = [data.error, data.message, data.errorMessage, data.remark, data.errors?.[0]?.message];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.slice(0, 300);
    if (candidate && typeof candidate === 'object' && typeof candidate.message === 'string') return candidate.message.slice(0, 300);
  }
  return undefined;
}

/** Never turns a network/JSON failure into an empty successful response. */
async function requestJson(url: string, init: RequestInit): Promise<BrokerResponse> {
  try {
    const response = await fetch(url, init);
    let data: any;
    try {
      data = await response.json();
    } catch (error) {
      return {
        ok: false,
        status: response.status,
        error: `HTTP ${response.status} returned unreadable JSON: ${errorMessage(error)}`,
      };
    }
    if (!response.ok) {
      const brokerMessage = responseError(data);
      return {
        ok: false,
        status: response.status,
        data,
        error: `HTTP ${response.status}${brokerMessage ? `: ${brokerMessage}` : ''}`,
      };
    }
    return { ok: true, status: response.status, data };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

function fail(state: OperationState, phase: 'order' | 'position', message: string): void {
  if (phase === 'order') state.orderFailed = true;
  else state.positionFailed = true;
  state.errors.push(message);
}

function failRequest(state: OperationState, phase: 'order' | 'position', operation: string, response: BrokerResponse): void {
  fail(state, phase, `${operation} failed: ${response.error || 'broker returned no success confirmation'}`);
}

function finishOperation(
  broker: string,
  accountId: string,
  start: number,
  state: OperationState,
): BrokerExecutionResult {
  const ordersVerified = !state.orderFailed && state.ordersReconciled;
  const positionsVerified = !state.positionFailed && state.positionsReconciled;
  const success = ordersVerified && positionsVerified;
  if (!success && state.errors.length === 0) {
    state.errors.push('Kill-switch verification incomplete: order and position reconciliation are both required.');
  }
  return {
    broker,
    accountId,
    // Counts are confirmed outcomes, not the number of accepted requests.
    ordersCancelled: ordersVerified ? state.ordersCancelled : 0,
    positionsFlattened: positionsVerified ? state.positionsFlattened : 0,
    success,
    error: state.errors.length ? state.errors.join(' | ') : undefined,
    latencyMs: Date.now() - start,
    verification: {
      ordersVerified,
      positionsVerified,
      details: state.details,
    },
  };
}

function failedResult(broker: string, accountId: string, start: number, error: string): BrokerExecutionResult {
  return finishOperation(broker, accountId, start, {
    ...newOperationState(),
    errors: [error],
    orderFailed: true,
    positionFailed: true,
  });
}

function commandRejected(data: any): boolean {
  if (!data || typeof data !== 'object') return false;
  const statuses = [data.status, data.orderStatus, data.order_status]
    .map((status) => String(status || '').toLowerCase());
  const errorCode = data.errorcode ?? data.errorCode;
  return data.success === false || data.status === false
    || statuses.some((status) => ['error', 'failed', 'failure', 'rejected'].includes(status))
    || (errorCode !== undefined && errorCode !== null && String(errorCode) !== '' && String(errorCode) !== '0')
    || (Array.isArray(data.errors) && data.errors.length > 0);
}

function batchItemsRejected(data: any): boolean {
  if (!Array.isArray(data)) return true;
  return data.some((item: any) => {
    if (!item || typeof item !== 'object') return true;
    const code = Number(item.status ?? item.code ?? 0);
    const bodyCode = Number(item.body?.code ?? 0);
    return (Number.isFinite(code) && code >= 400) || (Number.isFinite(bodyCode) && bodyCode >= 400)
      || Boolean(item.error) || commandRejected(item.body);
  });
}

const TERMINAL_ORDER_STATUSES = new Set([
  'COMPLETE', 'COMPLETED', 'FILLED', 'TRADED', 'CANCELLED', 'CANCELED', 'REJECTED', 'EXPIRED',
]);

/** Unknown statuses are treated as live so reconciliation cannot miss exposure. */
function isOpenOrder(order: any): boolean {
  const status = String(order?.status ?? order?.orderStatus ?? '').trim().toUpperCase().replace(/[ -]/g, '_');
  return !TERMINAL_ORDER_STATUSES.has(status);
}

function openPositionRows(rows: any[], quantityField: string): { open: any[]; invalid: number } {
  let invalid = 0;
  const open = rows.filter((row: any) => {
    const rawQuantity = row?.[quantityField];
    if (rawQuantity === null || rawQuantity === undefined || (typeof rawQuantity === 'string' && !rawQuantity.trim())) {
      invalid++;
      return false;
    }
    const quantity = Number(rawQuantity);
    if (!Number.isFinite(quantity)) {
      invalid++;
      return false;
    }
    return quantity !== 0;
  });
  return { open, invalid };
}

function arrayPayload(data: any): any[] | undefined {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  return undefined;
}

/**
 * Alpaca Liquidation (US Equities & Options)
 */
async function liquidateAlpaca(creds: BrokerCredentials, accountId: string, isLive = false, isOauth = false): Promise<BrokerExecutionResult> {
  const start = Date.now();
  const apiKey = creds.api_key || creds.access_token || '';
  const apiSecret = creds.api_secret || '';
  const baseUrl = isLive ? 'https://api.alpaca.markets' : 'https://paper-api.alpaca.markets';
  if (!apiKey || (!isOauth && !apiSecret)) {
    return failedResult('ALPACA', accountId, start, 'Missing Alpaca API Key or Secret');
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (isOauth) headers.Authorization = `Bearer ${creds.access_token}`;
  else {
    headers['APCA-API-KEY-ID'] = apiKey;
    headers['APCA-API-SECRET-KEY'] = apiSecret;
  }
  const state = newOperationState();
  const ordersUrl = `${baseUrl}/v2/orders?status=open&limit=500`;
  const positionsUrl = `${baseUrl}/v2/positions`;

  const orderPreRead = await requestJson(ordersUrl, { headers, signal: AbortSignal.timeout(8000) });
  let initialOrders: any[] = [];
  if (!orderPreRead.ok || !Array.isArray(orderPreRead.data)) {
    failRequest(state, 'order', 'Alpaca open-order pre-read', orderPreRead.ok ? { ok: false, error: 'response was not an order array' } : orderPreRead);
  } else {
    initialOrders = orderPreRead.data;
    state.details.push(`Pre-read found ${initialOrders.length} open order(s).`);
  }

  const cancel = await requestJson(`${baseUrl}/v2/orders`, { method: 'DELETE', headers, signal: AbortSignal.timeout(8000) });
  let cancelAccepted = false;
  if (!cancel.ok) failRequest(state, 'order', 'Alpaca order cancellation', cancel);
  else if (batchItemsRejected(cancel.data)) fail(state, 'order', 'Alpaca order cancellation response was malformed or contained a rejected cancellation.');
  else {
    cancelAccepted = true;
    state.details.push(`Alpaca accepted ${cancel.data.length} cancellation result(s).`);
  }

  const positionPreRead = await requestJson(positionsUrl, { headers, signal: AbortSignal.timeout(8000) });
  let initialPositions: any[] = [];
  if (!positionPreRead.ok || !Array.isArray(positionPreRead.data)) {
    failRequest(state, 'position', 'Alpaca position pre-read', positionPreRead.ok ? { ok: false, error: 'response was not a position array' } : positionPreRead);
  } else {
    initialPositions = positionPreRead.data;
    state.details.push(`Pre-read found ${initialPositions.length} open position(s).`);
  }

  const close = await requestJson(`${baseUrl}/v2/positions?cancel_orders=true`, { method: 'DELETE', headers, signal: AbortSignal.timeout(8000) });
  let closeAccepted = false;
  if (!close.ok) failRequest(state, 'position', 'Alpaca position liquidation', close);
  else if (batchItemsRejected(close.data)) fail(state, 'position', 'Alpaca liquidation response was malformed or contained a rejected close.');
  else {
    closeAccepted = true;
    state.details.push(`Alpaca accepted ${close.data.length} liquidation result(s); confirmation still required.`);
  }

  const orderReconciliation = await requestJson(ordersUrl, { headers, signal: AbortSignal.timeout(8000) });
  if (!orderReconciliation.ok || !Array.isArray(orderReconciliation.data)) {
    failRequest(state, 'order', 'Alpaca open-order reconciliation', orderReconciliation.ok ? { ok: false, error: 'response was not an order array' } : orderReconciliation);
  } else if (orderReconciliation.data.length > 0) {
    fail(state, 'order', `${orderReconciliation.data.length} Alpaca open order(s) remain after cancellation.`);
  } else if (reconcileOrderState(state)) {
    state.ordersReconciled = true;
    if (cancelAccepted && Array.isArray(orderPreRead.data)) state.ordersCancelled = initialOrders.length;
    state.details.push('Post-operation read confirmed zero open Alpaca orders.');
  }

  const positionReconciliation = await requestJson(positionsUrl, { headers, signal: AbortSignal.timeout(8000) });
  if (!positionReconciliation.ok || !Array.isArray(positionReconciliation.data)) {
    failRequest(state, 'position', 'Alpaca position reconciliation', positionReconciliation.ok ? { ok: false, error: 'response was not a position array' } : positionReconciliation);
  } else if (positionReconciliation.data.length > 0) {
    fail(state, 'position', `${positionReconciliation.data.length} Alpaca position(s) remain open after liquidation.`);
  } else if (reconcilePositionState(state)) {
    state.positionsReconciled = true;
    if (closeAccepted && Array.isArray(positionPreRead.data)) state.positionsFlattened = initialPositions.length;
    state.details.push('Post-operation read confirmed zero Alpaca positions.');
  }

  return finishOperation('ALPACA', accountId, start, state);
}

/** AngelOne SmartAPI Liquidation (Indian Equities & F&O) */
async function liquidateAngelOne(creds: BrokerCredentials, accountId: string): Promise<BrokerExecutionResult> {
  const start = Date.now();
  const token = creds.access_token || '';
  const devKeys = getBrokerDeveloperCredentials('ANGELONE');
  const apiKey = creds.api_key || devKeys?.apiKey || '';
  if (!token) return failedResult('ANGELONE', accountId, start, 'AngelOne session token not present or expired');

  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-UserType': 'USER',
    'X-SourceID': 'WEB',
    'X-ClientLocalIP': '127.0.0.1',
    'X-ClientPublicIP': '127.0.0.1',
    'X-MACAddress': 'fe80::1',
    'X-PrivateKey': apiKey,
  };
  const state = newOperationState();
  const orderBookUrl = 'https://apiconnect.angelbroking.com/rest/secure/angelbroking/order/v1/getOrderBook';
  const positionsUrl = 'https://apiconnect.angelbroking.com/rest/secure/angelbroking/portfolio/v1/getPosition';

  const readOrderBook = async (operation: string): Promise<any[] | undefined> => {
    const response = await requestJson(orderBookUrl, { headers, signal: AbortSignal.timeout(8000) });
    if (!response.ok || response.data?.status !== true) {
      failRequest(state, 'order', operation, response.ok ? { ok: false, error: responseError(response.data) || 'broker envelope did not confirm success' } : response);
      return undefined;
    }
    if (response.data.data === null) return [];
    const rows = arrayPayload(response.data);
    if (!rows) {
      fail(state, 'order', `${operation} failed: response did not contain an order array.`);
      return undefined;
    }
    return rows;
  };
  const readPositions = async (operation: string): Promise<any[] | undefined> => {
    const response = await requestJson(positionsUrl, { headers, signal: AbortSignal.timeout(8000) });
    if (!response.ok || response.data?.status !== true) {
      failRequest(state, 'position', operation, response.ok ? { ok: false, error: responseError(response.data) || 'broker envelope did not confirm success' } : response);
      return undefined;
    }
    if (response.data.data === null) return [];
    const rows = arrayPayload(response.data);
    if (!rows) {
      fail(state, 'position', `${operation} failed: response did not contain a position array.`);
      return undefined;
    }
    return rows;
  };

  const initialOrderRows = await readOrderBook('AngelOne order-book pre-read');
  const initialOrders = initialOrderRows?.filter(isOpenOrder) || [];
  if (initialOrderRows) state.details.push(`Pre-read found ${initialOrders.length} open order(s).`);
  let cancellationsAccepted = true;
  for (const order of initialOrders) {
    const response = await requestJson('https://apiconnect.angelbroking.com/rest/secure/angelbroking/order/v1/cancelOrder', {
      method: 'POST', headers, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ variety: order.variety || 'NORMAL', orderid: order.orderid }),
    });
    if (!response.ok || response.data?.status !== true || commandRejected(response.data)) {
      cancellationsAccepted = false;
      failRequest(state, 'order', `AngelOne cancellation for order ${order.orderid || 'unknown'}`, response.ok ? { ok: false, error: responseError(response.data) || 'broker did not confirm cancellation' } : response);
    }
  }
  if (initialOrderRows && cancellationsAccepted) state.details.push(`${initialOrders.length} AngelOne cancellation request(s) accepted.`);

  const initialPositionRows = await readPositions('AngelOne position pre-read');
  const initialPositionState = initialPositionRows ? openPositionRows(initialPositionRows, 'netqty') : { open: [], invalid: 0 };
  if (initialPositionState.invalid) fail(state, 'position', `${initialPositionState.invalid} AngelOne pre-read position(s) had an invalid net quantity.`);
  if (initialPositionRows) state.details.push(`Pre-read found ${initialPositionState.open.length} open position(s).`);
  let liquidationsAccepted = true;
  for (const position of initialPositionState.open) {
    const netQty = Number(position.netqty);
    const response = await requestJson('https://apiconnect.angelbroking.com/rest/secure/angelbroking/order/v1/placeOrder', {
      method: 'POST', headers, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        variety: 'NORMAL', tradingsymbol: position.tradingsymbol, symboltoken: position.symboltoken,
        transactiontype: netQty > 0 ? 'SELL' : 'BUY', exchange: position.exchange,
        ordertype: 'MARKET', producttype: position.producttype || 'INTRADAY', duration: 'DAY', quantity: String(Math.abs(netQty)),
      }),
    });
    if (!response.ok || response.data?.status !== true || commandRejected(response.data)) {
      liquidationsAccepted = false;
      failRequest(state, 'position', `AngelOne liquidation for ${position.tradingsymbol || 'unknown symbol'}`, response.ok ? { ok: false, error: responseError(response.data) || 'broker did not accept liquidation' } : response);
    }
  }
  if (initialPositionRows && liquidationsAccepted) state.details.push(`${initialPositionState.open.length} AngelOne close request(s) accepted; confirmation still required.`);

  const reconciledOrders = await readOrderBook('AngelOne order-book reconciliation');
  if (reconciledOrders && reconcileOrderState(state)) {
    const remaining = reconciledOrders.filter(isOpenOrder);
    if (remaining.length) fail(state, 'order', `${remaining.length} AngelOne open order(s) remain after cancellation.`);
    else {
      state.ordersReconciled = true;
      if (cancellationsAccepted) state.ordersCancelled = initialOrders.length;
      state.details.push('Post-operation order book confirmed zero open AngelOne orders.');
    }
  }

  const reconciledPositions = await readPositions('AngelOne position reconciliation');
  if (reconciledPositions && reconcilePositionState(state)) {
    const remaining = openPositionRows(reconciledPositions, 'netqty');
    if (remaining.invalid) fail(state, 'position', `${remaining.invalid} AngelOne reconciled position(s) had an invalid net quantity.`);
    if (remaining.open.length) fail(state, 'position', `${remaining.open.length} AngelOne position(s) remain open after liquidation.`);
    if (!remaining.invalid && !remaining.open.length) {
      state.positionsReconciled = true;
      if (liquidationsAccepted && initialPositionRows && !initialPositionState.invalid) state.positionsFlattened = initialPositionState.open.length;
      state.details.push('Post-operation position read confirmed zero AngelOne exposure.');
    }
  }

  return finishOperation('ANGELONE', accountId, start, state);
}

/** Upstox API v2 Liquidation */
async function liquidateUpstox(creds: BrokerCredentials, accountId: string): Promise<BrokerExecutionResult> {
  const start = Date.now();
  const token = creds.access_token || '';
  if (!token) return failedResult('UPSTOX', accountId, start, 'Upstox access token missing');
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json' };
  const state = newOperationState();
  const ordersUrl = 'https://api.upstox.com/v2/order/retrieve-all';
  const positionsUrl = 'https://api.upstox.com/v2/portfolio/short-term-positions';

  const readRows = async (url: string, phase: 'order' | 'position', operation: string): Promise<any[] | undefined> => {
    const response = await requestJson(url, { headers, signal: AbortSignal.timeout(8000) });
    if (!response.ok || String(response.data?.status || '').toLowerCase() !== 'success' || commandRejected(response.data)) {
      failRequest(state, phase, operation, response.ok ? { ok: false, error: responseError(response.data) || 'broker envelope did not confirm success' } : response);
      return undefined;
    }
    const rows = arrayPayload(response.data);
    if (!rows) {
      fail(state, phase, `${operation} failed: response did not contain an array.`);
      return undefined;
    }
    return rows;
  };

  const initialOrderRows = await readRows(ordersUrl, 'order', 'Upstox order-book pre-read');
  const initialOrders = initialOrderRows?.filter(isOpenOrder) || [];
  if (initialOrderRows) state.details.push(`Pre-read found ${initialOrders.length} open order(s).`);
  const cancel = await requestJson('https://api.upstox.com/v2/order/multi/cancel', { method: 'DELETE', headers, signal: AbortSignal.timeout(8000) });
  const cancelAccepted = cancel.ok && String(cancel.data?.status || '').toLowerCase() === 'success' && !commandRejected(cancel.data);
  if (!cancelAccepted) failRequest(state, 'order', 'Upstox batch order cancellation', cancel.ok ? { ok: false, error: responseError(cancel.data) || 'broker did not confirm batch cancellation' } : cancel);
  else state.details.push('Upstox accepted batch cancellation; confirmation still required.');

  const initialPositionRows = await readRows(positionsUrl, 'position', 'Upstox position pre-read');
  const initialPositionState = initialPositionRows ? openPositionRows(initialPositionRows, 'quantity') : { open: [], invalid: 0 };
  if (initialPositionState.invalid) fail(state, 'position', `${initialPositionState.invalid} Upstox pre-read position(s) had an invalid quantity.`);
  if (initialPositionRows) state.details.push(`Pre-read found ${initialPositionState.open.length} open position(s).`);
  let liquidationsAccepted = true;
  for (const position of initialPositionState.open) {
    const quantity = Number(position.quantity);
    const response = await requestJson('https://api.upstox.com/v2/order/place', {
      method: 'POST', headers, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        quantity: Math.abs(quantity), product: position.product || 'I', validity: 'DAY', price: 0,
        tag: 'KILL_SWITCH', instrument_token: position.instrument_token, order_type: 'MARKET',
        transaction_type: quantity > 0 ? 'SELL' : 'BUY', disclosed_quantity: 0, trigger_price: 0, is_amo: false,
      }),
    });
    if (!response.ok || String(response.data?.status || '').toLowerCase() !== 'success' || commandRejected(response.data)) {
      liquidationsAccepted = false;
      failRequest(state, 'position', `Upstox liquidation for ${position.instrument_token || 'unknown instrument'}`, response.ok ? { ok: false, error: responseError(response.data) || 'broker did not accept liquidation' } : response);
    }
  }
  if (initialPositionRows && liquidationsAccepted) state.details.push(`${initialPositionState.open.length} Upstox close request(s) accepted; confirmation still required.`);

  const reconciledOrders = await readRows(ordersUrl, 'order', 'Upstox order-book reconciliation');
  if (reconciledOrders && reconcileOrderState(state)) {
    const remaining = reconciledOrders.filter(isOpenOrder);
    if (remaining.length) fail(state, 'order', `${remaining.length} Upstox open order(s) remain after cancellation.`);
    else {
      state.ordersReconciled = true;
      if (cancelAccepted && initialOrderRows) state.ordersCancelled = initialOrders.length;
      state.details.push('Post-operation order book confirmed zero open Upstox orders.');
    }
  }

  const reconciledPositions = await readRows(positionsUrl, 'position', 'Upstox position reconciliation');
  if (reconciledPositions && reconcilePositionState(state)) {
    const remaining = openPositionRows(reconciledPositions, 'quantity');
    if (remaining.invalid) fail(state, 'position', `${remaining.invalid} Upstox reconciled position(s) had an invalid quantity.`);
    if (remaining.open.length) fail(state, 'position', `${remaining.open.length} Upstox position(s) remain open after liquidation.`);
    if (!remaining.invalid && !remaining.open.length) {
      state.positionsReconciled = true;
      if (liquidationsAccepted && initialPositionRows && !initialPositionState.invalid) state.positionsFlattened = initialPositionState.open.length;
      state.details.push('Post-operation position read confirmed zero Upstox exposure.');
    }
  }

  return finishOperation('UPSTOX', accountId, start, state);
}

/** Dhan API v2 Liquidation */
async function liquidateDhan(creds: BrokerCredentials, accountId: string): Promise<BrokerExecutionResult> {
  const start = Date.now();
  const token = creds.access_token || '';
  const clientId = creds.client_id || accountId;
  if (!token) return failedResult('DHAN', accountId, start, 'Dhan access-token missing');
  const headers = { 'access-token': token, 'client-id': clientId, 'Content-Type': 'application/json' };
  const state = newOperationState();
  const ordersUrl = 'https://api.dhan.co/v2/orders';
  const positionsUrl = 'https://api.dhan.co/v2/positions';

  const readRows = async (url: string, phase: 'order' | 'position', operation: string): Promise<any[] | undefined> => {
    const response = await requestJson(url, { headers, signal: AbortSignal.timeout(8000) });
    if (!response.ok || commandRejected(response.data)) {
      failRequest(state, phase, operation, response.ok ? { ok: false, error: responseError(response.data) || 'broker returned a rejected response' } : response);
      return undefined;
    }
    const rows = arrayPayload(response.data);
    if (!rows) {
      fail(state, phase, `${operation} failed: response did not contain an array.`);
      return undefined;
    }
    return rows;
  };

  const initialOrderRows = await readRows(ordersUrl, 'order', 'Dhan order-book pre-read');
  const initialOrders = initialOrderRows?.filter(isOpenOrder) || [];
  if (initialOrderRows) state.details.push(`Pre-read found ${initialOrders.length} open order(s).`);
  let cancellationsAccepted = true;
  for (const order of initialOrders) {
    const response = await requestJson(`${ordersUrl}/${encodeURIComponent(String(order.orderId || ''))}`, { method: 'DELETE', headers, signal: AbortSignal.timeout(8000) });
    if (!response.ok || commandRejected(response.data)) {
      cancellationsAccepted = false;
      failRequest(state, 'order', `Dhan cancellation for order ${order.orderId || 'unknown'}`, response);
    }
  }
  if (initialOrderRows && cancellationsAccepted) state.details.push(`${initialOrders.length} Dhan cancellation request(s) accepted.`);

  const initialPositionRows = await readRows(positionsUrl, 'position', 'Dhan position pre-read');
  const initialPositionState = initialPositionRows ? openPositionRows(initialPositionRows, 'netQty') : { open: [], invalid: 0 };
  if (initialPositionState.invalid) fail(state, 'position', `${initialPositionState.invalid} Dhan pre-read position(s) had an invalid net quantity.`);
  if (initialPositionRows) state.details.push(`Pre-read found ${initialPositionState.open.length} open position(s).`);
  let liquidationsAccepted = true;
  for (const position of initialPositionState.open) {
    const netQty = Number(position.netQty);
    const response = await requestJson(ordersUrl, {
      method: 'POST', headers, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        dhanClientId: clientId, transactionType: netQty > 0 ? 'SELL' : 'BUY',
        exchangeSegment: position.exchangeSegment || 'NSE_FNO', productType: position.productType || 'INTRADAY',
        orderType: 'MARKET', validity: 'DAY', securityId: position.securityId, quantity: Math.abs(netQty),
      }),
    });
    if (!response.ok || commandRejected(response.data)) {
      liquidationsAccepted = false;
      failRequest(state, 'position', `Dhan liquidation for ${position.securityId || 'unknown security'}`, response);
    }
  }
  if (initialPositionRows && liquidationsAccepted) state.details.push(`${initialPositionState.open.length} Dhan close request(s) accepted; confirmation still required.`);

  const reconciledOrders = await readRows(ordersUrl, 'order', 'Dhan order-book reconciliation');
  if (reconciledOrders && reconcileOrderState(state)) {
    const remaining = reconciledOrders.filter(isOpenOrder);
    if (remaining.length) fail(state, 'order', `${remaining.length} Dhan open order(s) remain after cancellation.`);
    else {
      state.ordersReconciled = true;
      if (cancellationsAccepted && initialOrderRows) state.ordersCancelled = initialOrders.length;
      state.details.push('Post-operation order book confirmed zero open Dhan orders.');
    }
  }

  const reconciledPositions = await readRows(positionsUrl, 'position', 'Dhan position reconciliation');
  if (reconciledPositions && reconcilePositionState(state)) {
    const remaining = openPositionRows(reconciledPositions, 'netQty');
    if (remaining.invalid) fail(state, 'position', `${remaining.invalid} Dhan reconciled position(s) had an invalid net quantity.`);
    if (remaining.open.length) fail(state, 'position', `${remaining.open.length} Dhan position(s) remain open after liquidation.`);
    if (!remaining.invalid && !remaining.open.length) {
      state.positionsReconciled = true;
      if (liquidationsAccepted && initialPositionRows && !initialPositionState.invalid) state.positionsFlattened = initialPositionState.open.length;
      state.details.push('Post-operation position read confirmed zero Dhan exposure.');
    }
  }

  return finishOperation('DHAN', accountId, start, state);
}

/** Zerodha Kite Connect v3 Liquidation */
async function liquidateZerodha(creds: BrokerCredentials, accountId: string): Promise<BrokerExecutionResult> {
  const start = Date.now();
  const apiKey = creds.api_key || process.env.ZERODHA_API_KEY || '';
  const accessToken = creds.access_token || '';
  if (!apiKey || !accessToken) {
    return failedResult('ZERODHA', accountId, start, 'Zerodha Kite api_key or access_token missing');
  }
  const headers = {
    'X-Kite-Version': '3',
    Authorization: `token ${apiKey}:${accessToken}`,
  };
  const state = newOperationState();

  const ordersRes = await requestJson('https://api.kite.trade/orders', { headers, signal: AbortSignal.timeout(8000) });
  if (!ordersRes.ok) {
    failRequest(state, 'order', 'Zerodha order-book pre-read', ordersRes);
  } else {
    const rows = arrayPayload(ordersRes.data) || [];
    const openOrders = rows.filter(isOpenOrder);
    state.details.push(`Pre-read found ${openOrders.length} open Zerodha order(s).`);
    let cancelled = 0;
    for (const order of openOrders) {
      const orderId = order.order_id;
      const variety = order.variety || 'regular';
      if (!orderId) continue;
      const cancelRes = await requestJson(`https://api.kite.trade/orders/${variety}/${orderId}`, {
        method: 'DELETE',
        headers,
        signal: AbortSignal.timeout(8000),
      });
      if (cancelRes.ok) cancelled += 1;
      else failRequest(state, 'order', `Zerodha cancel order ${orderId}`, cancelRes);
    }
    state.ordersCancelled = cancelled;
    state.ordersReconciled = !state.orderFailed;
  }

  const posRes = await requestJson('https://api.kite.trade/portfolio/positions', { headers, signal: AbortSignal.timeout(8000) });
  if (!posRes.ok) {
    failRequest(state, 'position', 'Zerodha positions pre-read', posRes);
  } else {
    const netPositions: any[] = Array.isArray(posRes.data?.data?.net) ? posRes.data.data.net : [];
    const openPositions = netPositions.filter((p) => Number(p.quantity || 0) !== 0);
    state.details.push(`Pre-read found ${openPositions.length} open Zerodha position(s).`);
    let flattened = 0;
    for (const pos of openPositions) {
      const qty = Math.abs(Number(pos.quantity || 0));
      const side = Number(pos.quantity) > 0 ? 'SELL' : 'BUY';
      const body = new URLSearchParams({
        exchange: String(pos.exchange || 'NSE'),
        tradingsymbol: String(pos.tradingsymbol || ''),
        transaction_type: side,
        quantity: String(qty),
        product: String(pos.product || 'CNC'),
        order_type: 'MARKET',
        validity: 'DAY',
      });
      const exitRes = await requestJson('https://api.kite.trade/orders/regular', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: AbortSignal.timeout(8000),
      });
      if (exitRes.ok) flattened += 1;
      else failRequest(state, 'position', `Zerodha exit ${pos.tradingsymbol}`, exitRes);
    }
    state.positionsFlattened = flattened;
  }

  // Post-command readback verification for Zerodha orders and positions
  const [postOrdersRes, postPosRes] = await Promise.all([
    requestJson('https://api.kite.trade/orders', { headers, signal: AbortSignal.timeout(8000) }),
    requestJson('https://api.kite.trade/portfolio/positions', { headers, signal: AbortSignal.timeout(8000) }),
  ]);
  const postOrders = postOrdersRes.ok ? arrayPayload(postOrdersRes.data) : undefined;
  const postNet = postPosRes.ok && Array.isArray(postPosRes.data?.data?.net) ? postPosRes.data.data.net : undefined;
  if (!postOrders) failRequest(state, 'order', 'Zerodha post-kill order readback', postOrdersRes);
  else {
    const remOrders = postOrders.filter(isOpenOrder);
    if (remOrders.length > 0) fail(state, 'order', `${remOrders.length} Zerodha order(s) remain open.`);
    else state.ordersReconciled = !state.orderFailed;
  }
  if (!postNet) failRequest(state, 'position', 'Zerodha post-kill position readback', postPosRes);
  else {
    const remPos = postNet.filter((p: any) => Number(p.quantity || 0) !== 0);
    if (remPos.length > 0) fail(state, 'position', `${remPos.length} Zerodha position(s) remain open.`);
    else state.positionsReconciled = !state.positionFailed;
  }

  return finishOperation('ZERODHA', accountId, start, state);
}

/** Fyers API v3 Liquidation */
async function liquidateFyers(creds: BrokerCredentials, accountId: string): Promise<BrokerExecutionResult> {
  const start = Date.now();
  const appId = creds.api_key || process.env.FYERS_APP_ID || '';
  const token = creds.access_token || '';
  if (!token) return failedResult('FYERS', accountId, start, 'Fyers access_token missing');
  const authHeader = token.includes(':') ? token : appId ? `${appId}:${token}` : token;
  const headers = { Authorization: authHeader, 'Content-Type': 'application/json' };
  const state = newOperationState();

  const ordersRes = await requestJson('https://api-t1.fyers.in/api/v3/orders', { headers, signal: AbortSignal.timeout(8000) });
  if (!ordersRes.ok || !Array.isArray(ordersRes.data?.orderBook)) {
    failRequest(state, 'order', 'Fyers order-book pre-read', ordersRes);
  } else {
    const orderBook: any[] = ordersRes.data.orderBook;
    // FYERS status 2 = Traded/Filled, 1 = Canceled, 5 = Rejected
    const openOrders = orderBook.filter((o) => Number(o.status) === 6 || (![1, 2, 5].includes(Number(o.status)) && isOpenOrder(o)));
    let cancelled = 0;
    for (const o of openOrders) {
      if (!o.id) continue;
      const cancelRes = await requestJson('https://api-t1.fyers.in/api/v3/orders-sync', {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ id: o.id }),
        signal: AbortSignal.timeout(8000),
      });
      if (cancelRes.ok) cancelled += 1;
      else failRequest(state, 'order', `Fyers cancel order ${o.id}`, cancelRes);
    }
    state.ordersCancelled = cancelled;
    state.ordersReconciled = !state.orderFailed;
  }

  const exitRes = await requestJson('https://api-t1.fyers.in/api/v3/positions', {
    method: 'DELETE',
    headers,
    body: JSON.stringify({ exit_all: 1 }),
    signal: AbortSignal.timeout(8000),
  });
  if (!exitRes.ok) failRequest(state, 'position', 'Fyers exit all positions', exitRes);

  // Post-command readback verification for FYERS orders and positions
  const [postOrdersRes, postPosRes] = await Promise.all([
    requestJson('https://api-t1.fyers.in/api/v3/orders', { headers, signal: AbortSignal.timeout(8000) }),
    requestJson('https://api-t1.fyers.in/api/v3/positions', { headers, signal: AbortSignal.timeout(8000) }),
  ]);
  if (!postOrdersRes.ok || !Array.isArray(postOrdersRes.data?.orderBook)) {
    failRequest(state, 'order', 'Fyers post-kill order readback', postOrdersRes);
  } else {
    const remOrders = postOrdersRes.data.orderBook.filter((o: any) => Number(o.status) === 6 || (![1, 2, 5].includes(Number(o.status)) && isOpenOrder(o)));
    if (remOrders.length > 0) fail(state, 'order', `${remOrders.length} Fyers order(s) remain open.`);
    else state.ordersReconciled = !state.orderFailed;
  }
  if (!postPosRes.ok || !Array.isArray(postPosRes.data?.netPositions)) {
    failRequest(state, 'position', 'Fyers post-kill position readback', postPosRes);
  } else {
    const remPos = postPosRes.data.netPositions.filter((p: any) => Number(p.netQty || 0) !== 0);
    if (remPos.length > 0) fail(state, 'position', `${remPos.length} Fyers position(s) remain open.`);
    else state.positionsReconciled = !state.positionFailed;
  }

  return finishOperation('FYERS', accountId, start, state);
}

/** Finvasia Shoonya Liquidation */
async function liquidateShoonya(creds: BrokerCredentials, accountId: string): Promise<BrokerExecutionResult> {
  const start = Date.now();
  const uid = creds.client_id || accountId;
  const jKey = creds.access_token || '';
  if (!uid || !jKey) return failedResult('SHOONYA', accountId, start, 'Shoonya session token or user ID missing');
  const state = newOperationState();
  const base = 'https://api.shoonya.com/NorenWClientTP';
  const postForm = (endpoint: string, payload: Record<string, unknown>) =>
    requestJson(`${base}/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `jData=${encodeURIComponent(JSON.stringify(payload))}&jKey=${encodeURIComponent(jKey)}`,
      signal: AbortSignal.timeout(8000),
    });

  const ordersRes = await postForm('OrderBook', { uid });
  if (!ordersRes.ok || !Array.isArray(ordersRes.data)) {
    failRequest(state, 'order', 'Shoonya OrderBook pre-read', ordersRes);
  } else {
    const rows = ordersRes.data;
    const openOrders = rows.filter((o) => String(o.status || '').toUpperCase() !== 'REJECT' && isOpenOrder(o));
    let cancelled = 0;
    for (const o of openOrders) {
      if (!o.norenordno) continue;
      const cancelRes = await postForm('CancelOrder', { uid, norenordno: o.norenordno });
      if (cancelRes.ok && cancelRes.data?.stat === 'Ok') cancelled += 1;
      else failRequest(state, 'order', `Shoonya cancel ${o.norenordno}`, cancelRes);
    }
    state.ordersCancelled = cancelled;
    state.ordersReconciled = !state.orderFailed;
  }

  const posRes = await postForm('PositionBook', { uid, actid: uid });
  if (!posRes.ok) {
    failRequest(state, 'position', 'Shoonya PositionBook pre-read', posRes);
  } else {
    const rows = Array.isArray(posRes.data) ? posRes.data : [];
    const open = rows.filter((p) => Number(p.netqty || 0) !== 0);
    let flattened = 0;
    for (const pos of open) {
      const qty = Math.abs(Number(pos.netqty || 0));
      const exitRes = await postForm('PlaceOrder', {
        uid,
        actid: uid,
        exch: pos.exch || 'NSE',
        tsym: pos.tsym,
        qty: String(qty),
        prc: '0',
        prd: pos.prd || 'C',
        trantype: Number(pos.netqty) > 0 ? 'S' : 'B',
        prctyp: 'MKT',
        ret: 'DAY',
      });
      if (exitRes.ok && exitRes.data?.stat === 'Ok') flattened += 1;
      else failRequest(state, 'position', `Shoonya exit ${pos.tsym}`, exitRes);
    }
    state.positionsFlattened = flattened;
  }

  const [postOrdersRes, postPosRes] = await Promise.all([
    postForm('OrderBook', { uid }),
    postForm('PositionBook', { uid, actid: uid }),
  ]);
  if (!postOrdersRes.ok || !Array.isArray(postOrdersRes.data)) {
    failRequest(state, 'order', 'Shoonya post-kill OrderBook readback', postOrdersRes);
  } else {
    const remOrders = postOrdersRes.data.filter((o: any) => String(o.status || '').toUpperCase() !== 'REJECT' && isOpenOrder(o));
    if (remOrders.length > 0) fail(state, 'order', `${remOrders.length} Shoonya order(s) remain open.`);
    else state.ordersReconciled = !state.orderFailed;
  }
  if (!postPosRes.ok || !Array.isArray(postPosRes.data)) {
    failRequest(state, 'position', 'Shoonya post-kill PositionBook readback', postPosRes);
  } else {
    const remPos = postPosRes.data.filter((p: any) => Number(p.netqty || 0) !== 0);
    if (remPos.length > 0) fail(state, 'position', `${remPos.length} Shoonya position(s) remain open.`);
    else state.positionsReconciled = !state.positionFailed;
  }

  return finishOperation('SHOONYA', accountId, start, state);
}

/** Kotak Neo Liquidation */
async function liquidateKotakNeo(
  creds: BrokerCredentials,
  accountId: string,
  metadata?: Record<string, unknown>
): Promise<BrokerExecutionResult> {
  const start = Date.now();
  const token = creds.access_token || creds.api_key || '';
  const consumerKey = creds.consumer_key || process.env.KOTAK_NEO_CONSUMER_KEY || '';
  const sid = typeof metadata?.sid === 'string' ? metadata.sid : '';
  const baseUrl =
    typeof metadata?.base_url === 'string' && metadata.base_url.startsWith('https://')
      ? metadata.base_url.replace(/\/+$/, '')
      : 'https://gw-napi.kotaksecurities.com';
  if (!token || !consumerKey) {
    return failedResult('KOTAK_NEO', accountId, start, 'Kotak Neo access token or consumer key missing');
  }
  const headers: Record<string, string> = {
    Auth: token,
    Authorization: `Bearer ${token}`,
    ConsumerKey: consumerKey,
    ...(sid ? { Sid: sid } : {}),
    'neo-fin-key': 'neotradeapi',
    'Content-Type': 'application/x-www-form-urlencoded',
  };
  const state = newOperationState();

  const ordersRes = await requestJson(`${baseUrl}/Orders/2.0/quick/user/orders`, {
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!ordersRes.ok || !Array.isArray(ordersRes.data?.data)) {
    failRequest(state, 'order', 'Kotak Neo order-book pre-read', ordersRes);
  } else {
    const rows: any[] = ordersRes.data.data;
    const openOrders = rows.filter(isOpenOrder);
    let cancelled = 0;
    for (const o of openOrders) {
      const orderNo = o.nOrdNo || o.orderId;
      if (!orderNo) continue;
      const cancelRes = await requestJson(`${baseUrl}/Orders/2.0/quick/order/cancel`, {
        method: 'POST',
        headers,
        body: `jData=${encodeURIComponent(JSON.stringify({ on: orderNo, am: 'NO' }))}`,
        signal: AbortSignal.timeout(8000),
      });
      if (cancelRes.ok) cancelled += 1;
      else failRequest(state, 'order', `Kotak cancel ${orderNo}`, cancelRes);
    }
    state.ordersCancelled = cancelled;
    state.ordersReconciled = !state.orderFailed;
  }

  const posRes = await requestJson(`${baseUrl}/Orders/2.0/quick/user/positions`, {
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!posRes.ok || !Array.isArray(posRes.data?.data)) {
    failRequest(state, 'position', 'Kotak Neo positions pre-read', posRes);
  } else {
    const rows: any[] = posRes.data.data;
    const getKotakNet = (p: any) =>
      Number(p.cfBuyQty || 0) - Number(p.cfSellQty || 0) + Number(p.flBuyQty || 0) - Number(p.flSellQty || 0);
    const open = rows.filter((p) => getKotakNet(p) !== 0);
    let flattened = 0;
    for (const pos of open) {
      const net = getKotakNet(pos);
      const exitRes = await requestJson(`${baseUrl}/Orders/2.0/quick/order/rule/ms/place`, {
        method: 'POST',
        headers,
        body: `jData=${encodeURIComponent(
          JSON.stringify({
            es: pos.exSeg || 'nse_cm',
            pc: pos.prod || 'CNC',
            pt: 'MKT',
            qt: String(Math.abs(net)),
            rt: 'DAY',
            ts: pos.trdSym,
            tt: net > 0 ? 'S' : 'B',
            pr: '0',
          })
        )}`,
        signal: AbortSignal.timeout(8000),
      });
      if (exitRes.ok) flattened += 1;
      else failRequest(state, 'position', `Kotak exit ${pos.trdSym}`, exitRes);
    }
    state.positionsFlattened = flattened;
  }

  const [postOrdersRes, postPosRes] = await Promise.all([
    requestJson(`${baseUrl}/Orders/2.0/quick/user/orders`, { headers, signal: AbortSignal.timeout(8000) }),
    requestJson(`${baseUrl}/Orders/2.0/quick/user/positions`, { headers, signal: AbortSignal.timeout(8000) }),
  ]);
  if (!postOrdersRes.ok || !Array.isArray(postOrdersRes.data?.data)) {
    failRequest(state, 'order', 'Kotak Neo post-kill order readback', postOrdersRes);
  } else {
    const remOrders = postOrdersRes.data.data.filter(isOpenOrder);
    if (remOrders.length > 0) fail(state, 'order', `${remOrders.length} Kotak Neo order(s) remain open.`);
    else state.ordersReconciled = !state.orderFailed;
  }
  if (!postPosRes.ok || !Array.isArray(postPosRes.data?.data)) {
    failRequest(state, 'position', 'Kotak Neo post-kill position readback', postPosRes);
  } else {
    const getKotakNet = (p: any) =>
      Number(p.cfBuyQty || 0) - Number(p.cfSellQty || 0) + Number(p.flBuyQty || 0) - Number(p.flSellQty || 0);
    const remPos = postPosRes.data.data.filter((p: any) => getKotakNet(p) !== 0);
    if (remPos.length > 0) fail(state, 'position', `${remPos.length} Kotak Neo position(s) remain open.`);
    else state.positionsReconciled = !state.positionFailed;
  }

  return finishOperation('KOTAK_NEO', accountId, start, state);
}

function remainingCount(value: unknown): number | undefined {
  if (Array.isArray(value)) return value.length;
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value);
  return undefined;
}

/** Reconcile explicit counts; empty legacy ID arrays remain compatible. */
function runnerCountsAreZero(body: any, groups: string[][]): boolean {
  let positionsVerified = false;
  let deploymentsVerified = false;
  for (const paths of groups) {
    const present: number[] = [];
    let invalid = false;
    for (const path of paths) {
      const value = path.split('.').reduce((current, key) => current?.[key], body);
      if (value === undefined || value === null) continue;
      const count = remainingCount(value);
      if (count === undefined) invalid = true;
      else present.push(count);
    }
    // Independent non-zero/non-numeric aliases cannot be hidden by a zero alias.
    if (invalid || present.length === 0 || present.some((count) => count !== 0)) return false;
    if (groups[0] === paths) positionsVerified = true;
    else deploymentsVerified = true;
  }
  return positionsVerified && deploymentsVerified;
}

/** The runner reconciles shared paper state, never live broker liquidation or OS processes. */
async function dispatchRunnerKillSwitch(userId: string): Promise<RunnerExecutionResult> {
  const baseUrl = (process.env.GCP_BACKTEST_SERVICE_URL || process.env.BACKTEST_RUNNER_URL || '').trim().replace(/\/+$/, '');
  const secret = process.env.BACKTEST_RUNNER_SECRET || '';
  if (!baseUrl && !secret) return { status: RUNNER_NOT_CONFIGURED, data: { skipped: true, scope: 'PAPER_RUNNER' } };
  if (!baseUrl || !secret) {
    return { status: RUNNER_INCOMPLETE, data: { error: 'Runner URL and BACKTEST_RUNNER_SECRET must both be configured.' } };
  }

  const response = await requestJson(`${baseUrl}/internal/kill-switch`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Service-Auth': secret,
      Authorization: `Bearer ${secret}`,
      'X-User-ID': userId,
    },
    body: JSON.stringify({}),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return { status: RUNNER_INCOMPLETE, data: { error: response.error, http_status: response.status } };

  // A successful HTTP response is insufficient: both independently reported
  // remaining exposure counts must be present and exactly zero.
  const data = response.data;
  const positionPaths = [
    'remaining_positions', 'remaining_position_count', 'remaining_open_positions',
    'liquidation.remaining_positions', 'liquidation.remaining_count', 'reconciliation.remaining_positions',
  ];
  const workerPaths = [
    'remaining_active_deployments', 'remaining_workers', 'remaining_worker_count', 'remaining_active_workers',
    'workers.remaining_workers', 'workers.remaining_count', 'reconciliation.remaining_workers',
  ];
  const verified = data?.success === true && runnerCountsAreZero(data, [positionPaths, workerPaths]);
  return { status: verified ? RUNNER_VERIFIED : RUNNER_INCOMPLETE, data };
}

const ACTIVE_EXECUTION_STATUSES = ['ACTIVE', 'RUNNING', 'QUEUED', 'INITIALIZING', 'PENDING'];

function isMissingStoreError(error: any): boolean {
  const code = String(error?.code || '').toUpperCase();
  if (code === '42P01' || code === 'PGRST205') return true;
  const message = String(error?.message || error || '');
  return /could not find the table/i.test(message)
    || /(?:relation|table)\s+["'`.\w]+\s+does not exist/i.test(message);
}

/** Convert thrown client/network errors into the same fail-closed result shape. */
async function databaseCall(operation: () => Promise<any>): Promise<any> {
  try {
    return await operation();
  } catch (error) {
    return { data: null, error };
  }
}

/** Internal Paper Trading & Simulation Liquidation. Shared runner state is reconciled separately. */
async function liquidatePaperTrading(userId: string): Promise<BrokerExecutionResult> {
  const start = Date.now();
  const state = newOperationState();
  let sb: any;
  try {
    sb = createServiceClient();
  } catch (error) {
    fail(state, 'order', `Paper halt failed: ${errorMessage(error)}`);
    fail(state, 'position', `Paper liquidation failed: ${errorMessage(error)}`);
    return finishOperation('PAPER_TRADING', 'SIMULATOR', start, state);
  }

  const now = new Date().toISOString();
  const ownedBotIds = new Set<string>();
  let livePositionsPresent = true;
  let paperLedgersPresent = true;
  let activeBotsPresent = true;
  let deploymentsPresent = true;

  // paper_ledgers is keyed by bot_id, not user_id. Establish tenant ownership
  // from the bot/deployment stores before touching any ledger rows.
  const ownedBotsResult = await databaseCall(() => sb.from('active_bots').select('id').eq('user_id', userId));
  if (isMissingStoreError(ownedBotsResult.error)) {
    activeBotsPresent = false;
    state.details.push('Optional active_bots store is not installed; skipped.');
  } else if (ownedBotsResult.error || !Array.isArray(ownedBotsResult.data)) {
    fail(state, 'order', `Paper bot ownership read failed: ${ownedBotsResult.error?.message || 'database returned no bot array'}`);
    fail(state, 'position', 'Paper ledger ownership could not be fully established from active_bots.');
  } else {
    for (const row of ownedBotsResult.data) if (row.id) ownedBotIds.add(String(row.id));
  }

  const ownedDeploymentsResult = await databaseCall(() => sb.from('deployments').select('id').eq('user_id', userId));
  if (isMissingStoreError(ownedDeploymentsResult.error)) {
    deploymentsPresent = false;
    state.details.push('Optional deployments store is not installed; skipped.');
  } else if (ownedDeploymentsResult.error || !Array.isArray(ownedDeploymentsResult.data)) {
    fail(state, 'order', `Paper deployment ownership read failed: ${ownedDeploymentsResult.error?.message || 'database returned no deployment array'}`);
    fail(state, 'position', 'Paper ledger ownership could not be fully established from deployments.');
  } else {
    for (const row of ownedDeploymentsResult.data) if (row.id) ownedBotIds.add(String(row.id));
  }

  const closePositionsResult = await databaseCall(() => sb
    .from('live_positions')
    .update({ status: 'CLOSED', closed_at: now, updated_at: now })
    .eq('user_id', userId)
    .eq('status', 'OPEN')
    .select('id'));
  if (isMissingStoreError(closePositionsResult.error)) {
    livePositionsPresent = false;
    state.details.push('Optional live_positions store is not installed; skipped.');
  } else if (closePositionsResult.error || !Array.isArray(closePositionsResult.data)) {
    fail(state, 'position', `Paper position close failed: ${closePositionsResult.error?.message || 'database returned no updated-row confirmation'}`);
  } else {
    state.positionsFlattened = closePositionsResult.data.length;
    state.details.push(`Database confirmed ${closePositionsResult.data.length} paper position update(s).`);
  }

  if (ownedBotIds.size > 0) {
    const botIds = [...ownedBotIds];
    const closeLedgersResult = await databaseCall(() => sb
      .from('paper_ledgers')
      // Only fields present in the inspected paper engine schema are changed.
      .update({ open_positions: 0 })
      .in('bot_id', botIds)
      .select('bot_id'));
    if (isMissingStoreError(closeLedgersResult.error)) {
      paperLedgersPresent = false;
      state.details.push('Optional paper_ledgers store is not installed; skipped.');
    } else if (closeLedgersResult.error || !Array.isArray(closeLedgersResult.data)) {
      fail(state, 'position', `Paper ledger liquidation failed: ${closeLedgersResult.error?.message || 'database returned no updated-row confirmation'}`);
    } else {
      state.details.push(`Database confirmed ${closeLedgersResult.data.length} paper ledger update(s).`);
    }
  } else {
    paperLedgersPresent = false;
    state.details.push('No owned paper bot/deployment IDs were found; no tenant ledger rows were targeted.');
  }

  if (activeBotsPresent) {
    const pauseBotsResult = await databaseCall(() => sb
      .from('active_bots')
      .update({ status: 'PAUSED', pause_reason: 'KILL_SWITCH', updated_at: now })
      .eq('user_id', userId)
      .in('status', ACTIVE_EXECUTION_STATUSES)
      .select('id'));
    if (isMissingStoreError(pauseBotsResult.error)) {
      activeBotsPresent = false;
      state.details.push('Optional active_bots store is not installed; skipped.');
    } else if (pauseBotsResult.error || !Array.isArray(pauseBotsResult.data)) {
      fail(state, 'order', `Paper active bot halt failed: ${pauseBotsResult.error?.message || 'database returned no updated-row confirmation'}`);
    } else {
      state.details.push(`Database confirmed ${pauseBotsResult.data.length} active bot pause(s).`);
    }
  }

  if (deploymentsPresent) {
    const pauseDeploymentsResult = await databaseCall(() => sb
      .from('deployments')
      .update({ status: 'PAUSED', pause_reason: 'KILL_SWITCH', updated_at: now })
      .eq('user_id', userId)
      .in('status', ACTIVE_EXECUTION_STATUSES)
      .select('id'));
    if (isMissingStoreError(pauseDeploymentsResult.error)) {
      deploymentsPresent = false;
      state.details.push('Optional deployments store is not installed; skipped.');
    } else if (pauseDeploymentsResult.error || !Array.isArray(pauseDeploymentsResult.data)) {
      fail(state, 'order', `Paper deployment halt failed: ${pauseDeploymentsResult.error?.message || 'database returned no updated-row confirmation'}`);
    } else {
      state.ordersCancelled = pauseDeploymentsResult.data.length;
      state.details.push(`Database confirmed ${pauseDeploymentsResult.data.length} paper deployment halt(s).`);
    }
  }

  if (livePositionsPresent) {
    const positionReadResult = await databaseCall(() => sb
      .from('live_positions').select('id').eq('user_id', userId).eq('status', 'OPEN'));
    if (isMissingStoreError(positionReadResult.error)) {
      livePositionsPresent = false;
      state.details.push('Optional live_positions store is not installed; skipped reconciliation.');
    } else if (positionReadResult.error || !Array.isArray(positionReadResult.data)) {
      fail(state, 'position', `Paper position reconciliation failed: ${positionReadResult.error?.message || 'database returned no position array'}`);
    } else if (positionReadResult.data.length) {
      fail(state, 'position', `${positionReadResult.data.length} paper position(s) remain OPEN after the database update.`);
    } else {
      state.details.push('Database reconciliation confirmed zero OPEN paper positions.');
    }
  }

  if (paperLedgersPresent) {
    const ledgerReadResult = await databaseCall(() => sb
      .from('paper_ledgers').select('bot_id, open_positions').in('bot_id', [...ownedBotIds]));
    if (isMissingStoreError(ledgerReadResult.error)) {
      state.details.push('Optional paper_ledgers store is not installed; skipped reconciliation.');
    } else if (ledgerReadResult.error || !Array.isArray(ledgerReadResult.data)) {
      fail(state, 'position', `Paper ledger reconciliation failed: ${ledgerReadResult.error?.message || 'database returned no ledger array'}`);
    } else {
      const invalid = ledgerReadResult.data.filter((row: any) => !Number.isFinite(Number(row.open_positions)) || row.open_positions === null || row.open_positions === '');
      const remaining = ledgerReadResult.data.filter((row: any) => Number(row.open_positions) !== 0);
      if (invalid.length) fail(state, 'position', `${invalid.length} paper ledger(s) have invalid open-position counts.`);
      if (remaining.length) fail(state, 'position', `${remaining.length} paper ledger(s) retain exposure after liquidation.`);
      if (!invalid.length && !remaining.length) state.details.push('Database reconciliation confirmed zero paper ledger exposure.');
    }
  }

  if (activeBotsPresent) {
    const botReadResult = await databaseCall(() => sb
      .from('active_bots').select('id').eq('user_id', userId).in('status', ACTIVE_EXECUTION_STATUSES));
    if (isMissingStoreError(botReadResult.error)) {
      state.details.push('Optional active_bots store is not installed; skipped reconciliation.');
    } else if (botReadResult.error || !Array.isArray(botReadResult.data)) {
      fail(state, 'order', `Paper active bot reconciliation failed: ${botReadResult.error?.message || 'database returned no bot array'}`);
    } else if (botReadResult.data.length) {
      fail(state, 'order', `${botReadResult.data.length} paper bot(s) remain active after the database update.`);
    } else {
      state.details.push('Database reconciliation confirmed zero active paper bots.');
    }
  }

  if (deploymentsPresent) {
    const deploymentReadResult = await databaseCall(() => sb
      .from('deployments').select('id').eq('user_id', userId).in('status', ACTIVE_EXECUTION_STATUSES));
    if (isMissingStoreError(deploymentReadResult.error)) {
      state.details.push('Optional deployments store is not installed; skipped reconciliation.');
    } else if (deploymentReadResult.error || !Array.isArray(deploymentReadResult.data)) {
      fail(state, 'order', `Paper deployment reconciliation failed: ${deploymentReadResult.error?.message || 'database returned no deployment array'}`);
    } else if (deploymentReadResult.data.length) {
      fail(state, 'order', `${deploymentReadResult.data.length} paper deployment(s) remain active after the database update.`);
    } else {
      state.details.push('Database reconciliation confirmed zero active paper deployments.');
    }
  }

  if (reconcileOrderState(state)) state.ordersReconciled = true;
  if (reconcilePositionState(state)) state.positionsReconciled = true;
  return finishOperation('PAPER_TRADING', 'SIMULATOR', start, state);
}

/** Master Execution Engine: Executes Kill Switch Across All Linked Accounts */
export async function executeUniversalKillSwitch(userId: string, brokerFilter?: string): Promise<KillSwitchReport> {
  const overallStart = Date.now();
  const triggeredAt = new Date().toISOString();
  const brokerResults: BrokerExecutionResult[] = [];
  const normalizedFilter = brokerFilter?.trim().toUpperCase();
  const paperInScope = !normalizedFilter || normalizedFilter === 'ALL' || normalizedFilter === 'PAPER';
  let noOp = false;
  const sb = createServiceClient();
  const addSystemFailure = (error: string) => {
    brokerResults.push(failedResult('RISK_STATE', userId, overallStart, error));
  };

  const { data: existingLimits, error: limitReadError } = await sb
    .from('user_risk_limits').select('blocked_symbols').eq('user_id', userId).maybeSingle();
  if (limitReadError) addSystemFailure(`Trading halt pre-read failed: ${limitReadError.message}`);
  const blockedSymbols = [...new Set([...(existingLimits?.blocked_symbols || []), ALL_TRADING_HALTED])];
  const { error: initialLockError } = await sb
    .from('user_risk_limits')
    .upsert({ user_id: userId, blocked_symbols: blockedSymbols, updated_at: triggeredAt }, { onConflict: 'user_id' });
  if (initialLockError) addSystemFailure(`Trading halt persistence failed: ${initialLockError.message}`);

  const paperResult = paperInScope ? await liquidatePaperTrading(userId) : undefined;
  if (paperResult) brokerResults.push(paperResult);

  try {
    const accounts = await credentialVault.getAllAccounts(userId);
    const targetAccounts = accounts.filter((account) => {
      if (!account.is_active) return false;
      if (normalizedFilter && normalizedFilter !== 'ALL' && normalizedFilter !== 'PAPER') {
        return account.broker_name.toUpperCase() === normalizedFilter;
      }
      return normalizedFilter !== 'PAPER';
    });

    if (targetAccounts.length === 0 && normalizedFilter !== 'PAPER') {
      noOp = true;
      brokerResults.push(failedResult(
        'NO_BROKER_ACCOUNT', userId, overallStart,
        'No active configured broker account matched this kill switch. Explicit no-op: no broker orders were cancelled and broker flatness was not verified.',
      ));
    }

    const brokerPromises = targetAccounts.map(async (account) => {
      const decrypted = await credentialVault.decryptCredentials(account);
      if (!decrypted) return failedResult(account.broker_name, account.account_id, overallStart, 'Failed to decrypt credentials from KMS Vault');
      const brokerName = account.broker_name.toUpperCase();
      switch (brokerName) {
        case 'ALPACA':
          return liquidateAlpaca(decrypted, account.account_id, account.broker_metadata?.is_paper === false, Boolean(decrypted.access_token && !decrypted.api_key));
        case 'ANGELONE':
        case 'ANGEL_ONE':
          return liquidateAngelOne(decrypted, account.account_id);
        case 'UPSTOX':
          return liquidateUpstox(decrypted, account.account_id);
        case 'DHAN':
          return liquidateDhan(decrypted, account.account_id);
        case 'ZERODHA':
        case 'KITE':
          return liquidateZerodha(decrypted, account.account_id);
        case 'FYERS':
          return liquidateFyers(decrypted, account.account_id);
        case 'SHOONYA':
        case 'FINVASIA':
          return liquidateShoonya(decrypted, account.account_id);
        case 'KOTAK':
        case 'KOTAK_NEO':
          return liquidateKotakNeo(decrypted, account.account_id, account.broker_metadata);
        default:
          return failedResult(brokerName, account.account_id, overallStart, `Broker ${brokerName} has no verified kill-switch integration; manual liquidation required.`);
      }
    });

    const settled = await Promise.allSettled(brokerPromises);
    settled.forEach((result, index) => {
      if (result.status === 'fulfilled') brokerResults.push(result.value);
      else {
        const account = targetAccounts[index];
        brokerResults.push(failedResult(
          account?.broker_name || 'UNKNOWN', account?.account_id || 'UNRESOLVED', overallStart,
          `Broker liquidation threw before verification: ${errorMessage(result.reason)}`,
        ));
      }
    });
  } catch (error) {
    secureLog.error('UniversalKillSwitch: Failed to iterate accounts', { error: errorMessage(error), userId });
    brokerResults.push(failedResult('ACCOUNT_DISCOVERY', userId, overallStart, `Broker account discovery failed: ${errorMessage(error)}`));
  }

  if (paperInScope) {
    const runnerResult = await dispatchRunnerKillSwitch(userId);
    brokerResults.push(finishOperation('PAPER_RUNNER', 'GCP', overallStart, {
      ...newOperationState(),
      orderFailed: runnerResult.status === RUNNER_INCOMPLETE,
      positionFailed: runnerResult.status === RUNNER_INCOMPLETE,
      ordersReconciled: runnerResult.status === RUNNER_VERIFIED || runnerResult.status === RUNNER_NOT_CONFIGURED,
      positionsReconciled: runnerResult.status === RUNNER_VERIFIED || runnerResult.status === RUNNER_NOT_CONFIGURED,
      errors: runnerResult.status === RUNNER_INCOMPLETE
        ? [`GCP_INCOMPLETE: runner shared paper state was not verified: ${runnerResult.data?.error || 'remaining position and active-deployment counts must both be zero'}`]
        : [],
      details: runnerResult.status === RUNNER_VERIFIED
        ? [runnerResult.data?.distributed_verification === false
          ? 'Runner development fixture confirmed zero remaining paper state; distributed verification is not claimed.'
          : 'GCP_VERIFIED: runner confirmed zero remaining paper positions and active deployments in shared state.']
        : runnerResult.status === RUNNER_NOT_CONFIGURED
          ? ['No paper runner was configured; runner scope was not applicable.']
          : [],
    }));
  }

  const { error: lockError } = await sb
    .from('user_risk_limits')
    .upsert({ user_id: userId, blocked_symbols: blockedSymbols, updated_at: triggeredAt }, { onConflict: 'user_id' });
  if (lockError) addSystemFailure(`Failed to reassert trading halt: ${lockError.message}`);
  if (paperInScope) {
    const botResult = await databaseCall(() => sb
      .from('active_bots')
      .update({ status: 'PAUSED', pause_reason: 'KILL_SWITCH', updated_at: triggeredAt })
      .eq('user_id', userId)
      .in('status', ACTIVE_EXECUTION_STATUSES));
    if (botResult.error && !isMissingStoreError(botResult.error)) {
      addSystemFailure(`Failed to halt active bots: ${botResult.error.message}`);
    }
  }

  const totalOrdersCancelled = brokerResults.reduce((total, result) => total + result.ordersCancelled, 0);
  const totalPositionsFlattened = brokerResults.reduce((total, result) => total + result.positionsFlattened, 0);
  const overallSuccess = brokerResults.every((result) => result.success);
  const totalLatencyMs = Date.now() - overallStart;

  secureLog.warn('🚨 UNIVERSAL KILL SWITCH EXECUTED', {
    userId, totalOrdersCancelled, totalPositionsFlattened, overallSuccess, noOp, totalLatencyMs,
  });

  return {
    userId,
    triggeredAt,
    totalOrdersCancelled,
    totalPositionsFlattened,
    deploymentsHalted: paperResult?.ordersCancelled || 0,
    brokerResults,
    overallSuccess,
    noOp,
    totalLatencyMs,
  };
}
