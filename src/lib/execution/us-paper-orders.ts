import { createServiceClient } from '@/lib/supabase/service';
import { alpacaRequest } from '@/lib/us-execution-client';
import {
  requireTradablePaperAsset,
  requireVerifiedAlpacaPaper,
  requireVerifiedUsBrokerPaper,
  type UsExecutionBrokerCode,
  type VerifiedBrokerPaper,
} from './broker-paper';
import { tradierExecutionAdapter } from './adapters/tradier-adapter';
import { findOrderByClientId, isAmbiguousSubmissionError } from '@/lib/execution-idempotency';
import { assertSystemNotHalted } from '@/lib/portfolio/system-guard';

export class UsPaperOrderError extends Error {
  constructor(readonly code: string, message: string, readonly status = 409) { super(message); }
}

export interface UsPaperOrderIntent {
  userId: string;
  strategyId: string;
  strategyRevision: number;
  irHash: string;
  symbol: string;
  side: 'buy' | 'sell';
  qty: number;
  clientOrderId: string;
  broker?: UsExecutionBrokerCode | 'PUBLIC';
}

export function validatePaperIntent(intent: UsPaperOrderIntent) {
  if (!intent.userId || !intent.strategyId || !/^sha256:[a-f0-9]{64}$/.test(intent.irHash) || !Number.isSafeInteger(intent.strategyRevision) || intent.strategyRevision < 1) throw new UsPaperOrderError('REVISION_REFERENCE_INVALID', 'An owned canonical strategy revision and valid IR hash are required.', 422);
  if (!intent.symbol || !/^[A-Z]{1,6}(?:\.[A-Z]{1,2})?$/.test(intent.symbol)) throw new UsPaperOrderError('SEMANTICS_UNSUPPORTED', 'A valid US ticker symbol is required.', 422);
  if (intent.side !== 'buy' && intent.side !== 'sell') throw new UsPaperOrderError('EXECUTION_PARAMETERS_INVALID', 'Only an explicit buy or sell intent is accepted.', 422);
  if (!Number.isSafeInteger(intent.qty) || intent.qty < 1 || intent.qty > 100000) throw new UsPaperOrderError('EXECUTION_PARAMETERS_INVALID', 'A positive whole-share quantity within the approved limit is required.', 422);
  if (!/^[A-Za-z0-9:_-]{8,64}$/.test(intent.clientOrderId)) throw new UsPaperOrderError('IDEMPOTENCY_KEY_INVALID', 'A stable 8–64 character client order ID is required.', 422);
}

export function brokerOrderEvidence(order: Record<string, any>, paper: VerifiedBrokerPaper) {
  const numeric = (value: unknown, fallback: number | null = null) => {
    if (value == null || value === '') return fallback;
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) throw new UsPaperOrderError('BROKER_EVIDENCE_INVALID', 'Alpaca returned invalid quantity or price evidence.', 502);
    return parsed;
  };
  return {
    order_id: String(order.id || ''),
    client_order_id: String(order.client_order_id || ''),
    status: String(order.status || 'UNKNOWN').toUpperCase(),
    symbol: order.symbol,
    side: order.side,
    qty: numeric(order.qty),
    filled_qty: numeric(order.filled_qty, 0),
    filled_avg_price: numeric(order.filled_avg_price),
    environment: paper.environment,
    account_id: paper.accountId,
    broker: paper.broker,
    execution_kind: 'BROKER_SIMULATED_PAPER' as const,
    source: order,
  };
}

type OrderRow = Record<string, any>;
type Paper = Awaited<ReturnType<typeof requireVerifiedAlpacaPaper>>;

async function ownedIntent(userId: string, clientOrderId: string): Promise<OrderRow | null> {
  const { data, error } = await createServiceClient().from('us_execution_orders').select('*').eq('user_id', userId).eq('client_order_id', clientOrderId).maybeSingle();
  if (error) throw new UsPaperOrderError('ORDER_INTENT_UNAVAILABLE', 'The local order intent could not be verified. Do not submit another order.', 503);
  return data || null;
}

function assertIdentity(row: OrderRow, intent: UsPaperOrderIntent, paper: Paper) {
  if (row.strategy_id !== intent.strategyId || Number(row.strategy_revision) !== intent.strategyRevision || row.ir_hash !== intent.irHash || row.symbol !== intent.symbol || row.side !== intent.side || Number(row.submitted_qty) !== intent.qty) throw new UsPaperOrderError('IDEMPOTENCY_CONFLICT', 'This client order ID was already used for a different strategy/order payload.');
  if (row.broker_account_id !== paper.accountId || row.is_paper !== true) throw new UsPaperOrderError('BROKER_ACCOUNT_MISMATCH', 'The order intent belongs to a different broker account or environment. Reconcile it in its original account.', 409);
}

async function brokerOrder(paper: Paper, clientOrderId: string) {
  const order = findOrderByClientId(await alpacaRequest<unknown>(paper.credentials, `/v2/orders:by_client_order_id?client_order_id=${encodeURIComponent(clientOrderId)}`), clientOrderId);
  if (!order) throw new UsPaperOrderError('SUBMISSION_UNKNOWN', 'No broker order matched the client order ID. Reconcile before retrying; do not submit another order.', 503);
  return order;
}

function assertBrokerIdentity(row: OrderRow, order: Record<string, any>, paper: Paper) {
  if (!order.id || order.client_order_id !== row.client_order_id || (row.alpaca_order_id && row.alpaca_order_id !== order.id)) throw new UsPaperOrderError('BROKER_IDENTITY_MISMATCH', 'The broker order identity did not match the reserved intent. Reconcile before retrying.', 502);
  if (row.broker_account_id !== paper.accountId) throw new UsPaperOrderError('BROKER_ACCOUNT_MISMATCH', 'The verified account does not own this order intent.', 409);
  if (String(order.symbol || '').toUpperCase() !== String(row.symbol).toUpperCase() || String(order.side || '').toLowerCase() !== String(row.side).toLowerCase() || Number(order.qty) !== Number(row.submitted_qty)) throw new UsPaperOrderError('BROKER_IDENTITY_MISMATCH', 'The broker order parameters do not match the reserved intent. Do not submit another order.', 502);
}

function evidenceValues(order: Record<string, any>, paper: Paper) {
  const evidence = brokerOrderEvidence(order, paper);
  return {
    alpaca_order_id: evidence.order_id,
    status: evidence.status,
    filled_qty: evidence.filled_qty,
    filled_avg_price: evidence.filled_avg_price,
    updated_at: new Date().toISOString(),
  };
}

async function saveEvidence(row: OrderRow, order: Record<string, any>, paper: Paper, intent: UsPaperOrderIntent) {
  const evidence = brokerOrderEvidence(order, paper);
  const values = evidenceValues(order, paper);
  // All valid intent transitions begin at SUBMITTING. This predicate prevents
  // a concurrent reconciliation of an already-recorded order from replacing
  // newer evidence with stale data. A separate observed-version fence is added
  // by the reviewed batch/ledger migration for richer lifecycle transitions.
  const { data, error } = await createServiceClient().from('us_execution_orders').update({ ...values, raw_response: { broker: order, request: intent } }).eq('user_id', row.user_id).eq('client_order_id', row.client_order_id).eq('status', String(row.status)).select('*').maybeSingle();
  if (error || !data) throw new UsPaperOrderError('AUDIT_WRITE_FAILED', 'The broker order exists, but its evidence could not be saved without overwriting a newer state. Reconcile before retrying; do not resubmit.', 503);
  return evidence;
}

async function replayOrConflict(intent: UsPaperOrderIntent, paper: Paper): Promise<{ replayed: true; evidence: ReturnType<typeof brokerOrderEvidence>; evidence_kind: 'STORED_SUBMISSION' } | null> {
  const existing = await ownedIntent(intent.userId, intent.clientOrderId);
  if (!existing) return null;
  assertIdentity(existing, intent, paper);
  if (existing.alpaca_order_id) {
    const stored = existing.raw_response?.broker;
    if (!stored || typeof stored !== 'object') throw new UsPaperOrderError('ORDER_EVIDENCE_INVALID', 'The stored order identity has no broker evidence. Reconcile before retrying.', 503);
    return { replayed: true, evidence: brokerOrderEvidence(stored, paper), evidence_kind: 'STORED_SUBMISSION' };
  }
  throw new UsPaperOrderError('ORDER_INTENT_EXISTS', 'An unconfirmed order intent already exists. Reconcile it before retrying; do not submit another order.');
}

export async function submitUsPaperOrder(intent: UsPaperOrderIntent) {
  if (intent.broker === 'PUBLIC') {
    // Public.com has no separate paper sandbox; route paper mode cleanly to Crucible's internal paper engine.
    await assertSystemNotHalted(['GLOBAL', 'US', 'PUBLIC']);
    validatePaperIntent(intent);
    const internalPaper: VerifiedBrokerPaper = {
      broker: 'ALPACA',
      accountId: `CRUCIBLE_INTERNAL_PAPER_${intent.userId}`,
      accountNumber: `PAPER_${intent.userId}`,
      environment: 'PAPER',
      dataEntitlement: 'IEX',
      credentials: { isPaper: true, account: {} as any },
    };
    const replay = await replayOrConflict(intent, internalPaper);
    if (replay) return replay;
    const identity = {
      user_id: intent.userId, client_order_id: intent.clientOrderId,
      strategy_id: intent.strategyId, strategy_revision: intent.strategyRevision, ir_hash: intent.irHash,
      symbol: intent.symbol, side: intent.side, submitted_qty: intent.qty,
      is_paper: true, broker_account_id: internalPaper.accountId,
    };
    const { error: reserveError } = await createServiceClient().from('us_execution_orders').insert({ ...identity, status: 'SUBMITTING', raw_response: { request: intent } });
    if (reserveError) {
      const conflictReplay = await replayOrConflict(intent, internalPaper);
      if (conflictReplay) return conflictReplay;
      throw new UsPaperOrderError('ORDER_INTENT_UNAVAILABLE', 'The order intent could not be reserved or an existing intent requires reconciliation. Do not submit another order.', 503);
    }
    const order = {
      id: `cr_paper_${intent.clientOrderId}`,
      client_order_id: intent.clientOrderId,
      symbol: intent.symbol,
      side: intent.side,
      qty: intent.qty,
      filled_qty: intent.qty,
      filled_avg_price: null,
      status: 'ACCEPTED',
      broker: 'PUBLIC',
      execution_venue: 'CRUCIBLE_INTERNAL_PAPER',
    };
    const reserved = { ...identity, status: 'SUBMITTING' };
    return { replayed: false, evidence: await saveEvidence(reserved, order, internalPaper, intent), evidence_kind: 'BROKER_SUBMISSION' as const };
  }

  const broker: UsExecutionBrokerCode = intent.broker === 'TRADIER' ? 'TRADIER' : 'ALPACA';
  await assertSystemNotHalted(['GLOBAL', 'US', broker]);
  validatePaperIntent(intent);
  const paper = broker === 'TRADIER'
    ? await requireVerifiedUsBrokerPaper(intent.userId, 'TRADIER')
    : await requireVerifiedAlpacaPaper(intent.userId);
  await requireTradablePaperAsset(paper, intent.symbol);
  const replay = await replayOrConflict(intent, paper);
  if (replay) return replay;
  const identity = {
    user_id: intent.userId, client_order_id: intent.clientOrderId,
    strategy_id: intent.strategyId, strategy_revision: intent.strategyRevision, ir_hash: intent.irHash,
    symbol: intent.symbol, side: intent.side, submitted_qty: intent.qty,
    is_paper: true, broker_account_id: paper.accountId,
  };
  const { error: reserveError } = await createServiceClient().from('us_execution_orders').insert({ ...identity, status: 'SUBMITTING', raw_response: { request: intent } });
  if (reserveError) {
    // A unique conflict is recoverable by reading the winning reservation. The
    // database unique constraint is required by the unapplied identity migration;
    // this path must never fall through to a second broker POST.
    const conflictReplay = await replayOrConflict(intent, paper);
    if (conflictReplay) return conflictReplay;
    throw new UsPaperOrderError('ORDER_INTENT_UNAVAILABLE', 'The order intent could not be reserved or an existing intent requires reconciliation. Do not submit another order.', 503);
  }
  let order: Record<string, any>;
  if (broker === 'TRADIER') {
    const submitted = await tradierExecutionAdapter.submitOrder(paper.credentials, {
      symbol: intent.symbol,
      side: intent.side === 'buy' ? 'BUY' : 'SELL',
      type: 'MARKET',
      timeInForce: 'DAY',
      quantity: intent.qty,
      clientOrderId: intent.clientOrderId,
    });
    order = {
      ...submitted.raw,
      id: submitted.id,
      client_order_id: intent.clientOrderId,
      symbol: submitted.symbol,
      side: intent.side,
      qty: submitted.quantity ?? intent.qty,
      filled_qty: submitted.filledQuantity ?? 0,
      filled_avg_price: submitted.filledAveragePrice,
      status: submitted.normalizedStatus,
    };
  } else {
    try {
      order = await alpacaRequest<Record<string, any>>(paper.credentials, '/v2/orders', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: intent.symbol, side: intent.side, type: 'market', time_in_force: 'day', qty: intent.qty, client_order_id: intent.clientOrderId }),
      });
    } catch (error) {
      if (!isAmbiguousSubmissionError(error)) throw error;
      order = await brokerOrder(paper, intent.clientOrderId);
    }
  }
  assertBrokerIdentity(identity, order, paper);
  const reserved = { ...identity, status: 'SUBMITTING' };
  return { replayed: false, evidence: await saveEvidence(reserved, order, paper, intent), evidence_kind: 'BROKER_SUBMISSION' as const };
}

export async function reconcileUsPaperOrder(
  userId: string,
  clientOrderId: string,
  broker: UsExecutionBrokerCode = 'ALPACA',
) {
  if (!/^[A-Za-z0-9:_-]{8,64}$/.test(clientOrderId)) throw new UsPaperOrderError('IDEMPOTENCY_KEY_INVALID', 'A valid client order ID is required.', 422);
  // Ownership and account binding are verified before any broker lookup.
  const paper = broker === 'TRADIER'
    ? await requireVerifiedUsBrokerPaper(userId, 'TRADIER')
    : await requireVerifiedAlpacaPaper(userId);
  const row = await ownedIntent(userId, clientOrderId);
  if (!row) throw new UsPaperOrderError('ORDER_INTENT_NOT_FOUND', 'The client order ID is not owned by this account.', 404);
  if (row.broker_account_id !== paper.accountId || row.is_paper !== true) throw new UsPaperOrderError('BROKER_ACCOUNT_MISMATCH', 'The order belongs to a different broker account or environment.', 409);
  let order: Record<string, any>;
  if (broker === 'TRADIER') {
    const found = await tradierExecutionAdapter.getOrderByClientId(paper.credentials, clientOrderId);
    if (!found) throw new UsPaperOrderError('SUBMISSION_UNKNOWN', 'No broker order matched the client order ID. Reconcile before retrying; do not submit another order.', 503);
    order = {
      ...found.raw,
      id: found.id,
      client_order_id: clientOrderId,
      symbol: found.symbol,
      side: found.normalizedSide.toLowerCase(),
      qty: found.quantity ?? row.submitted_qty,
      filled_qty: found.filledQuantity ?? 0,
      filled_avg_price: found.filledAveragePrice,
      status: found.normalizedStatus,
    };
  } else {
    order = await brokerOrder(paper, clientOrderId);
  }
  assertBrokerIdentity(row, order, paper);
  const intent = row.raw_response?.request;
  if (!intent) throw new UsPaperOrderError('ORDER_EVIDENCE_INVALID', 'The original order-intent evidence is unavailable.', 503);
  return saveEvidence(row, order, paper, intent);
}
