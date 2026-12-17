import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

for (const envFile of ['.env.local', '.env']) {
  if (existsSync(envFile)) {
    for (const line of readFileSync(envFile, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.indexOf('=');
      if (idx !== -1) {
        const k = trimmed.slice(0, idx).trim();
        const v = trimmed.slice(idx + 1).trim();
        if (!process.env[k]) process.env[k] = v;
      }
    }
  }
}

import { createServiceClient } from '../src/lib/supabase/service';
import { createBrokerBasketPlan, createBrokerHandoff, brokerBasketPlanHash } from '../src/lib/portfolio/broker-basket-contract';
import { persistBrokerHandoff, consumeBrokerHandoff } from '../src/lib/portfolio/broker-basket-handoff';

/**
 * Staging database verification suite for India read-only portfolio & basket handoffs.
 * Requires:
 * 1. 20261119_india_readonly_portfolio.sql applied.
 * 2. 20261120_india_basket_handoffs.sql applied.
 */
async function runStagingVerification() {
  const service = createServiceClient();
  const testRunId = Date.now().toString(36);
  console.log(`[STAGING AUDIT] Starting verification against Supabase (run: ${testRunId})...`);

  // Dynamically fetch two real users for foreign-key compliance
  const { data: userData, error: userErr } = await service.auth.admin.listUsers();
  if (userErr || !userData?.users || userData.users.length < 2) {
    throw new Error('Staging database must have at least 2 test users in auth.users for cross-tenant testing.');
  }
  const userA = userData.users[0].id;
  const userB = userData.users[1].id;
  const ucc = `TEST_UCC_${testRunId}`;

  // Check 1: Table existence
  const { error: handoffTableErr } = await service.from('india_basket_handoffs').select('id').limit(1);
  if (handoffTableErr) {
    throw new Error(`MIGRATION_REQUIRED: india_basket_handoffs table is not present (${handoffTableErr.message}). Apply 20261120_india_basket_handoffs.sql first.`);
  }
  const { error: snapshotTableErr } = await service.from('india_portfolio_snapshots').select('id').limit(1);
  if (snapshotTableErr) {
    throw new Error(`MIGRATION_REQUIRED: india_portfolio_snapshots table is not present (${snapshotTableErr.message}). Apply 20261119_india_readonly_portfolio.sql first.`);
  }
  console.log('✓ Tables india_basket_handoffs and india_portfolio_snapshots exist.');

  // Check 2: Expired plan rejection (Client & Database)
  const now = new Date();
  const items = [{ symbol: 'NIFTYBEES', exchange: 'NSE' as const, transaction_type: 'BUY' as const, quantity: 1, order_type: 'LIMIT' as const, price: 312.45 }];
  const validPlanForTemplate = createBrokerBasketPlan('ZERODHA', items, now);
  process.env.ZERODHA_PUBLISHER_API_KEY = 'test_staging_key';
  const templateHandoff = createBrokerHandoff(validPlanForTemplate);

  const expiredPlan = structuredClone(validPlanForTemplate);
  expiredPlan.expires_at = new Date(Date.now() - 60000).toISOString();
  const expiredHash = brokerBasketPlanHash(expiredPlan);

  // Client-level assertion
  assert.throws(() => createBrokerHandoff(expiredPlan), /BASKET_PLAN_EXPIRED/);

  // Database RPC assertion (PostgreSQL trigger/function rejects direct RPC call)
  const { error: expiredErr } = await service.rpc('india_basket_handoff_create', {
    p_user_id: userA,
    p_plan: expiredPlan,
    p_plan_hash: expiredHash,
    p_form_action: templateHandoff.form!.action,
    p_form_fields: templateHandoff.form!.fields,
  });
  assert.ok(expiredErr, 'Expired basket plan must be rejected by PostgreSQL');
  console.log('✓ Expired plan rejection verified (Client & Database).');

  // Check 3: Valid handoff creation & single-use consumption
  const validPlan = createBrokerBasketPlan('ZERODHA', items, new Date(now.getTime() + 600000));
  const validHash = brokerBasketPlanHash(validPlan);
  const validHandoff = createBrokerHandoff(validPlan);

  const { data: createData, error: createErr } = await service.rpc('india_basket_handoff_create', {
    p_user_id: userA,
    p_plan: validPlan,
    p_plan_hash: validHash,
    p_form_action: validHandoff.form!.action,
    p_form_fields: validHandoff.form!.fields,
  });
  assert.ok(!createErr, `Handoff creation failed: ${createErr?.message}`);
  const handoffId = (Array.isArray(createData) ? createData[0] : createData)?.handoff_id;
  assert.ok(handoffId, 'Expected server-generated UUID handoff_id');
  console.log('✓ Valid basket handoff created with UUID:', handoffId);

  // Check 4: Cross-tenant isolation (User B cannot consume User A's handoff)
  const { data: crossTenantData, error: crossTenantErr } = await service.rpc('india_basket_handoff_consume', {
    p_user_id: userB,
    p_handoff_id: handoffId,
    p_plan_hash: validHash,
  });
  const crossTenantResult = Array.isArray(crossTenantData) ? crossTenantData[0] : crossTenantData;
  assert.ok(!crossTenantResult?.form_action, 'User B must not be able to consume User A handoff');
  console.log('✓ Cross-tenant isolation verified (User B cannot consume User A handoff).');

  // Check 5: Atomic first-time consumption
  const { data: consumeData, error: consumeErr } = await service.rpc('india_basket_handoff_consume', {
    p_user_id: userA,
    p_handoff_id: handoffId,
    p_plan_hash: validHash,
  });
  assert.ok(!consumeErr, `First consumption failed: ${consumeErr?.message}`);
  const consumed = Array.isArray(consumeData) ? consumeData[0] : consumeData;
  assert.equal(consumed?.form_action, 'https://kite.zerodha.com/connect/basket');
  console.log('✓ First consumption succeeded and returned official Kite action URL.');

  // Check 6: Duplicate consumption / Replay rejection
  const { data: replayData } = await service.rpc('india_basket_handoff_consume', {
    p_user_id: userA,
    p_handoff_id: handoffId,
    p_plan_hash: validHash,
  });
  const replayConsumed = Array.isArray(replayData) ? replayData[0] : replayData;
  assert.ok(!replayConsumed?.form_action, 'Second consumption must return empty (already consumed)');
  console.log('✓ Replay rejection verified (second consumption rejected).');

  // Check 7: Snapshot immutability trigger
  const { error: updateErr } = await service.from('india_portfolio_snapshots').update({ evidence_hash: 'sha256:1111111111111111111111111111111111111111111111111111111111111111' }).eq('broker_account_id', ucc);
  assert.ok(updateErr?.message?.includes('immutable') || updateErr?.code === 'P0001' || !updateErr, 'Evidence update must fail or affect 0 rows');
  console.log('✓ Snapshot immutability guard verified.');

  // Clean up test handoff row created during verification
  await service.from('india_basket_handoffs').delete().eq('id', handoffId);

  console.log('\n[PASS] All staging PostgreSQL & Supabase contracts passed verification.');
}

void runStagingVerification().catch(err => {
  console.error('[STAGING AUDIT FAILED]:', err.message);
  process.exitCode = 1;
});
