-- Migration: add_rate_limit_tracker.sql
-- Rate limiting tracker table

CREATE TABLE IF NOT EXISTS public.rate_limit_tracker (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key TEXT NOT NULL UNIQUE,
    count INTEGER NOT NULL DEFAULT 0,
    window_start TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    tier TEXT NOT NULL,
    blocked_until TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_tracker_key ON public.rate_limit_tracker(key);
CREATE INDEX IF NOT EXISTS idx_rate_limit_tracker_blocked ON public.rate_limit_tracker(blocked_until) WHERE blocked_until IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_rate_limit_tracker_window ON public.rate_limit_tracker(window_start);

ALTER TABLE public.rate_limit_tracker ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role can manage rate limits"
    ON public.rate_limit_tracker FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');

-- Cleanup function for old rate limit entries
CREATE OR REPLACE FUNCTION cleanup_expired_rate_limits()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM public.rate_limit_tracker
    WHERE window_start < now() - INTERVAL '1 hour'
    RETURNING 1 INTO deleted_count;

    RETURN COALESCE(deleted_count, 0);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION cleanup_expired_rate_limits() TO service_role;