-- Migration: add_broker_oauth_and_pause_reason.sql
-- Enables OAuth token expiry tracking and auto-pause status for live strategies

-- 1. Ensure deployments has pause_reason and error_message
ALTER TABLE IF EXISTS public.deployments
  ADD COLUMN IF NOT EXISTS pause_reason TEXT,
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS broker_account_id TEXT;

-- 2. Ensure active_bots has pause_reason and error_message
ALTER TABLE IF EXISTS public.active_bots
  ADD COLUMN IF NOT EXISTS pause_reason TEXT,
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS broker_account_id TEXT;

-- 3. Ensure broker_accounts supports token expiry & metadata
ALTER TABLE IF EXISTS public.broker_accounts
  ADD COLUMN IF NOT EXISTS token_expiry TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS broker_metadata JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS refresh_token TEXT,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

-- 4. Create performance indexes for expiration sweeps
CREATE INDEX IF NOT EXISTS idx_broker_accounts_user_active_expiry
  ON public.broker_accounts (user_id, is_active, token_expiry);

CREATE INDEX IF NOT EXISTS idx_deployments_status_pause_reason
  ON public.deployments (status, pause_reason);

CREATE INDEX IF NOT EXISTS idx_active_bots_status_pause_reason
  ON public.active_bots (status, pause_reason);

COMMENT ON COLUMN public.deployments.pause_reason IS 'Reason why strategy execution was paused (e.g. BROKER_RECONNECT_NEEDED, RISK_LIMIT_EXCEEDED, USER_PAUSED)';
COMMENT ON COLUMN public.active_bots.pause_reason IS 'Reason why autonomous bot execution was paused (e.g. BROKER_RECONNECT_NEEDED)';
