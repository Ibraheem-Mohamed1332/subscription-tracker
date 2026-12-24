# Subscription Tracker REST API Contract (`/api/v1`)

## Global Conventions
- **Base Path:** `/api/v1` (`http://localhost:3000/api/v1` locally).
- **Content Type:** `application/json` (empty body on `204 No Content`).
- **Field Naming:** `snake_case` across JSON requests and responses.
- **Dates & Money:** UTC ISO-8601 strings with `Z` suffix for instants; `YYYY-MM-DD` for local calendar dates; non-negative integers in minor units (`<= Number.MAX_SAFE_INTEGER`) for money.
- **Auth Headers:** Public routes require no token; refresh routes accept a refresh token in the request body; protected routes require `Authorization: Bearer <access_token>`.

## Frozen Error Envelope
All error responses (`400`, `401`, `403`, `404`, `409`, `422`, `429`, `500`) return:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable summary.",
    "details": [
      { "field": "price_minor", "message": "Must be a non-negative integer." }
    ],
    "request_id": "00000000-0000-4000-8000-000000000000"
  }
}
```
Common error codes: `BAD_REQUEST` (`400`), `UNAUTHENTICATED` / `INVALID_TOKEN` / `INVALID_CREDENTIALS` / `INVALID_REFRESH_TOKEN` / `REFRESH_TOKEN_REUSE` (`401`), `FORBIDDEN` (`403`), `RESOURCE_NOT_FOUND` / `PRESET_NOT_FOUND` (`404`), `EMAIL_ALREADY_EXISTS` / `STATE_CONFLICT` (`409`), `VALIDATION_ERROR` (`422`), `RATE_LIMITED` (`429`), `INTERNAL_ERROR` (`500`).

## Endpoints

### Health & Presets
- `GET /api/v1/health` (Public, `200`): Returns `{ "status": "ok", "timestamp": "<ISO-8601 UTC>" }`.
- `GET /api/v1/presets` (Public, `200`): Query params `category?`, `search?`, `limit?` (`1..50`, default `20`). Returns `{ "data": [Preset] }`.

### Auth & Profile
- `POST /api/v1/auth/register` (Public, `201`): Body `{ "email", "password", "currency_code", "timezone", "display_name"? }`. `display_name` is optional, trimmed, non-empty, and at most 80 characters. Returns `{ "user", "access_token", "refresh_token", "token_type": "Bearer", "expires_in" }`.
- `POST /api/v1/auth/login` (Public, `200`): Body `{ "email", "password" }`. Returns `{ "user", "access_token", "refresh_token", "token_type": "Bearer", "expires_in" }`.
- `POST /api/v1/auth/refresh` (Refresh token, `200`): Body `{ "refresh_token" }`. Rotates session and returns `{ "access_token", "refresh_token", "token_type": "Bearer", "expires_in" }`.
- `POST /api/v1/auth/logout` (Refresh token, `204`): Body `{ "refresh_token" }`. Revokes session idempotently.
- `GET /api/v1/auth/me` (Access token, `200`): Returns sanitized user `{ "id", "email", "display_name", "currency_code", "timezone", "created_at" }`, where `display_name` is a string or `null`.
- `PATCH /api/v1/auth/me` (Access token, `200`): Body `{ "timezone?", "display_name?" }`. `display_name` is trimmed, non-empty, and at most 80 characters. `currency_code` is immutable after registration. Returns updated user.

### Subscriptions, Simulator & Archive
- `GET /api/v1/subscriptions` (Access token, `200`): Query `status?`, `category?`, `is_trial?`, `value_rating?`, `limit?`, `cursor?` (excludes `canceled` unless `status=canceled`). Returns `{ "data": [Subscription], "pagination": { "next_cursor", "has_more" } }`.
- `POST /api/v1/subscriptions` (Access token, `201`): Discriminated union on `is_trial`. Paid payloads include `billing_cycle`, `price_minor`, and `current_period_end`; the server initializes `billing_anchor_date` from `current_period_end`. Trial payloads include `trial_ends_at`, `post_trial_price_minor`, and `post_trial_cycle`, and do not include `current_period_end`; the server derives both `current_period_end` and `billing_anchor_date` from the local date of `trial_ends_at` in the user's timezone.
- `GET /api/v1/subscriptions/{id}` (Access token, `200`): Returns `Subscription` or `404`.
- `PATCH /api/v1/subscriptions/{id}` (Access token, `200`): Partial update of mutable fields while preserving paid/trial invariants. When a trial's `trial_ends_at` changes, the server re-derives its `current_period_end` and `billing_anchor_date` from the new local trial-end date.
- `PATCH /api/v1/subscriptions/{id}/status` (Access token, `200`): Body `{ "status": "active" | "paused" }`. Rejects invalid transitions with `409 STATE_CONFLICT`. Trials cannot be paused or resumed.
- `POST /api/v1/subscriptions/{id}/cancel` (Access token, `200`): Archives a paid subscription or trial (`status = "canceled"`, `canceled_at` set) idempotently. Returns `{ "subscription", "archive": { "estimated_cumulative_savings_minor", "currency_code", "estimate_as_of" } }`, where `estimate_as_of` is the UTC evaluation instant.
- `DELETE /api/v1/subscriptions/{id}` (Access token, `204`): Hard-deletes an owned record for cleanup; missing/foreign returns `404`.
- `GET /api/v1/subscriptions/archive` (Access token, `200`): Returns `{ "data": [{ "subscription", "savings": { "estimated_cumulative_savings_minor", "currency_code", "estimate_as_of" } }] }`, with no pagination, ordered by `canceled_at DESC, id DESC`.
- `POST /api/v1/subscriptions/simulator` (Access token, `200`): Body `{ "subscription_ids": ["<uuid>"] }` with 1–100 unique UUIDs. Only active paid subscriptions are eligible. Duplicate IDs return `422 VALIDATION_ERROR`; unknown or foreign IDs return the same `404 RESOURCE_NOT_FOUND`; owned paused, canceled, or trial IDs return `409 STATE_CONFLICT`. Returns `{ "selected_count", "currency_code", "monthly_savings_minor", "annual_savings_minor", "remaining_monthly_spend_minor" }`, with `annual_savings_minor = monthly_savings_minor * 12`.

### Dashboard, Reminders & Devices
- `GET /api/v1/dashboard` (Access token, `200`): Returns `{ "currency_code", "summary", "categories", "exceptions" }` scoped to the authenticated user's `user_id` and immutable `currency_code` (subscriptions inherit the user's currency; monetary amounts are integer minor units):
  - `summary`: `{ "monthly_spend_minor", "annualized_spend_minor", "potential_monthly_spend_minor", "potential_annualized_spend_minor", "active_count", "trial_count" }` normalized by billing cycle (active paid for current spend; active paid + active trial for potential spend; excluding `canceled`). `active_count` is the count of active paid subscriptions and `trial_count` is the count of active trial subscriptions.
  - `categories`: Array of `{ "category", "monthly_spend_minor" }` in deterministic order.
  - `exceptions`: `{ "expiring_trials": [Subscription], "upcoming_renewals": [Subscription], "low_value_subscriptions": [Subscription] }`. Upcoming renewals use the inclusive user's-local-calendar-date range `[today, today + 7 days]`, matching the 7-day renewal reminder window; expiring trials use the time-based range `[now, now + 7 days)`. Paused and canceled subscriptions are excluded from both exception lists.
- `GET /api/v1/reminders` (Access token, `200`): Query `unread_only?`, `limit?`, `cursor?`. Returns `{ "data": [Reminder], "pagination": { "next_cursor", "has_more" } }`.
- `POST /api/v1/reminders/{id}/read` (Access token, `200`): Idempotently marks `read_at` and returns `{ "id", "read_at" }`.
- `POST /api/v1/reminders/{id}/action` (Access token, `200`): Body `{ "action": "keep" | "cancel" }`. Returns `{ "reminder", "subscription" }`.
- `GET /api/v1/devices` (Access token, `200`): Returns `{ "data": [Device] }`.
- `POST /api/v1/devices` (Access token, `200` or `201`): Body `{ "device_id", "platform", "push_token" }`. Upserts device token for authenticated user and returns sanitized `Device`.
- `DELETE /api/v1/devices/{deviceId}` (Access token, `204`): Removes/deactivates owned device registration.

## Savings Estimate
`estimated_cumulative_savings_minor` estimates charges skipped; it is computed at read time and never stored. For a paid subscription, effective terms are `(price_minor, billing_cycle, billing_anchor_date)`. For a trial, they are `(post_trial_price_minor, post_trial_cycle, anchor)`, where `anchor` is the local date of `trial_ends_at` in the user's timezone. Let `charge_date_k` be the anchor advanced by `k` whole billing cycles directly from the original anchor for each integer `k >= 0`, clamping to month end while preserving the original anchor day (for example, Jan 31 -> Feb 28/29 -> Mar 31; yearly Feb 29 -> Feb 28 in non-leap years). Then:

`estimated_cumulative_savings_minor = sum(effective_price_minor for each k >= 0 where canceled_local_date < charge_date_k <= today_local)`

Both dates use the user's timezone. A charge on the cancellation date is not counted. Yearly subscriptions therefore have zero estimated savings until their next renewal date passes.