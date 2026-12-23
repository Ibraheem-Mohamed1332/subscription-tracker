# Subscription Tracker Documentation

Subscription Tracker is an Android-first mobile application (built with **Expo + React Native** and **TypeScript**) backed by a **Node.js + Express + TypeScript + Zod** REST API and **PostgreSQL 17**, designed to help students, young professionals, and freelancers track recurring subscriptions and free trials, understand normalized spend, and decide whether to keep or cancel before charges hit.

## Non-Negotiable System Invariants
- **Server Authority:** The backend is authoritative for monetary math, trial-to-paid conversions, renewal advancement, dashboard aggregations, exception buckets, reminder deduplication, and savings calculations.
- **Integer Minor Units:** Money is stored as integer minor units (`BIGINT` in PostgreSQL) paired with the user's single immutable ISO 4217 `currency_code` (selected at sign-up). Never use floating-point money math.
- **UTC vs. Local Calendar Dates:** Instants (`created_at`, `updated_at`, `trial_ends_at`, `canceled_at`, `scheduled_at`, `delivered_at`, `read_at`) use `TIMESTAMPTZ` in UTC (`Z` suffix). Billing cycle boundaries (`current_period_end`, `billing_anchor_date`, `target_cycle_date`) use `DATE` in the user's IANA timezone.
- **Strict Ownership & Safe Enumeration:** Every user-owned query and mutation is scoped by authenticated `user_id`. Cross-user or missing IDs return `404 RESOURCE_NOT_FOUND`.
- **Lifecycle Semantics:** Active paid subscriptions contribute to current spend and renewal reminders. Paused subscriptions are excluded from spend and renewal reminders (with explicit UI copy noting provider billing is not paused). Canceled subscriptions move to the archive with `canceled_at` rather than being hard-deleted during cancellation.

## Documentation Index
- [Product & UX Specification](./product-ux-specification.md) — Scope, tiers, 8 frozen screens, UX guardrails, cut triggers, and labeled Stage 1 simulated research summary.
- [PRD & Acceptance Criteria](./prd-acceptance-criteria.md) — Stories (`AUTH-01` through `CANCEL-01`), edge cases, and non-functional requirements.
- [Architecture & ERD](./architecture-erd.md) — Seven-table PostgreSQL model, lifecycle rules, money math, and ADR-001.
- [REST API Contract](./rest-api-contract.md) — `/api/v1` endpoints, request/response shapes, status codes, pagination, and error envelope.
- [Lifecycle & Runbook](./lifecycle-runbook.md) — 7-day execution plan, Definition of Ready/Done, risk register, QA strategy, and local Docker/DB runbook.

## Mobile Documentation
- [Mobile Architecture](./mobile/01-mobile-architecture.md) — Approved Expo Router and TanStack Query direction, system boundaries, notification responsibilities, and open architecture decisions.
- [Mobile Feature Breakdown](./mobile/02-feature-breakdown.md) — MVP vertical slices, dependencies, acceptance criteria, implementation order, and per-slice review workflow.
- [Mobile User Flows](./mobile/03-user-flows.md) — Contract-aligned authentication, subscription lifecycle, dashboard, simulator, reminders, archive, settings, and recovery journeys.
- [Mobile Demo Sprint](./mobile/04-tonight-sprint.md) — Deadline-focused demo scope, closed decisions, M0–M3 slices, and implementation rules.
