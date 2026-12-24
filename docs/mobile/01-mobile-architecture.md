# Mobile Architecture

**Status:** Approved architecture baseline  
**Target:** Android-first MVP  
**Client:** Expo + React Native + TypeScript  
**Last updated:** 14 December 2026

## 1. Purpose

This document records the approved mobile architecture direction and the boundaries mobile implementation must respect. It is a technical reference, not a visual design specification.

The mobile application is a client of the existing Subscription Tracker REST API. The API contract and backend domain rules remain authoritative. Mobile collects user intent, presents server responses, and manages temporary interaction state.

## 2. Approved decisions

| Area | Decision | Status |
| --- | --- | --- |
| Platform | Android-first | Approved |
| Framework | React Native + Expo | Approved |
| Language | TypeScript | Approved |
| Navigation | Expo Router | Approved |
| Server-state management | TanStack Query | Approved |
| Styling implementation | Not selected | Open |
| Visual design system | Not selected | Open |
| Notifications | In-app alerts + Android push notifications | Approved product scope |
| Backend communication | Existing versioned REST API at /api/v1 | Existing contract |
| Repository layout | Monorepo; api/ and mobile/ remain separate applications | Existing project direction |

### 2.1 Deliberately unresolved decisions

Do not infer or silently lock:

- NativeWind versus React Native StyleSheet.
- Color palette, typography, spacing scale, icon family, component styling, or visual identity.
- Axios versus fetch for HTTP transport.
- Exact token-storage implementation. Secure device storage is required; the concrete library and refresh-token handling must be recorded before authentication implementation.
- Global client-state library. Prefer local React state; introduce Zustand or another store only if a documented cross-screen use case justifies it.
- Offline mutation queue or optimistic offline writes. These are not MVP requirements.
- Push provider configuration, scheduler runtime, worker deployment, and retry policy. These require a backend implementation decision and verification.
- Final tab, stack, modal, and deep-link hierarchy. Expo Router is approved; detailed route structure belongs in the user-flow/navigation specification.

## 3. System boundaries

### 3.1 Mobile client responsibilities

- Registration, sign-in, session presentation, and sign-out flows.
- Collecting and validating user input for a usable client experience.
- Calling documented REST endpoints.
- Securely retaining authentication credentials on the device.
- Rendering API responses and server-provided validation/domain errors.
- Managing transient UI state, including simulator selections.
- Managing TanStack Query cache, invalidation, loading, and retry behavior.
- Requesting notification permission, registering the device token, receiving push notifications, and handling notification taps.
- Displaying in-app reminders and their supported actions.
- Opening external cancellation guidance or URLs supplied by the API.
- Providing loading, empty, error, offline, and permission-denied states where applicable.

### 3.2 Backend responsibilities

The mobile client must not become a second implementation of domain rules. The backend owns:

- Authentication, token validity, refresh rotation, and session revocation.
- User ownership enforcement.
- Subscription lifecycle transitions and validation.
- Trial and paid billing invariants.
- Monthly/annual spend normalization and authoritative money calculations.
- Dashboard aggregation and exception classification.
- Reminder eligibility, generation, deduplication, and reminder state.
- Push delivery attempts, retry state, and invalid device-token handling.
- Simulator result calculations.
- Archive savings estimates.

The client may maintain temporary selection state for the simulator, but submits selected subscription IDs and renders the server-calculated result.

### 3.3 External cancellation boundary

The app does not cancel a provider subscription. It may open the official cancellation URL or display safe manual guidance. The user's in-app cancel action archives the tracker record only. UI copy must not imply provider cancellation has been verified.

## 4. API integration contract

- Base path: /api/v1.
- JSON field names: snake_case.
- Protected endpoints use Authorization: Bearer <access_token>.
- Access and refresh token flows must follow the REST contract; refresh tokens are rotated by the backend.
- Parse the shared error envelope: error.code, error.message, error.details, and error.request_id.
- Treat 404 RESOURCE_NOT_FOUND identically for nonexistent and non-owned resources.
- Use integer minor-unit values for money. Never perform authoritative money arithmetic with floating-point values.
- Render UTC instants as instants and billing calendar dates as YYYY-MM-DD values in the user's timezone. Do not reinterpret a billing DATE as UTC midnight.
- Do not send or trust a client-supplied user_id.
- Do not invent undocumented fields or endpoints. If a screen needs data the contract does not expose, raise a contract change rather than inventing a client-side workaround.

The source of truth is the [REST API contract](../rest-api-contract.md). The PRD acceptance criteria and lifecycle runbook provide supporting behavior and test constraints.

## 5. Application architecture direction

Organize the mobile application by feature/domain rather than by an oversized collection of generic components.

Suggested initial structure (names may be refined when the Expo project is scaffolded):

- mobile/app/ — Expo Router route files and layouts.
- mobile/src/features/auth/
- mobile/src/features/dashboard/
- mobile/src/features/subscriptions/
- mobile/src/features/simulator/
- mobile/src/features/archive/
- mobile/src/features/reminders/
- mobile/src/features/settings/
- mobile/src/shared/api/ — HTTP client, error parsing, auth transport.
- mobile/src/shared/query/ — TanStack Query client and shared query utilities.
- mobile/src/shared/components/ — genuinely reusable UI primitives.
- mobile/src/shared/hooks/
- mobile/src/shared/types/
- mobile/src/shared/utils/
- mobile/assets/

Rules:

- Route files compose feature screens; they do not own domain rules.
- Feature-specific components, hooks, schemas, and query definitions live with their feature.
- Shared components must be genuinely shared; do not abstract a component used only once.
- API DTOs stay aligned with the REST contract. Do not casually rename backend fields.
- Keep form state local to the form. Use TanStack Query for remote server state.
- Keep simulator selection state local to the simulator flow unless a demonstrated cross-screen requirement appears.
- Avoid adding a global state library before a concrete requirement exists.

## 6. Navigation direction

Expo Router is approved. The exact route tree is not yet frozen.

Navigation specification must account for:

- Unauthenticated users reaching sign-in and registration.
- Authenticated users entering the main application.
- Protected routes redirecting appropriately when the session is invalid.
- Add/edit and detail journeys.
- Alerts opening the relevant subscription or reminder context.
- Push notification deep links opening the relevant in-app destination.
- Back navigation that does not accidentally discard unsaved form input.

Do not implement final route names or navigation patterns until 03-user-flows.md defines the journeys.

## 7. Server-state and data-fetching rules

TanStack Query is the approved server-state layer.

- Use query keys that include relevant filters and resource identifiers.
- Invalidate or update affected queries after successful mutations.
- Avoid keeping a second manually synchronized copy of server data in component state.
- Do not optimistically show a lifecycle transition as final before the API confirms it unless a specific mutation has a documented rollback strategy.
- Surface API errors in a user-readable way while retaining request IDs for debugging where appropriate.
- Retry transient reads conservatively; do not blindly retry authentication failures or non-idempotent writes.
- Do not implement offline mutation queues in the MVP.
- Cache behavior must not make canceled, paused, or changed subscriptions appear current after a mutation.

## 8. Authentication and device security

Authentication implementation must follow the backend contract:

- Access-token protected requests use the bearer header.
- Refresh requests use the refresh token body contract.
- Refresh rotation means the client must replace the stored refresh token whenever a successful refresh returns a new one.
- Logout revokes the refresh session and clears local credentials.
- Never log passwords, access tokens, refresh tokens, or push tokens.
- Store credentials using secure device storage; choose and document the concrete Expo-compatible storage package before implementing auth.
- Handle expired sessions and refresh failure without an infinite refresh loop.
- Never put secrets or privileged backend credentials in the mobile bundle.

## 9. Notifications architecture

Push notifications and in-app alerts are both included in the intended MVP.

### Mobile responsibilities

- Request notification permission at an appropriate point in the user journey; do not block core subscription tracking if permission is denied.
- Obtain and register the Android push token using POST /api/v1/devices.
- Handle token changes and device registration failures.
- Handle notification receipt and notification-tap navigation.
- Display the in-app reminder feed using GET /api/v1/reminders.
- Support reminder read and action operations using the documented endpoints.
- Keep in-app alerts usable when push permission is denied.

### Backend prerequisites

The current API contract includes reminder and device endpoints, but endpoint availability alone does not prove that push delivery is operational. The backend still requires a verified reminder-generation schedule/job and push-delivery worker, including idempotency, retries, invalid-token handling, and delivery-state updates.

Push must not be declared complete until an end-to-end test succeeds on a physical Android device or a supported test environment. If push delivery misses the agreed release gate, preserve in-app reminders as the fallback and record push as an incomplete release item rather than faking delivery.

A reminder is not proof that a provider charged or canceled the user. An in-app cancel action changes the tracker record only.

## 10. MVP screen boundary

The MVP retains a minimal Settings screen:

1. Auth — sign in and register.
2. Dashboard — spending summary, categories, and exception buckets.
3. Add/Edit — preset selection and custom subscription entry.
4. Subscription Detail — terms, rating, status controls, and cancellation guidance.
5. Simulator — temporary selection and server-calculated savings.
6. Archive — canceled records and estimated savings.
7. Alerts — in-app reminders and supported actions.
8. Settings (minimal) — account summary, editable timezone where supported, notification/device status where available, and sign-out.

Post-MVP:

- Dedicated Profile screen and expanded account management.
- Advanced settings and preferences not supported by current MVP APIs.
- Theme selection and theme customization.
- Notification scheduling preferences unless a backend contract is added.
- Additional dashboard customization.

The MVP Settings screen must not expose controls that the backend cannot persist. Account currency is immutable in the MVP. Do not offer a currency editor.

## 11. Cross-cutting UI state requirements

Every screen specification must identify applicable states:

- Initial/loading.
- Loaded with data.
- Empty/first-use.
- Validation failure.
- API/domain failure.
- Network unavailable or request timeout.
- Permission denied or unavailable (for notification-related UI).
- Disabled/ineligible action.
- Success feedback.
- Stale data after a mutation or session change.

Use non-color-only indicators, readable text scaling, and a minimum 48dp interactive target in line with project accessibility requirements.

## 12. Architecture decision log

| ID | Decision | Status |
| --- | --- | --- |
| MOB-ADR-001 | React Native + Expo + TypeScript | Approved |
| MOB-ADR-002 | Expo Router | Approved |
| MOB-ADR-003 | TanStack Query for server state | Approved |
| MOB-ADR-004 | In-app alerts + push are intended MVP scope | Approved |
| MOB-ADR-005 | Styling framework | Open |
| MOB-ADR-006 | Visual design system | Open |
| MOB-ADR-007 | HTTP transport library | Open |
| MOB-ADR-008 | Secure token storage package and refresh orchestration | Open |
| MOB-ADR-009 | Push provider and backend worker deployment | Open |
| MOB-ADR-010 | Detailed route hierarchy | Pending user-flow specification |

## 13. Reminder Timing

Reminder schedules are proposed and may change before S1 if rejected:

- Trials: `trial_48h` and `trial_24h` (scheduled_at = trial_ends_at minus 48h / 24h)
- Monthly paid: renewal reminders at 2 days before the cycle date
- Yearly paid: renewal reminders at 7 days and 1 day before the cycle date
- All renewals scheduled at 09:00 user local time

## 14. Cut List

The following are explicitly cut from MVP scope:

- Social login
- Weekly billing
- Custom reminders
- Snooze
- Price alerts
- Spend trend
- Provider pause/downgrade
- Push (deferred; in-app alerts remain the fallback)
- Calendar screen

## 15. Design Artifacts

Visual design frames live in `docs/mobile/designs/` and are exported there for implementation reference. This document does not prescribe color, typography, spacing, or icon choices.

## 16. Exit criteria

This architecture document is ready to guide feature planning when approved decisions are reflected accurately, open decisions remain visibly open, mobile/backend responsibilities are separated, the API contract is identified as authoritative, push prerequisites and fallback are explicit, and MVP/post-MVP boundaries are clear.

**This document does not authorize implementation by itself.** Each vertical slice still requires its own specification, acceptance criteria, and explicit implementation approval.
