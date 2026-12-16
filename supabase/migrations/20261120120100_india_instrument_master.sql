-- UNAPPLIED. Versioned official Kite instrument evidence; no price fallback.
CREATE TABLE IF NOT EXISTS public.india_instrument_master_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exchange text NOT NULL CHECK (exchange IN ('NSE', 'BSE')),
  source_url text NOT NULL,
  fetched_at timestamptz NOT NULL,
  content_hash text NOT NULL CHECK (content_hash ~ '^sha256:[a-f0-9]{64}$'),
  instruments jsonb NOT NULL CHECK (jsonb_typeof(instruments) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exchange, content_hash)
);
CREATE INDEX IF NOT EXISTS india_instrument_master_exchange_time_idx
  ON public.india_instrument_master_snapshots (exchange, fetched_at DESC);
ALTER TABLE public.india_instrument_master_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.india_instrument_master_snapshots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.india_instrument_master_snapshots TO service_role;
GRANT INSERT ON public.india_instrument_master_snapshots TO service_role;
CREATE POLICY "Service role server access" ON public.india_instrument_master_snapshots
  FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE OR REPLACE FUNCTION public.india_reject_instrument_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'immutable instrument evidence: % is forbidden', TG_OP;
END;
$$;
CREATE TRIGGER india_instrument_evidence_immutable BEFORE UPDATE OR DELETE ON public.india_instrument_master_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.india_reject_instrument_mutation();
REVOKE ALL ON FUNCTION public.india_reject_instrument_mutation() FROM PUBLIC, anon, authenticated, service_role;
-- Raw source snapshots are server-only; approved normalized listings are exposed separately.
