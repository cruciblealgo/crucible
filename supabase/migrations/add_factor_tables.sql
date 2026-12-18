-- Factor/Regime Return Decomposition
-- Phase 2: Quant Desk feature

-- Per-strategy factor exposures over a period
CREATE TABLE IF NOT EXISTS factor_exposures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    strategy_id TEXT NOT NULL,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    market_beta NUMERIC,
    momentum_loading NUMERIC,
    mean_reversion_loading NUMERIC,
    volatility_loading NUMERIC,
    size_loading NUMERIC,
    total_return_pct NUMERIC,
    market_contribution_pct NUMERIC,
    momentum_contribution_pct NUMERIC,
    mean_reversion_contribution_pct NUMERIC,
    volatility_contribution_pct NUMERIC,
    idiosyncratic_pct NUMERIC,
    dominant_regime TEXT,
    regime_pnl_split JSONB DEFAULT '{}',
    r_squared NUMERIC,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Daily regime calendar (public reference data, no RLS)
CREATE TABLE IF NOT EXISTS regime_calendar (
    date DATE PRIMARY KEY,
    regime TEXT NOT NULL CHECK (regime IN ('BULL', 'BEAR', 'HIGH_VOL', 'LOW_VOL', 'RANGE_BOUND')),
    nifty_return_pct NUMERIC,
    india_vix NUMERIC,
    adx_14 NUMERIC,
    nifty_close NUMERIC,
    ema_slope TEXT CHECK (ema_slope IN ('UP', 'DOWN', 'FLAT'))
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_factor_exposures_user ON factor_exposures(user_id);
CREATE INDEX IF NOT EXISTS idx_factor_exposures_strategy ON factor_exposures(strategy_id);
CREATE INDEX IF NOT EXISTS idx_factor_exposures_period ON factor_exposures(period_start, period_end);
CREATE INDEX IF NOT EXISTS idx_regime_calendar_regime ON regime_calendar(regime);

-- RLS (factor_exposures is per-user; regime_calendar is public)
ALTER TABLE factor_exposures ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own factor exposures"
    ON factor_exposures FOR ALL
    USING (auth.uid() = user_id);

-- regime_calendar is public read
ALTER TABLE regime_calendar ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read regime calendar"
    ON regime_calendar FOR SELECT
    USING (true);
