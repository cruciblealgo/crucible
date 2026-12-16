-- Migration: add_auth_security_functions.sql
-- Database functions for auth security features

-- Function to increment failed login attempts atomically
CREATE OR REPLACE FUNCTION increment_failed_logins(user_identifier TEXT)
RETURNS VOID AS $$
DECLARE
  user_uuid UUID;
BEGIN
  -- Try to find user by email first
  SELECT id INTO user_uuid FROM auth.users WHERE email = user_identifier LIMIT 1;
  
  IF user_uuid IS NOT NULL THEN
    UPDATE public.user_security_profiles
    SET 
      failed_login_attempts = failed_login_attempts + 1,
      last_failed_login_at = now(),
      updated_at = now()
    WHERE user_id = user_uuid;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to create a new session record
CREATE OR REPLACE FUNCTION create_user_session(
  p_user_id UUID,
  p_session_id TEXT,
  p_refresh_token_hash TEXT,
  p_device_name TEXT,
  p_device_type TEXT,
  p_browser TEXT,
  p_os TEXT,
  p_ip_address INET,
  p_user_agent TEXT,
  p_expires_at TIMESTAMPTZ
)
RETURNS UUID AS $$
DECLARE
  session_id UUID;
BEGIN
  INSERT INTO public.user_sessions (
    user_id,
    session_id,
    refresh_token_hash,
    device_name,
    device_type,
    browser,
    os,
    ip_address,
    user_agent,
    is_current,
    expires_at
  ) VALUES (
    p_user_id,
    p_session_id,
    p_refresh_token_hash,
    p_device_name,
    p_device_type,
    p_browser,
    p_os,
    p_ip_address,
    p_user_agent,
    TRUE,
    p_expires_at
  )
  ON CONFLICT (user_id, session_id) DO UPDATE SET
    last_activity_at = now(),
    expires_at = p_expires_at,
    device_name = EXCLUDED.device_name,
    is_current = TRUE
  RETURNING id INTO session_id;

  -- Mark other sessions as not current
  UPDATE public.user_sessions
  SET is_current = FALSE
  WHERE user_id = p_user_id AND session_id != p_session_id;

  RETURN session_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to revoke a session
CREATE OR REPLACE FUNCTION revoke_user_session(
  p_user_id UUID,
  p_session_id UUID,
  p_reason TEXT DEFAULT 'user_revoked'
)
RETURNS BOOLEAN AS $$
DECLARE
  revoked_count INTEGER;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'OWNER_MISMATCH';
  END IF;

  UPDATE public.user_sessions
  SET 
    is_revoked = TRUE,
    revoked_at = now(),
    revoked_reason = p_reason
  WHERE user_id = p_user_id AND id = p_session_id AND is_revoked = FALSE
  RETURNING 1 INTO revoked_count;

  RETURN revoked_count > 0;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to revoke all sessions except current
CREATE OR REPLACE FUNCTION revoke_all_other_sessions(
  p_user_id UUID,
  p_current_session_id TEXT
)
RETURNS INTEGER AS $$
DECLARE
  revoked_count INTEGER;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'OWNER_MISMATCH';
  END IF;

  UPDATE public.user_sessions
  SET 
    is_revoked = TRUE,
    revoked_at = now(),
    revoked_reason = 'user_revoked_all'
  WHERE user_id = p_user_id 
    AND session_id != p_current_session_id
    AND is_revoked = FALSE
  RETURNING 1 INTO revoked_count;

  RETURN COALESCE(revoked_count, 0);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to invalidate sessions on password change
CREATE OR REPLACE FUNCTION invalidate_sessions_on_password_change(p_user_id UUID)
RETURNS INTEGER AS $$
DECLARE
  revoked_count INTEGER;
BEGIN
  UPDATE public.user_sessions
  SET 
    is_revoked = TRUE,
    revoked_at = now(),
    revoked_reason = 'password_changed'
  WHERE user_id = p_user_id AND is_revoked = FALSE
  RETURNING 1 INTO revoked_count;

  RETURN COALESCE(revoked_count, 0);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to cleanup expired sessions
CREATE OR REPLACE FUNCTION cleanup_expired_sessions()
RETURNS INTEGER AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM public.user_sessions
  WHERE expires_at < now() - INTERVAL '7 days'
  RETURNING 1 INTO deleted_count;

  RETURN COALESCE(deleted_count, 0);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.increment_failed_logins(TEXT) TO service_role;
REVOKE EXECUTE ON FUNCTION public.increment_failed_logins(TEXT) FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.increment_failed_logins(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION create_user_session(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INET, TEXT, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION revoke_user_session(UUID, UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION revoke_all_other_sessions(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION invalidate_sessions_on_password_change(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION cleanup_expired_sessions() TO service_role;