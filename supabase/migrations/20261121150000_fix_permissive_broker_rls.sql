-- Migration: 20261121150000_fix_permissive_broker_rls.sql
--
-- Fix 1 (critical): legacy permissive RLS policies leak.
--   create_broker_connections.sql created policies named e.g.
--   "Allow all read broker_accounts" ... USING (true). The earlier cleanup in
--   add_comprehensive_rls.sql tried to drop "Allow all read" (without the
--   table suffix), so DROP POLICY IF EXISTS never matched and the permissive
--   policies survived. Permissive policies OR together, so
--   using(true) OR using(auth.uid() = user_id) = TRUE => cross-tenant
--   read/write on broker_accounts / live_trades / broker_credentials.
--   This migration drops the legacy policies by their EXACT names and
--   re-asserts strict tenant isolation.
--
-- Fix 2: user_security_profiles tampering.
--   add_comprehensive_rls.sql granted SELECT, UPDATE to `authenticated`,
--   letting users reset failed_login_attempts / clear locked_until / disable
--   2FA flags on their own row. UPDATE (and other writes) are revoked here;
--   only service_role and SECURITY DEFINER functions may mutate the table.

-- ============================================================
-- 1. DROP LEGACY PERMISSIVE POLICIES (exact names)
-- ============================================================

DROP POLICY IF EXISTS "Allow all read broker_accounts" ON public.broker_accounts;
DROP POLICY IF EXISTS "Allow all insert broker_accounts" ON public.broker_accounts;
DROP POLICY IF EXISTS "Allow all update broker_accounts" ON public.broker_accounts;
DROP POLICY IF EXISTS "Allow all delete broker_accounts" ON public.broker_accounts;

DROP POLICY IF EXISTS "Allow all read live_trades" ON public.live_trades;
DROP POLICY IF EXISTS "Allow all insert live_trades" ON public.live_trades;
DROP POLICY IF EXISTS "Allow all update live_trades" ON public.live_trades;
DROP POLICY IF EXISTS "Allow all delete live_trades" ON public.live_trades;

DROP POLICY IF EXISTS "Allow all read broker_credentials" ON public.broker_credentials;
DROP POLICY IF EXISTS "Allow all insert broker_credentials" ON public.broker_credentials;
DROP POLICY IF EXISTS "Allow all update broker_credentials" ON public.broker_credentials;
DROP POLICY IF EXISTS "Allow all delete broker_credentials" ON public.broker_credentials;

-- Defensive: also drop the suffix-less variants the earlier migration targeted.
DROP POLICY IF EXISTS "Allow all read" ON public.broker_accounts;
DROP POLICY IF EXISTS "Allow all insert" ON public.broker_accounts;
DROP POLICY IF EXISTS "Allow all update" ON public.broker_accounts;
DROP POLICY IF EXISTS "Allow all delete" ON public.broker_accounts;
DROP POLICY IF EXISTS "Allow all read" ON public.live_trades;
DROP POLICY IF EXISTS "Allow all insert" ON public.live_trades;
DROP POLICY IF EXISTS "Allow all update" ON public.live_trades;
DROP POLICY IF EXISTS "Allow all delete" ON public.live_trades;

-- ============================================================
-- 2. RE-ASSERT ROW LEVEL SECURITY (ENABLE + FORCE)
--    FORCE makes RLS apply even to the table owner.
-- ============================================================

ALTER TABLE public.broker_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.broker_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.live_trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_trades FORCE ROW LEVEL SECURITY;
ALTER TABLE public.broker_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.broker_credentials FORCE ROW LEVEL SECURITY;

-- Table-level grants so the strict policies above are usable by
-- authenticated users (add_comprehensive_rls.sql never granted live_trades).
GRANT SELECT, INSERT, UPDATE, DELETE ON public.broker_accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_trades TO authenticated;
GRANT ALL ON public.broker_accounts TO service_role;
GRANT ALL ON public.live_trades TO service_role;

-- ============================================================
-- 3. STRICT TENANT ISOLATION POLICIES (own rows only)
--    Drop + recreate so the strict expression is guaranteed even
--    if an older permissive policy with the same name existed.
-- ============================================================

-- broker_accounts
DROP POLICY IF EXISTS "broker_accounts_select_own" ON public.broker_accounts;
CREATE POLICY "broker_accounts_select_own" ON public.broker_accounts
    FOR SELECT USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "broker_accounts_insert_own" ON public.broker_accounts;
CREATE POLICY "broker_accounts_insert_own" ON public.broker_accounts
    FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "broker_accounts_update_own" ON public.broker_accounts;
CREATE POLICY "broker_accounts_update_own" ON public.broker_accounts
    FOR UPDATE USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "broker_accounts_delete_own" ON public.broker_accounts;
CREATE POLICY "broker_accounts_delete_own" ON public.broker_accounts
    FOR DELETE USING ((SELECT auth.uid()) = user_id);

-- live_trades
DROP POLICY IF EXISTS "live_trades_select_own" ON public.live_trades;
CREATE POLICY "live_trades_select_own" ON public.live_trades
    FOR SELECT USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "live_trades_insert_own" ON public.live_trades;
CREATE POLICY "live_trades_insert_own" ON public.live_trades
    FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "live_trades_update_own" ON public.live_trades;
CREATE POLICY "live_trades_update_own" ON public.live_trades
    FOR UPDATE USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "live_trades_delete_own" ON public.live_trades;
CREATE POLICY "live_trades_delete_own" ON public.live_trades
    FOR DELETE USING ((SELECT auth.uid()) = user_id);

-- broker_credentials
DROP POLICY IF EXISTS "broker_credentials_select_own" ON public.broker_credentials;
CREATE POLICY "broker_credentials_select_own" ON public.broker_credentials
    FOR SELECT USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "broker_credentials_insert_own" ON public.broker_credentials;
CREATE POLICY "broker_credentials_insert_own" ON public.broker_credentials
    FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "broker_credentials_update_own" ON public.broker_credentials;
CREATE POLICY "broker_credentials_update_own" ON public.broker_credentials
    FOR UPDATE USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "broker_credentials_delete_own" ON public.broker_credentials;
CREATE POLICY "broker_credentials_delete_own" ON public.broker_credentials
    FOR DELETE USING ((SELECT auth.uid()) = user_id);

-- Service role retains full access for backend services (bypasses RLS anyway,
-- but keep explicit policies for clarity and defense in depth).
DROP POLICY IF EXISTS "broker_accounts_service_role" ON public.broker_accounts;
CREATE POLICY "broker_accounts_service_role" ON public.broker_accounts
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "live_trades_service_role" ON public.live_trades;
CREATE POLICY "live_trades_service_role" ON public.live_trades
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "broker_credentials_service_role" ON public.broker_credentials;
CREATE POLICY "broker_credentials_service_role" ON public.broker_credentials
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- ============================================================
-- 4. USER SECURITY PROFILE TAMPERING FIX
--    Authenticated users may only SELECT their own security profile
--    (to inspect 2FA / lockout status). All writes must go through
--    service_role or SECURITY DEFINER functions (record_failed_login /
--    record_successful_login style helpers in add_auth_security_functions.sql).
-- ============================================================

REVOKE UPDATE, INSERT, DELETE ON public.user_security_profiles FROM authenticated;
REVOKE UPDATE ON public.user_security_profiles FROM authenticated;
GRANT SELECT ON public.user_security_profiles TO authenticated;
