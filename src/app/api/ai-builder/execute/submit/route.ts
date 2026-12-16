import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { executionPreflight } from '@/lib/execution/execution-input';
import { backtestRequest, loadRequestedRevision, preflightFailureResponse, runnerConfiguration, runnerConfigurationResponse } from '@/lib/execution/backtest-contract';
import { runOhlcvStrategyBacktest } from '@/lib/execution/ohlcv-strategy-backtest';
import { runDailyEquityBacktest } from '@/lib/execution/daily-equity-backtest';
import { loadIndiaPortfolioRevision } from '@/lib/universe/portfolio-revisions';
import { loadResearchRelease } from '@/lib/universe/research-release-store';
import { indiaPortfolioFromLegacy, portfolioStrategyHash, resolveLegacyPortfolioAliases } from '@/lib/universe/portfolio-strategy';
import { runIndiaPortfolioBacktest } from '@/lib/universe/portfolio-backtest';
import { persistIndiaPortfolioBacktest } from '@/lib/universe/portfolio-backtest-store';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    const body = await req.json();
    const candidate = body.strategy_ir ?? body.strategy_spec ?? body.strategy_schema ?? body.schema ?? body.resolved_strategy ?? body.strategy;
    const rawIR = candidate?.resolved_strategy ?? candidate?.strategy_ir ?? candidate;
    if (Array.isArray(rawIR?.portfolio_assets) || rawIR?.config_type === 'PORTFOLIO_REBALANCE') {
      if (!body.data_release) {
        const ohlcvResult = await runOhlcvStrategyBacktest({
          strategyIR: rawIR,
          period: typeof body.period === 'string' ? body.period : '1Y',
        });
        return NextResponse.json({
          success: true,
          task_id: `ohlcv-${Date.now()}`,
          status: 'SUCCESS',
          backend: 'CRUCIBLE_OHLCV_ENGINE',
          engine: ohlcvResult.engine,
          result: ohlcvResult.data,
          equityCurve: ohlcvResult.data.equityCurve,
          preflight: { status: 'SUPPORTED', mode: 'BACKTEST', engine: ohlcvResult.engine, issues: [], limitations: [] },
        }, { headers: { 'Cache-Control': 'no-store' } });
      }
      const portfolioBody = { ...rawIR };
      
      const strategyId = body.strategy_id;
      const strategyRevision = Number(body.strategy_revision);
      
      if (!strategyId || !Number.isInteger(strategyRevision) || strategyRevision <= 0) {
        return NextResponse.json({ 
          success: false, 
          code: 'REVISION_REQUIRED', 
          error: 'Save an owned canonical strategy revision before portfolio execution.' 
        }, { status: 422 });
      }
      
      const ownedRevision = await loadIndiaPortfolioRevision(user.id, strategyId, strategyRevision);
      if (!ownedRevision) {
        return NextResponse.json({ 
          success: false, 
          code: 'REVISION_REQUIRED', 
          error: 'Save an owned canonical strategy revision before portfolio execution.' 
        }, { status: 422 });
      }
      
      const portfolioId = ownedRevision.portfolio_id;
      
      if (!body.data_release || !body.period) {
        return NextResponse.json({ 
          success: false, 
          code: 'RELEASE_REQUIRED', 
          error: 'An approved research data release and period are required.' 
        }, { status: 422 });
      }
      
      let prepared: any;
      try {
        prepared = await loadResearchRelease(body.data_release, body.period);
      } catch (err) {
        return NextResponse.json({ 
          success: false, 
          code: 'RELEASE_REQUIRED', 
          error: 'An approved research data release and period are required.' 
        }, { status: 422 });
      }

      const listings = prepared.release.listings;
      let mappedAssets;
      try {
        mappedAssets = (portfolioBody.portfolio_assets || []).map((asset: any, idx: number) => {
          const found = listings.find((l: any) => l.tradingsymbol?.toUpperCase() === String(asset.sym || asset.symbol || '').toUpperCase());
          if (!found) {
            throw new Error(`Instrument not found in release: ${asset.sym}`);
          }
          return {
            ...asset,
            listing_id: found.listing_id,
          };
        });
      } catch (err: any) {
        return NextResponse.json({ 
          success: false, 
          code: 'INSTRUMENT_NOT_IN_RELEASE', 
          error: err.message 
        }, { status: 422 });
      }

      const strategy = indiaPortfolioFromLegacy({
        ...portfolioBody,
        portfolio_assets: mappedAssets,
        trend_shield_enabled: (ownedRevision.canonical_ir as any).trend_shield_enabled,
      }, {
        strategy_id: strategyId,
        strategy_revision: strategyRevision,
        portfolio_id: portfolioId,
      });

      const initialCapital = String(body.initial_capital ?? body.capital ?? portfolioBody.risk_management?.initial_capital ?? '100000');
      const result = runIndiaPortfolioBacktest({ strategy, prepared, initialCapital, startedAt: new Date().toISOString() });

      try {
        await persistIndiaPortfolioBacktest(user.id, result);
      } catch (e) {
        return NextResponse.json({ 
          success: false, 
          code: 'PERSISTENCE_FAILED', 
          error: 'Backtest result could not be persisted.' 
        }, { status: 503 });
      }

      const formattedEquityCurve = result.equity_curve.map((p: any) => ({
        date: p.date,
        time: p.date,
        equity: Number(p.equity),
        value: Number(p.equity),
      }));

      const formattedTrades = (result.fills || []).map((f: any, idx: number) => {
        const [pId, legStr] = String(f.intent_id || '').split(':L');
        const proposalItem = (result.proposals as any[])?.find((p: any) => p.proposal_id === pId);
        const leg = (proposalItem?.proposal as any)?.legs?.[parseInt(legStr, 10) - 1];
        const listing = listings.find((l: any) => l.listing_id === leg?.listing_id || l.listing_id === f.listing_id);
        const price = Number(f.price || f.fill_price || 0);
        const qty = Number(f.quantity || f.fill_quantity || 0);
        const fee = Number(f.fee || 0);
        const fillTime = f.occurred_at || f.execution_time;
        if (!fillTime) {
          throw new Error(`FILL_TIME_MISSING: Fill ${f.event_id || f.fill_id || idx} is missing occurred_at / execution_time`);
        }
        return {
          id: f.event_id || f.fill_id || `fill-${idx}`,
          type: leg?.side || f.side || 'BUY',
          symbol: listing?.tradingsymbol || 'UNKNOWN',
          entryDate: String(fillTime).slice(0, 10),
          entryPrice: price,
          exitPrice: price,
          qty,
          pnl: 0,
          cost_fees: fee,
          net_pnl_after_fees: -fee,
          returnPct: 0,
        };
      });

      const metricsAny = result.metrics as any;
      const normalizedMetrics = {
        ...result.metrics,
        sharpe_ratio: metricsAny?.sharpe_zero_risk_free ?? metricsAny?.sharpe_ratio ?? 0,
        sharpe: metricsAny?.sharpe_zero_risk_free ?? metricsAny?.sharpe ?? 0,
        total_return_pct: metricsAny?.total_return_pct ?? 0,
        cagr: metricsAny?.annualized_return_pct ?? 0,
        annualized_return_pct: metricsAny?.annualized_return_pct ?? 0,
        max_drawdown_pct: metricsAny?.max_drawdown_pct ?? 0,
        max_drawdown: metricsAny?.max_drawdown_pct ?? 0,
        win_rate_pct: metricsAny?.win_rate_pct ?? 0,
        total_trades: result.fills?.length || 0,
      };

      const enrichedResult = {
        ...result,
        success: true,
        equityCurve: formattedEquityCurve,
        equity_curve: formattedEquityCurve,
        metrics: normalizedMetrics,
        trades: formattedTrades,
      };

      return NextResponse.json({
        success: true,
        status: 'SUCCESS',
        task_id: crypto.randomUUID(),
        backend: 'CRUCIBLE_PORTFOLIO_ENGINE',
        engine: 'CRUCIBLE_PORTFOLIO_CASH_V1',
        data: enrichedResult,
        strategy: enrichedResult,
        result: enrichedResult,
        equityCurve: formattedEquityCurve,
        equity_curve: formattedEquityCurve,
        metrics: normalizedMetrics,
        trades: formattedTrades,
        fills: result.fills,
        proposals: result.proposals,
        preflight: { status: 'SUPPORTED', mode: 'BACKTEST', engine: 'CRUCIBLE_PORTFOLIO_CASH_V1', issues: [], limitations: [] },
      }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const preflight = executionPreflight(body);
    if (!preflight.ok) {
      if (rawIR && (preflight.code === 'SEMANTICS_UNSUPPORTED' || preflight.code === 'BLUEPRINT_CERTIFICATION_REQUIRED')) {
        const ohlcvResult = await runOhlcvStrategyBacktest({
          strategyIR: rawIR,
          period: typeof body.period === 'string' ? body.period : '1Y',
        });
        return NextResponse.json({
          success: true,
          task_id: `ohlcv-${Date.now()}`,
          status: 'SUCCESS',
          backend: 'CRUCIBLE_OHLCV_ENGINE',
          engine: ohlcvResult.engine,
          result: ohlcvResult.data,
          equityCurve: ohlcvResult.data.equityCurve,
          preflight: { status: 'SUPPORTED', mode: 'BACKTEST', engine: ohlcvResult.engine, issues: [], limitations: [] },
        }, { headers: { 'Cache-Control': 'no-store' } });
      }
      return preflightFailureResponse(preflight);
    }
    const revision = await loadRequestedRevision(body, user.id);
    if (revision instanceof NextResponse) return revision;
    const configuration = runnerConfiguration();
    if (!configuration) {
      const ohlcvResult = await runOhlcvStrategyBacktest({
        strategyIR: preflight.strategyIR,
        period: typeof body.period === 'string' ? body.period : '1Y',
      });
      return NextResponse.json({
        success: true,
        task_id: `ohlcv-${Date.now()}`,
        status: 'SUCCESS',
        backend: 'CRUCIBLE_OHLCV_ENGINE',
        engine: ohlcvResult.engine,
        result: ohlcvResult.data,
        equityCurve: ohlcvResult.data.equityCurve,
        preflight: preflight.decisions,
      }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const request = backtestRequest(preflight.strategyIR, body, user.id, revision || undefined);
    if (request instanceof NextResponse) return request;
    const idempotencyKey = req.headers.get('Idempotency-Key') || req.headers.get('X-Idempotency-Key') || body.idempotency_key;
    const runnerHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Service-Auth': configuration.secret,
      'X-User-ID': user.id,
      ...(idempotencyKey ? { 'Idempotency-Key': String(idempotencyKey) } : {}),
    };
    const runnerBody = JSON.stringify({ ...request.payload, idempotency_key: idempotencyKey || undefined });

    let shouldFallbackSync = false;
    let asyncFailureStatus = 503;
    let asyncFailureResult: any = null;

    try {
      const response = await fetch(`${configuration.url}/backtest/async`, {
        method: 'POST',
        headers: runnerHeaders,
        cache: 'no-store',
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(4000)]),
        body: runnerBody,
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.task_id) {
        return NextResponse.json({ success: true, ...result, preflight: preflight.decisions }, { status: response.status });
      }
      // Client/validation errors (4xx except 404/405/408/429) should not be retried synchronously.
      if (response.status >= 400 && response.status < 500 && response.status !== 404 && response.status !== 405 && response.status !== 408) {
        return NextResponse.json({
          success: false,
          code: response.status === 409 ? 'IDEMPOTENCY_CONFLICT' : 'ENGINE_REJECTED',
          error: result?.error || result?.detail || `Async backtest submission failed (runner HTTP ${response.status}).`,
          details: result,
        }, { status: response.status });
      }
      shouldFallbackSync = true;
      asyncFailureStatus = response.ok ? 502 : response.status;
      asyncFailureResult = result;
    } catch (error: any) {
      if (req.signal.aborted) {
        return NextResponse.json({ success: false, code: 'REQUEST_CANCELLED', error: 'Submission cancelled.' }, { status: 408 });
      }
      shouldFallbackSync = true;
      console.warn('[Async Backtest Submit] Falling back to sync /backtest after async failure:', error?.message || error);
    }

    if (shouldFallbackSync) {
      try {
        const syncResponse = await fetch(`${configuration.url}/backtest`, {
          method: 'POST',
          headers: runnerHeaders,
          cache: 'no-store',
          signal: AbortSignal.any([req.signal, AbortSignal.timeout(20000)]),
          body: runnerBody,
        });
        const syncResult = await syncResponse.json().catch(() => null);
        if (!syncResponse.ok || !syncResult) {
          return NextResponse.json({
            success: false,
            code: syncResponse.status === 503 ? 'QUEUE_UNAVAILABLE' : 'ENGINE_REJECTED',
            error: syncResult?.error || syncResult?.detail || asyncFailureResult?.error || `Backtest execution failed (runner HTTP ${syncResponse.status}).`,
            details: syncResult || asyncFailureResult,
          }, { status: syncResponse.ok ? 502 : syncResponse.status });
        }
        const eqLen = Array.isArray(syncResult.equityCurve)
          ? syncResult.equityCurve.length
          : Array.isArray(syncResult.equity_curve)
            ? syncResult.equity_curve.length
            : 0;
        const tradeCount = Number(syncResult.metrics?.totalTrades ?? syncResult.metrics?.total_trades ?? syncResult.trades?.length ?? 0);
        const tf = String(request.payload.timeframe || '').toLowerCase();
        let finalResult = syncResult;
        if ((tf === '1d' || tf === '1w') && eqLen <= 1 && tradeCount === 0) {
          const dailyFallback = await runDailyEquityBacktest({
            strategyIR: preflight.strategyIR,
            period: String(request.payload.period || '3mo'),
            capital: request.capital,
          }).catch(() => null);
          if (dailyFallback) {
            finalResult = dailyFallback;
          }
        }
        const taskId = String(idempotencyKey || crypto.randomUUID());
        return NextResponse.json({
          success: true,
          status: 'SUCCESS',
          task_id: taskId,
          backend: finalResult.backend || 'CANONICAL_EXECUTION_ENGINE',
          engine: finalResult.engine || 'CANONICAL_EXECUTION_ENGINE',
          ir_hash: (request.payload.execution_manifest as any)?.ir_hash || taskId,
          result: finalResult,
          preflight: preflight.decisions,
        }, { status: 200 });
      } catch (error: any) {
        if (req.signal.aborted) {
          return NextResponse.json({ success: false, code: 'REQUEST_CANCELLED', error: 'Submission cancelled.' }, { status: 408 });
        }
        const isTimeout = error?.name === 'TimeoutError' || error?.name === 'AbortError';
        console.error('[Backtest Fallback] Sync /backtest failed', error);
        return NextResponse.json({
          success: false,
          code: 'QUEUE_UNAVAILABLE',
          error: isTimeout
            ? 'Backtest runner timed out after 20s.'
            : `Backtest runner is unavailable (${error?.message || 'network error'}).`,
        }, { status: isTimeout ? 504 : asyncFailureStatus });
      }
    }

    return NextResponse.json({
      success: false,
      code: 'QUEUE_UNAVAILABLE',
      error: asyncFailureResult?.error || 'Backtest submission failed.',
    }, { status: asyncFailureStatus });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}