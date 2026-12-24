# Product & UX Specification

## Product Brief
Subscription Tracker is an Android-first mobile app for students, young professionals, and freelancers to record recurring subscriptions and free trials, understand normalized monthly spend, spot upcoming renewal or trial exceptions, and make informed keep-or-cancel decisions before charges hit.

- **Backend Authority:** Money math, trial-to-paid conversions, renewal advancement, dashboard totals/exceptions, reminder eligibility/deduplication, and estimated savings calculations.
- **Mobile Client Role:** Collect user input, manage selected subscription IDs in the interactive savings simulator, and render server responses.

## Scope & Tiers
### Tier 1 — Must Ship (Core)
- Account registration and login with Argon2id password hashing and refresh-token rotation with reuse detection.
- Subscription CRUD (paid monthly/yearly subscriptions and free trials with post-trial price and cycle).
- Categories (`VARCHAR(40)` validated strings) and `Active` / `Paused` status toggle.
- Dashboard summary (monthly total, annualized total, separate trial potential spend, category breakdown, and exception buckets).
- Curated preset catalog picker (no prefilled prices) and custom subscription entry.
- In-app reminders/alerts and Docker-backed API deployment.

### Tier 2 — Should Ship (Decision Loop)
- Value rating (`essential`, `occasional`, `unused`, nullable/unrated by default).
- Interactive savings simulator (`monthly_savings_minor`, `annual_savings_minor`, `remaining_monthly_spend_minor`).
- External cancellation links/guidance (never contacting external providers automatically).
- Canceled archive with dynamically computed `estimated_cumulative_savings_minor` (explicitly labeled as an estimate).
- Push notifications on Android if the push spike passes on schedule.

### Tier 3 — Cut First Under Pressure
- Extra savings breakdown variants beyond the single estimated cumulative figure.
- Extra chart polish if needed.
- Push notifications if the push spike is not working on a physical device/emulator by the day-4 gate (falling back to in-app alerts).

### Explicitly Out of Scope (MVP)
- Bank account linking, transaction history ingestion, or email receipt parsing.
- Multi-currency FX conversion (currency is chosen once at sign-up and immutable in MVP).
- Family/shared cost splitting, price-hike detection, password reset, social login, account deletion, and iOS/web clients.

## Tab Navigation
Four tabs: **Home**, **Subs**, **Insights**, **Settings**. **Alerts** are opened from the bell (not a tab). **Archive** is reached from Settings (not a separate tab). Auth screens sit outside the authenticated tab area.

## Frozen 8-Screen Mobile Set
1. **Auth** (Sign in / Register) — unauthenticated entry
2. **Dashboard** → Home tab (Hero spend summary, exception buckets, category breakdown)
3. **Add / Edit** → Subs tab (With preset catalog picker and paid vs. trial mode)
4. **Subscription Detail** → Subs tab (Terms, rating, pause/resume, cancel action, external cancel link/guidance)
5. **Simulator** → Insights tab (Toggle subscriptions to preview monthly & annual savings)
6. **Archive** → from Settings (Canceled subscriptions with estimated savings)
7. **Alerts** → from the bell (In-app reminders with `keep` and `cancel` actions)
8. **Settings** → Settings tab (Account profile, timezone, currency display, device/notification info)

## Core UX Principles & Copy Guardrails
- **Pre-Charge Decisions:** Prioritize upcoming renewals and expiring trials over static inventory lists.
- **Fast Capture:** Target `<= 20s` for adding from a preset and `<= 45s` for custom entries; do not prefill prices on presets.
- **Honest Estimates & Non-Judgmental Tone:** Label savings and normalized annual/monthly equivalents as estimates/approximations without guilt-inducing language.
- **Explicit Pause Disclaimer:** Display clear copy that pausing a subscription in the app only pauses tracking/reminders and **does not pause provider billing**.
- **Safe Cancellation Flow:** Opening a provider cancellation URL or guidance never auto-cancels in the app; app cancellation (`POST /api/v1/subscriptions/{id}/cancel`) updates only the user's tracking archive.
- **Resilient Screen States:** Every screen handles loading, empty, error, and offline/permission-denied states cleanly.

## Cut Triggers
- **Push not working on device/emulator by end of Day 4:** Ship in-app alerts only while keeping the reminder job and `reminders` table.
- **Core loop not working end-to-end by end of Day 5:** Focus strictly on stabilizing add -> remind -> cancel loop.
- **Fewer than 15 verified cancel links by Day 5:** Ship verified links only; show safe manual guidance where `cancel_url` is `null`.
- **API deployment not live by end of Day 6:** Halt new feature work and focus on deployment/smoke verification.
- **AI-generated screen fails integration review twice:** Simplify screen spec and regenerate once rather than rewriting manually.

## Stage 1 Simulated Research Summary (E0 Stand-In Data)
> **Disclosure:** Primary user interviews were replaced by a simulated stand-in dataset (`S01`–`S06`, evidence level `E0`) derived from initial hypotheses to keep pre-coding moving. All simulated observations are assumptions to be validated with real users and must never be cited as real participant quotes or statistics.

- **Key Design Inputs Drawn from Simulation:**
  - Users miss forgotten trials and annual renewals when tracking is scattered or unprompted, supporting dedicated trial fields and pre-charge alerts.
  - Some users resist labeling active subscriptions as `unused`, so the savings simulator allows selecting subscriptions directly rather than depending solely on value ratings.
  - Fast preset capture and explicit `keep` / `cancel` actions on alerts address drop-off during pre-charge decisions.