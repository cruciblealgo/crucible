-- ============================================================================
-- Crucible Execution & Portfolio Staging Migration Bundle
-- Date: 19 November 2026
-- Description: Idempotent consolidated schema for strategy revisions, execution
--              tasks, US paper orders/rebalancing, and India read-only portfolio.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Base Backtest Tasks Table & Active Bots Columns
-- ----------------------------------------------------------------------------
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

DO $$
BEGIN
  IF to_regclass('public.active_bots') IS NOT NULL THEN
    ALTER TABLE public.active_bots
      ADD COLUMN IF NOT EXISTS runner_state JSONB NOT NULL DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS state_revision BIGINT NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS lease_owner TEXT,
      ADD COLUMN IF NOT EXISTS lease_token TEXT,
      ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Canonical Strategy Revisions (Immutable, Owner-Bound)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 3. Backtest Tasks Control Plane Upgrades
-- ----------------------------------------------------------------------------
ALTER TABLE public.backtest_tasks
  ADD COLUMN IF NOT EXISTS strategy_id UUID,
  ADD COLUMN IF NOT EXISTS strategy_revision INTEGER,
  ADD COLUMN IF NOT EXISTS data_snapshot_hash TEXT,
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

-- ----------------------------------------------------------------------------
-- 4. US Execution Orders Table (Base + Intent Identity)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.us_execution_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  portfolio_id text,
  strategy_id text,
  alpaca_order_id text,
  client_order_id text,
  symbol text,
  side text NOT NULL CHECK (side IN ('BUY', 'SELL', 'buy', 'sell')),
  status text NOT NULL,
  requested_notional numeric,
  submitted_qty numeric,
  is_paper boolean NOT NULL DEFAULT true,
  error_message text,
  raw_response jsonb,
  strategy_revision integer,
  ir_hash text,
  broker_account_id text,
  filled_qty numeric,
  filled_avg_price numeric,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS us_execution_orders_user_created_idx
  ON public.us_execution_orders (user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS us_execution_orders_owner_client_id_unique
  ON public.us_execution_orders (user_id, client_order_id)
  WHERE client_order_id IS NOT NULL;

ALTER TABLE public.us_execution_orders ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'us_execution_orders' AND policyname = 'Users read own US execution orders'
  ) THEN
    CREATE POLICY "Users read own US execution orders"
      ON public.us_execution_orders FOR SELECT TO authenticated
      USING (user_id = auth.uid());
  END IF;
END $$;

REVOKE ALL ON public.us_execution_orders FROM anon, authenticated;
GRANT SELECT ON public.us_execution_orders TO authenticated;
GRANT ALL ON public.us_execution_orders TO service_role;

-- ----------------------------------------------------------------------------
-- 5. US Paper Rebalance Batches & Legs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.us_paper_rebalance_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  broker_account_id text NOT NULL,
  environment text NOT NULL CHECK (environment = 'PAPER'),
  plan_id text NOT NULL,
  plan_hash text NOT NULL CHECK (plan_hash ~ '^sha256:[a-f0-9]{64}$'),
  portfolio_contract_hash text NOT NULL CHECK (portfolio_contract_hash ~ '^sha256:[a-f0-9]{64}$'),
  strategy_id text NOT NULL,
  strategy_revision integer NOT NULL CHECK (strategy_revision > 0),
  strategy_ir_hash text NOT NULL CHECK (strategy_ir_hash ~ '^sha256:[a-f0-9]{64}$'),
  execution_stage text NOT NULL CHECK (execution_stage IN ('SELLS_ONLY_THEN_REPREVIEW', 'CASH_FUNDED_BUYS')),
  status text NOT NULL CHECK (status IN ('AWAITING_APPROVAL', 'APPROVED', 'RESERVING', 'SUBMITTING', 'RECONCILIATION_REQUIRED', 'PARTIAL', 'COMPLETED', 'FAILED', 'CANCELLED')),
  state_version bigint NOT NULL DEFAULT 0 CHECK (state_version >= 0),
  approval_expires_at timestamptz NOT NULL,
  approved_at timestamptz,
  plan jsonb NOT NULL,
  approval_evidence jsonb,
  reconciliation_evidence jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, plan_id),
  UNIQUE (user_id, broker_account_id, plan_hash)
);

CREATE TABLE IF NOT EXISTS public.us_paper_rebalance_legs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.us_paper_rebalance_batches(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  execution_order_id uuid REFERENCES public.us_execution_orders(id),
  client_order_id text NOT NULL,
  symbol text NOT NULL,
  side text NOT NULL CHECK (side IN ('buy', 'sell')),
  quantity integer NOT NULL CHECK (quantity > 0),
  status text NOT NULL CHECK (status IN ('RESERVED', 'SUBMITTING', 'ACCEPTED', 'PARTIAL', 'FILLED', 'REJECTED', 'CANCELLED', 'RECONCILIATION_REQUIRED')),
  broker_order_id text,
  evidence jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (batch_id, client_order_id),
  UNIQUE (user_id, client_order_id)
);

CREATE INDEX IF NOT EXISTS us_paper_rebalance_batches_owner_status_idx 
  ON public.us_paper_rebalance_batches (user_id, broker_account_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS us_paper_rebalance_legs_batch_idx 
  ON public.us_paper_rebalance_legs (batch_id, status);

ALTER TABLE public.us_paper_rebalance_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.us_paper_rebalance_legs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.us_paper_rebalance_batches FROM anon, authenticated;
REVOKE ALL ON public.us_paper_rebalance_legs FROM anon, authenticated;
GRANT SELECT ON public.us_paper_rebalance_batches TO authenticated;
GRANT SELECT ON public.us_paper_rebalance_legs TO authenticated;
GRANT ALL ON public.us_paper_rebalance_batches TO service_role;
GRANT ALL ON public.us_paper_rebalance_legs TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'us_paper_rebalance_batches' AND policyname = 'Users read own PAPER rebalance batches'
  ) THEN
    CREATE POLICY "Users read own PAPER rebalance batches" ON public.us_paper_rebalance_batches
      FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'us_paper_rebalance_legs' AND policyname = 'Users read own PAPER rebalance legs'
  ) THEN
    CREATE POLICY "Users read own PAPER rebalance legs" ON public.us_paper_rebalance_legs
      FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 6. US Paper Rebalance Transactional Functions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.us_paper_rebalance_create_preview(
  p_user_id uuid, p_now timestamptz, p_expires_at timestamptz, p_plan jsonb, p_plan_hash text,
  p_contract_hash text, p_contract jsonb, p_legs jsonb
) RETURNS public.us_paper_rebalance_batches
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_batch public.us_paper_rebalance_batches; v_leg jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND auth.uid() IS DISTINCT FROM p_user_id THEN RAISE EXCEPTION 'OWNER_MISMATCH'; END IF;
  IF p_expires_at <= p_now OR p_plan_hash !~ '^sha256:[a-f0-9]{64}$' THEN RAISE EXCEPTION 'PLAN_IDENTITY_INVALID'; END IF;
  IF p_plan->>'plan_hash' <> p_plan_hash OR p_plan->>'user_id' <> p_user_id::text OR (p_plan->'approval'->>'expires_at')::timestamptz IS DISTINCT FROM p_expires_at THEN RAISE EXCEPTION 'PLAN_IDENTITY_MISMATCH'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || (p_plan->'account_snapshot'->>'account_id'), 0));
  SELECT * INTO v_batch FROM public.us_paper_rebalance_batches WHERE user_id = p_user_id AND plan_id = p_plan->>'plan_id' FOR UPDATE;
  IF FOUND THEN
    IF v_batch.plan_hash <> p_plan_hash OR v_batch.plan <> p_plan THEN RAISE EXCEPTION 'PLAN_IDENTITY_CONFLICT'; END IF;
    RETURN v_batch;
  END IF;
  IF p_plan->>'execution_stage' <> 'SELLS_ONLY_THEN_REPREVIEW' AND EXISTS (
    SELECT 1 FROM public.us_paper_rebalance_batches
    WHERE user_id = p_user_id AND broker_account_id = p_plan->'account_snapshot'->>'account_id'
      AND status IN ('APPROVED', 'RESERVING', 'SUBMITTING', 'RECONCILIATION_REQUIRED', 'PARTIAL')
  ) THEN RAISE EXCEPTION 'ACCOUNT_PLAN_FENCE'; END IF;
  INSERT INTO public.us_paper_rebalance_batches (
    user_id, broker_account_id, environment, plan_id, plan_hash, portfolio_contract_hash,
    strategy_id, strategy_revision, strategy_ir_hash, execution_stage, status,
    approval_expires_at, plan
  ) VALUES (
    p_user_id, p_plan->'account_snapshot'->>'account_id', 'PAPER', p_plan->>'plan_id', p_plan_hash,
    p_contract_hash, p_contract->>'strategy_id', (p_contract->>'strategy_revision')::integer,
    p_contract->>'strategy_ir_hash', p_plan->>'execution_stage', 'AWAITING_APPROVAL', p_expires_at, p_plan
  ) RETURNING * INTO v_batch;
  FOR v_leg IN SELECT * FROM jsonb_array_elements(p_legs) LOOP
    INSERT INTO public.us_paper_rebalance_legs (
      batch_id, user_id, client_order_id, symbol, side, quantity, status, evidence
    ) VALUES (
      v_batch.id, p_user_id, v_leg->>'client_order_id', v_leg->>'symbol', v_leg->>'side',
      (v_leg->>'quantity')::integer, 'RESERVED', v_leg
    );
  END LOOP;
  RETURN v_batch;
END;
$$;

CREATE OR REPLACE FUNCTION public.us_paper_rebalance_approve(
  p_user_id uuid, p_plan_id text, p_plan_hash text, p_expected_version bigint, p_now timestamptz DEFAULT now()
) RETURNS public.us_paper_rebalance_batches
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_batch public.us_paper_rebalance_batches;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND auth.uid() IS DISTINCT FROM p_user_id THEN RAISE EXCEPTION 'OWNER_MISMATCH'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_plan_id, 0));
  SELECT * INTO v_batch FROM public.us_paper_rebalance_batches WHERE user_id = p_user_id AND plan_id = p_plan_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PLAN_NOT_FOUND'; END IF;
  IF v_batch.plan_hash <> p_plan_hash OR v_batch.state_version <> p_expected_version THEN RAISE EXCEPTION 'STALE_PLAN'; END IF;
  IF v_batch.approval_expires_at <= p_now THEN RAISE EXCEPTION 'PLAN_EXPIRED'; END IF;
  IF v_batch.status = 'AWAITING_APPROVAL' AND EXISTS (
    SELECT 1 FROM public.us_paper_rebalance_batches other
    WHERE other.user_id = p_user_id AND other.broker_account_id = v_batch.broker_account_id
      AND other.id <> v_batch.id AND other.status IN ('APPROVED', 'RESERVING', 'SUBMITTING', 'RECONCILIATION_REQUIRED', 'PARTIAL')
  ) THEN RAISE EXCEPTION 'ACCOUNT_PLAN_FENCE'; END IF;
  UPDATE public.us_paper_rebalance_batches
  SET status = 'APPROVED', approved_at = p_now, state_version = state_version + 1, updated_at = p_now
  WHERE id = v_batch.id
  RETURNING * INTO v_batch;
  RETURN v_batch;
END;
$$;

CREATE OR REPLACE FUNCTION public.us_paper_rebalance_reserve(
  p_user_id uuid, p_plan_id text, p_plan_hash text, p_expected_version bigint, p_now timestamptz DEFAULT now()
) RETURNS public.us_paper_rebalance_batches
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_batch public.us_paper_rebalance_batches; v_leg record; v_order_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND auth.uid() IS DISTINCT FROM p_user_id THEN RAISE EXCEPTION 'OWNER_MISMATCH'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_plan_id, 0));
  SELECT * INTO v_batch FROM public.us_paper_rebalance_batches WHERE user_id = p_user_id AND plan_id = p_plan_id FOR UPDATE;
  IF NOT FOUND OR v_batch.plan_hash <> p_plan_hash OR v_batch.state_version <> p_expected_version THEN RAISE EXCEPTION 'STALE_PLAN'; END IF;
  IF v_batch.status = 'SUBMITTING' THEN RETURN v_batch; END IF;
  IF v_batch.status = 'RESERVING' THEN RAISE EXCEPTION 'RESERVATION_RECOVERY_REQUIRED'; END IF;
  IF v_batch.status <> 'APPROVED' OR v_batch.approved_at IS NULL OR v_batch.approval_expires_at <= p_now THEN RAISE EXCEPTION 'APPROVAL_REQUIRED_OR_EXPIRED'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.us_paper_rebalance_batches other
    WHERE other.user_id = p_user_id AND other.broker_account_id = v_batch.broker_account_id
      AND other.id <> v_batch.id AND other.status IN ('APPROVED', 'RESERVING', 'SUBMITTING', 'RECONCILIATION_REQUIRED', 'PARTIAL')
  ) THEN RAISE EXCEPTION 'ACCOUNT_PLAN_FENCE'; END IF;
  UPDATE public.us_paper_rebalance_batches SET status = 'RESERVING', state_version = state_version + 1, updated_at = p_now WHERE id = v_batch.id;
  FOR v_leg IN SELECT * FROM public.us_paper_rebalance_legs WHERE batch_id = v_batch.id AND status = 'RESERVED' ORDER BY symbol LOOP
    INSERT INTO public.us_execution_orders (
      user_id, client_order_id, strategy_id, strategy_revision, ir_hash, symbol, side,
      submitted_qty, is_paper, broker_account_id, status, raw_response
    ) VALUES (
      p_user_id, v_leg.client_order_id, v_batch.strategy_id, v_batch.strategy_revision,
      v_batch.strategy_ir_hash, v_leg.symbol, v_leg.side, v_leg.quantity, true,
      v_batch.broker_account_id, 'SUBMITTING',
      jsonb_build_object('rebalance_batch_id', v_batch.id, 'plan_hash', p_plan_hash, 'rebalance_leg_id', v_leg.id)
    ) ON CONFLICT DO NOTHING RETURNING id INTO v_order_id;
    IF v_order_id IS NULL THEN RAISE EXCEPTION 'ORDER_INTENT_CONFLICT'; END IF;
    UPDATE public.us_paper_rebalance_legs SET execution_order_id = v_order_id, status = 'SUBMITTING', updated_at = p_now WHERE id = v_leg.id;
  END LOOP;
  UPDATE public.us_paper_rebalance_batches SET status = 'SUBMITTING', state_version = state_version + 1, updated_at = p_now WHERE id = v_batch.id RETURNING * INTO v_batch;
  RETURN v_batch;
END;
$$;

REVOKE ALL ON FUNCTION public.us_paper_rebalance_create_preview(uuid, timestamptz, timestamptz, jsonb, text, text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.us_paper_rebalance_create_preview(uuid, timestamptz, timestamptz, jsonb, text, text, jsonb, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.us_paper_rebalance_approve(uuid, text, text, bigint, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.us_paper_rebalance_reserve(uuid, text, text, bigint, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.us_paper_rebalance_approve(uuid, text, text, bigint, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.us_paper_rebalance_reserve(uuid, text, text, bigint, timestamptz) TO service_role;

-- ----------------------------------------------------------------------------
-- 7. India Read-Only Portfolio Evidence
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.india_portfolio_broker_links (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  broker_account_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, broker_account_id),
  UNIQUE (broker_account_id)
);

CREATE TABLE IF NOT EXISTS public.india_portfolio_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  broker_account_id text NOT NULL,
  evidence_hash text NOT NULL CHECK (evidence_hash ~ '^sha256:[a-f0-9]{64}$'),
  received_at timestamptz NOT NULL,
  normalized jsonb NOT NULL CHECK (jsonb_typeof(normalized) = 'object'),
  raw_evidence jsonb NOT NULL CHECK (jsonb_typeof(raw_evidence) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, broker_account_id, evidence_hash)
);

CREATE INDEX IF NOT EXISTS india_portfolio_snapshots_owner_time_idx
  ON public.india_portfolio_snapshots (user_id, broker_account_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.india_portfolio_snapshots_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'India portfolio evidence is immutable';
END;
$$;

DROP TRIGGER IF EXISTS india_portfolio_snapshots_immutable ON public.india_portfolio_snapshots;
CREATE TRIGGER india_portfolio_snapshots_immutable
BEFORE UPDATE OR DELETE ON public.india_portfolio_snapshots
FOR EACH ROW EXECUTE FUNCTION public.india_portfolio_snapshots_immutable();

CREATE OR REPLACE FUNCTION public.india_portfolio_snapshot_commit(
  p_user_id uuid, p_broker_account_id text, p_evidence_hash text,
  p_received_at timestamptz, p_normalized jsonb, p_raw_evidence jsonb
) RETURNS public.india_portfolio_snapshots
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result public.india_portfolio_snapshots;
BEGIN
  INSERT INTO public.india_portfolio_broker_links (user_id, broker_account_id)
  VALUES (p_user_id, p_broker_account_id)
  ON CONFLICT (user_id, broker_account_id) DO NOTHING;

  IF NOT EXISTS (
    SELECT 1 FROM public.india_portfolio_broker_links
    WHERE user_id = p_user_id AND broker_account_id = p_broker_account_id
  ) THEN
    RAISE EXCEPTION 'BROKER_ACCOUNT_BOUND_TO_ANOTHER_TENANT';
  END IF;

  INSERT INTO public.india_portfolio_snapshots (
    user_id, broker_account_id, evidence_hash, received_at, normalized, raw_evidence
  ) VALUES (
    p_user_id, p_broker_account_id, p_evidence_hash, p_received_at, p_normalized, p_raw_evidence
  )
  ON CONFLICT (user_id, broker_account_id, evidence_hash)
  DO UPDATE SET received_at = EXCLUDED.received_at
  RETURNING * INTO result;

  RETURN result;
END;
$$;

ALTER TABLE public.india_portfolio_broker_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.india_portfolio_snapshots ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.india_portfolio_broker_links FROM anon, authenticated;
REVOKE ALL ON public.india_portfolio_snapshots FROM anon, authenticated;
GRANT SELECT ON public.india_portfolio_broker_links TO authenticated;
GRANT SELECT ON public.india_portfolio_snapshots TO authenticated;
GRANT ALL ON public.india_portfolio_broker_links TO service_role;
GRANT ALL ON public.india_portfolio_snapshots TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'india_portfolio_broker_links' AND policyname = 'Users read own broker links'
  ) THEN
    CREATE POLICY "Users read own broker links"
      ON public.india_portfolio_broker_links FOR SELECT TO authenticated
      USING ((select auth.uid()) = user_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'india_portfolio_snapshots' AND policyname = 'Users read own portfolio snapshots'
  ) THEN
    CREATE POLICY "Users read own portfolio snapshots"
      ON public.india_portfolio_snapshots FOR SELECT TO authenticated
      USING ((select auth.uid()) = user_id);
  END IF;
END $$;
