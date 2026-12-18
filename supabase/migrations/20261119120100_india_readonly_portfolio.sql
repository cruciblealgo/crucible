-- UNAPPLIED. Validate on disposable staging before enabling any Upstox sync.
-- Controlled-pilot, server-provisioned read-only tokens. Independent of legacy
-- broker_accounts schema; no order, approval or execution tables.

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
  -- The server has already verified the provisioned token's profile. The UCC is
  -- permanently bound to one Crucible owner, preventing a second tenant binding.
  INSERT INTO public.india_portfolio_broker_links (user_id, broker_account_id)
  VALUES (p_user_id, p_broker_account_id)
  ON CONFLICT (user_id, broker_account_id) DO NOTHING;
  IF NOT EXISTS (
    SELECT 1 FROM public.india_portfolio_broker_links
    WHERE user_id = p_user_id AND broker_account_id = p_broker_account_id
  ) THEN
    RAISE EXCEPTION 'This Upstox account is linked to another Crucible user';
  END IF;
  INSERT INTO public.india_portfolio_snapshots (
    user_id, broker_account_id, evidence_hash, received_at, normalized, raw_evidence
  ) VALUES (
    p_user_id, p_broker_account_id, p_evidence_hash, p_received_at, p_normalized, p_raw_evidence
  ) ON CONFLICT (user_id, broker_account_id, evidence_hash) DO NOTHING
  RETURNING * INTO result;
  IF result.id IS NULL THEN
    SELECT * INTO result FROM public.india_portfolio_snapshots
    WHERE user_id = p_user_id AND broker_account_id = p_broker_account_id AND evidence_hash = p_evidence_hash;
  END IF;
  IF result.id IS NULL OR result.normalized IS DISTINCT FROM p_normalized OR result.raw_evidence IS DISTINCT FROM p_raw_evidence THEN
    RAISE EXCEPTION 'Portfolio evidence identity conflict';
  END IF;
  RETURN result;
END;
$$;

ALTER TABLE public.india_portfolio_broker_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.india_portfolio_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.india_portfolio_broker_links FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.india_portfolio_snapshots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.india_portfolio_broker_links TO authenticated;
-- Raw broker evidence is service-role-only, including through PostgREST.
GRANT SELECT (id, user_id, broker_account_id, evidence_hash, received_at, normalized, created_at)
  ON public.india_portfolio_snapshots TO authenticated;
GRANT ALL ON public.india_portfolio_broker_links TO service_role;
GRANT SELECT, INSERT ON public.india_portfolio_snapshots TO service_role;
REVOKE ALL ON FUNCTION public.india_portfolio_snapshot_commit(uuid, text, text, timestamptz, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.india_portfolio_snapshot_commit(uuid, text, text, timestamptz, jsonb, jsonb) TO service_role;

CREATE POLICY "Users read own India broker link" ON public.india_portfolio_broker_links
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Users read own India portfolio evidence" ON public.india_portfolio_snapshots
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

-- Evidence has no ON DELETE CASCADE. Privileged retention, legal hold and
-- deletion workflows require a separate reviewed procedure.
