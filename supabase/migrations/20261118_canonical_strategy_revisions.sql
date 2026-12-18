-- Stage 3: immutable, owner-bound canonical strategy revisions.
CREATE TABLE IF NOT EXISTS public.strategy_revisions (
  strategy_id UUID NOT NULL,
  revision INTEGER NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  parent_revision INTEGER,
  canonical_ir JSONB NOT NULL,
  ir_hash TEXT NOT NULL,
  schema_version TEXT NOT NULL DEFAULT '1.0.0',
  certification_status TEXT NOT NULL DEFAULT 'DRAFT',
  certification JSONB NOT NULL DEFAULT '{}'::jsonb,
  authoring_provenance JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (strategy_id, revision),
  FOREIGN KEY (strategy_id, parent_revision)
    REFERENCES public.strategy_revisions(strategy_id, revision)
    DEFERRABLE INITIALLY IMMEDIATE,
  UNIQUE (strategy_id, ir_hash),
  CHECK (revision > 0),
  CHECK (parent_revision IS NULL OR parent_revision >= 0),
  CHECK (jsonb_typeof(canonical_ir) = 'object'),
  CHECK (jsonb_typeof(certification) = 'object'),
  CHECK (jsonb_typeof(authoring_provenance) = 'object')
);

ALTER TABLE public.strategy_revisions ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'strategy_revisions' AND policyname = 'Owners can read own strategy revisions'
  ) THEN
    CREATE POLICY "Owners can read own strategy revisions" ON public.strategy_revisions
      FOR SELECT TO authenticated USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'strategy_revisions' AND policyname = 'Owners can create own strategy revisions'
  ) THEN
    CREATE POLICY "Owners can create own strategy revisions" ON public.strategy_revisions
      FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id AND auth.uid() = created_by);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS strategy_revisions_owner_latest_idx
  ON public.strategy_revisions (user_id, strategy_id, revision DESC);

CREATE OR REPLACE FUNCTION public.prevent_strategy_revision_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Canonical strategy revisions are immutable';
END;
$$;
DROP TRIGGER IF EXISTS strategy_revisions_immutable ON public.strategy_revisions;
CREATE TRIGGER strategy_revisions_immutable
BEFORE UPDATE OR DELETE ON public.strategy_revisions
FOR EACH ROW EXECUTE FUNCTION public.prevent_strategy_revision_mutation();

ALTER TABLE public.backtest_tasks
  ADD COLUMN IF NOT EXISTS strategy_id UUID,
  ADD COLUMN IF NOT EXISTS strategy_revision INTEGER,
  ADD COLUMN IF NOT EXISTS data_snapshot_hash TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.backtest_tasks'::regclass
      AND conname = 'backtest_tasks_strategy_revision_fk'
  ) THEN
    ALTER TABLE public.backtest_tasks
      ADD CONSTRAINT backtest_tasks_strategy_revision_fk
      FOREIGN KEY (strategy_id, strategy_revision)
      REFERENCES public.strategy_revisions(strategy_id, revision);
  END IF;
END $$;

-- runner_state is the service-owned envelope. These optional columns let new
-- deployments bind to an immutable revision without changing existing rows.
ALTER TABLE public.active_bots
  ADD COLUMN IF NOT EXISTS strategy_id UUID,
  ADD COLUMN IF NOT EXISTS strategy_revision INTEGER;
