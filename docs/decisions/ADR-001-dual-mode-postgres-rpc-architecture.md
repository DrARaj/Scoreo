# ADR-001: Dual-Mode Postgres RPC Architecture

## Status
Accepted

## Date
2026-10-13 (extended for local laptop mode on 2026-10-13 in `f3c446c`; hardened for `pg_safeupdate` and `anon`-only grants on 2026-10-18 in `c97fb4d` and `9096852`)

## Context
Pitch Poll must run identically in two deployment environments:
1. **Online mode:** Static frontend files on Netlify talking directly to a managed Supabase PostgreSQL project.
2. **Offline / backup laptop mode:** A self-contained Node.js HTTP server (`local/server.mjs`) running an embedded PostgreSQL engine (`@electric-sql/pglite`) on a single Windows laptop when venue internet is unavailable or fails mid-event.

Key constraints shaping the boundary:
- Untrusted audience phones (hundreds of devices) and semi-trusted judge links (`?k=<token>`) hit the database API directly using a public client key. Raw table reads or writes would expose partial mid-vote averages, other judges' unrevealed scores, `host_hash`, or `jurors.token` values.
- Deadlines (`closes_at`), voting open/close checks, and archive immutability must be enforced by a single authoritative clock (`now()`), never trusted from client devices.
- Supabase runs all PostgREST RPC calls with `pg_safeupdate` enabled (rejecting any `UPDATE` or `DELETE` without a `WHERE` clause) and automatically grants execute permissions on new `public` functions to `authenticated`.
- Rebuilding the frontend per environment or maintaining two separate backend codebases would cause drift between cloud rehearsals and local event-day execution.

## Decision
Keep all relational state in a private PostgreSQL schema (`app`) and expose all client operations exclusively through 25 `SECURITY DEFINER` RPC functions in `public`, invoked via HTTP `POST /rest/v1/rpc/<fn>`:

1. **Private `app` schema (`supabase/schema.sql:10-98`):**
   - `revoke all on schema app from public;` and `enable row level security` with zero permissive policies on all **8 tables**: `app.event`, `app.teams`, `app.jurors`, `app.audience_votes`, `app.jury_scores`, `app.custom_sounds`, `app.audit_log`, and `app.archive`. (There is no `app.migrations` table; schema upgrades are idempotent inline SQL blocks in `supabase/schema.sql:105-138`.)
   - Append-only triggers (`app.forbid_change()` on `audience_votes` and `jury_scores`, bypassed only by transaction-local `app.allow_wipe = 'on'` inside `app.new_session` / `app.import_state`; and unconditional `app.forbid_archive_change()` on `app.archive`).
2. **Strict `public.*` RPC surface (`supabase/schema.sql:293-759`):**
   - **25 `SECURITY DEFINER` functions**: 9 read-only functions (matching `READS` in `local/server.mjs:102`) and 16 mutating functions.
   - Host-only functions verify `app.require_host(_pass)` using SHA-256 against `app.event.host_hash`.
   - Every function and trigger pins `set search_path = app, pg_temp`.
   - Every `UPDATE` and `DELETE` includes an explicit `WHERE` clause (`where id = 1`, `where true`, etc.) for `pg_safeupdate` compliance, guarded statically by `tests/db.test.mjs:295-301`.
   - Execute permissions are revoked from `public` and `authenticated`, and granted exclusively to `anon` (`supabase/schema.sql:744-759`).
3. **Runtime environment decoupling (`window.PP_CONFIG`):**
   - `app/src/lib/api.js` reads `window.PP_CONFIG` (`SUPABASE_URL`, `SUPABASE_KEY`).
   - Online deploys serve `app/public/config.js`; `local/server.mjs:509-512` intercepts `GET /config.js` dynamically and returns `{ SUPABASE_URL: location.origin, SUPABASE_KEY: 'local' }`, routing `POST /rest/v1/rpc/<fn>` into PGlite under `set role anon`.

## Alternatives Considered

### Direct PostgREST table CRUD with Row Level Security policies
- Pros: Zero custom SQL functions for basic reads and inserts; standard Supabase client workflow.
- Cons: Cannot easily hide `avg_score` before `closes_at` while still returning `votes` and `my_vote` on the same poll; pushes scoring math, timer transitions, and audit logging into browser JavaScript; `local/server.mjs` would have to reimplement PostgREST query parsing (`?select=`, filters) in Node.
- Rejected: Duplicates business logic across SQL and Node and increases the surface for mid-vote score leaks.

### Custom Node.js / Express REST API in front of PostgreSQL
- Pros: Familiar JSON route handlers; easy local testing.
- Cons: Cannot run inside Netlify's static hosting without managing a separate always-on API server alongside Supabase; splits validation and database transaction boundaries across two runtimes.
- Rejected: Eliminates the zero-server Supabase + static CDN architecture and introduces divergence between online and local modes.

## Consequences
- **Single build artifact:** `npm run build` outputs one static `dist/` directory that runs unmodified on Netlify and on `local/server.mjs`.
- **Single source of truth:** All scoring formulas, deadline enforcement, tie-breakers, and immutability guarantees live in `supabase/schema.sql` and are tested directly in `tests/db.test.mjs` under `set role anon`.
- **Discipline required on schema edits:** Contributors adding or modifying SQL in `supabase/schema.sql` must preserve `WHERE` clauses on every `UPDATE`/`DELETE`, pin `set search_path = app, pg_temp`, drop/re-grant `anon` permissions when changing parameter signatures, and keep `supabase/schema.sql` safe to re-run in one transaction.
- **No Supabase auth session support:** Revoking `authenticated` keeps the attack surface narrow, meaning Pitch Poll cannot later adopt Supabase Auth JWT sessions without explicitly updating role grants.
