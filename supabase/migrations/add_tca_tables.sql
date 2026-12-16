-- Transaction Cost Analysis (TCA) tables
-- Captures fill-level execution data and aggregates for performance analysis

CREATE TABLE IF NOT EXISTS public.tca_fills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    strategy_id TEXT NOT NULL,
    deployment_id TEXT,
    broker_name TEXT NOT NULL,
    order_id TEXT NOT NULL,
    symbol TEXT NOT NULL,
    transaction_type TEXT NOT NULL CHECK (transaction_type IN ('BUY', 'SELL')),
    quantity INTEGER NOT NULL,

    -- Price benchmarks
    arrival_price NUMERIC NOT NULL,
    fill_price NUMERIC NOT NULL,
    vwap_at_fill NUMERIC,
    close_price_at_fill NUMERIC,

    -- Computed slippage (basis points)
    slippage_bps NUMERIC,
    vwap_slippage_bps NUMERIC,
    implementation_shortfall_bps NUMERIC,

    -- Indian market cost breakdown (INR)
    brokerage_inr NUMERIC NOT NULL DEFAULT 0,
    stt_inr NUMERIC NOT NULL DEFAULT 0,
    exchange_charges_inr NUMERIC NOT NULL DEFAULT 0,
    gst_inr NUMERIC NOT NULL DEFAULT 0,
    stamp_duty_inr NUMERIC NOT NULL DEFAULT 0,
    total_cost_inr NUMERIC NOT NULL DEFAULT 0,

    -- Execution context
    market_impact_estimate_bps NUMERIC,
    order_size_vs_volume_pct NUMERIC,
    time_to_fill_ms INTEGER,

    filled_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

CREATE INDEX idx_tca_fills_user_id ON public.tca_fills(user_id);
CREATE INDEX idx_tca_fills_strategy ON public.tca_fills(user_id, strategy_id);
CREATE INDEX idx_tca_fills_filled_at ON public.tca_fills(filled_at DESC);
CREATE INDEX idx_tca_fills_broker ON public.tca_fills(user_id, broker_name);

ALTER TABLE public.tca_fills ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own TCA fills" ON public.tca_fills
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own TCA fills" ON public.tca_fills
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Rolled-up daily TCA summary per strategy/broker
CREATE TABLE IF NOT EXISTS public.tca_strategy_summary (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    strategy_id TEXT NOT NULL,
    strategy_name TEXT,
    broker_name TEXT NOT NULL,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,

    total_trades INTEGER NOT NULL DEFAULT 0,
    avg_slippage_bps NUMERIC NOT NULL DEFAULT 0,
    median_slippage_bps NUMERIC DEFAULT 0,
    avg_vwap_slippage_bps NUMERIC NOT NULL DEFAULT 0,
    p95_slippage_bps NUMERIC,
    worst_fill_slippage_bps NUMERIC,
    best_fill_slippage_bps NUMERIC,

    total_transaction_costs_inr NUMERIC NOT NULL DEFAULT 0,
    cost_as_pct_of_pnl NUMERIC,
    backtest_assumed_slippage_bps NUMERIC DEFAULT 5.0,
    actual_vs_assumed_gap_bps NUMERIC,

    avg_time_to_fill_ms INTEGER,

    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    UNIQUE (user_id, strategy_id, broker_name, period_start)
);

CREATE INDEX idx_tca_summary_user ON public.tca_strategy_summary(user_id);
CREATE INDEX idx_tca_summary_period ON public.tca_strategy_summary(user_id, period_start DESC);

ALTER TABLE public.tca_strategy_summary ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own TCA summaries" ON public.tca_strategy_summary
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can manage own TCA summaries" ON public.tca_strategy_summary
    FOR ALL USING (auth.uid() = user_id);
