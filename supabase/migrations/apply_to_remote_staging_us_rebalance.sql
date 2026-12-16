-- ==============================================================================
-- CRUCIBLE US PRODUCTION: PAPER REBALANCE STORED PROCEDURES & ACCOUNT LOCKS
-- Run this in Supabase Dashboard -> SQL Editor (https://supabase.com/dashboard)
-- ==============================================================================

-- 1. Create Preview RPC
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

-- 2. Approve Rebalance RPC (with Cross-Plan Account Advisory Lock)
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
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || v_batch.broker_account_id, 0));
  IF v_batch.plan_hash <> p_plan_hash OR v_batch.state_version <> p_expected_version THEN RAISE EXCEPTION 'STALE_PLAN'; END IF;
  IF v_batch.approval_expires_at <= p_now THEN RAISE EXCEPTION 'PLAN_EXPIRED'; END IF;
  IF v_batch.status = 'AWAITING_APPROVAL' AND EXISTS (
    SELECT 1 FROM public.us_paper_rebalance_batches other
    WHERE other.user_id = p_user_id AND other.broker_account_id = v_batch.broker_account_id
      AND other.id <> v_batch.id AND other.status IN ('APPROVED', 'RESERVING', 'SUBMITTING', 'RECONCILIATION_REQUIRED', 'PARTIAL')
  ) THEN RAISE EXCEPTION 'ACCOUNT_PLAN_FENCE'; END IF;
  IF v_batch.status = 'AWAITING_APPROVAL' THEN
    UPDATE public.us_paper_rebalance_batches SET status = 'APPROVED', approved_at = p_now,
      approval_evidence = jsonb_build_object('approved_by', p_user_id, 'plan_hash', p_plan_hash, 'approved_at', p_now),
      state_version = state_version + 1, updated_at = p_now WHERE id = v_batch.id RETURNING * INTO v_batch;
  ELSIF v_batch.status <> 'APPROVED' THEN RAISE EXCEPTION 'PLAN_STATE_CONFLICT'; END IF;
  RETURN v_batch;
END;
$$;

-- 3. Reserve Rebalance Orders RPC (with Cross-Plan Account Advisory Lock)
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
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || v_batch.broker_account_id, 0));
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

-- 4. Permissions & Role Hardening
REVOKE ALL ON FUNCTION public.us_paper_rebalance_create_preview(uuid, timestamptz, timestamptz, jsonb, text, text, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.us_paper_rebalance_approve(uuid, text, text, bigint, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.us_paper_rebalance_reserve(uuid, text, text, bigint, timestamptz) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.us_paper_rebalance_create_preview(uuid, timestamptz, timestamptz, jsonb, text, text, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.us_paper_rebalance_approve(uuid, text, text, bigint, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.us_paper_rebalance_reserve(uuid, text, text, bigint, timestamptz) TO service_role;
