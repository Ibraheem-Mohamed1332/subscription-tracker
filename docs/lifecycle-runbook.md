# Lifecycle & Runbook

## Git Workflow & Branch Hygiene
- **Repository Initialization:** If the project folder is not yet a Git repository, initialize it with `git init -b main` before starting feature slices, and verify `.gitignore` excludes `.env`, `api/.env`, `node_modules/`, `dist/`, and any build artifacts or secret files.
- **Branching Rule:** Never commit directly to `main` once the initial baseline commit is in place. Create a dedicated feature or slice branch per task (for example, `chore/docs-and-git-setup`, `feat/slice-1-auth`, `feat/slice-2-subscriptions`).
- **Commit & Review Discipline:** Use clear conventional commits (such as `docs: add frozen v1.1 project documentation` or `feat(auth): implement refresh token rotation and reuse revocation`), run verification checks before committing, and merge/keep clean slice history without staging secrets or raw tokens.
- **Copilot CLI Command Rule:** Execute Git and `npm.cmd` commands one single command at a time without chaining (`&&`, `;`) or multi-line script blocks.

## 7-Day Execution Cadence
- **Day 1:** Governance, PRD/acceptance criteria, ERD/API contract freeze, local Docker + PostgreSQL + migrations/seed verification, push spike, and preset cancel URL curation.
- **Day 2:** Vertical Slice 1 (Health + Auth & Refresh-Token Rotation) and Vertical Slice 2 (Subscriptions CRUD, trial/paid invariants, and renewal advancement) + initial mobile screens against mock/contract.
- **Day 3:** Presets (`GET /api/v1/presets`), pause/resume (`PATCH /api/v1/subscriptions/{id}/status`), dashboard (`GET /api/v1/dashboard`), and connecting mobile screens to real API.
- **Day 4:** Reminder generation, `read` / `action` endpoints, and end-of-day push notification gate.
- **Day 5:** Value ratings, savings simulator (`POST /api/v1/subscriptions/simulator`), cancel endpoint (`POST /api/v1/subscriptions/{id}/cancel`), archive (`GET /api/v1/subscriptions/archive`), and full core-loop test.
- **Day 6:** Full QA/integration pass, Docker deployment, monitoring/logging, and Android build verification.
- **Day 7:** Final freeze, demo script/backup, project report, retrospective, and technical-debt log.

## Definition of Ready (DoR) & Definition of Done (DoD)
- **Ready:** Story has clear acceptance criteria, schema/contract alignment, and identified dependencies before work begins.
- **Done:** Code passes `typecheck`, `build`, and automated tests; enforces `user_id` ownership and Zod validation; logs no secrets; and is verified against the real database/API.

## Key Risks & Mitigations
- **Push delivery / emulator setup:** Time-box push spike and fall back to in-app alerts at the Day 4 gate if needed.
- **Renewal & month-end / leap-day date math:** Advance from `billing_anchor_date` with explicit boundary tests rather than worker run dates.
- **Trial vs. paid state drift:** Enforce strict schemas and DB checks so trial and paid fields never mix.
- **Stale/missing provider cancel URLs:** Only mark verified HTTPS URLs; show manual cancellation guidance when `cancel_url` is `null`.
- **Cross-user access or token replay:** Scope every repository query by `user_id` and rotate refresh tokens atomically with family revocation on reuse.

## Technical Debt Notes
- Trial cancellation requires a new migration to relax the current database check that only permits active trial rows.

## Testing & QA Strategy
- **Unit Tests:** Yearly-to-monthly rounding, month-end/leap-day date advancement, dashboard aggregations, simulator savings, and reminder eligibility.
- **Integration Tests (Real PostgreSQL):** Auth register/login/refresh/replay/logout, subscription CRUD & ownership isolation (`404` on foreign IDs), status/cancel/archive transitions, and reminder deduplication (`UNIQUE (subscription_id, reminder_type, target_cycle_date)`).
- **Android / Client Verification:** Test key flows, loading/empty/error states, `48dp` touch targets, and token refresh across emulator profiles.

## Local Database & Verification Commands (Single Commands)
Run one command at a time from the repository root:
1. `git init -b main`
2. `git status`
3. `docker compose up -d`
4. `npm.cmd --prefix api run db:migrate`
5. `npm.cmd --prefix api run db:seed`
6. `npm.cmd --prefix api run db:verify-constraints`
7. `npm.cmd --prefix api run typecheck`
8. `npm.cmd --prefix api run build`
9. `npm.cmd --prefix api test`