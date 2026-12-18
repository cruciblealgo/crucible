import assert from 'node:assert/strict';
import { preflightStrategy } from '../src/lib/execution/preflight';
import { revisionFromIR, type CanonicalRevision, type RevisionRepository, setRevisionRepository } from '../src/lib/execution/revisions';

function cacheModule(modulePath: string, exports: unknown) {
  const resolved = require.resolve(modulePath);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports } as any;
}
const supabaseMock = { auth: { getUser: async () => ({ data: { user: { id: 'revision-owner' } }, error: null }) } };
const supabasePath = require.resolve('../src/lib/supabase/server.ts');
require.cache[supabasePath] = { id: supabasePath, filename: supabasePath, loaded: true, exports: { createClient: async () => supabaseMock } } as any;
const { POST: saveRevision } = require('../src/app/api/strategies/save/route.ts');
const { GET: getRevision } = require('../src/app/api/strategies/[strategyId]/revisions/[revision]/route.ts');

const valid = preflightStrategy({
  meta: { name: 'Versioned strategy', version: '1.0.0' },
  market: { exchange: 'NSE', asset_class: 'EQUITY', symbols: ['RELIANCE'] },
  timeframe: { candle_interval: '5m' },
  entry_conditions: [{ logic: 'AND', conditions: [{ indicator: 'PRICE', operator: 'GREATER_THAN', compare_to: 0 }] }],
  execution_legs: [{ leg_id: 'L1', instrument_type: 'EQUITY', action: 'BUY' }],
  risk_management: { target_profit: { mode: 'PERCENTAGE', value: 2 }, stop_loss: { mode: 'PERCENTAGE', value: 1 } },
});
assert.equal(valid.ok, true);
if (!valid.ok) throw new Error('Invalid fixture');

const records: CanonicalRevision[] = [];
const repository: RevisionRepository = {
  async insertRevision({ userId, strategyId, parentRevision = null, strategyIR, provenance = {}, certification }) {
    assert.equal(userId, 'revision-owner');
    const content = revisionFromIR(strategyIR, provenance, certification);
    const id = strategyId || '00000000-0000-4000-8000-000000000001';
    if (parentRevision !== null) {
      const parent = records.find(record => record.strategy_id === id && record.revision === parentRevision);
      assert.ok(parent, 'parent must exist');
      assert.notEqual(parent.ir_hash, content.ir_hash, 'child must differ from parent');
    }
    const revision = records.filter(record => record.strategy_id === id).length + 1;
    assert.equal(revision, parentRevision === null ? revision : parentRevision + 1);
    assert.equal(records.some(record => record.ir_hash === content.ir_hash && record.strategy_id === id), false, 'immutable content hash must be unique');
    const record: CanonicalRevision = { strategy_id: id, revision, parent_revision: parentRevision, ...content };
    records.push(record);
    return record;
  },
  async getRevision(userId, strategyId, revision) {
    assert.equal(userId, 'revision-owner');
    return records.find(record => record.strategy_id === strategyId && record.revision === revision) || null;
  },
};

async function main() {
  setRevisionRepository(repository);
  const first = await saveRevision(new Request('http://localhost/api/strategies/save', { method: 'POST', body: JSON.stringify({ strategy_ir: valid.strategyIR }) }));
  assert.equal(first.status, 201);
  const created = await first.json();
  assert.equal(created.strategy_revision, 1);
  assert.equal(created.certification_status, 'PREFLIGHT_SUPPORTED');
  const firstRecord = records[0];
  const serialized = JSON.stringify(firstRecord);
  const second = await saveRevision(new Request('http://localhost/api/strategies/save', {
    method: 'POST',
    body: JSON.stringify({
      strategy_id: created.strategy_id,
      parent_revision: created.strategy_revision,
      strategy_ir: { ...valid.strategyIR, meta: { ...valid.strategyIR.meta, name: 'Changed revision' } },
    }),
  }));
  assert.equal(second.status, 201);
  assert.equal(records.length, 2);
  assert.equal(records[1].parent_revision, 1);
  assert.equal(JSON.stringify(firstRecord), serialized, 'parent content is immutable');
  assert.notEqual(records[0].ir_hash, records[1].ir_hash);
  const fetched = await getRevision(new Request('http://localhost'), { params: Promise.resolve({ strategyId: created.strategy_id, revision: '1' }) });
  assert.equal(fetched.status, 200);
  const fetchedBody = await fetched.json();
  assert.equal(fetchedBody.revision.ir_hash, firstRecord.ir_hash);
  const unsupportedIR = structuredClone(valid.strategyIR);
  unsupportedIR.market.symbols = ['NIFTY50'];
  const draft = await saveRevision(new Request('http://localhost/api/strategies/save', {
    method: 'POST', body: JSON.stringify({ strategy_ir: unsupportedIR }),
  }));
  assert.equal(draft.status, 201);
  const draftBody = await draft.json();
  assert.equal(draftBody.certification_status, 'SEMANTICS_UNSUPPORTED');
  const draftExecution = preflightStrategy(draftBody.revision.canonical_ir, 'BACKTEST');
  assert.equal(draftExecution.ok, false);
  const opaqueIR = { ...valid.strategyIR, re_entry_rules: { opaque: true } };
  const opaque = await saveRevision(new Request('http://localhost/api/strategies/save', { method: 'POST', body: JSON.stringify({ strategy_ir: opaqueIR }) }));
  assert.equal(opaque.status, 201);
  const opaqueBody = await opaque.json();
  assert.deepEqual(opaqueBody.revision.canonical_ir.re_entry_rules, { opaque: true });
  assert.equal(preflightStrategy(opaqueBody.revision.canonical_ir).ok, false);
  const invalidParent = await saveRevision(new Request('http://localhost/api/strategies/save', { method: 'POST', body: JSON.stringify({ strategy_ir: valid.strategyIR, parent_revision: 'not-a-number' }) }));
  assert.equal(invalidParent.status, 422);
  assert.equal((await invalidParent.json()).code, 'REVISION_REFERENCE_INVALID');
  const missing = await getRevision(new Request('http://localhost'), { params: Promise.resolve({ strategyId: created.strategy_id, revision: '99' }) });
  assert.equal(missing.status, 404);
  setRevisionRepository(undefined);
  console.log('PASS: canonical revisions are owner-bound, immutable, linked, and preserve preflight evidence.');
  console.log('PASS: unsupported drafts can be persisted without gaining execution eligibility.');
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
