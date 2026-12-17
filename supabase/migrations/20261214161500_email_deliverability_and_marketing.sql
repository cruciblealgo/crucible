-- Email Deliverability, Suppression, Preferences, and Opt-In Marketing Subscribers
-- AWS RDS PostgreSQL compatible (no Supabase auth.users / auth.uid dependencies)
-- Supports 3-stream AWS SES routing (TRANSACTIONAL, UPDATES, PROMOTIONAL)

CREATE TABLE IF NOT EXISTS public.email_suppressions (
  email TEXT PRIMARY KEY,
  reason TEXT NOT NULL CHECK (reason IN ('HARD_BOUNCE', 'COMPLAINT', 'UNSUBSCRIBE_ALL', 'MANUAL')),
  source TEXT NOT NULL DEFAULT 'SES_SNS',
  bounce_type TEXT,
  diagnostic_code TEXT,
  sns_message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_suppressions_reason ON public.email_suppressions (reason);

CREATE TABLE IF NOT EXISTS public.email_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT,
  email TEXT NOT NULL UNIQUE,
  updates_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  promotional_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  preferred_market TEXT NOT NULL DEFAULT 'BOTH' CHECK (preferred_market IN ('US', 'INDIA', 'BOTH')),
  unsubscribed_all BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_preferences_user_id ON public.email_preferences (user_id) WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.marketing_subscribers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  source TEXT NOT NULL DEFAULT 'INBOUND_LEAD' CHECK (source IN ('INBOUND_LEAD', 'USER_SIGNUP', 'ADMIN_IMPORT')),
  preferred_market TEXT NOT NULL DEFAULT 'BOTH' CHECK (preferred_market IN ('US', 'INDIA', 'BOTH')),
  preferred_broker TEXT,
  consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  consent_timestamp TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'UNSUBSCRIBED', 'SUPPRESSED')),
  user_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_marketing_subscribers_status ON public.marketing_subscribers (status, consent_granted);

-- Add optional email & opt-in columns to leads table if it exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'leads'
  ) THEN
    ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS email TEXT;
    ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN NOT NULL DEFAULT FALSE;
  END IF;
END $$;
