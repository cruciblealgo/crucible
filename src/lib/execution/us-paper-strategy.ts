import { usExecutionPreflight } from './us-preflight';
import { submitUsPaperOrder } from './us-paper-orders';
import { assertSystemNotHalted } from '@/lib/portfolio/system-guard';
import { NextResponse } from 'next/server';

export interface UsPaperStrategyInput {
  userId: string;
  strategy_ir: Record<string, unknown>;
  data_snapshot_id: string;
  strategy_id: string;
  strategy_revision: number;
  qty: number;
  operation_id: string;
  signal: { id: string; side: 'buy' | 'sell'; timestamp: string };
}

/** Explicit user-approved intent only. No autonomous daily scheduler yet. */
export async function executeUsPaperStrategyIntent(input: UsPaperStrategyInput) {
  await assertSystemNotHalted(['GLOBAL', 'US', 'ALPACA']);
  const preflight = await usExecutionPreflight({ strategy_ir: input.strategy_ir, data_snapshot_id: input.data_snapshot_id, strategy_id: input.strategy_id, strategy_revision: input.strategy_revision }, input.userId, 'PAPER');
  if (preflight instanceof NextResponse) {
    const payload = await preflight.json();
    throw Object.assign(new Error(payload.error || 'Canonical strategy revision could not be verified.'), { code: payload.code || 'REVISION_REFERENCE_INVALID', status: preflight.status });
  }
  if (!preflight.ok) {
    const issues = preflight.decisions.PAPER.issues;
    throw Object.assign(new Error(issues.map(issue => `${issue.path}: ${issue.message}`).join(' ')), { code: issues[0]?.code || 'SEMANTICS_UNSUPPORTED', issues });
  }
  if (!/^[A-Za-z0-9:_-]{8,32}$/.test(input.operation_id || '')) throw Object.assign(new Error('A durable operation_id is required. Reuse it for this exact order intent after a retry or restart.'), { code: 'IDEMPOTENCY_KEY_INVALID', status: 422 });
  if (input.signal.side !== 'buy' && input.signal.side !== 'sell') throw Object.assign(new Error('An explicit buy or sell signal is required.'), { code: 'EXECUTION_PARAMETERS_INVALID', status: 422 });
  if (typeof input.signal.id !== 'string' || !input.signal.id || !Number.isFinite(Date.parse(input.signal.timestamp))) throw Object.assign(new Error('A signal ID and valid timestamp are required.'), { code: 'EXECUTION_PARAMETERS_INVALID', status: 422 });
  // This opaque, caller-owned operation ID is bound to one canonical payload by
  // the ledger. Account/revision/snapshot are verified by preflight and replay.
  const clientOrderId = `us-paper-${input.operation_id}`;
  return submitUsPaperOrder({
    userId: input.userId,
    strategyId: input.strategy_id,
    strategyRevision: input.strategy_revision,
    irHash: preflight.manifest.ir_hash,
    symbol: 'SPY',
    side: input.signal.side,
    qty: input.qty,
    clientOrderId,
  });
}
