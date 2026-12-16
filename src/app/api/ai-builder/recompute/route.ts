import { NextResponse } from 'next/server';
import { createClient } from '../../../../lib/supabase/server';
import { executionPreflight } from '@/lib/execution/execution-input';
import { containsSource } from '@/lib/execution/preflight';
import {
  backtestUnavailableResponse,
  executeCanonicalBacktest,
  loadRequestedRevision,
  preflightFailureResponse,
  runnerErrorResponse,
} from '@/lib/execution/backtest-contract';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    const body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, code: 'IR_INVALID', error: 'A JSON strategy body is required.' }, { status: 400 });
    }
    if (body.code !== undefined || containsSource(body)) return NextResponse.json({ success: false, code: 'IR_MIGRATION_REQUIRED', error: 'IR_MIGRATION_REQUIRED: Python/source-code strategies are not accepted or executed. Migrate to StrategyMasterSchema IR.' }, { status: 422 });
    const strategy = body.strategy && typeof body.strategy === 'object' && !Array.isArray(body.strategy) ? body.strategy : body;
    const preflight = executionPreflight(body);
    if (!preflight.ok) return preflightFailureResponse(preflight);

    const executionBody = {
      ...body,
      capital: body.initial_capital ?? body.capital ?? strategy.initial_capital ?? strategy.capital,
      risk_pct: body.risk_pct ?? strategy.risk_pct,
      period: body.period ?? strategy.period,
    };
    const revision = await loadRequestedRevision(body, user.id);
    if (revision instanceof NextResponse) return revision;
    const response = await executeCanonicalBacktest({
      strategyIR: preflight.strategyIR,
      body: executionBody,
      userId: user.id,
      request: req,
      revision: revision || undefined,
    });
    if (response instanceof NextResponse) return response;
    if (!response.ok) return runnerErrorResponse(response);
    const result = await response.json().catch(() => null);
    if (!result || result.success !== true) {
      return NextResponse.json({
        success: false,
        code: 'ENGINE_RESULT_INVALID',
        error: 'Canonical backtest runner returned an invalid result.',
        details: result,
      }, { status: 502 });
    }
    return NextResponse.json({
      success: true,
      data: result,
      execution_engine: result.engine || preflight.decisions.BACKTEST.engine,
      preflight: preflight.decisions,
    });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: 'Malformed JSON body.' }, { status: 400 });
    if (req.signal.aborted) return NextResponse.json({ error: 'Request cancelled.' }, { status: 408 });
    return backtestUnavailableResponse(error);
  }
}
