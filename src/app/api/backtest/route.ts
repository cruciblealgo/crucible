export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { classifyStrategyTier } from '@/lib/strategy-tier';
import { executionPreflight } from '@/lib/execution/execution-input';
import {
  backtestUnavailableResponse,
  executeCanonicalBacktest,
  loadRequestedRevision,
  preflightFailureResponse,
  runnerConfiguration,
  runnerErrorResponse,
} from '@/lib/execution/backtest-contract';
import { runOhlcvStrategyBacktest } from '@/lib/execution/ohlcv-strategy-backtest';

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ error: 'Authentication required for strategy backtests.' }, { status: 401 });
    }
    const body = await request.json();
    const candidate = body.strategy_ir ?? body.strategy_spec ?? body.strategy_schema ?? body.schema ?? body.resolved_strategy ?? body.strategy;
    const rawIR = candidate?.resolved_strategy ?? candidate?.strategy_ir ?? candidate;
    const isPortfolioRebalance = Boolean(
      Array.isArray(rawIR?.portfolio_assets) ||
      rawIR?.config_type === 'PORTFOLIO_REBALANCE' ||
      rawIR?.conditional_root ||
      rawIR?.schema_version === 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1'
    );

    const isDerivativesFutures =
      String(rawIR?.market?.asset_class || rawIR?.asset_class || '').toUpperCase() === 'FUTURES';

    const preflight = isPortfolioRebalance || isDerivativesFutures ? null : executionPreflight(body);
    const useOhlcvResearchEngine =
      isPortfolioRebalance ||
      isDerivativesFutures ||
      !runnerConfiguration() ||
      (preflight && !preflight.ok && (preflight.code === 'SEMANTICS_UNSUPPORTED' || preflight.code === 'BLUEPRINT_CERTIFICATION_REQUIRED'));

    if (useOhlcvResearchEngine) {
      if (!rawIR || typeof rawIR !== 'object') {
        return NextResponse.json({ success: false, code: 'IR_INVALID', error: 'A valid strategy specification is required.' }, { status: 400 });
      }
      const ohlcvResult = await runOhlcvStrategyBacktest({
        strategyIR: rawIR,
        period: typeof body.period === 'string' ? body.period : '1Y',
      });
      return NextResponse.json(ohlcvResult);
    }

    if (preflight && !preflight.ok) return preflightFailureResponse(preflight);
    if (!preflight) return NextResponse.json({ success: false, code: 'IR_INVALID', error: 'Invalid strategy.' }, { status: 400 });

    const revision = await loadRequestedRevision(body, user.id);
    if (revision instanceof NextResponse) return revision;
    const response = await executeCanonicalBacktest({
      strategyIR: preflight.strategyIR,
      body,
      userId: user.id,
      request,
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
      ...result,
      tier_info: classifyStrategyTier(preflight.strategyIR),
      execution_engine: result.engine || preflight.decisions.BACKTEST.engine,
      preflight: preflight.decisions,
    });
  } catch (error) {
    if (request.signal.aborted) return NextResponse.json({ error: 'Backtest request cancelled.' }, { status: 408 });
    return backtestUnavailableResponse(error);
  }
}
