-- Migration: add_user_risk_limits.sql
-- User risk limits table for server-side risk validation

CREATE TABLE IF NOT EXISTS public.user_risk_limits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    
    -- Position sizing
    max_position_size NUMERIC NOT NULL DEFAULT 1000000, -- Max position value in INR
    max_position_pct NUMERIC NOT NULL DEFAULT 0.1, -- Max % of capital per position
    
    -- Daily loss limits
    max_daily_loss NUMERIC NOT NULL DEFAULT 50000, -- Max daily loss in INR
    max_daily_loss_pct NUMERIC NOT NULL DEFAULT 0.05, -- Max % of capital per day
    
    -- Position count limits
    max_open_positions INTEGER NOT NULL DEFAULT 10,
    max_orders_per_minute INTEGER NOT NULL DEFAULT 30,
    
    -- Leverage
    max_leverage NUMERIC NOT NULL DEFAULT 1, -- 1 = no leverage
    
    -- Symbol restrictions
    allowed_symbols TEXT[] DEFAULT '{}', -- Empty = all allowed
    blocked_symbols TEXT[] DEFAULT '{}',
    
    -- Trading hours (IST)
    trading_hours_start TIME NOT NULL DEFAULT '09:15',
    trading_hours_end TIME NOT NULL DEFAULT '15:30',
    timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    
    -- Auto-squareoff
    auto_squareoff_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    auto_squareoff_time TIME NOT NULL DEFAULT '15:15',
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

-- Live positions tracking for risk validation
CREATE TABLE IF NOT EXISTS public.live_positions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    broker_name TEXT NOT NULL,
    account_id TEXT NOT NULL,
    symbol TEXT NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('BUY', 'SELL', 'LONG', 'SHORT')),
    quantity INTEGER NOT NULL,
    entry_price NUMERIC NOT NULL,
    current_price NUMERIC,
    pnl NUMERIC NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED', 'PARTIAL')),
    strategy_id TEXT,
    order_id TEXT,
    opened_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    closed_at TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

-- Audit trail for kill switch and critical actions
CREATE TABLE IF NOT EXISTS public.audit_trail (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    payload JSONB,
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

-- Enable RLS
ALTER TABLE public.user_risk_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_trail ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users can view their own risk limits"
    ON public.user_risk_limits FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can update their own risk limits"
    ON public.user_risk_limits FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Service role can manage risk limits"
    ON public.user_risk_limits FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "Users can view their own live positions"
    ON public.live_positions FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Service role can manage live positions"
    ON public.live_positions FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "Users can view their own audit trail"
    ON public.audit_trail FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Service role can insert audit trail"
    ON public.audit_trail FOR INSERT
    WITH CHECK (auth.role() = 'service_role');

-- Indexes
CREATE INDEX IF NOT EXISTS idx_live_positions_user_status ON public.live_positions(user_id, status);
CREATE INDEX IF NOT EXISTS idx_live_positions_strategy ON public.live_positions(strategy_id);
CREATE INDEX IF NOT EXISTS idx_audit_trail_user_created ON public.audit_trail(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_trail_action ON public.audit_trail(action);

-- Trigger for updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_user_risk_limits_updated_at
    BEFORE UPDATE ON public.user_risk_limits
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_live_positions_updated_at
    BEFORE UPDATE ON public.live_positions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();