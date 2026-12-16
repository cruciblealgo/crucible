-- Security & RLS Hardening:
-- 1. Prevent authenticated users from clearing their own kill-switch (*ALL_TRADING_HALTED*)
--    or raising max_daily_loss / max_position_size via direct Supabase UPDATE on user_risk_limits.
-- 2. Prevent orphaned deployments (user_id IS NULL) from being readable by any authenticated user.

DO $$
BEGIN
  IF to_regclass('public.user_risk_limits') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "user_risk_limits_update_own" ON public.user_risk_limits';
    EXECUTE 'REVOKE UPDATE ON public.user_risk_limits FROM authenticated';
  END IF;

  IF to_regclass('public.deployments') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "deployments_select_own" ON public.deployments';
    EXECUTE 'CREATE POLICY "deployments_select_own" ON public.deployments FOR SELECT TO authenticated USING (auth.uid() = user_id)';
  END IF;
END
$$;
