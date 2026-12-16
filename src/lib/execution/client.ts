'use client';

import { useEffect, useState } from 'react';
import { canonicalRevisionIR, canonicalBlueprintEnvelope } from './client-revision';

export type ExecutionCapability = {
  status: 'SUPPORTED' | 'SEMANTICS_UNSUPPORTED' | 'LIVE_UNAVAILABLE';
  engine: string | null;
  issues: Array<{ path: string; code: string; message: string }>;
  limitations: string[];
};

export type ExecutionCapabilities = {
  BACKTEST: ExecutionCapability;
  PAPER: ExecutionCapability;
  LIVE: ExecutionCapability;
};

export type BacktestTaskStatus = 'PENDING' | 'STARTED' | 'RETRY' | 'SUCCESS' | 'FAILURE' | 'CANCELLED';
export function validBacktestEvidence(evidence: unknown): evidence is BacktestRunEvidence {
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) return false;
  const value = evidence as Record<string, unknown>;
  return typeof value.task_id === 'string' && value.task_id.length > 0 &&
    typeof value.ir_hash === 'string' && /^sha256:[a-f0-9]{64}$/i.test(value.ir_hash) &&
    value.status === 'SUCCESS';
}

export function validRestoredTearsheet(data: any, expectedIrHash?: string | null): boolean {
  if (!data || data.evidence?.status !== 'SUCCESS') return false;
  if (!validBacktestEvidence(data.evidence)) return false;
  if (expectedIrHash && data.evidence.ir_hash !== expectedIrHash) return false;
  const metrics = data.metrics || data;
  return !!metrics && typeof metrics === 'object' && !Array.isArray(metrics);
}

export type BacktestRunEvidence = {
  task_id: string;
  idempotency_key: string;
  status: BacktestTaskStatus;
  backend?: string;
  engine?: string;
  ir_hash?: string;
  attempt_count?: number;
  period: string;
  strategy_id?: string;
  strategy_revision?: number;
  data_reference?: Record<string, unknown>;
  error?: string;
};

export function usExecutionSnapshotId(strategyIR: Record<string, unknown>): string {
  const snapshotId = (strategyIR as any).data_snapshot_id;
  if (typeof snapshotId !== 'string' || !/^[a-f0-9]{16}$/.test(snapshotId)) throw new Error('US_DATA_SNAPSHOT_REQUIRED: select a verified server-issued US data snapshot before running this US strategy.');
  return snapshotId;
}

export async function runUsLeanBacktest(options: {
  strategyIR: Record<string, unknown>;
  snapshotId: string;
  period?: string;
  revision?: { strategy_id: string; strategy_revision: number } | null;
  signal?: AbortSignal;
}): Promise<any> {
  if (!/^[a-f0-9]{16}$/.test(options.snapshotId)) throw new Error('US_DATA_SNAPSHOT_REQUIRED: a verified server snapshot ID is required.');
  const strategy = canonicalRevisionIR(options.strategyIR);
  const response = await fetch('/api/us/backtest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ strategy_ir: strategy, data_snapshot_id: options.snapshotId, period: options.period || '1Y', ...(options.revision || {}) }),
    signal: options.signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success || !result.task_id || !result.evidence || result.evidence.task_id !== result.task_id) throw new Error(result?.error || 'The private US LEAN worker did not return durable execution evidence.');
  if (result.execution_manifest?.engine !== 'US_LEAN_RESEARCH' || result.execution_manifest?.strategy_ir?.market?.symbols?.[0] !== strategy.market.symbols[0]) throw new Error('US execution identity did not match the requested US strategy.');
  if (result.data_reference?.snapshot !== options.snapshotId) throw new Error('US execution snapshot identity did not match the requested snapshot.');
  return normalizeResult(result.data || result.strategy || result.result, result.preflight, { ...result.evidence, period: options.period || '1Y', data_reference: result.data_reference });
}

export async function fetchExecutionPreflight(
  strategyIR: Record<string, unknown>,
  revision?: { strategy_id: string; strategy_revision: number } | null,
  signal?: AbortSignal,
  period?: string,
  snapshotId?: string,
): Promise<ExecutionCapabilities> {
  const strategy = canonicalRevisionIR(strategyIR);
  const response = await fetch('/api/execution/preflight', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ strategy_ir: strategy, ...revision, ...(period ? { period } : {}), ...(snapshotId ? { data_snapshot_id: snapshotId } : {}), ...canonicalBlueprintEnvelope(strategyIR, strategy) }),
    signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.preflight) throw new Error(result?.error || `Execution preflight failed (${response.status}).`);
  return result.preflight as ExecutionCapabilities;
}

export function useExecutionPreflight(
  strategyIR: Record<string, unknown> | null | undefined,
  revision?: { strategy_id: string; strategy_revision: number } | null,
  initialCapabilities?: ExecutionCapabilities | null,
  period?: string,
  snapshotId?: string,
) {
  const [capabilities, setCapabilities] = useState<ExecutionCapabilities | null>(initialCapabilities || null);
  const [checking, setChecking] = useState(Boolean(strategyIR));
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const serialized = (() => { try { return strategyIR ? JSON.stringify(strategyIR) : ''; } catch { return ''; } })();

  useEffect(() => {
    setCapabilities(initialCapabilities || null);
    setError(null);
    setChecking(Boolean(serialized));
    if (!serialized) return;
    let strategy: Record<string, any>;
    try {
      strategy = canonicalRevisionIR(JSON.parse(serialized));
    } catch {
      setError({ message: 'A complete canonical strategy IR is required before execution.' });
      setCapabilities(null);
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      setChecking(true);
      try {
        const response = await fetch('/api/execution/preflight', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            strategy_ir: strategy,
            ...revision,
            ...(period ? { period } : {}),
            ...(snapshotId ? { data_snapshot_id: snapshotId } : {}),
            ...canonicalBlueprintEnvelope(JSON.parse(serialized), strategy),
          }),
          signal: controller.signal,
        });
        const result = await response.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setCapabilities(null);
          setError({ message: result?.error || `Execution preflight failed (${response.status}).`, code: result?.code });
        } else {
          setCapabilities(result?.preflight || null);
        }
      } catch {
        if (!controller.signal.aborted) {
          setCapabilities(null);
          setError({ message: 'Execution preflight is unavailable. No action is enabled until the server can be reached.' });
        }
      } finally {
        if (!controller.signal.aborted) setChecking(false);
      }
    }, 300);
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [serialized, revision?.strategy_id, revision?.strategy_revision, initialCapabilities, period, snapshotId]);

  return { capabilities, checking, error };
}

const sleep = (milliseconds: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal.aborted) {
    reject(new DOMException('Backtest polling cancelled.', 'AbortError'));
    return;
  }
  const timer = setTimeout(resolve, milliseconds);
  signal.addEventListener('abort', () => { clearTimeout(timer); reject(new DOMException('Backtest polling cancelled.', 'AbortError')); }, { once: true });
});

export async function cancelBacktestTask(taskId: string): Promise<void> {
  const response = await fetch(`/api/ai-builder/execute/status/${encodeURIComponent(taskId)}`, { method: 'DELETE' });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.cancelled !== true) throw new Error(result?.error || 'The execution worker did not confirm cancellation.');
}

function normalizeResult(result: any, preflight: any, evidence: BacktestRunEvidence) {
  return {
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
    trades: result.trades || result.trade_log || result.fills,
    candles: result.candles,
    preflight,
    execution_engine: result.engine || evidence.engine,
    evidence,
  };
}

/** Submit durable work and poll its owner-bound task. No synchronous fallback. */
export async function runAsyncBacktest(options: {
  strategyIR: Record<string, unknown>;
  period: string;
  revision?: { strategy_id: string; strategy_revision: number } | null;
  idempotencyKey?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  onStatus?: (evidence: BacktestRunEvidence) => void;
}): Promise<any> {
  if (options.signal?.aborted) throw new Error('Backtest polling stopped before submission.');
  const controller = new AbortController();
  const externalAbort = () => controller.abort();
  options.signal?.addEventListener('abort', externalAbort, { once: true });
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 120_000);
  const idempotencyKey = options.idempotencyKey || crypto.randomUUID();
  try {
    const strategy = canonicalRevisionIR(options.strategyIR);
    const response = await fetch('/api/ai-builder/execute/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({
        strategy_spec: strategy,
        ...canonicalBlueprintEnvelope(options.strategyIR, strategy),
        period: options.period,
        ...(options.revision || {}),
      }),
      signal: controller.signal,
    });
    const submitted = await response.json().catch(() => null);
    if (!response.ok || !submitted?.task_id) {
      const fallback = submitted
        ? 'Backtest submission failed (missing task_id).'
        : `Backtest submission failed (HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}).`;
      const error = new Error(submitted?.error || fallback) as Error & { code?: string };
      error.code = submitted?.code;
      throw error;
    }
    if (submitted.result || submitted.status === 'SUCCESS' || submitted.equity_curve || submitted.equityCurve) {
      return normalizeResult(submitted.result || submitted, submitted.preflight, {
        task_id: submitted.task_id,
        idempotency_key: idempotencyKey,
        status: 'SUCCESS',
        backend: submitted.backend || 'CRUCIBLE_PORTFOLIO_ENGINE',
        engine: submitted.engine || 'CRUCIBLE_PORTFOLIO_CASH_V1',
        ir_hash: submitted.ir_hash || idempotencyKey,
        period: options.period,
      });
    }
    const baseEvidence: BacktestRunEvidence = {
      task_id: submitted.task_id,
      idempotency_key: idempotencyKey,
      status: 'PENDING',
      backend: submitted.backend,
      engine: submitted.engine,
      ir_hash: submitted.ir_hash,
      attempt_count: submitted.attempt_count || 0,
      period: options.period,
      strategy_id: options.revision?.strategy_id,
      strategy_revision: options.revision?.strategy_revision,
    };
    options.onStatus?.(baseEvidence);
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const statusResponse = await fetch(`/api/ai-builder/execute/status/${encodeURIComponent(submitted.task_id)}`, { signal: controller.signal, cache: 'no-store' });
      const task = await statusResponse.json().catch(() => null);
      if (!statusResponse.ok) throw new Error(task?.error || 'Backtest task status is unavailable.');
      if (!task || task.task_id !== submitted.task_id) throw new Error('Backtest task identity did not match the submitted task.');
      if (baseEvidence.ir_hash && task.ir_hash && task.ir_hash !== baseEvidence.ir_hash) throw new Error('Backtest result IR hash did not match the submitted strategy.');
      if (options.revision?.strategy_id && task.strategy_id && task.strategy_id !== options.revision.strategy_id) throw new Error('Backtest result strategy did not match the submitted revision.');
      if (options.revision?.strategy_revision && task.strategy_revision && Number(task.strategy_revision) !== options.revision.strategy_revision) throw new Error('Backtest result revision did not match the submitted revision.');
      const evidence = { ...baseEvidence, ...task, period: options.period } as BacktestRunEvidence;
      options.onStatus?.(evidence);
      if (task.status === 'SUCCESS') {
        if (!task.result || task.result.success !== true) throw new Error('The backtest worker returned an invalid result.');
        return normalizeResult(task.result, submitted.preflight, evidence);
      }
      if (task.status === 'FAILURE' || task.status === 'CANCELLED') {
        const error = new Error(task.error || task.result?.error || `Backtest ${task.status.toLowerCase()}.`) as Error & { evidence?: BacktestRunEvidence };
        error.evidence = evidence;
        throw error;
      }
      if (task.status !== 'PENDING' && task.status !== 'STARTED' && task.status !== 'RETRY') throw new Error('Unknown backtest task status.');
      await sleep(Math.min(1000 + attempt * 100, 2000), controller.signal);
    }
    throw new Error('Backtest timed out while waiting for the execution worker.');
  } catch (error) {
    if (controller.signal.aborted) {
      const timeoutError = new Error(options.signal?.aborted ? 'Backtest polling stopped. Cancel the durable task if it is still running.' : 'Backtest timed out. The durable task may still be running; retry when the worker is available.');
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', externalAbort);
  }
}
