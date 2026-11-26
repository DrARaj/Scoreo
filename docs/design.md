# Pitch Poll — design

Live jury and audience pitch scoring for **Public Health Innovation Challenge — Shark Tank style**.
- **Round 2 (14 December 2026):** 6 teams, 5 judges (host-configurable), jury-only scoring (`jury_weight = 100`), on the new version once it is merged into `master`.
- **Round 1 (`master`):** 10 teams, 5 judges, ~400 audience phones, mixed scoring (`jury_weight = 75`).
- **Every later round:** the same database and site; the host sets teams, branding and the audience On/Off switch ([ADR-009](decisions/ADR-009-one-database-for-every-round-audience-on-off-is-jury-weight-100.md)).

## Decisions
- **Website only (no app).** In Round 2 (`jury_weight = 100`), the audience page displays `"This round is scored by the jury only"` and `cast_vote` rejects audience votes. When the host lowers `jury_weight < 100`, audience phones scan one QR and score each pitch **0–10** (slider), no login.
- **One vote per phone per team:** random device id persisted in `localStorage` (`pp_device`) with a 10-year `document.cookie` backup + DB `primary key (team_id, device_id)`.
- **Jury:** personal secret links (`jury.html?k=TOKEN`, printable QR cards; 5 judges in Round 1 and Round 2, editable by host with optional `designation` and `institution`). Criteria + max marks editable by host.
- **Weighting:** `Final = jury% × w + (audience average × 10) × (100 − w)`, where `w` defaults to **`100` on `2nd-round`** (Round 1 used `75`) and is host-editable from `0` to `100`. Tie-break: higher `jury%`.
- **Jury%:** mean over submitting jurors of `(total / max_total × 100)`.
- **Voting timer:** 60 s default, enforced by the DB clock; host can extend (`+30 s`), close now, or re-open before reveal.
- **No live average or per-score counts while voting:** when `jury_weight < 100`, `get_state` intentionally withholds `avg_score` (`NULL` until `now() >= closes_at`) and exposes **no per-score vote breakdown**; instead, the projector displays a **moving decoy bar** (`app/src/lib/walk.js`) and `? out of 10` so voters are not swayed. When `jury_weight = 100`, the projector hides the audience bar and QR entirely and shows `"Jury scoring in progress"`. Per-judge scores appear only at the reveal.
- **Branding:** palette (`#03314f` navy, `#0a5a85` petrol, `#c9965e` champagne gold) and wave swoosh come from the ACIES 2026 brochure; colours are editable by the host. The on-screen credit rail shows the logos from the **Logos** card (at first the **4 partner logos** `iiph`, `phgtbi`, `sghi`, `nsphi`) in one row, and `alpha.svg` is favicon-only.
- **Branding in the database ([ADR-008](decisions/ADR-008-host-editable-branding-stored-in-the-database.md)).** The round name, welcome line, theme line and footer line are columns of `app.event`; the logos are rows of `app.logos`. The host edits both on `host.html`, so a new event needs no programmer. The four original logos (`iiph`, `phgtbi` large, `sghi` under "Organised by", `nsphi`) are seeded once. Neighbouring logos with the same heading form one group; a logo is Normal or Large; `alpha.svg` stays favicon-only. An empty text line is hidden on every page. Logos are fetched with `get_branding` only when `brand_rev` changes, never on the poll itself.
- **Host form, grouped.** "Event, branding and scoring" is split into **Event** (title, subtitle, Round / stage), **Big screen and pages** (welcome, theme and footer lines), **Colours** and **Scoring** (audience On/Off, jury share, criteria). A separate **Logos** card handles upload, move left or right, name, heading, size, replace and delete, with its own preview.
- **Live preview.** Beside the event form, a preview draws the 16:9 big-screen welcome page and a phone header and footer from the unsaved form, so the host sees a change while typing and before saving.
- **Layout.** Headers are centred. The footer line sits above the wave. The welcome-screen QR is full size (`44vmin`) with a top margin, so phones at the back of the room can scan it. The QR appears only while the audience is On.
- **Audience On/Off.** One switch on the host page, stored as `jury_weight` ([ADR-009](decisions/ADR-009-one-database-for-every-round-audience-on-off-is-jury-weight-100.md)). With audience On, a team without audience votes scores 0 for the audience part (rule A).
- **Desktop app start screen ([ADR-010](decisions/ADR-010-electron-desktop-app.md)).** Three tabs: **Event** (cards for *Online event* and *Offline event*, then a running view with the status bar, **Switch to this laptop**, **Stop event**, and a QR code to run the host page from a phone), **Health check** and **Setup and handover**. Plain words, big buttons, navy and gold like the site. Every screen says what is sent to the developer ([ADR-011](decisions/ADR-011-developer-reports-to-insert-only-drop-box.md)), with an off switch in Setup. See [desktop-app.md](desktop-app.md).
- **Frontend stack:** React 19 + Vite 8. Projector (`screen.html`): ShaderGradient (`@shadergradient/react` / R3F) + GSAP + Tone.js (`showSound.js`). Phones (`index.html`): GSAP + react-bits, no WebGL. Scrolling pages (`host.html`, `jury.html`, `results.html`) use Lenis.

## Architecture
Static 6-page site built from `app/` to `dist/` and decoupled from its backend by `window.PP_CONFIG` (`config.js`):
- **Online mode:** Netlify static host + Supabase Postgres (`supabase/schema.sql`).
- **Local/laptop mode:** `local/server.mjs` serves `dist/` and runs `supabase/schema.sql` in an in-memory `@electric-sql/pglite` instance with atomic `snap-*.tar.gz` snapshots, `fsync`ed `journal.jsonl` WAL, Cloudflare HTTP/2 tunnel, and 5 s `--mirror` failover.
- **Schema boundary:** tables live in private schema `app` (inaccessible to `anon`/`authenticated`). Only 31 `SECURITY DEFINER` `public.*` RPC functions are callable.
- **Adaptive HTTP polling** (no realtime WebSockets — avoids free-plan connection limits and survives HTTP 429s via jittered retries):
  - `Audience.jsx`: `get_state` every **1–1.5 s** (`1000` + `0–500` ms) while voting, **2.5–4 s** (`2500` + `0–1500` ms) otherwise; pauses when `document.hidden`.
  - `Screen.jsx`: `get_state` every **1 s**, `get_results` every **2 s**.
  - `Host.jsx`: `admin_get` + `get_state` every **1.5 s**.
  - `Jury.jsx`: `jury_get` every **4 s**.
  - `Results.jsx`: `get_results` every **5 s**.
- `get_state` returns `avg_score` **only after** `closes_at` has passed, and never returns per-score histogram counts.

See [../ARCHITECTURE.md](../ARCHITECTURE.md), [decisions/README.md](decisions/README.md), and [reference-api.md](reference-api.md).

## Transparency
- `app.audience_votes`, `app.jury_scores`, and `app.archive` are protected by append-only triggers that block `UPDATE`/`DELETE`.
- **Two controlled wipe paths** (`app.allow_wipe = 'on'`):
  1. `admin_reset_all` calls `app.new_session()`, which **archives the current session into `app.archive` first** before clearing votes, jury scores, and the host log (and writes `new_event` to `audit_log`).
  2. `app.import_state()` (private, called only by `local/server.mjs --mirror`) overwrites local laptop state with the latest online snapshot until the first local write triggers takeover.
- Every host action is written to `app.audit_log`.
- `results.html`: per-team standings and each judge's scores, for revealed teams only (unrevealed teams show `—` / vote count when `jury_weight < 100`, no spoilers). The host log and formatted **Excel (`.xlsx`)** workbooks (`app/src/lib/record.js`) are on `host.html` (password-protected); laptop mode also exports CSVs every 30 s.

## Pages
`index.html` audience · `jury.html?k=TOKEN` jury · `screen.html` projector · `host.html` control · `results.html` public · `soundlab.html` sound audition.

## Reference repos (ideas only; no code copied from unlicensed repos)
PollRoom (schema/RPC pattern), VOTR (server-clock sync, 3 screens), Live-Poll (presenter view),
PHP scoreboard (host-controlled display), OpenJury (MIT; category scoring, atomic reveal),
leafvote (MIT; per-voter secret QR tickets → jury cards).

## Verification
- `npm test`: 30/30 passing schema, RPC, and decoy-bar tests (`tests/db.test.mjs` + `tests/walk.test.mjs`) in in-memory PGlite.
- `node tests/mirror_test.mjs`: backup laptop mirror & takeover verification (calls `cast_vote`; requires `jury_weight < 100` on `2nd-round`).
- `node tests/load.mjs`: simulates N phones (default `400`, `60` s) against a live project (requires `jury_weight < 100` on `2nd-round`).
- Playwright tests (`tests/*.py`): browser integration tests (currently target Round 1 mixed-mode flows; require `jury_weight < 100` and updates for Round 2 UI). See [../CONTRIBUTING.md](../CONTRIBUTING.md) and [reference.md](reference.md#tests).
