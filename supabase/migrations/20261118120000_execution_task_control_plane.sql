-- Stage 2: owner-bound backtest manifests, idempotency, and execution leases.
-- Existing rows remain valid; new submissions supply these fields in application code.
ALTER TABLE public.backtest_tasks
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS engine TEXT,
  ADD COLUMN IF NOT EXISTS ir_hash TEXT,
  ADD COLUMN IF NOT EXISTS manifest JSONB,
  ADD COLUMN IF NOT EXISTS parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS data_reference JSONB,
  ADD COLUMN IF NOT EXISTS queued_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lease_owner TEXT,
  ADD COLUMN IF NOT EXISTS lease_token TEXT,
  ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS error_code TEXT,
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS cancel_requested_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS backtest_tasks_owner_idempotency_uidx
  ON public.backtest_tasks (user_id, idempotency_key);

CREATE INDEX IF NOT EXISTS backtest_tasks_active_lease_idx
  ON public.backtest_tasks (status, lease_expires_at)
  WHERE status IN ('PENDING', 'RETRY', 'STARTED');

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.backtest_tasks'::regclass
      AND conname = 'backtest_tasks_stage2_payload_check'
  ) THEN
    ALTER TABLE public.backtest_tasks
      ADD CONSTRAINT backtest_tasks_stage2_payload_check CHECK (
        jsonb_typeof(parameters) = 'object'
        AND (manifest IS NULL OR jsonb_typeof(manifest) = 'object')
        AND (data_reference IS NULL OR jsonb_typeof(data_reference) = 'object')
        AND attempt_count >= 0
      ) NOT VALID;
  END IF;
END $$;

COMMENT ON COLUMN public.backtest_tasks.manifest IS
  'Canonical IR and engine hash submitted by the authenticated owner; worker must verify before execution.';
COMMENT ON COLUMN public.backtest_tasks.data_reference IS
  'Requested provider/symbol/timeframe metadata. Not an immutable market-data snapshot until a data_snapshot_hash is supplied by the data plane.';
