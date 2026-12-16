-- APPLIED. Immutable licensed research releases and user-owned backtest evidence.
CREATE TABLE IF NOT EXISTS public.india_portfolio_research_releases (
  dataset_id uuid NOT NULL,
  release_hash text NOT NULL CHECK (release_hash ~ '^sha256:[a-f0-9]{64}$'),
  provider text NOT NULL,
  entitlement_reference text NOT NULL,
  release jsonb NOT NULL CHECK (jsonb_typeof(release) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dataset_id, release_hash)
);
CREATE INDEX IF NOT EXISTS india_portfolio_research_releases_created_idx ON public.india_portfolio_research_releases (created_at DESC);

CREATE TABLE IF NOT EXISTS public.india_portfolio_backtest_runs (
  run_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  strategy_id uuid NOT NULL,
  strategy_revision bigint NOT NULL,
  strategy_ir_hash text NOT NULL CHECK (strategy_ir_hash ~ '^sha256:[a-f0-9]{64}$'),
  dataset_id uuid NOT NULL,
  release_hash text NOT NULL CHECK (release_hash ~ '^sha256:[a-f0-9]{64}$'),
  run_manifest_hash text NOT NULL CHECK (run_manifest_hash ~ '^sha256:[a-f0-9]{64}$'),
  result_hash text NOT NULL CHECK (result_hash ~ '^sha256:[a-f0-9]{64}$'),
  result jsonb NOT NULL CHECK (jsonb_typeof(result) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, run_manifest_hash),
  FOREIGN KEY (dataset_id, release_hash) REFERENCES public.india_portfolio_research_releases(dataset_id, release_hash)
);
CREATE INDEX IF NOT EXISTS india_portfolio_backtest_runs_owner_time_idx ON public.india_portfolio_backtest_runs (user_id, created_at DESC);

ALTER TABLE public.india_portfolio_research_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.india_portfolio_backtest_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.india_portfolio_research_releases FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.india_portfolio_backtest_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.india_portfolio_research_releases TO service_role;
GRANT INSERT ON public.india_portfolio_research_releases TO service_role;
GRANT SELECT ON public.india_portfolio_backtest_runs TO authenticated, service_role;
GRANT INSERT ON public.india_portfolio_backtest_runs TO service_role;

CREATE POLICY "Service role research release access" ON public.india_portfolio_research_releases
  FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "Users read own portfolio backtests" ON public.india_portfolio_backtest_runs
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Service role backtest access" ON public.india_portfolio_backtest_runs
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.india_reject_portfolio_research_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'immutable portfolio research evidence: % on % is forbidden', TG_OP, TG_TABLE_NAME;
END;
$$;
CREATE TRIGGER india_research_release_immutable BEFORE UPDATE OR DELETE ON public.india_portfolio_research_releases
  FOR EACH ROW EXECUTE FUNCTION public.india_reject_portfolio_research_mutation();
CREATE TRIGGER india_backtest_run_immutable BEFORE UPDATE OR DELETE ON public.india_portfolio_backtest_runs
  FOR EACH ROW EXECUTE FUNCTION public.india_reject_portfolio_research_mutation();
REVOKE ALL ON FUNCTION public.india_reject_portfolio_research_mutation() FROM PUBLIC, anon, authenticated, service_role;
