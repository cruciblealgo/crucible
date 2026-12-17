-- Unapplied: review on disposable staging before any PAPER rebalance operation.
-- Requires the reviewed canonical order-identity migration and broker schema.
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

CREATE INDEX IF NOT EXISTS us_paper_rebalance_batches_owner_status_idx ON public.us_paper_rebalance_batches (user_id, broker_account_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS us_paper_rebalance_legs_batch_idx ON public.us_paper_rebalance_legs (batch_id, status);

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
    SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'us_paper_rebalance_batches' AND policyname = 'Users read own PAPER rebalance batches'
  ) THEN
    CREATE POLICY "Users read own PAPER rebalance batches" ON public.us_paper_rebalance_batches
      FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'us_paper_rebalance_legs' AND policyname = 'Users read own PAPER rebalance legs'
  ) THEN
    CREATE POLICY "Users read own PAPER rebalance legs" ON public.us_paper_rebalance_legs
      FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
  END IF;
END $$;

-- Approval and dispatch need transactional service functions, state_version CAS,
-- and account-scoped advisory fencing. No HTTP handler may interpret a row
-- insertion alone as approval, execution, atomicity, or completion.
