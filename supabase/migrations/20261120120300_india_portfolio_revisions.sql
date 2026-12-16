-- APPLIED. Canonical fixed-allocation portfolio revisions, separate from scalar IR.
CREATE TABLE IF NOT EXISTS public.india_portfolio_revisions (
  strategy_id uuid NOT NULL,
  revision bigint NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  portfolio_id uuid NOT NULL,
  canonical_ir jsonb NOT NULL CHECK (jsonb_typeof(canonical_ir) = 'object'),
  ir_hash text NOT NULL CHECK (ir_hash ~ '^sha256:[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (strategy_id, revision),
  UNIQUE (user_id, ir_hash)
);
CREATE INDEX IF NOT EXISTS india_portfolio_revisions_owner_idx ON public.india_portfolio_revisions (user_id, strategy_id, revision DESC);
ALTER TABLE public.india_portfolio_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.india_portfolio_revisions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.india_portfolio_revisions TO authenticated, service_role;
GRANT INSERT ON public.india_portfolio_revisions TO service_role;
CREATE POLICY "Users read own portfolio revisions" ON public.india_portfolio_revisions
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Service role portfolio revisions" ON public.india_portfolio_revisions
  FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE OR REPLACE FUNCTION public.india_reject_portfolio_revision_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN RAISE EXCEPTION 'immutable portfolio revision'; END;
$$;
CREATE TRIGGER india_portfolio_revision_immutable BEFORE UPDATE OR DELETE ON public.india_portfolio_revisions
  FOR EACH ROW EXECUTE FUNCTION public.india_reject_portfolio_revision_mutation();
REVOKE ALL ON FUNCTION public.india_reject_portfolio_revision_mutation() FROM PUBLIC, anon, authenticated, service_role;
