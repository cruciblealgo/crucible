import assert from 'node:assert/strict';
import { runAsyncBacktest, runUsLeanBacktest, fetchExecutionPreflight, validRestoredTearsheet } from '../src/lib/execution/client';
import { executionManifest } from '../src/lib/execution/manifest';
import { preflightStrategy } from '../src/lib/execution/preflight';
import { revisionFromIR, verifiedCanonicalRevision, StrategyRevisionError } from '../src/lib/execution/revisions';

const strategyResult = preflightStrategy({
  meta: { name: 'Frontend execution fixture', version: '1.0.0' },
  market: { exchange: 'NSE', asset_class: 'EQUITY', symbols: ['RELIANCE'] },
  timeframe: { candle_interval: '5m' },
  entry_conditions: [{ logic: 'AND', conditions: [{ indicator: 'PRICE', operator: 'GREATER_THAN', compare_to: 0 }] }],
  execution_legs: [{ leg_id: 'L1', instrument_type: 'EQUITY', action: 'BUY' }],
  risk_management: { target_profit: { mode: 'PERCENTAGE', value: 2 }, stop_loss: { mode: 'PERCENTAGE', value: 1 } },
});
assert.equal(strategyResult.ok, true);
if (!strategyResult.ok) throw new Error('Invalid fixture');
const manifest = executionManifest(strategyResult.strategyIR);
const originalFetch = globalThis.fetch;

async function main() {
  globalThis.fetch = async () => new Response(JSON.stringify({ preflight: { BACKTEST: { status: 'SUPPORTED' } }, error: 'Revision mismatch' }), { status: 409 });
  await assert.rejects(() => fetchExecutionPreflight(strategyResult.strategyIR), /Revision mismatch/);

  const controller = new AbortController();
  controller.abort();
  let submissions = 0;
  globalThis.fetch = async () => { submissions += 1; throw new Error('Aborted task must not submit'); };
  await assert.rejects(() => runAsyncBacktest({ strategyIR: strategyResult.strategyIR, period: '1Y', signal: controller.signal }), /before submission/);
  assert.equal(submissions, 0);

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('/api/ai-builder/execute/submit')) {
      return new Response(JSON.stringify({ task_id: 'task-frontend', ir_hash: manifest.ir_hash, engine: manifest.engine }), { status: 202 });
    }
    return new Response(JSON.stringify({ task_id: 'task-other', status: 'SUCCESS', ir_hash: manifest.ir_hash }), { status: 200 });
  };
  await assert.rejects(() => runAsyncBacktest({ strategyIR: strategyResult.strategyIR, period: '1Y' }), /task identity/);

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('/api/ai-builder/execute/submit')) {
      return new Response(JSON.stringify({ task_id: 'task-frontend', ir_hash: manifest.ir_hash, engine: manifest.engine }), { status: 202 });
    }
    return new Response(JSON.stringify({ task_id: 'task-frontend', status: 'SUCCESS', ir_hash: `sha256:${'0'.repeat(64)}` }), { status: 200 });
  };
  await assert.rejects(() => runAsyncBacktest({ strategyIR: strategyResult.strategyIR, period: '1Y' }), /IR hash/);

  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('/api/ai-builder/execute/submit')) {
      return new Response(JSON.stringify({ task_id: 'task-frontend', ir_hash: manifest.ir_hash, engine: manifest.engine }), { status: 202 });
    }
    return new Response(JSON.stringify({
      task_id: 'task-frontend', status: 'SUCCESS', ir_hash: manifest.ir_hash,
      strategy_id: 'strategy-1', strategy_revision: 4,
      data_reference: { snapshot: null },
      result: { success: true, metrics: { totalTrades: 2 }, trades: [] },
    }), { status: 200 });
  };
  const completed = await runAsyncBacktest({ strategyIR: strategyResult.strategyIR, period: '1Y' });
  assert.equal(completed.evidence.task_id, 'task-frontend');
  assert.equal(completed.evidence.data_reference.snapshot, null);
  assert.equal(validRestoredTearsheet({ metrics: { totalTrades: 2 }, evidence: completed.evidence }, manifest.ir_hash), true);
  assert.equal(validRestoredTearsheet({ metrics: { totalTrades: 2 }, evidence: completed.evidence }, `sha256:${'1'.repeat(64)}`), false);
  assert.equal(validRestoredTearsheet({ metrics: { totalTrades: 2 }, execution_engine: manifest.engine }), false);

  const revision = revisionFromIR(strategyResult.strategyIR);
  assert.equal(verifiedCanonicalRevision({ strategy_id: '00000000-0000-4000-8000-000000000001', revision: 1, parent_revision: null, ...revision })?.ir_hash, manifest.ir_hash);
  assert.throws(() => verifiedCanonicalRevision({ strategy_id: '00000000-0000-4000-8000-000000000001', revision: 1, parent_revision: null, ...revision, ir_hash: `sha256:${'2'.repeat(64)}` }), StrategyRevisionError);
  await assert.rejects(() => runUsLeanBacktest({ strategyIR: strategyResult.strategyIR, snapshotId: '' }), /SNAPSHOT_REQUIRED/);
  globalThis.fetch = async () => new Response(JSON.stringify({ success: true, task_id: 'us-task-1', execution_manifest: { engine: 'US_LEAN_RESEARCH', strategy_ir: strategyResult.strategyIR }, data_reference: { snapshot: '0123456789abcdef' }, evidence: { task_id: 'us-task-1', status: 'SUCCESS', ir_hash: manifest.ir_hash }, data: { success: true, metrics: { totalTrades: 1 }, trades: [] } }), { status: 200 });
  const usResult = await runUsLeanBacktest({ strategyIR: strategyResult.strategyIR, snapshotId: '0123456789abcdef' });
  assert.equal(usResult.evidence.task_id, 'us-task-1');
  globalThis.fetch = async () => new Response(JSON.stringify({ success: true, task_id: 'us-task-1', execution_manifest: { engine: 'CRUCIBLE_SCALAR_V1', strategy_ir: strategyResult.strategyIR }, data_reference: { snapshot: '0123456789abcdef' }, evidence: { task_id: 'us-task-1', status: 'SUCCESS' } }), { status: 200 });
  await assert.rejects(() => runUsLeanBacktest({ strategyIR: strategyResult.strategyIR, snapshotId: '0123456789abcdef' }), /identity/);
  console.log('PASS: frontend preflight failures, cancellation, task identity, restored evidence, revision hashes, and US snapshot/engine validation fail closed.');
}

void main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => { globalThis.fetch = originalFetch; });
