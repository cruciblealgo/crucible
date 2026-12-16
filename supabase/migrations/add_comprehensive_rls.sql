-- Migration: add_comprehensive_rls.sql
-- Comprehensive Row Level Security for all tables
-- Ensures zero public access, one user's data never touches another's

-- ============================================================
-- 1. ENABLE RLS ON ALL TABLES (if not already enabled)
-- ============================================================

ALTER TABLE IF EXISTS public.broker_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.broker_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.trade_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.strategy_telemetry ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.deployments ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.user_security_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.rate_limit_tracker ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.user_risk_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.live_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.audit_trail ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.admin_audit_log ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 2. DROP ANY EXISTING PERMISSIVE POLICIES
-- ============================================================

-- Drop policies that might allow cross-user access
DROP POLICY IF EXISTS "Allow all read" ON public.broker_accounts;
DROP POLICY IF EXISTS "Allow all insert" ON public.broker_accounts;
DROP POLICY IF EXISTS "Allow all update" ON public.broker_accounts;
DROP POLICY IF EXISTS "Allow all delete" ON public.broker_accounts;
DROP POLICY IF EXISTS "Allow all read broker_credentials" ON public.broker_credentials;
DROP POLICY IF EXISTS "Allow all insert broker_credentials" ON public.broker_credentials;
DROP POLICY IF EXISTS "Allow all update broker_credentials" ON public.broker_credentials;
DROP POLICY IF EXISTS "Allow all delete broker_credentials" ON public.broker_credentials;
DROP POLICY IF EXISTS "Allow all read live_trades" ON public.live_trades;
DROP POLICY IF EXISTS "Allow all insert live_trades" ON public.live_trades;
DROP POLICY IF EXISTS "Allow all update live_trades" ON public.live_trades;
DROP POLICY IF EXISTS "Allow all delete live_trades" ON public.live_trades;
DROP POLICY IF EXISTS "Users can view their own broker credentials." ON public.broker_credentials;
DROP POLICY IF EXISTS "Users can insert their own broker credentials." ON public.broker_credentials;
DROP POLICY IF EXISTS "Users can update their own broker credentials." ON public.broker_credentials;
DROP POLICY IF EXISTS "Users can delete their own broker credentials." ON public.broker_credentials;

-- ============================================================
-- 3. CREATE STRICT RLS POLICIES - USER DATA ISOLATION
-- ============================================================

-- broker_accounts: Users can only access their own broker accounts
CREATE POLICY "broker_accounts_select_own" ON public.broker_accounts
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "broker_accounts_insert_own" ON public.broker_accounts
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "broker_accounts_update_own" ON public.broker_accounts
    FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "broker_accounts_delete_own" ON public.broker_accounts
    FOR DELETE USING (auth.uid() = user_id);

-- Service role can manage all (for backend services)
CREATE POLICY "broker_accounts_service_role" ON public.broker_accounts
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- broker_credentials: Users can only access their own
CREATE POLICY "broker_credentials_select_own" ON public.broker_credentials
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "broker_credentials_insert_own" ON public.broker_credentials
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "broker_credentials_update_own" ON public.broker_credentials
    FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "broker_credentials_delete_own" ON public.broker_credentials
    FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "broker_credentials_service_role" ON public.broker_credentials
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- subscriptions: Users can only access their own
CREATE POLICY "subscriptions_select_own" ON public.subscriptions
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "subscriptions_insert_own" ON public.subscriptions
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "subscriptions_update_own" ON public.subscriptions
    FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "subscriptions_delete_own" ON public.subscriptions
    FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "subscriptions_service_role" ON public.subscriptions
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- trade_logs: Users can only access their own
CREATE POLICY "trade_logs_select_own" ON public.trade_logs
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "trade_logs_insert_own" ON public.trade_logs
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "trade_logs_service_role" ON public.trade_logs
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- strategy_telemetry: Users can only access their own
CREATE POLICY "strategy_telemetry_select_own" ON public.strategy_telemetry
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "strategy_telemetry_insert_own" ON public.strategy_telemetry
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "strategy_telemetry_service_role" ON public.strategy_telemetry
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- user_security_profiles: Users can only access their own
CREATE POLICY "user_security_profiles_select_own" ON public.user_security_profiles
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "user_security_profiles_update_own" ON public.user_security_profiles
    FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "user_security_profiles_service_role" ON public.user_security_profiles
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- user_sessions: Users can only access their own
CREATE POLICY "user_sessions_select_own" ON public.user_sessions
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "user_sessions_update_own" ON public.user_sessions
    FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "user_sessions_service_role" ON public.user_sessions
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- login_attempts: Users can view their own attempts
CREATE POLICY "login_attempts_select_own" ON public.login_attempts
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "login_attempts_service_role" ON public.login_attempts
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- rate_limit_tracker: Service role only (no user access)
CREATE POLICY "rate_limit_tracker_service_role" ON public.rate_limit_tracker
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- user_risk_limits: Users can view/update their own
CREATE POLICY "user_risk_limits_select_own" ON public.user_risk_limits
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "user_risk_limits_update_own" ON public.user_risk_limits
    FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "user_risk_limits_service_role" ON public.user_risk_limits
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- live_positions: Users can only access their own
CREATE POLICY "live_positions_select_own" ON public.live_positions
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "live_positions_service_role" ON public.live_positions
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- audit_trail: Users can view their own, service role can insert
CREATE POLICY "audit_trail_select_own" ON public.audit_trail
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "audit_trail_service_role" ON public.audit_trail
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- deployments: Users can view their own
CREATE POLICY "deployments_select_own" ON public.deployments
    FOR SELECT USING (auth.uid() = user_id OR user_id IS NULL);

CREATE POLICY "deployments_service_role" ON public.deployments
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- leads: Users can view their own, anyone can insert (for lead capture)
CREATE POLICY "leads_select_own" ON public.leads
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "leads_insert_anyone" ON public.leads
    FOR INSERT WITH CHECK (true);

CREATE POLICY "leads_service_role" ON public.leads
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- admin_users: Only admins can view, superadmins can manage
CREATE POLICY "admin_users_select_admins" ON public.admin_users
    FOR SELECT USING (auth.uid() IN (SELECT user_id FROM public.admin_users WHERE is_active = TRUE));

CREATE POLICY "admin_users_superadmin_manage" ON public.admin_users
    FOR ALL USING (
        auth.uid() IN (
            SELECT user_id FROM public.admin_users 
            WHERE role = 'superadmin' AND is_active = TRUE
        )
    ) WITH CHECK (
        auth.uid() IN (
            SELECT user_id FROM public.admin_users 
            WHERE role = 'superadmin' AND is_active = TRUE
        )
    );

CREATE POLICY "admin_users_service_role" ON public.admin_users
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- admin_audit_log: Admins can view, service role can insert
CREATE POLICY "admin_audit_log_select_admins" ON public.admin_audit_log
    FOR SELECT USING (auth.uid() IN (SELECT user_id FROM public.admin_users WHERE is_active = TRUE));

CREATE POLICY "admin_audit_log_service_role" ON public.admin_audit_log
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- ============================================================
-- 4. REVOKE PUBLIC ACCESS FROM ALL TABLES
-- ============================================================

-- Ensure no public access to any table
REVOKE ALL ON public.broker_accounts FROM anon, authenticated;
REVOKE ALL ON public.broker_credentials FROM anon, authenticated;
REVOKE ALL ON public.subscriptions FROM anon, authenticated;
REVOKE ALL ON public.trade_logs FROM anon, authenticated;
REVOKE ALL ON public.strategy_telemetry FROM anon, authenticated;
REVOKE ALL ON public.leads FROM anon, authenticated;
REVOKE ALL ON public.deployments FROM anon, authenticated;
REVOKE ALL ON public.user_security_profiles FROM anon, authenticated;
REVOKE ALL ON public.user_sessions FROM anon, authenticated;
REVOKE ALL ON public.login_attempts FROM anon, authenticated;
REVOKE ALL ON public.rate_limit_tracker FROM anon, authenticated;
REVOKE ALL ON public.user_risk_limits FROM anon, authenticated;
REVOKE ALL ON public.live_positions FROM anon, authenticated;
REVOKE ALL ON public.audit_trail FROM anon, authenticated;
REVOKE ALL ON public.admin_users FROM anon, authenticated;
REVOKE ALL ON public.admin_audit_log FROM anon, authenticated;

-- Grant minimal permissions to authenticated users (RLS policies handle the rest)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.broker_accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.broker_credentials TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscriptions TO authenticated;
GRANT SELECT, INSERT ON public.trade_logs TO authenticated;
GRANT SELECT, INSERT ON public.strategy_telemetry TO authenticated;
GRANT SELECT, INSERT ON public.leads TO authenticated;
GRANT SELECT ON public.deployments TO authenticated;
GRANT SELECT, UPDATE ON public.user_security_profiles TO authenticated;
GRANT SELECT, UPDATE ON public.user_sessions TO authenticated;
GRANT SELECT ON public.login_attempts TO authenticated;
GRANT SELECT, UPDATE ON public.user_risk_limits TO authenticated;
GRANT SELECT ON public.live_positions TO authenticated;
GRANT SELECT ON public.audit_trail TO authenticated;
GRANT SELECT ON public.admin_users TO authenticated;
GRANT SELECT ON public.admin_audit_log TO authenticated;

-- Service role gets full access (for backend services)
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

-- ============================================================
-- 5. ENSURE NO PUBLIC SCHEMA ACCESS
-- ============================================================

REVOKE USAGE ON SCHEMA public FROM anon;
GRANT USAGE ON SCHEMA public TO authenticated, service_role;

-- ============================================================
-- 6. FUNCTION SECURITY
-- ============================================================

-- Ensure all SECURITY DEFINER functions are properly restricted
REVOKE EXECUTE ON FUNCTION increment_failed_logins(TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION create_user_session(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INET, TEXT, TIMESTAMPTZ) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION revoke_user_session(UUID, UUID, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION revoke_all_other_sessions(UUID, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION invalidate_sessions_on_password_change(UUID) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION cleanup_expired_sessions() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION cleanup_expired_rate_limits() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION check_admin_permission(UUID, TEXT, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION log_admin_action(UUID, TEXT, TEXT, TEXT, JSONB, JSONB, BOOLEAN, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION get_default_permissions(admin_role) FROM anon;

GRANT EXECUTE ON FUNCTION increment_failed_logins(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION create_user_session(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INET, TEXT, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION revoke_user_session(UUID, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION revoke_all_other_sessions(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION invalidate_sessions_on_password_change(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION cleanup_expired_sessions() TO service_role;
GRANT EXECUTE ON FUNCTION cleanup_expired_rate_limits() TO service_role;
GRANT EXECUTE ON FUNCTION check_admin_permission(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION log_admin_action(UUID, TEXT, TEXT, TEXT, JSONB, JSONB, BOOLEAN, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION get_default_permissions(admin_role) TO authenticated;

-- ============================================================
-- 7. VERIFY NO ANON ACCESS TO SENSITIVE DATA
-- ============================================================

-- This query should return zero rows if RLS is working correctly
-- SELECT * FROM public.broker_accounts; -- Should be empty for anon
-- SELECT * FROM public.subscriptions; -- Should be empty for anon
-- SELECT * FROM public.trade_logs; -- Should be empty for anon