-- US broker-paper intent identity and evidence fields. Review/apply on staging only.
ALTER TABLE public.us_execution_orders
  ADD COLUMN IF NOT EXISTS strategy_revision integer,
  ADD COLUMN IF NOT EXISTS ir_hash text,
  ADD COLUMN IF NOT EXISTS broker_account_id text,
  ADD COLUMN IF NOT EXISTS filled_qty numeric,
  ADD COLUMN IF NOT EXISTS filled_avg_price numeric,
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.us_execution_orders'::regclass AND conname = 'us_execution_orders_revision_positive') THEN
    ALTER TABLE public.us_execution_orders ADD CONSTRAINT us_execution_orders_revision_positive CHECK (strategy_revision IS NULL OR strategy_revision > 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.us_execution_orders'::regclass AND conname = 'us_execution_orders_ir_hash_shape') THEN
    ALTER TABLE public.us_execution_orders ADD CONSTRAINT us_execution_orders_ir_hash_shape CHECK (ir_hash IS NULL OR ir_hash ~ '^sha256:[a-f0-9]{64}$') NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.us_execution_orders'::regclass AND conname = 'us_execution_orders_paper_quantity_positive') THEN
    ALTER TABLE public.us_execution_orders ADD CONSTRAINT us_execution_orders_paper_quantity_positive CHECK (submitted_qty IS NULL OR submitted_qty > 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.us_execution_orders'::regclass AND conname = 'us_execution_orders_filled_quantity_nonnegative') THEN
    ALTER TABLE public.us_execution_orders ADD CONSTRAINT us_execution_orders_filled_quantity_nonnegative CHECK (filled_qty IS NULL OR filled_qty >= 0) NOT VALID;
  END IF;
END $$;

-- Validate only after a staging review confirms existing rows meet these rules.
-- New writes are always checked; legacy rows remain subject to explicit review.

CREATE UNIQUE INDEX IF NOT EXISTS us_execution_orders_owner_client_id_unique
  ON public.us_execution_orders (user_id, client_order_id)
  WHERE client_order_id IS NOT NULL;

-- Existing globally unique client IDs remain valid; new intents must use a
-- collision-resistant user/strategy/revision/signal-derived client_order_id.
-- Apply only after confirming no duplicates exist in the target environment.
