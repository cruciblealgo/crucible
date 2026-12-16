-- Migration: 99999999999999_final_rls_sweep.sql
--
-- FINAL RLS SWEEP — must sort LAST so it runs after every legacy,
-- un-timestamped migration (create_broker_connections.sql,
-- add_comprehensive_rls.sql, add_user_security_profile.sql, ...).
--
-- Why this exists: on a clean `supabase db reset`, the Supabase CLI applies
-- migrations in ASCII order where digits sort before letters
-- ('2' < 'a' < 'c'), so 20261121150000_fix_permissive_broker_rls.sql runs
-- BEFORE the legacy letter-named migrations. Those legacy migrations then
-- re-create permissive `USING (true)` policies ("Allow all read
-- broker_accounts", ...) and re-grant UPDATE on user_security_profiles,
-- silently undoing the earlier fix. Permissive policies OR together, so a
-- single surviving `using (true)` policy re-opens cross-tenant access.
--
-- This sweep re-asserts the hardened state at the very end of the migration
-- sequence, wrapped in to_regclass() guards so it is a no-op on any table
-- that does not exist.

DO $$ 
BEGIN
  -- 1. Drop all legacy permissive policies by exact name
  IF to_regclass('public.broker_accounts') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Allow all read broker_accounts" ON public.broker_accounts;
    DROP POLICY IF EXISTS "Allow all insert broker_accounts" ON public.broker_accounts;
    DROP POLICY IF EXISTS "Allow all update broker_accounts" ON public.broker_accounts;
    DROP POLICY IF EXISTS "Allow all delete broker_accounts" ON public.broker_accounts;
    DROP POLICY IF EXISTS "Allow all read" ON public.broker_accounts;
    DROP POLICY IF EXISTS "Allow all insert" ON public.broker_accounts;
    DROP POLICY IF EXISTS "Allow all update" ON public.broker_accounts;
    DROP POLICY IF EXISTS "Allow all delete" ON public.broker_accounts;
    
    ALTER TABLE public.broker_accounts ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.broker_accounts FORCE ROW LEVEL SECURITY;
  END IF;

  IF to_regclass('public.live_trades') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Allow all read live_trades" ON public.live_trades;
    DROP POLICY IF EXISTS "Allow all insert live_trades" ON public.live_trades;
    DROP POLICY IF EXISTS "Allow all update live_trades" ON public.live_trades;
    DROP POLICY IF EXISTS "Allow all delete live_trades" ON public.live_trades;
    DROP POLICY IF EXISTS "Allow all read" ON public.live_trades;
    DROP POLICY IF EXISTS "Allow all insert" ON public.live_trades;
    DROP POLICY IF EXISTS "Allow all update" ON public.live_trades;
    DROP POLICY IF EXISTS "Allow all delete" ON public.live_trades;

    ALTER TABLE public.live_trades ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.live_trades FORCE ROW LEVEL SECURITY;
  END IF;

  IF to_regclass('public.broker_credentials') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Allow all read broker_credentials" ON public.broker_credentials;
    DROP POLICY IF EXISTS "Allow all insert broker_credentials" ON public.broker_credentials;
    DROP POLICY IF EXISTS "Allow all update broker_credentials" ON public.broker_credentials;
    DROP POLICY IF EXISTS "Allow all delete broker_credentials" ON public.broker_credentials;

    ALTER TABLE public.broker_credentials ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.broker_credentials FORCE ROW LEVEL SECURITY;
  END IF;

  -- 2. Revoke writes on user_security_profiles from authenticated/anon
  IF to_regclass('public.user_security_profiles') IS NOT NULL THEN
    DROP POLICY IF EXISTS "user_security_profiles_update_own" ON public.user_security_profiles;
    DROP POLICY IF EXISTS "Users can update their own security profile" ON public.user_security_profiles;
    REVOKE UPDATE, INSERT, DELETE ON public.user_security_profiles FROM authenticated;
    REVOKE UPDATE, INSERT, DELETE ON public.user_security_profiles FROM anon;
    GRANT SELECT ON public.user_security_profiles TO authenticated;
  END IF;
END $$;
