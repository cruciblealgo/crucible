import assert from 'node:assert/strict';
import fs from 'node:fs';

const deploymentsRoute = fs.readFileSync('src/app/api/deployments/route.ts', 'utf8');
for (const field of ['current_position', 'trades', 'position_source', 'benchmark', 'execution_manifest', 'strategy_revision']) {
  assert.ok(deploymentsRoute.includes(field), `Deployment projection must preserve ${field}`);
}
assert.ok(deploymentsRoute.includes('runnerState.current_position'));
assert.ok(deploymentsRoute.includes('runnerState.trades'));

const oauthRoute = fs.readFileSync('src/app/api/broker/oauth/callback/route.ts', 'utf8');
const reconnectBlock = oauthRoute.slice(oauthRoute.indexOf('// OAuth proves a credential grant'), oauthRoute.indexOf('// Return friendly HTML'));
assert.ok(!reconnectBlock.includes("status: 'ACTIVE'"), 'OAuth must not mark deployments ACTIVE');
assert.ok(reconnectBlock.includes('pause_reason: null'));
assert.ok(reconnectBlock.includes('scheduler reconciliation'));

const paperRoute = fs.readFileSync('src/app/api/deploy/paper/route.ts', 'utf8');
assert.ok(paperRoute.includes('execution_manifest: manifest'));
assert.ok(paperRoute.includes('strategy_revision: revision?.revision'));
assert.ok(paperRoute.includes('STRATEGY_REVISION_MISMATCH'));
console.log('PASS: deployment projection and reconnect preserve execution truth without implicit activation.');
