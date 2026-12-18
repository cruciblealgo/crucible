import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { loadRequestedRevision } from '@/lib/execution/backtest-contract';
import { parseUsPortfolioContract } from '@/lib/execution/us-portfolio-contract';
import { prepareUsPortfolioBacktest, usPortfolioWorkerCapability, usPortfolioTaskId } from '@/lib/execution/us-portfolio-backtest';

export const dynamic = 'force-dynamic';

const RequestSchema = z.object({
  portfolio_contract: z.unknown(),
  strategy_id: z.string().uuid(),
  strategy_revision: z.number().int().positive(),
  initial_capital_usd: z.number().finite().min(5000, 'Whole-share US portfolio execution requires a minimum initial capital of $5,000 USD to prevent integer share truncation errors.'),
  period: z.string(),
  snapshot_references: z.array(z.object({ instrument_id: z.string(), snapshot_id: z.string().regex(/^[a-f0-9]{16}$/) }).strict()).min(2).max(50),
}).strict();

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const input = RequestSchema.parse(await req.json());
    const contract = parseUsPortfolioContract(input.portfolio_contract);
    if (contract.strategy_id !== input.strategy_id || contract.strategy_revision !== input.strategy_revision) return NextResponse.json({ success: false, code: 'STRATEGY_REVISION_MISMATCH', error: 'Portfolio revision reference does not match the request.' }, { status: 409 });
    const revision = await loadRequestedRevision(input, user.id);
    if (revision instanceof NextResponse) return revision;
    if (!revision) return NextResponse.json({ success: false, code: 'REVISION_REFERENCE_INVALID', error: 'An owned canonical strategy revision is required.' }, { status: 422 });
    if (revision.ir_hash !== contract.strategy_ir_hash) return NextResponse.json({ success: false, code: 'STRATEGY_REVISION_MISMATCH', error: 'The portfolio IR hash does not match its owned canonical revision.' }, { status: 409 });
    const prepared = await prepareUsPortfolioBacktest({ strategyIR: revision.canonical_ir as any, contract, revision, snapshotReferences: input.snapshot_references, period: input.period, initialCapitalUsd: input.initial_capital_usd });
    const capability = usPortfolioWorkerCapability(prepared.configuration);
    if (!capability.available) return NextResponse.json({ success: false, code: capability.reason, error: 'The exact fixed-portfolio LEAN worker is not configured. No local/simulated result was generated.', task_id: prepared.task_id }, { status: 503 });
    const response = await fetch(`${capability.configuration.url}/backtest`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Service-Auth': capability.configuration.secret, 'X-User-ID': user.id },
      body: JSON.stringify(prepared.payload), cache: 'no-store', signal: AbortSignal.any([req.signal, AbortSignal.timeout(60000)]),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success || result.task_id !== prepared.task_id || result.engine !== 'US_LEAN_RESEARCH' || result.evidence?.task_id !== prepared.task_id || result.evidence?.ir_hash !== revision.ir_hash || result.evidence?.data_reference?.snapshot_bundle_hash !== prepared.payload.snapshot_bundle_hash || result.result?.execution_evidence !== 'ACTUAL_LEAN_NATIVE_ORDER_EVENTS' || result.result?.period_window?.start !== prepared.payload.period_window.start || result.result?.period_window?.last_session !== prepared.payload.period_window.last_session) return NextResponse.json({ success: false, code: 'US_PORTFOLIO_WORKER_INVALID', error: 'The worker did not return exact native LEAN portfolio evidence for the requested common period.', details: result }, { status: 502 });
    return NextResponse.json({ success: true, ...result, execution_manifest: prepared.payload.execution_manifest, portfolio_contract: contract, data_reference: { snapshot_bundle_hash: prepared.payload.snapshot_bundle_hash }, hypothetical_backtest: true });
  } catch (error) {
    return NextResponse.json({ success: false, code: (error as any)?.code || 'US_PORTFOLIO_REQUEST_INVALID', error: error instanceof Error ? error.message : 'A valid portfolio request is required.' }, { status: (error as any)?.status || 422 });
  }
}
