import { NextResponse } from 'next/server';
import { preflightStrategy } from './preflight';
import { getBlueprintExecutionSupport } from '@/lib/strategyCompiler';

/** Server-side inspection only. Client runnable/support flags are never grants. */
export function blueprintInspection(body: Record<string, any>) {
  const candidate = body.strategy_ir ?? body.strategy_spec ?? body.strategy_schema ?? body.schema ?? body.resolved_strategy ?? body.strategy;
  const rawIR = candidate?.resolved_strategy ?? candidate?.strategy_ir ?? candidate;
  if (!rawIR?.legacy_blueprint) return undefined;
  const support = getBlueprintExecutionSupport(rawIR.legacy_blueprint, rawIR);
  return {
    legacyBlueprint: {
      errors: Array.isArray(rawIR.blueprint_normalization_errors) ? rawIR.blueprint_normalization_errors : [],
      support,
    },
    blueprintCertification: {
      engineVersion: '1.0.0',
      dataSnapshotHash: typeof body.data_snapshot_hash === 'string' ? body.data_snapshot_hash : '',
    },
  };
}

export function executionPreflight(body: Record<string, any>, mode: 'BACKTEST' | 'PAPER' | 'LIVE' = 'BACKTEST') {
  return preflightStrategy(body, mode, blueprintInspection(body));
}

export const BACKTEST_PERIODS: Record<string, string> = {
  '3M': '3mo', '3MO': '3mo',
  '1Y': '1y', '1YR': '1y',
  '3Y': '3y', '3YR': '3y',
  '5Y': '5y', '5YR': '5y',
  '10Y': '10y', '10YR': '10y',
};

export function normalizedBacktestPeriod(value: unknown): string | NextResponse {
  const period = String(value || '1y').toUpperCase();
  const normalized = BACKTEST_PERIODS[period];
  if (!normalized) return NextResponse.json({
    success: false,
    code: 'EXECUTION_PARAMETERS_INVALID',
    error: 'period must be one of 3mo, 1y, 3y, 5y, or 10y; unsupported periods are never substituted.',
  }, { status: 422 });
  return normalized;
}
