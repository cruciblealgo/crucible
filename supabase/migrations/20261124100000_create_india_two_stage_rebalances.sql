-- Migration: 20261124100000_create_india_two_stage_rebalances.sql
-- Two-Stage Settlement Rebalance State Machine for Indian Cash Equities & Demat ETFs
-- Enforces SEBI 80/20 peak margin handling:
-- Stage 1: Sell execution + CDSL/NSDL EDIS TPIN early pay-in
-- Settlement Wait: RMS funds credit sync
-- Stage 2: Buy execution using freed margin

CREATE TABLE IF NOT EXISTS public.india_two_stage_rebalances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  portfolio_id text NOT NULL,
  broker text NOT NULL CHECK (broker IN ('ZERODHA', 'DHAN', 'UPSTOX', 'ANGELONE', 'FYERS', 'KOTAK_NEO', 'SHOONYA', 'ICICI_DIRECT', 'GROWW')),
  mode text NOT NULL CHECK (mode IN ('UNIFIED', 'TWO_STAGE')),
  status text NOT NULL CHECK (status IN (
    'TRANCHE_1_PENDING',
    'TRANCHE_1_SUBMITTED',
    'SETTLEMENT_WAIT',
    'TRANCHE_2_READY',
    'TRANCHE_2_SUBMITTED',
    'COMPLETED',
    'CANCELLED',
    'EXPIRED'
  )),
  tranche1_plan jsonb NOT NULL,
  tranche1_hash text NOT NULL CHECK (tranche1_hash ~ '^sha256:[a-f0-9]{64}$'),
  tranche1_handoff_id uuid,
  tranche2_plan jsonb,
  tranche2_hash text CHECK (tranche2_hash IS NULL OR tranche2_hash ~ '^sha256:[a-f0-9]{64}$'),
  tranche2_handoff_id uuid,
  available_cash numeric(14,2) NOT NULL DEFAULT 0.00,
  gross_sell_value numeric(14,2) NOT NULL DEFAULT 0.00,
  gross_buy_value numeric(14,2) NOT NULL DEFAULT 0.00,
  projected_credit numeric(14,2) NOT NULL DEFAULT 0.00,
  settlement_wait_minutes integer NOT NULL DEFAULT 15,
  settlement_release_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_india_two_stage_user_status ON public.india_two_stage_rebalances (user_id, status);
CREATE INDEX IF NOT EXISTS idx_india_two_stage_settlement ON public.india_two_stage_rebalances (status, settlement_release_at);

ALTER TABLE public.india_two_stage_rebalances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.india_two_stage_rebalances FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.india_two_stage_rebalances FROM PUBLIC, anon;
GRANT SELECT ON public.india_two_stage_rebalances TO authenticated;
GRANT ALL ON public.india_two_stage_rebalances TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'india_two_stage_rebalances' AND policyname = 'Users view own two-stage rebalances'
  ) THEN
    CREATE POLICY "Users view own two-stage rebalances" ON public.india_two_stage_rebalances
      FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
  END IF;
END $$;
