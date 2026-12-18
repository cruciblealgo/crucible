import { createHash } from 'node:crypto';
import { canonicalJson } from './canonical-json';
import { loadVerifiedUsSnapshot as loadSnapshot, type VerifiedUsSnapshot } from './us-data-readiness';
import { normalizedBacktestPeriod } from './execution-input';
import type { UsPortfolioContract } from './us-portfolio-contract';
import { requiredUsPeriodStart } from './us-period';

export { requiredUsPeriodStart } from './us-period';

export function commonUsPeriodWindow(
  snapshots: Array<{ instrument_id: string; first_bar: string; last_bar: string }>,
  period: string,
): { start: string; last_session: string } {
  const lastSession = snapshots.map(snapshot => Date.parse(snapshot.last_bar)).reduce((latest, timestamp) => Math.min(latest, timestamp), Infinity);
  if (!snapshots.length || !Number.isFinite(lastSession)) throw new Error('US_DATA_COVERAGE_INVALID: common portfolio last session is unavailable.');
  const requiredStart = requiredUsPeriodStart(period, new Date(lastSession).toISOString());
  for (const snapshot of snapshots) {
    if (Date.parse(snapshot.first_bar) > Date.parse(requiredStart)) throw new Error(`US_DATA_COVERAGE_INSUFFICIENT: ${snapshot.instrument_id} does not cover the common requested ${period} window.`);
  }
  return { start: requiredStart, last_session: new Date(lastSession).toISOString() };
}

export function validateUsSnapshotPeriod(snapshot: VerifiedUsSnapshot, period: string): void {
  if (snapshot.manifest.feed !== 'ALPACA_SIP_HISTORICAL' || snapshot.manifest.coverage !== 'CONSOLIDATED_US_HISTORICAL') throw new Error('US_DATA_COVERAGE_INVALID: historical consolidated SIP is required; IEX is not a substitute.');
  if (snapshot.manifest.adjustment !== 'raw') throw new Error('US_DATA_COVERAGE_INVALID: raw bars and separate corporate-action evidence are required for portfolio accounting.');
  const timestamp = (value: string) => Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
  const start = timestamp(snapshot.manifest.start);
  const end = timestamp(snapshot.manifest.end);
  const firstBar = Date.parse(snapshot.manifest.first_bar);
  const lastBar = Date.parse(snapshot.manifest.last_bar);
  // Alpaca's request end is exclusive: a daily bar timestamped on the requested
  // end date is not included in the response. Weekend/holiday boundaries may
  // contain no bars; only bars outside the requested interval are inconsistent.
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || firstBar < start || firstBar >= end || lastBar < start || lastBar >= end) throw new Error('US_DATA_COVERAGE_INVALID: bars fall outside the snapshot request interval.');
  const requiredStart = requiredUsPeriodStart(period, snapshot.manifest.last_bar);
  if (Date.parse(snapshot.manifest.first_bar) > Date.parse(requiredStart)) throw new Error(`US_DATA_COVERAGE_INSUFFICIENT: ${snapshot.manifest.instrument_id} does not cover the requested ${period} period.`);
  if (!Array.isArray((snapshot.manifest as any).corporate_actions) || !Array.isArray((snapshot.manifest as any).delistings)) throw new Error('US_CORPORATE_ACTION_EVIDENCE_REQUIRED: verified corporate-action and delisting manifests are required before portfolio execution.');
  if ((snapshot.manifest as any).delistings.length) throw new Error('US_DELISTING_LIFECYCLE_UNSUPPORTED: nonempty delistings require a separately implemented lifecycle; no portfolio result is permitted.');
  if ((snapshot.manifest as any).corporate_actions.some((action: any) => !['DIVIDEND', 'SPLIT'].includes(action.action_type))) throw new Error('US_CORPORATE_ACTION_UNSUPPORTED: only explicit dividends and simple splits are supported by this portfolio milestone.');
}

export interface UsPortfolioSnapshotBundle {
  bundle_hash: string;
  period: string;
  instruments: Array<{ instrument_id: string; snapshot: VerifiedUsSnapshot }>;
}

type SnapshotLoader = typeof loadSnapshot;

export async function buildUsPortfolioSnapshotBundle(
  contract: UsPortfolioContract,
  references: Array<{ instrument_id: string; snapshot_id: string }>,
  requestedPeriod: unknown,
  snapshotLoader: SnapshotLoader = loadSnapshot,
): Promise<UsPortfolioSnapshotBundle> {
  const period = normalizedBacktestPeriod(requestedPeriod);
  if (typeof period !== 'string') throw new Error('EXECUTION_PARAMETERS_INVALID: an explicit supported period is required.');
  const expected = [...new Set(contract.assets.map(asset => asset.instrument_id))].sort();
  const supplied = references.map(reference => reference.instrument_id).sort();
  if (references.length !== expected.length || JSON.stringify(supplied) !== JSON.stringify(expected)) throw new Error('US_DATA_BUNDLE_INVALID: exactly one snapshot reference per portfolio instrument is required.');
  const instruments = [];
  for (const instrumentId of expected) {
    const reference = references.find(item => item.instrument_id === instrumentId)!;
    const snapshot = await snapshotLoader(reference.snapshot_id, instrumentId);
    validateUsSnapshotPeriod(snapshot, period);
    instruments.push({ instrument_id: instrumentId, snapshot });
  }
  commonUsPeriodWindow(instruments.map(item => ({ instrument_id: item.instrument_id, first_bar: item.snapshot.manifest.first_bar, last_bar: item.snapshot.manifest.last_bar })), period);
  const identity = instruments.map(item => ({
    instrument_id: item.instrument_id,
    snapshot_id: item.snapshot.snapshotId,
    bars_sha256: item.snapshot.manifest.bars_sha256,
    raw_response_sha256: item.snapshot.manifest.raw_response_sha256,
    corporate_actions_sha256: (item.snapshot.manifest as any).corporate_actions_sha256,
    delistings_sha256: (item.snapshot.manifest as any).delistings_sha256,
  }));
  const bundleHash = `sha256:${createHash('sha256').update(canonicalJson({ period, instruments: identity }), 'utf8').digest('hex')}`;
  return { bundle_hash: bundleHash, period, instruments };
}

export async function loadUsPortfolioSnapshotBundle(
  contract: UsPortfolioContract,
  references: Array<{ instrument_id: string; snapshot_id: string }>,
  requestedPeriod: unknown,
): Promise<UsPortfolioSnapshotBundle> {
  return buildUsPortfolioSnapshotBundle(contract, references, requestedPeriod, loadSnapshot);
}
