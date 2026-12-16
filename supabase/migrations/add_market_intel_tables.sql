-- Market Intelligence Layer tables
-- Aggregated FII/DII flows, OI buildup, PCR, VIX, and contextual strategy alerts

CREATE TABLE IF NOT EXISTS public.market_intel_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    snapshot_date DATE NOT NULL,
    snapshot_time TIME NOT NULL,

    -- FII/DII flow data (in Crores INR)
    fii_net_buy_crores NUMERIC,
    dii_net_buy_crores NUMERIC,
    fii_index_futures_oi_contracts BIGINT,
    fii_index_options_oi_contracts BIGINT,
    fii_long_short_ratio NUMERIC,

    -- Options OI aggregates
    nifty_total_ce_oi BIGINT,
    nifty_total_pe_oi BIGINT,
    nifty_pcr NUMERIC,
    nifty_max_pain_strike NUMERIC,
    banknifty_total_ce_oi BIGINT,
    banknifty_total_pe_oi BIGINT,
    banknifty_pcr NUMERIC,
    banknifty_max_pain_strike NUMERIC,

    -- VIX
    india_vix_spot NUMERIC,
    india_vix_1w_futures NUMERIC,
    india_vix_1m_futures NUMERIC,
    vix_contango_backwardation TEXT CHECK (vix_contango_backwardation IN ('CONTANGO', 'BACKWARDATION', 'FLAT')),

    -- Breadth
    advance_decline_ratio NUMERIC,
    stocks_above_200dma_pct NUMERIC,

    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    UNIQUE (snapshot_date, snapshot_time)
);

CREATE INDEX idx_intel_snapshots_date ON public.market_intel_snapshots(snapshot_date DESC);

-- OI buildup per strike (high-frequency, consider TimescaleDB hypertable in production)
CREATE TABLE IF NOT EXISTS public.oi_strike_buildup (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    symbol TEXT NOT NULL,
    expiry_date DATE NOT NULL,
    strike NUMERIC NOT NULL,
    option_type TEXT NOT NULL CHECK (option_type IN ('CE', 'PE')),
    oi BIGINT NOT NULL,
    oi_change BIGINT NOT NULL DEFAULT 0,
    volume BIGINT NOT NULL DEFAULT 0,
    iv NUMERIC,
    snapshot_time TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

CREATE INDEX idx_oi_buildup_symbol_time ON public.oi_strike_buildup(symbol, snapshot_time DESC);
CREATE INDEX idx_oi_buildup_strike ON public.oi_strike_buildup(symbol, expiry_date, strike, option_type);

-- Contextual alerts matching user strategy positions to market intelligence
CREATE TABLE IF NOT EXISTS public.strategy_intel_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    strategy_id TEXT NOT NULL,
    alert_type TEXT NOT NULL CHECK (alert_type IN (
        'OI_BUILDUP_AT_STRIKE', 'PCR_EXTREME', 'FII_FLOW_REVERSAL',
        'VIX_SPIKE', 'MAX_PAIN_SHIFT', 'REGIME_CHANGE'
    )),
    severity TEXT NOT NULL CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL')),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    context_data JSONB,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

CREATE INDEX idx_intel_alerts_user ON public.strategy_intel_alerts(user_id, created_at DESC);
CREATE INDEX idx_intel_alerts_unread ON public.strategy_intel_alerts(user_id, is_read) WHERE is_read = FALSE;

ALTER TABLE public.strategy_intel_alerts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own intel alerts" ON public.strategy_intel_alerts
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can update own intel alerts" ON public.strategy_intel_alerts
    FOR UPDATE USING (auth.uid() = user_id);

-- market_intel_snapshots and oi_strike_buildup are public market data (no RLS needed)
