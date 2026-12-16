-- Migration: add_user_security_profile.sql
-- User security profile with 2FA, session management, and auth hardening

-- User security profiles table
CREATE TABLE IF NOT EXISTS public.user_security_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    
    -- 2FA / TOTP
    totp_secret TEXT,
    totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    totp_verified_at TIMESTAMP WITH TIME ZONE,
    backup_codes TEXT[], -- Encrypted backup codes (one-time use)
    backup_codes_used TEXT[] DEFAULT '{}',
    
    -- Security settings
    password_changed_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
    require_2fa_for_broker BOOLEAN NOT NULL DEFAULT TRUE,
    
    -- Rate limiting / brute force protection
    failed_login_attempts INTEGER NOT NULL DEFAULT 0,
    last_failed_login_at TIMESTAMP WITH TIME ZONE,
    locked_until TIMESTAMP WITH TIME ZONE,
    
    -- Login tracking
    last_login_at TIMESTAMP WITH TIME ZONE,
    last_login_ip INET,
    last_login_user_agent TEXT,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

-- Active sessions table (for device visibility and revocation)
CREATE TABLE IF NOT EXISTS public.user_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    
    -- Session identification
    session_id TEXT NOT NULL, -- Supabase session ID (or hash of it)
    refresh_token_hash TEXT NOT NULL, -- Hashed refresh token for rotation tracking
    
    -- Device info
    device_name TEXT,
    device_type TEXT, -- 'desktop', 'mobile', 'tablet', 'unknown'
    browser TEXT,
    os TEXT,
    ip_address INET,
    user_agent TEXT,
    location_city TEXT,
    location_country TEXT,
    
    -- Session state
    is_current BOOLEAN NOT NULL DEFAULT FALSE,
    is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
    revoked_at TIMESTAMP WITH TIME ZONE,
    revoked_reason TEXT, -- 'user_revoked', 'password_changed', 'security_reset', 'admin_revoked'
    
    -- Timing
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    last_activity_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    
    CONSTRAINT unique_user_session UNIQUE (user_id, session_id)
);

-- Login attempts log (for audit and rate limiting)
CREATE TABLE IF NOT EXISTS public.login_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    email TEXT,
    ip_address INET NOT NULL,
    user_agent TEXT,
    success BOOLEAN NOT NULL,
    failure_reason TEXT, -- 'invalid_credentials', 'account_locked', '2fa_required', '2fa_failed', 'rate_limited'
    totp_required BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

-- Enable RLS
ALTER TABLE public.user_security_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;

-- RLS Policies for user_security_profiles
CREATE POLICY "Users can view their own security profile"
    ON public.user_security_profiles FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can update their own security profile"
    ON public.user_security_profiles FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Service role can manage security profiles"
    ON public.user_security_profiles FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');

-- RLS Policies for user_sessions
CREATE POLICY "Users can view their own sessions"
    ON public.user_sessions FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can update their own sessions (revoke)"
    ON public.user_sessions FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Service role can manage sessions"
    ON public.user_sessions FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');

-- RLS Policies for login_attempts (read-only for users, write for service role)
CREATE POLICY "Users can view their own login attempts"
    ON public.login_attempts FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Service role can insert login attempts"
    ON public.login_attempts FOR INSERT
    WITH CHECK (auth.role() = 'service_role');

-- Indexes
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON public.user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_refresh_token_hash ON public.user_sessions(refresh_token_hash);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires_at ON public.user_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_login_attempts_user_id ON public.login_attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_login_attempts_ip_created ON public.login_attempts(ip_address, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_login_attempts_email_created ON public.login_attempts(email, created_at DESC);

-- Trigger to auto-update updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_user_security_profiles_updated_at
    BEFORE UPDATE ON public.user_security_profiles
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();