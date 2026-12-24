# orbit (Subscription Tracker): rules for coding agents

Read this file, then docs/handoff.md, before any work.

## Stack
api/: Node, Express, TypeScript, Zod 4, PostgreSQL 17. mobile/: Expo, React Native, TypeScript (Android first).

## Shell (Windows PowerShell)
- One simple command at a time. Use npm.cmd or node, never npm. No ;, &&, foreach, if or script blocks.
- Only exception: npx.cmd expo install <package>, run inside mobile/.

## Workflow
- One vertical slice per branch: contract, backend, tests, mobile, verify, commit. Stop after the commit.
- Never push, merge, deploy, or commit to main.
- Ask before deleting files or adding a dependency.
- If code, docs and the task disagree, stop and say so.

## Invariants
- API base path /api/v1, snake_case JSON, contract in docs/rest-api-contract.md.
- Money is integer minor units (BIGINT). No floating point money math. The server owns totals and savings.
- Instants are UTC with Z. Billing dates are YYYY-MM-DD in the user's timezone. Never build them with toISOString() on the device.
- Scope every user-owned query by user_id from the access token. Missing or foreign IDs return 404 RESOURCE_NOT_FOUND.
- Errors use the frozen envelope: {"error":{"code","message","details":[],"request_id"}}.
- Never edit 001_init.sql. Schema changes need a new, approved, idempotent migration (db:migrate re-runs every file).
- Never read out, print, log or commit secrets or .env values.
- Mobile response schemas use z.object, not z.strictObject. Request schemas stay strict.

## Verification
- npm.cmd --prefix api run typecheck
- npm.cmd --prefix api run build
- npm.cmd --prefix api run db:migrate
- npm.cmd --prefix api run db:verify-constraints
- npm.cmd --prefix api test
- npm.cmd --prefix mobile run typecheck

New test files must be added to the "test" script in api/package.json, or they never run.
Never weaken or delete a test or constraint to get a pass.
