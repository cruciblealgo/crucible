import { assertUsLiveExecutionAllowed } from './us-async-rebalancer';
import { claimUsBatch, markUsLegSubmissionStarted, releaseUsBatchClaim, usWorkerToken } from './us-rebalance-claims';
import { assertSystemNotHalted, recordRebalanceAuditEvent } from '@/lib/portfolio/system-guard';
import type { KillSwitchScope } from '@/types/rebalance-state-machine';
import { calculateLimitCollar, checkUsMarketSession } from './us-session-guard';
import {
  getUsBrokerAdapter,
  type UsBrokerExecutionAdapter,
  type UsBrokerOrderIntent,
  type UsExecutableBrokerId,
} from './us-broker-adapter';
import { requireVerifiedUsBroker, type VerifiedUsBroker } from './us-broker-verification';

export type UsBatchExecutionMode = 'PAPER' | 'LIVE';

export interface UsBatchReconcileDependencies {
  serviceClient: any;
  now?: Date;
  requireBroker?: (
    userId: string,
    broker: UsExecutableBrokerId,
    mode: UsBatchExecutionMode,
  ) => Promise<VerifiedUsBroker>;
  getAdapter?: (broker: UsExecutableBrokerId) => UsBrokerExecutionAdapter<any>;
  assertLiveAllowed?: (
    userId: string,
    broker: UsExecutableBrokerId,
  ) => Promise<void>;
  assertNotHalted?: (scopes: KillSwitchScope[]) => Promise<void>;
  checkSession?: (now?: Date) => { allowed: boolean; reason?: string };
  recordAudit?: typeof recordRebalanceAuditEvent;
}

export type UsBatchReconcileOutcome =
  | 'COMPLETED'
  | 'RECOVERY_REQUIRED'
  | 'SELL_IN_FLIGHT'
  | 'BUY_IN_FLIGHT'
  | 'SKIPPED';

export function storedUsBatchMode(batch: Record<string, any>): UsBatchExecutionMode {
  const mode = String(batch.execution_mode || batch.environment || '').trim().toUpperCase();
  if (mode !== 'PAPER' && mode !== 'LIVE') {
    throw new Error(`US_BATCH_EXECUTION_MODE_INVALID: ${mode || 'missing'}`);
  }
  return mode;
}

/** The broker recorded on the batch. Legacy rows default to Alpaca. */
export function storedUsBatchBroker(batch: Record<string, any>): UsExecutableBrokerId {
  const broker = String(batch.broker || 'ALPACA').trim().toUpperCase();
  if (broker !== 'ALPACA' && broker !== 'SCHWAB' && broker !== 'TRADIER' && broker !== 'PUBLIC') {
    throw new Error(`US_BATCH_BROKER_INVALID: ${broker || 'missing'}`);
  }
  return broker;
}

async function markRecovery(
  batch: Record<string, any>,
  serviceClient: any,
  nowIso: string,
  reason: string,
  dependencies: UsBatchReconcileDependencies,
): Promise<'RECOVERY_REQUIRED'> {
  const { error: batchUpdateError } = await serviceClient
    .from('us_paper_rebalance_batches')
    .update({ status: 'RECONCILIATION_REQUIRED', updated_at: nowIso })
    .eq('id', batch.id);
  if (batchUpdateError) {
    throw new Error(`US_BATCH_STATE_PERSIST_FAILED: ${batchUpdateError.message}`);
  }
  await (dependencies.recordAudit || recordRebalanceAuditEvent)({
    runId: batch.id,
    userId: batch.user_id,
    market: 'US',
    eventType: 'NEEDS_RECOVERY',
    payload: { reason },
  });
  return 'RECOVERY_REQUIRED';
}

/**
 * Reconcile one persisted US async batch. Credentials are resolved from the
 * batch's stored execution mode and broker; secrets are never persisted on
 * the batch.
 */
export async function reconcileUsInFlightBatch(
  batch: Record<string, any>,
  dependencies: UsBatchReconcileDependencies,
): Promise<UsBatchReconcileOutcome> {
  const { serviceClient } = dependencies;
  const now = dependencies.now || new Date();
  const nowIso = now.toISOString();
  const mode = storedUsBatchMode(batch);
  const broker = storedUsBatchBroker(batch);

  const worker = usWorkerToken('us-reconciler');
  const claimed = await claimUsBatch(serviceClient, batch.id, worker, nowIso);
  if (!claimed) {
    // Another worker owns this batch right now. Nothing is submitted.
    return 'SKIPPED';
  }

  try {
    return await reconcileClaimedBatch(batch, dependencies, mode, broker, now, nowIso);
  } finally {
    await releaseUsBatchClaim(serviceClient, batch.id, worker, nowIso);
  }
}

async function reconcileClaimedBatch(
  batch: Record<string, any>,
  dependencies: UsBatchReconcileDependencies,
  mode: UsBatchExecutionMode,
  broker: UsExecutableBrokerId,
  now: Date,
  nowIso: string,
): Promise<UsBatchReconcileOutcome> {
  const { serviceClient } = dependencies;

  const requireBroker = dependencies.requireBroker || requireVerifiedUsBroker;
  const getAdapter = dependencies.getAdapter || getUsBrokerAdapter;

  let verified: VerifiedUsBroker;
  if (mode === 'LIVE') {
    if (dependencies.assertLiveAllowed) {
      await dependencies.assertLiveAllowed(batch.user_id, broker);
    } else {
      await assertUsLiveExecutionAllowed(batch.user_id, {}, broker);
    }
    verified = await requireBroker(batch.user_id, broker, mode);
  } else {
    verified = await requireBroker(batch.user_id, broker, mode);
  }
  const credentials = verified.credentials;

  if (batch.broker_account_id && String(batch.broker_account_id) !== String(verified.accountId)) {
    throw new Error('US_BATCH_BROKER_ACCOUNT_MISMATCH');
  }

  const { data: legs } = await serviceClient
    .from('us_paper_rebalance_legs')
    .select('*')
    .eq('batch_id', batch.id);
  if (!legs || legs.length === 0) {
    return markRecovery(
      batch,
      serviceClient,
      nowIso,
      'No rebalance legs found for the persisted US batch',
      dependencies,
    );
  }

  const sellLegs = legs.filter((leg: any) => String(leg.side).toLowerCase() === 'sell');
  const buyLegs = legs.filter((leg: any) => String(leg.side).toLowerCase() === 'buy');
  const adapter = getAdapter(broker);

  // ── Stage 1: submit never-attempted sells, then confirm every sell filled ──
  //
  // A crashed engine can leave a reserved batch whose sell legs were never
  // attempted. Those legs are safe to submit: the submission attempt is
  // recorded atomically, so a leg that was already attempted keeps its
  // marker and is never submitted again.
  const assertNotHalted = dependencies.assertNotHalted || assertSystemNotHalted;
  const sessionState = (dependencies.checkSession || checkUsMarketSession)(now);

  for (const sell of sellLegs) {
    if (sell.status === 'FILLED' || sell.broker_order_id) continue;
    // The leg was attempted but never produced a broker order id: the broker
    // outcome is unknown, so it is reconciled by an operator, never resent.
    if (sell.submission_started_at) {
      return markRecovery(
        batch,
        serviceClient,
        nowIso,
        `Stage 1 sell order ${sell.symbol} has an unknown broker outcome and was not resubmitted`,
        dependencies,
      );
    }
    if (!sessionState.allowed) return 'SELL_IN_FLIGHT';

    const decisionPrice = Number(sell.evidence?.decision_price_usd);
    if (!Number.isFinite(decisionPrice) || decisionPrice <= 0) {
      return markRecovery(
        batch,
        serviceClient,
        nowIso,
        `Stage 1 sell order ${sell.symbol} has no usable decision price evidence`,
        dependencies,
      );
    }

    const ownsSubmission = await markUsLegSubmissionStarted(
      serviceClient,
      sell.id,
      batch.id,
      nowIso,
    );
    if (!ownsSubmission) {
      // Another worker started this submission. It is reconciled, not resent.
      return markRecovery(
        batch,
        serviceClient,
        nowIso,
        `Stage 1 sell order ${sell.symbol} is already being submitted`,
        dependencies,
      );
    }

    try {
      const sellOrder = await adapter.submitOrder(credentials, {
        symbol: sell.symbol,
        side: 'SELL',
        type: 'LIMIT',
        timeInForce: 'DAY',
        clientOrderId: sell.client_order_id,
        quantity: Number(sell.quantity),
        limitPrice: calculateLimitCollar({ side: 'sell', decisionPrice }),
      });
      const { error: legUpdateError } = await serviceClient
        .from('us_paper_rebalance_legs')
        .update({
          broker_order_id: sellOrder.id,
          status: sellOrder.normalizedStatus === 'FILLED' ? 'FILLED' : 'SUBMITTING',
          updated_at: nowIso,
        })
        .eq('id', sell.id);
      if (legUpdateError) {
        throw new Error(`US_LEG_STATE_PERSIST_FAILED: ${legUpdateError.message}`);
      }
    } catch (sellError: any) {
      return markRecovery(
        batch,
        serviceClient,
        nowIso,
        `Stage 1 sell order ${sell.symbol} could not be submitted: ${sellError?.message || 'unknown error'}`,
        dependencies,
      );
    }
  }

  // The submission attempt may have persisted a broker order id, so the legs
  // are re-read before their broker state is confirmed.
  const { data: refreshedLegs } = await serviceClient
    .from('us_paper_rebalance_legs')
    .select('*')
    .eq('batch_id', batch.id);
  const currentSellLegs = (refreshedLegs || sellLegs).filter((leg: any) => String(leg.side).toLowerCase() === 'sell');

  let allSellsFilled = true;
  for (const sell of currentSellLegs) {
    if (sell.status === 'FILLED') continue;
    if (!sell.broker_order_id) {
      allSellsFilled = false;
      continue;
    }

    const brokerOrder = await adapter
      .getOrderById(credentials, sell.broker_order_id)
      .catch(() => null);
    if (!brokerOrder) {
      allSellsFilled = false;
      continue;
    }
    if (brokerOrder.normalizedStatus === 'FILLED') {
      const { error: legUpdateError } = await serviceClient
        .from('us_paper_rebalance_legs')
        .update({ status: 'FILLED', updated_at: nowIso })
        .eq('id', sell.id);
      if (legUpdateError) {
        throw new Error(`US_LEG_STATE_PERSIST_FAILED: ${legUpdateError.message}`);
      }
    } else if (
      brokerOrder.normalizedStatus === 'REJECTED' ||
      brokerOrder.normalizedStatus === 'CANCELED' ||
      brokerOrder.normalizedStatus === 'EXPIRED'
    ) {
      return markRecovery(
        batch,
        serviceClient,
        nowIso,
        `Stage 1 sell order ${sell.symbol} reached terminal status ${brokerOrder.normalizedStatus}`,
        dependencies,
      );
    } else {
      allSellsFilled = false;
    }
  }

  if (!allSellsFilled) return 'SELL_IN_FLIGHT';

  await assertNotHalted(['GLOBAL', 'US', broker]);
  if (!sessionState.allowed) return 'SELL_IN_FLIGHT';

  // ── Stage 2: re-validate account state, risk, budget, and price evidence ───
  //
  // A cron pass can run long after the plan was approved, so the Stage 2 buy
  // leg is re-checked against live broker evidence instead of the stale
  // preview snapshot.
  const pendingBuyLegs = buyLegs.filter((leg: any) => leg.status !== 'FILLED' && !leg.broker_order_id);
  const decisionPriceBySymbol = new Map<string, number>();

  // A buy leg that was attempted but never produced a broker order id has an
  // unknown broker outcome: it is reconciled by an operator, never resent.
  const ambiguousBuyLeg = pendingBuyLegs.find((leg: any) => leg.submission_started_at);
  if (ambiguousBuyLeg) {
    return markRecovery(
      batch,
      serviceClient,
      nowIso,
      `Stage 2 buy order ${ambiguousBuyLeg.symbol} has an unknown broker outcome and was not resubmitted`,
      dependencies,
    );
  }

  if (pendingBuyLegs.length > 0) {
    const account = await adapter.getAccountState(credentials).catch(() => null);
    if (!account) {
      return markRecovery(
        batch,
        serviceClient,
        nowIso,
        'Stage 2 could not confirm the broker account state',
        dependencies,
      );
    }
    if (account.tradingBlocked) {
      return markRecovery(
        batch,
        serviceClient,
        nowIso,
        `Trading is blocked on the ${broker} account`,
        dependencies,
      );
    }

    const equity = Number(account.equity || 0);
    const daytradeCount = Number(account.daytradeCount || 0);
    if ((account.patternDayTrader || daytradeCount >= 3) && equity < 25000) {
      return markRecovery(
        batch,
        serviceClient,
        nowIso,
        `FINRA Rule 4210 PDT Guard: equity $${equity.toFixed(2)} is below the $25,000 minimum`,
        dependencies,
      );
    }

    let requiredBuyNotional = 0;
    for (const buy of pendingBuyLegs) {
      const quote = await adapter.getDecisionQuote(credentials, buy.symbol).catch(() => null);
      const ask = Number(quote?.ask);
      if (!quote || !Number.isFinite(ask) || ask <= 0) {
        return markRecovery(
          batch,
          serviceClient,
          nowIso,
          `Fresh decision quote evidence is unavailable for Stage 2 buy order (${buy.symbol})`,
          dependencies,
        );
      }
      decisionPriceBySymbol.set(String(buy.symbol), ask);
      requiredBuyNotional += Number(buy.quantity || 0) * ask;
    }

    const isCashAccount = String(account.accountType || '').toLowerCase() === 'cash';
    const availableBuyPower = isCashAccount
      ? Number(account.nonMarginableBuyingPower ?? account.cash ?? 0)
      : Number(account.buyingPower ?? account.cash ?? 0);
    if (requiredBuyNotional > availableBuyPower * 1.005) {
      return markRecovery(
        batch,
        serviceClient,
        nowIso,
        `Insufficient settled buying power for Stage 2 buys: required $${requiredBuyNotional.toFixed(2)}, available $${availableBuyPower.toFixed(2)}`,
        dependencies,
      );
    }
  }

  // ── Stage 2: submit the pending buy legs ───────────────────────────────────
  let buySubmissionFailed = false;
  for (const buy of buyLegs) {
    if (buy.status === 'FILLED' || buy.broker_order_id) continue;
    // A leg that was attempted but never produced a broker order id has an
    // unknown broker outcome: it is reconciled, never resubmitted.
    if (buy.submission_started_at) {
      return markRecovery(
        batch,
        serviceClient,
        nowIso,
        `Stage 2 buy order ${buy.symbol} has an unknown broker outcome and was not resubmitted`,
        dependencies,
      );
    }
    const decisionPrice = decisionPriceBySymbol.get(String(buy.symbol))
      ?? Number(buy.evidence?.decision_price_usd);
    if (!Number.isFinite(decisionPrice) || decisionPrice <= 0) {
      return markRecovery(
        batch,
        serviceClient,
        nowIso,
        `Missing decision price evidence for Stage 2 buy order (${buy.symbol})`,
        dependencies,
      );
    }
    const limitPrice = calculateLimitCollar({ side: 'buy', decisionPrice });
    const intent: UsBrokerOrderIntent = {
      symbol: buy.symbol,
      side: 'BUY',
      type: 'LIMIT',
      timeInForce: 'DAY',
      clientOrderId: buy.client_order_id,
      quantity: Number(buy.quantity),
      limitPrice,
    };

    // The submission attempt is recorded atomically before the broker is
    // contacted, so no second worker can submit the same leg.
    const ownsSubmission = await markUsLegSubmissionStarted(
      serviceClient,
      buy.id,
      batch.id,
      nowIso,
    );
    if (!ownsSubmission) {
      return markRecovery(
        batch,
        serviceClient,
        nowIso,
        `Stage 2 buy order ${buy.symbol} is already being submitted`,
        dependencies,
      );
    }

    try {
      const buyOrder = await adapter.submitOrder(credentials, intent);
      const { error: legUpdateError } = await serviceClient
        .from('us_paper_rebalance_legs')
        .update({
          broker_order_id: buyOrder.id,
          status: buyOrder.normalizedStatus === 'FILLED' ? 'FILLED' : 'SUBMITTING',
          updated_at: nowIso,
        })
        .eq('id', buy.id);
      if (legUpdateError) {
        throw new Error(`The broker order was submitted but its leg could not be persisted: ${legUpdateError.message}`);
      }
    } catch (buyError: any) {
      buySubmissionFailed = true;
      const unknownSubmission = /SUBMISSION_UNKNOWN/i.test(String(buyError?.code || ''))
        || /SUBMISSION_UNKNOWN/i.test(String(buyError?.message || ''));
      await serviceClient
        .from('us_paper_rebalance_legs')
        .update({
          status: unknownSubmission ? 'RECONCILIATION_REQUIRED' : 'FAILED',
          error_message: buyError?.message || 'Stage 2 buy submission failed',
          updated_at: nowIso,
        })
        .eq('id', buy.id);
    }
  }

  if (buySubmissionFailed) {
    return markRecovery(
      batch,
      serviceClient,
      nowIso,
      'One or more Stage 2 buy orders failed to submit during cron reconciliation',
      dependencies,
    );
  }

  // ── Stage 2 completion: a submitted order is not a fill ────────────────────
  const { data: currentLegs } = await serviceClient
    .from('us_paper_rebalance_legs')
    .select('*')
    .eq('batch_id', batch.id);
  const currentBuyLegs = (currentLegs || []).filter((leg: any) => String(leg.side).toLowerCase() === 'buy');

  let allBuysFilled = currentBuyLegs.every((leg: any) => leg.status === 'FILLED');
  if (!allBuysFilled) {
    for (const buy of currentBuyLegs) {
      if (buy.status === 'FILLED' || !buy.broker_order_id) continue;
      const brokerOrder = await adapter
        .getOrderById(credentials, buy.broker_order_id)
        .catch(() => null);
      if (!brokerOrder) continue;
      if (brokerOrder.normalizedStatus === 'FILLED') {
        await serviceClient
          .from('us_paper_rebalance_legs')
          .update({ status: 'FILLED', updated_at: nowIso })
          .eq('id', buy.id);
      } else if (
        brokerOrder.normalizedStatus === 'REJECTED' ||
        brokerOrder.normalizedStatus === 'CANCELED' ||
        brokerOrder.normalizedStatus === 'EXPIRED'
      ) {
        return markRecovery(
          batch,
          serviceClient,
          nowIso,
          `Stage 2 buy order ${buy.symbol} reached terminal status ${brokerOrder.normalizedStatus}`,
          dependencies,
        );
      }
    }

    const { data: confirmedLegs } = await serviceClient
      .from('us_paper_rebalance_legs')
      .select('*')
      .eq('batch_id', batch.id);
    allBuysFilled = (confirmedLegs || [])
      .filter((leg: any) => String(leg.side).toLowerCase() === 'buy')
      .every((leg: any) => leg.status === 'FILLED');
  }

  if (!allBuysFilled) {
    const { error: batchUpdateError } = await serviceClient
      .from('us_paper_rebalance_batches')
      .update({ status: 'BUY_IN_FLIGHT', updated_at: nowIso })
      .eq('id', batch.id);
    if (batchUpdateError) {
      throw new Error(`US_BATCH_STATE_PERSIST_FAILED: ${batchUpdateError.message}`);
    }
    return 'BUY_IN_FLIGHT';
  }

  const { error: completionError } = await serviceClient
    .from('us_paper_rebalance_batches')
    .update({ status: 'COMPLETED', updated_at: nowIso })
    .eq('id', batch.id);
  if (completionError) {
    throw new Error(`US_BATCH_STATE_PERSIST_FAILED: ${completionError.message}`);
  }
  await (dependencies.recordAudit || recordRebalanceAuditEvent)({
    runId: batch.id,
    userId: batch.user_id,
    market: 'US',
    eventType: 'REBALANCE_COMPLETED',
    payload: {
      batch_id: batch.id,
      reconciled_by_cron: true,
      execution_mode: mode,
      broker,
    },
  });
  return 'COMPLETED';
}
