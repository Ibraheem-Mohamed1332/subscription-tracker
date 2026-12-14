ALTER TABLE subscriptions
  DROP CONSTRAINT IF EXISTS ck_subscriptions_trial_paid_shape;

ALTER TABLE subscriptions
  ADD CONSTRAINT ck_subscriptions_trial_paid_shape CHECK (
    (is_trial = TRUE AND status IN ('active', 'canceled') AND trial_ends_at IS NOT NULL
      AND post_trial_price_minor IS NOT NULL AND post_trial_cycle IS NOT NULL
      AND billing_cycle IS NULL AND price_minor IS NULL) OR
    (is_trial = FALSE AND trial_ends_at IS NULL AND post_trial_price_minor IS NULL
      AND post_trial_cycle IS NULL AND billing_cycle IS NOT NULL AND price_minor IS NOT NULL)
  );
