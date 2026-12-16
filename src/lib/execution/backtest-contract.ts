import { NextResponse } from 'next/server';
import type { z } from 'zod';
import type { StrategyMasterSchema } from '@/schemas/masterSchema';
import type { ExecutionMode, PreflightFailure, PreflightSuccess } from './preflight';
import type { CanonicalRevision } from './revisions';
import { revisionRepository } from './revisions';
import { executionManifest } from './manifest';
import { normalizedBacktestPeriod } from './execution-input';

export type StrategyIR = z.infer<typeof StrategyMasterSchema>;

export function preflightSuccessResponse(result: PreflightSuccess, requestedMode: ExecutionMode): NextResponse {
  const selected = result.decisions[requestedMode];
  if (requestedMode === 'LIVE') {
    return NextResponse.json({
      success: false,
      code: 'LIVE_DEPLOYMENT_NOT_IMPLEMENTED',
      error: selected.issues[0].message,
      issues: selected.issues,
      preflight: result.decisions,
    }, { status: 501 });
  }
  return NextResponse.json({ success: true, preflight: result.decisions });
}

export function preflightFailureResponse(result: PreflightFailure): NextResponse {
  return NextResponse.json({
    success: false,
    code: result.code,
    error: result.error,
    issues: result.issues,
    details: result.issues,
    preflight: result.preflight,
  }, { status: result.status });
}

export function runnerConfiguration(): { url: string; secret: string } | null {
  const url = (process.env.BACKTEST_RUNNER_URL || process.env.GCP_BACKTEST_SERVICE_URL || '').replace(/\/+$/, '');
  const secret = process.env.BACKTEST_RUNNER_SECRET || '';
  return url && secret ? { url, secret } : null;
}

export function runnerConfigurationResponse(): NextResponse {
  return NextResponse.json({
    success: false,
    code: 'ENGINE_NOT_CONFIGURED',
    error: 'Canonical backtest runner authentication is not configured.',
  }, { status: 503 });
}

export async function runnerErrorResponse(response: Response): Promise<NextResponse> {
  const result: unknown = await response.json().catch(() => null);
  const body = result && typeof result === 'object' ? result as Record<string, unknown> : null;
  const detail = body?.detail ?? body?.error;
  const semantic = response.status === 422 && typeof detail === 'string' && detail.startsWith('SEMANTICS_UNSUPPORTED');
  return NextResponse.json({
    success: false,
    code: semantic ? 'SEMANTICS_UNSUPPORTED' : response.ok ? 'ENGINE_RESULT_INVALID' : 'ENGINE_REJECTED',
    error: semantic ? detail : 'Canonical backtest runner rejected the strategy IR.',
    details: result,
  }, { status: response.ok ? 502 : response.status });
}

export function backtestUnavailableResponse(error: unknown): NextResponse {
  console.error('[Canonical Backtest] Request failed', error);
  return NextResponse.json({ success: false, code: 'ENGINE_UNAVAILABLE', error: 'Backtest service unavailable.' }, { status: 503 });
}

export async function loadRequestedRevision(
  body: Record<string, unknown>,
  userId: string,
): Promise<CanonicalRevision | null | NextResponse> {
  const hasStrategyId = body.strategy_id !== undefined && body.strategy_id !== null && body.strategy_id !== '';
  const hasRevision = body.strategy_revision !== undefined && body.strategy_revision !== null && body.strategy_revision !== '';
  if (!hasStrategyId && !hasRevision) return null;
  const revisionNumber = Number(body.strategy_revision);
  if (!hasStrategyId || !hasRevision || typeof body.strategy_id !== 'string' || !Number.isSafeInteger(revisionNumber) || revisionNumber < 1) {
    return NextResponse.json({
      success: false,
      code: 'REVISION_REFERENCE_INVALID',
      error: 'strategy_id and a positive integer strategy_revision must be supplied together.',
    }, { status: 422 });
  }
  const revision = await revisionRepository().getRevision(userId, body.strategy_id, revisionNumber);
  if (!revision) {
    return NextResponse.json({
      success: false,
      code: 'REVISION_NOT_FOUND',
      error: 'Canonical strategy revision was not found for this account.',
    }, { status: 404 });
  }
  return revision;
}

export function backtestRequest(
  strategyIR: StrategyIR,
  body: Record<string, unknown>,
  userId: string,
  revision?: Pick<CanonicalRevision, 'strategy_id' | 'revision' | 'ir_hash'>,
): { capital: number; riskPct: number; payload: Record<string, unknown> } | NextResponse {
  const capital = Number(body.initial_capital ?? body.capital ?? 100000);
  const riskPct = Number(body.risk_pct ?? 0.01);
  if (!Number.isFinite(capital) || capital <= 0 || !Number.isFinite(riskPct) || riskPct <= 0 || riskPct > 1) {
    return NextResponse.json({
      success: false,
      code: 'EXECUTION_PARAMETERS_INVALID',
      error: 'Capital must be positive and risk_pct must be a fraction in (0, 1].',
    }, { status: 422 });
  }
  const period = normalizedBacktestPeriod(body.period);
  if (period instanceof NextResponse) return period;
  const manifest = executionManifest(strategyIR);
  if (revision && revision.ir_hash !== manifest.ir_hash) {
    return NextResponse.json({ success: false, code: 'STRATEGY_REVISION_MISMATCH', error: 'The submitted IR does not match the canonical strategy revision.' }, { status: 409 });
  }
  return {
    capital,
    riskPct,
    payload: {
      execution_manifest: manifest,
      strategy_ir: manifest.strategy_ir,
      strategy_spec: manifest.strategy_ir,
      period,
      capital,
      risk_pct: riskPct,
      asset: strategyIR.market.symbols[0],
      timeframe: strategyIR.timeframe.candle_interval,
      user_id: userId,
      strategy_id: revision?.strategy_id,
      strategy_revision: revision?.revision,
    },
  };
}

export async function executeCanonicalBacktest(options: {
  strategyIR: StrategyIR;
  body: Record<string, unknown>;
  userId: string;
  request: Request;
  revision?: Pick<CanonicalRevision, 'strategy_id' | 'revision' | 'ir_hash'>;
}): Promise<Response | NextResponse> {
  const configuration = runnerConfiguration();
  if (!configuration) return runnerConfigurationResponse();
  const request = backtestRequest(options.strategyIR, options.body, options.userId, options.revision);
  if (request instanceof NextResponse) return request;
  try {
    return await fetch(`${configuration.url}/backtest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Service-Auth': configuration.secret,
        'X-User-ID': options.userId,
      },
      cache: 'no-store',
      signal: AbortSignal.any([options.request.signal, AbortSignal.timeout(60000)]),
      body: JSON.stringify(request.payload),
    });
  } catch (error) {
    if (options.request.signal.aborted) {
      return NextResponse.json({ success: false, code: 'REQUEST_CANCELLED', error: 'Backtest request cancelled.' }, { status: 408 });
    }
    return backtestUnavailableResponse(error);
  }
}
