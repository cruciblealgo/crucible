-- UNAPPLIED. Single-use Kite Publisher handoffs; no broker orders or fills.
CREATE TABLE IF NOT EXISTS public.india_basket_handoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id text NOT NULL,
  plan_hash text NOT NULL CHECK (plan_hash ~ '^sha256:[a-f0-9]{64}$'),
  plan jsonb NOT NULL,
  form_action text NOT NULL CHECK (form_action = 'https://kite.zerodha.com/connect/basket'),
  form_fields jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, plan_id)
);
CREATE INDEX IF NOT EXISTS india_basket_handoffs_owner_expiry_idx ON public.india_basket_handoffs (user_id, expires_at);
ALTER TABLE public.india_basket_handoffs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.india_basket_handoffs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.india_basket_handoffs TO authenticated;
GRANT ALL ON public.india_basket_handoffs TO service_role;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'india_basket_handoffs' AND policyname = 'Users read own basket handoffs'
  ) THEN
    CREATE POLICY "Users read own basket handoffs" ON public.india_basket_handoffs
      FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.india_basket_handoff_create(
  p_user_id uuid, p_plan jsonb, p_plan_hash text, p_form_action text, p_form_fields jsonb
) RETURNS TABLE (handoff_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_user_id IS NULL OR p_plan->>'broker' <> 'ZERODHA'
    OR p_plan->>'plan_id' IS NULL OR p_plan->>'expires_at' IS NULL
    OR (p_plan->>'expires_at')::timestamptz <= now()
    OR p_form_action <> 'https://kite.zerodha.com/connect/basket'
    OR p_form_fields->>'api_key' IS NULL OR p_form_fields->>'data' IS NULL THEN
    RAISE EXCEPTION 'Invalid or expired basket handoff';
  END IF;
  RETURN QUERY INSERT INTO public.india_basket_handoffs (
    user_id, plan_id, plan_hash, plan, form_action, form_fields, expires_at
  ) VALUES (
    p_user_id, p_plan->>'plan_id', p_plan_hash, p_plan, p_form_action, p_form_fields, (p_plan->>'expires_at')::timestamptz
  ) RETURNING id;
END;
$$;

CREATE OR REPLACE FUNCTION public.india_basket_handoff_consume(
  p_user_id uuid, p_handoff_id uuid, p_plan_hash text
) RETURNS TABLE (form_action text, form_fields jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN QUERY UPDATE public.india_basket_handoffs AS handoff
    SET consumed_at = now()
    WHERE handoff.id = p_handoff_id AND handoff.user_id = p_user_id
      AND handoff.plan_hash = p_plan_hash AND handoff.consumed_at IS NULL AND handoff.expires_at > now()
    RETURNING handoff.form_action, handoff.form_fields;
END;
$$;
REVOKE ALL ON FUNCTION public.india_basket_handoff_create(uuid, jsonb, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.india_basket_handoff_consume(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.india_basket_handoff_create(uuid, jsonb, text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.india_basket_handoff_consume(uuid, uuid, text) TO service_role;
