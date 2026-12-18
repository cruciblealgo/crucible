import { createServiceClient } from '@/lib/supabase/service';
import { preflightStrategy } from './preflight';
import { createHash } from 'node:crypto';
import { executionManifest, canonicalExecutionIR } from './manifest';
import { canonicalJson, canonicalizeJson } from './canonical-json';
import type { StrategyIR } from './contract';
import { StrategyMasterSchema } from '@/schemas/masterSchema';
import { z } from 'zod';

export const RevisionIdentitySchema = z.object({
  strategyId: z.string().uuid().optional(),
  parentRevision: z.number().int().positive().nullable().default(null),
});

export interface CanonicalRevision {
  strategy_id: string;
  revision: number;
  parent_revision: number | null;
  canonical_ir: Record<string, unknown>;
  ir_hash: string;
  schema_version: string;
  certification_status: 'DRAFT' | 'PREFLIGHT_SUPPORTED' | 'SEMANTICS_UNSUPPORTED' | 'CERTIFIED';
  certification: Record<string, unknown>;
  authoring_provenance: Record<string, unknown>;
  created_at?: string;
}

export interface RevisionRepository {
  insertRevision(input: {
    userId: string;
    strategyId?: string;
    parentRevision?: number | null;
    strategyIR: StrategyIR;
    provenance?: Record<string, unknown>;
    certification?: { status: CanonicalRevision['certification_status']; decisions: unknown };
  }): Promise<CanonicalRevision>;
  getRevision(userId: string, strategyId: string, revision: number): Promise<CanonicalRevision | null>;
  getLatestRevision?(userId: string, strategyId: string): Promise<CanonicalRevision | null>;
  listRevisions?(userId: string, strategyId: string, limit?: number): Promise<CanonicalRevision[]>;
}

export class StrategyRevisionError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

function isDerivativesIR(ir: any): boolean {
  const ac = String(ir?.market?.asset_class || ir?.asset_class || '').toUpperCase();
  return (ac === 'OPTIONS' || ac === 'FUTURES') && Boolean(ir?.meta && ir?.market && ir?.timeframe);
}

export function verifiedCanonicalRevision(revision: CanonicalRevision | null): CanonicalRevision | null {
  if (!revision) return null;
  try {
    if (isDerivativesIR(revision.canonical_ir)) {
      const canonical = canonicalizeJson(revision.canonical_ir) as Record<string, unknown>;
      const expectedHash = `sha256:${createHash('sha256').update(canonicalJson(canonical)).digest('hex')}`;
      if (expectedHash !== revision.ir_hash) throw new StrategyRevisionError('REVISION_INTEGRITY_FAILED', 'Stored canonical revision hash does not match its strategy IR.');
      return { ...revision, canonical_ir: canonical };
    }
    const manifest = executionManifest(StrategyMasterSchema.parse(revision.canonical_ir));
    if (manifest.ir_hash !== revision.ir_hash) throw new StrategyRevisionError('REVISION_INTEGRITY_FAILED', 'Stored canonical revision hash does not match its strategy IR.');
    if (canonicalJson(manifest.strategy_ir) !== canonicalJson(canonicalExecutionIR(StrategyMasterSchema.parse(revision.canonical_ir)))) throw new StrategyRevisionError('REVISION_INTEGRITY_FAILED', 'Stored canonical revision is not in canonical form.');
    return { ...revision, canonical_ir: manifest.strategy_ir };
  } catch (error) {
    if (error instanceof StrategyRevisionError) throw error;
    throw new StrategyRevisionError('REVISION_INTEGRITY_FAILED', 'Stored canonical revision failed schema or identity validation.');
  }
}

export class RevisionConflictError extends Error {
  readonly code = 'STRATEGY_REVISION_CONFLICT';
}

export function revisionFromIR(strategyIR: StrategyIR, provenance: Record<string, unknown> = {}, certification?: { status: CanonicalRevision['certification_status']; decisions: unknown }): Omit<CanonicalRevision, 'strategy_id' | 'revision' | 'parent_revision'> {
  if (isDerivativesIR(strategyIR)) {
    const canonical = canonicalizeJson(strategyIR) as Record<string, unknown>;
    const irHash = `sha256:${createHash('sha256').update(canonicalJson(canonical)).digest('hex')}`;
    return {
      canonical_ir: canonical,
      ir_hash: irHash,
      schema_version: '1.0.0',
      certification_status: certification?.status || 'PREFLIGHT_SUPPORTED',
      certification: certification?.decisions !== undefined ? certification.decisions as Record<string, unknown> : {
        status: 'PREFLIGHT_ONLY_NOT_ENGINE_CERTIFIED',
        decisions: {},
      },
      authoring_provenance: provenance,
    };
  }
  const manifest = executionManifest(StrategyMasterSchema.parse(strategyIR));
  const preflight = preflightStrategy(strategyIR, 'BACKTEST');
  const supported = preflight.ok;
  const certificationStatus = certification?.status || (supported ? 'PREFLIGHT_SUPPORTED' : 'SEMANTICS_UNSUPPORTED');
  if (certificationStatus === 'CERTIFIED') throw new StrategyRevisionError('CERTIFICATION_EVIDENCE_REQUIRED', 'A revision cannot self-declare engine certification.');
  return {
    canonical_ir: manifest.strategy_ir,
    ir_hash: manifest.ir_hash,
    schema_version: '1.0.0',
    certification_status: certificationStatus,
    certification: certification?.decisions !== undefined ? certification.decisions as Record<string, unknown> : {
      status: supported ? 'PREFLIGHT_ONLY_NOT_ENGINE_CERTIFIED' : 'BLOCKED',
      decisions: preflight.ok ? preflight.decisions : { BACKTEST: { issues: preflight.issues } },
    },
    authoring_provenance: provenance,
  };
}

export class SupabaseRevisionRepository implements RevisionRepository {
  async insertRevision({ userId, strategyId, parentRevision = null, strategyIR, provenance = {}, certification }: {
    userId: string;
    strategyId?: string;
    parentRevision?: number | null;
    strategyIR: StrategyIR;
    provenance?: Record<string, unknown>;
    certification?: { status: CanonicalRevision['certification_status']; decisions: unknown };
  }): Promise<CanonicalRevision> {
    const identity = RevisionIdentitySchema.parse({ strategyId, parentRevision });
    const content = revisionFromIR(strategyIR, provenance, certification);
    const service = createServiceClient();
    const id = identity.strategyId || crypto.randomUUID();
    if (identity.strategyId && identity.parentRevision === null) {
      throw new RevisionConflictError('Editing an existing strategy requires its latest parent_revision.');
    }
    if (identity.parentRevision !== null) {
      const { data: parent, error } = await service
        .from('strategy_revisions')
        .select('strategy_id,revision,ir_hash')
        .eq('user_id', userId)
        .eq('strategy_id', id)
        .eq('revision', identity.parentRevision)
        .maybeSingle();
      if (error) throw new Error('Parent strategy revision could not be verified');
      if (!parent || parent.ir_hash === content.ir_hash) {
        throw new RevisionConflictError(parent ? 'The new revision must differ from its parent.' : 'Parent strategy revision does not belong to this account.');
      }
      const { data: latest, error: latestError } = await service
        .from('strategy_revisions')
        .select('revision')
        .eq('user_id', userId)
        .eq('strategy_id', id)
        .order('revision', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestError) throw new Error('Latest strategy revision could not be resolved');
      if (Number(latest?.revision) !== identity.parentRevision) {
        throw new RevisionConflictError('The strategy changed since it was loaded. Reload the latest revision before saving.');
      }
    }
    const revision = Number(identity.parentRevision || 0) + 1;
    const { data, error: insertError } = await service
      .from('strategy_revisions')
      .insert({
        strategy_id: id,
        revision,
        user_id: userId,
        parent_revision: parentRevision,
        created_by: userId,
        ...content,
      })
      .select('strategy_id,revision,parent_revision,canonical_ir,ir_hash,schema_version,certification_status,certification,authoring_provenance,created_at')
      .single();
    if (insertError || !data) {
      if (insertError?.code === '23505') throw new RevisionConflictError('This exact canonical IR revision already exists or its parent changed concurrently.');
      throw new Error(insertError?.message || 'Canonical strategy revision could not be persisted');
    }
    return data as CanonicalRevision;
  }

  async getLatestRevision(userId: string, strategyId: string): Promise<CanonicalRevision | null> {
    const { data, error } = await createServiceClient()
      .from('strategy_revisions')
      .select('strategy_id,revision,parent_revision,canonical_ir,ir_hash,schema_version,certification_status,certification,authoring_provenance,created_at')
      .eq('user_id', userId)
      .eq('strategy_id', strategyId)
      .order('revision', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error('Latest strategy revision could not be loaded');
    return verifiedCanonicalRevision((data || null) as CanonicalRevision | null);
  }

  async listRevisions(userId: string, strategyId: string, limit = 30): Promise<CanonicalRevision[]> {
    const { data, error } = await createServiceClient()
      .from('strategy_revisions')
      .select('strategy_id,revision,parent_revision,canonical_ir,ir_hash,schema_version,certification_status,certification,authoring_provenance,created_at')
      .eq('user_id', userId)
      .eq('strategy_id', strategyId)
      .order('revision', { ascending: false })
      .limit(limit);
    if (error) throw new Error('Strategy revision history could not be loaded');
    return (data || []).map((item: unknown) => verifiedCanonicalRevision(item as CanonicalRevision) as CanonicalRevision);
  }

  async getRevision(userId: string, strategyId: string, revision: number): Promise<CanonicalRevision | null> {
    const { data, error } = await createServiceClient()
      .from('strategy_revisions')
      .select('strategy_id,revision,parent_revision,canonical_ir,ir_hash,schema_version,certification_status,certification,authoring_provenance,created_at')
      .eq('user_id', userId)
      .eq('strategy_id', strategyId)
      .eq('revision', revision)
      .maybeSingle();
    if (error) throw new Error('Canonical strategy revision could not be loaded');
    return verifiedCanonicalRevision((data || null) as CanonicalRevision | null);
  }
}

let defaultRepository: RevisionRepository | undefined;
export function revisionRepository(): RevisionRepository {
  return defaultRepository || (defaultRepository = new SupabaseRevisionRepository());
}
export function setRevisionRepository(repository: RevisionRepository | undefined): void {
  defaultRepository = repository;
}
