-- ============================================================================
-- Migration: lock_subscription_ledger.sql
-- Purpose : Remove user write access to subscriptions and deployments tables.
--           Only service_role (backend webhooks, admin API, payment settlement)
--           can INSERT / UPDATE / DELETE these tables. Users retain SELECT.
-- ============================================================================

-- 1. SUBSCRIPTIONS — Remove user-writable policies
DROP POLICY IF EXISTS "subscriptions_insert_own" ON public.subscriptions;
DROP POLICY IF EXISTS "subscriptions_update_own" ON public.subscriptions;
DROP POLICY IF EXISTS "subscriptions_delete_own" ON public.subscriptions;

-- Ensure only SELECT remains for authenticated users
-- (The "subscriptions_select_own" policy already exists from add_comprehensive_rls.sql)

-- Revoke INSERT / UPDATE / DELETE grants from authenticated role
REVOKE INSERT, UPDATE, DELETE ON public.subscriptions FROM authenticated;

-- Keep SELECT for authenticated so users can read their own tier
-- GRANT is already in place from add_comprehensive_rls.sql line 245

-- 2. DEPLOYMENTS — Lock to service_role only
DROP POLICY IF EXISTS "Anyone can insert deployments via webhook or backend." ON public.deployments;
DROP POLICY IF EXISTS "Anyone can update deployments via heartbeat." ON public.deployments;
DROP POLICY IF EXISTS "deployments_select_own" ON public.deployments;
DROP POLICY IF EXISTS "deployments_service_role" ON public.deployments;

-- Users can still SELECT their own deployments
CREATE POLICY "deployments_select_own" ON public.deployments
    FOR SELECT USING (auth.uid() = user_id OR user_id IS NULL);

-- Only service_role can INSERT / UPDATE / DELETE
CREATE POLICY "deployments_service_role_all" ON public.deployments
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

REVOKE INSERT, UPDATE, DELETE ON public.deployments FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.deployments FROM anon;
GRANT SELECT ON public.deployments TO authenticated;

-- 3. ADMIN_USERS — Lock to service_role only
DROP POLICY IF EXISTS "admin_users_select_admins" ON public.admin_users;
DROP POLICY IF EXISTS "admin_users_superadmin_manage" ON public.admin_users;
DROP POLICY IF EXISTS "admin_users_service_role" ON public.admin_users;

-- Only service_role can read or write admin_users
CREATE POLICY "admin_users_service_role_only" ON public.admin_users
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

REVOKE ALL ON public.admin_users FROM authenticated;
REVOKE ALL ON public.admin_users FROM anon;
GRANT ALL ON public.admin_users TO service_role;

-- 4. ADMIN_AUDIT_LOG — Lock to service_role only
DROP POLICY IF EXISTS "admin_audit_log_select_admins" ON public.admin_audit_log;
DROP POLICY IF EXISTS "admin_audit_log_service_role" ON public.admin_audit_log;

CREATE POLICY "admin_audit_log_service_role_only" ON public.admin_audit_log
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

REVOKE ALL ON public.admin_audit_log FROM authenticated;
REVOKE ALL ON public.admin_audit_log FROM anon;
GRANT ALL ON public.admin_audit_log TO service_role;

-- ============================================================================
-- 5. PAYMENT_LEDGER — Immutable settlement audit trail (NEW)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.payment_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    utr_number TEXT NOT NULL,
    payment_id TEXT,
    razorpay_order_id TEXT,
    razorpay_payment_id TEXT,
    plan_key TEXT NOT NULL,
    amount_inr NUMERIC NOT NULL,
    billing_cycle TEXT NOT NULL DEFAULT 'monthly',
    client_gstin TEXT,
    client_company TEXT,
    license_key TEXT NOT NULL,
    settlement_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (settlement_status IN ('pending', 'confirmed', 'rejected', 'refunded', 'grace_period')),
    settled_at TIMESTAMPTZ,
    admin_user_id UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

ALTER TABLE public.payment_ledger ENABLE ROW LEVEL SECURITY;

-- Only service_role can write the ledger
CREATE POLICY "payment_ledger_service_role" ON public.payment_ledger
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- Users can read their own payment records
CREATE POLICY "payment_ledger_select_own" ON public.payment_ledger
    FOR SELECT USING (auth.uid() = user_id);

REVOKE ALL ON public.payment_ledger FROM anon, authenticated;
GRANT SELECT ON public.payment_ledger TO authenticated;
GRANT ALL ON public.payment_ledger TO service_role;

-- Unique constraint: one UTR per payment (prevents double-redemption)
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_ledger_utr ON public.payment_ledger(utr_number);