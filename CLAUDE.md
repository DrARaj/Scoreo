# CLAUDE.md

Instructions for AI coding agents working in `pitch-poll-master`. Follow these conventions and settled ADRs without re-litigating them.

---

## Repository Layout

```text
pitch-poll-master/
├── README.md                  # Landing page & 2-click doc index
├── ARCHITECTURE.md            # System diagrams, dual-mode transport & schema isolation
├── CONTRIBUTING.md            # Setup, branching, testing & SQL rules
├── CHANGELOG.md               # History reconstructed from git log (8e98643..baa36b3)
├── TODOS.md                   # Tracked bugs, test drift & deferred design items
├── .env.example               # Optional PP_HOST_PASS & SUPABASE_DB_URL placeholders
├── package.json / vite.config.js  # ESM React 19 + Vite 8 multi-page build (6 HTML pages)
├── supabase/schema.sql        # Private app.* schema (8 tables) + 25 public.* RPCs
├── local/server.mjs           # Local HTTP + PGlite 0.5.8 + cloudflared + --mirror server
├── app/
│   ├── *.html                 # 6 entrypoints: index, jury, screen, host, results, soundlab
│   ├── public/                # _headers, config.js, heal.js, brand/, sounds/
│   └── src/
│       ├── ui.jsx, styles.css # Shared UI, Masthead, Credits (4 logos on 2nd-round), ROUND
│       ├── lib/               # api.js, walk.js, sounds.js, showSound.js, record.js
│       ├── pages/             # Audience, Jury, Screen, ShaderBg, Host, Results, SoundLab
│       └── bits/              # Adapted react-bits animation components
├── docs/
│   ├── decisions/             # ADR-001..ADR-007 + index README.md
│   ├── tutorials/             # first-local-event.md, local-dev-walkthrough.md
│   └── *.md                   # reference-api.md, reference.md, how-it-works.md, design.md, etc.
└── tests/                     # db.test.mjs, walk.test.mjs, docs.test.mjs, mirror_test.mjs, load.mjs, *.py
```

Ignore gitignored/local cache folders if present (`node_modules/`, `dist/`, `local-data/`, `target/`, `.pytest_cache/`, `app/public/sound-lab/`). Do not document or depend on `app/public/sound-lab/` existing on disk.

---

## Canonical Commands

- `npm test` — Runs `node --test tests/db.test.mjs tests/walk.test.mjs` (30/30 passing in-memory tests).
- `npm run build` — Runs `vite build`, compiling all 6 pages into `dist/` (`base: './'`).
- `npm run dev` — Runs `node local/server.mjs --memory` (ephemeral PGlite API server on `:8787`).
- `npm run dev:ui` — Runs `vite` dev server, proxying `/rest` and `/config.js` to `http://localhost:8787`.
- `npm start` — Runs `node local/server.mjs --fresh` (archives prior session, starts clean).
- `npm run resume` — Runs `node local/server.mjs --resume` (recovers snapshots + `journal.jsonl`).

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
1. **Schema isolation:** All **8** tables live in private `app.*` (`event`, `teams`, `jurors`, `audience_votes`, `jury_scores`, `custom_sounds`, `audit_log`, `archive`; there is **no** `migrations` table). Expose browser operations only via the **25** `public.*` `SECURITY DEFINER` RPCs (9 read-only, 16 mutating).
2. **`pg_safeupdate` compliance:** Every `UPDATE` and `DELETE` in `supabase/schema.sql` MUST include a `WHERE` clause (`where id = 1`, `where true`, etc.). `tests/db.test.mjs:295-301` enforces this statically.
3. **Function hardening:** Pin `set search_path = app, pg_temp` on every function and trigger. Grant execute ONLY to `anon`; keep `public` and `authenticated` revoked (`schema.sql:744-759`).
4. **Append-only integrity:** `audience_votes` and `jury_scores` are protected by `app.forbid_change()` (bypassed only via transaction-local `app.allow_wipe = 'on'` in `app.new_session` / `app.import_state`). `app.archive` is unconditionally immutable (`app.forbid_archive_change()`).
5. **Idempotent upgrades:** `supabase/schema.sql` must remain safe to re-run in a single transaction without wiping data, resetting `host_hash`, or overriding Host `jury_weight` (preserved by `app.event.jury_only_r2`).

### Local Server (`local/server.mjs`) — see [ADR-003](docs/decisions/ADR-003-in-memory-pglite-snapshots-and-wal-journal.md) & [ADR-005](docs/decisions/ADR-005-active-passive-laptop-mirror-with-atomic-takeover.md)
1. **Single-connection serialization:** All PGlite calls MUST go through `serial()` under `set role anon` / `reset role`. Keep the `READS` set (`local/server.mjs:102`, 9 RPCs) accurate so every mutating RPC calls `changed()` and triggers `takeOver(fn)`.
2. **Crash durability:** Write and `fsyncSync` `journal.jsonl` entries for accepted `cast_vote` and `jury_submit` calls **before** returning `'ok'`. Snapshots use `.tmp` -> `fsyncSync` -> `renameSync`.
3. **Atomic `--mirror` takeover:** `takeOver(fn)` flips `mirroring = false` inside `serial()`, preventing any in-flight `admin_export` sync from overwriting post-takeover local state.

### Frontend & Privacy — see [ADR-002](docs/decisions/ADR-002-adaptive-http-polling-over-realtime-websockets.md) & [ADR-006](docs/decisions/ADR-006-split-bundle-webgl-projector-and-decoy-voting-bar.md)
1. **Anti-spoiler voting:** Never expose live audience averages or score histograms before `now() >= closes_at`. While voting is open (`jury_weight < 100`), `Screen.jsx` shows `?` and the `app/src/lib/walk.js` Ornstein-Uhlenbeck decoy bar.
2. **Bundle split:** Keep `ShaderBg.jsx` (`three` / `@shadergradient/react`) lazy-loaded on `screen.html` only, and `exceljs` dynamically imported on `host.html` export only.
3. **14 sound moment keys (`app/src/lib/showSound.js:6-12`):** `tick`, `suspense`, `heartbeat`, `locked`, `voteDrip`, `votingStart`, `pitch`, `transition`, `judge`, `riser`, `finalHit`, `applause`, `fanfare`, `ambient`.

---

## Known Gotchas

- `app/src/lib/sounds.js:96`: `judgeChime()` references undeclared `BELLS` (throws `ReferenceError`, caught in `showSound.js:50`). See [`TODOS.md`](TODOS.md).
- `app/src/pages/Host.jsx:435`: claims all recorded sounds are CC0/public domain, whereas `running-fanfare.ogg` is CC BY 4.0 and `drama-loop.ogg` is organiser-owned (`app/public/sounds/CREDITS.md`).
- `local/server.mjs:441`: `types` map omits `.ogg`, `.wav`, `.mp3`, `.webp`, `.json` (served as `application/octet-stream`).
- **Integration tests on `2nd-round`:** `tests/mirror_test.mjs`, `tests/load.mjs`, `tests/e2e.py`, `tests/full_mock.py`, `tests/archive_test.py`, `tests/stress_event.py`, `tests/demo_show.py`, and `tests/sound_test.py` assume `jury_weight < 100` (and `archive_test.py`/`stress_event.py` also assert old CSV buttons / split logo plates). See [`TODOS.md`](TODOS.md).

---

## Documentation & ADR Expectations

- Record significant architectural decisions as ADRs in [`docs/decisions/`](docs/decisions/README.md) (`Status`, `Date`, `Context`, `Decision`, `Alternatives Considered`, `Consequences`).
- Update [`ARCHITECTURE.md`](ARCHITECTURE.md), [`docs/reference-api.md`](docs/reference-api.md), [`CHANGELOG.md`](CHANGELOG.md), and [`TODOS.md`](TODOS.md) whenever public RPCs, CLI flags, schemas, or user-visible behavior change.
- Never commit real secrets (`PP_HOST_PASS`, `SUPABASE_DB_URL`, service-role keys) or bump/create a `VERSION` file without explicit user confirmation (`package.json` is `1.0.0`).
