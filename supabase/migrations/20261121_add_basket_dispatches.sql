-- Create table for tracking batch order dispatches to Dhan and Upstox
CREATE TABLE india_basket_dispatches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL,
  broker TEXT NOT NULL CHECK (broker IN ('DHAN', 'UPSTOX')),
  plan_hash TEXT NOT NULL,
  legs JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('CREATED', 'SENT', 'PARTIAL_FILL', 'COMPLETE', 'FAILED', 'EXPIRED')),
  broker_response JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

-- Set up Row Level Security (RLS)
ALTER TABLE india_basket_dispatches ENABLE ROW LEVEL SECURITY;

-- Create RLS policy: users can only access their own dispatches
CREATE POLICY "Individual users can manage their own basket dispatches"
ON india_basket_dispatches FOR ALL
USING (auth.uid() = user_id);

-- Set up audit trigger
CREATE OR REPLACE FUNCTION update_basket_dispatch_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_basket_dispatch_timestamp_trigger
BEFORE UPDATE ON india_basket_dispatches
FOR EACH ROW EXECUTE FUNCTION update_basket_dispatch_timestamp();

-- Create index for efficient lookups
CREATE INDEX idx_basket_dispatches_user_run ON india_basket_dispatches(user_id, run_id);
CREATE INDEX idx_basket_dispatches_status ON india_basket_dispatches(status);

COMMENT ON TABLE india_basket_dispatches IS 'Tracks multi-order batch executions dispatched directly to Dhan or Upstox brokers on behalf of users who approved rebalances.';