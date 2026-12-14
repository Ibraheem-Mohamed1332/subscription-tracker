# Architecture & ERD

## System Architecture
Subscription Tracker uses a client-server architecture with a **Node.js + Express + TypeScript + Zod** backend API (`/api/v1`), **PostgreSQL 17** database, and an **Expo + React Native (TypeScript)** Android-first client.

- **Contract Authority:** Backend Zod schemas validate incoming payloads and enforce domain invariants; the REST API contract and Zod schemas define the shared contract for client integration.
- **Server-Owned State & Math:** All spending aggregations, exception lists, trial-to-paid conversions, renewal advancements, reminder deduplication, and simulator/archive calculations are computed on the server.

## Seven-Table Relational Model (`001_init.sql`)
1. **`users`**: Root account record (`id`, `email` normalized lowercase, `password_hash` Argon2id, immutable `currency_code` ISO 4217, IANA `timezone`, timestamps).
2. **`refresh_sessions`**: Rotating and revocable refresh sessions (`id`, `user_id`, `family_id`, `parent_session_id`, `token_hash` 32-byte `BYTEA`, `expires_at`, `last_used_at`, `revoked_at`, `revoke_reason` in `logout | rotated | reuse_detected | admin`, `created_at`).
3. **`service_presets`**: Global curated templates (`id`, `slug`, `name`, `icon`, `category`, `cancel_url`, `last_verified_date`, `is_active`, timestamps) with no prices.
4. **`subscriptions`**: User-owned subscriptions and trials (`id`, `user_id`, `preset_id`, `name`, `category`, `notes`, `cancel_url_override`, `status` in `active | paused | canceled`, `billing_cycle`, `price_minor`, `current_period_end`, `billing_anchor_date`, `is_trial`, `trial_ends_at`, `post_trial_price_minor`, `post_trial_cycle`, `value_rating`, `canceled_at`, timestamps).
5. **`reminders`**: Deduplicated logical reminders/alerts (`id`, `subscription_id`, `reminder_type` in `trial_48h | trial_24h | renewal_7d | renewal_2d | renewal_1d`, `target_cycle_date`, `scheduled_at`, `status` in `pending | delivered | canceled`, `delivered_at`, `read_at`, `canceled_at`, timestamps).
6. **`device_tokens`**: Registered push destinations (`id`, `user_id`, `device_id`, `platform`, `push_token`, `is_active`, `last_seen_at`, `invalidated_at`, timestamps).
7. **`reminder_deliveries`**: Per-reminder, per-device delivery tracking (`id`, `reminder_id`, `device_token_id`, `status` in `pending | accepted | permanent_failure`, `attempt_count`, `next_attempt_at`, `last_attempt_at`, `accepted_at`, `last_error_code`, timestamps).

## Key Foreign Keys & Invariants
- **Cascades:** Deleting a `user` cascades to `refresh_sessions`, `subscriptions`, and `device_tokens`. Deleting a `service_preset` sets `subscriptions.preset_id = NULL` (`ON DELETE SET NULL`). Deleting a `subscription` cascades to `reminders`, which with `device_tokens` cascade to `reminder_deliveries`.
- **Paid vs. Trial Shape:** Paid records (`is_trial = false`) populate `billing_cycle`, `price_minor`, `current_period_end`, and `billing_anchor_date` while keeping trial fields `NULL`. Trial records (`is_trial = true`) populate `trial_ends_at`, `post_trial_price_minor`, and `post_trial_cycle` while keeping paid billing fields `NULL`. Their `current_period_end` and `billing_anchor_date` are `NOT NULL` and server-derived from the local date of `trial_ends_at` in the user's timezone; both are re-derived whenever `trial_ends_at` changes. Trial status may be `active` or `canceled`, never `paused`. The current database check allows only active trials; a new migration must relax it before trial cancellation is enabled.
- **Cancel vs. Delete:** Canceling sets `status = 'canceled'` and `canceled_at` to preserve history in the archive. Hard `DELETE` is for accidental-entry cleanup only.
- **Reminder Deduplication:** Enforced via `UNIQUE (subscription_id, reminder_type, target_cycle_date)` and `UNIQUE (reminder_id, device_token_id)` for deliveries.
- **Revocation Pair Check:** In `refresh_sessions`, either both `revoked_at` and `revoke_reason` are `NULL` or both are non-`NULL`.

## Monetary & Lifecycle Rules
- **Monthly Equivalent:** `price_minor` for monthly plans; integer half-up rounding `(price_minor + 6) / 12` (or floor division of `(monthly_equivalent * 12)`) for yearly-to-monthly normalization.
- **Annualized Spend:** Deterministic integer calculation (`monthly_spend_minor * 12` for active paid subscriptions) so dashboard monthly and annual figures stay consistent.
- **Archive Savings:** Dynamically computed on read as an estimate (`estimated_cumulative_savings_minor`) of charges skipped; never stored as a separate ledger or claimed as verified cash savings. For paid subscriptions use `(price_minor, billing_cycle, billing_anchor_date)`; for trials use `(post_trial_price_minor, post_trial_cycle, local date of trial_ends_at in the user's timezone)`. Generate each charge date by advancing `k >= 0` whole cycles directly from the original anchor, clamping to month end while preserving its day (Jan 31 -> Feb 28/29 -> Mar 31; yearly Feb 29 -> Feb 28 in non-leap years). Sum the effective price for each charge date satisfying `canceled_local_date < charge_date_k <= today_local`, with both dates in the user's timezone. A charge on the cancellation date is excluded; yearly plans save zero until their next renewal passes.

## ADR-001: Mobile Stack Selection
- **Decision:** React Native with **Expo** and **TypeScript** for Android-first development (using a development build when testing push notifications on a Play-services Android emulator).
- **Rationale:** Matches JavaScript/TypeScript fluency, shares types/contracts cleanly with the TypeScript backend, and enables rapid AI-assisted screen generation under structured review.