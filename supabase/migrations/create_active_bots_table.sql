-- ==========================================================
-- Create active_bots Table for Paper Trading & Live Bot Tracking
-- ==========================================================
-- This table stores real-time active bot deployments with PnL tracking
-- ==========================================================

CREATE TABLE IF NOT EXISTS public.active_bots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    strategy_name TEXT NOT NULL,
    symbol TEXT NOT NULL DEFAULT 'NIFTY50',
    mode TEXT NOT NULL DEFAULT 'PAPER' CHECK (mode IN ('PAPER', 'LIVE', 'LIVE_AUTO')),
    python_code TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'RUNNING', 'PAUSED', 'STOPPED', 'QUEUED', 'INITIALIZING', 'PENDING', 'FAILED', 'ERROR', 'COMPLETED')),
    pause_reason TEXT,
    error_message TEXT,
    live_pnl NUMERIC DEFAULT 0.0,
    realized_pnl NUMERIC DEFAULT 0.0,
    unrealized_pnl NUMERIC DEFAULT 0.0,
    open_positions INTEGER DEFAULT 0,
    current_price NUMERIC,
    entry_price NUMERIC,
    broker TEXT,
    timeframe TEXT DEFAULT '15m',
    capital NUMERIC DEFAULT 100000.0,
    allocated_capital NUMERIC DEFAULT 100000.0,
    last_heartbeat TIMESTAMP WITH TIME ZONE DEFAULT now(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

-- Create indexes for efficient querying
CREATE INDEX IF NOT EXISTS idx_active_bots_user_id ON public.active_bots(user_id);
CREATE INDEX IF NOT EXISTS idx_active_bots_status ON public.active_bots(status);
CREATE INDEX IF NOT EXISTS idx_active_bots_mode ON public.active_bots(mode);
CREATE INDEX IF NOT EXISTS idx_active_bots_created ON public.active_bots(created_at DESC);

-- Enable Row Level Security
ALTER TABLE public.active_bots ENABLE ROW LEVEL SECURITY;

-- RLS Policies for active_bots
CREATE POLICY "Users can view their own active bots"
    ON public.active_bots FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own active bots"
    ON public.active_bots FOR INSERT
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own active bots"
    ON public.active_bots FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own active bots"
    ON public.active_bots FOR DELETE
    USING (auth.uid() = user_id);

-- Create trigger to automatically update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = TIMEZONE('utc', NOW());
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_active_bots_updated_at
    BEFORE UPDATE ON public.active_bots
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Add comments
COMMENT ON TABLE public.active_bots IS 'Active trading bots with real-time PnL tracking for paper and live trading';
COMMENT ON COLUMN public.active_bots.user_id IS 'Owner of the bot deployment';
COMMENT ON COLUMN public.active_bots.mode IS 'Trading mode: PAPER for simulation, LIVE for production';
COMMENT ON COLUMN public.active_bots.status IS 'Current bot status: ACTIVE, PAUSED, STOPPED, or QUEUED';
COMMENT ON COLUMN public.active_bots.live_pnl IS 'Current total PnL (realized + unrealized)';
COMMENT ON COLUMN public.active_bots.pause_reason IS 'Reason why bot was paused (e.g., BROKER_RECONNECT_NEEDED, RISK_LIMIT_HIT)';
