-- ==========================================================================
-- user_broker_sessions: Proper session tracking per SEBI 24-hour mandate
-- ==========================================================================
CREATE TABLE IF NOT EXISTS public.user_broker_sessions (
  id               UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id          UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  broker           TEXT NOT NULL,
  broker_user_id   TEXT NOT NULL,          -- Broker's UCC / Client ID
  access_token     TEXT NOT NULL,          -- AES-256 encrypted via credential vault
  token_expires_at TIMESTAMPTZ NOT NULL,
  status           TEXT NOT NULL DEFAULT 'CONNECTED'
                   CHECK (status IN ('CONNECTED','CONNECTED_SANDBOX','EXPIRED','REVOKED','PENDING_RECONNECT')),
  totp_secret      TEXT,                   -- AES-256 encrypted, for auto-renewal (Angel/Kotak)
  is_sandbox       BOOLEAN DEFAULT FALSE,  -- TRUE when no real developer keys configured
  last_connected_at TIMESTAMPTZ DEFAULT NOW(),
  last_heartbeat_at TIMESTAMPTZ DEFAULT NOW(),
  metadata         JSONB DEFAULT '{}',
  created_at       TIMESTAMPTZ DEFAULT NOW(),
  updated_at       TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, broker)
);

-- RLS
ALTER TABLE public.user_broker_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own sessions" ON public.user_broker_sessions
  FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Service role full access sessions" ON public.user_broker_sessions
  FOR ALL USING (auth.role() = 'service_role');

-- Indexes
CREATE INDEX IF NOT EXISTS idx_user_broker_sessions_user ON public.user_broker_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_broker_sessions_status ON public.user_broker_sessions(status);
CREATE INDEX IF NOT EXISTS idx_user_broker_sessions_expiry ON public.user_broker_sessions(token_expires_at);

-- ==========================================================================
-- user_notification_prefs: Which channels user wants alerts on
-- ==========================================================================
CREATE TABLE IF NOT EXISTS public.user_notification_prefs (
  id                   UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id              UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  telegram_enabled     BOOLEAN DEFAULT FALSE,
  telegram_chat_id     TEXT,
  whatsapp_enabled     BOOLEAN DEFAULT FALSE,
  whatsapp_phone       TEXT,              -- E.164 format: +919876543210
  sms_enabled          BOOLEAN DEFAULT FALSE,
  sms_phone            TEXT,
  email_enabled        BOOLEAN DEFAULT TRUE,
  email_address        TEXT,
  -- Notification event toggles
  notify_order_executed         BOOLEAN DEFAULT TRUE,
  notify_session_expiring       BOOLEAN DEFAULT TRUE,   -- 8:30 AM reconnect alert
  notify_session_expired        BOOLEAN DEFAULT TRUE,
  notify_missed_trade           BOOLEAN DEFAULT TRUE,   -- MISSED_DUE_TO_AUTH
  notify_kill_switch            BOOLEAN DEFAULT TRUE,
  notify_strategy_paused        BOOLEAN DEFAULT TRUE,
  notify_loss_limit_reached     BOOLEAN DEFAULT TRUE,
  created_at           TIMESTAMPTZ DEFAULT NOW(),
  updated_at           TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.user_notification_prefs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own notification prefs" ON public.user_notification_prefs
  FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Service role full access notif" ON public.user_notification_prefs
  FOR ALL USING (auth.role() = 'service_role');

-- ==========================================================================
-- missed_trades: MISSED_DUE_TO_AUTH trade log
-- ==========================================================================
CREATE TABLE IF NOT EXISTS public.missed_trades (
  id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  strategy_id     TEXT,
  strategy_name   TEXT,
  broker          TEXT NOT NULL,
  symbol          TEXT NOT NULL,
  signal_type     TEXT NOT NULL,    -- BUY / SELL / ENTRY / EXIT
  quantity        INTEGER,
  price           NUMERIC,
  triggered_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason          TEXT NOT NULL DEFAULT 'MISSED_DUE_TO_AUTH'
                  CHECK (reason IN ('MISSED_DUE_TO_AUTH','MISSED_DUE_TO_KILL_SWITCH','MISSED_DUE_TO_LOSS_LIMIT','MISSED_DUE_TO_MARGIN')),
  session_expired_at TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.missed_trades ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own missed trades" ON public.missed_trades
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Service role full access missed" ON public.missed_trades
  FOR ALL USING (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_missed_trades_user ON public.missed_trades(user_id);
CREATE INDEX IF NOT EXISTS idx_missed_trades_triggered ON public.missed_trades(triggered_at DESC);

-- ==========================================================================
-- in_app_notifications: Inbox for in-app alerts
-- ==========================================================================
CREATE TABLE IF NOT EXISTS public.in_app_notifications (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,   -- 'RECONNECT_ALERT' | 'SESSION_EXPIRED' | 'MISSED_TRADE' | 'ORDER_EXECUTED' | 'KILL_SWITCH'
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  broker      TEXT,
  strategy_id TEXT,
  is_read     BOOLEAN DEFAULT FALSE,
  action_url  TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.in_app_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own notifications" ON public.in_app_notifications
  FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Service role full access notifs" ON public.in_app_notifications
  FOR ALL USING (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_in_app_notifs_user_unread ON public.in_app_notifications(user_id, is_read, created_at DESC);
