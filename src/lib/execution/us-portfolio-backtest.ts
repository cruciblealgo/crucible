import { createHash } from 'node:crypto';
import { canonicalJson } from './canonical-json';
import { executionManifest, US_LEAN_ENGINE, type ExecutionManifest } from './manifest';
import { normalizedBacktestPeriod } from './execution-input';
import type { CanonicalRevision } from './revisions';
import type { UsPortfolioContract } from './us-portfolio-contract';

import { loadUsPortfolioSnapshotBundle, commonUsPeriodWindow, type UsPortfolioSnapshotBundle } from './us-portfolio-data';
import { usWorkerConfiguration } from './us-data-readiness';

export const US_PORTFOLIO_ADAPTER = {
  implementation: 'FIXED_US_PORTFOLIO_LEAN', adapterVersion: 'portfolio-1.0.0',
  contractVersion: '1.2.0', semantics: 'DAILY_LONG_WHOLE_SHARE_MONTHLY_QUARTERLY',
} as const;

export function usPortfolioBacktestPayload(options: {
  contract: UsPortfolioContract;
  manifest: ExecutionManifest;
  revision: Pick<CanonicalRevision, 'strategy_id' | 'revision' | 'ir_hash'>;
  bundle: UsPortfolioSnapshotBundle;
  initialCapitalUsd: number;
}) {
  const { contract, manifest, revision, bundle, initialCapitalUsd } = options;
  if (manifest.engine !== US_LEAN_ENGINE || manifest.contract_version !== '1.2.0' || manifest.ir_hash !== revision.ir_hash || contract.strategy_ir_hash !== revision.ir_hash || contract.strategy_id !== revision.strategy_id || contract.strategy_revision !== revision.revision) throw new Error('STRATEGY_REVISION_MISMATCH: portfolio identity must match its owned canonical revision.');
  if (!Number.isFinite(initialCapitalUsd) || initialCapitalUsd < 5000) throw new Error('MINIMUM_PORTFOLIO_CAPITAL_REQUIRED: Whole-share US portfolio execution requires a minimum initial capital of $5,000 USD to prevent integer share truncation errors.');
  return {
    execution_manifest: manifest,
    portfolio_contract: contract,
    strategy_id: revision.strategy_id,
    strategy_revision: revision.revision,
    initial_capital_usd: initialCapitalUsd,
    snapshot_references: bundle.instruments.map(item => ({ instrument_id: item.instrument_id, snapshot: { snapshot_id: item.snapshot.snapshotId, manifest: item.snapshot.manifest, bars: item.snapshot.bars } })),
    snapshot_bundle_hash: bundle.bundle_hash,
    period: bundle.period,
    period_window: commonUsPeriodWindow(bundle.instruments.map(item => ({ instrument_id: item.instrument_id, first_bar: item.snapshot.manifest.first_bar, last_bar: item.snapshot.manifest.last_bar })), bundle.period),
    adapter_contract: US_PORTFOLIO_ADAPTER,
    live: false as const,
  };
}

export type UsPortfolioBacktestPayload = ReturnType<typeof usPortfolioBacktestPayload>;

export function usPortfolioTaskId(payload: UsPortfolioBacktestPayload): string {
  return createHash('sha256').update(canonicalJson(payload), 'utf8').digest('hex');
}

/** Server-only preparation. No execution route is enabled until the configured
 * worker explicitly supports the exact portfolio adapter. */
export async function prepareUsPortfolioBacktest(options: {
  strategyIR: Parameters<typeof executionManifest>[0];
  contract: UsPortfolioContract;
  revision: Pick<CanonicalRevision, 'strategy_id' | 'revision' | 'ir_hash'>;
  snapshotReferences: Array<{ instrument_id: string; snapshot_id: string }>;
  period: unknown;
  initialCapitalUsd: number;
}) {
  const manifest = executionManifest(options.strategyIR, US_LEAN_ENGINE);
  const bundle = await loadUsPortfolioSnapshotBundle(options.contract, options.snapshotReferences, options.period);
  const payload = usPortfolioBacktestPayload({ contract: options.contract, manifest, revision: options.revision, bundle, initialCapitalUsd: options.initialCapitalUsd });
  return { payload, task_id: usPortfolioTaskId(payload), configuration: usWorkerConfiguration() };
}

export function usPortfolioWorkerCapability(configuration: ReturnType<typeof usWorkerConfiguration>) {
  if (!configuration) return { available: false, reason: 'US_LEAN_NOT_CONFIGURED' } as const;
  const adapters = (process.env.US_LEAN_PORTFOLIO_ADAPTERS || '').split(',').map(item => item.trim()).filter(Boolean);
  if (!adapters.includes(US_PORTFOLIO_ADAPTER.adapterVersion)) return { available: false, reason: 'US_PORTFOLIO_WORKER_NOT_CONFIGURED' } as const;
  return { available: true, configuration, note: 'Worker configuration is not replay or operational certification.' } as const;
}
