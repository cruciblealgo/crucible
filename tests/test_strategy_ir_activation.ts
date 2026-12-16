import assert from 'node:assert/strict';
import { resolveDeploymentDispatch } from '../src/lib/deployment-status';

const expected = { deploymentId: 'deployment-1', ownerId: 'owner-a', mode: 'PAPER' as const };
const deployment = { id: 'deployment-1', deployment_id: 'deployment-1', user_id: 'owner-a', mode: 'PAPER', status: 'ACTIVE', state_revision: 1 };
const payload = { success: true, status: 'ACTIVE', deployment };
assert.equal(resolveDeploymentDispatch(payload, expected).dispatched, true);
for (const [name, invalid] of Object.entries({
  wrongId: { ...payload, deployment: { ...deployment, id: 'other', deployment_id: 'other' } },
  wrongOwner: { ...payload, deployment: { ...deployment, user_id: 'other' } },
  wrongMode: { ...payload, deployment: { ...deployment, mode: 'LIVE' } },
  wrongStatus: { ...payload, deployment: { ...deployment, status: 'QUEUED' } },
  missingRevision: { ...payload, deployment: { ...deployment, state_revision: undefined } },
  missingDeployment: { ...payload, deployment: undefined },
})) {
  assert.equal(resolveDeploymentDispatch(invalid, expected).dispatched, false, name);
}
console.log('PASS: exact owner, PAPER deployment, status, and revision activation acknowledgement');
