INSERT INTO service_presets (slug, name, icon, category, cancel_url, last_verified_date) VALUES
  ('netflix', 'Netflix', 'netflix', 'Entertainment', NULL, NULL),
  ('spotify', 'Spotify', 'spotify', 'Entertainment', NULL, NULL),
  ('youtube-premium', 'YouTube Premium', 'youtube', 'Entertainment', NULL, NULL),
  ('disney-plus', 'Disney+', 'disney', 'Entertainment', NULL, NULL),
  ('amazon-prime', 'Amazon Prime', 'amazon', 'Shopping', NULL, NULL),
  ('microsoft-365', 'Microsoft 365', 'microsoft', 'Productivity', 'https://account.microsoft.com/services', CURRENT_DATE),
  ('google-one', 'Google One', 'google', 'Productivity', NULL, NULL),
  ('icloud-plus', 'iCloud+', 'apple', 'Productivity', NULL, NULL),
  ('dropbox', 'Dropbox', 'dropbox', 'Productivity', NULL, NULL),
  ('adobe-creative-cloud', 'Adobe Creative Cloud', 'adobe', 'Productivity', NULL, NULL),
  ('chatgpt-plus', 'ChatGPT Plus', 'openai', 'Productivity', NULL, NULL),
  ('headspace', 'Headspace', 'headspace', 'Health & Fitness', 'https://www.headspace.com/subscriptions', CURRENT_DATE),
  ('duolingo-super', 'Duolingo Super', 'duolingo', 'Education', NULL, NULL),
  ('strava', 'Strava', 'strava', 'Health & Fitness', NULL, NULL),
  ('canva-pro', 'Canva Pro', 'canva', 'Productivity', NULL, NULL),
  ('playstation-plus', 'PlayStation Plus', 'playstation', 'Gaming', NULL, NULL),
  ('xbox-game-pass', 'Xbox Game Pass', 'xbox', 'Gaming', NULL, NULL),
  ('hulu', 'Hulu', 'hulu', 'Entertainment', NULL, NULL),
  ('paramount-plus', 'Paramount+', 'paramount', 'Entertainment', NULL, NULL),
  ('notion', 'Notion', 'notion', 'Productivity', NULL, NULL),
  ('figma', 'Figma', 'figma', 'Productivity', NULL, NULL)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  icon = EXCLUDED.icon,
  category = EXCLUDED.category,
  cancel_url = EXCLUDED.cancel_url,
  last_verified_date = EXCLUDED.last_verified_date,
  is_active = TRUE;

INSERT INTO users (id, email, password_hash, currency_code, timezone) VALUES
  ('10000000-0000-4000-8000-000000000001', 'demo@subscription-tracker.local', '$argon2id$v=19$m=65536,t=3,p=4$V9ncj0PwZXoSy21/NsSHIw$8+Efhkb6ytRYO3bt0Bw19MTwf2mEft6he/zztCgk4Ac', 'USD', 'Africa/Cairo')
ON CONFLICT (email) DO NOTHING;

INSERT INTO subscriptions (
  id, user_id, preset_id, name, category, status, billing_cycle, price_minor,
  current_period_end, billing_anchor_date, is_trial, trial_ends_at,
  post_trial_price_minor, post_trial_cycle, value_rating, canceled_at
) VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', (SELECT id FROM service_presets WHERE slug = 'spotify'), 'Spotify', 'Entertainment', 'active', 'monthly', 1099, CURRENT_DATE + 25, CURRENT_DATE + 1, FALSE, NULL, NULL, NULL, 'essential', NULL),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', (SELECT id FROM service_presets WHERE slug = 'netflix'), 'Netflix', 'Entertainment', 'active', 'yearly', 15999, CURRENT_DATE + 180, CURRENT_DATE - 185, FALSE, NULL, NULL, NULL, 'occasional', NULL),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', (SELECT id FROM service_presets WHERE slug = 'chatgpt-plus'), 'ChatGPT Plus Trial', 'Productivity', 'active', NULL, NULL, CURRENT_DATE + 14, CURRENT_DATE, TRUE, NOW() + INTERVAL '14 days', 2000, 'monthly', 'essential', NULL),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', (SELECT id FROM service_presets WHERE slug = 'google-one'), 'Google One', 'Productivity', 'paused', 'monthly', 299, CURRENT_DATE + 10, CURRENT_DATE, FALSE, NULL, NULL, NULL, 'occasional', NULL),
  ('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', (SELECT id FROM service_presets WHERE slug = 'adobe-creative-cloud'), 'Adobe Creative Cloud', 'Productivity', 'canceled', 'monthly', 5499, CURRENT_DATE + 5, CURRENT_DATE - 25, FALSE, NULL, NULL, NULL, 'unused', NOW()),
  ('20000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', NULL, 'Local News', 'Other', 'active', 'monthly', 499, CURRENT_DATE + 12, CURRENT_DATE, FALSE, NULL, NULL, NULL, 'essential', NULL)
ON CONFLICT (id) DO NOTHING;
