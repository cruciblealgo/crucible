-- US execution audit trail. Order status is always the broker-reported status.
CREATE TABLE IF NOT EXISTS public.us_execution_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  portfolio_id text,
  strategy_id text,
  alpaca_order_id text,
  client_order_id text,
  symbol text,
  side text NOT NULL CHECK (side IN ('BUY', 'SELL', 'buy', 'sell')),
  status text NOT NULL,
  requested_notional numeric,
  submitted_qty numeric,
  is_paper boolean NOT NULL DEFAULT true,
  error_message text,
  raw_response jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS us_execution_orders_user_created_idx
  ON public.us_execution_orders (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS us_execution_orders_client_id_unique
  ON public.us_execution_orders (client_order_id) WHERE client_order_id IS NOT NULL;

ALTER TABLE public.us_execution_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own US execution orders"
  ON public.us_execution_orders FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- Inserts, updates and deletes are service-role only. Clients never mutate audit rows.
REVOKE ALL ON public.us_execution_orders FROM anon, authenticated;
GRANT SELECT ON public.us_execution_orders TO authenticated;
GRANT ALL ON public.us_execution_orders TO service_role;
