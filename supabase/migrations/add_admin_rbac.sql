-- Migration: add_admin_rbac.sql
-- Role-based access control for admin panel with scoped permissions

-- Admin roles enum
CREATE TYPE admin_role AS ENUM ('superadmin', 'support', 'readonly');

-- Admin users table (separate from regular users)
CREATE TABLE IF NOT EXISTS public.admin_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    role admin_role NOT NULL DEFAULT 'readonly',
    permissions JSONB NOT NULL DEFAULT '{}',
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

-- Admin audit log for all admin actions
CREATE TABLE IF NOT EXISTS public.admin_audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_user_id UUID NOT NULL REFERENCES public.admin_users(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL, -- 'user', 'strategy', 'broker', 'subscription', 'system'
    resource_id TEXT,
    old_values JSONB,
    new_values JSONB,
    ip_address INET,
    user_agent TEXT,
    success BOOLEAN NOT NULL DEFAULT TRUE,
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

-- Default permissions by role
-- superadmin: full access to everything
-- support: view users, suspend/unsuspend, view broker health, view metrics
-- readonly: view-only access to metrics, health, audit logs

-- Insert default permissions function
CREATE OR REPLACE FUNCTION get_default_permissions(p_role admin_role)
RETURNS JSONB AS $$
BEGIN
    CASE p_role
        WHEN 'superadmin' THEN
            RETURN jsonb_build_object(
                'users', jsonb_build_object('view', true, 'suspend', true, 'update_tier', true, 'delete', true),
                'strategies', jsonb_build_object('view', true, 'deploy', true, 'delete', true, 'audit', true),
                'brokers', jsonb_build_object('view', true, 'test', true, 'configure', true, 'disconnect', true),
                'subscriptions', jsonb_build_object('view', true, 'pause', true, 'cancel', true, 'modify', true),
                'system', jsonb_build_object('health', true, 'metrics', true, 'config', true, 'kill_switch', true),
                'audit', jsonb_build_object('view', true, 'export', true),
                'billing', jsonb_build_object('view', true, 'refund', true, 'cancel_subscription', true),
                'beta', jsonb_build_object('view', true, 'manage_cohorts', true)
            );
        WHEN 'support' THEN
            RETURN jsonb_build_object(
                'users', jsonb_build_object('view', true, 'suspend', true, 'update_tier', false, 'delete', false),
                'strategies', jsonb_build_object('view', true, 'deploy', false, 'delete', false, 'audit', true),
                'brokers', jsonb_build_object('view', true, 'test', true, 'configure', false, 'disconnect', false),
                'subscriptions', jsonb_build_object('view', true, 'pause', true, 'cancel', false, 'modify', false),
                'system', jsonb_build_object('health', true, 'metrics', true, 'config', false, 'kill_switch', false),
                'audit', jsonb_build_object('view', true, 'export', false),
                'billing', jsonb_build_object('view', true, 'refund', false, 'cancel_subscription', false),
                'beta', jsonb_build_object('view', true, 'manage_cohorts', false)
            );
        WHEN 'readonly' THEN
            RETURN jsonb_build_object(
                'users', jsonb_build_object('view', true, 'suspend', false, 'update_tier', false, 'delete', false),
                'strategies', jsonb_build_object('view', true, 'deploy', false, 'delete', false, 'audit', true),
                'brokers', jsonb_build_object('view', true, 'test', false, 'configure', false, 'disconnect', false),
                'subscriptions', jsonb_build_object('view', true, 'pause', false, 'cancel', false, 'modify', false),
                'system', jsonb_build_object('health', true, 'metrics', true, 'config', false, 'kill_switch', false),
                'audit', jsonb_build_object('view', true, 'export', false),
                'billing', jsonb_build_object('view', false, 'refund', false, 'cancel_subscription', false),
                'beta', jsonb_build_object('view', true, 'manage_cohorts', false)
            );
        ELSE
            RETURN '{}'::jsonb;
    END CASE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to set default permissions on insert
CREATE OR REPLACE FUNCTION set_default_admin_permissions()
RETURNS TRIGGER AS $$
BEGIN
    NEW.permissions = get_default_permissions(NEW.role);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER trigger_set_default_admin_permissions
    BEFORE INSERT ON public.admin_users
    FOR EACH ROW EXECUTE FUNCTION set_default_admin_permissions();

-- Function to check admin permission
CREATE OR REPLACE FUNCTION check_admin_permission(
    p_admin_user_id UUID,
    p_resource TEXT,
    p_action TEXT
)
RETURNS BOOLEAN AS $$
DECLARE
    v_permissions JSONB;
BEGIN
    SELECT permissions INTO v_permissions
    FROM public.admin_users
    WHERE id = p_admin_user_id AND is_active = TRUE;

    IF v_permissions IS NULL THEN
        RETURN FALSE;
    END IF;

    RETURN COALESCE(v_permissions->p_resource->>p_action, 'false')::boolean;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to log admin actions
CREATE OR REPLACE FUNCTION log_admin_action(
    p_admin_user_id UUID,
    p_action TEXT,
    p_resource_type TEXT,
    p_resource_id TEXT DEFAULT NULL,
    p_old_values JSONB DEFAULT NULL,
    p_new_values JSONB DEFAULT NULL,
    p_success BOOLEAN DEFAULT TRUE,
    p_error_message TEXT DEFAULT NULL
)
RETURNS VOID AS $$
BEGIN
    INSERT INTO public.admin_audit_log (
        admin_user_id, action, resource_type, resource_id,
        old_values, new_values, ip_address, user_agent,
        success, error_message
    ) VALUES (
        p_admin_user_id, p_action, p_resource_type, p_resource_id,
        p_old_values, p_new_values,
        inet_client_addr(),
        current_setting('request.user_agent', TRUE),
        p_success, p_error_message
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Enable RLS
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;

-- RLS Policies for admin_users
CREATE POLICY "Admins can view active admin users"
    ON public.admin_users FOR SELECT
    USING (auth.uid() IN (SELECT user_id FROM public.admin_users WHERE is_active = TRUE));

CREATE POLICY "Superadmins can manage admin users"
    ON public.admin_users FOR ALL
    USING (
        auth.uid() IN (
            SELECT user_id FROM public.admin_users 
            WHERE role = 'superadmin' AND is_active = TRUE
        )
    )
    WITH CHECK (
        auth.uid() IN (
            SELECT user_id FROM public.admin_users 
            WHERE role = 'superadmin' AND is_active = TRUE
        )
    );

-- RLS Policies for admin_audit_log
CREATE POLICY "Admins can view audit logs"
    ON public.admin_audit_log FOR SELECT
    USING (auth.uid() IN (SELECT user_id FROM public.admin_users WHERE is_active = TRUE));

CREATE POLICY "System can insert audit logs"
    ON public.admin_audit_log FOR INSERT
    WITH CHECK (auth.role() = 'service_role');

-- Indexes
CREATE INDEX IF NOT EXISTS idx_admin_users_user_id ON public.admin_users(user_id);
CREATE INDEX IF NOT EXISTS idx_admin_users_role ON public.admin_users(role);
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_admin ON public.admin_audit_log(admin_user_id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_resource ON public.admin_audit_log(resource_type, resource_id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_created ON public.admin_audit_log(created_at DESC);

-- Updated_at trigger
CREATE TRIGGER update_admin_users_updated_at
    BEFORE UPDATE ON public.admin_users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Grant permissions
GRANT SELECT, INSERT, UPDATE ON public.admin_users TO authenticated;
GRANT SELECT, INSERT ON public.admin_audit_log TO authenticated;
GRANT EXECUTE ON FUNCTION check_admin_permission(UUID, TEXT, TEXT) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.log_admin_action(UUID, TEXT, TEXT, TEXT, JSONB, JSONB, BOOLEAN, TEXT) FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.log_admin_action(UUID, TEXT, TEXT, TEXT, JSONB, JSONB, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_admin_action(UUID, TEXT, TEXT, TEXT, JSONB, JSONB, BOOLEAN, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION get_default_permissions(admin_role) TO authenticated;
