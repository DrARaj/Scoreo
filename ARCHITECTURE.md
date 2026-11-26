# Pitch Poll System Architecture

Pitch Poll is a dual-mode live pitch-scoring platform built as a static 6-page React (`19.3.0`) + Vite (`8.3.4`) frontend backed by a strict PostgreSQL RPC boundary. The exact same compiled `dist/` bundle runs online against Supabase + Netlify or offline on a Windows event laptop running Node.js + `@electric-sql/pglite` (`0.5.8`). Since 2026-11-26 an Electron desktop app (`desktop/`) runs the laptop side for the organisers, and one database serves every round.

This document explains how the parts fit together and why the boundaries sit where they do. For exact RPC parameters, HTTP routes, and CLI flags, see [the API Reference](docs/reference-api.md) and [the CLI & Operations Reference](docs/reference.md).

---

## 1. High-Level Dual-Mode Topology

Every browser page loads `config.js` before its React bundle (`window.PP_CONFIG = { SUPABASE_URL, SUPABASE_KEY }`) and sends every read and write as `POST <SUPABASE_URL>/rest/v1/rpc/<fn>` via [`app/src/lib/api.js`](app/src/lib/api.js). Neither the frontend nor the database cares whether the server is Supabase or `local/server.mjs`.

```text
+-----------------------------------------------------------------------------+
|                        6-Page Vite + React Frontend (dist/)                 |
|  index.html (Audience + heal.js)   jury.html (?k=<token>)   screen.html     |
|  host.html (noindex)               results.html             soundlab.html   |
|                    |                                                        |
|                    +---> app/src/lib/api.js (window.PP_CONFIG)              |
+--------------------|-------------------------------|------------------------+
                     | POST /rest/v1/rpc/<fn>        | POST /rest/v1/rpc/<fn>
                     v (Online Mode)                 v (Local / Mirror Mode)
+-----------------------------------+   +-------------------------------------+
| Netlify Static CDN                |   | local/server.mjs (Node HTTP :8787)  |
| - dist/ + app/public/config.js    |   | - Serves dist/ + dynamic /config.js |
| - app/public/_headers (CSP+HSTS)  |   | - CSP + 6 MB cap + /host.html ->    |
+-----------------|-----------------+   |   HTTPS tunnel 302 redirect         |
                  |                     | - serial() single-conn PGlite queue |
                  v                     | - journal.jsonl WAL + snap-*.tar.gz |
+-----------------------------------+   | - 30 s ~/Documents/Pitch Poll Archive|
| Supabase PostgreSQL               |   | - cloudflared 2026.9.3 (--http2)    |
| - Private schema: app.* (9 tbls)  |<--+-- 5 s --mirror (admin_export) ------+
| - Public RPCs: public.* (31 fns)  |   |   atomic takeOver() on first write  |
+-----------------------------------+   +-------------------------------------+
```

See [ADR-001](docs/decisions/ADR-001-dual-mode-postgres-rpc-architecture.md) for the rationale behind the dual-mode RPC contract.

### The desktop app around the laptop server

The organisers do not start `local/server.mjs` by hand. The Electron app ([ADR-010](docs/decisions/ADR-010-electron-desktop-app.md), full guide in [docs/desktop-app.md](docs/desktop-app.md)) starts it and shows the windows:

```text
+--------------------------------------------------------------------------+
| Electron main process (desktop/main.cjs)                                 |
|  - start window (desktop/ui): Event / Health check / Setup and handover  |
|  - Host window + Big Screen window (load the online site, or the laptop) |
|  - status bar: polls GET /status every few seconds                       |
|  - host password saved with safeStorage; reports outbox (ADR-011)        |
+---------------------+----------------------------------------------------+
                      | utilityProcess.fork(local/server.mjs               |
                      |   --home DIR --port N --no-browser [--mirror ...]) |
                      |   postMessage('stop') -> save and exit             |
                      v
+--------------------------------------------------------------------------+
| Utility process: local/server.mjs  (same file the .bat launchers run)    |
|  PGlite + serial() + journal + snapshots + cloudflared + --mirror        |
|  --home DIR: writable working files (local-data, cloudflared)            |
|  GET /status (this laptop only): { app, mode, port, lanIp, publicUrl,    |
|    sessionFolder, mirror, mirroring, copiedAt, downSince, tookOverAt }   |
+--------------------------------------------------------------------------+
```

- **Online event:** the windows show the online site; the server runs with `--fresh --mirror` and copies the online database every 5 s. **Switch to this laptop** points both windows at the laptop's address. `/status` tells the app when the copy was made (`copiedAt`), when the online site went quiet (`downSince`) and whether the laptop has taken over (`tookOverAt`).
- **Offline event:** the server runs with `--fresh` (New session) or `--resume`.
- **Restart rule:** if the utility process dies, the app restarts it with `--resume`, never `--fresh`, so a running event is not archived.
- **Version check:** the app bundles its own `supabase/schema.sql` and compares `public.get_version()` with the online database before an event.

---

## 2. Frontend Multi-Page Split and Module Boundaries

Pitch Poll splits into 6 independent HTML entrypoints (`vite.config.js:17-20`, `base: './'`) rather than a single SPA router. This keeps heavy projector and host libraries completely out of audience phone downloads, which is vital when 500 phones scan the QR code through a 200-in-flight Cloudflare quick tunnel ([ADR-006](docs/decisions/ADR-006-split-bundle-webgl-projector-and-decoy-voting-bar.md)).

### Entrypoints and Lazy Chunks

```text
app/index.html     -> entry-audience.jsx -> Audience.jsx  (+ classic <head> heal.js)
app/jury.html      -> entry-jury.jsx     -> Jury.jsx      (noindex; Lenis smooth scroll)
app/screen.html    -> entry-screen.jsx   -> Screen.jsx    --lazy()--> ShaderBg.jsx (three + @shadergradient/react)
app/host.html      -> entry-host.jsx     -> Host.jsx      --import()-> exceljs (on Excel button click)
app/results.html   -> entry-results.jsx  -> Results.jsx   (Lenis + GSAP)
app/soundlab.html  -> entry-soundlab.jsx -> SoundLab.jsx  (auditions gitignored sound-lab/manifest.json)
```

### Module Dependency Map (`app/src/`)

```text
  Pages: Audience   Jury   Screen   Host   Results   SoundLab
           |         |      |  |     |  |     |         |
           +----+----+------+--+-----+--+-----+         |
                |           |  |     |                  |
                v           |  v     v                  |
          lib/api.js        |  lib/showSound.js <-------+ (uses lib/sounds.js)
          (rpc, timed,      |        |
           usePoll, qrSvg)  |        v
                            |  lib/sounds.js (Tone.js 15.1.22)
          ui.jsx <----------+        ^
          (Masthead, Credits,        |
           round_label from DB)  lib/record.js (lazy exceljs)
                            |
                            +--> lib/walk.js (Ornstein-Uhlenbeck decoy bar)
                            +--> bits/* (SplitText, BlurText, ShinyText, CountUp, StarBorder, ClickSpark)
```

### Client-Server Transport and Adaptive Polling

- **No WebSockets ([ADR-002](docs/decisions/ADR-002-adaptive-http-polling-over-realtime-websockets.md)):** Supabase free tier caps Realtime at 200 concurrent sockets, and campus Wi-Fi / quick tunnels drop long-lived connections. All pages use stateless `POST /rest/v1/rpc/<fn>` polling (`api.js:usePoll`) with `visibilitychange` pausing:
  - `Audience.jsx`: `1000 ms + [0..500 ms]` jitter while voting is open; `2500 ms + [0..1500 ms]` idle.
  - `Screen.jsx`: `1000 ms` (`get_state`) and `2000 ms` (`get_results`).
  - `Host.jsx`: `1500 ms` (`admin_get` + `get_state`).
  - `Jury.jsx`: `4000 ms` (`jury_get`).
  - `Results.jsx`: `5000 ms` (`get_results`).
- **Clock sync (`api.js:timed`):** Tracks minimum round-trip latency (`bestRtt + 50 ms` gate) to align browser `now()` with PostgreSQL `now()`. `Screen.jsx` uses `useSecondBoundary(t.closes_at)` so countdown digits, ticks, and lock stingers land on exact second boundaries.
- **Anti-spoiler decoy bar (`walk.js`):** When `jury_weight < 100`, `get_state` omits `avg_score` (`null`) until `now() >= closes_at`. During voting, `Screen.jsx` animates an Ornstein-Uhlenbeck mean-reverting random walk (`LO = 18`, `HI = 86`, `130-310 ms` steps, `crypto.getRandomValues`) and displays `?`.
- **Branding data flow ([ADR-008](docs/decisions/ADR-008-host-editable-branding-stored-in-the-database.md)):** the round, welcome, theme and footer lines are columns of `app.event`; the logos are rows of `app.logos`. `get_state`, `get_results` and `jury_get` carry the text lines and `brand_rev`. A page calls `get_branding()` (`{rev, logos[{id,name,group_label,size,aspect,src}]}`) once, then again only when `brand_rev` changes (`api.js`), so logo images never ride on the 1 to 2.5 s poll. Every logo or text change in `admin_set_branding`, `admin_save_logo`, `admin_delete_logo` or `admin_order_logos` raises `brand_rev`. The host page shows a live preview of unsaved branding and a Logos card.
  ```text
  host.html --admin_save_logo / admin_set_branding--> app.logos, app.event  (brand_rev + 1)
  any page  --get_state / get_results / jury_get----> text lines + brand_rev
  any page  --brand_rev changed?--yes--> get_branding() --> logos (cached until the next change)
  ```
- **14 projector sound moments (`app/src/lib/showSound.js:6-12`):** `tick`, `suspense`, `heartbeat`, `locked`, `voteDrip`, `votingStart`, `pitch`, `transition`, `judge`, `riser`, `finalHit`, `applause`, `fanfare`, and `ambient` (driven by Tone.js synths, CC0/CC BY/original recordings in `app/public/sounds/`, or host-uploaded base64 audio up to 3 MB in `app.custom_sounds`).

---

## 3. Database Security Boundary (`app` vs `public` Schema)

All 9 tables live inside private schema `app` (`supabase/schema.sql`), completely inaccessible to browser roles. There is **no** `migrations` table; `supabase/schema.sql` is idempotent and upgrades older databases inline (`supabase/schema.sql:105-138`) before re-defining all functions and triggers.

```text
Role: authenticated  ---> REVOKE ALL on public.* (cannot call any RPC)
Role: public         ---> REVOKE ALL on app.* and public.*
Role: anon           ---> EXECUTE ONLY on 31 public.* SECURITY DEFINER RPCs
                          (all pinned with `set search_path = app, pg_temp`)

+---------------------------------------------------------------------------+
| public.* RPC Surface (31 functions total; executed with definer rights)   |
|                                                                           |
| Read-Only (10 in local/server.mjs READS)  Mutating (20; trigger changed())|
| - get_state(_device)                      - cast_vote(_team,_device,_score)|
| - get_results()                           - jury_submit(_token,_team,_scores)|
| - get_custom_sound(_moment)               - admin_set_event / change_password|
| - jury_get(_token)                        - admin_save_team / delete_team |
| - admin_get(_pass)                        - admin_save_juror / delete_juror|
| - admin_get_ballots(_pass)                - admin_set_screen              |
| - admin_list_archives(_pass)              - admin_open_voting / extend    |
| - admin_get_archive(_pass, _id)           - admin_close_now / reveal      |
| - admin_export(_pass, _sounds)            - admin_reset_all               |
| - get_branding()                          - admin_set_branding            |
| - get_version() (online only)             - admin_save/delete/order_logos |
|                                           - admin_set_sound / custom_sound|
+-------------------------------------|-------------------------------------+
                                      |
                                      v
+---------------------------------------------------------------------------+
| Private Schema: app.* (9 tables, RLS enabled, zero permissive policies)   |
|  1. app.event           (singleton id=1, jury_weight default 100,         |
|                          jury_only_r2 guard, host_hash SHA-256,           |
|                          round/welcome/theme/footer lines, brand_rev)    |
|  2. app.teams           (running order, opened_at, closes_at, revealed)   |
|  3. app.jurors          (32-char UUID hex token, designation, institution)|
|  4. app.audience_votes  [Trigger: forbid_change unless app.allow_wipe=on] |
|  5. app.jury_scores     [Trigger: forbid_change unless app.allow_wipe=on] |
|  6. app.custom_sounds   (per-moment mime + base64 <= 4.2M chars / ~3 MB)  |
|  7. app.logos           (position, name, group_label, size, aspect,       |
|                          builtin path OR mime + base64 <= 1.4M chars)    |
|  8. app.audit_log       (host & jury action trail)                        |
|  9. app.archive         [Trigger: forbid_archive_change (unconditional)]  |
+---------------------------------------------------------------------------+
```

Key database invariants enforced by `supabase/schema.sql` and verified by `tests/db.test.mjs`:
- **`pg_safeupdate` compliance:** Every `UPDATE` and `DELETE` statement includes an explicit `WHERE` clause (`where id = 1` or `where true`), verified statically by `tests/db.test.mjs:295-301`.
- **Append-only integrity:** `app.forbid_change()` blocks edits/deletes on `audience_votes` and `jury_scores` unless transaction-local `app.allow_wipe = 'on'` (set only inside `app.new_session` after archiving and `app.import_state`). `app.forbid_archive_change()` blocks all updates/deletes on `app.archive`.
- **Audience On/Off ([ADR-009](docs/decisions/ADR-009-one-database-for-every-round-audience-on-off-is-jury-weight-100.md), building on [ADR-007](docs/decisions/ADR-007-configurable-jury-weight-and-round-2-jury-only-default.md)):** Off is `jury_weight = 100`, the default for a fresh database (one-time `jury_only_r2` upgrade flag), and `cast_vote` raises `'this round is scored by the jury only'`. On is any weight below 100.
- **Only the database scores:** `app.team_stats()` computes jury%, audience% and the final; every page shows that number. A team with no audience votes scores 0 for the audience part (rule A).
- **Logo limits:** PNG, JPEG, SVG or WebP, base64 up to 1,400,000 characters, at most 16 logos, text lines up to 200 characters; `get_version()` returns `{"schema": 2}`.

---

## 4. Local Server Persistence, Tunneling, and Mirror Takeover

When running locally (`local/server.mjs`, usually started by the desktop app), PGlite `0.5.8` runs in memory behind a single-promise queue (`serial()`), isolating WASM memory from filesystem crashes ([ADR-003](docs/decisions/ADR-003-in-memory-pglite-snapshots-and-wal-journal.md)).

```text
  HTTP POST /rest/v1/rpc/<fn>
              |
              v
      +---------------+      cast_vote / jury_submit ('ok')
      |   serial()    |------------------------------------+
      | PGlite 0.5.8  |                                    |
      | (in-memory,   |---> !READS.has(fn)                 v
      | set role anon)|       |                     journal.jsonl
      +---------------+       |                     (fsyncSync BEFORE
              ^               +---> changed()        returning 'ok')
              |               |     (1 s debounce)         |
              |               |         |                  v
              |               |         v            replayJournal()
              |               |   snap-<ts>.tar.gz   on crash recovery
              |               |   (.tmp -> fsync ->
              |               |    rename, keep 5)
              |               |
              |               +---> if (mirroring) takeOver(fn)
              |                       sets mirroring = false inside serial()
              |                       logs 'laptop_took_over'
              |
      +---------------+
      | --mirror tick |<--- every 5 s: POST admin_export to Supabase
      | (every 5 s)   |     (fetches sounds only when sounds_sig changes)
      +---------------+     calls app.import_state(_s) inside serial()
```

### Additional Local Subsystems

- **`--home DIR` and `/status`:** `--home` moves the writable working files (`local-data`, `cloudflared`) out of the repo folder, which matters when the program is installed in a read-only folder. `GET /status` answers only to this laptop. The server also stops cleanly on a parent `stop` message (desktop app).
- **External Archive Folder (`~/Documents/Pitch Poll Archive/<stamp> session/`):** Every 30 s, `autosave()` writes `snapshot.json`, `standings.csv`, `audience-votes.csv`, `jury-scores.csv`, and `host-log.csv`. Starting `--fresh` with existing data writes a final export plus full `database.tar.gz` before calling `app.new_session`.
- **Cloudflare Quick Tunnel + 429 Self-Healing ([ADR-004](docs/decisions/ADR-004-cloudflare-quick-tunnel-http2-and-429-self-healing.md)):** `local/server.mjs` downloads and SHA-256-verifies `cloudflared` `2026.9.3` (`cloudflared-windows-amd64.exe`), runs it with `--protocol http2`, checks `/ready` + `1.1.1.1`/`8.8.8.8` DNS + HTTP `530` every 30 s (killing dead processes via `taskkill`), and redirects non-local `/host.html` LAN hits to the HTTPS tunnel URL. On audience phones, `app/public/heal.js` (up to 12 `window.name`-tracked reloads + 5 `<img>` retries) and `api.js:rpc()` (4x jittered 429 retries) absorb the quick tunnel's 200 in-flight request ceiling.
- **Active-Passive Mirror Takeover ([ADR-005](docs/decisions/ADR-005-active-passive-laptop-mirror-with-atomic-takeover.md)):** Because both `applyCopy()` and `rpc()` execute inside `serial()`, setting `mirroring = false` on the first successful mutating RPC guarantees no in-flight online snapshot can overwrite local state if the cloud recovers later.

---

## 5. Deployment Topology (`master` vs `next`, one database)

Two branches only ([ADR-012](docs/decisions/ADR-012-two-branches-master-live-next-development.md)), and one database for every round ([ADR-009](docs/decisions/ADR-009-one-database-for-every-round-audience-on-off-is-jury-weight-100.md)):

| Aspect | `master` (live) | `next` (development) |
|---|---|---|
| **What a merge or push does** | Merging deploys `phic2026-vote.netlify.app` and re-runs `supabase/schema.sql` on the Round 1 project | Pushing deploys nothing |
| **Database** | `xoxvpdpyxnlggovknqqs.supabase.co`, permanent, used for every round | Still carries the Round 2 project (`amuumfbvjrjoptonmgja`) in `app/public/config.js` until go-live |
| **Schema deploy** | `.github/workflows/supabase-schema.yml` (`SUPABASE_DB_URL` Session pooler) | Manual only |
| **Contents** | Round 1 code | Branding in the database, desktop app, one-database plan, documentation |

**One-database plan.** After the go-live merge (planned before 1 December 2026, Round 2 on 14 December), `config.js` must point at the Round 1 project. Rounds are separated by **Start new event**, which archives the old session. The separate Round 2 project and manual site are retired; the old site source is git tag `round-2-site`. Supabase and Netlify move to accounts made with the college's official email; GitHub stays with the developer.

---

## 6. Further Reading

- [Architecture Decision Records (`docs/decisions/README.md`)](docs/decisions/README.md)
- [API, RPC & Storage Reference (`docs/reference-api.md`)](docs/reference-api.md)
- [CLI, Pages, Sounds & Test Reference (`docs/reference.md`)](docs/reference.md)
- [How It Works (`docs/how-it-works.md`)](docs/how-it-works.md)
- [Desktop App (`docs/desktop-app.md`)](docs/desktop-app.md)
- [Contributing & Schema Rules (`CONTRIBUTING.md`)](CONTRIBUTING.md)
