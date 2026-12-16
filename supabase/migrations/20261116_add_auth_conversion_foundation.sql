-- Auth conversion foundation: durable guest work, generation outcomes and idempotent server events.
-- Apply only after the normal production database backup. This file is not applied by the app.

-- CREATE FIRST: earlier iterations altered guest_workspaces before it existed.
CREATE TABLE IF NOT EXISTS public.guest_workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  journey_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  strategy_name TEXT,
  strategy_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  session_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  app_version TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT guest_workspaces_user_operation_unique UNIQUE (user_id, operation_id),
  CONSTRAINT guest_workspaces_strategy_object CHECK (jsonb_typeof(strategy_payload) = 'object'),
  CONSTRAINT guest_workspaces_session_object CHECK (jsonb_typeof(session_payload) = 'object')
);

-- Safe reruns/upgrades from the obsolete (user_id,journey_id) schema.
ALTER TABLE public.guest_workspaces ADD COLUMN IF NOT EXISTS operation_id TEXT;
UPDATE public.guest_workspaces
  SET operation_id = journey_id || ':' || session_id || ':save'
  WHERE operation_id IS NULL;
ALTER TABLE public.guest_workspaces ALTER COLUMN operation_id SET NOT NULL;
ALTER TABLE public.guest_workspaces
  DROP CONSTRAINT IF EXISTS guest_workspaces_user_journey_unique;
ALTER TABLE public.guest_workspaces
  DROP CONSTRAINT IF EXISTS guest_workspaces_user_id_journey_id_key;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.guest_workspaces'::regclass
      AND conname = 'guest_workspaces_user_operation_unique'
  ) THEN
    ALTER TABLE public.guest_workspaces
      ADD CONSTRAINT guest_workspaces_user_operation_unique UNIQUE (user_id, operation_id);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS guest_workspaces_user_updated_idx
  ON public.guest_workspaces (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.auth_funnel_events (
  id TEXT PRIMARY KEY,
  event_name TEXT NOT NULL CHECK (
    event_name IN (
      'guest_journey_started', 'guest_prompt_succeeded', 'guest_backtest_succeeded',
      'signup_cta_clicked', 'auth_method_selected', 'signup_attempted',
      'signup_response_received', 'email_verification_required',
      'auth_callback_succeeded', 'auth_callback_failed',
      'registered_account_confirmed', 'guest_strategy_linked', 'auth_provision_failed'
    )
  ),
  journey_id TEXT,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  properties JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT auth_funnel_properties_object CHECK (jsonb_typeof(properties) = 'object')
);
CREATE INDEX IF NOT EXISTS auth_funnel_events_name_created_idx
  ON public.auth_funnel_events (event_name, created_at DESC);
CREATE INDEX IF NOT EXISTS auth_funnel_events_journey_idx ON public.auth_funnel_events (journey_id);
CREATE INDEX IF NOT EXISTS auth_funnel_events_user_idx ON public.auth_funnel_events (user_id);

-- A reservation is a short lease, never a charge. Only completed rows count.
-- owner_key is opaque application identity material (verified user ID or
-- SHA-256 IP+journey); raw IP addresses are not stored by this table.
CREATE TABLE IF NOT EXISTS public.generation_attempts (
  owner_key TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  guest_key TEXT,
  journey_id TEXT,
  attempt_id TEXT NOT NULL CHECK (char_length(attempt_id) BETWEEN 8 AND 128),
  prompt_hash TEXT NOT NULL,
  lease_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('reserved', 'completed', 'released')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  CONSTRAINT generation_attempts_owner_attempt_unique UNIQUE (owner_key, attempt_id),
  CONSTRAINT generation_attempts_owner_kind CHECK (
    (user_id IS NOT NULL AND guest_key IS NULL)
    OR (user_id IS NULL AND guest_key IS NOT NULL)
  ),
  CONSTRAINT generation_attempts_completed_time CHECK (
    (status = 'completed' AND completed_at IS NOT NULL)
    OR (status IN ('reserved', 'released') AND completed_at IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS generation_attempts_guest_completed_idx
  ON public.generation_attempts (guest_key, completed_at DESC)
  WHERE status = 'completed';
CREATE INDEX IF NOT EXISTS generation_attempts_user_completed_idx
  ON public.generation_attempts (user_id, completed_at DESC)
  WHERE status = 'completed';
CREATE INDEX IF NOT EXISTS generation_attempts_lease_idx
  ON public.generation_attempts (updated_at)
  WHERE status = 'reserved';

-- Serialize all completions for one owner, not just one attempt. This closes the
-- count-then-insert race between different in-flight attempts at the cap.
CREATE OR REPLACE FUNCTION public.complete_generation_attempt(
  p_owner_key TEXT,
  p_attempt_id TEXT,
  p_lease_id TEXT,
  p_completed_at TIMESTAMPTZ,
  p_quota_limit INTEGER,
  p_day_start TIMESTAMPTZ,
  p_day_end TIMESTAMPTZ,
  p_quota_lock_key TEXT DEFAULT NULL
) RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  target public.generation_attempts%ROWTYPE;
  daily_count INTEGER;
  minute_count INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(COALESCE(p_quota_lock_key, p_owner_key)));

  SELECT * INTO target
    FROM public.generation_attempts
    WHERE owner_key = p_owner_key AND attempt_id = p_attempt_id
    FOR UPDATE;

  IF NOT FOUND OR target.status <> 'reserved' OR target.lease_id IS DISTINCT FROM p_lease_id THEN
    RETURN 'conflict';
  END IF;

  IF target.user_id IS NULL THEN
    SELECT count(*) INTO daily_count
      FROM public.generation_attempts
      WHERE guest_key = target.guest_key AND status = 'completed'
        AND (owner_key <> target.owner_key OR attempt_id <> target.attempt_id);
  ELSE
    SELECT count(*) INTO daily_count
      FROM public.generation_attempts
      WHERE user_id = target.user_id AND status = 'completed'
        AND completed_at >= p_day_start AND completed_at < p_day_end;
    SELECT count(*) INTO minute_count
      FROM public.generation_attempts
      WHERE user_id = target.user_id AND status = 'completed'
        AND completed_at > p_completed_at - interval '1 minute'
        AND completed_at <= p_completed_at;
  END IF;

  IF daily_count >= p_quota_limit OR (target.user_id IS NOT NULL AND minute_count >= 5) THEN
    UPDATE public.generation_attempts
      SET status = 'released', lease_id = NULL, updated_at = p_completed_at,
          completed_at = NULL
      WHERE owner_key = p_owner_key AND attempt_id = p_attempt_id
        AND status = 'reserved' AND lease_id = p_lease_id;
    RETURN 'limit';
  END IF;

  UPDATE public.generation_attempts
    SET status = 'completed', lease_id = NULL, updated_at = p_completed_at,
        completed_at = p_completed_at
    WHERE owner_key = p_owner_key AND attempt_id = p_attempt_id
      AND status = 'reserved' AND lease_id = p_lease_id;
  RETURN 'completed';
END;
$$;
REVOKE ALL ON FUNCTION public.complete_generation_attempt(TEXT,TEXT,TEXT,TIMESTAMPTZ,INTEGER,TIMESTAMPTZ,TIMESTAMPTZ,TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_generation_attempt(TEXT,TEXT,TEXT,TIMESTAMPTZ,INTEGER,TIMESTAMPTZ,TIMESTAMPTZ,TEXT)
  TO service_role;

-- The inserted unsent row is an exclusive sender claim. Provider failures delete
-- only sent_at IS NULL claims; successful sends update sent_at before retries stop.
CREATE TABLE IF NOT EXISTS public.auth_welcome_deliveries (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  sent_at TIMESTAMPTZ,
  message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_welcome_deliveries_unsent_idx
  ON public.auth_welcome_deliveries (created_at)
  WHERE sent_at IS NULL;

ALTER TABLE public.guest_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_funnel_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generation_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_welcome_deliveries ENABLE ROW LEVEL SECURITY;

-- Verified, one-time signup consent receipts. No raw email, password, token, or IP.
CREATE TABLE IF NOT EXISTS public.signup_consent_receipts (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  nonce TEXT NOT NULL,
  consented_at TIMESTAMPTZ NOT NULL,
  age_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
  terms_accepted BOOLEAN NOT NULL DEFAULT TRUE,
  terms_version TEXT NOT NULL,
  provider TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, nonce),
  UNIQUE (nonce)
);
ALTER TABLE public.signup_consent_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.signup_consent_receipts FROM anon, authenticated;
GRANT ALL ON TABLE public.signup_consent_receipts TO service_role;

-- Owners can verify/read their persisted work. Account linking itself is done by
-- the service role after a verified getUser() call in the application server.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
    AND tablename = 'guest_workspaces' AND policyname = 'guest_workspaces_owner_select') THEN
    CREATE POLICY guest_workspaces_owner_select ON public.guest_workspaces FOR SELECT
      TO authenticated USING ((SELECT auth.uid()) = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
    AND tablename = 'guest_workspaces' AND policyname = 'guest_workspaces_owner_insert') THEN
    CREATE POLICY guest_workspaces_owner_insert ON public.guest_workspaces FOR INSERT
      TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
    AND tablename = 'guest_workspaces' AND policyname = 'guest_workspaces_owner_update') THEN
    CREATE POLICY guest_workspaces_owner_update ON public.guest_workspaces FOR UPDATE
      TO authenticated USING ((SELECT auth.uid()) = user_id)
      WITH CHECK ((SELECT auth.uid()) = user_id);
  END IF;
END
$$;

REVOKE ALL ON TABLE public.guest_workspaces FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.guest_workspaces TO authenticated;
GRANT ALL ON TABLE public.guest_workspaces TO service_role;

-- No anon/authenticated table grants or policies: telemetry, quotas and welcome
-- receipts are service-role only and never become public analytics/PII APIs.
REVOKE ALL ON TABLE public.auth_funnel_events FROM anon, authenticated;
REVOKE ALL ON TABLE public.generation_attempts FROM anon, authenticated;
REVOKE ALL ON TABLE public.auth_welcome_deliveries FROM anon, authenticated;
GRANT ALL ON TABLE public.auth_funnel_events TO service_role;
GRANT ALL ON TABLE public.generation_attempts TO service_role;
GRANT ALL ON TABLE public.auth_welcome_deliveries TO service_role;

COMMENT ON TABLE public.guest_workspaces IS
  'Owner-only exact guest strategy/session snapshots linked after verified authentication.';
COMMENT ON TABLE public.auth_funnel_events IS
  'Service-only, id-deduplicated conversion events. No email, credentials, cookies or raw session IDs.';
COMMENT ON TABLE public.generation_attempts IS
  'Service-only generation leases/outcomes. Only completed rows consume quota; released and reserved rows do not.';
COMMENT ON TABLE public.auth_welcome_deliveries IS
  'Service-only exclusive welcome sender claims and sent_at delivery receipts. Unsent claims are retryable.';
