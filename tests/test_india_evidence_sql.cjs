const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { createRequire } = require('node:module');
const isolatedRequire = createRequire(join(tmpdir(), 'opencode', 'india-pg-role-verification', 'package.json'));
let PGlite;
try { ({ PGlite } = isolatedRequire('@electric-sql/pglite')); }
catch { console.log('SKIP: isolated PGlite engine is not installed in the approved temporary tool directory.'); process.exit(0); }

async function main() {
  const db = new PGlite();
  await db.exec("CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN; CREATE ROLE evidence_verifier LOGIN PASSWORD 'disposable-local-only';");
  await db.exec(readFileSync('supabase/migrations/20261120_india_universe_foundation.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261120_india_instrument_master.sql', 'utf8'));
  await db.exec("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;");
  await db.exec(readFileSync('supabase/migrations/20261120_india_portfolio_research.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261120_india_portfolio_revisions.sql', 'utf8'));
  await db.exec('GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;');
  for (const table of ['india_source_snapshots', 'india_instrument_master_snapshots']) {
    const rows = await db.query("SELECT privilege_type FROM information_schema.role_table_grants WHERE table_schema='public' AND grantee='service_role' AND table_name=$1 ORDER BY privilege_type", [table]);
    assert.deepEqual(rows.rows.map(row => row.privilege_type), ['INSERT', 'SELECT']);
  }
  await db.query('SET ROLE service_role');
  await db.query("INSERT INTO public.india_source_snapshots (source_snapshot_id,provider,endpoint,observed_at,effective_at,received_at,raw_sha256,parser_version,entitlement_reference) VALUES ('00000000-0000-4000-8000-000000000001','offline','offline://source','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z',$1,'1','offline-test')", [`sha256:${'a'.repeat(64)}`]);
  await assert.rejects(db.query("UPDATE public.india_source_snapshots SET provider='changed' WHERE source_snapshot_id='00000000-0000-4000-8000-000000000001'"), /immutable evidence|permission denied/);
  await assert.rejects(db.query("DELETE FROM public.india_source_snapshots WHERE source_snapshot_id='00000000-0000-4000-8000-000000000001'"), /immutable evidence|permission denied/);
  await db.exec('RESET ROLE; SET ROLE authenticated');
  await assert.rejects(db.query("INSERT INTO public.india_source_snapshots (source_snapshot_id,provider,endpoint,observed_at,effective_at,received_at,raw_sha256,parser_version,entitlement_reference) VALUES ('00000000-0000-4000-8000-000000000002','bad','bad','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z',$1,'1','bad')", [`sha256:${'b'.repeat(64)}`]), /permission denied/);
  await assert.rejects(db.query('SELECT raw_payload FROM public.india_source_snapshots LIMIT 1'), /permission denied/);
  assert.equal((await db.query('SELECT source_snapshot_id, provider, raw_sha256 FROM public.india_source_snapshots')).rows.length, 1);
  await assert.rejects(db.query('SELECT * FROM public.india_instrument_master_snapshots'), /permission denied/);
  await db.exec('RESET ROLE; SET ROLE anon');
  await assert.rejects(db.query('SELECT * FROM public.india_source_snapshots'), /permission denied/);
  await db.exec('RESET ROLE');
  await db.close();
  console.log('PASS: isolated PostgreSQL migrations, append-only triggers, server ACLs and client denial');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
