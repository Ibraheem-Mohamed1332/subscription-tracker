# Mobile Demo Sprint

This document narrows `01-mobile-architecture.md`, `02-feature-breakdown.md` and `03-user-flows.md` to the demo build. Where scope differs, this document wins for the deadline. The REST contract (`docs/rest-api-contract.md`) still wins on API shapes.

## Demo goal
Register or sign in → dashboard → add a paid subscription → open it → cancel it → totals update.

## Decisions closed
| ADR | Decision |
| --- | --- |
| MOB-ADR-005 Styling | React Native `StyleSheet` |
| MOB-ADR-006 Visual design | Auth screens in `docs/mobile/designs/` set the colors, type and spacing |
| MOB-ADR-007 HTTP | Built-in `fetch`, one client |
| MOB-ADR-008 Tokens | `expo-secure-store`, one shared in-flight refresh |
| MOB-ADR-009 Push | Deferred, not implemented |
| MOB-ADR-010 Routes | `(auth)/sign-in`, `(auth)/register`, `(app)/index`, `(app)/add`, `(app)/subscription/[id]` |

## Slices
| ID | Scope (from 02) | Done when | Commit |
| --- | --- | --- | --- |
| M0 | F0.1–F0.4 | App runs on the emulator and shows API health | `chore(mobile): scaffold expo app and api client` |
| M1 | F0.5, F1.1–F1.4 | Register, sign in, restart keeps session, sign out | `feat(mobile): add authentication and session` |
| M2 | F3.1, F2.3 | Adding a paid subscription changes the server total | `feat(mobile): add dashboard and paid subscription form` |
| M3 | F2.1, F2.6, F2.8 | Canceling removes the item and lowers the total | `feat(mobile): add subscription list, detail and cancel` |

**Code freeze: 04:00.** An unfinished slice is left out of the demo.

## Not in this build
Trials, edit, delete, pause/resume, presets, value rating, simulator screen, archive screen, reminders, push, settings screen. Describe these as "backend ready, mobile pending" only where the backend really has them. Reminder generation and push delivery are **not** implemented.

## Rules
- Server owns all money totals. The client never sums subscriptions.
- Money is integer minor units. Convert typed text to an integer without float math.
- `current_period_end` is a `YYYY-MM-DD` string. Never turn it into a UTC instant.
- JSON stays `snake_case`. Request bodies are strict: send no extra fields.
- Never log passwords or tokens.
- Emulator API URL: `http://10.0.2.2:3000/api/v1`, set through `EXPO_PUBLIC_API_URL`.

## Workflow per slice
1. Branch `feat/mobile-mvp`, created from `docs/mobile-foundation`. One commit per slice.
2. Copilot implements one slice, runs the typecheck, commits and **stops**.
3. You review the diff (`git show --stat`, then `git show`) and test on the emulator.
4. If it passes, you push. If not, fix it in a new commit before the next slice.
