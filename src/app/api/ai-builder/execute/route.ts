import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { classifyStrategyTier } from '@/lib/strategy-tier';
import { executionPreflight } from '@/lib/execution/execution-input';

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
    if (authError || !user?.id) {
      return NextResponse.json({ error: 'Authentication required for strategy backtests.' }, { status: 401 });
    }
    const body = await req.json();
    const preflight = executionPreflight(body);
    if (!preflight.ok) return preflightFailureResponse(preflight);

    const revision = await loadRequestedRevision(body, user.id);
    if (revision instanceof NextResponse) return revision;
    const response = await executeCanonicalBacktest({
      strategyIR: preflight.strategyIR,
      body,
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
      strategy: result,
      metrics: result.metrics,
      quantstats_metrics: result.quantstats_metrics,
      investor_metrics: result.investor_metrics,
      regime_warnings: result.regime_warnings,
      equityCurve: result.equityCurve || result.equity_curve,
      drawdownCurve: result.drawdownCurve || result.drawdown_profile,
      monteCarlo: result.monteCarlo || result.monte_carlo,
      regimes: result.regimes,
      trades: result.trades || result.trade_log,
      candles: result.candles,
      sebi_algo_id: result.sebi_algo_id || result.compliance_tag,
      tier_info: classifyStrategyTier(preflight.strategyIR),
      execution_engine: result.engine || preflight.decisions.BACKTEST.engine,
      preflight: preflight.decisions,
    });
  } catch (error) {
    if (req.signal.aborted) return NextResponse.json({ error: 'Backtest request cancelled.' }, { status: 408 });
    return backtestUnavailableResponse(error);
  }
}
