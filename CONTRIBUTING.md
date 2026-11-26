# Contributing to Pitch Poll

Thank you for helping improve Pitch Poll. This guide gets you from a fresh clone to a verified build and test run, and documents the branching, database, and testing rules every change must follow.

---

## 1. Prerequisites

- **Node.js `>=20.19` or `>=22.12`** (required by Vite `8.3.4`; Netlify builds pin `NODE_VERSION = "22"` in [`netlify.toml`](netlify.toml)).
- **npm** (bundled with Node.js).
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
- `npm test` runs `node --test tests/db.test.mjs tests/walk.test.mjs` against in-memory `@electric-sql/pglite` (`0.5.8`) and passes **30/30** tests.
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

Pitch Poll maintains two active deployment branches. Keep their configurations separate:

| Branch | Purpose | Default `jury_weight` | Supabase Project (`app/public/config.js`) | Deploy Path |
|---|---|---|---|---|
| `master` | Round 1 (mixed jury + audience) | `75` | `xoxvpdpyxnlggovknqqs.supabase.co` | Auto-deploys to Netlify (`phic2026-vote.netlify.app`) + `.github/workflows/supabase-schema.yml` (`SUPABASE_DB_URL` Session pooler secret) |
| `2nd-round` | Round 2 (jury-only scoring) | `100` | `amuumfbvjrjoptonmgja.supabase.co` (`phic2026-round2`) | Manual `npm run build` drag-and-drop to Netlify (`pitch-poll-round2-site`) + manual SQL Editor paste of `supabase/schema.sql` |

**Important warnings:**
- **Do not mix `reusable-branding`:** A separate unmerged local branch (`reusable-branding`) experiments with DB-stored branding logos and is not part of `master` or `2nd-round`.
- **Never push to `master` during a live event:** Pushes to `master` trigger both Netlify rebuilds and `.github/workflows/supabase-schema.yml`.
- **Committed `app/public/config.js`:** The `SUPABASE_URL` and `SUPABASE_KEY` (`sb_publishable_*` anon key) committed in `app/public/config.js` are intentionally public; never replace them with a Supabase service-role key or paste real passwords into `.env` or docs (see [`.env.example`](.env.example)).

---

## 5. Testing Tiers and Known `2nd-round` Caveats

| Command / File | Scope | Current Status on `2nd-round` | Notes |
|---|---|---|---|
| `npm test` (`tests/db.test.mjs`, `tests/walk.test.mjs`) | Schema security, RPC rules, decoy walk | **Passing (30/30)** | `db.test.mjs` explicitly lowers `jury_weight` to `75` for audience tests and verifies `100` separately. |
| `node tests/mirror_test.mjs` | `--mirror` active-passive sync & takeover | **Requires `jury_weight < 100`** | Calls `cast_vote` at line 42 without lowering `jury_weight` from `100` first. |
| `node tests/load.mjs <url> <key> <pass> [phones] [secs]` | High-concurrency voting load generator | **Requires `jury_weight < 100`** | Lower `jury_weight < 100` in Host settings before running on `2nd-round`. |
| `tests/e2e.py`, `tests/full_mock.py`, `tests/demo_show.py`, `tests/sound_test.py` | End-to-end Playwright browser suites | **Outdated for `jury_weight = 100`** | Assert `.s-qr` visibility or call `cast_vote`, which Round 2 disables by default; `sound_test.py` also requires Windows Edge (`channel='msedge'`). |
| `tests/archive_test.py`, `tests/stress_event.py` | Crash-recovery and 500-phone stress tests | **Outdated assertions** | `archive_test.py` still looks for 4 CSV buttons instead of `Excel record` (`.xlsx`) and fails `cast_vote`; `stress_event.py` asserts `jury_weight == 75` and removed split-plate logos (`alpha.svg`). |

See [`TODOS.md`](TODOS.md) for the full list of test updates needed on `2nd-round`.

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
