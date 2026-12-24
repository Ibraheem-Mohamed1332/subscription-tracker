# Mobile User Flows

**Status:** Draft for review  
**Platform:** Android-first (Expo + React Native + TypeScript)  
**API authority:** `docs/rest-api-contract.md`  
**Related references:** `01-mobile-architecture.md`, `02-feature-breakdown.md`, `docs/prd-acceptance-criteria.md`, `docs/architecture-erd.md`

## 1. Purpose and rules

This document defines the functional journeys and navigation transitions for the mobile MVP. It does not prescribe visual styling, layout, typography, branding, or animation. Those belong to the later Figma design handoff.

- The API is rooted at `/api/v1`; endpoint paths below include that prefix.
- The backend owns subscription lifecycle rules, eligibility, monetary calculations, dashboard aggregation, exception classification, reminder state, and archive estimates.
- The client collects intent, validates for usability, displays server results, and manages transient interaction state. It must not recreate authoritative business calculations.
- A tracker action is not a provider-side billing action. In-app pause only changes tracker state; in-app cancel archives the tracker record; neither proves the provider stopped billing.
- Use the authenticated user's immutable currency and IANA timezone. Do not offer currency conversion or currency editing.
- Preserve the distinction between UTC instants and user-local calendar dates. The API contract defines exact fields and shapes; do not infer payload fields from labels in this document.
- Every user-owned resource is scoped by the backend to the authenticated user. Treat a not-found response as not found; do not reveal whether another user's record exists.

## 2. Navigation model (functional)

The app needs these destinations; final tab placement and visual hierarchy are deliberately deferred to Figma:

- **Dashboard:** spend summary and exception buckets.
- **Subscriptions:** active/paused list, create flow, and subscription detail/edit.
- **Simulator:** temporary selection and server-calculated savings result.
- **Reminders:** in-app reminder list and supported reminder actions.
- **Archive:** canceled tracker records and estimated savings.
- **Settings:** minimal account/device information and sign-out.

Authentication routes are outside the authenticated navigation area. Deep links from a push notification, if push delivery becomes available, must resolve to a valid reminder or subscription destination and handle stale targets safely.

## 3. Authentication

### 3.1 Registration

1. User opens the unauthenticated entry route and chooses account creation.
2. Collect display name, email, password, and currency code; determine the IANA timezone from the device.
3. Submit `POST /api/v1/auth/register`.
4. On success, securely persist the returned access and refresh tokens, initialize the authenticated session, and route into the app.
5. On validation or duplicate-email errors, retain safe form state and show the API error in context. Do not expose sensitive values in logs or analytics.

**Contract:** 201 response includes user, access token, refresh token, token type, and expiry. Registration requires currency and timezone; currency is immutable after registration.

### 3.2 Login and session restoration

1. User submits email and password to `POST /api/v1/auth/login`.
2. On success, persist tokens securely and enter the authenticated app.
3. On app launch, resolve stored session state before rendering protected content.
4. When an access token needs renewal, submit the refresh token to `POST /api/v1/auth/refresh`; persist the rotated token pair.
5. If refresh fails or the session is invalid, clear credentials and user-scoped cached data, then route to sign-in.

Do not assume refresh tokens are reusable: the backend rotates them and detects reuse.

### 3.3 Logout

1. User chooses sign-out in Settings.
2. Submit `POST /api/v1/auth/logout` with the refresh token.
3. Clear local credentials and all user-scoped query cache; return to the unauthenticated route.
4. Local sign-out must still complete safely if the server session is already invalid.

### 3.4 Current account

- `GET /api/v1/auth/me` supplies the sanitized account record, including `display_name` (string or `null`).
- `PATCH /api/v1/auth/me` supports timezone and display-name updates. Do not expose email or currency editing; display names are trimmed, non-empty, and at most 80 characters.

## 4. Subscription management

### 4.1 List and discovery

1. Enter Subscriptions.
2. Fetch `GET /api/v1/subscriptions`.
3. Default list behavior excludes canceled records. Use supported query filters and cursor pagination when needed; do not assume one response contains every record.
4. Display paid and trial records with clear status and billing context. Canceled records belong in Archive.
5. Support loading, empty, retryable error, and pagination states.

### 4.2 Preset selection and custom entry

1. User chooses Add.
2. Optionally fetch `GET /api/v1/presets`; the endpoint supports category, search, and bounded limit query parameters.
3. Selecting a preset prefills only catalog metadata returned by the API. Presets do not supply a price.
4. User can bypass presets and enter a custom service.
5. Continue to the appropriate paid or trial form.

If presets fail or return no useful match, custom entry must remain available. Do not invent preset identifiers, icons, cancellation URLs, or provider metadata.

### 4.3 Create a paid subscription

Collect the user-entered service details and paid billing terms. The exact request is the paid branch of the API's `is_trial` discriminated union:

- `is_trial: false`
- `billing_cycle`
- `price_minor`
- `current_period_end`
- Other supported mutable/catalog fields only when present in the API contract and form requirements.

Submit `POST /api/v1/subscriptions`. Do not send server-owned fields such as `user_id` or `billing_anchor_date`. Display the created record returned by the server. The account currency is inherited; there is no currency selector.

### 4.4 Create a trial

Collect the trial end instant and expected post-trial price and billing cycle. Submit the trial branch of the same endpoint:

- `is_trial: true`
- `trial_ends_at`
- `post_trial_price_minor`
- `post_trial_cycle`
- Do not include paid billing fields or client-supplied `current_period_end`.

The server derives the billing anchor and current-period date from the trial end in the user's timezone. Make timezone interpretation clear when collecting the trial end. Show trial potential spend separately from current paid spend. Do not imply an automatic trial-to-paid conversion or a background lifecycle worker exists.

### 4.5 View details

1. User selects a list item.
2. Fetch `GET /api/v1/subscriptions/{id}` (or use a fresh cached record while revalidating).
3. Display server-returned name, category, paid/trial terms, status, value rating, renewal/trial date, and cancellation guidance when the API provides a resolved URL or fallback metadata.
4. Offer only actions valid for that record's state and type.

Handle 404 with a safe not-found state and refresh affected lists.

### 4.6 Edit

1. User selects Edit from a subscription detail.
2. Prefill supported mutable fields from the current server record.
3. Preserve the paid/trial shape. Do not offer conversion between paid and trial through PATCH.
4. Submit only changed mutable fields to `PATCH /api/v1/subscriptions/{id}`.
5. Replace cached data with the server response and refresh dependent dashboard/list/detail queries.

The backend preserves billing-shape invariants. If a user needs to change the record's fundamental type, do not invent a conversion path; direct them to the supported cancel/archive and new-record workflow only where appropriate.

### 4.7 Pause and resume

- Offer `PATCH /api/v1/subscriptions/{id}/status` only for eligible paid subscriptions.
- Body is `{ "status": "paused" }` or `{ "status": "active" }`.
- Trials cannot be paused or resumed. Canceled subscriptions cannot be resumed.
- Explain before/after the action that pause affects this tracker only; it does not pause provider billing.
- On success, use the returned state and refresh subscriptions, dashboard, and relevant reminder data.

Paused subscriptions are excluded from current spend and renewal reminders. The backend cancels pending reminders when pausing.

### 4.8 External cancellation guidance versus tracker archive

These are separate actions and must not be conflated.

**External provider guidance**
1. User chooses the cancellation guidance action.
2. If a valid resolved cancellation URL is available from the API record, open it using a safe external browser action.
3. If no URL is available, show manual guidance without fabricating a URL.
4. Returning from the provider site does not automatically change tracker status. The app cannot verify that provider cancellation succeeded.

**Archive in this app**
1. User chooses the explicit tracker Cancel/Archive action.
2. Explain that this archives the record in Subscription Tracker and does not contact the provider.
3. Require explicit confirmation.
4. Submit `POST /api/v1/subscriptions/{id}/cancel`.
5. On success, remove it from the active/paused list and refresh dashboard, reminders, and Archive. The response includes the canceled subscription and an estimated cumulative savings snapshot.
6. The endpoint is idempotent. Do not present the estimate as verified cash savings.

This flow applies to paid subscriptions and trials only if the deployed database migration enabling trial cancellation is confirmed present. See blockers in Section 10.

### 4.9 Delete accidental entry

- Hard delete is a cleanup action for an incorrectly created record, not the normal cancellation path.
- Require explicit confirmation and clearly distinguish permanent deletion from archive/history preservation.
- Submit `DELETE /api/v1/subscriptions/{id}`.
- On 204, remove the record from relevant cached views.
- Do not claim savings or create an archive entry for a hard-deleted record.

## 5. Dashboard

1. After authentication, fetch `GET /api/v1/dashboard`.
2. Display the server-provided currency and summary:
   - `monthly_spend_minor` and `annualized_spend_minor` for active paid subscriptions.
   - `potential_monthly_spend_minor` and `potential_annualized_spend_minor` separately, including active trial potential terms.
3. Display category totals from `categories`.
4. Display exception buckets from `exceptions`:
   - `expiring_trials`
   - `upcoming_renewals`
   - `low_value_subscriptions`
5. Tapping an item opens its subscription detail or the relevant action context.

The API defines the eligibility windows and exclusions. The client must not independently classify a trial as expiring or a renewal as upcoming. Paused and canceled records are excluded from the exception lists. If a bucket is empty, do not show it as an alert. Handle first-use, loading, refresh, and error states.

## 6. Value rating and savings simulator

### 6.1 Value rating

- Allow a user to set or change the supported value rating on a subscription through `PATCH /api/v1/subscriptions/{id}`.
- Values are the contract's supported rating values (Essential, Occasional, Unused; unrated where the record has no rating).
- Rating is a user assessment, not an automated recommendation or cancellation command.
- Refresh dashboard exception data after a successful update.

### 6.2 Simulator

1. Load eligible candidates from `GET /api/v1/subscriptions`; select active paid records only.
2. Let the user select one or more candidates as temporary local UI state. Selection does not mutate subscriptions.
3. Submit unique selected IDs to `POST /api/v1/subscriptions/simulator`.
4. Display the server result: selected count, currency, monthly savings, annual savings, and remaining monthly spend.
5. Let the user adjust selection and recalculate.

Only 1–100 unique active paid subscriptions are eligible. Paused, canceled, and trial IDs produce a state conflict; duplicate IDs produce validation failure; unknown/foreign IDs produce not found. Handle stale selections by refreshing candidates. Do not calculate the result locally or describe it as guaranteed savings. A zero-selection request is not part of the documented contract's minimum selection size; disable calculation until at least one eligible item is selected.

## 7. Reminders and notification delivery

### 7.1 In-app reminder list

1. Enter Reminders and call `GET /api/v1/reminders`.
2. Use only supported query parameters: `unread_only`, `limit`, and `cursor`.
3. Render reminder details from the returned record; do not fabricate reminder items or infer unsupported fields.
4. Support pagination, empty, loading, and error states.

The database model defines reminder types for trial 48h/24h and paid renewal 7d/2d/1d. However, the mobile client must display only reminders actually returned by the API.

### 7.2 Mark read

- Submit `POST /api/v1/reminders/{id}/read`.
- The API returns `id` and `read_at`; update read state from that response.
- Marking read is not the same as keeping or canceling a subscription.

### 7.3 Keep or cancel from a reminder

- Submit `POST /api/v1/reminders/{id}/action` with `{ "action": "keep" }` or `{ "action": "cancel" }`.
- Keep acknowledges the reminder without changing subscription status.
- Cancel performs the tracker cancellation/archive transition, not provider-side cancellation.
- Use the returned reminder/subscription data and refresh dependent queries. Do not assume a reminder action opens the provider cancellation page.

### 7.4 Push registration and delivery boundary

The API contract supports:
- `GET /api/v1/devices`
- `POST /api/v1/devices` with `device_id`, `platform`, and `push_token`
- `DELETE /api/v1/devices/{deviceId}`

Permission denial must not block in-app reminders. Keep OS permission state distinct from backend device registration state. Never display or log raw push tokens.

**Release blocker:** Device registration is not push delivery. The current backend documentation records no completed reminder scheduler/delivery worker or end-to-end push path. Push delivery, receipt, and notification-tap deep links cannot be marked done until the backend job/worker, provider configuration, and physical Android end-to-end test exist. The seven-table ERD includes reminder delivery data structures, but that alone does not prove a sender is operational. If the delivery path is not completed and tested within the sprint, ship the in-app reminder experience and record push as deferred rather than presenting token registration as a working notification feature.

## 8. Archive

1. Enter Archive and call `GET /api/v1/subscriptions/archive`.
2. Render each returned subscription with its `savings` object.
3. Display `estimated_cumulative_savings_minor`, currency, and estimate-as-of context as an estimate.
4. The endpoint returns an unpaginated data array ordered by cancellation date descending, then ID descending.
5. Support loading, empty, and error states.

Savings are computed at read time from skipped expected charges using the original billing anchor and the user's local dates. They are not a stored ledger and are not proof of money saved. No restore/uncancel flow is defined for MVP.

## 9. Error, loading, and recovery behavior

- **401:** Attempt the supported refresh flow where appropriate. If refresh fails, clear credentials and user-scoped cache and return to sign-in.
- **403/404:** Show a safe access/not-found state. Do not disclose cross-user resource existence.
- **409 STATE_CONFLICT:** Explain that the requested transition is not valid for the current record state; refetch before offering another action.
- **422 VALIDATION_ERROR:** Map field details to the relevant form controls where possible; preserve non-sensitive input.
- **429:** Communicate that the action is rate-limited and allow a reasonable retry later.
- **5xx/network failure:** Keep the last confirmed server state clearly distinguishable from pending local intent; offer retry.
- **Mutation uncertainty:** If the request may have reached the server but the response was lost, refetch before retrying non-idempotent operations. Use endpoint idempotency where documented.
- **Offline:** MVP behavior is retry-oriented. Do not promise offline mutation queues or guaranteed offline access. TanStack Query cache is not a substitute for a designed offline mode.
- **Error envelope:** Parse the contract's `error.code`, `error.message`, `error.details`, and `error.request_id`; do not expose stack traces or internal server details.

## 10. Contract conflicts and implementation gates

These are source-document inconsistencies or prerequisites, not decisions for the mobile client to silently resolve.

| Item | Evidence | Required resolution |
| --- | --- | --- |
| Trial cancellation migration | REST contract describes trial cancellation; PRD and architecture ERD say a migration is required; lifecycle runbook still says trial cancellation needs a migration. | Verify actual migration history and deployed database constraint before enabling trial archive in UI. Update stale docs after confirming. |
| Trial-to-paid conversion / renewal worker | Architecture and ERD describe server-owned lifecycle responsibilities; current implementation status records no conversion or renewal-advancement worker. | Do not show automatic conversion or promise background renewal advancement until implemented and verified. |
| Push scheduler and delivery worker | API supports device registration and ERD has delivery tables; current implementation status records no operational scheduler/sender. | Treat push as blocked until a real end-to-end physical-device test passes. In-app reminders remain independently usable. |
| Category maximum length | Product UX notes 40 characters; database/schema documentation uses 80. | Reconcile product validation, Zod schema, DB constraint, and screen spec before enforcing a client-side maximum. |
| Preset/cancellation metadata availability | Presets are supported, but actual catalog coverage and resolved cancellation URL presence can vary. | Always retain custom entry and manual cancellation guidance fallbacks. Do not fabricate values. |
| Reminder generation availability | Reminder read/action/list endpoints exist, but endpoint presence does not prove scheduled reminders are being generated. | Verify generated records exist in the target environment before treating reminder feed as populated automatically. |

### 10.1 Contract details that must not be invented

- Paid create uses `is_trial: false`, `billing_cycle`, `price_minor`, and `current_period_end`.
- Trial create uses `is_trial: true`, `trial_ends_at`, `post_trial_price_minor`, and `post_trial_cycle`; no client-supplied `current_period_end`.
- Do not use the Deep Research draft's unsupported `trial_start`, `trial_end`, or `next_cycle_date` field names.
- Device registration requires `device_id`, `platform`, and `push_token`; do not omit `device_id`.
- Device deletion is defined by the contract; do not treat it as an invented endpoint.
- The simulator accepts 1–100 unique IDs and only active paid subscriptions.
- The dashboard has separate current-spend and potential-spend fields.
- The archive savings field is explicitly estimated and computed at read time.

## 11. Verification checklist before screen specifications

- [ ] Each journey maps to an endpoint that exists in `docs/rest-api-contract.md`.
- [ ] Request fields and response fields are copied from the contract, not inferred from UI labels.
- [ ] Trial and paid flows preserve the discriminated union.
- [ ] Pause, cancel/archive, and delete are distinct and correctly explained.
- [ ] Provider cancellation is never claimed or automated.
- [ ] Dashboard totals, exception lists, simulator results, and archive estimates remain server-authoritative.
- [ ] Reminder list/read/action and device registration are separated from actual push delivery.
- [ ] Trial cancellation database migration status is verified.
- [ ] Category length conflict is explicitly resolved before final form validation.
- [ ] Every screen has loading, empty, error, and relevant success/confirmation states identified in the next specification.

## 12. Next document

After review and approval of these flows, prepare `04-screen-specifications.md`. It should define each screen's purpose, user goal, displayed data, functional interactions, navigation transitions, API dependencies, loading/empty/error/success states, and acceptance criteria. It must not prescribe visual identity or animation; Figma remains the source of truth for those decisions.
