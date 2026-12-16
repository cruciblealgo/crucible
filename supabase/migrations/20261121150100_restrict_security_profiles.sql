-- Migration: 20261121150100_restrict_security_profiles.sql
-- Lock down public.user_security_profiles against self-service tampering.
--
-- Root cause: add_comprehensive_rls.sql granted SELECT, UPDATE to
-- `authenticated` and created a self-update RLS policy, letting any
-- authenticated user (or compromised client) UPDATE their own row to clear
-- `locked_until`, reset `failed_login_attempts`, disable
-- `require_2fa_for_broker`, or consume `backup_codes_used`.
--
-- Fix: remove all self-update paths and revoke write privileges from
-- `authenticated`. Only SELECT remains so users can inspect their own 2FA /
-- lockout status. All security mutations (failed_login_attempts,
-- locked_until, totp_verified_at, backup_codes_used, require_2fa_for_broker)
-- must be executed by `service_role` or existing SECURITY DEFINER functions
-- (e.g. increment_failed_logins and the other auth security functions in
-- add_auth_security_functions.sql), which bypass RLS as their owner.

-- 1. Drop the self-update RLS policies so users can no longer UPDATE their
--    own security profile row. (The second policy comes from
--    add_user_security_profile.sql; dropped defensively with IF EXISTS.)
DROP POLICY IF EXISTS "user_security_profiles_update_own" ON public.user_security_profiles;
DROP POLICY IF EXISTS "Users can update their own security profile" ON public.user_security_profiles;

-- 2. Revoke all write privileges from authenticated (and anon) users.
--    RLS policy removal alone is not enough: table-level grants still allow
--    writes for rows the policies would match.
REVOKE UPDATE, INSERT, DELETE ON public.user_security_profiles FROM authenticated;
REVOKE UPDATE, INSERT, DELETE ON public.user_security_profiles FROM anon;

-- 3. Keep only SELECT for authenticated users so they can inspect their own
--    2FA status and lockout state (still scoped by the select_own RLS policy).
GRANT SELECT ON public.user_security_profiles TO authenticated;

-- 4. Ensure service_role retains full access for backend security mutations.
--    service_role bypasses RLS, but keep the explicit grant for clarity.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_security_profiles TO service_role;
