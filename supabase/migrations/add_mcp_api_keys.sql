-- Migration: add_mcp_api_keys.sql
-- API keys for authenticating external MCP clients against Crucible

CREATE TABLE IF NOT EXISTS public.mcp_api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    key_prefix TEXT NOT NULL,
    key_hash TEXT NOT NULL UNIQUE,
    scopes TEXT[] NOT NULL DEFAULT ARRAY['read']::TEXT[],
    last_used_at TIMESTAMP WITH TIME ZONE,
    revoked_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

ALTER TABLE public.mcp_api_keys ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own MCP API keys"
    ON public.mcp_api_keys FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own MCP API keys"
    ON public.mcp_api_keys FOR INSERT
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own MCP API keys"
    ON public.mcp_api_keys FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Service role can manage MCP API keys"
    ON public.mcp_api_keys FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_mcp_api_keys_user_id
    ON public.mcp_api_keys(user_id);

CREATE INDEX IF NOT EXISTS idx_mcp_api_keys_key_hash
    ON public.mcp_api_keys(key_hash);

CREATE INDEX IF NOT EXISTS idx_mcp_api_keys_active
    ON public.mcp_api_keys(user_id, created_at DESC)
    WHERE revoked_at IS NULL;
