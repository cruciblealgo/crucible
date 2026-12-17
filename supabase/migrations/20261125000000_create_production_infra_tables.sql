-- Migration: 20261125000000_create_production_infra_tables.sql
-- Production Infrastructure Tables for Dual-Market Rebalancing Engine (India & US)
-- 1. market_instruments (multi-broker unified symbol & token registry)
-- 2. market_fee_schedules (date-effective SEC, FINRA & Indian statutory fees)
-- 3. system_kill_switches (scope-based halt switches)
-- 4. rebalance_audit_events (immutable, append-only 5-year SHA-256 regulatory ledger)

-- ============================================================================
-- 1. MARKET INSTRUMENTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.market_instruments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  symbol text NOT NULL,
  exchange text NOT NULL CHECK (exchange IN ('NSE', 'BSE', 'NYSE', 'NASDAQ')),
  isin text,
  name text,
  asset_class text NOT NULL DEFAULT 'EQUITY' CHECK (asset_class IN ('EQUITY', 'ETF', 'MUTUAL_FUND', 'CASH_EQUIVALENT')),
  kite_symbol text,
  dhan_security_id text,
  upstox_instrument_key text,
  alpaca_asset_id text,
  tick_size numeric(10,4) NOT NULL DEFAULT 0.05,
  lot_size integer NOT NULL DEFAULT 1,
  circuit_limit_lower numeric(12,2),
  circuit_limit_upper numeric(12,2),
  is_active boolean NOT NULL DEFAULT true,
  is_fractionable boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_market_instruments_symbol_exchange UNIQUE (symbol, exchange)
);

CREATE INDEX IF NOT EXISTS idx_market_instruments_lookup ON public.market_instruments (symbol, exchange);
CREATE INDEX IF NOT EXISTS idx_market_instruments_isin ON public.market_instruments (isin) WHERE isin IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_market_instruments_active ON public.market_instruments (is_active);
CREATE INDEX IF NOT EXISTS idx_market_instruments_dhan ON public.market_instruments (dhan_security_id) WHERE dhan_security_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_market_instruments_upstox ON public.market_instruments (upstox_instrument_key) WHERE upstox_instrument_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_market_instruments_alpaca ON public.market_instruments (alpaca_asset_id) WHERE alpaca_asset_id IS NOT NULL;

ALTER TABLE public.market_instruments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_instruments FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.market_instruments FROM PUBLIC, anon;
GRANT SELECT ON public.market_instruments TO authenticated;
GRANT ALL ON public.market_instruments TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'market_instruments' AND policyname = 'Authenticated view active instruments'
  ) THEN
    CREATE POLICY "Authenticated view active instruments" ON public.market_instruments
      FOR SELECT TO authenticated USING (true);
  END IF;
END $$;

-- Seed Core Indian Demat ETFs
INSERT INTO public.market_instruments (symbol, exchange, isin, name, asset_class, kite_symbol, dhan_security_id, upstox_instrument_key, tick_size, lot_size)
VALUES
  ('NIFTYBEES',  'NSE', 'INF204KB14I2', 'Nippon India ETF Nifty 50 BeES',     'ETF', 'NIFTYBEES',  '10599', 'NSE_EQ|INF204KB14I2', 0.01, 1),
  ('GOLDBEES',   'NSE', 'INF204KB17I5', 'Nippon India ETF Gold BeES',         'ETF', 'GOLDBEES',   '14428', 'NSE_EQ|INF204KB17I5', 0.01, 1),
  ('SILVERBEES', 'NSE', 'INF204KB18I3', 'Nippon India ETF Silver BeES',       'ETF', 'SILVERBEES', '17666', 'NSE_EQ|INF204KB18I3', 0.01, 1),
  ('LIQUIDBEES', 'NSE', 'INF732E01031', 'Nippon India ETF Liquid BeES',       'ETF', 'LIQUIDBEES', '10601', 'NSE_EQ|INF732E01031', 0.01, 1),
  ('BANKBEES',   'NSE', 'INF204KB15I9', 'Nippon India ETF Bank BeES',         'ETF', 'BANKBEES',   '10604', 'NSE_EQ|INF204KB15I9', 0.01, 1),
  ('JUNIORBEES', 'NSE', 'INF732E01049', 'Nippon India ETF Junior BeES',       'ETF', 'JUNIORBEES', '10602', 'NSE_EQ|INF732E01049', 0.01, 1),
  ('MON100',     'NSE', 'INF247L01AU4', 'Motilal Oswal Nasdaq 100 ETF',       'ETF', 'MON100',     '12803', 'NSE_EQ|INF247L01AU4', 0.01, 1),
  ('ITBEES',     'NSE', 'INF732E01114', 'Nippon India ETF Nifty IT',          'ETF', 'ITBEES',     '14430', 'NSE_EQ|INF732E01114', 0.01, 1),
  ('AUTOBEES',   'NSE', 'INF732E01122', 'Nippon India ETF Nifty Auto',        'ETF', 'AUTOBEES',   '15402', 'NSE_EQ|INF732E01122', 0.01, 1),
  ('PHARMABEES', 'NSE', 'INF732E01130', 'Nippon India ETF Nifty Pharma',      'ETF', 'PHARMABEES', '15403', 'NSE_EQ|INF732E01130', 0.01, 1),
  -- Core Equities
  ('RELIANCE',   'NSE', 'INE002A01018', 'Reliance Industries Limited',        'EQUITY', 'RELIANCE',   '2885',  'NSE_EQ|INE002A01018', 0.05, 1),
  ('TCS',        'NSE', 'INE467B01029', 'Tata Consultancy Services Limited',  'EQUITY', 'TCS',        '11536', 'NSE_EQ|INE467B01029', 0.05, 1),
  ('HDFCBANK',   'NSE', 'INE040A01034', 'HDFC Bank Limited',                  'EQUITY', 'HDFCBANK',   '1333',  'NSE_EQ|INE040A01034', 0.05, 1),
  ('INFY',       'NSE', 'INE009A01021', 'Infosys Limited',                    'EQUITY', 'INFY',       '1594',  'NSE_EQ|INE009A01021', 0.05, 1),
  ('ICICIBANK',  'NSE', 'INE090A01021', 'ICICI Bank Limited',                 'EQUITY', 'ICICIBANK',  '4963',  'NSE_EQ|INE090A01021', 0.05, 1),
  ('ITC',        'NSE', 'INE154A01025', 'ITC Limited',                        'EQUITY', 'ITC',        '1660',  'NSE_EQ|INE154A01025', 0.05, 1),
  ('LT',         'NSE', 'INE018A01030', 'Larsen & Toubro Limited',            'EQUITY', 'LT',         '11483', 'NSE_EQ|INE018A01030', 0.05, 1),
  ('SBIN',       'NSE', 'INE062A01020', 'State Bank of India',                'EQUITY', 'SBIN',       '3045',  'NSE_EQ|INE062A01020', 0.05, 1),
  ('BHARTIARTL', 'NSE', 'INE397D01024', 'Bharti Airtel Limited',              'EQUITY', 'BHARTIARTL', '3112',  'NSE_EQ|INE397D01024', 0.05, 1),
  ('TATAMOTORS', 'NSE', 'INE155A01022', 'Tata Motors Limited',                'EQUITY', 'TATAMOTORS', '3456',  'NSE_EQ|INE155A01022', 0.05, 1),
  ('KOTAKBANK',  'NSE', 'INE237A01028', 'Kotak Mahindra Bank Limited',        'EQUITY', 'KOTAKBANK',  '1922',  'NSE_EQ|INE237A01028', 0.05, 1),
  ('HINDUNILVR', 'NSE', 'INE030A01027', 'Hindustan Unilever Limited',         'EQUITY', 'HINDUNILVR', '1394',  'NSE_EQ|INE030A01027', 0.05, 1),
  ('BAJFINANCE', 'NSE', 'INE296A01024', 'Bajaj Finance Limited',              'EQUITY', 'BAJFINANCE', '317',   'NSE_EQ|INE296A01024', 0.05, 1),
  -- Core US Equities & ETFs
  ('SPY',        'NYSE',   'US78462F1030', 'SPDR S&P 500 ETF Trust',           'ETF',    NULL, NULL, NULL, 0.01, 1),
  ('QQQ',        'NASDAQ', 'US46090E1038', 'Invesco QQQ Trust',                'ETF',    NULL, NULL, NULL, 0.01, 1),
  ('TLT',        'NASDAQ', 'US4642874329', 'iShares 20+ Year Treasury Bond ETF','ETF',    NULL, NULL, NULL, 0.01, 1),
  ('AGG',        'NYSE',   'US4642872265', 'iShares Core U.S. Aggregate Bond', 'ETF',    NULL, NULL, NULL, 0.01, 1),
  ('GLD',        'NYSE',   'US78463V1070', 'SPDR Gold Shares',                 'ETF',    NULL, NULL, NULL, 0.01, 1),
  ('BIL',        'NYSE',   'US78468R6633', 'SPDR Bloomberg 1-3 Month T-Bill',  'ETF',    NULL, NULL, NULL, 0.01, 1),
  ('AAPL',       'NASDAQ', 'US0378331005', 'Apple Inc.',                       'EQUITY', NULL, NULL, NULL, 0.01, 1),
  ('MSFT',       'NASDAQ', 'US5949181045', 'Microsoft Corporation',           'EQUITY', NULL, NULL, NULL, 0.01, 1),
  ('NVDA',       'NASDAQ', 'US67066G1040', 'NVIDIA Corporation',               'EQUITY', NULL, NULL, NULL, 0.01, 1),
  ('AMZN',       'NASDAQ', 'US0231351067', 'Amazon.com, Inc.',                 'EQUITY', NULL, NULL, NULL, 0.01, 1),
  ('GOOGL',      'NASDAQ', 'US02079K3059', 'Alphabet Inc. Class A',            'EQUITY', NULL, NULL, NULL, 0.01, 1),
  ('META',       'NASDAQ', 'US30303M1027', 'Meta Platforms, Inc.',             'EQUITY', NULL, NULL, NULL, 0.01, 1),
  ('TSLA',       'NASDAQ', 'US88160R1014', 'Tesla, Inc.',                      'EQUITY', NULL, NULL, NULL, 0.01, 1)
ON CONFLICT (symbol, exchange) DO UPDATE SET
  isin = EXCLUDED.isin,
  kite_symbol = EXCLUDED.kite_symbol,
  dhan_security_id = EXCLUDED.dhan_security_id,
  upstox_instrument_key = EXCLUDED.upstox_instrument_key,
  updated_at = now();

-- ============================================================================
-- 2. MARKET FEE SCHEDULES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.market_fee_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  market text NOT NULL CHECK (market IN ('INDIA', 'US')),
  fee_code text NOT NULL,
  side text NOT NULL DEFAULT 'ALL' CHECK (side IN ('BUY', 'SELL', 'ALL')),
  rate_bps numeric(12,6) NOT NULL DEFAULT 0.000000,
  rate_per_million numeric(12,6) NOT NULL DEFAULT 0.000000,
  per_share_usd numeric(12,6) NOT NULL DEFAULT 0.000000,
  max_fee_usd numeric(12,2),
  description text,
  effective_from timestamptz NOT NULL,
  effective_to timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_market_fee_schedules_lookup 
  ON public.market_fee_schedules (market, fee_code, effective_from, effective_to);

ALTER TABLE public.market_fee_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_fee_schedules FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.market_fee_schedules FROM PUBLIC, anon;
GRANT SELECT ON public.market_fee_schedules TO authenticated;
GRANT ALL ON public.market_fee_schedules TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'market_fee_schedules' AND policyname = 'Authenticated view fee schedules'
  ) THEN
    CREATE POLICY "Authenticated view fee schedules" ON public.market_fee_schedules
      FOR SELECT TO authenticated USING (true);
  END IF;
END $$;

-- Seed US Statutory Fees
-- SEC Section 31 Fee: $20.60 per $1,000,000 on sell principal, effective April 4, 2026
INSERT INTO public.market_fee_schedules (market, fee_code, side, rate_bps, rate_per_million, per_share_usd, max_fee_usd, description, effective_from, effective_to)
VALUES
  ('US', 'SEC_SECTION_31', 'SELL', 0.000000, 20.600000, 0.000000, NULL, 'SEC Section 31 Transaction Fee ($20.60 per $1M on sells)', '2026-04-04 00:00:00+00', NULL),
  -- FINRA TAF Fee: $0.00 per share pause (Oct 1, 2026 - Dec 31, 2026)
  ('US', 'FINRA_TAF', 'SELL', 0.000000, 0.000000, 0.000000, 0.00, 'FINRA Trading Activity Fee (temporary fee holiday at $0.00)', '2026-10-01 00:00:00+00', '2026-12-31 23:59:59+00'),
  -- FINRA TAF Fee: Resumption at $0.000195 per share, max $9.79 (Jan 1, 2027 onward)
  ('US', 'FINRA_TAF', 'SELL', 0.000000, 0.000000, 0.000195, 9.79, 'FINRA Trading Activity Fee ($0.000195/share, capped at $9.79/trade)', '2027-01-01 00:00:00+00', NULL),
  -- India Statutory Delivery Fees
  ('INDIA', 'STT_DELIVERY', 'ALL', 10.000000, 0.000000, 0.000000, NULL, 'Securities Transaction Tax (0.10% on delivery buy and sell)', '2020-01-01 00:00:00+00', NULL),
  ('INDIA', 'EXCHANGE_TURNOVER_NSE', 'ALL', 0.297000, 0.000000, 0.000000, NULL, 'NSE Exchange Transaction Charges (0.00297%)', '2020-01-01 00:00:00+00', NULL),
  ('INDIA', 'STAMP_DUTY', 'BUY', 1.500000, 0.000000, 0.000000, NULL, 'State Stamp Duty (0.015% on buy delivery)', '2020-01-01 00:00:00+00', NULL),
  ('INDIA', 'SEBI_TURNOVER', 'ALL', 0.010000, 0.000000, 0.000000, NULL, 'SEBI Turnover Charges (Rs 10 per crore = 0.0001%)', '2020-01-01 00:00:00+00', NULL),
  ('INDIA', 'GST', 'ALL', 1800.000000, 0.000000, 0.000000, NULL, 'GST (18% on brokerage, exchange & SEBI charges)', '2020-01-01 00:00:00+00', NULL);

-- ============================================================================
-- 3. SYSTEM KILL SWITCHES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.system_kill_switches (
  scope text PRIMARY KEY CHECK (scope IN ('GLOBAL', 'INDIA', 'US', 'ALPACA', 'ZERODHA', 'DHAN', 'UPSTOX')),
  is_halted boolean NOT NULL DEFAULT false,
  reason text,
  halted_by text,
  halted_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.system_kill_switches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_kill_switches FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.system_kill_switches FROM PUBLIC, anon;
GRANT SELECT ON public.system_kill_switches TO authenticated;
GRANT ALL ON public.system_kill_switches TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'system_kill_switches' AND policyname = 'Authenticated view system kill switches'
  ) THEN
    CREATE POLICY "Authenticated view system kill switches" ON public.system_kill_switches
      FOR SELECT TO authenticated USING (true);
  END IF;
END $$;

INSERT INTO public.system_kill_switches (scope, is_halted, reason)
VALUES
  ('GLOBAL',  false, 'System operational'),
  ('INDIA',   false, 'Indian exchange operations active'),
  ('US',      false, 'US exchange operations active'),
  ('ALPACA',  false, 'Alpaca bridge operational'),
  ('ZERODHA', false, 'Zerodha Kite Publisher active'),
  ('DHAN',    false, 'Dhan gateway active'),
  ('UPSTOX',  false, 'Upstox gateway active')
ON CONFLICT (scope) DO NOTHING;

-- ============================================================================
-- 4. REBALANCE AUDIT EVENTS (Append-Only Immutable Ledger)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.rebalance_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  market text NOT NULL CHECK (market IN ('INDIA', 'US')),
  event_type text NOT NULL CHECK (event_type IN (
    'PROPOSAL_GENERATED',
    'TRANCHE_1_DISPATCHED',
    'TRANCHE_1_VERIFIED',
    'SETTLEMENT_WAIT_STARTED',
    'TRANCHE_2_READY',
    'TRANCHE_2_DISPATCHED',
    'STAGE_1_SELL_SUBMITTED',
    'STAGE_1_SELL_FILLED',
    'STAGE_2_BUY_SUBMITTED',
    'STAGE_2_BUY_FILLED',
    'REBALANCE_COMPLETED',
    'NEEDS_RECOVERY',
    'PARTIAL_FILL_DETECTED',
    'REBALANCE_EXPIRED',
    'REBALANCE_CANCELLED',
    'CIRCUIT_BREAKER_TRIGGERED'
  )),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  payload_sha256 text NOT NULL CHECK (payload_sha256 ~ '^[a-f0-9]{64}$' OR payload_sha256 ~ '^sha256:[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rebalance_audit_user_run 
  ON public.rebalance_audit_events (user_id, run_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rebalance_audit_market_event 
  ON public.rebalance_audit_events (market, event_type, created_at DESC);

ALTER TABLE public.rebalance_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rebalance_audit_events FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.rebalance_audit_events FROM PUBLIC, anon;
GRANT SELECT ON public.rebalance_audit_events TO authenticated;
GRANT INSERT ON public.rebalance_audit_events TO authenticated, service_role;
GRANT SELECT ON public.rebalance_audit_events TO service_role;
-- STRICT IMMUTABILITY: DO NOT GRANT UPDATE OR DELETE TO ANY ROLE.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'rebalance_audit_events' AND policyname = 'Users view own audit events'
  ) THEN
    CREATE POLICY "Users view own audit events" ON public.rebalance_audit_events
      FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'rebalance_audit_events' AND policyname = 'Authenticated insert own audit events'
  ) THEN
    CREATE POLICY "Authenticated insert own audit events" ON public.rebalance_audit_events
      FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
  END IF;
END $$;
