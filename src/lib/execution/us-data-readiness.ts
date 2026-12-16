import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { UsBarSchema, sha256Json, validateBars } from '@/lib/market-data/snapshot';
import { validateCorporateActionTimeline, validateDelistings } from '@/lib/market-data/corporate-actions';

const SnapshotManifestSchema = z.object({
  schema_version: z.literal('1.0.0'),
  instrument_id: z.string(),
  listing_venue: z.string(),
  provider: z.literal('ALPACA'),
  feed: z.enum(['ALPACA_IEX', 'ALPACA_SIP_HISTORICAL']),
  coverage: z.enum(['SINGLE_VENUE_IEX', 'CONSOLIDATED_US_HISTORICAL']),
  timeframe: z.literal('1Day'),
  start: z.string(),
  end: z.string(),
  adjustment: z.enum(['raw', 'split', 'dividend', 'spin-off', 'all']),
  completed_bars_only: z.literal(true),
  bar_count: z.number().int().positive(),
  first_bar: z.string(),
  last_bar: z.string(),
  bars_sha256: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  raw_response_sha256: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  entitlement: z.object({ status: z.enum(['INTERNAL_APPROVED', 'BYOK_APPROVED']), reference: z.string().min(1) }),
  corporate_actions: z.array(z.unknown()).optional(),
  corporate_actions_sha256: z.string().regex(/^sha256:[a-f0-9]{64}$/).optional(),
  delistings: z.array(z.unknown()).optional(),
  delistings_sha256: z.string().regex(/^sha256:[a-f0-9]{64}$/).optional(),
  splits: z.array(z.unknown()).optional(),
  splits_sha256: z.string().regex(/^sha256:[a-f0-9]{64}$/).optional(),
});

export interface VerifiedUsSnapshot {
  snapshotId: string;
  manifest: z.infer<typeof SnapshotManifestSchema>;
  bars: z.infer<typeof UsBarSchema>[];
}

export function hashSnapshotBars(bars: unknown): string {
  return sha256Json(bars);
}

export async function loadVerifiedUsSnapshot(snapshotId: string, instrumentId: string): Promise<VerifiedUsSnapshot> {
  if (!/^[a-f0-9]{16}$/.test(snapshotId)) throw new Error('US_DATA_SNAPSHOT_INVALID: snapshot ID must be a server-issued 16-character hash.');
  const directory = path.resolve(process.env.US_DATA_SNAPSHOT_DIR || 'data/us-snapshots', instrumentId.replace(':', '-'), snapshotId);
  if (!directory.startsWith(path.resolve(process.env.US_DATA_SNAPSHOT_DIR || 'data/us-snapshots') + path.sep)) throw new Error('US_DATA_SNAPSHOT_INVALID: invalid storage path.');
  const manifest = SnapshotManifestSchema.parse(JSON.parse(await readFile(path.join(directory, 'manifest.json'), 'utf8')));
  const bars = z.array(UsBarSchema).parse(JSON.parse(await readFile(path.join(directory, 'bars.json'), 'utf8')));
  if (manifest.instrument_id !== instrumentId || manifest.bar_count !== bars.length || manifest.first_bar !== bars[0]?.timestamp || manifest.last_bar !== bars[bars.length - 1]?.timestamp) throw new Error('US_DATA_SNAPSHOT_INTEGRITY: snapshot identity/count does not match its bars.');
  validateBars(bars, { adjustment: manifest.adjustment });
  if (hashSnapshotBars(bars) !== manifest.bars_sha256) throw new Error('US_DATA_SNAPSHOT_INTEGRITY: normalized bar hash mismatch.');
  if (snapshotId !== manifest.bars_sha256.slice(7, 23)) throw new Error('US_DATA_SNAPSHOT_INTEGRITY: server snapshot ID does not match its bar hash.');
  let research: any;
  try {
    research = JSON.parse(await readFile(path.join(directory, 'research.json'), 'utf8'));
  } catch {
    throw new Error('US_RESEARCH_INPUT_REQUIRED: immutable normalized corporate-action and lifecycle evidence is required for generic LEAN conversion.');
  }
  if (research.instrument_id !== instrumentId || research.bars_sha256 !== manifest.bars_sha256 || research.snapshot_id !== snapshotId || research.bars?.length !== bars.length || sha256Json(research.bars) !== manifest.bars_sha256 || research.listing_venue !== manifest.listing_venue || research.feed !== manifest.feed || research.adjustment !== manifest.adjustment || research.first_bar !== manifest.first_bar || research.last_bar !== manifest.last_bar) {
    throw new Error('US_RESEARCH_IDENTITY_INVALID: enriched snapshot does not match its verified bars and provider identity.');
  }
  if (research.corporate_actions_sha256 !== sha256Json(research.corporate_actions) || research.delistings_sha256 !== sha256Json(research.delistings) || research.splits_sha256 !== sha256Json(research.splits)) {
    throw new Error('US_CORPORATE_ACTION_INTEGRITY: normalized lifecycle evidence hash mismatch.');
  }
  const actions = validateCorporateActionTimeline(research.corporate_actions, instrumentId);
  const delistings = validateDelistings(research.delistings, instrumentId);
  if (delistings.length > 0) throw new Error('SEMANTICS_UNSUPPORTED: delisting lifecycle execution is not implemented by the generic engine.');
  if (!Array.isArray(research.unsupported_corporate_actions) || research.unsupported_corporate_actions.length > 0) {
    throw new Error('SEMANTICS_UNSUPPORTED: snapshot includes split/merger/other corporate-action lifecycle events or invalid lifecycle evidence that is not implemented by the generic engine.');
  }
  return { snapshotId, manifest: { ...manifest, corporate_actions: actions, corporate_actions_sha256: research.corporate_actions_sha256, delistings, delistings_sha256: research.delistings_sha256, splits: research.splits, splits_sha256: research.splits_sha256 }, bars };
}

export function usWorkerConfiguration() {
  const url = (process.env.US_LEAN_RUNNER_URL || '').replace(/\/+$/, '');
  const secret = process.env.US_LEAN_RUNNER_SECRET || '';
  return url && secret ? { url, secret } : null;
}
