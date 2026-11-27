# Contributing to Pitch Poll

Thank you for helping improve Pitch Poll. This guide gets you from a fresh clone to a verified build and test run, and documents the branching, database, and testing rules every change must follow.

---

## 1. Prerequisites

- **Node.js `>=20.19` or `>=22.12`** (required by Vite `8.3.4`; Netlify builds pin `NODE_VERSION = "22"` in [`netlify.toml`](netlify.toml)).
- **npm** (bundled with Node.js).
- **Optional (desktop app):** run `npm install` inside `desktop/` to get Electron and electron-builder. See [docs/desktop-app.md](docs/desktop-app.md).
- **Optional (browser/integration suites):** Python 3 with Playwright (`pip install playwright && playwright install`) to run `tests/*.py`.
- **Windows caveats:**
  - The one-click launchers (`Start Pitch Poll.bat`, `Resume Last Session.bat`, `Start Backup Laptop.bat`, `Open Projector Screen.bat`) target Windows Command Prompt and PowerShell.
  - `local/server.mjs` auto-downloads `cloudflared-windows-amd64.exe` (`2026.9.3`), uses `taskkill /F /IM cloudflared.exe` when replacing dead tunnels, and launches Microsoft Edge (`msedge --autoplay-policy=no-user-gesture-required`) for the projector window.
  - `tests/sound_test.py` uses `channel='msedge'`, and `tests/archive_test.py` uses Windows `CREATE_NEW_PROCESS_GROUP` + `CTRL_BREAK_EVENT`.
  - On macOS/Linux, pass `--no-browser --no-tunnel` when running `local/server.mjs` (or use `npm run dev` for in-memory API development).

---

## 2. Quick Start (New-Contributor Smoke Test)

Run these commands from the repository root:

```bash
npm install
npm test
npm run build
```

Expected results:
- `npm test` runs `node --test tests/db.test.mjs tests/walk.test.mjs` (voting rules, branding, scoring, security, decoy walk) against in-memory `@electric-sql/pglite` (`0.5.8`) and passes **39/39** tests.
- `npm run build` compiles all 6 HTML entrypoints (`index`, `jury`, `screen`, `host`, `results`, `soundlab`) into `dist/` with exit code `0`.

---

## 3. Local Development Workflow

Pitch Poll uses a two-process workflow for hot-reloading UI edits against the local PostgreSQL RPC engine:

1. **Terminal 1 (API + in-memory PGlite on port `8787`):**
   ```bash
   npm run dev
   ```
   This runs `node local/server.mjs --memory` (no snapshot files, no archive exports, no tunnel).
2. **Terminal 2 (Vite dev server with HMR):**
   ```bash
   npm run dev:ui
   ```
   `vite.config.js` proxies `/rest` and `/config.js` to `http://localhost:8787`, so all 6 pages talk to your in-memory database while hot-reloading React edits.
3. Open pages on the Vite port (typically `http://localhost:5173`):
   - Audience phone view: `/` (`app/index.html`)
   - Projector screen: `/screen.html`
   - Host control panel: `/host.html` (default password: `change-me`)
   - Jury scoring view: `/jury.html?k=<token>` (copy link from Host -> Judges)
   - Public standings: `/results.html`
   - Sound audition tool: `/soundlab.html` (auditions generated synths; recorded candidates require a local gitignored `app/public/sound-lab/` directory)

To test the production `dist/` bundle exactly as shipped to an event laptop, build first (`npm run build`) and run `npm start` (`--fresh`) or `npm run resume` (`--resume`). See [the Local Dev Walkthrough](docs/tutorials/local-dev-walkthrough.md) for a step-by-step exercise.

---

## 4. Branching and Deployment Model

Pitch Poll has **two branches only**. Merging into one of them can change the live site, so read this section before you merge.

| Branch | Purpose | Supabase project (`app/public/config.js`) | What happens on push or merge |
|---|---|---|---|
| `master` | The live site | `xoxvpdpyxnlggovknqqs.supabase.co` (Round 1 project, the permanent home) | Merging deploys `phic2026-vote.netlify.app` on Netlify **and** re-runs `supabase/schema.sql` on the Round 1 database through `.github/workflows/supabase-schema.yml` (`SUPABASE_DB_URL` Session pooler secret) |
| `next` | All new work (branding, desktop app, docs) | `xoxvpdpyxnlggovknqqs.supabase.co` (switched at the go-live merge, 2026-11-27) | Deploys nothing |

See [ADR-012](docs/decisions/ADR-012-two-branches-master-live-next-development.md) for why, and [ADR-009](docs/decisions/ADR-009-one-database-for-every-round-audience-on-off-is-jury-weight-100.md) for the single database.

**Day-to-day rules:**
- Work on `next` (or a short branch off it) and merge back into `next`. Do not push to `master` for new work.
- **Never merge into `master` during a live event.** A merge triggers a Netlify rebuild and the schema workflow.
- Only the owner decides when to merge `next` into `master`.

**Go-live merge rule (planned before 1 Dec 2026, for Round 2 on 14 Dec 2026):**
1. Before the merge, set `app/public/config.js` on `next` to the Round 1 project, `xoxvpdpyxnlggovknqqs`. If it still holds `amuumfbvjrjoptonmgja`, the live site would talk to the old Round 2 database.
2. Run `npm test` and `node --test tests/docs.test.mjs`.
3. Merge `next` into `master`. Netlify rebuilds and the workflow upgrades the Round 1 database in place. The upgrade is idempotent: it keeps data, the host password hash and the host's settings.
4. Open the live host page, run **Start new event**, and rehearse (the checklist is in [TODOS.md](TODOS.md) and [docs/howto-run-a-new-event.md](docs/howto-run-a-new-event.md)).
5. Delete `next`. The old Round 2 setup (separate project, manual drag-and-drop site) is then retired; its exact source stays in the git tag `round-2-site`.

**Committed `app/public/config.js`:** The `SUPABASE_URL` and `SUPABASE_KEY` (`sb_publishable_*` anon key) in `app/public/config.js` are intentionally public. Never replace them with a Supabase service-role key or paste real passwords into `.env` or docs (see [`.env.example`](.env.example)).

---

## 5. Testing Tiers and Known Caveats

| Command / File | Scope | Status | Notes |
|---|---|---|---|
| `npm test` (`tests/db.test.mjs`, `tests/walk.test.mjs`) | Schema security, RPC rules, branding and logo limits, audience On/Off and scoring, decoy walk | **Passing (39/39)** | `db.test.mjs` switches audience voting On (`jury_weight` below 100) for audience tests and checks `100` separately. |
| `node --test tests/docs.test.mjs` | Documents against the code: links, counts, names, stale claims | **Passing (105 checks)** | Every package script named in README, CONTRIBUTING or CLAUDE must exist in `package.json` or `desktop/package.json`. It also starts a local server and runs `npm test` and `npm run build`. |
| `cd desktop && npm test` | Desktop app: library code, server, developer drop box | **Passing (16)** | Run `npm install` in `desktop/` first. |
| `npm run e2e` (in `desktop/`) | Desktop app end to end: Offline event, and Online event with laptop switch-over | Needs Electron installed in `desktop/node_modules` | Opens real windows; leave the mouse alone while it runs. |
| `node tests/mirror_test.mjs` | `--mirror` active-passive sync and takeover | Needs audience voting On | Calls `cast_vote`, which the database refuses while `jury_weight = 100`. |
| `node tests/load.mjs <url> <key> <pass> [phones] [secs]` | High-concurrency voting load generator | Needs audience voting On | Switch audience voting On in the host page before running. |
| `tests/e2e.py` | Full show with Playwright | Switches audience voting On first | Plays a whole show: teams, voting, reveal, winners. |
| `tests/full_mock.py`, `tests/demo_show.py`, `tests/sound_test.py` | Playwright browser suites | Outdated in places | Assume audience voting On; `sound_test.py` also needs Windows Edge (`channel='msedge'`). |
| `tests/archive_test.py`, `tests/stress_event.py` | Crash-recovery and 500-phone stress tests | Outdated assertions | `archive_test.py` still looks for 4 CSV buttons instead of `Excel record` (`.xlsx`); `stress_event.py` asserts `jury_weight == 75` and old split-plate logos. |

See [`TODOS.md`](TODOS.md) for the list of test updates still needed.

---

## 6. Database and Security Rules (`supabase/schema.sql`)

Any edit to `supabase/schema.sql` must preserve all five invariants below:

1. **`pg_safeupdate` `WHERE` clauses:** Supabase runs PostgREST calls with `pg_safeupdate`, which rejects any `UPDATE` or `DELETE` without a `WHERE` clause, even inside `SECURITY DEFINER` functions. Always write `where id = 1` or `where true`. `tests/db.test.mjs` enforces this statically across the entire SQL file.
2. **Pin `search_path`:** Every function and trigger in `app.*` and `public.*` must declare `set search_path = app, pg_temp`.
3. **`anon`-only grants:** `supabase/schema.sql` revokes all privileges on `app.*` from `public`, revokes execute on `public.*` from `public` and `authenticated`, and grants execute exclusively to `anon`. Whenever you add or change a `public.*` function signature, update the `grant execute` block at the bottom of `supabase/schema.sql` (and drop the old signature if parameter types changed).
4. **Append-only triggers:** `app.forbid_change()` blocks updates/deletes on `audience_votes` and `jury_scores` unless transaction-local `app.allow_wipe = 'on'` is set (only inside `app.new_session` and `app.import_state`). `app.forbid_archive_change()` unconditionally blocks mutations on `app.archive`.
5. **Idempotent single-transaction upgrades:** CI runs `psql -v ON_ERROR_STOP=1 --single-transaction -f supabase/schema.sql`. Never wipe data, reset `host_hash`, or overwrite Host runtime settings (`jury_weight`, `criteria`, `title`) on re-run.

---

## 7. Documentation and ADR Conventions

Pitch Poll follows the [Diataxis framework](https://diataxis.fr/):
- **Architecture & Decisions:** Update [`ARCHITECTURE.md`](ARCHITECTURE.md) when module boundaries or data flows change, and add a numbered ADR under [`docs/decisions/`](docs/decisions/README.md) before reversing or replacing an existing architectural choice (never delete old ADRs; supersede them).
- **API & Reference:** Keep [`docs/reference-api.md`](docs/reference-api.md) and [`docs/reference.md`](docs/reference.md) aligned with `supabase/schema.sql` and `local/server.mjs`.
- **Release & Debt Tracking:** Record user-visible changes in [`CHANGELOG.md`](CHANGELOG.md) (citing dates and short commit hashes), capture deferred work or known bugs in [`TODOS.md`](TODOS.md), and keep every doc reachable within 2 clicks of [`README.md`](README.md).
