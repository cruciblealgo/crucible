import { createHash } from 'node:crypto';
import { z } from 'zod';
import { canonicalJson } from '@/lib/execution/canonical-json';
import { sha256Schema, timestampSchema, uuidSchema } from './contracts';

export const runManifestSchema = z.object({
  run_id: uuidSchema,
  mode: z.enum(['BACKTEST', 'FORWARD_PAPER', 'LIVE_USER_DIRECTED']),
  strategy_revision: z.number().int().positive(),
  strategy_ir_hash: sha256Schema,
  engine_contract: z.literal('CRUCIBLE_PORTFOLIO_CASH_V1'),
  engine_source_digest: sha256Schema,
  data_release_hash: sha256Schema,
  dataset_id: uuidSchema,
  universe_snapshot_hash: sha256Schema,
  execution_policy_hash: sha256Schema,
  cost_schedule_version: z.string().min(1).max(80),
  tax_schedule_version: z.string().min(1).max(80),
  calendar_version: z.string().min(1).max(80),
  parameters: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
  deterministic_seed: z.number().int().nonnegative(),
  started_at: timestampSchema,
  input_event_hashes: z.array(sha256Schema).min(1),
  decision_event_hashes: z.array(sha256Schema),
});
export type RunManifest = z.infer<typeof runManifestSchema>;

export function runManifestHash(manifest: RunManifest): string {
  return `sha256:${createHash('sha256').update(canonicalJson(manifest), 'utf8').digest('hex')}`;
}

export function createRunManifest(input: RunManifest): RunManifest {
  const manifest = runManifestSchema.parse(input);
  if (manifest.mode === 'FORWARD_PAPER' && manifest.data_release_hash === manifest.universe_snapshot_hash) throw new Error('FORWARD_EVIDENCE_IDENTITY_INVALID');
  return manifest;
}

export interface DecisionEvent {
  event_id: string;
  occurred_at: string;
  kind: string;
  payload: unknown;
}

export function decisionEventHash(event: DecisionEvent): string {
  return `sha256:${createHash('sha256').update(canonicalJson(event), 'utf8').digest('hex')}`;
}

export function assertForwardPaperManifest(manifest: RunManifest, firstEventAt: string): void {
  if (manifest.mode !== 'FORWARD_PAPER') throw new Error('FORWARD_PAPER_ONLY');
  if (Date.parse(manifest.started_at) > Date.parse(firstEventAt)) throw new Error('FORWARD_PAPER_BACKFILL_FORBIDDEN: first recorded live event cannot precede deployment.');
}
