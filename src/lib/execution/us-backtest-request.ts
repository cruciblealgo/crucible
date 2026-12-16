import { NextResponse } from 'next/server';
import { executionManifest, US_LEAN_ENGINE } from './manifest';
import { usWorkerConfiguration } from './us-data-readiness';
import { normalizedBacktestPeriod } from './execution-input';
import { assertUsAdapterRegistration } from './us-adapter-registry';
import type { VerifiedUsSnapshot } from './us-data-readiness';

export function usBacktestRequest(body: Record<string, any>, strategyIR: any, revision: any, snapshot: VerifiedUsSnapshot) {
  const capital = Number(body.initial_capital ?? body.capital ?? 100000);
  const riskPct = Number(body.risk_pct ?? 0.01);
  if (!Number.isFinite(capital) || capital <= 0 || !Number.isFinite(riskPct) || riskPct <= 0 || riskPct > 1) {
    return NextResponse.json({ success: false, code: 'EXECUTION_PARAMETERS_INVALID', error: 'Capital must be positive and risk_pct must be in (0, 1].' }, { status: 422 });
  }
  const manifest = executionManifest(strategyIR, US_LEAN_ENGINE);
  if (revision && revision.ir_hash !== manifest.ir_hash) return NextResponse.json({ success: false, code: 'STRATEGY_REVISION_MISMATCH', error: 'The US strategy no longer matches its canonical revision.' }, { status: 409 });
  const configuration = usWorkerConfiguration();
  if (!configuration) return NextResponse.json({ success: false, code: 'US_LEAN_NOT_CONFIGURED', error: 'The private US LEAN worker is not configured. No US backtest was dispatched.' }, { status: 503 });
  const adapter = assertUsAdapterRegistration(strategyIR.market.symbols[0]);
  const period = normalizedBacktestPeriod(body.period);
  if (period instanceof NextResponse) return period;
  return {
    configuration,
    payload: {
      execution_manifest: manifest,
      strategy_ir: manifest.strategy_ir,
      period,
      strategy_id: revision?.strategy_id ?? null,
      strategy_revision: revision?.revision ?? null,
      initial_capital_usd: capital,
      risk_pct: riskPct,
      snapshot: { snapshot_id: snapshot.snapshotId, manifest: snapshot.manifest, bars: snapshot.bars },
      adapter_contract: adapter,
      live: false,
    },
  };
}

export async function dispatchUsBacktest(payload: Record<string, unknown>, configuration: { url: string; secret: string }, userId: string, signal?: AbortSignal) {
  const response = await fetch(`${configuration.url}/backtest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Service-Auth': configuration.secret, 'X-User-ID': userId },
    body: JSON.stringify(payload),
    cache: 'no-store',
    signal: signal || AbortSignal.timeout(60000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) throw new Error(result?.error || result?.detail || 'The private US LEAN worker rejected the backtest.');
  return result;
}
