-- Migration: india_corporate_financial_filings
-- Stores authentic NSE quarterly financial filings with immutable evidence.
-- These are official corporate financial results from NSE/MCP broadcasts.

-- ============================================================
-- 1. CREATE TABLE
-- ============================================================

CREATE TABLE IF NOT EXISTS public.india_corporate_financial_filings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  security_id uuid NOT NULL,
  listing_id uuid NOT NULL,
  symbol text NOT NULL,
  isin text NOT NULL,
  period_end_date date NOT NULL,
  fiscal_quarter text NOT NULL,
  published_at timestamptz NOT NULL,
  revenue_cr numeric NOT NULL CHECK (revenue_cr >= 0),
  ebitda_cr numeric NOT NULL,
  pat_cr numeric NOT NULL,
  eps numeric NOT NULL,
  yoy_revenue_growth_pct numeric,
  yoy_pat_growth_pct numeric,
  operating_margin_pct numeric,
  debt_to_equity numeric,
  source text NOT NULL DEFAULT 'NSE_OFFICIAL_MCP',
  source_evidence_hash text NOT NULL CHECK (source_evidence_hash ~ '^sha256:[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (symbol, fiscal_quarter, published_at)
);

-- ============================================================
-- 2. CREATE INDICES
-- ============================================================

CREATE INDEX IF NOT EXISTS india_corporate_financial_filings_symbol_time_idx
  ON public.india_corporate_financial_filings (symbol, published_at DESC);

CREATE INDEX IF NOT EXISTS india_corporate_financial_filings_listing_time_idx
  ON public.india_corporate_financial_filings (listing_id, published_at DESC);

-- ============================================================
-- 3. ENABLE ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.india_corporate_financial_filings ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 4. REVOKE PUBLIC ACCESS
-- ============================================================

REVOKE ALL ON public.india_corporate_financial_filings FROM PUBLIC, anon, authenticated;

-- ============================================================
-- 5. GRANT PERMISSIONS
-- ============================================================

-- Authenticated users can read financial filings (public market data)
GRANT SELECT ON public.india_corporate_financial_filings TO authenticated;

-- Service role can read and insert (backend ingestion pipeline)
GRANT SELECT, INSERT ON public.india_corporate_financial_filings TO service_role;

-- ============================================================
-- 6. CREATE RLS POLICIES
-- ============================================================

-- SELECT: Allow authenticated and service_role to read
CREATE POLICY "Read corporate financial filings" ON public.india_corporate_financial_filings
  FOR SELECT
  TO authenticated
  USING (true);

-- INSERT: Service role only (ingestion pipeline)
CREATE POLICY "Insert corporate financial filings" ON public.india_corporate_financial_filings
  FOR INSERT
  TO service_role
  WITH CHECK (true);

-- ALL: Service role full access
CREATE POLICY "Service role server access" ON public.india_corporate_financial_filings
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ============================================================
-- 7. CREATE IMMUTABILITY TRIGGER
-- ============================================================

CREATE OR REPLACE FUNCTION public.india_reject_filing_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'immutable filing: % on india_corporate_financial_filings is forbidden. Financial filings cannot be modified once recorded.', TG_OP;
END;
$$;

-- Apply trigger to enforce immutability
DROP TRIGGER IF EXISTS india_filing_immutable ON public.india_corporate_financial_filings;
CREATE TRIGGER india_filing_immutable
  BEFORE UPDATE OR DELETE
  ON public.india_corporate_financial_filings
  FOR EACH ROW
  EXECUTE FUNCTION public.india_reject_filing_mutation();

-- Revoke execute on the trigger function from all roles
REVOKE ALL ON FUNCTION public.india_reject_filing_mutation() FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================
-- 8. COMMENTS FOR DOCUMENTATION
-- ============================================================

COMMENT ON TABLE public.india_corporate_financial_filings IS
  'Immutable record of authentic NSE quarterly financial filings. Contains official corporate results such as revenue, EBITDA, PAT, and EPS with cryptographic source evidence.';

COMMENT ON COLUMN public.india_corporate_financial_filings.source_evidence_hash IS
  'SHA-256 hash of the original NSE/MCP broadcast payload, prefixed with "sha256:". Ensures data integrity and audit trail.';

COMMENT ON COLUMN public.india_corporate_financial_filings.source IS
  'Source identifier for the financial data. Default: NSE_OFFICIAL_MCP for National Stock Exchange official Market Control Panel broadcasts.';

COMMENT ON COLUMN public.india_corporate_financial_filings.published_at IS
  'Exact timestamp when NSE broadcast the financial results. Critical for point-in-time analysis and regulatory compliance.';

-- Evidence privileges and triggers intentionally prevent application-role mutation.
-- Financial filings are immutable by design - once recorded, they cannot be modified or deleted.
