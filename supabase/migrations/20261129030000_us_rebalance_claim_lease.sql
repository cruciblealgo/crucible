-- Atomic claim lease for the US async rebalance reconciler and engine.
--
-- Two overlapping workers (or a cron worker and a manual recovery) must
-- never submit the same Stage 2 order twice. The reconciler therefore claims
-- a batch with a short lease before it touches the broker. The claim is a
-- conditional UPDATE inside a single transaction, so the row lock serializes
-- concurrent claimants: exactly one worker wins.
--
-- A lease that is never released (worker crash) expires on its own, so a
-- stuck batch stays recoverable.
--
-- The engine (the request that reserved the batch) takes an owner claim
-- before it touches the broker. The reconciler may only take over a batch
-- that is already in flight, or a reserved batch that has been stale for
-- longer than the grace period, so it can never race a live engine.
--
-- Every leg also records the moment a submission was attempted. A leg that
-- was attempted but never received a broker order id has an unknown broker
-- outcome and must never be resubmitted automatically.

ALTER TABLE public.us_paper_rebalance_batches
  ADD COLUMN IF NOT EXISTS claim_token text;
ALTER TABLE public.us_paper_rebalance_batches
  ADD COLUMN IF NOT EXISTS claim_expires_at timestamptz;

COMMENT ON COLUMN public.us_paper_rebalance_batches.claim_token IS
  'Worker token that currently owns reconciliation of this batch.';
COMMENT ON COLUMN public.us_paper_rebalance_batches.claim_expires_at IS
  'Expiry of the current reconciliation claim. An expired claim can be taken over.';

ALTER TABLE public.us_paper_rebalance_legs
  ADD COLUMN IF NOT EXISTS submission_started_at timestamptz;

COMMENT ON COLUMN public.us_paper_rebalance_legs.submission_started_at IS
  'Set immediately before a broker submission is attempted. A leg with this timestamp and no broker_order_id has an unknown broker outcome and is never resubmitted automatically.';

-- ---------------------------------------------------------------------------
-- 1. Claim a batch for reconciliation (cron worker).
-- ---------------------------------------------------------------------------
-- A batch may be claimed when it is already in flight, or when it was
-- reserved but has been stale for longer than the grace period (a crashed
-- engine). A fresh reserved batch is never taken over.
CREATE OR REPLACE FUNCTION public.us_paper_rebalance_claim(
  p_batch_id uuid,
  p_worker text,
  p_lease_seconds integer DEFAULT 180,
  p_now timestamptz DEFAULT now()
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_claimed integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'SERVICE_ROLE_REQUIRED';
  END IF;
  IF p_worker IS NULL OR length(trim(p_worker)) = 0 THEN
    RAISE EXCEPTION 'CLAIM_WORKER_REQUIRED';
  END IF;

  UPDATE public.us_paper_rebalance_batches
     SET claim_token = p_worker,
         claim_expires_at = p_now + make_interval(secs => GREATEST(30, LEAST(COALESCE(p_lease_seconds, 180), 900))),
         updated_at = p_now
   WHERE id = p_batch_id
     AND (claim_token IS NULL OR claim_expires_at IS NULL OR claim_expires_at <= p_now)
     AND (
       status IN ('SELL_IN_FLIGHT', 'BUY_IN_FLIGHT')
       OR (status = 'SUBMITTING' AND updated_at <= p_now - make_interval(secs => 60))
     );

  GET DIAGNOSTICS v_claimed = ROW_COUNT;
  RETURN v_claimed = 1;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Claim a batch for the engine that reserved it.
-- ---------------------------------------------------------------------------
-- The owner claim has no staleness requirement: the caller has just reserved
-- the batch. It still fails when another worker holds an unexpired claim, so
-- a live engine and the cron reconciler can never work on the same batch.
CREATE OR REPLACE FUNCTION public.us_paper_rebalance_claim_owner(
  p_batch_id uuid,
  p_worker text,
  p_lease_seconds integer DEFAULT 180,
  p_now timestamptz DEFAULT now()
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_claimed integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'SERVICE_ROLE_REQUIRED';
  END IF;
  IF p_worker IS NULL OR length(trim(p_worker)) = 0 THEN
    RAISE EXCEPTION 'CLAIM_WORKER_REQUIRED';
  END IF;

  UPDATE public.us_paper_rebalance_batches
     SET claim_token = p_worker,
         claim_expires_at = p_now + make_interval(secs => GREATEST(30, LEAST(COALESCE(p_lease_seconds, 180), 900))),
         updated_at = p_now
   WHERE id = p_batch_id
     AND (claim_token IS NULL OR claim_expires_at IS NULL OR claim_expires_at <= p_now)
     AND status IN ('SUBMITTING', 'SELL_IN_FLIGHT', 'BUY_IN_FLIGHT');

  GET DIAGNOSTICS v_claimed = ROW_COUNT;
  RETURN v_claimed = 1;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Atomically mark a leg as "submission attempted".
-- ---------------------------------------------------------------------------
-- The conditional UPDATE is the duplicate-order guard: exactly one worker can
-- start a submission for a leg. A leg that was already attempted keeps its
-- marker, so a later worker reports it for reconciliation instead of
-- submitting the same order twice.
CREATE OR REPLACE FUNCTION public.us_paper_rebalance_mark_submission(
  p_leg_id uuid,
  p_batch_id uuid,
  p_now timestamptz DEFAULT now()
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_marked integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'SERVICE_ROLE_REQUIRED';
  END IF;

  UPDATE public.us_paper_rebalance_legs
     SET submission_started_at = p_now,
         updated_at = p_now
   WHERE id = p_leg_id
     AND batch_id = p_batch_id
     AND broker_order_id IS NULL
     AND submission_started_at IS NULL;

  GET DIAGNOSTICS v_marked = ROW_COUNT;
  RETURN v_marked = 1;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Release a claim. Only the owner can release it.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.us_paper_rebalance_release_claim(
  p_batch_id uuid,
  p_worker text,
  p_now timestamptz DEFAULT now()
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_released integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'SERVICE_ROLE_REQUIRED';
  END IF;

  UPDATE public.us_paper_rebalance_batches
     SET claim_token = NULL,
         claim_expires_at = NULL,
         updated_at = p_now
   WHERE id = p_batch_id
     AND claim_token = p_worker;

  GET DIAGNOSTICS v_released = ROW_COUNT;
  RETURN v_released = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.us_paper_rebalance_claim(uuid, text, integer, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.us_paper_rebalance_claim_owner(uuid, text, integer, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.us_paper_rebalance_mark_submission(uuid, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.us_paper_rebalance_release_claim(uuid, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.us_paper_rebalance_claim(uuid, text, integer, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.us_paper_rebalance_claim_owner(uuid, text, integer, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.us_paper_rebalance_mark_submission(uuid, uuid, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.us_paper_rebalance_release_claim(uuid, text, timestamptz) TO service_role;
