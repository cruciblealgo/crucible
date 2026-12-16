-- Migration: create_etf_catalog.sql
-- ETF Catalog for Portfolio Rebalancer
-- Educational and compliant data for comparison purposes only
-- Not investment recommendations

CREATE TABLE IF NOT EXISTS etf_catalog (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    symbol TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    asset_class TEXT NOT NULL CHECK (asset_class IN ('EQUITY', 'DEBT', 'COMMODITY', 'HYBRID', 'LIQUID')),
    category TEXT NOT NULL,
    aum_cr NUMERIC,  -- Assets under management in Crores
    expense_ratio_pct NUMERIC,  -- Annual expense ratio percentage
    volatility_pct NUMERIC,  -- Annualized volatility percentage
    max_drawdown_pct NUMERIC,  -- Maximum drawdown percentage
    cagr_5y_pct NUMERIC,  -- 5-year CAGR percentage
    pe_ratio NUMERIC,  -- Price-to-earnings ratio (for equity ETFs)
    risk_level TEXT NOT NULL CHECK (risk_level IN ('VERY_LOW', 'LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH')),
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_etf_catalog_asset_class ON etf_catalog(asset_class);
CREATE INDEX IF NOT EXISTS idx_etf_catalog_risk_level ON etf_catalog(risk_level);
CREATE INDEX IF NOT EXISTS idx_etf_catalog_category ON etf_catalog(category);
CREATE INDEX IF NOT EXISTS idx_etf_catalog_aum ON etf_catalog(aum_cr DESC);

-- Enable RLS (read-only for all authenticated users, admin for writes)
ALTER TABLE etf_catalog ENABLE ROW LEVEL SECURITY;

-- Public read policy (ETF catalog is educational reference data)
CREATE POLICY "Public read etf_catalog"
    ON etf_catalog FOR SELECT
    USING (is_active = true);

-- Admin write policy (handled via service role)
CREATE POLICY "Service role manage etf_catalog"
    ON etf_catalog FOR ALL
    USING (auth.jwt()->>'role' = 'service_role');

-- Trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_etf_catalog_updated_at
    BEFORE UPDATE ON etf_catalog
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Comments for documentation
COMMENT ON TABLE etf_catalog IS 'Educational ETF catalog for portfolio comparison. NOT investment recommendations. Data sourced from NSE/BSE.';
COMMENT ON COLUMN etf_catalog.aum_cr IS 'Assets Under Management in Indian Rupees (Crores). Historical data for educational purposes.';
COMMENT ON COLUMN etf_catalog.expense_ratio_pct IS 'Annual Total Expense Ratio percentage. Actual TER may vary.';
COMMENT ON COLUMN etf_catalog.cagr_5y_pct IS '5-year Compound Annual Growth Rate. Past performance does not guarantee future results.';
COMMENT ON COLUMN etf_catalog.risk_level IS 'Risk classification for educational comparison. Investors should assess own risk tolerance.';
