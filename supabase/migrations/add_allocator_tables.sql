-- Portfolio-Level Capital Allocation Engine
-- Phase 2: Quant Desk feature

-- Portfolio definition table
CREATE TABLE IF NOT EXISTS portfolio_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT 'Primary Portfolio',
    total_capital NUMERIC NOT NULL DEFAULT 0,
    rebalance_frequency TEXT NOT NULL DEFAULT 'MANUAL'
        CHECK (rebalance_frequency IN ('DAILY', 'WEEKLY', 'MONTHLY', 'MANUAL')),
    optimization_method TEXT NOT NULL DEFAULT 'EQUAL_WEIGHT'
        CHECK (optimization_method IN ('RISK_PARITY', 'MAX_SHARPE', 'MIN_VARIANCE', 'EQUAL_WEIGHT', 'MANUAL')),
    max_strategy_pct NUMERIC NOT NULL DEFAULT 0.40,
    min_strategy_pct NUMERIC NOT NULL DEFAULT 0.05,
    max_correlation_threshold NUMERIC NOT NULL DEFAULT 0.75,
    lookback_days INTEGER NOT NULL DEFAULT 90,
    last_rebalance_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Per-strategy slots within a portfolio
CREATE TABLE IF NOT EXISTS allocation_slots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    portfolio_id UUID NOT NULL REFERENCES portfolio_allocations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    strategy_id TEXT NOT NULL,
    strategy_name TEXT,
    current_weight_pct NUMERIC NOT NULL DEFAULT 0,
    target_weight_pct NUMERIC NOT NULL DEFAULT 0,
    hard_cap_pct NUMERIC NOT NULL DEFAULT 0.40,
    allocated_capital NUMERIC NOT NULL DEFAULT 0,
    sharpe_ratio NUMERIC,
    max_drawdown_pct NUMERIC,
    correlation_to_portfolio NUMERIC,
    regime_fit_score NUMERIC,
    annualized_return_pct NUMERIC,
    volatility_pct NUMERIC,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Rebalance audit log
CREATE TABLE IF NOT EXISTS allocation_rebalance_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    portfolio_id UUID NOT NULL REFERENCES portfolio_allocations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    trigger_type TEXT NOT NULL DEFAULT 'MANUAL'
        CHECK (trigger_type IN ('SCHEDULED', 'MANUAL', 'DRIFT_BREACH', 'REGIME_CHANGE')),
    old_weights JSONB NOT NULL DEFAULT '{}',
    new_weights JSONB NOT NULL DEFAULT '{}',
    correlation_matrix JSONB,
    regime_state TEXT,
    total_capital_at_rebalance NUMERIC,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_portfolio_allocations_user ON portfolio_allocations(user_id);
CREATE INDEX IF NOT EXISTS idx_allocation_slots_portfolio ON allocation_slots(portfolio_id);
CREATE INDEX IF NOT EXISTS idx_allocation_slots_user ON allocation_slots(user_id);
CREATE INDEX IF NOT EXISTS idx_allocation_rebalance_log_portfolio ON allocation_rebalance_log(portfolio_id);
CREATE INDEX IF NOT EXISTS idx_allocation_rebalance_log_user ON allocation_rebalance_log(user_id);

-- RLS
ALTER TABLE portfolio_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE allocation_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE allocation_rebalance_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own portfolios"
    ON portfolio_allocations FOR ALL
    USING (auth.uid() = user_id);

CREATE POLICY "Users manage own slots"
    ON allocation_slots FOR ALL
    USING (auth.uid() = user_id);

CREATE POLICY "Users view own rebalance logs"
    ON allocation_rebalance_log FOR ALL
    USING (auth.uid() = user_id);
