-- Schema required by the audit remediation. Safe to apply repeatedly.
ALTER TABLE public.active_bots
  ADD COLUMN IF NOT EXISTS hibernates_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS gcp_dispatched BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS runner_backed BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.active_bots DROP CONSTRAINT IF EXISTS active_bots_status_check;
ALTER TABLE public.active_bots ADD CONSTRAINT active_bots_status_check CHECK (
  status IN (
    'ACTIVE', 'RUNNING', 'PAUSED', 'STOPPED', 'QUEUED', 'INITIALIZING',
    'PENDING', 'FAILED', 'ERROR', 'COMPLETED', 'HIBERNATED', 'HALTED'
  )
);

CREATE TABLE IF NOT EXISTS public.shared_strategies (
  slug TEXT PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  strategy_name TEXT NOT NULL,
  asset TEXT,
  timeframe TEXT,
  metrics JSONB NOT NULL,
  rules JSONB NOT NULL,
  equity_curve JSONB NOT NULL DEFAULT '[]'::jsonb,
  audit_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS shared_strategies_owner_idx ON public.shared_strategies(owner_id);
ALTER TABLE public.shared_strategies ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'shared_strategies' AND policyname = 'Public can read shared strategies'
  ) THEN
    CREATE POLICY "Public can read shared strategies" ON public.shared_strategies
      FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'shared_strategies' AND policyname = 'Owners can insert shared strategies'
  ) THEN
    CREATE POLICY "Owners can insert shared strategies" ON public.shared_strategies
      FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'shared_strategies' AND policyname = 'Owners can delete shared strategies'
  ) THEN
    CREATE POLICY "Owners can delete shared strategies" ON public.shared_strategies
      FOR DELETE TO authenticated USING (auth.uid() = owner_id);
  END IF;
END $$;

-- Credential remediation: retain complete envelope/KMS metadata in the fallback
-- table. Primary broker_accounts also receives optional metadata columns; legacy
-- encrypted rows without them were created by the local KMS implementation.
ALTER TABLE public.broker_credentials
  ADD COLUMN IF NOT EXISTS encrypted_data_key TEXT,
  ADD COLUMN IF NOT EXISTS kms_provider TEXT,
  ADD COLUMN IF NOT EXISTS kms_key_id TEXT;

ALTER TABLE public.broker_credentials
  ADD COLUMN IF NOT EXISTS kms_provider TEXT,
  ADD COLUMN IF NOT EXISTS kms_key_id TEXT;

-- Confirmed upserts require a stable conflict target. This affects only the
-- credential fallback and does not migrate or copy any plaintext token.
DO $$
BEGIN
  IF to_regclass('public.user_broker_keys') IS NOT NULL THEN
    CREATE UNIQUE INDEX IF NOT EXISTS user_broker_keys_user_id_uidx
      ON public.user_broker_keys (user_id);
  END IF;
END $$;

-- Shared runner state: all uvicorn workers and Next.js read the same owner-scoped
-- active_bots rows. Runtime-only position/PnL/trade metadata stays out of the
-- stable table contract in this JSONB envelope. No deployments table is required.
ALTER TABLE public.active_bots
  ADD COLUMN IF NOT EXISTS runner_state JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS state_revision BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lease_owner TEXT,
  ADD COLUMN IF NOT EXISTS lease_token TEXT,
  ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ;

COMMENT ON COLUMN public.active_bots.runner_state IS
  'Owner-bound backtest-runner paper state (position, PnL, trades, evaluation metadata); service-role access only.';

CREATE TABLE IF NOT EXISTS public.backtest_tasks (
  task_id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  result JSONB,
  expires_at BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS backtest_tasks_owner_idx ON public.backtest_tasks(user_id, expires_at);
ALTER TABLE public.backtest_tasks ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'backtest_tasks' AND policyname = 'Owners can read own backtest tasks'
  ) THEN
    CREATE POLICY "Owners can read own backtest tasks" ON public.backtest_tasks FOR SELECT TO authenticated USING (auth.uid() = user_id);
  END IF;
END $$;
