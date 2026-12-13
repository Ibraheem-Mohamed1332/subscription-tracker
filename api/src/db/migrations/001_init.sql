CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  currency_code CHAR(3) NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
  timezone VARCHAR(64) NOT NULL DEFAULT 'UTC' CHECK (length(trim(timezone)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_users_email_normalized CHECK (email = lower(trim(email)) AND length(email) > 3)
);

CREATE TABLE IF NOT EXISTS refresh_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id UUID NOT NULL,
  parent_session_id UUID UNIQUE REFERENCES refresh_sessions(id) ON DELETE SET NULL,
  token_hash BYTEA NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoke_reason VARCHAR(32),
  CONSTRAINT ck_refresh_sessions_parent_not_self CHECK (parent_session_id IS NULL OR parent_session_id <> id),
  CONSTRAINT ck_refresh_sessions_expiry CHECK (expires_at > created_at),
  CONSTRAINT ck_refresh_sessions_revoke_pair CHECK (
    (revoked_at IS NULL AND revoke_reason IS NULL) OR
    (revoked_at IS NOT NULL AND revoke_reason IN ('logout', 'rotated', 'reuse_detected', 'admin'))
  )
);

CREATE TABLE IF NOT EXISTS service_presets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(100) NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name VARCHAR(120) NOT NULL,
  icon TEXT NOT NULL,
  category VARCHAR(80) NOT NULL,
  cancel_url TEXT CHECK (cancel_url IS NULL OR cancel_url LIKE 'https://%'),
  last_verified_date DATE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_service_presets_verification_pair CHECK (
    (cancel_url IS NULL AND last_verified_date IS NULL) OR
    (cancel_url IS NOT NULL AND last_verified_date IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preset_id UUID REFERENCES service_presets(id) ON DELETE SET NULL,
  name VARCHAR(120) NOT NULL,
  category VARCHAR(80) NOT NULL,
  notes TEXT,
  cancel_url_override TEXT CHECK (cancel_url_override IS NULL OR cancel_url_override LIKE 'https://%'),
  status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'canceled')),
  billing_cycle VARCHAR(16) CHECK (billing_cycle IN ('monthly', 'yearly')),
  price_minor BIGINT CHECK (price_minor >= 0),
  current_period_end DATE NOT NULL,
  billing_anchor_date DATE NOT NULL,
  is_trial BOOLEAN NOT NULL DEFAULT FALSE,
  trial_ends_at TIMESTAMPTZ,
  post_trial_price_minor BIGINT CHECK (post_trial_price_minor >= 0),
  post_trial_cycle VARCHAR(16) CHECK (post_trial_cycle IN ('monthly', 'yearly')),
  value_rating VARCHAR(16) CHECK (value_rating IN ('essential', 'occasional', 'unused')),
  canceled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_subscriptions_trial_paid_shape CHECK (
    (is_trial = TRUE AND status = 'active' AND trial_ends_at IS NOT NULL
      AND post_trial_price_minor IS NOT NULL AND post_trial_cycle IS NOT NULL
      AND billing_cycle IS NULL AND price_minor IS NULL) OR
    (is_trial = FALSE AND trial_ends_at IS NULL AND post_trial_price_minor IS NULL
      AND post_trial_cycle IS NULL AND billing_cycle IS NOT NULL AND price_minor IS NOT NULL)
  ),
  CONSTRAINT ck_subscriptions_period_order CHECK (is_trial = TRUE OR current_period_end >= billing_anchor_date),
  CONSTRAINT ck_subscriptions_canceled_at CHECK (
    (status = 'canceled' AND canceled_at IS NOT NULL) OR
    (status <> 'canceled' AND canceled_at IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  reminder_type VARCHAR(16) NOT NULL CHECK (reminder_type IN ('trial_48h', 'trial_24h', 'renewal_7d', 'renewal_2d', 'renewal_1d')),
  target_cycle_date DATE NOT NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'canceled')),
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  canceled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_reminders_subscription_type_cycle UNIQUE (subscription_id, reminder_type, target_cycle_date),
  CONSTRAINT ck_reminders_state_timestamps CHECK (
    (status = 'pending' AND delivered_at IS NULL AND canceled_at IS NULL) OR
    (status = 'delivered' AND delivered_at IS NOT NULL AND canceled_at IS NULL) OR
    (status = 'canceled' AND canceled_at IS NOT NULL AND delivered_at IS NULL)
  ),
  CONSTRAINT ck_reminders_read_after_delivery CHECK (read_at IS NULL OR (status = 'delivered' AND read_at >= delivered_at))
);

CREATE TABLE IF NOT EXISTS device_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id UUID NOT NULL,
  platform VARCHAR(16) NOT NULL CHECK (platform IN ('android')),
  push_token TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_seen_at TIMESTAMPTZ,
  invalidated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_device_tokens_user_device UNIQUE (user_id, device_id),
  CONSTRAINT ck_device_tokens_active_invalidated CHECK (
    (is_active = TRUE AND invalidated_at IS NULL) OR (is_active = FALSE AND invalidated_at IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS reminder_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reminder_id UUID NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
  device_token_id UUID NOT NULL REFERENCES device_tokens(id) ON DELETE CASCADE,
  status VARCHAR(24) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'permanent_failure')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_attempt_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  last_error_code VARCHAR(100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_reminder_deliveries_reminder_device UNIQUE (reminder_id, device_token_id),
  CONSTRAINT ck_reminder_deliveries_accepted_at CHECK (
    (status = 'accepted' AND accepted_at IS NOT NULL) OR (status <> 'accepted' AND accepted_at IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_refresh_sessions_user_id ON refresh_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_sessions_family_id ON refresh_sessions(family_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user_status ON subscriptions(user_id, status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_active_period_end ON subscriptions(current_period_end) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_reminders_pending_scheduled_at ON reminders(scheduled_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_device_tokens_active_user ON device_tokens(user_id) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_reminder_deliveries_pending_attempt ON reminder_deliveries(next_attempt_at) WHERE status = 'pending';

DROP TRIGGER IF EXISTS trg_users_set_updated_at ON users;
CREATE TRIGGER trg_users_set_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_refresh_sessions_set_updated_at ON refresh_sessions;
CREATE TRIGGER trg_refresh_sessions_set_updated_at BEFORE UPDATE ON refresh_sessions FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_service_presets_set_updated_at ON service_presets;
CREATE TRIGGER trg_service_presets_set_updated_at BEFORE UPDATE ON service_presets FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_subscriptions_set_updated_at ON subscriptions;
CREATE TRIGGER trg_subscriptions_set_updated_at BEFORE UPDATE ON subscriptions FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_reminders_set_updated_at ON reminders;
CREATE TRIGGER trg_reminders_set_updated_at BEFORE UPDATE ON reminders FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_device_tokens_set_updated_at ON device_tokens;
CREATE TRIGGER trg_device_tokens_set_updated_at BEFORE UPDATE ON device_tokens FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_reminder_deliveries_set_updated_at ON reminder_deliveries;
CREATE TRIGGER trg_reminder_deliveries_set_updated_at BEFORE UPDATE ON reminder_deliveries FOR EACH ROW EXECUTE FUNCTION set_updated_at();
