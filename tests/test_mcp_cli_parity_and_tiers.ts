import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { listMcpTools, callMcpTool, MCP_TOOLS } = require('../src/lib/mcp/server-tools.ts');
const { buildTierEntitlementError, UPGRADE_URL } = require('../src/lib/tier-service.ts');
const { hasTierAccess } = require('../src/lib/mcp/tier-access.ts');

void (async () => {
  // 1. Every MCP tool has valid JSON schema and executor
  const listed = listMcpTools();
  assert.equal(listed.length, MCP_TOOLS.length);
  assert.ok(listed.length >= 22, `Expected >= 22 MCP tools for full parity, got ${listed.length}`);
  for (const tool of listed) {
    assert.ok(tool.name && typeof tool.name === 'string');
    assert.ok(tool.inputSchema && typeof tool.inputSchema === 'object');
  }

  // 2. Sync check with public/.well-known/mcp.json
  const manifestPath = path.resolve(__dirname, '../public/.well-known/mcp.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const manifestNames = new Set((manifest.tools || []).map((t: any) => t.name));
  for (const tool of listed) {
    assert.ok(manifestNames.has(tool.name), `Tool "${tool.name}" missing from public/.well-known/mcp.json`);
  }

  // 3. Starter user blocked from Pro & Institutional tools with clean structured entitlement error
  const starterCtx = {
    userId: 'user-starter-1',
    keyId: 'key-1',
    scopes: ['mcp:tools'],
    tier: 'starter' as const,
    origin: 'https://www.cruciblealgo.com',
  };

  for (const proTool of ['run_overfit_audit', 'export_strategy_code', 'manage_deployments', 'execute_us_rebalance', 'stage_india_rebalance']) {
    const res = await callMcpTool(proTool, {}, starterCtx);
    assert.equal(res.isError, true, `Starter must be blocked from ${proTool}`);
    const payload = JSON.parse(res.content[0].text);
    assert.equal(payload.code, 'TIER_UPGRADE_REQUIRED');
    assert.equal(payload.requiredTier, 'pro');
    assert.equal(payload.currentTier, 'starter');
    assert.equal(payload.upgradeUrl, UPGRADE_URL);
  }

  for (const instTool of ['run_hrp_allocation', 'analyze_tca_slippage', 'get_institutional_analytics', 'trigger_kill_switch']) {
    const res = await callMcpTool(instTool, {}, starterCtx);
    assert.equal(res.isError, true, `Starter must be blocked from ${instTool}`);
    const payload = JSON.parse(res.content[0].text);
    assert.equal(payload.code, 'TIER_UPGRADE_REQUIRED');
    assert.equal(payload.requiredTier, 'institutional');
    assert.equal(payload.upgradeUrl, UPGRADE_URL);
  }

  // 4. Pro user has access to Pro tools, blocked from Institutional tools
  const proCtx = { ...starterCtx, userId: 'user-pro-1', tier: 'pro' as const };
  assert.equal(hasTierAccess('pro', 'pro'), true);
  assert.equal(hasTierAccess('pro', 'institutional'), false);
  const proBlockedInst = await callMcpTool('run_hrp_allocation', { symbols: ['SPY', 'QQQ'] }, proCtx);
  assert.equal(proBlockedInst.isError, true);
  assert.equal(JSON.parse(proBlockedInst.content[0].text).requiredTier, 'institutional');

  // 5. Institutional user has access to all tiers
  assert.equal(hasTierAccess('institutional', 'starter'), true);
  assert.equal(hasTierAccess('institutional', 'pro'), true);
  assert.equal(hasTierAccess('institutional', 'institutional'), true);

  // 6. Non-custodial live safety: LIVE execute_us_rebalance without approved=true stages 2FA URL
  const liveStageRes = await callMcpTool(
    'execute_us_rebalance',
    { planId: 'plan-123', planHash: 'sha256:12345678', stateVersion: 1, mode: 'LIVE', broker: 'ALPACA' },
    proCtx
  );
  assert.notEqual(liveStageRes.isError, true);
  const liveStagePayload = JSON.parse(liveStageRes.content[0].text);
  assert.equal(liveStagePayload.requiresHumanApproval, true);
  assert.match(liveStagePayload.approvalUrl, /\/portfolio\/us-rebalance\?planId=plan-123/);

  // 7. Broker schema strictness: unverified brokers rejected by Zod schema
  const unverifiedIndia = await callMcpTool(
    'stage_india_rebalance',
    { broker: 'UPSTOX', items: [{ symbol: 'RELIANCE', exchange: 'NSE', transaction_type: 'BUY', quantity: 1, price: 2500 }] },
    proCtx
  );
  assert.equal(unverifiedIndia.isError, true);

  const unverifiedUs = await callMcpTool(
    'manage_brokers',
    { action: 'probe', broker: 'SCHWAB' },
    starterCtx
  );
  assert.equal(unverifiedUs.isError, true);

  // 8. Entitlement helper sanity
  const quotaErr = buildTierEntitlementError({
    feature: 'Active Bot Deployments',
    requiredTier: 'pro',
    actualTier: 'starter',
    currentUsage: 1,
    limit: 1,
  });
  assert.equal(quotaErr.code, 'QUOTA_EXCEEDED');
  assert.equal(quotaErr.upgradeUrl, UPGRADE_URL);

  console.log('PASS: MCP/CLI full parity schema sync, Starter/Pro/Institutional tier gating, non-custodial live safety, and verified broker enforcement.');
})();
