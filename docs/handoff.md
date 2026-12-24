# Handoff, 24 December 2026

Where these decisions differ from older docs, this file wins until task S0 reconciles them.

## State on GitHub
- main: backend merged (auth, subscriptions CRUD/status/cancel/archive/simulator, presets, dashboard, reminder read/action, devices, CI).
- feat/mobile-mvp: main plus mobile docs and an Expo scaffold (health screen and API client). Not merged.
- Local uncommitted work is not reflected here. Check git.

## Known gaps in the backend
- Nothing creates reminders, advances renewal dates or converts expired trials.
- PATCH of current_period_end on a paid plan does not reset billing_anchor_date.
- users has no display_name. Only 2 of 20 presets have a cancel URL. No Figma preset.

## Decisions
- Tabs: Home, Subs, Insights (with simulator), Settings. Alerts from the bell, Archive from Settings.
- Reminders: trial 48h and 24h; monthly 2 days; yearly 7 days and 1 day; renewals at 09:00 user time. (Proposed; change before S1 if rejected.)
- Cut: social login, weekly billing, custom reminders, snooze, price alerts, spend trend, provider pause/downgrade, push, calendar screen, bank and transaction features.
- Savings = charges skipped after cancellation. 0 on the cancel day. Projections are labelled separately.
- Trials can be canceled, never paused. Simulator accepts active paid plans only.
- Currency is chosen at sign-up and permanent.
- UI follows frames to be exported to docs/mobile/designs/.

## Plan (details in docs/slice-prompts.md)
S0 setup, S1 lifecycle job, S2 auth and settings, S3 dashboard and add, S4 manage and cancel,
S5 trials, S6 rating and simulator, S7 alerts, S8 archive.
Optional: S9 budget, S10 cancel guides. Release: R1 QA, R2 deploy, R3 APK, R4 docs.
Never cut S6 or S7.
