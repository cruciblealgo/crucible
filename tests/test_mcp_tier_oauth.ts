import assert from 'node:assert/strict';
import { callMcpTool, listMcpTools } from '../src/lib/mcp/server-tools';
import {
  MCP_SUPPORTED_SCOPES,
  hasScopeAccess,
  hasTierAccess,
  normalizeMcpScopes,
} from '../src/lib/mcp/tier-access';

// 1. Verify all 9 tools are registered
const tools = listMcpTools();
const names = tools.map((t) => t.name);
for (const expected of [
  'get_market_snapshot',
  'get_portfolio_summary',
  'run_backtest',
  'preview_rebalance',
  'execute_us_rebalance',
  'stage_india_rebalance',
  'check_execution_status',
  'get_institutional_analytics',
  'trigger_kill_switch',
]) {
  assert.ok(names.includes(expected), `Missing MCP tool: ${expected}`);
}

// 2. Verify OAuth 2.1 scope normalization & tier helpers
assert.deepEqual(MCP_SUPPORTED_SCOPES, [
  'mcp:tools',
  'read',
  'execute:us',
  'execute:india',
  'institutional:read',
]);
assert.deepEqual(normalizeMcpScopes('execute:us unknown_scope execute:india'), ['execute:us', 'execute:india']);
assert.equal(hasTierAccess('starter', 'pro'), false);
assert.equal(hasTierAccess('pro', 'pro'), true);
assert.equal(hasTierAccess('pro', 'institutional'), false);
assert.equal(hasTierAccess('institutional', 'institutional'), true);
assert.equal(hasScopeAccess(['mcp:tools'], ['execute:us']), true);
assert.equal(hasScopeAccess(['read'], ['execute:us']), false);
assert.equal(hasScopeAccess(['execute:india'], ['execute:india']), true);

async function run() {
  // 3. Starter user with OAuth 2.1 `mcp:tools` is blocked from Pro US/India execution & Institutional tools
  for (const [toolName, args] of [
    ['execute_us_rebalance', { planId: 'p1', planHash: 'sha256:12345678', stateVersion: 1 }],
    ['stage_india_rebalance', { broker: 'ZERODHA', items: [{ symbol: 'NIFTYBEES', transaction_type: 'BUY', quantity: 1, price: 250 }] }],
    ['get_institutional_analytics', { endpoint: 'regime/current' }],
    ['trigger_kill_switch', { brokerName: 'ALL', reason: 'Emergency test' }],
  ] as const) {
    const res = await callMcpTool(toolName, args, {
      userId: 'user-starter',
      keyId: 'oauth-1',
      scopes: ['mcp:tools'],
      tier: 'starter',
      origin: 'https://www.cruciblealgo.com',
    });
    assert.equal(res.isError, true);
    const body = JSON.parse(res.content[0].text);
    assert.equal(body.code, 'TIER_UPGRADE_REQUIRED');
  }

  // 4. Pro user is blocked from Institutional-only tools
  const proInstRes = await callMcpTool(
    'get_institutional_analytics',
    { endpoint: 'regime/current' },
    {
      userId: 'user-pro',
      keyId: 'oauth-2',
      scopes: ['mcp:tools'],
      tier: 'pro',
      origin: 'https://www.cruciblealgo.com',
    }
  );
  assert.equal(proInstRes.isError, true);
  assert.equal(JSON.parse(proInstRes.content[0].text).code, 'TIER_UPGRADE_REQUIRED');

  // 5. Institutional user with read-only scope is blocked from execution tools
  const readOnlyExec = await callMcpTool(
    'execute_us_rebalance',
    { planId: 'p1', planHash: 'sha256:12345678', stateVersion: 1 },
    {
      userId: 'user-inst',
      keyId: 'oauth-3',
      scopes: ['read'],
      tier: 'institutional',
      origin: 'https://www.cruciblealgo.com',
    }
  );
  assert.equal(readOnlyExec.isError, true);
  assert.equal(JSON.parse(readOnlyExec.content[0].text).code, 'INSUFFICIENT_OAUTH_SCOPE');

  console.log('✅ test_mcp_tier_oauth passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
