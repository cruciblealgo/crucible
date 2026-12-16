-- Migration: add_security_alerts.sql
-- Security alerts table for monitoring & incident response

CREATE TABLE IF NOT EXISTS public.security_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_name TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
    message TEXT NOT NULL,
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    ip_address INET,
    metadata JSONB NOT NULL DEFAULT '{}',
    acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
    acknowledged_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    acknowledged_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

-- Indexes for querying
CREATE INDEX IF NOT EXISTS idx_security_alerts_user ON public.security_alerts(user_id);
CREATE INDEX IF NOT EXISTS idx_security_alerts_severity ON public.security_alerts(severity);
CREATE INDEX IF NOT EXISTS idx_security_alerts_acknowledged ON public.security_alerts(acknowledged);
CREATE INDEX IF NOT EXISTS idx_security_alerts_created ON public.security_alerts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_alerts_rule ON public.security_alerts(rule_name);

-- Enable RLS
ALTER TABLE public.security_alerts ENABLE ROW LEVEL SECURITY;

-- Users can view alerts for their own account
CREATE POLICY "Users can view their own alerts"
    ON public.security_alerts FOR SELECT
    USING (auth.uid() = user_id);

-- Admins can view all alerts
CREATE POLICY "Admins can view all alerts"
    ON public.security_alerts FOR SELECT
    USING (auth.uid() IN (SELECT user_id FROM public.admin_users WHERE is_active = TRUE));

-- Service role can insert/manage alerts
CREATE POLICY "Service role can manage alerts"
    ON public.security_alerts FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');

-- Admins can acknowledge alerts
CREATE POLICY "Admins can acknowledge alerts"
    ON public.security_alerts FOR UPDATE
    USING (auth.uid() IN (SELECT user_id FROM public.admin_users WHERE is_active = TRUE))
    WITH CHECK (auth.uid() IN (SELECT user_id FROM public.admin_users WHERE is_active = TRUE));

-- Function to get alert statistics for dashboard
CREATE OR REPLACE FUNCTION get_alert_stats()
RETURNS JSONB AS $$
DECLARE
    v_stats JSONB;
BEGIN
    SELECT jsonb_build_object(
        'total_unacknowledged', COUNT(*) FILTER (WHERE acknowledged = FALSE),
        'critical_unacknowledged', COUNT(*) FILTER (WHERE acknowledged = FALSE AND severity = 'critical'),
        'warning_unacknowledged', COUNT(*) FILTER (WHERE acknowledged = FALSE AND severity = 'warning'),
        'info_unacknowledged', COUNT(*) FILTER (WHERE acknowledged = FALSE AND severity = 'info'),
        'last_24h_total', COUNT(*) FILTER (WHERE created_at > now() - INTERVAL '24 hours'),
        'last_24h_critical', COUNT(*) FILTER (WHERE created_at > now() - INTERVAL '24 hours' AND severity = 'critical')
    ) INTO v_stats
    FROM public.security_alerts;

    RETURN v_stats;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_alert_stats() TO authenticated, service_role;