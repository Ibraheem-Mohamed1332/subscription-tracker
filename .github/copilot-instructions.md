# Subscription Tracker — Copilot CLI Repository Rules

## Workspace & Shell Execution
- Work strictly inside the repository root. Never modify `api/src/db/migrations/001_init.sql` or existing table/column names, enums, or DB constraints without an explicit new migration and approval.
- Run only single, simple commands one at a time using `npm.cmd` or `node` (never `npm` directly, and never PowerShell `foreach`, `if`, `{ ... }` script blocks, or `;` multi-statement commands).
- Never print or log secrets, passwords, raw refresh tokens, or `.env` values.

## Contract & Data Invariants
- Base URL path is `/api/v1` (e.g., `/api/v1/health`, `/api/v1/auth/register`, `/api/v1/subscriptions`).
- Use `snake_case` JSON field names matching `docs/rest-api-contract.md` and the backend Zod schemas.
- Represent money strictly as integer minor units (`BIGINT` in PostgreSQL; safe JS numbers within `Number.MAX_SAFE_INTEGER` in API JSON). Never use floating-point math for money.
- Use UTC ISO-8601 timestamps with a `Z` suffix (`TIMESTAMPTZ`) for instants, and local `YYYY-MM-DD` calendar dates (`DATE`) interpreted in the user's IANA timezone for billing/cycle dates.
- Scope every user-owned read/write by authenticated `user_id` from the verified access token. Never accept `user_id` as an authoritative client input, and return uniform `404 RESOURCE_NOT_FOUND` for missing or non-owned IDs.
- Return all errors in the frozen envelope:
  `{ "error": { "code": "...", "message": "...", "details": [{ "field": "...", "message": "..." }], "request_id": "<uuid>" } }`.