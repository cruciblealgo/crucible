-- UNAPPLIED. Broker-neutral evidence, point-in-time listings and universe releases.
CREATE TABLE IF NOT EXISTS public.india_source_snapshots (
  source_snapshot_id uuid PRIMARY KEY,
  provider text NOT NULL,
  endpoint text NOT NULL,
  observed_at timestamptz NOT NULL,
  effective_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL,
  raw_sha256 text NOT NULL CHECK (raw_sha256 ~ '^sha256:[a-f0-9]{64}$'),
  raw_payload jsonb, -- service-role only; raw broker payloads are not shared with users.
  parser_version text NOT NULL,
  entitlement_reference text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, raw_sha256, parser_version)
);

CREATE TABLE IF NOT EXISTS public.india_listing_versions (
  listing_version_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL,
  security_id uuid NOT NULL,
  asset_type text NOT NULL CHECK (asset_type IN ('CASH_EQUITY','CASH_ETF','SME','TRADE_TO_TRADE','PREFERENCE_SHARE','WARRANT','REIT_INVIT','DEBT','REFERENCE_ONLY','UNKNOWN')),
  legal_name text NOT NULL,
  primary_isin text,
  exchange text NOT NULL CHECK (exchange IN ('NSE','BSE')),
  segment text NOT NULL,
  series text NOT NULL,
  tradingsymbol text NOT NULL,
  tick_size numeric NOT NULL CHECK (tick_size > 0),
  board_lot bigint NOT NULL CHECK (board_lot > 0),
  valid_from date NOT NULL,
  valid_to date,
  known_from timestamptz NOT NULL,
  known_to timestamptz,
  source_snapshot_id uuid NOT NULL REFERENCES public.india_source_snapshots(source_snapshot_id),
  CHECK (valid_to IS NULL OR valid_to > valid_from),
  CHECK (known_to IS NULL OR known_to > known_from),
  CHECK (asset_type <> 'CASH_ETF' OR primary_isin IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS india_listing_versions_pit_idx ON public.india_listing_versions (listing_id, known_from, valid_from);
CREATE INDEX IF NOT EXISTS india_listing_versions_symbol_idx ON public.india_listing_versions (exchange, tradingsymbol, valid_from);

CREATE TABLE IF NOT EXISTS public.india_broker_listing_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL,
  broker text NOT NULL,
  broker_instrument_token text NOT NULL,
  broker_exchange_token text NOT NULL,
  valid_from date NOT NULL,
  valid_to date,
  known_from timestamptz NOT NULL,
  known_to timestamptz,
  source_snapshot_id uuid NOT NULL REFERENCES public.india_source_snapshots(source_snapshot_id),
  CHECK (valid_to IS NULL OR valid_to > valid_from),
  CHECK (known_to IS NULL OR known_to > known_from),
  UNIQUE (broker, listing_id, broker_instrument_token, valid_from)
);
CREATE INDEX IF NOT EXISTS india_broker_listing_mappings_identity_idx ON public.india_broker_listing_mappings (broker, broker_instrument_token, valid_from);

CREATE TABLE IF NOT EXISTS public.india_listing_daily_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL,
  trade_date date NOT NULL,
  symbol text NOT NULL,
  series text NOT NULL,
  tick_size numeric NOT NULL CHECK (tick_size > 0),
  board_lot bigint NOT NULL CHECK (board_lot > 0),
  trading_status text NOT NULL CHECK (trading_status IN ('ACTIVE','SUSPENDED','DELISTED','UNKNOWN')),
  upper_circuit numeric,
  lower_circuit numeric,
  known_at timestamptz NOT NULL,
  source_snapshot_id uuid NOT NULL REFERENCES public.india_source_snapshots(source_snapshot_id),
  UNIQUE (listing_id, trade_date, known_at)
);
CREATE INDEX IF NOT EXISTS india_listing_daily_terms_pit_idx ON public.india_listing_daily_terms (listing_id, trade_date, known_at DESC);

CREATE TABLE IF NOT EXISTS public.india_corporate_actions (
  action_id text NOT NULL,
  security_id uuid NOT NULL,
  action_type text NOT NULL CHECK (action_type IN ('SPLIT','BONUS','CONSOLIDATION','DIVIDEND','RIGHTS','MERGER_DEMERGER','SYMBOL_ISIN_CHANGE','SUSPENSION','DELISTING')),
  announced_at timestamptz,
  known_at timestamptz NOT NULL,
  ex_date date,
  record_date date,
  effective_date date,
  ratio_numerator numeric,
  ratio_denominator numeric CHECK (ratio_denominator IS NULL OR ratio_denominator > 0),
  cash_terms jsonb,
  consideration_terms jsonb,
  source_snapshot_id uuid NOT NULL REFERENCES public.india_source_snapshots(source_snapshot_id),
  source_revision bigint NOT NULL DEFAULT 0,
  status text NOT NULL CHECK (status IN ('ANNOUNCED','CONFIRMED','APPLIED','UNRESOLVED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (action_id, source_revision)
);
CREATE INDEX IF NOT EXISTS india_corporate_actions_security_date_idx ON public.india_corporate_actions (security_id, ex_date, effective_date);

CREATE TABLE IF NOT EXISTS public.india_data_releases (
  dataset_id uuid PRIMARY KEY,
  release_hash text NOT NULL UNIQUE CHECK (release_hash ~ '^sha256:[a-f0-9]{64}$'),
  security_master_snapshot_hash text NOT NULL CHECK (security_master_snapshot_hash ~ '^sha256:[a-f0-9]{64}$'),
  corporate_action_release_hash text NOT NULL CHECK (corporate_action_release_hash ~ '^sha256:[a-f0-9]{64}$'),
  calendar_version text NOT NULL,
  coverage_start timestamptz NOT NULL,
  coverage_end timestamptz NOT NULL,
  raw_object_hashes jsonb NOT NULL CHECK (jsonb_typeof(raw_object_hashes) = 'array'),
  normalized_object_hashes jsonb NOT NULL CHECK (jsonb_typeof(normalized_object_hashes) = 'array'),
  quality_report_uri text NOT NULL,
  entitlement_reference text NOT NULL,
  created_at timestamptz NOT NULL,
  CHECK (coverage_end > coverage_start)
);

CREATE TABLE IF NOT EXISTS public.india_universe_policies (
  policy_id text NOT NULL,
  version bigint NOT NULL,
  policy jsonb NOT NULL,
  policy_hash text NOT NULL UNIQUE CHECK (policy_hash ~ '^sha256:[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (policy_id, version)
);
CREATE TABLE IF NOT EXISTS public.india_universe_snapshots (
  universe_snapshot_id uuid PRIMARY KEY,
  policy_hash text NOT NULL CHECK (policy_hash ~ '^sha256:[a-f0-9]{64}$'),
  as_of_decision_at timestamptz NOT NULL,
  effective_session date NOT NULL,
  security_master_snapshot_hash text NOT NULL CHECK (security_master_snapshot_hash ~ '^sha256:[a-f0-9]{64}$'),
  data_release_hash text NOT NULL CHECK (data_release_hash ~ '^sha256:[a-f0-9]{64}$'),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (policy_hash, as_of_decision_at, security_master_snapshot_hash, data_release_hash)
);
CREATE INDEX IF NOT EXISTS india_universe_snapshots_decision_idx ON public.india_universe_snapshots (as_of_decision_at DESC);

CREATE TABLE IF NOT EXISTS public.india_broker_capabilities (
  broker text PRIMARY KEY,
  connection text NOT NULL CHECK (connection IN ('UNVERIFIED','RESEARCH','PILOT','CERTIFIED')),
  read_evidence text NOT NULL CHECK (read_evidence IN ('UNVERIFIED','RESEARCH','PILOT','CERTIFIED')),
  hosted_basket text NOT NULL CHECK (hosted_basket IN ('UNVERIFIED','RESEARCH','PILOT','CERTIFIED')),
  direct_execution text NOT NULL CHECK (direct_execution IN ('UNVERIFIED','RESEARCH','PILOT','CERTIFIED')),
  reconciliation text NOT NULL CHECK (reconciliation IN ('UNVERIFIED','RESEARCH','PILOT','CERTIFIED')),
  official_contract_reference text NOT NULL,
  approval_reference text,
  user_directed_confirmation_required boolean NOT NULL DEFAULT true CHECK (user_directed_confirmation_required),
  no_atomic_basket_claim boolean NOT NULL DEFAULT true CHECK (no_atomic_basket_claim),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.india_source_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.india_listing_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.india_broker_listing_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.india_listing_daily_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.india_corporate_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.india_data_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.india_universe_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.india_universe_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.india_broker_capabilities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.india_source_snapshots FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.india_listing_versions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.india_broker_listing_mappings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.india_listing_daily_terms FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.india_corporate_actions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.india_data_releases FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.india_universe_policies FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.india_universe_snapshots FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.india_broker_capabilities FROM PUBLIC, anon, authenticated;
GRANT SELECT (source_snapshot_id, provider, endpoint, observed_at, effective_at, received_at, raw_sha256, parser_version, entitlement_reference, created_at)
  ON public.india_source_snapshots TO authenticated;
GRANT SELECT ON public.india_listing_versions, public.india_listing_daily_terms,
  public.india_broker_listing_mappings, public.india_corporate_actions, public.india_data_releases, public.india_universe_policies,
  public.india_universe_snapshots, public.india_broker_capabilities TO authenticated;
GRANT SELECT ON public.india_source_snapshots, public.india_listing_versions, public.india_listing_daily_terms,
  public.india_broker_listing_mappings, public.india_corporate_actions, public.india_data_releases, public.india_universe_policies,
  public.india_universe_snapshots, public.india_broker_capabilities TO service_role;
GRANT INSERT ON public.india_source_snapshots, public.india_listing_versions, public.india_listing_daily_terms,
  public.india_broker_listing_mappings, public.india_corporate_actions, public.india_data_releases, public.india_universe_policies,
  public.india_universe_snapshots TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.india_broker_capabilities TO service_role;

CREATE POLICY "Read shared source evidence" ON public.india_source_snapshots FOR SELECT TO authenticated USING (true);
CREATE POLICY "Read shared listing versions" ON public.india_listing_versions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Read shared broker listing mappings" ON public.india_broker_listing_mappings FOR SELECT TO authenticated USING (true);
CREATE POLICY "Read shared daily terms" ON public.india_listing_daily_terms FOR SELECT TO authenticated USING (true);
CREATE POLICY "Read shared corporate actions" ON public.india_corporate_actions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Read shared data releases" ON public.india_data_releases FOR SELECT TO authenticated USING (true);
CREATE POLICY "Read shared universe policies" ON public.india_universe_policies FOR SELECT TO authenticated USING (true);
CREATE POLICY "Read shared universe snapshots" ON public.india_universe_snapshots FOR SELECT TO authenticated USING (true);
CREATE POLICY "Read broker capabilities" ON public.india_broker_capabilities FOR SELECT TO authenticated USING (true);

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'india_source_snapshots', 'india_listing_versions', 'india_broker_listing_mappings',
    'india_listing_daily_terms', 'india_corporate_actions', 'india_data_releases',
    'india_universe_policies', 'india_universe_snapshots', 'india_broker_capabilities'
  ] LOOP
    EXECUTE format('CREATE POLICY "Service role server access" ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)', table_name);
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.india_reject_evidence_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'immutable evidence: % on % is forbidden', TG_OP, TG_TABLE_NAME;
END;
$$;

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'india_source_snapshots', 'india_listing_versions', 'india_broker_listing_mappings',
    'india_listing_daily_terms', 'india_corporate_actions', 'india_data_releases',
    'india_universe_policies', 'india_universe_snapshots'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS india_evidence_immutable ON public.%I', table_name);
    EXECUTE format('CREATE TRIGGER india_evidence_immutable BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.india_reject_evidence_mutation()', table_name);
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.india_reject_evidence_mutation() FROM PUBLIC, anon, authenticated, service_role;

-- Evidence privileges and triggers intentionally prevent application-role mutation.
-- Real role/privilege validation on disposable PostgreSQL is still a deployment gate.
