# Mobile Feature Breakdown

**Status:** Planning baseline  
**Target:** Android-first MVP  
**Approach:** Vertical slices; one reviewable user outcome at a time  
**Last updated:** 14 December 2026

## 1. Purpose

This document decomposes the mobile MVP into vertical feature slices. Each slice delivers a coherent user outcome across UI, client state, API integration, and verification.

A slice is not complete when a screen merely renders. It is complete when its journey works against the documented API, relevant states are handled, and acceptance criteria pass.

This is a planning reference, not a large one-shot implementation prompt.

## 2. Scope baseline

### MVP screens

1. Auth — sign in and register.
2. Dashboard.
3. Add/Edit subscription with preset picker.
4. Subscription Detail.
5. Savings Simulator.
6. Archive.
7. Alerts.
8. Minimal Settings.

### MVP capabilities

- Account registration, login, session refresh, and logout.
- Subscription create, list, retrieve, edit, pause/resume where eligible, cancel/archive, and accidental-entry delete.
- Preset catalog and custom subscription entry.
- Dashboard spending summary, category breakdown, and exception buckets.
- Value rating and savings simulator.
- In-app reminders and Android push notifications.
- External cancellation URL or safe manual guidance.
- Canceled archive with explicitly estimated cumulative savings.
- Minimal Settings for account summary, timezone update where supported, notification/device status where available, and sign-out.

### Post-MVP

- Dedicated Profile screen.
- Advanced settings and preferences.
- Theme selection/customization.
- Dashboard personalization beyond MVP data presentation.
- Features requiring new backend endpoints or schema changes unless separately approved.

### Explicit exclusions

Bank linking, transaction ingestion, email parsing, automatic subscription discovery, multi-currency FX conversion, family/shared plans, price-hike detection, social login, password reset, account deletion, iOS/web clients, provider-side automatic cancellation, and offline mutation queues.

## 3. Slice design rules

Every implementation slice must:

1. Have one primary user outcome.
2. State prerequisites and dependencies.
3. Name the exact screens/routes affected.
4. Identify API endpoints and request/response data used.
5. Define UI states and edge cases.
6. Keep business rules on the backend.
7. Include testable acceptance criteria.
8. Avoid unrelated refactors and scope expansion.
9. Be small enough to review independently.
10. End with verification before commit and push.

A slice may require more than one small AI prompt. The unit of review is the complete slice, not the prompt.

## 4. Dependency overview

- Mobile foundation precedes authentication.
- Authentication/session handling precedes user-owned subscription and dashboard features.
- Subscription list and create/edit provide the data foundation for detail, dashboard, simulator, archive, and alerts.
- Detail and lifecycle actions are prerequisites for reliable pause/resume and cancellation journeys.
- Device registration is necessary but not sufficient for push.
- Backend reminder generation and push delivery worker are prerequisites for real push delivery.
- Minimal Settings depends on current-user and device/notification state.
- Dashboard and subscription list may be developed in parallel after authentication and shared API infrastructure are stable, but must use common query/cache conventions.

## 5. Feature slices

## F0 — Mobile foundation

**Outcome:** The app launches with a maintainable technical foundation and can call the API in a controlled way.

### F0.1 — Expo application scaffold
- Initialize the Expo + React Native + TypeScript app inside mobile/.
- Confirm Android development/build workflow.
- Configure TypeScript strictness and environment-specific API base URL.
- Add linting/formatting and basic validation scripts consistent with repository conventions.
- Keep the existing api/ application isolated.

**Acceptance criteria**
- App launches on Android development target.
- TypeScript check passes.
- API base URL is environment-configured; no production URL is hardcoded into feature components.
- Existing backend scripts and CI remain unaffected.

### F0.2 — Expo Router foundation
- Install/configure Expo Router.
- Add root layout and minimal route structure.
- Define placeholder route groups for unauthenticated and authenticated areas.
- Add a not-found route and safe fallback behavior.

**Acceptance criteria**
- Routes load without navigation errors.
- Route files contain composition/navigation concerns, not domain rules.
- Exact user journeys remain governed by 03-user-flows.md.

### F0.3 — TanStack Query foundation
- Create one QueryClient configuration.
- Establish query-key conventions.
- Establish mutation invalidation conventions.
- Add a shared query error/presentation strategy.

**Acceptance criteria**
- A sample API-backed query can load, fail, and retry appropriately.
- Query cache is not duplicated in an unrelated global store.
- Mutations can invalidate affected query keys consistently.

### F0.4 — API transport and error normalization
- Select HTTP transport library in the architecture record before implementation.
- Implement a single API client.
- Parse the documented error envelope.
- Normalize network, timeout, and server errors for feature UI.
- Add request/response typing based on the API contract.

**Acceptance criteria**
- Features do not construct ad hoc base URLs or parse error envelopes independently.
- Unknown response shapes fail safely.
- Sensitive headers/tokens are never logged.

### F0.5 — Secure credential storage and session transport
- Select the Expo-compatible secure storage package.
- Define access-token and rotating refresh-token lifecycle.
- Add request authorization and one controlled refresh path.
- Prevent refresh loops and concurrent refresh races.
- Clear credentials on logout and terminal refresh failure.

**Acceptance criteria**
- Credentials are stored only in secure device storage.
- Successful refresh replaces the rotated refresh token.
- Invalid refresh session returns the user to the unauthenticated flow.
- No token is written to logs or ordinary persistent storage.

## F1 — Authentication

**Outcome:** A user can create an account, sign in, retain a valid session, and sign out.

### F1.1 — Registration form
- Build email, password, currency, and timezone inputs required by POST /auth/register.
- Add client-side usability validation matching the API contract.
- Show field-level and form-level API errors.
- Do not expose unsupported registration options.

**API:** POST /api/v1/auth/register

**Acceptance criteria**
- Valid registration creates a session and enters the authenticated app.
- Duplicate email and validation errors are presented clearly.
- Password is never persisted beyond the form lifecycle or logged.

### F1.2 — Login form
- Build email/password form.
- Handle generic invalid-credential response.
- Disable duplicate submission while request is pending.

**API:** POST /api/v1/auth/login

**Acceptance criteria**
- Valid login enters the authenticated app.
- Invalid credentials show a generic error without revealing account existence.
- Repeated taps do not create duplicate requests.

### F1.3 — Session restoration and refresh
- Restore session state from secure storage.
- Fetch current user after session initialization.
- Refresh expired access credentials using the documented refresh flow.
- Handle revoked/reused refresh token.

**API:** POST /api/v1/auth/refresh, GET /api/v1/auth/me

**Acceptance criteria**
- Valid stored session restores the authenticated route.
- Expired access token can be refreshed through the shared API layer.
- Invalid refresh session clears local auth and returns to sign-in.
- App does not flash protected content before auth state is resolved.

### F1.4 — Logout
- Provide sign-out action from minimal Settings.
- Revoke refresh session.
- Clear local credentials and user-scoped query cache.

**API:** POST /api/v1/auth/logout

**Acceptance criteria**
- User returns to unauthenticated route.
- Protected cached data is not visible to the next signed-in account.
- Logout remains safe if the session is already invalid.

## F2 — Subscription management

**Outcome:** A user can create, view, update, pause/resume eligible paid subscriptions, cancel/archive, and remove accidental entries.

### F2.1 — Subscription list
- Fetch the authenticated user's subscriptions.
- Display paid and trial entries with clear status and billing context.
- Support empty and loading states.
- Add pagination handling if list volume requires it; do not assume all records fit one response.

**API:** GET /api/v1/subscriptions

**Acceptance criteria**
- Only server-returned records are shown.
- Canceled records are not mixed into the default active list.
- Empty state provides a clear add-subscription action.
- Pagination does not duplicate or lose records.

### F2.2 — Preset catalog selection
- Fetch presets.
- Support search/category filtering if the endpoint supports the requested query.
- Selecting a preset prefills catalog metadata; never prefill a price.
- Allow the user to continue into the subscription form.

**API:** GET /api/v1/presets

**Acceptance criteria**
- Preset name, icon, and category are populated from API data.
- Price remains user-entered.
- If no preset matches, user can switch to custom entry.
- Empty/error preset states do not block custom entry.

### F2.3 — Add paid subscription
- Collect name, category, optional preset reference, price, billing cycle, and current period end.
- Use the paid discriminated payload shape.
- Display account currency from the authenticated user; do not provide currency conversion.

**API:** POST /api/v1/subscriptions

**Acceptance criteria**
- Valid monthly/yearly paid subscription is created.
- Client does not send server-owned fields such as user_id or billing_anchor_date.
- Server response becomes the displayed record.
- Form handles validation and state-conflict errors.

### F2.4 — Add trial subscription
- Collect name, category, trial end instant, expected post-trial price, and post-trial billing cycle.
- Use the trial discriminated payload shape.
- Make trial end date/time and timezone interpretation explicit in the UI.

**API:** POST /api/v1/subscriptions

**Acceptance criteria**
- Trial payload excludes paid billing fields and client-supplied current_period_end.
- Trial is rendered as a trial, not as current paid spend.
- Potential spend is labeled separately.
- No trial-to-paid conversion is simulated in the client.

### F2.5 — Edit subscription
- Load existing subscription details.
- Prefill editable values.
- Preserve paid/trial shape rules.
- Submit only mutable fields.

**API:** GET /api/v1/subscriptions/{id}, PATCH /api/v1/subscriptions/{id}

**Acceptance criteria**
- Only owned subscription data is editable.
- Form does not expose immutable/server-calculated fields.
- Server response replaces stale cached data.
- Validation errors are mapped to relevant fields where possible.

### F2.6 — Subscription detail
- Display name, category, price/terms, billing date or trial end, status, value rating, and cancellation guidance when available.
- Provide navigation to edit.
- Provide eligible status and cancel actions.

**API:** GET /api/v1/subscriptions/{id}

**Acceptance criteria**
- Missing or non-owned records show a safe not-found state.
- Money/date presentation follows account currency and date semantics.
- Null cancellation URL produces safe manual guidance, not an invented link.

### F2.7 — Pause/resume paid subscription
- Offer status action only for eligible paid subscriptions.
- Explain that pausing in this app affects tracking/reminders only and does not pause provider billing.
- Confirm or clearly communicate the state change.

**API:** PATCH /api/v1/subscriptions/{id}/status

**Acceptance criteria**
- Only supported active/paused transitions are offered.
- Trials cannot be paused/resumed.
- Paused items are excluded from spend and renewal reminders according to backend behavior.
- UI does not imply provider billing has stopped.

### F2.8 — Cancel/archive subscription
- Open external provider cancellation URL or safe manual guidance where available.
- Keep external provider cancellation separate from in-app archive action.
- Require explicit confirmation before archiving the tracker record.
- Explain that the app cannot verify provider cancellation.

**API:** External URL from subscription response; POST /api/v1/subscriptions/{id}/cancel

**Acceptance criteria**
- Opening the provider page does not automatically archive the tracker record.
- Confirmed in-app cancel moves the record to canceled/archive state.
- Copy clearly says this changes the tracker only.
- User can distinguish provider cancellation from app archive.

### F2.9 — Delete accidental entry
- Provide hard delete only as an explicit cleanup action, separate from cancel/archive.
- Require confirmation.

**API:** DELETE /api/v1/subscriptions/{id}

**Acceptance criteria**
- Delete is never presented as the normal cancellation path.
- User confirms the destructive action.
- Successful deletion removes the item from relevant cached views.

## F3 — Dashboard

**Outcome:** A user can understand current recurring spend and identify exceptions requiring attention.

### F3.1 — Dashboard summary
- Fetch server-calculated totals.
- Display monthly spend and annualized spend.
- Display trial potential spend separately from current paid spend.
- Show currency consistently.

**API:** GET /api/v1/dashboard

**Acceptance criteria**
- No client-side recalculation of dashboard totals.
- Paused/canceled records are excluded according to backend contract.
- Trial potential spend is not presented as current paid spend.
- Empty account has a meaningful first-use state.

### F3.2 — Category breakdown
- Render server-provided category totals.
- Handle zero categories and long category names.
- Do not invent percentages if the contract does not provide them or design has not approved a client-derived visualization.

**API:** GET /api/v1/dashboard

**Acceptance criteria**
- Values match API response exactly.
- Category ordering follows API's deterministic order.
- Empty category state is handled.

### F3.3 — Exception buckets
- Display expiring trials, upcoming renewals, and low-value subscriptions.
- Prioritize exception content over decorative charts.
- Link each item to its detail/action context.

**API:** GET /api/v1/dashboard

**Acceptance criteria**
- Buckets use server classification; client does not independently determine eligibility.
- Empty buckets are not shown as alarming warnings.
- Tapping an item opens the correct detail context.
- Date labels preserve trial instant versus billing calendar-date semantics.

## F4 — Value rating and savings simulator

**Outcome:** A user can label subscription value and estimate the effect of removing selected eligible subscriptions.

### F4.1 — Value rating
- Allow essential, occasional, unused, or unrated state where supported.
- Include rating in add/edit/detail journeys according to API mutability.
- Use neutral, non-judgmental language.

**API:** PATCH /api/v1/subscriptions/{id}

**Acceptance criteria**
- Rating values match the contract exactly.
- Rating does not imply automatic cancellation.
- Existing rating is restored when editing.

### F4.2 — Simulator selection
- Display eligible active paid subscriptions.
- Maintain selected IDs as temporary local interaction state.
- Explain that trials, paused, and canceled items are not eligible according to the API contract.

**API:** GET /api/v1/subscriptions

**Acceptance criteria**
- Selection is not persisted as subscription state.
- Ineligible records cannot be submitted.
- Empty eligible list has a clear explanation.

### F4.3 — Server-calculated simulator result
- Submit unique selected subscription IDs.
- Display monthly savings, annual savings, and remaining monthly spend.
- Handle invalid selection and stale records.

**API:** POST /api/v1/subscriptions/simulator

**Acceptance criteria**
- All money results come from the server.
- Duplicate IDs and state conflicts are handled.
- Changing selection refreshes the result using a controlled request strategy.
- Estimates are not represented as guaranteed future savings.

## F5 — In-app alerts and push notifications

**Outcome:** Users can review reminders in-app and receive relevant push notifications before important billing events.

### F5.1 — In-app reminder list
- Fetch reminders with supported filters/pagination.
- Distinguish read/unread state.
- Display subscription and reminder context.

**API:** GET /api/v1/reminders

**Acceptance criteria**
- Empty/loading/error states are handled.
- Reminder data is not fabricated locally.
- User can navigate to the related subscription where it exists.

### F5.2 — Mark reminder read
- Support explicit read/acknowledge behavior.

**API:** POST /api/v1/reminders/{id}/read

**Acceptance criteria**
- Read state updates from API response.
- Repeated action is safe/idempotent.
- UI does not confuse read with cancellation.

### F5.3 — Reminder keep/cancel action
- Present supported keep and cancel actions with clear consequences.
- Keep acknowledges the reminder.
- Cancel performs the tracker archive transition, not provider-side cancellation.

**API:** POST /api/v1/reminders/{id}/action

**Acceptance criteria**
- Keep does not change subscription status.
- Cancel clearly explains the tracker archive effect.
- Related reminder, subscription, dashboard, and archive queries are refreshed.

### F5.4 — Notification permission and token registration
- Define permission request timing in the user flow.
- Obtain Android push token through the selected Expo-compatible implementation.
- Register device_id, platform, and push_token.
- Handle denial, token rotation, and registration failure.

**API:** POST /api/v1/devices, GET /api/v1/devices, DELETE /api/v1/devices/{deviceId}

**Acceptance criteria**
- Denying permission does not block in-app reminders.
- Device registration is tied to the authenticated user.
- Token is not logged or exposed in UI.
- Device removal/deactivation is handled on logout or device-management flow as specified.

### F5.5 — Push receipt and deep-link handling
- Handle foreground receipt and notification taps.
- Route to the relevant alert/subscription context.
- Handle stale/deleted subscription or reminder targets safely.

**Dependency:** Backend reminder-generation job and delivery worker; configured push provider; valid Android device token.

**Acceptance criteria**
- Physical-device end-to-end test confirms delivery.
- Notification tap opens the correct in-app destination.
- Duplicate delivery does not create duplicate in-app reminders.
- If push is unavailable, in-app alerts remain functional.
- Do not mark push complete based only on successful token registration.

## F6 — Cancellation guidance and archive

### F6.1 — Cancellation target handling
- Prefer the resolved cancellation URL returned by the API.
- Open only safe supported URLs.
- If URL is null, show manual guidance without fabricating provider URLs.
- Preserve the distinction between leaving the app and archiving the tracker record.

**Acceptance criteria**
- App does not claim external cancellation succeeded.
- User can return to the app without accidental archive.
- Broken/missing URL does not block manual guidance.

### F6.2 — Archive list
- Fetch canceled subscriptions and their savings estimate.
- Label savings as estimated.
- Handle empty/loading/error states.

**API:** GET /api/v1/subscriptions/archive

**Acceptance criteria**
- Archive is separate from active subscription list.
- Estimated cumulative savings are rendered from API response.
- No savings ledger or client-side lifetime estimate is invented.
- Ordering follows API contract.

## F7 — Minimal Settings

**Outcome:** A user can inspect basic account/device information and sign out without introducing a full profile/preferences system.

### F7.1 — Account summary
- Display email, currency code, and timezone from current-user data.
- Currency is display-only because it is immutable in MVP.

**API:** GET /api/v1/auth/me

**Acceptance criteria**
- No currency editing control exists.
- Account data is server-sourced.
- Loading and error states are handled.

### F7.2 — Timezone update
- Allow timezone update only if included in approved MVP behavior.
- Use a valid IANA timezone value.
- Explain that timezone affects billing-date interpretation and reminders.

**API:** PATCH /api/v1/auth/me

**Acceptance criteria**
- Only timezone is editable under current contract.
- Successful response updates cached current-user data.
- No local-only timezone change is presented as saved.

### F7.3 — Notification/device status
- Show permission/device registration state if the client can determine it reliably.
- Do not expose raw push tokens.
- Do not add notification timing preferences; current reminder rules are fixed by backend.

**API:** GET /api/v1/devices plus local OS permission status.

**Acceptance criteria**
- UI distinguishes OS permission from backend device registration.
- No unsupported per-reminder preferences are shown.
- Failure to fetch device state does not block sign-out or subscription tracking.

### F7.4 — Sign out
- Reuse the authentication logout flow.
- Clear user-scoped cached data.

**API:** POST /api/v1/auth/logout

**Acceptance criteria**
- Sign-out is available from minimal Settings.
- Credentials and private cached data are cleared.
- User returns to the sign-in route.

## F8 — Integration and release hardening

**Outcome:** Full MVP journeys work reliably on Android against the deployed backend.

### F8.1 — Cross-feature consistency
- Verify create/edit/status/cancel changes propagate to list, detail, dashboard, simulator, reminders, and archive.
- Verify query invalidation and session isolation.
- Verify date/currency formatting.

### F8.2 — Failure and recovery
- Test offline startup, request timeout, server errors, expired access token, invalid refresh token, and permission denial.
- Ensure user input is not unnecessarily lost after recoverable errors.
- Ensure app does not display stale data as confirmed after failed mutations.

### F8.3 — Accessibility and usability
- Minimum 48dp touch targets.
- Readable contrast and scalable typography.
- Status is not communicated by color alone.
- Screen-reader labels for interactive controls.
- Keyboard behavior and form focus order.

### F8.4 — Android release verification
- Build/install on target Android environment.
- Verify API base URL and production environment.
- Verify notification delivery on a physical Android device if push is included in release.
- Run fresh-account end-to-end journey.
- Record known limitations before release.

## 6. Suggested implementation sequence

| Order | Slice group | Exit condition |
| --- | --- | --- |
| 1 | F0.1–F0.4 foundation | App launches; routes, query layer, API client work |
| 2 | F0.5 + F1 authentication | Secure session lifecycle works |
| 3 | F2.1–F2.5 subscription list and create/edit | User can manage subscription records |
| 4 | F2.6–F2.9 detail and lifecycle actions | Detail, pause/resume, cancel/archive, delete work |
| 5 | F3 dashboard | Server-calculated dashboard is integrated |
| 6 | F4 rating and simulator | Rating and server-calculated simulation work |
| 7 | F5.1–F5.3 in-app alerts | Reminder feed and actions work |
| 8 | F5.4–F5.5 push | Token registration, delivery, receipt, deep links verified |
| 9 | F6 archive/cancellation guidance | External guidance and estimated archive work |
| 10 | F7 minimal Settings | Account summary, timezone where supported, device status, sign-out |
| 11 | F8 hardening | Full Android journeys pass |

Push backend prerequisites may be developed in parallel by the backend owner, but the mobile push slice cannot be accepted until the delivery path is testable.

## 7. AI implementation prompt contract

Every implementation prompt must include:

1. Exact slice ID and objective.
2. Allowed files/folders to change.
3. Relevant architecture and feature documents.
4. Exact API endpoints and DTO shapes from rest-api-contract.md.
5. Business rules that must remain on the backend.
6. Required UI states.
7. Acceptance criteria.
8. Tests or manual verification required.
9. Explicit non-goals.
10. Instruction to report blockers rather than invent missing API fields, screens, or behavior.

AI must not:

- Implement multiple unrelated slices in one prompt.
- Modify backend contracts or database schema without explicit approval.
- Introduce dependencies without explaining why.
- Add a global state library or design system without approval.
- Fabricate data to hide API gaps.
- Silently change route structure, API field names, or business rules.
- Reformat or refactor unrelated files.

## 8. Review and Git workflow per slice

1. Confirm prerequisites are complete.
2. Create or select a focused feature branch.
3. Read the slice specification and relevant API contract section.
4. Generate one small implementation task/prompt.
5. Review changed files and diff.
6. Run typecheck, lint, relevant tests, and Android/manual verification.
7. Fix failures before acceptance.
8. Confirm acceptance criteria one by one.
9. Commit with a scope-specific message.
10. Push and record the commit/PR reference.
11. Move to the next task only after review.

Do not commit a slice merely because AI reports completion. Verification is required.

## 9. Open decisions and blockers

| Item | Why it matters | Resolution point |
| --- | --- | --- |
| HTTP transport (fetch/Axios) | Shared API client implementation | Before F0.4 |
| Secure token storage package | Credential security and refresh behavior | Before F0.5 |
| Styling framework | UI implementation consistency | After visual exploration, before styled screen implementation |
| Visual design system | Screen hierarchy and reusable visual language | Dedicated design stage |
| Push provider and worker runtime | Actual push delivery | Before F5.5 |
| Backend reminder scheduler/delivery worker | Required for real reminders/push | Backend prerequisite before push acceptance |
| Final route hierarchy | Deep links and navigation transitions | 03-user-flows.md |
| Settings timezone interaction | Must match API behavior and user need | 04-screen-specifications.md |

## 10. Definition of Done for a vertical slice

A slice is done only when:

- Its user outcome works end-to-end.
- It matches the documented API contract.
- Server-owned rules remain server-owned.
- Loading, empty, error, and relevant edge states are handled.
- Typecheck and relevant automated tests pass.
- Manual Android verification passes for the affected journey.
- No unrelated changes are included.
- Acceptance criteria are reviewed and checked.
- The diff is reviewed before commit.
- The commit and push are recorded.

## 11. Current documentation status

| Document | Status |
| --- | --- |
| 01-mobile-architecture.md | Initial approved baseline |
| 02-feature-breakdown.md | Initial vertical-slice plan |
| 03-user-flows.md | Next to prepare |
| 04-screen-specifications.md | Pending user-flow agreement |
| 05-api-integration.md | Pending detailed mobile integration specification |
| 06-testing-and-qa.md | Pending |
| 07-ai-implementation-guidelines.md | Pending |

These documents are living specifications. Changes to approved scope or architecture must be recorded explicitly rather than silently diverging between docs and code.
