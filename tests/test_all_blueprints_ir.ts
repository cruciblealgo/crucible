import assert from 'node:assert/strict';
import { STRATEGY_ZOO_CATALOG } from '../src/lib/strategy-zoo';
import { GET } from '../src/app/api/strategies/templates/route';
import { preflightStrategy } from '../src/lib/execution/preflight';

interface BlueprintAudit {
  id: string;
  status: number;
  code: string;
  issues: Array<{ path: string; message: string }>;
}

async function main() {
  const audits: BlueprintAudit[] = [];
  for (const blueprint of STRATEGY_ZOO_CATALOG) {
    const response = await GET(new Request(`http://localhost/api/strategies/templates?id=${encodeURIComponent(blueprint.strategy_id)}`));
    const body = await response.json();
    audits.push({
      id: blueprint.strategy_id,
      status: response.status,
      code: body.code || (response.ok ? 'DRAFT_INSPECTABLE' : 'UNKNOWN'),
      issues: body.execution_error?.issues || [],
    });
    assert.equal(response.status, 200, `${blueprint.strategy_id}: normalized draft must remain inspectable`);
    assert.equal(body.success, true);
    assert.equal(body.executable, false);
    assert.ok(['SEMANTICS_UNSUPPORTED', 'BLUEPRINT_CERTIFICATION_REQUIRED'].includes(body.execution_error?.code), `${blueprint.strategy_id}: expected explicit semantic/certification failure`);
    assert.match(body.execution_error?.error, /^SEMANTICS_UNSUPPORTED:/);
    assert.ok(Array.isArray(body.execution_error?.issues) && body.execution_error.issues.length > 0, `${blueprint.strategy_id}: missing field-specific issues`);
    for (const issue of body.execution_error.issues) {
      assert.ok(['SEMANTICS_UNSUPPORTED', 'BLUEPRINT_CERTIFICATION_REQUIRED'].includes(issue.code));
      assert.equal(typeof issue.path, 'string');
      assert.ok(issue.path.startsWith('/'));
      assert.equal(typeof issue.message, 'string');
      assert.ok(issue.message.length > 0);
    }
    const execution = preflightStrategy(body.template, 'BACKTEST', {
      legacyBlueprint: { errors: body.template.blueprint_normalization_errors, support: body.template.blueprint_support },
    });
    assert.equal(execution.ok, false, `${blueprint.strategy_id}: inspection must not grant execution`);
    if (!execution.ok) assert.equal(execution.code, 'SEMANTICS_UNSUPPORTED');
  }

  const eq29 = audits.find(audit => audit.id === 'IN_EQ_29_VWAP_2SD_MEAN_REVERSION_CASH');
  assert.ok(eq29, 'IN_EQ_29 must be present in the catalog');
  assert.ok(eq29.issues.some(issue => issue.path === '/market/symbols/0' || issue.path === '/blueprint'), 'IN_EQ_29 must not be advertised as certified runnable');
  const strangleRes = await GET(new Request('http://localhost/api/strategies/templates?id=IN_SELL_04_CLOSEST_PREMIUM_80_STRANGLE'));
  const strangleBody = await strangleRes.json();
  const strangleIssues: Array<{ path: string; message: string }> = strangleBody.execution_error?.issues || [];
  assert.ok(strangleIssues.some(issue => issue.message.includes('premium') || issue.message.includes('multi-leg') || issue.path === '/blueprint'));
  console.log(JSON.stringify({ total: audits.length, executable: 0, gated: audits.length, code: 'SEMANTICS_UNSUPPORTED' }, null, 2));
  console.log(`PASS: all ${audits.length} catalog blueprints and strangle blueprint are inspectable drafts with field-specific execution blocks; none is execution-certified.`);
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
