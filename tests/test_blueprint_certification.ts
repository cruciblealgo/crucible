import assert from 'node:assert/strict';
import { STRATEGY_ZOO_CATALOG } from '../src/lib/strategy-zoo';
import { blueprintCertification, assertConformanceEvidence, defaultBlueprintCertification } from '../src/lib/execution/blueprint-certification';

for (const blueprint of STRATEGY_ZOO_CATALOG) {
  const certification = blueprintCertification(blueprint.strategy_id);
  assert.equal(certification.status, 'DRAFT', `${blueprint.strategy_id} must remain unverified`);
  assert.equal(certification.execution, 'SEMANTICS_UNSUPPORTED');
  assert.ok(certification.reasons.length > 0);
  assert.throws(() => assertConformanceEvidence(certification.evidence), /CONFORMANCE_EVIDENCE_REQUIRED/);
}
const evidence = {
  canonical_ir_hash: 'sha256:example',
  source_hash: 'sha256:source',
  semantic_fingerprint: 'sha256:semantics',
  engine: 'CRUCIBLE_SCALAR_V1',
  engine_version: '1.0.0',
  data_snapshot_hash: 'sha256:data',
  fixture_hashes: ['sha256:fixture'],
  assertions: ['next-open entry', 'completed-close exit', 'exact leg semantics'],
  replay_verified: true,
};
assertConformanceEvidence(evidence);
assert.equal(defaultBlueprintCertification().execution, 'SEMANTICS_UNSUPPORTED');
console.log(`PASS: ${STRATEGY_ZOO_CATALOG.length} blueprints remain explicitly unverified; certification requires independent replay evidence.`);
