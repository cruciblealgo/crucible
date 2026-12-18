import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const identity = readFileSync('supabase/migrations/20261119120200_us_paper_order_identity.sql', 'utf8');
for (const name of ['revision_positive', 'ir_hash_shape', 'paper_quantity_positive', 'filled_quantity_nonnegative']) {
  assert.ok(identity.includes(`conname = 'us_execution_orders_${name}'`), `${name} needs an existence guard`);
}
assert.ok(identity.includes('NOT VALID'), 'legacy rows require explicit staging validation rather than unreviewed failure');
assert.ok(identity.includes('us_execution_orders_owner_client_id_unique'));
const batches = readFileSync('supabase/migrations/20261119120300_us_paper_rebalance_batches.sql', 'utf8');
for (const table of ['us_paper_rebalance_batches', 'us_paper_rebalance_legs']) {
  assert.ok(batches.includes(`CREATE TABLE IF NOT EXISTS public.${table}`));
  assert.ok(batches.includes(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`));
}
assert.ok(batches.includes("environment = 'PAPER'"));
assert.ok(batches.includes('state_version bigint'));
assert.ok(batches.includes('UNIQUE (user_id, client_order_id)'));
const functions = readFileSync('supabase/migrations/20261119120400_us_paper_rebalance_functions.sql', 'utf8');
for (const fn of ['create_preview', 'approve', 'reserve']) assert.ok(functions.includes(`us_paper_rebalance_${fn}`));
assert.ok(functions.includes("auth.role() IS DISTINCT FROM 'service_role'"));
assert.ok(functions.includes('RESERVATION_RECOVERY_REQUIRED'), 'interrupted reservation must not be blindly rerun');
assert.ok(functions.includes('pg_advisory_xact_lock'));
assert.ok(functions.includes('ACCOUNT_PLAN_FENCE'));
assert.ok(functions.indexOf('GRANT EXECUTE ON FUNCTION public.us_paper_rebalance_create_preview') < functions.indexOf('GRANT EXECUTE ON FUNCTION public.us_paper_rebalance_reserve'));

const lockMigration = readFileSync('supabase/migrations/20261123120000_us_paper_rebalance_account_lock.sql', 'utf8');
assert.ok(lockMigration.includes('pg_advisory_xact_lock(hashtextextended(p_user_id::text || \':\' || v_batch.broker_account_id, 0))'));
assert.ok(lockMigration.includes("GRANT EXECUTE ON FUNCTION public.us_paper_rebalance_reserve(uuid, text, text, bigint, timestamptz) TO service_role"));
assert.ok(lockMigration.includes("REVOKE ALL ON FUNCTION public.us_paper_rebalance_reserve"));

console.log('PASS: migration identity guards, owner RLS, account fencing, and interrupted-reservation fail-closed contracts (offline only).');
