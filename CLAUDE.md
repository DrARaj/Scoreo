# CLAUDE.md

Instructions for AI coding agents working in `pitch-poll-master`. Follow these conventions and settled ADRs without re-litigating them.

---

## Repository Layout

```text
pitch-poll-master/
├── README.md                  # Landing page & 2-click doc index
├── ARCHITECTURE.md            # System diagrams, dual-mode transport & schema isolation
├── CONTRIBUTING.md            # Setup, branching, testing & SQL rules
├── CHANGELOG.md               # History reconstructed from git log (master, 2nd-round, next)
├── TODOS.md                   # Open work (go-live, signing, transfer), bugs, test drift & deferred design items
├── NOTICE.md                  # Third-party licences, logos, desktop app parts
├── .env.example               # Optional PP_HOST_PASS & SUPABASE_DB_URL placeholders
├── package.json / vite.config.js  # ESM React 19 + Vite 8 multi-page build (6 HTML pages)
├── supabase/schema.sql        # Private app.* schema (9 tables, 10 app.* helpers) + 31 public.* RPCs
├── local/server.mjs           # Local HTTP + PGlite 0.5.8 + cloudflared + --mirror server (--home, /status)
├── desktop/                   # Electron desktop app (own package.json; see docs/desktop-app.md)
│   ├── main.cjs, preload.cjs  # Main process, windows, menus; runs local/server.mjs in a utility process
│   ├── lib/                   # archives, devbox, health, online, outbox, settings, util (.cjs)
│   ├── ui/                    # Start window (start.html / start.js / start.css)
│   ├── test/                  # 16 unit tests (npm test) + app.e2e.mjs, online.e2e.mjs (npm run e2e)
│   ├── devbox.sql             # Insert-only drop box for developer reports (ADR-011)
│   ├── dev-dropbox.json       # Drop box address and key (still empty)
│   └── scripts/               # stage.mjs (copies the build into the app), icon.mjs (makes build/icon.png)
├── app/
│   ├── *.html                 # 6 entrypoints: index, jury, screen, host, results, soundlab
│   ├── public/                # _headers, config.js, heal.js, brand/, sounds/
│   └── src/
│       ├── ui.jsx, styles.css # Shared UI, Masthead, branding header/footer and logo plate (logos come from get_branding)
│       ├── lib/               # api.js, walk.js, sounds.js, showSound.js, record.js
│       ├── pages/             # Audience, Jury, Screen, ShaderBg, Host, Results, SoundLab
│       └── bits/              # Adapted react-bits animation components
├── docs/
│   ├── decisions/             # ADR-001..ADR-012 + index README.md
│   ├── tutorials/             # first-local-event.md, local-dev-walkthrough.md
│   └── *.md                   # desktop-app.md, howto-run-a-new-event.md, reference-api.md, reference.md, how-it-works.md, design.md, etc.
└── tests/                     # db.test.mjs, walk.test.mjs, docs.test.mjs, mirror_test.mjs, load.mjs, *.py
```

Ignore gitignored/local cache folders if present (`node_modules/`, `dist/`, `local-data/`, `target/`, `.pytest_cache/`, `app/public/sound-lab/`). Do not document or depend on `app/public/sound-lab/` existing on disk.

---

## Canonical Commands

- `npm test` — Runs `node --test tests/db.test.mjs tests/walk.test.mjs` (39/39 passing in-memory tests).
- `node --test tests/docs.test.mjs` — Checks the documents against the code (105 checks). Every package script named in README, CONTRIBUTING or CLAUDE must exist in `package.json` or `desktop/package.json`.
- `npm run build` — Runs `vite build`, compiling all 6 pages into `dist/` (`base: './'`).
- `npm run dev` — Runs `node local/server.mjs --memory` (ephemeral PGlite API server on `:8787`).
- `npm run dev:ui` — Runs `vite` dev server, proxying `/rest` and `/config.js` to `http://localhost:8787`.
- `npm start` — Runs `node local/server.mjs --fresh` (archives prior session, starts clean).
- `npm run resume` — Runs `node local/server.mjs --resume` (recovers snapshots + `journal.jsonl`).
- Desktop app (from `desktop/`): `cd desktop && npm test` (16 tests), `npm run e2e` (offline and online-failover end to end), `npm start` (stage and open the app), `npm run dist` (builds `Pitch Poll Setup 1.0.0.exe` and `PitchPoll-portable-1.0.0.exe` in `desktop/release/`).

Node `>=20.19` or `>=22.12` is required (`netlify.toml` pins `NODE_VERSION = "22"`).

---

## Active Branch & Deployment Context

- **Two branches only (2026-11-26):** `master` = the live site (auto-deploys `phic2026-vote.netlify.app` and re-runs `supabase/schema.sql` on the Round 1 database `xoxvpdpyxnlggovknqqs` via `.github/workflows/supabase-schema.yml`). `next` = all new work: reusable branding (host-editable round / stage, text lines, logos, audience On/Off), live preview, the desktop app (`desktop/`, `docs/desktop-app.md`) and the documentation pass. Pushing `next` deploys nothing.
- **Go-live:** merge `next` into `master` only when the owner says so (planned before 1 Dec 2026, for Round 2 on 14 Dec). At that merge `app/public/config.js` must point at the Round 1 project (`xoxvpdpyxnlggovknqqs`), the permanent home; `next` still carries the Round 2 project from `2nd-round`. Then delete `next`.
- **Round 2 site today:** the separate `phic2026-round2` project (`amuumfbvjrjoptonmgja`), updated by hand from the `pitch-poll-round2-site` folder; its exact source is tag `round-2-site`. It is retired after the merge.
- **Scoring rule (owner, 2026-11-26):** audience On with a team that got no audience votes → its audience part is 0 (tested in `tests/db.test.mjs`).

---

## Non-Negotiable Invariants

### Database (`supabase/schema.sql`) — see [ADR-001](docs/decisions/ADR-001-dual-mode-postgres-rpc-architecture.md) & [ADR-007](docs/decisions/ADR-007-configurable-jury-weight-and-round-2-jury-only-default.md)
1. **Schema isolation:** All **9** tables live in private `app.*` (`event`, `teams`, `jurors`, `audience_votes`, `jury_scores`, `custom_sounds`, `logos`, `audit_log`, `archive`; there is **no** `migrations` table), with **10** private `app.*` helper functions. Expose browser operations only via the **31** `public.*` `SECURITY DEFINER` RPCs (11 read-only, 20 mutating).
2. **`pg_safeupdate` compliance:** Every `UPDATE` and `DELETE` in `supabase/schema.sql` MUST include a `WHERE` clause (`where id = 1`, `where true`, etc.). `tests/db.test.mjs` (around line 292) enforces this statically.
3. **Function hardening:** Pin `set search_path = app, pg_temp` on every function and trigger. Grant execute ONLY to `anon`; keep `public` and `authenticated` revoked (the `grant execute` block, `schema.sql:920`).
4. **Append-only integrity:** `audience_votes` and `jury_scores` are protected by `app.forbid_change()` (bypassed only via transaction-local `app.allow_wipe = 'on'` in `app.new_session` / `app.import_state`). `app.archive` is unconditionally immutable (`app.forbid_archive_change()`).
5. **Branding and logo limits:** Round, welcome, theme and footer lines are `app.event` columns (at most 200 characters each; empty means hidden everywhere). Logos live in `app.logos` (PNG, JPEG, SVG or WebP, base64 at most 1,400,000 characters (about 1 MB), at most 16 logos). Every logo or text change calls `app.bump_brand()`, which raises `app.event.brand_rev`; `get_state`, `get_results` and `jury_get` carry the text lines and `brand_rev`, and pages call `get_branding` only when `brand_rev` changes. The 4 starting logos are seeded once, guarded by `app.event.logos_seeded`; never re-seed them on a schema re-run. `admin_export` carries the logos and `app.import_state` keeps the local `brand_rev` until they arrive. See [ADR-008](docs/decisions/ADR-008-host-editable-branding-stored-in-the-database.md).
6. **Audience On/Off is `jury_weight`:** 100 is Off (`cast_vote` raises `this round is scored by the jury only`), below 100 is On. A team with no audience votes scores 0 for the audience part. Only `app.team_stats` computes the final score; every page shows that figure. See [ADR-009](docs/decisions/ADR-009-one-database-for-every-round-audience-on-off-is-jury-weight-100.md).
7. **Idempotent upgrades:** `supabase/schema.sql` must remain safe to re-run in a single transaction without wiping data, resetting `host_hash`, or overriding Host `jury_weight` (preserved by `app.event.jury_only_r2`).

### Local Server (`local/server.mjs`) — see [ADR-003](docs/decisions/ADR-003-in-memory-pglite-snapshots-and-wal-journal.md) & [ADR-005](docs/decisions/ADR-005-active-passive-laptop-mirror-with-atomic-takeover.md)
1. **Single-connection serialization:** All PGlite calls MUST go through `serial()` under `set role anon` / `reset role`. Keep the `READS` set (`local/server.mjs:105`, 11 RPCs, including `get_branding` and `get_version`) accurate so every mutating RPC calls `changed()` and triggers `takeOver(fn)`.
2. **Crash durability:** Write and `fsyncSync` `journal.jsonl` entries for accepted `cast_vote` and `jury_submit` calls **before** returning `'ok'`. Snapshots use `.tmp` -> `fsyncSync` -> `renameSync`.
3. **Atomic `--mirror` takeover:** `takeOver(fn)` flips `mirroring = false` inside `serial()`, preventing any in-flight `admin_export` sync from overwriting post-takeover local state.
4. **Desktop app contract:** `--home DIR` holds the writable working files (`local-data`, `cloudflared`; default is the repo folder). `GET /status` answers this laptop only, with JSON `{app, mode, port, lanIp, publicUrl, sessionFolder, mirror, mirroring, copiedAt, downSince, tookOverAt}`. The server stops cleanly on a parent "stop" message. See [ADR-010](docs/decisions/ADR-010-electron-desktop-app.md) and [docs/desktop-app.md](docs/desktop-app.md).
5. **Developer drop box is insert-only:** the key in `desktop/dev-dropbox.json` may only add rows, and every screen of the app says so and has an off switch ([ADR-011](docs/decisions/ADR-011-developer-reports-to-insert-only-drop-box.md)). Never add a read path.

### Frontend & Privacy — see [ADR-002](docs/decisions/ADR-002-adaptive-http-polling-over-realtime-websockets.md) & [ADR-006](docs/decisions/ADR-006-split-bundle-webgl-projector-and-decoy-voting-bar.md)
1. **Anti-spoiler voting:** Never expose live audience averages or score histograms before `now() >= closes_at`. While voting is open (`jury_weight < 100`), `Screen.jsx` shows `?` and the `app/src/lib/walk.js` Ornstein-Uhlenbeck decoy bar.
2. **Bundle split:** Keep `ShaderBg.jsx` (`three` / `@shadergradient/react`) lazy-loaded on `screen.html` only, and `exceljs` dynamically imported on `host.html` export only.
3. **14 sound moment keys (`app/src/lib/showSound.js:6-12`):** `tick`, `suspense`, `heartbeat`, `locked`, `voteDrip`, `votingStart`, `pitch`, `transition`, `judge`, `riser`, `finalHit`, `applause`, `fanfare`, `ambient`.

---

## Known Gotchas

- `app/src/lib/sounds.js:143`: `judgeChime()` references undeclared `BELLS` (throws `ReferenceError`, caught in `showSound.js`). See [`TODOS.md`](TODOS.md).
- `local/server.mjs:446`: the `types` map omits `.ogg`, `.wav`, `.mp3`, `.webp`, `.json` (served as `application/octet-stream`).
- **Integration tests:** `tests/mirror_test.mjs`, `tests/load.mjs`, `tests/archive_test.py`, `tests/stress_event.py`, `tests/full_mock.py`, `tests/demo_show.py` and `tests/sound_test.py` assume audience voting On (`jury_weight < 100`), and some assert old CSV buttons or split logo plates. `tests/e2e.py` switches audience voting On first. See [`TODOS.md`](TODOS.md).
- **`app/public/config.js`** points at the permanent Round 1 project (`xoxvpdpyxnlggovknqqs`) since the go-live merge (2026-11-27). Never point it back at the old Round 2 project (`amuumfbvjrjoptonmgja`).
- The desktop app is unsigned; Windows SmartScreen shows "More info, then Run anyway".

---

## Documentation & ADR Expectations

- Record significant architectural decisions as ADRs in [`docs/decisions/`](docs/decisions/README.md) (`Status`, `Date`, `Context`, `Decision`, `Alternatives Considered`, `Consequences`).
- Update [`ARCHITECTURE.md`](ARCHITECTURE.md), [`docs/reference-api.md`](docs/reference-api.md), [`CHANGELOG.md`](CHANGELOG.md), and [`TODOS.md`](TODOS.md) whenever public RPCs, CLI flags, schemas, or user-visible behavior change.
- Never commit real secrets (`PP_HOST_PASS`, `SUPABASE_DB_URL`, service-role keys) or bump/create a `VERSION` file without explicit user confirmation (`package.json` is `1.0.0`).
