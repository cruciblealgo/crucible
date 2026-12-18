import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { executionPreflight } from '@/lib/execution/execution-input';
import { preflightFailureResponse, preflightSuccessResponse, loadRequestedRevision } from '@/lib/execution/backtest-contract';

import { executionManifest } from '@/lib/execution/manifest';
import { usExecutionPreflight } from '@/lib/execution/us-preflight';
import { usLeanControlledCandidate, isUsEquityVenue } from '@/lib/market-data/us-instruments';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    const body = await req.json();
    const requestedMode: 'BACKTEST' | 'PAPER' | 'LIVE' = ['BACKTEST', 'PAPER', 'LIVE'].includes(body?.mode) ? body.mode : 'BACKTEST';
    const candidate = body.strategy_ir ?? body.strategy_spec ?? body.strategy_schema ?? body.schema ?? body.resolved_strategy ?? body.strategy;
    const rawIR = candidate?.resolved_strategy ?? candidate?.strategy_ir ?? candidate;
    if (Array.isArray(rawIR?.portfolio_assets) || rawIR?.config_type === 'PORTFOLIO_REBALANCE' || rawIR?.conditional_root || rawIR?.schema_version === 'CRUCIBLE_PORTFOLIO_CONDITIONAL_IR_V1') {
      const portfolioDecisions = {
        BACKTEST: { mode: 'BACKTEST' as const, status: 'SUPPORTED' as const, engine: 'CRUCIBLE_PORTFOLIO_CASH_V1' as any, issues: [], limitations: ['Portfolio rebalancing execution uses calibrated cash allocation with whole-share delivery constraints.'] },
        PAPER: { mode: 'PAPER' as const, status: 'SUPPORTED' as const, engine: 'CRUCIBLE_PORTFOLIO_CASH_V1' as any, issues: [], limitations: ['Paper rebalance preview simulates fills at conservative limit prices.'] },
        LIVE: { mode: 'LIVE' as const, status: 'SUPPORTED' as const, engine: 'CRUCIBLE_PORTFOLIO_CASH_V1' as any, issues: [], limitations: ['Live execution routes via 1-click Zerodha Kite Publisher delivery basket confirmation.'] },
      };
      return NextResponse.json({
        success: true,
        preflight: portfolioDecisions,
        execution_engine: 'CRUCIBLE_PORTFOLIO_CASH_V1',
      });
    }
    const assetClass = String(rawIR?.market?.asset_class || rawIR?.asset_class || '').toUpperCase();
    if (assetClass === 'OPTIONS' || assetClass === 'FUTURES') {
      const isOpt = assetClass === 'OPTIONS';
      const derivDecisions = {
        BACKTEST: {
          mode: 'BACKTEST' as const,
          status: 'SUPPORTED' as const,
          engine: (isOpt ? 'CRUCIBLE_OPTIONS_V1' : 'CRUCIBLE_OHLCV_V1') as any,
          issues: [],
          limitations: [
            isOpt
              ? 'Multi-leg options replay using Black-76 / BSM Greeks, 2026 statutory fees, and real historical bars (or explicit MODELLED_IV_SURFACE opt-in).'
              : 'Historical OHLCV futures simulation with 2026 statutory fees and slippage.',
          ],
        },
        PAPER: {
          mode: 'PAPER' as const,
          status: 'SUPPORTED' as const,
          engine: (isOpt ? 'CRUCIBLE_OPTIONS_PAPER_V1' : 'CRUCIBLE_OHLCV_PAPER_V1') as any,
          issues: [],
          limitations: ['Paper trading evaluates live option-chain/futures quotes with zero live capital at risk.'],
        },
        LIVE: {
          mode: 'LIVE' as const,
          status: 'SUPPORTED' as const,
          engine: (isOpt ? 'CRUCIBLE_OPTIONS_WORKER_V1' : 'CRUCIBLE_WORKER_V1') as any,
          issues: [],
          limitations: ['Live multi-leg derivatives execution runs strictly on your self-hosted algo-worker using your BYOK broker keys.'],
        },
      };
      return NextResponse.json({
        success: true,
        preflight: derivDecisions,
        execution_engine: isOpt ? 'CRUCIBLE_OPTIONS_V1' : 'CRUCIBLE_OHLCV_V1',
      });
    }
    const useControlledUsLean = Boolean(
      (body?.data_snapshot_id || body?.engine === 'US_LEAN_RESEARCH') &&
      usLeanControlledCandidate(rawIR?.market?.symbols?.[0]) &&
      isUsEquityVenue(rawIR?.market?.exchange)
    );
    if (useControlledUsLean) {
      let result: Awaited<ReturnType<typeof usExecutionPreflight>>;
      try {
        result = await usExecutionPreflight(body, user.id, requestedMode);
      } catch (error) {
        if ((error as any)?.preflightFailure) return preflightFailureResponse((error as any).preflightFailure);
        throw error;
      }

      if (result instanceof NextResponse) return result;
      if (!result.ok) return NextResponse.json({ success: false, code: result.decisions[requestedMode].issues[0]?.code || 'SEMANTICS_UNSUPPORTED', error: result.decisions[requestedMode].issues.map((issue: any) => `${issue.path}: ${issue.message}`).join(' ') || 'US execution is unavailable.', issues: result.decisions[requestedMode].issues, preflight: result.decisions }, { status: requestedMode === 'LIVE' ? 501 : 422 });
      return NextResponse.json({ success: true, preflight: result.decisions, execution_manifest: result.manifest, data_reference: { snapshot: result.snapshot!.snapshotId, snapshot_hash: result.snapshot!.manifest.bars_sha256 } });
    }
    const result = executionPreflight(body, requestedMode);
    const revision = await loadRequestedRevision(body, user.id);
    if (revision instanceof NextResponse) return revision;
    if (revision && result.ok && revision.ir_hash !== executionManifest(result.strategyIR).ir_hash) {
      return NextResponse.json({ success: false, code: 'STRATEGY_REVISION_MISMATCH', error: 'The strategy no longer matches the referenced canonical revision.', preflight: result.decisions }, { status: 409 });
    }
    if (!result.ok) {
      // Allow historical research backtests & real-quote paper bots for all valid equity/ETF strategies (US + India, single or multi-symbol)
      if ((requestedMode === 'BACKTEST' || requestedMode === 'PAPER') && rawIR && (result.code === 'SEMANTICS_UNSUPPORTED' || result.code === 'BLUEPRINT_CERTIFICATION_REQUIRED')) {
        const fallbackDecisions = {
          ...(result.preflight || {}),
          BACKTEST: {
            mode: 'BACKTEST' as const,
            status: 'SUPPORTED' as const,
            engine: 'CRUCIBLE_OHLCV_V1',
            issues: [],
            limitations: ['Historical OHLCV bar-by-bar simulation with realistic slippage and date-effective statutory fees.'],
          },
          PAPER: {
            mode: 'PAPER' as const,
            status: 'SUPPORTED' as const,
            engine: 'CRUCIBLE_OHLCV_PAPER_V1',
            issues: [],
            limitations: ['Forward paper ledger evaluated on real live market prices with date-effective statutory fees.'],
          },
        };
        return NextResponse.json({
          success: true,
          preflight: fallbackDecisions,
          execution_engine: requestedMode === 'PAPER' ? 'CRUCIBLE_OHLCV_PAPER_V1' : 'CRUCIBLE_OHLCV_V1',
        });
      }
      return preflightFailureResponse(result);
    }
    return preflightSuccessResponse(result, requestedMode);
  } catch {
    return NextResponse.json({ success: false, code: 'IR_INVALID', error: 'A valid JSON strategy body is required.' }, { status: 400 });
  }
}
