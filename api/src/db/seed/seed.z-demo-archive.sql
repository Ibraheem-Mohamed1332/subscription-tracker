INSERT INTO subscriptions (
  id, user_id, preset_id, name, category, status, billing_cycle, price_minor,
  current_period_end, billing_anchor_date, is_trial, trial_ends_at,
  post_trial_price_minor, post_trial_cycle, value_rating, canceled_at, created_at
) VALUES (
  '20000000-0000-4000-8000-000000000101',
  '10000000-0000-4000-8000-000000000001',
  NULL,
  'Disney+',
  'Entertainment',
  'canceled',
  'monthly',
  1599,
  CURRENT_DATE - 100,
  CURRENT_DATE - 130,
  FALSE,
  NULL,
  NULL,
  NULL,
  'unused',
  NOW() - INTERVAL '100 days',
  NOW() - INTERVAL '130 days'
)
ON CONFLICT (id) DO NOTHING;
