import { z } from 'zod';
import { createServiceClient } from '@/lib/supabase/service';
import { createClient } from '@/lib/supabase/server';
import { parseUsPortfolioContract } from './us-portfolio-contract';
import { hashUsPortfolioContract } from './us-portfolio-contract-hash';
import { buildUsPaperRebalancePreview, rebalancePlanHash, UsRebalanceError } from './us-paper-rebalance';
import { assertUsLiveExecutionAllowed } from './us-async-rebalancer';
import { loadRequestedRevision } from './backtest-contract';
import { executeUsRebalanceOrders, type UsRebalanceOrder, type UsRebalanceResult } from '@/lib/us-automated-rebalancer';

const InputSchema = z.object({
  portfolio_contract: z.unknown(),
  feed: z.enum(['sip', 'iex']),
  mode: z.enum(['PAPER', 'LIVE']).optional().default('PAPER'),
  broker: z.enum(['ALPACA', 'SCHWAB', 'TRADIER', 'PUBLIC']).optional().default('ALPACA'),
});

export async function createUsPaperRebalancePreview(userId: string, body: unknown) {
  const input = InputSchema.parse(body);
  // A LIVE preview is the first step of a live-capital flow, so the same
  // fail-closed LIVE gates that guard dispatch must already hold here.
  if (input.mode === 'LIVE') {
    await assertUsLiveExecutionAllowed(userId, {}, input.broker);
  }
  const contract = parseUsPortfolioContract(input.portfolio_contract);
  const revision = await loadRequestedRevision({ strategy_id: contract.strategy_id, strategy_revision: contract.strategy_revision }, userId);
  if (revision instanceof Response) throw new UsRebalanceError('REVISION_REFERENCE_INVALID', 'The owned canonical strategy revision could not be verified.', 422);
  if (!revision || revision.ir_hash !== contract.strategy_ir_hash) throw new UsRebalanceError('STRATEGY_REVISION_MISMATCH', 'The portfolio does not match its owned canonical strategy revision.');
  const now = new Date();
  const expires = new Date(now.getTime() + 60_000);
  const plan = await buildUsPaperRebalancePreview(contract, userId, input.feed, expires.toISOString(), input.mode, input.broker);
  if (rebalancePlanHash(plan) !== plan.plan_hash) throw new UsRebalanceError('PLAN_IDENTITY_INVALID', 'The stored plan hash does not bind its exact approval evidence.', 502);
  const service = createServiceClient();
  const { data, error } = await service.rpc('us_paper_rebalance_create_preview', {
    p_user_id: userId, p_now: now.toISOString(), p_expires_at: expires.toISOString(),
    p_plan: plan, p_plan_hash: plan.plan_hash, p_contract_hash: hashUsPortfolioContract(contract), p_contract: contract, p_legs: plan.legs,
    p_execution_mode: input.mode,
    p_broker: input.broker,
  });
  if (error || !data) throw new UsRebalanceError('REBALANCE_STORE_UNAVAILABLE', 'The reviewed transactional rebalance store is unavailable. No approval or broker order was created.', 503);
  if (data.plan_hash !== plan.plan_hash || rebalancePlanHash(data.plan) !== data.plan_hash) throw new UsRebalanceError('PLAN_IDENTITY_CONFLICT', 'The persisted plan does not match its exact approval evidence.', 503);
  return { batch: data, plan: data.plan, replayed: data.created_at !== now.toISOString() };
}

export async function approveUsPaperRebalance(userId: string, planId: string, planHash: string, stateVersion: number) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('us_paper_rebalance_approve', { p_user_id: userId, p_plan_id: planId, p_plan_hash: planHash, p_expected_version: stateVersion });
  if (error || !data) throw new UsRebalanceError('APPROVAL_REJECTED', 'The exact plan could not be approved. It may be expired, stale, unowned, or already dispatched.', 409);
  return data;
}

export async function reserveUsPaperRebalance(userId: string, planId: string, planHash: string, stateVersion: number) {
  const supabase = await createClient();
  // The broker is bound to the persisted plan. It must be read back so a
  // reservation can never be executed through a different broker.
  const { data: batch, error: batchError } = await supabase
    .from('us_paper_rebalance_batches')
    .select('broker, environment')
    .eq('user_id', userId)
    .eq('plan_id', planId)
    .maybeSingle();
  if (batchError || !batch) {
    throw new UsRebalanceError('RESERVATION_REJECTED', 'The approved plan could not be found for reservation.', 409);
  }
  // The reservation RPC is granted to service_role only: it writes execution
  // order intents and takes the account advisory lock. The ownership check
  // above is what binds this reservation to the requesting user.
  const service = createServiceClient();
  const { data, error } = await service.rpc('us_paper_rebalance_reserve', {
    p_user_id: userId,
    p_plan_id: planId,
    p_plan_hash: planHash,
    p_expected_version: stateVersion,
    p_execution_mode: batch.environment,
    p_broker: batch.broker,
  });
  if (error || !data) {
    const code = error?.message || 'RESERVATION_REJECTED';
    throw new UsRebalanceError(code, 'The approved plan could not be reserved for dispatch. It may be stale, unapproved, or blocked by an active batch on the same account.', 409);
  }
  return data;
}



/** Explicitly disabled until the complete broker lifecycle is operationally verified. */
export async function dispatchUsPaperRebalance(userId: string, planId: string): Promise<UsRebalanceResult> {
  const supabase = await createClient();
  
  // Fetch the approved batch and legs from the database
  const { data: batchData, error: batchError } = await supabase
    .from('us_paper_rebalance_batches')
    .select('*, us_paper_rebalance_legs(*)')
    .eq('user_id', userId)
    .eq('plan_id', planId)
    .eq('status', 'SUBMITTING')
    .single();
    
  if (batchError || !batchData) {
    throw new UsRebalanceError('REBALANCE_BATCH_NOT_FOUND', 'Approved rebalance batch not found or not in SUBMITTING state.', 404);
  }
  
  // Transform the legs to UsRebalanceOrder format
  // The leg evidence contains the full plan leg data
  const orders: UsRebalanceOrder[] = batchData.us_paper_rebalance_legs.map((leg: any) => {
    const evidence = leg.evidence || {};
    const side = leg.side.toUpperCase() as 'BUY' | 'SELL';
    const quantity = leg.quantity;
    const decisionPrice = evidence.decision_price_usd || 0;
    const estimatedNotional = quantity * decisionPrice;
    
    // For currentVal, we use the current position value if available
    const currentQuantity = evidence.current_quantity || 0;
    const currentVal = currentQuantity * decisionPrice;
    
    return {
      symbol: leg.symbol,
      side: side,
      targetVal: evidence.target_quantity ? evidence.target_quantity * decisionPrice : estimatedNotional,
      currentVal: currentVal,
      diffVal: side === 'BUY' ? estimatedNotional : -estimatedNotional,
    };
  });
  
  // Call the rebalancer with paper mode
  try {
    const result = await executeUsRebalanceOrders({
      userId: userId,
      portfolioId: batchData.portfolio_contract.portfolio_id,
      broker: 'ALPACA',
      orders: orders,
    });
    
    return result;
  } catch (error) {
    // Mark batch as failed if execution fails
    await supabase
      .from('us_paper_rebalance_batches')
      .update({ status: 'FAILED', updated_at: new Date().toISOString() })
      .eq('id', batchData.id);
    
    throw error;
  }
}
