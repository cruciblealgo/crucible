import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { usExecutionPreflight } from '@/lib/execution/us-preflight';
import { usBacktestRequest, dispatchUsBacktest } from '@/lib/execution/us-backtest-request';
import { usLeanControlledCandidate, isUsEquityVenue } from '@/lib/market-data/us-instruments';

export const dynamic = 'force-dynamic';

/** Private US LEAN route only; no Indian scalar fallback or synchronous simulation. */
export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const body = await req.json();
    const candidate = body.strategy_ir ?? body.strategy_spec;
    if (!usLeanControlledCandidate(candidate?.market?.symbols?.[0]) || !isUsEquityVenue(candidate?.market?.exchange)) return NextResponse.json({ success: false, code: 'SEMANTICS_UNSUPPORTED', error: 'Only a reviewed US research instrument can use the private US worker.' }, { status: 422 });
    let preflight: Awaited<ReturnType<typeof usExecutionPreflight>>;
    try {
      preflight = await usExecutionPreflight(body, user.id, 'BACKTEST');
    } catch (error) {
      if ((error as any)?.preflightFailure) return NextResponse.json({ success: false, code: (error as any).preflightFailure.code, error: (error as any).preflightFailure.error, issues: (error as any).preflightFailure.issues }, { status: 422 });
      throw error;
    }
    if (preflight instanceof NextResponse) return preflight;
    if (!preflight.ok) {
      const code = preflight.decisions.BACKTEST.issues[0]?.code || 'SEMANTICS_UNSUPPORTED';
      const status = code === 'US_LEAN_NOT_CONFIGURED' || code === 'BROKER_PAPER_REQUIRED' ? 503 : 422;
      return NextResponse.json({ success: false, code, error: preflight.decisions.BACKTEST.issues.map((issue: any) => `${issue.path}: ${issue.message}`).join(' '), issues: preflight.decisions.BACKTEST.issues, preflight: preflight.decisions }, { status });
    }
    const request = usBacktestRequest(body, preflight.strategyIR, preflight.revision, preflight.snapshot!);
    if (request instanceof NextResponse) return request;
    try {
      const result = await dispatchUsBacktest(request.payload, request.configuration, user.id, req.signal);
      return NextResponse.json({ success: true, ...result, execution_manifest: request.payload.execution_manifest, data_reference: { snapshot: preflight.snapshot!.snapshotId, snapshot_hash: preflight.snapshot!.manifest.bars_sha256 } });
    } catch (error) {
      return NextResponse.json({ success: false, code: 'US_LEAN_UNAVAILABLE', error: error instanceof Error ? error.message : 'The private US LEAN worker is unavailable.' }, { status: 503 });
    }
  } catch (error) {
    return NextResponse.json({ success: false, code: 'US_BACKTEST_INVALID', error: error instanceof Error ? error.message : 'A valid US backtest request is required.' }, { status: 400 });
  }
}
