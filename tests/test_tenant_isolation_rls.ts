import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migrationUrl = new URL(
  '../supabase/migrations/20261121150000_fix_permissive_broker_rls.sql',
  import.meta.url
);
const migration = readFileSync(migrationUrl, 'utf8');

// 1. Every legacy permissive policy (exact names from create_broker_connections.sql)
//    must be explicitly dropped by name.
const legacyPermissivePolicies: Array<[string, string]> = [
  ['Allow all read broker_accounts', 'public.broker_accounts'],
  ['Allow all insert broker_accounts', 'public.broker_accounts'],
  ['Allow all update broker_accounts', 'public.broker_accounts'],
  ['Allow all delete broker_accounts', 'public.broker_accounts'],
  ['Allow all read live_trades', 'public.live_trades'],
  ['Allow all insert live_trades', 'public.live_trades'],
  ['Allow all update live_trades', 'public.live_trades'],
  ['Allow all delete live_trades', 'public.live_trades'],
  ['Allow all read broker_credentials', 'public.broker_credentials'],
  ['Allow all insert broker_credentials', 'public.broker_credentials'],
  ['Allow all update broker_credentials', 'public.broker_credentials'],
  ['Allow all delete broker_credentials', 'public.broker_credentials'],
];
for (const [name, table] of legacyPermissivePolicies) {
  const dropRe = new RegExp(
    `DROP POLICY IF EXISTS "${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" ON ${table.replace('.', '\\.')};`
  );
  assert.ok(dropRe.test(migration), `migration must drop legacy permissive policy "${name}" on ${table}`);
}

// 2. RLS must be re-enabled on the affected tables.
for (const table of ['public.broker_accounts', 'public.live_trades', 'public.broker_credentials']) {
  assert.ok(
    new RegExp(`ALTER TABLE ${table.replace('.', '\\.')} ENABLE ROW LEVEL SECURITY;`).test(migration),
    `migration must ENABLE ROW LEVEL SECURITY on ${table}`
  );
}

// 3. Strict tenant isolation: every CRUD policy must scope to the owner via auth.uid().
assert.ok(
  migration.includes('(SELECT auth.uid()) = user_id'),
  'migration must use (SELECT auth.uid()) = user_id for tenant isolation'
);
for (const table of ['broker_accounts', 'live_trades', 'broker_credentials']) {
  for (const action of ['select', 'insert', 'update', 'delete']) {
    assert.ok(
      new RegExp(`CREATE POLICY "${table}_${action}_own" ON public\\.${table}`).test(migration),
      `migration must define strict ${action} policy on ${table}`
    );
  }
}
// No permissive using(true) policy may remain (check comment-stripped SQL only).
const code = migration.replace(/--[^\n]*/g, '');
assert.ok(!/USING \(true\)/i.test(code), 'migration must not create any USING (true) permissive policy');
assert.ok(!/WITH CHECK \(true\)/i.test(code), 'migration must not create any WITH CHECK (true) permissive policy');

// 4. user_security_profiles: UPDATE revoked from authenticated, SELECT retained.
assert.ok(
  migration.includes('REVOKE UPDATE ON public.user_security_profiles FROM authenticated;'),
  'migration must revoke UPDATE on user_security_profiles from authenticated'
);
assert.ok(
  migration.includes('GRANT SELECT ON public.user_security_profiles TO authenticated;'),
  'migration must keep SELECT on user_security_profiles for authenticated'
);

console.log('PASS: tenant isolation RLS migration drops all legacy permissive policies, enforces (SELECT auth.uid()) = user_id, and revokes UPDATE on user_security_profiles');
