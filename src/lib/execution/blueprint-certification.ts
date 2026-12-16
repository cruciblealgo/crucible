import registry from '../../../docs/execution/blueprint-certification.json';
import { createHash } from 'node:crypto';
import { executionManifest } from './manifest';
import { canonicalJson } from './canonical-json';

export type CertificationState = 'DRAFT' | 'SEMANTICS_VERIFIED' | 'ENGINE_SUPPORTED' | 'DATA_AVAILABLE' | 'CONFORMANCE_VERIFIED';
export const CERTIFICATION_STATES: readonly CertificationState[] = [
  'DRAFT', 'SEMANTICS_VERIFIED', 'ENGINE_SUPPORTED', 'DATA_AVAILABLE', 'CONFORMANCE_VERIFIED',
];

export interface BlueprintEvidence {
  canonical_ir_hash: string;
  source_hash: string;
  semantic_fingerprint: string;
  engine: string;
  engine_version: string;
  data_snapshot_hash: string;
  fixture_hashes: string[];
  assertions: string[];
  replay_verified: boolean;
}

export interface BlueprintCertification {
  status: CertificationState;
  execution: 'SUPPORTED' | 'SEMANTICS_UNSUPPORTED';
  reasons: string[];
  evidence?: BlueprintEvidence;
}

export function sourceHash(source: unknown): string {
  const serialized = canonicalJson(source);
  return `sha256:${createHash('sha256').update(serialized, 'utf8').digest('hex')}`;
}

export function defaultBlueprintCertification(reason = 'No reviewed semantic identity or execution conformance evidence exists.'): BlueprintCertification {
  return { status: 'DRAFT', execution: 'SEMANTICS_UNSUPPORTED', reasons: [reason] };
}

export function readCertificationRegistry(): { default_status: CertificationState; default_execution: 'SEMANTICS_UNSUPPORTED'; blueprints: Record<string, BlueprintCertification> } {
  return registry as unknown as { default_status: CertificationState; default_execution: 'SEMANTICS_UNSUPPORTED'; blueprints: Record<string, BlueprintCertification> };
}

export function blueprintCertification(id: string): BlueprintCertification {
  const registry = readCertificationRegistry();
  return registry.blueprints[id] || defaultBlueprintCertification();
}

export function assertBlueprintCertification(input: {
  blueprintId: string;
  source: unknown;
  strategyIR: Parameters<typeof executionManifest>[0];
  engine: string;
  engineVersion: string;
  dataSnapshotHash: string;
}): BlueprintCertification {
  const certification = blueprintCertification(input.blueprintId);
  if (certification.execution !== 'SUPPORTED' || certification.status !== 'CONFORMANCE_VERIFIED') {
    throw new Error(`BLUEPRINT_CERTIFICATION_REQUIRED: ${certification.reasons.join(' ')}`);
  }
  assertConformanceEvidence(certification.evidence);
  const evidence = certification.evidence;
  const manifest = executionManifest(input.strategyIR);
  const exact = evidence.source_hash === sourceHash(input.source)
    && evidence.canonical_ir_hash === manifest.ir_hash
    && evidence.engine === input.engine
    && evidence.engine_version === input.engineVersion
    && evidence.data_snapshot_hash === input.dataSnapshotHash;
  if (!exact) throw new Error('BLUEPRINT_CERTIFICATION_MISMATCH: evidence does not match the exact source, IR, engine, or data snapshot.');
  return certification;
}

export function assertConformanceEvidence(evidence: BlueprintEvidence | undefined): asserts evidence is BlueprintEvidence {
  if (!evidence) throw new Error('CONFORMANCE_EVIDENCE_REQUIRED: reviewed evidence is missing');
  for (const field of ['canonical_ir_hash', 'source_hash', 'semantic_fingerprint', 'engine', 'engine_version', 'data_snapshot_hash'] as const) {
    if (!evidence[field] || typeof evidence[field] !== 'string') throw new Error(`CONFORMANCE_EVIDENCE_REQUIRED: ${field} is missing`);
  }
  if (!evidence.replay_verified || !Array.isArray(evidence.assertions) || evidence.assertions.length === 0
    || !evidence.assertions.every(assertion => typeof assertion === 'string' && assertion.length > 0)
    || !Array.isArray(evidence.fixture_hashes) || evidence.fixture_hashes.length === 0
    || !evidence.fixture_hashes.every(hash => typeof hash === 'string' && hash.length > 0)) {
    throw new Error('CONFORMANCE_EVIDENCE_REQUIRED: replay and independent assertions are incomplete');
  }
}
