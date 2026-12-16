/**
 * src/lib/execution/us-async-rebalancer.ts
 *
 * Production Async US Rebalance Execution Orchestrator (Paper & Live).
 * Implements:
 * 1. PostgreSQL account-level advisory lock via `us_paper_rebalance_reserve` RPC
 * 2. Pre-flight market hours and 5-minute auction window guards
 * 3. FINRA Rule 4210 PDT ($25,000 equity) & Cash Account T+1 GFV protection
 * 4. Marketable LIMIT collars (e.g. ±0.35%) over raw market orders
 * 5. Deterministic idempotent client_order_id generation
 * 6. Bounded 10s fast-path poll with 202 async handoff to reconciler cron
 * 7. Date-effective regulatory fee deductions (SEC Sec 31 + FINRA TAF)
 *
 * The engine is broker-neutral: every account read and every order submission
 * goes through the `UsBrokerExecutionAdapter` contract resolved from the
 * broker recorded on the persisted batch. A batch can therefore never be
 * executed through a broker other than the one that produced its approval
 * evidence.
 */

import { createServiceClient } from '@/lib/supabase/service';
import { getUsAutomationSettings } from '@/lib/us-execution-client';
import { assertTradingAllowed } from '@/lib/pretrade-safety-gate';
import { assertSystemNotHalted, assertCorporateActionDriftSanity, recordRebalanceAuditEvent } from '@/lib/portfolio/system-guard';
import type { KillSwitchScope } from '@/types/rebalance-state-machine';
import { checkUsMarketSession, calculateLimitCollar, assertUsOrderSafety } from './us-session-guard';
import { calculateMarketFees } from './fee-calculator';
import {
  getUsBrokerAdapter,
  type UsBrokerExecutionAdapter,
  type UsBrokerOrderIntent,
  type UsBrokerOrderStatus,
  type UsExecutableBrokerId,
} from './us-broker-adapter';
import { requireVerifiedUsBroker, type VerifiedUsBroker } from './us-broker-verification';
import {
  claimUsBatch,
  markUsLegSubmissionStarted,
  releaseUsBatchClaim as releaseSharedUsBatchClaim,
  usWorkerToken,
} from './us-rebalance-claims';

export type UsExecutionMode = 'PAPER' | 'LIVE';

export class UsRebalanceExecutionError extends Error {
  constructor(readonly code: string, message: string, readonly status = 409) {
    super(message);
    this.name = 'UsRebalanceExecutionError';
  }
}

export interface AsyncRebalanceInput {
  userId: string;
  planId: string;
  planHash: string;
  stateVersion: number;
  /** PAPER remains the backward-compatible default. */
  mode?: UsExecutionMode;
  /** Broker that owns the plan. Defaults to ALPACA for legacy callers. */
  broker?: UsExecutableBrokerId;
  /** Opt-in to 23x5 US extended/overnight hours (LIMIT-only). Defaults to false (Core RTH). */
  allowExtendedHours?: boolean;
}

function isPermanentBrokerRejection(err: any): boolean {
  const status = Number(err?.status ?? err?.statusCode ?? 0);
  if (status === 403 || status === 422) return true;
  const msg = String(err?.message || err?.code || '').toLowerCase();
  return (
    msg.includes('pdt') ||
    msg.includes('pattern day') ||
    msg.includes('insufficient') ||
    msg.includes('trading_blocked') ||
    msg.includes('account_blocked') ||
    msg.includes('restricted') ||
    msg.includes('margin call') ||
    msg.includes('not fractionable') ||
    msg.includes('forbidden')
  );
}

async function pauseUserAutomationOnRejection(
  serviceClient: any,
  userId: string,
  broker: string,
  reason: string,
): Promise<void> {
  try {
    await serviceClient
      .from('us_automation_settings')
      .update({
        enabled: false,
        paused_reason: `BROKER_REJECTION_CIRCUIT_BREAKER (${broker}): ${reason}`.slice(0, 500),
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId);
  } catch {
    // Best-effort pause; failure does not mask the rejection
  }
}

export interface UsLiveExecutionGateDependencies {
  getSettings?: typeof getUsAutomationSettings;
  assertTradingAllowed?: typeof assertTradingAllowed;
}

/**
 * Fail-closed gates that are required before any LIVE US order can be
 * submitted or reconciled. The verified LIVE broker credential check is
 * performed separately by the caller so it can reuse the resolved credential.
 */
export async function assertUsLiveExecutionAllowed(
  userId: string,
  dependencies: UsLiveExecutionGateDependencies = {},
  broker: UsExecutableBrokerId = 'ALPACA',
): Promise<void> {
  if (process.env.ALLOW_US_LIVE_REBALANCE !== 'true') {
    throw new UsRebalanceExecutionError(
      'LIVE_REBALANCE_DISABLED',
      'US live-capital rebalance execution is disabled by the deployment kill switch.',
      403,
    );
  }

  const settings = await (dependencies.getSettings || getUsAutomationSettings)(userId, broker);
  if (settings.enabled !== true) {
    throw new UsRebalanceExecutionError(
      'LIVE_AUTOMATION_NOT_CONFIRMED',
      'US automated live execution requires both automatic execution and explicit live-capital confirmation to be enabled.',
      403,
    );
  }

  // A PAPER-connected account must never satisfy a LIVE execution gate, even
  // when the stored automation settings claim live execution is enabled.
  if (settings.isPaper !== false) {
    throw new UsRebalanceExecutionError(
      'LIVE_ACCOUNT_REQUIRED',
      'US live-capital rebalance execution requires a verified LIVE broker account.',
      403,
    );
  }

  await (dependencies.assertTradingAllowed || assertTradingAllowed)(userId);
}

export interface AsyncRebalanceOutput {
  status: 'COMPLETED' | 'SELL_IN_FLIGHT' | 'BUY_IN_FLIGHT' | 'NEEDS_RECOVERY';
  runId: string;
  asyncHandoff: boolean;
  message: string;
  filledLegsCount?: number;
  totalSellsCount?: number;
}

/** Injectable collaborators so the engine can be unit tested without a broker. */
export interface UsAsyncRebalanceDependencies {
  requireBroker?: (
    userId: string,
    broker: UsExecutableBrokerId,
    mode: UsExecutionMode,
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

const TERMINAL_ORDER_STATUSES: ReadonlySet<UsBrokerOrderStatus> = new Set([
  'REJECTED',
  'CANCELED',
  'EXPIRED',
]);

function isTerminalFailure(status: UsBrokerOrderStatus): boolean {
  return TERMINAL_ORDER_STATUSES.has(status);
}

/**
 * Detects a submission whose broker outcome is unknown.
 *
 * The broker may have accepted the order even though no order id was
 * confirmed, so the leg must be reconciled instead of being reported as a
 * clean failure (which would invite a duplicate order).
 */
function isSubmissionUnknown(error: unknown): boolean {
  const candidate = error as { code?: unknown; message?: unknown } | null;
  const code = String(candidate?.code || '');
  const message = String(candidate?.message || '');
  return /SUBMISSION_UNKNOWN/i.test(code) || /SUBMISSION_UNKNOWN/i.test(message);
}

/**
 * Persists a batch status transition.
 *
 * A failed write is never ignored: an unconfirmed batch state would let the
 * reconciler and the dispatch route disagree about what happened.
 */
async function persistBatchStatus(
  serviceClient: ReturnType<typeof createServiceClient>,
  batchId: string,
  status: string,
): Promise<void> {
  const { error } = await serviceClient
    .from('us_paper_rebalance_batches')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', batchId);
  if (error) {
    throw new UsRebalanceExecutionError(
      'BATCH_STATE_PERSIST_FAILED',
      `The rebalance batch status could not be persisted (${status}): ${error.message}`,
      503,
    );
  }
}

/**
 * Releases the execution claim on a batch.
 *
 * A failed release is not fatal: the lease expires on its own, so a stuck
 * claim can never block the batch forever.
 */
async function releaseUsBatchClaim(
  serviceClient: ReturnType<typeof createServiceClient>,
  batchId: string,
  worker: string,
  nowIso: string,
): Promise<void> {
  await releaseSharedUsBatchClaim(serviceClient, batchId, worker, nowIso);
}

export async function executeUsAsyncRebalance(
  input: AsyncRebalanceInput,
  dependencies: UsAsyncRebalanceDependencies = {},
): Promise<AsyncRebalanceOutput> {
  const { userId, planId, planHash, stateVersion } = input;
  const mode: UsExecutionMode = input.mode ?? 'PAPER';
  const broker: UsExecutableBrokerId = input.broker ?? 'ALPACA';
  if (mode !== 'PAPER' && mode !== 'LIVE') {
    throw new UsRebalanceExecutionError(
      'EXECUTION_MODE_INVALID',
      'US rebalance execution mode must be PAPER or LIVE. No order was dispatched.',
      422,
    );
  }
  if (broker !== 'ALPACA' && broker !== 'SCHWAB' && broker !== 'TRADIER' && broker !== 'IBKR' && broker !== 'PUBLIC') {
    throw new UsRebalanceExecutionError(
      'BROKER_INVALID',
      `US rebalance execution broker must be ALPACA, SCHWAB, TRADIER, IBKR, or PUBLIC. No order was dispatched.`,
      422,
    );
  }
  const now = new Date();

  const requireBroker = dependencies.requireBroker || requireVerifiedUsBroker;
  const getAdapter = dependencies.getAdapter || getUsBrokerAdapter;
  const assertNotHalted = dependencies.assertNotHalted || assertSystemNotHalted;
  const checkSession = dependencies.checkSession || checkUsMarketSession;
  const recordAudit = dependencies.recordAudit || recordRebalanceAuditEvent;

  // 1. Safety Gate: mode-specific opt-ins and kill-switches. LIVE gates run
  // before reserving a batch so a blocked request leaves no execution intent.
  if (mode === 'LIVE') {
    if (dependencies.assertLiveAllowed) {
      await dependencies.assertLiveAllowed(userId, broker);
    } else {
      await assertUsLiveExecutionAllowed(userId, {}, broker);
    }
  }
  await assertNotHalted(['GLOBAL', 'US', broker]);

  // 2. Safety Gate: Regular Market Hours & Auction Window (or opt-in 23x5 extended hours)
  const allowExtendedHours = Boolean(input.allowExtendedHours);
  const session = checkSession(now, { allowExtendedHours });
  if (!session.allowed) {
    throw new UsRebalanceExecutionError(
      'MARKET_SESSION_HALT',
      session.reason || 'Trading outside approved market window.',
      422
    );
  }

  // 3. Verify the selected broker environment before mutating reservation
  // state. LIVE verification is deliberately after every LIVE opt-in gate.
  const verified = await requireBroker(userId, broker, mode);
  const credentials = verified.credentials;

  // 4. Acquire Advisory Lock and Reserve Intent in Supabase
  const serviceClient = createServiceClient();
  const { data: batch, error: reserveError } = await serviceClient.rpc('us_paper_rebalance_reserve', {
    p_user_id: userId,
    p_plan_id: planId,
    p_plan_hash: planHash,
    p_expected_version: stateVersion,
    p_now: now.toISOString(),
    p_execution_mode: mode,
    p_broker: broker,
  });

  if (reserveError || !batch) {
    throw new UsRebalanceExecutionError(
      'RESERVATION_FAILED',
      reserveError?.message || 'Could not acquire account advisory lock or reserve rebalance batch.',
      409
    );
  }

  // 5. Claim the batch before any broker call.
  //
  // The claim lease is what keeps the cron reconciler and a concurrent
  // dispatch from submitting against the same batch. A lost race is refused
  // instead of retried, so a live order can never be placed twice.
  const worker = usWorkerToken('us-engine');
  let claimed = false;
  try {
    claimed = await claimUsBatch(serviceClient, batch.id, worker, now.toISOString(), { owner: true });
  } catch (claimError: any) {
    throw new UsRebalanceExecutionError(
      'BATCH_CLAIM_FAILED',
      `The rebalance batch could not be claimed: ${claimError?.message || 'unknown error'}. No order was dispatched.`,
      503,
    );
  }
  if (!claimed) {
    throw new UsRebalanceExecutionError(
      'BATCH_IN_PROGRESS',
      'Another worker is already executing this rebalance batch. No order was dispatched.',
      409,
    );
  }

  try {
    return await executeReservedUsRebalance({
      dependencies,
      userId,
      mode,
      broker,
      now,
      serviceClient,
      batch,
      verified,
    });
  } finally {
    await releaseUsBatchClaim(serviceClient, batch.id, worker, now.toISOString());
  }
}

interface ReservedUsRebalanceContext {
  dependencies: UsAsyncRebalanceDependencies;
  userId: string;
  mode: UsExecutionMode;
  broker: UsExecutableBrokerId;
  now: Date;
  serviceClient: ReturnType<typeof createServiceClient>;
  batch: any;
  verified: VerifiedUsBroker;
}

/**
 * Runs the reserved batch: account checks, Stage 1 sells, Stage 2 buys and the
 * final fill confirmation. The caller owns the claim lease.
 */
async function executeReservedUsRebalance(
  context: ReservedUsRebalanceContext,
): Promise<AsyncRebalanceOutput> {
  const { dependencies, userId, mode, broker, now, serviceClient, batch, verified } = context;
  const credentials = verified.credentials;
  const getAdapter = dependencies.getAdapter || getUsBrokerAdapter;
  const recordAudit = dependencies.recordAudit || recordRebalanceAuditEvent;
  // The broker and the mode are bound to the persisted batch and must agree
  // with the requested execution context.
  const storedMode = String(batch.environment || batch.execution_mode || mode).toUpperCase();
  if (storedMode !== mode) {
    throw new UsRebalanceExecutionError(
      'EXECUTION_MODE_MISMATCH',
      `The reserved rebalance batch is ${storedMode}, not ${mode}. No order was dispatched.`,
      409,
    );
  }

  const storedBroker = String(batch.broker || broker).toUpperCase();
  if (storedBroker !== broker) {
    throw new UsRebalanceExecutionError(
      'BROKER_MISMATCH',
      `The reserved rebalance batch belongs to ${storedBroker}, not ${broker}. No order was dispatched.`,
      409,
    );
  }

  if (batch.broker_account_id && String(batch.broker_account_id) !== String(verified.accountId)) {
    throw new UsRebalanceExecutionError(
      'BROKER_ACCOUNT_MISMATCH',
      `The verified ${broker} account does not match the account stored on the rebalance batch.`,
      409,
    );
  }

  const adapter = getAdapter(broker);
  const account = await adapter.getAccountState(credentials);

  if (account.tradingBlocked) {
    throw new UsRebalanceExecutionError(
      'ACCOUNT_TRADING_BLOCKED',
      `Trading is blocked on your ${broker} broker account.`,
      403,
    );
  }

  // FINRA Rule 4210 PDT Guard (reactive & proactive daytrade count)
  const equity = Number(account.equity || 0);
  const daytradeCount = Number(account.daytradeCount || 0);
  if ((account.patternDayTrader || daytradeCount >= 3) && equity < 25000) {
    throw new UsRebalanceExecutionError(
      'PDT_RULE_4210_VIOLATION',
      `FINRA Rule 4210 PDT Guard: Pattern day trading / >=3 day trades requires at least $25,000 equity (Current equity: $${equity.toFixed(2)}, daytrade_count: ${daytradeCount}).`,
      403
    );
  }

  // Cash Account T+1 GFV Check
  const isCashAccount = String(account.accountType || '').toLowerCase() === 'cash';
  const cash = Number(account.cash || 0);

  // 5. Fetch Reserved Batch Legs
  const { data: legs, error: legsError } = await serviceClient
    .from('us_paper_rebalance_legs')
    .select('*')
    .eq('batch_id', batch.id);

  if (legsError || !legs || legs.length === 0) {
    throw new UsRebalanceExecutionError('REBALANCE_LEGS_MISSING', 'No order legs found for reserved batch.', 404);
  }

  const sellLegs = legs.filter((l: any) => l.side.toLowerCase() === 'sell');
  const buyLegs = legs.filter((l: any) => l.side.toLowerCase() === 'buy');

  // Corporate action overnight price discontinuity sanity check when quote evidence includes previous_close_usd
  assertCorporateActionDriftSanity(
    legs.map((l: any) => ({
      symbol: l.symbol,
      previous_close_price: Number(l.evidence?.previous_close_usd || 0) || undefined,
      current_price: Number(l.evidence?.decision_price_usd || 0) || undefined,
    }))
  );

  // 6. Stage 1: Dispatch Sells with Marketable LIMIT Collars
  let sellSubmissionFailed = false;
  if (sellLegs.length > 0) {
    for (const leg of sellLegs) {
      // A retried request must reconcile an existing broker order rather than
      // submitting a second order with the same client_order_id.
      if (leg.broker_order_id) continue;
      // A leg that was already attempted but never received a broker order id
      // has an unknown broker outcome. It is never submitted again: the batch
      // is handed to reconciliation instead.
      if (leg.submission_started_at) {
        await persistBatchStatus(serviceClient, batch.id, 'RECONCILIATION_REQUIRED');
        await recordAudit({
          runId: batch.id,
          userId,
          market: 'US',
          eventType: 'NEEDS_RECOVERY',
          payload: {
            reason: `Stage 1 sell order for ${leg.symbol} has an unknown broker outcome`,
            leg_id: leg.id,
          },
        });
        return {
          status: 'NEEDS_RECOVERY',
          runId: batch.id,
          asyncHandoff: false,
          message: `Sell order for ${leg.symbol} has an unknown broker outcome. Rebalance paused for recovery.`,
        };
      }
      const rawPrice = leg.evidence?.decision_price_usd;
      const decisionPrice = Number(rawPrice);
      if (!Number.isFinite(decisionPrice) || decisionPrice <= 0) {
        throw new UsRebalanceExecutionError(
          'PRICE_EVIDENCE_MISSING',
          `Cannot execute sell order for ${leg.symbol}: valid decision price evidence is missing or zero.`,
          422
        );
      }
      const limitPrice = calculateLimitCollar({ side: 'sell', decisionPrice, collarPct: 0.35 });
      if (typeof assertUsOrderSafety === 'function') {
        assertUsOrderSafety({
          symbol: leg.symbol,
          side: 'SELL',
          orderType: 'LIMIT',
          quantity: Number(leg.quantity),
          decisionPrice,
          limitPrice,
        });
      }
      const intent: UsBrokerOrderIntent = {
        symbol: leg.symbol,
        side: 'SELL',
        type: 'LIMIT',
        timeInForce: 'DAY',
        clientOrderId: leg.client_order_id,
        quantity: Number(leg.quantity),
        limitPrice,
      };

      // The submission attempt is recorded atomically before the broker is
      // contacted, so no second worker can submit the same leg.
      const ownsSubmission = await markUsLegSubmissionStarted(
        serviceClient,
        leg.id,
        batch.id,
        new Date().toISOString(),
      );
      if (!ownsSubmission) {
        await persistBatchStatus(serviceClient, batch.id, 'RECONCILIATION_REQUIRED');
        return {
          status: 'NEEDS_RECOVERY',
          runId: batch.id,
          asyncHandoff: false,
          message: `Sell order for ${leg.symbol} is already being submitted. Rebalance paused for recovery.`,
        };
      }

      try {
        const orderResponse = await adapter.submitOrder(credentials, intent);

        const { error: legUpdateError } = await serviceClient
          .from('us_paper_rebalance_legs')
          .update({
            broker_order_id: orderResponse.id,
            status: orderResponse.normalizedStatus === 'FILLED' ? 'FILLED' : 'SUBMITTING',
            updated_at: new Date().toISOString(),
          })
          .eq('id', leg.id);
        if (legUpdateError) {
          throw new Error(`The broker order was submitted but its leg could not be persisted: ${legUpdateError.message}`);
        }
      } catch (orderErr: any) {
        sellSubmissionFailed = true;
        const unknownSubmission = isSubmissionUnknown(orderErr);
        const permanentRejection = !unknownSubmission && isPermanentBrokerRejection(orderErr);
        if (permanentRejection) {
          await pauseUserAutomationOnRejection(serviceClient, userId, broker, orderErr?.message || 'Permanent broker rejection');
        }
        await serviceClient
          .from('us_paper_rebalance_legs')
          .update({
            status: unknownSubmission ? 'RECONCILIATION_REQUIRED' : 'FAILED',
            error_message: orderErr?.message || `${broker} sell order submission failed`,
            updated_at: new Date().toISOString(),
          })
          .eq('id', leg.id);
        if (permanentRejection) {
          await persistBatchStatus(serviceClient, batch.id, 'FAILED');
          await recordAudit({
            runId: batch.id,
            userId,
            market: 'US',
            eventType: 'NEEDS_RECOVERY',
            payload: {
              reason: `Permanent ${broker} rejection halted auto-rebalance loop`,
              symbol: leg.symbol,
              error: orderErr?.message || 'Broker rejection',
            },
          });
          throw new UsRebalanceExecutionError(
            'BROKER_PERMANENT_REJECTION',
            `Broker rejected ${leg.symbol} sell order (${orderErr?.message || broker}). Auto-rebalance paused to prevent retry loops.`,
            422,
          );
        }
      }
    }

    if (sellSubmissionFailed) {
      await persistBatchStatus(serviceClient, batch.id, 'RECONCILIATION_REQUIRED');
      await recordAudit({
        runId: batch.id,
        userId,
        market: 'US',
        eventType: 'NEEDS_RECOVERY',
        payload: { reason: `One or more Stage 1 sell orders failed to submit to ${broker}` },
      });
      return {
        status: 'NEEDS_RECOVERY',
        runId: batch.id,
        asyncHandoff: false,
        message: 'One or more Stage 1 sell orders failed to submit. Rebalance paused for recovery.',
      };
    }

    await recordAudit({
      runId: batch.id,
      userId,
      market: 'US',
      eventType: 'STAGE_1_SELL_SUBMITTED',
      payload: {
        batch_id: batch.id,
        broker,
        sell_legs_count: sellLegs.length,
      },
    });

    // 7. Fast-Path Bounded Poll (Max 10 seconds inside HTTP request)
    const pollDeadline = Date.now() + 10_000;
    let allSellsFilled = false;

    while (Date.now() < pollDeadline) {
      const { data: updatedSellLegs } = await serviceClient
        .from('us_paper_rebalance_legs')
        .select('*')
        .eq('batch_id', batch.id)
        .eq('side', 'sell');

      const filledCount = updatedSellLegs?.filter((l: any) => l.status === 'FILLED').length || 0;
      if (filledCount === sellLegs.length) {
        allSellsFilled = true;
        break;
      }

      // Check broker statuses
      for (const leg of (updatedSellLegs || [])) {
        if (leg.status !== 'FILLED' && leg.broker_order_id) {
          try {
            const polled = await adapter.getOrderById(credentials, leg.broker_order_id);
            if (polled.normalizedStatus === 'FILLED') {
              await serviceClient
                .from('us_paper_rebalance_legs')
                .update({ status: 'FILLED', updated_at: new Date().toISOString() })
                .eq('id', leg.id);
            } else if (isTerminalFailure(polled.normalizedStatus)) {
              await persistBatchStatus(serviceClient, batch.id, 'RECONCILIATION_REQUIRED');

              return {
                status: 'NEEDS_RECOVERY',
                runId: batch.id,
                asyncHandoff: false,
                message: `Sell order for ${leg.symbol} reached terminal status ${polled.normalizedStatus}. Rebalance paused for recovery.`,
              };
            }
          } catch {
            // Polling error, continue
          }
        }
      }

      await new Promise(r => setTimeout(r, 1000));
    }

    if (!allSellsFilled) {
      // 10s deadline elapsed: persist the in-flight state so the reconciler can
      // resume Stage 2 without guessing whether sells are still working.
      await persistBatchStatus(serviceClient, batch.id, 'SELL_IN_FLIGHT');
      return {
        status: 'SELL_IN_FLIGHT',
        runId: batch.id,
        asyncHandoff: true,
        message: 'Stage 1 sells are currently in flight. Background reconciler will advance to Stage 2 once filled.',
      };
    }
  }

  // 8. Stage 2: Deduct Dynamic Regulatory Fees and Submit Buys
  let realizedCash = cash;
  try {
    const freshAccount = await adapter.getAccountState(credentials);
    realizedCash = Number(freshAccount.nonMarginableBuyingPower ?? freshAccount.cash ?? 0);
  } catch {
    // Keep initial cash
  }

  // Deduct date-effective SEC Section 31 + FINRA TAF.
  //
  // Only sells that have not been submitted yet are charged: a sell that was
  // already executed is already reflected in the broker reported cash, and
  // charging it twice would understate the available buy power.
  const pendingSellLegs = sellLegs.filter((l: any) => !l.broker_order_id);
  const grossSellNotional = pendingSellLegs.reduce((sum: number, l: any) => sum + (l.quantity * Number(l.evidence?.decision_price_usd || 0)), 0);
  const totalSellShares = pendingSellLegs.reduce((sum: number, l: any) => sum + l.quantity, 0);

  const regulatoryFees = await calculateMarketFees({
    market: 'US',
    grossSellNotional,
    grossBuyNotional: 0,
    totalSellShares,
    tradeDate: now,
  });

  const availableBuyPower = Math.max(0, realizedCash - regulatoryFees.total_fee_deducted);

  if (buyLegs.length > 0) {
    // Only legs that still have to be placed are funded by this budget check.
    // A leg that already carries a broker order id was charged to the account
    // by the broker itself.
    const pendingBuyLegs = buyLegs.filter((l: any) => !l.broker_order_id);
    const requiredBuyNotional = pendingBuyLegs.reduce(
      (sum: number, l: any) => sum + Number(l.quantity || 0) * Number(l.evidence?.decision_price_usd || 0),
      0
    );
    if ((isCashAccount && availableBuyPower <= 0) || requiredBuyNotional > availableBuyPower * 1.005) {
      await persistBatchStatus(serviceClient, batch.id, 'RECONCILIATION_REQUIRED');
      await recordAudit({
        runId: batch.id,
        userId,
        market: 'US',
        eventType: 'NEEDS_RECOVERY',
        payload: {
          reason: 'Insufficient settled buying power after regulatory fees for Stage 2 buy legs',
          availableBuyPower,
          requiredBuyNotional,
          isCashAccount,
        },
      });
      throw new UsRebalanceExecutionError(
        'INSUFFICIENT_BUYING_POWER',
        `Insufficient buying power for Stage 2 buys: required $${requiredBuyNotional.toFixed(2)}, available $${availableBuyPower.toFixed(2)}.`,
        422
      );
    }

    let buySubmissionFailed = false;
    for (const leg of buyLegs) {
      // Stage 2 is idempotent: an already submitted leg is reconciled by the
      // cron and must not be sent again.
      if (leg.broker_order_id) continue;
      // An attempted leg without a broker order id has an unknown broker
      // outcome and is never submitted again.
      if (leg.submission_started_at) {
        await persistBatchStatus(serviceClient, batch.id, 'RECONCILIATION_REQUIRED');
        await recordAudit({
          runId: batch.id,
          userId,
          market: 'US',
          eventType: 'NEEDS_RECOVERY',
          payload: {
            reason: `Stage 2 buy order for ${leg.symbol} has an unknown broker outcome`,
            leg_id: leg.id,
          },
        });
        return {
          status: 'NEEDS_RECOVERY',
          runId: batch.id,
          asyncHandoff: false,
          message: `Buy order for ${leg.symbol} has an unknown broker outcome. Rebalance paused for recovery.`,
        };
      }
      const rawPrice = leg.evidence?.decision_price_usd;
      const decisionPrice = Number(rawPrice);
      if (!Number.isFinite(decisionPrice) || decisionPrice <= 0) {
        throw new UsRebalanceExecutionError(
          'PRICE_EVIDENCE_MISSING',
          `Cannot execute buy order for ${leg.symbol}: valid decision price evidence is missing or zero.`,
          422
        );
      }
      const limitPrice = calculateLimitCollar({ side: 'buy', decisionPrice, collarPct: 0.35 });
      if (typeof assertUsOrderSafety === 'function') {
        assertUsOrderSafety({
          symbol: leg.symbol,
          side: 'BUY',
          orderType: 'LIMIT',
          quantity: Number(leg.quantity),
          decisionPrice,
          limitPrice,
        });
      }
      const intent: UsBrokerOrderIntent = {
        symbol: leg.symbol,
        side: 'BUY',
        type: 'LIMIT',
        timeInForce: 'DAY',
        clientOrderId: leg.client_order_id,
        quantity: Number(leg.quantity),
        limitPrice,
      };

      // The submission attempt is recorded atomically before the broker is
      // contacted, so no second worker can submit the same leg.
      const ownsSubmission = await markUsLegSubmissionStarted(
        serviceClient,
        leg.id,
        batch.id,
        new Date().toISOString(),
      );
      if (!ownsSubmission) {
        await persistBatchStatus(serviceClient, batch.id, 'RECONCILIATION_REQUIRED');
        return {
          status: 'NEEDS_RECOVERY',
          runId: batch.id,
          asyncHandoff: false,
          message: `Buy order for ${leg.symbol} is already being submitted. Rebalance paused for recovery.`,
        };
      }

      try {
        const orderResponse = await adapter.submitOrder(credentials, intent);

        const { error: legUpdateError } = await serviceClient
          .from('us_paper_rebalance_legs')
          .update({
            broker_order_id: orderResponse.id,
            status: orderResponse.normalizedStatus === 'FILLED' ? 'FILLED' : 'SUBMITTING',
            updated_at: new Date().toISOString(),
          })
          .eq('id', leg.id);
        if (legUpdateError) {
          throw new Error(`The broker order was submitted but its leg could not be persisted: ${legUpdateError.message}`);
        }
      } catch (orderErr: any) {
        buySubmissionFailed = true;
        const unknownSubmission = isSubmissionUnknown(orderErr);
        const permanentRejection = !unknownSubmission && isPermanentBrokerRejection(orderErr);
        if (permanentRejection) {
          await pauseUserAutomationOnRejection(serviceClient, userId, broker, orderErr?.message || 'Permanent broker rejection');
        }
        await serviceClient
          .from('us_paper_rebalance_legs')
          .update({
            status: unknownSubmission ? 'RECONCILIATION_REQUIRED' : 'FAILED',
            error_message: orderErr?.message || `${broker} buy order submission failed`,
            updated_at: new Date().toISOString(),
          })
          .eq('id', leg.id);
        if (permanentRejection) {
          await persistBatchStatus(serviceClient, batch.id, 'FAILED');
          await recordAudit({
            runId: batch.id,
            userId,
            market: 'US',
            eventType: 'NEEDS_RECOVERY',
            payload: {
              reason: `Permanent ${broker} rejection halted auto-rebalance loop`,
              symbol: leg.symbol,
              error: orderErr?.message || 'Broker rejection',
            },
          });
          throw new UsRebalanceExecutionError(
            'BROKER_PERMANENT_REJECTION',
            `Broker rejected ${leg.symbol} buy order (${orderErr?.message || broker}). Auto-rebalance paused to prevent retry loops.`,
            422,
          );
        }
      }
    }

    if (buySubmissionFailed) {
      await persistBatchStatus(serviceClient, batch.id, 'RECONCILIATION_REQUIRED');
      await recordAudit({
        runId: batch.id,
        userId,
        market: 'US',
        eventType: 'NEEDS_RECOVERY',
        payload: { reason: `One or more Stage 2 buy orders failed to submit to ${broker}` },
      });
      return {
        status: 'NEEDS_RECOVERY',
        runId: batch.id,
        asyncHandoff: false,
        message: 'One or more Stage 2 buy orders failed to submit. Rebalance paused for recovery.',
      };
    }

    await recordAudit({
      runId: batch.id,
      userId,
      market: 'US',
      eventType: 'STAGE_2_BUY_SUBMITTED',
      payload: {
        batch_id: batch.id,
        broker,
        buy_legs_count: buyLegs.length,
        fees_deducted_usd: regulatoryFees.total_fee_deducted,
      },
    });
  }

  // 9. Confirm the broker actually filled the buy legs before the batch can be
  // reported as completed. A submitted order is not a fill.
  const { data: finalLegs } = await serviceClient
    .from('us_paper_rebalance_legs')
    .select('*')
    .eq('batch_id', batch.id);
  const finalBuyLegs = (finalLegs || []).filter((l: any) => String(l.side).toLowerCase() === 'buy');
  let allBuysFilled = finalBuyLegs.every((leg: any) => leg.status === 'FILLED');

  if (!allBuysFilled) {
    for (const leg of finalBuyLegs) {
      if (leg.status === 'FILLED' || !leg.broker_order_id) continue;
      try {
        const polled = await adapter.getOrderById(credentials, leg.broker_order_id);
        if (polled.normalizedStatus === 'FILLED') {
          await serviceClient
            .from('us_paper_rebalance_legs')
            .update({ status: 'FILLED', updated_at: new Date().toISOString() })
            .eq('id', leg.id);
        } else if (isTerminalFailure(polled.normalizedStatus)) {
          await persistBatchStatus(serviceClient, batch.id, 'RECONCILIATION_REQUIRED');
          await recordAudit({
            runId: batch.id,
            userId,
            market: 'US',
            eventType: 'NEEDS_RECOVERY',
            payload: { reason: `Buy order for ${leg.symbol} reached terminal status ${polled.normalizedStatus}` },
          });
          return {
            status: 'NEEDS_RECOVERY',
            runId: batch.id,
            asyncHandoff: false,
            message: `Buy order for ${leg.symbol} reached terminal status ${polled.normalizedStatus}. Rebalance paused for recovery.`,
          };
        }
      } catch {
        // Broker lookup failed: the leg stays in flight and the reconciler
        // confirms the real state on its next pass.
      }
    }

    const { data: confirmedLegs } = await serviceClient
      .from('us_paper_rebalance_legs')
      .select('*')
      .eq('batch_id', batch.id);
    allBuysFilled = (confirmedLegs || [])
      .filter((l: any) => String(l.side).toLowerCase() === 'buy')
      .every((leg: any) => leg.status === 'FILLED');
  }

  if (!allBuysFilled) {
    await persistBatchStatus(serviceClient, batch.id, 'BUY_IN_FLIGHT');
    return {
      status: 'BUY_IN_FLIGHT',
      runId: batch.id,
      asyncHandoff: true,
      message: 'Stage 2 buy orders are currently in flight. Background reconciler will complete the batch once they fill.',
    };
  }

  // 10. Mark Batch Completed
  await persistBatchStatus(serviceClient, batch.id, 'COMPLETED');

  await recordAudit({
    runId: batch.id,
    userId,
    market: 'US',
    eventType: 'REBALANCE_COMPLETED',
    payload: {
      batch_id: batch.id,
      broker,
      completed_at: new Date().toISOString(),
    },
  });

  return {
    status: 'COMPLETED',
    runId: batch.id,
    asyncHandoff: false,
    message: 'Rebalance fully completed. All legs executed under advisory lock.',
  };
}
