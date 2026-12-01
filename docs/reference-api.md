# API, Local Server, Storage, and Library Reference

Technical reference for Pitch Poll's PostgreSQL RPC surface (`supabase/schema.sql`), local HTTP/PGlite server (`local/server.mjs`), browser globals and storage keys (`app/`), and verified dependency API contracts (`package.json` and `node_modules/`).

For operator-level pages, launchers, sound defaults, and test commands, see [Reference](reference.md). For design rationale and system diagrams, see [Architecture](../ARCHITECTURE.md) and [Architecture Decision Records](decisions/README.md).

---

## Transport Contract & Database Security Model

### HTTP RPC Transport (`app/src/lib/api.js`)

All client-to-database calls use HTTP `POST` against a PostgREST-compatible RPC endpoint configured by `window.PP_CONFIG` (`SUPABASE_URL` and `SUPABASE_KEY`):

```text
POST <SUPABASE_URL>/rest/v1/rpc/<fn>
```

| Header | Value | Condition |
|---|---|---|
| `apikey` | `<SUPABASE_KEY>` | Always sent (`'local'` on `local/server.mjs`; publishable or anon key online) |
| `Content-Type` | `application/json` | Always sent |
| `Authorization` | `Bearer <SUPABASE_KEY>` | Sent **only** when `SUPABASE_KEY.startsWith('eyJ')` (legacy JWT anon keys); omitted for `sb_publishable_*` keys and `'local'` |

- **Request body**: JSON object mapping SQL parameter names (always prefixed with `_`) to values, e.g. `{"_device":"..."}`. Empty `{}` invokes zero-argument or all-default functions.
- **HTTP `429` retry (`rpc()` in `app/src/lib/api.js`)**: On HTTP `429` (Cloudflare quick tunnel concurrency cap), `rpc()` retries up to 4 times (5 total attempts) with jittered backoff `300 + Math.random() * 700 * (i + 1)` ms (`i = 0..3`).
- **Error contract (`handle()` in `local/server.mjs`, `rpc()` in `app/src/lib/api.js`)**:
  - Explicit PL/pgSQL `raise exception` errors have SQLSTATE `P0001`. `local/server.mjs` returns HTTP `400` with `{"message": "<e.message>"}` verbatim.
  - Non-`P0001` database or parse errors (malformed JSON, `22P02` invalid UUID/numeric cast, `23514` check constraint violation) are logged server-side and masked to HTTP `400` with `{"message": "Request could not be processed"}`.
  - `rpc()` throws `new Error((body && body.message) || \`Server error ${res.status}\`)`.

### Database Isolation, RLS, Triggers, and Scoring Math (`supabase/schema.sql`)

- **Schema isolation (`supabase/schema.sql`)**:
  - All 9 tables (`app.event`, `app.teams`, `app.jurors`, `app.audience_votes`, `app.jury_scores`, `app.custom_sounds`, `app.logos`, `app.audit_log`, `app.archive`) live in the private `app` schema (`revoke all on schema app from public;`) with `enable row level security` and zero RLS policies, blocking all direct table queries from `anon` and `authenticated`.
  - All 10 private functions (`app.*`: `require_host`, `log`, `team_label`, `team_stats`, `snapshot`, `new_session`, `import_state`, `bump_brand`, and the two trigger functions `forbid_change` and `forbid_archive_change`) have `revoke all on all functions in schema app from public;`.
  - On `public`, `EXECUTE` is revoked from `public` and `authenticated`, and granted exclusively to `anon` for the 31 `public.*` functions. Every `public.*` function is `SECURITY DEFINER` with `set search_path = app, pg_temp`.
- **`pg_safeupdate` rule (`tests/db.test.mjs:295-301`)**: Every `UPDATE` and `DELETE` statement in `supabase/schema.sql` carries an explicit `WHERE` clause (such as `where id = 1` or `where true`) so Supabase's `pg_safeupdate` extension does not reject RPC execution.
- **Append-only triggers (`supabase/schema.sql`)**:
  - `audience_votes_final` (`app.audience_votes`) and `jury_scores_final` (`app.jury_scores`) fire `before update or delete` and raise `P0001` `'votes are final and cannot be changed'` unless transaction-local `app.allow_wipe = 'on'` (set only inside `app.new_session` and `app.import_state`).
  - `archive_permanent` (`app.archive`) fires `before update or delete` and unconditionally raises `P0001` `'archives are permanent and cannot be changed'`.
- **Host authentication (`app.require_host(_pass text)`)**: Compares `encode(sha256(convert_to(coalesce(_pass, ''), 'UTF8')), 'hex')` against `app.event.host_hash`. Default seeded password on a fresh database is `'change-me'` (`supabase/schema.sql`, `on conflict (id) do nothing`). Every `admin_*` RPC calls `require_host(_pass)` first and raises `P0001` `'wrong host password'` on mismatch.
- **Table defaults (`app.event`, `supabase/schema.sql`)**:
  - Singleton row `id = 1` (`check (id = 1)`).
  - `title`: `'Public Health Innovation Challenge'`, `subtitle`: `'Shark Tank-style Innovation Challenge'`, `logo_url`: `null`, `color_primary`: `'#03314f'`, `color_accent`: `'#c9965e'`.
  - `jury_weight`: `100` (`check (jury_weight between 0 and 100)`); one-time migration flag `jury_only_r2` upgrades legacy DBs to `jury_weight = 100` once without overwriting later host edits.
  - `criteria`: `[{"name":"Innovation","max":10},{"name":"Public-health impact","max":10},{"name":"Feasibility","max":10},{"name":"Scalability","max":10}]`.
  - `sound`: `{"enabled": true, "volume": 0.8, "picks": {}}`, `screen`: `'idle'` (`'idle' | 'pitch' | 'voting' | 'reveal' | 'leaderboard' | 'winners'`), `winners_shown`: `false`.
  - Branding columns (added 2026-11-26, upgraded in place with `add column if not exists`): `round_label` `'Round 2'`, `welcome_line` `'IIPH Gandhinagar'`, `theme_line` `'Advancing Health through Innovation, Equity and Resilience'`, `footer_line` `'ACIES 2026 · Indian Institute of Public Health Gandhinagar'` (all `text not null`; an empty string hides the line on every page), `brand_rev` `int` default `0` (rises by 1 on every logo change), and `logos_seeded` `boolean` default `false` (set once the four starting logos are loaded, so a host who deletes them all keeps an empty plate).
- **Logos table (`app.logos`, `supabase/schema.sql`)**: one row per logo, shown left to right on every page.
  | Column | Type | Rule |
  |---|---|---|
  | `id` | `serial` | Primary key. |
  | `position` | `int` | Display order (`admin_save_logo` appends at max + 1; `admin_order_logos` rewrites it). |
  | `name` | `text` | 1–120 characters after trimming. Used as the image's alt text. |
  | `group_label` | `text` | Heading, 0–80 characters. Neighbouring logos with the same label form one group; `''` means no heading. |
  | `size` | `text` | `'normal'` or `'large'` (`check` constraint). |
  | `aspect` | `numeric` | Width divided by height, `0.2` to `8` (`check` constraint). |
  | `builtin` | `text` | Path of a file shipped with the site (for example `brand/iiph.png`). |
  | `mime`, `b64` | `text` | An uploaded image. Exactly one of `builtin` or `b64` is set; `b64` needs `mime`. |
  - Seeded once (guarded by `app.event.logos_seeded`) with four built-in logos: `iiph` (Indian Institute of Public Health Gandhinagar), `phgtbi` (PHG-TBI, size `large`) and `sghi` (Strategic Global Health Initiatives), all under the heading `Organised by`, then `nsphi` (Network of Schools of Public Health in India) with no heading.
  - Limits enforced by `admin_save_logo`: PNG, JPEG, SVG or WebP only; base64 text at most 1,400,000 characters (about 1 MB of image); at most 16 logos.
  - `brand_rev`: every logo change (`admin_save_logo`, `admin_delete_logo`, `admin_order_logos`) calls the private `app.bump_brand()`. Pages read `brand_rev` from `get_state`, `get_results` or `jury_get` and call `get_branding` only when it changes, so logo files never ride on the per-second phone poll. `admin_set_branding` (text lines) does not bump it, because the text lines travel with every poll.
  - `admin_export` includes the logos (with the sounds) and counts them in `sounds_sig`. `app.import_state` replaces `app.logos` when the copy carries a `logos` array. Until the logos arrive it keeps the laptop's own `brand_rev`, so no page caches stale logos.
- **Scoring math (`app.team_stats()`, `supabase/schema.sql`)**:
  - `avg_score = round(coalesce(avg(score) * 10, 0) / 10, 2)` (0–10 scale, 2 decimals)
  - `audience_pct = round(coalesce(avg(score) * 10, 0), 1)` (0–100 scale, 1 decimal)
  - `jury_pct = round(coalesce(avg(total / max_total * 100), 0), 1)` (0–100 scale, 1 decimal)
  - `final = round(coalesce(jury_pct, 0) * jury_weight / 100.0 + coalesce(audience_pct, 0) * (100 - jury_weight) / 100.0, 2)`
  - `jury_pct` averages only the judges who scored that team. A team with no audience votes has `audience_pct = 0`, so its audience part of the final is 0 (owner rule A, 2026-11-26; tested in `tests/db.test.mjs`). Only the database computes the final; every page shows that figure.
  - **Audience voting On/Off** is `jury_weight`: `100` means Off (`cast_vote` raises `'this round is scored by the jury only'`; pages hide the QR and audience figures), anything below `100` means On. The host page starts at `75` when the host switches it on.

---

## PostgreSQL RPC Reference (All 31 `public.*` Functions)

### Index

| Function | Auth | Volatility | Return type | Purpose |
|---|---|---|---|---|
| [`get_state`](#publicget_state) | `anon` | `stable` | `jsonb` | Current event, active team, server clock, device vote |
| [`cast_vote`](#publiccast_vote) | `anon` | `volatile` | `text` | Submit one 0–10 audience vote per device per team |
| [`jury_get`](#publicjury_get) | `_token` | `stable` | `jsonb` | Fetch juror profile, criteria, and team scoring status |
| [`jury_submit`](#publicjury_submit) | `_token` | `volatile` | `text` | Submit criterion scores once per juror per team |
| [`get_results`](#publicget_results) | `anon` | `stable` | `jsonb` | Public standings and revealed judge score breakdowns |
| [`get_custom_sound`](#publicget_custom_sound) | `anon` | `stable` | `jsonb` | Fetch uploaded custom audio (`mime`, `b64`) for one moment |
| [`get_branding`](#publicget_branding) | `anon` | `stable` | `jsonb` | Logo list with image sources, plus `rev` (`brand_rev`) |
| [`get_version`](#publicget_version) | `anon` | `immutable` | `jsonb` | Version of the database functions (`{"schema": 2}`) |
| [`admin_get_ballots`](#publicadmin_get_ballots) | `_pass` | `stable` | `jsonb` | Revealed raw audience ballots (hashed device) and jury scores |
| [`admin_get`](#publicadmin_get) | `_pass` | `stable` | `jsonb` | Full host state (`get_results()` + tokens, timestamps, audit log) |
| [`admin_set_event`](#publicadmin_set_event) | `_pass` | `volatile` | `void` | Update title, subtitle, `logo_url`, colours, `jury_weight`, criteria |
| [`admin_change_password`](#publicadmin_change_password) | `_pass` | `volatile` | `void` | Update SHA-256 host password hash (8+ chars) |
| [`admin_save_team`](#publicadmin_save_team) | `_pass` | `volatile` | `int` | Insert or update a team (`name`, `pitch`, `position`) |
| [`admin_delete_team`](#publicadmin_delete_team) | `_pass` | `volatile` | `void` | Delete a team that has no votes or jury scores |
| [`admin_save_juror`](#publicadmin_save_juror) | `_pass` | `volatile` | `int` | Insert or update a juror (`name`, `designation`, `institution`) |
| [`admin_delete_juror`](#publicadmin_delete_juror) | `_pass` | `volatile` | `void` | Delete a juror that has not submitted any scores |
| [`admin_set_screen`](#publicadmin_set_screen) | `_pass` | `volatile` | `void` | Switch projector screen and optionally set `current_team` |
| [`admin_open_voting`](#publicadmin_open_voting) | `_pass` | `volatile` | `void` | Open or reopen voting window (`5–900` s) for a team |
| [`admin_extend`](#publicadmin_extend) | `_pass` | `volatile` | `void` | Add `5–600` s to the current team's close timer (reopens if closed) |
| [`admin_close_now`](#publicadmin_close_now) | `_pass` | `volatile` | `void` | Close the current team's open voting immediately |
| [`admin_reveal`](#publicadmin_reveal) | `_pass` | `volatile` | `void` | Lock and reveal the current team's result on the projector |
| [`admin_reset_all`](#publicadmin_reset_all) | `_pass` | `volatile` | `void` | Archive active session and wipe votes/scores/log (`RESET`) |
| [`admin_list_archives`](#publicadmin_list_archives) | `_pass` | `stable` | `jsonb` | List permanent archived session summaries |
| [`admin_get_archive`](#publicadmin_get_archive) | `_pass` | `stable` | `jsonb` | Fetch complete archive snapshot JSON by archive ID |
| [`admin_export`](#publicadmin_export) | `_pass` | `stable` | `jsonb` | Full database export for `local/server.mjs --mirror` |
| [`admin_set_sound`](#publicadmin_set_sound) | `_pass` | `volatile` | `void` | Update global sound toggle, volume (`0–1`), and moment picks |
| [`admin_set_custom_sound`](#publicadmin_set_custom_sound) | `_pass` | `volatile` | `void` | Upload or delete custom audio (`<= 4,200,000` b64 chars) |
| [`admin_set_branding`](#publicadmin_set_branding) | `_pass` | `volatile` | `void` | Set the four text lines (round, welcome, theme, footer) |
| [`admin_save_logo`](#publicadmin_save_logo) | `_pass` | `volatile` | `int` | Upload a logo (`_id` null) or change one (name, heading, size, image) |
| [`admin_delete_logo`](#publicadmin_delete_logo) | `_pass` | `volatile` | `void` | Delete a logo |
| [`admin_order_logos`](#publicadmin_order_logos) | `_pass` | `volatile` | `void` | Set the left-to-right order (every id exactly once) |

---

### Public, Jury and Branding Endpoints (8 Functions)

#### `public.get_state`
- **Signature**: `public.get_state(_device uuid default null) returns jsonb` (`stable`, `anon`)
- **Returns**:
  ```json
  {
    "now": "2026-10-29T10:15:00.123456+00:00",
    "event": {
      "title": "Public Health Innovation Challenge",
      "subtitle": "Shark Tank-style Innovation Challenge",
      "logo_url": null,
      "color_primary": "#03314f",
      "color_accent": "#c9965e",
      "jury_weight": 100,
      "round_label": "Round 2",
      "welcome_line": "IIPH Gandhinagar",
      "theme_line": "Advancing Health through Innovation, Equity and Resilience",
      "footer_line": "ACIES 2026 · Indian Institute of Public Health Gandhinagar",
      "brand_rev": 0,
      "screen": "idle",
      "sound": { "enabled": true, "volume": 0.8, "picks": {} },
      "winners_shown": false,
      "custom_sounds": []
    },
    "team": {
      "id": 1,
      "name": "HealthBot",
      "pitch": "AI triage",
      "opened_at": "2026-10-29T10:14:00+00:00",
      "closes_at": "2026-10-29T10:15:00+00:00",
      "revealed": false,
      "open": true,
      "votes": 42,
      "avg_score": null,
      "jury_done": 3,
      "my_vote": 8
    }
  }
  ```
  - `team` is `null` if `event.current_team` is `null` or missing.
  - `event.custom_sounds` is a sorted `text[]` of moment keys present in `app.custom_sounds`.
  - The four text lines and `brand_rev` ride on this poll (phones call it every 1–2.5 s). The logo files do not: when `brand_rev` changes, the page calls [`get_branding`](#publicget_branding) once.
  - **Anti-spoiler rules**: `team.avg_score` is `round(coalesce(avg(score), 0), 2)` **only** when `t.opened_at is not null and now() >= t.closes_at`; otherwise `null`. No score histogram (`dist`) is ever returned. `my_vote` is `null` if `_device` is `null` or has not voted for `t.id`.
- **Errors**: None in PL/pgSQL. Invalid UUID syntax for `_device` raises Postgres `22P02` (masked by `local/server.mjs`).

#### `public.cast_vote`
- **Signature**: `public.cast_vote(_team int, _device uuid, _score int) returns text` (`volatile`, `anon`)
- **Returns**: `'ok'` if inserted; `'already'` if `(team_id, device_id)` already exists (`on conflict do nothing` — first vote stands).
- **Errors (`P0001`)**:
  - `'invalid vote'` — `_device is null`, `_score is null`, or `_score not between 0 and 10`.
  - `'voting is closed'` — team missing, `t.id <> event.current_team`, `t.opened_at is null`, or `now() >= t.closes_at`.
  - `'this round is scored by the jury only'` — `event.jury_weight = 100`.

#### `public.jury_get`
- **Signature**: `public.jury_get(_token text) returns jsonb` (`stable`, `anon` + `_token`)
- **Returns**:
  ```json
  {
    "juror": "Dr. One",
    "event": { "round_label": "Round 2", "footer_line": "ACIES 2026 · Indian Institute of Public Health Gandhinagar", "brand_rev": 0 },
    "criteria": [{ "name": "Innovation", "max": 10 }],
    "current_team": 1,
    "teams": [
      {
        "id": 1,
        "name": "HealthBot",
        "pitch": "AI triage",
        "can_score": true,
        "submitted": false,
        "total": null,
        "max_total": null
      }
    ]
  }
  ```
  - `teams` is ordered by `t.position, t.id`.
  - `can_score` is `t.opened_at is not null and not t.revealed`.
- **Errors (`P0001`)**:
  - `'invalid jury link'` — `_token` does not match any row in `app.jurors`.

#### `public.jury_submit`
- **Signature**: `public.jury_submit(_token text, _team int, _scores jsonb) returns text` (`volatile`, `anon` + `_token`)
- **Parameters**: `_scores` is a JSON array of numbers matching `event.criteria` length and order (e.g. `[8, 9, 7, 10]`). Stored as `[{"name":"...","max":10,"score":8}, ...]`.
- **Returns**: `'ok'` on insert (writes audit log `'jury_submit'` with `'<juror> scored <team>'`), or `'already'` if `(team_id, juror_id)` already exists (checked after token, `opened_at`, and `revealed` guards).
- **Errors (`P0001`)**:
  - `'invalid jury link'` — `_token` not found.
  - `'this pitch has not started'` — team missing or `t.opened_at is null`.
  - `'results already revealed — scoring closed'` — `t.revealed` is `true`.
  - `'scores do not match the criteria'` — `_scores` is not a JSON array or length differs from `event.criteria`.
  - `'score for <criterion name> is not a number'` — element fails numeric cast.
  - `'score for <criterion name> must be 0–<max>'` — element is `null`, `< 0`, or `> max`.

#### `public.get_results`
- **Signature**: `public.get_results() returns jsonb` (`stable`, `anon`)
- **Returns**:
  - `now`: `timestamptz`
  - `event`: `{ title, subtitle, logo_url, color_primary, color_accent, jury_weight, criteria, screen, current_team, round_label, welcome_line, theme_line, footer_line, brand_rev }`
  - `jurors`: `{ id, name }[]` ordered by `position, id` (omits `token`, `designation`, `institution` at top level).
  - `teams`: array ordered by `t.position, t.id`. Each team always includes `{ id, name, pitch, position, revealed, opened, votes, jurors_scored }`. **Only when `t.revealed = true`**, each team also merges:
    `{ avg_score, audience_pct, jury_pct, final, jury: [{ juror, institution, total, max_total, scores }] }` (`jury` ordered by `ju.position, ju.id`).
  - **Anti-spoiler rules**: Unrevealed teams omit `avg_score`, `audience_pct`, `jury_pct`, `final`, and `jury`. The host audit `log` is never returned.
- **Errors**: None.

#### `public.get_custom_sound`
- **Signature**: `public.get_custom_sound(_moment text) returns jsonb` (`stable`, `anon`)
- **Returns**: `{"mime": "audio/mpeg", "b64": "..."}` when present, or SQL `NULL` (JSON `null`) when no custom sound is stored for `_moment`.
- **Errors**: None.

#### `public.get_branding`
- **Signature**: `public.get_branding() returns jsonb` (`stable`, `anon`)
- **Returns**:
  ```json
  {
    "rev": 4,
    "logos": [
      { "id": 1, "name": "Indian Institute of Public Health Gandhinagar", "group_label": "Organised by",
        "size": "normal", "aspect": 1.71, "src": "brand/iiph.png" }
    ]
  }
  ```
  - `rev` is `app.event.brand_rev`. `logos` is ordered by `position, id` and is `[]` when there are none.
  - `src` is the `builtin` path for a built-in logo, or a `data:<mime>;base64,<b64>` URL for an uploaded one.
  - Pages call this once, then again only when the `brand_rev` they see in `get_state`, `get_results` or `jury_get` changes (`loadBranding()` in `app/src/lib/api.js`).
- **Errors**: None.

#### `public.get_version`
- **Signature**: `public.get_version() returns jsonb` (`immutable`, `anon`; plain SQL, no `security definer` because it reads no table)
- **Returns**: `{"schema": 2}`. The number is raised by hand with every change to `supabase/schema.sql` that the laptop app and the online database must both have. `1` = before versions existed (a database without this function counts as `1`); `2` = reusable branding.
- **Used by**: the desktop app's health check (`desktop/lib/online.cjs`), which compares the online database with its own copy of the schema before an online event.
- **Errors**: None.

---

### Host Admin Endpoints (19 Functions)

Every host call checks the password with `app.require_host`. A wrong password is answered after a 1 s pause, and host checks run one at a time (online: a database-wide advisory lock taken before the comparison; on the laptop: a queue in `local/server.mjs`), so guessing is limited to about one try a second. While someone floods wrong passwords, the real host's calls can wait or time out too.

Every `admin_*` RPC requires `_pass text` matching `app.event.host_hash` and raises `P0001` `'wrong host password'` on mismatch.

#### `public.admin_get_ballots`
- **Signature**: `public.admin_get_ballots(_pass text) returns jsonb` (`stable`)
- **Returns**: `{ "audience": [{ "team": text, "device": text, "score": smallint, "at": timestamptz }], "jury": [{ "team": text, "juror": text, "scores": jsonb, "total": numeric, "max_total": numeric, "at": timestamptz }] }`.
- **Constraints**: Only rows where `t.revealed = true` are included. `device` is anonymized as `left(md5(v.device_id::text), 10)` (10-char hex prefix).
- **Errors (`P0001`)**: `'wrong host password'`.

#### `public.admin_get`
- **Signature**: `public.admin_get(_pass text) returns jsonb` (`stable`)
- **Returns**: `public.get_results()` merged with:
  - `jurors`: `{ id, name, designation, institution, token, position }[]` (ordered by `position, id`) — overrides the redacted `jurors` array from `get_results()`.
  - `team_rows`: `{ id, name, pitch, position, opened_at, closes_at, revealed, votes, jurors_scored }[]` (ordered by `t.position, t.id`).
  - `log`: `{ at, action, detail }[]` (ordered by `id desc`, newest first).
- **Errors (`P0001`)**: `'wrong host password'`.

#### `public.admin_set_event`
- **Signature**: `public.admin_set_event(_pass text, _title text, _subtitle text, _logo_url text, _color_primary text, _color_accent text, _jury_weight int, _criteria jsonb) returns void` (`volatile`)
- **Behavior**:
  - Blank/whitespace `_title`, `_color_primary`, `_color_accent` preserve existing database values via `coalesce(nullif(btrim(...), ''), existing)`.
  - `_subtitle` defaults to `''` if `null`; blank `_logo_url` is stored as `null`.
  - Logs `'criteria_changed_after_scoring'` if `app.jury_scores` is non-empty, else `'criteria_changed'`, when `_criteria` changes; logs `'jury_weight'` (`'<old>% → <new>%'`) when `_jury_weight` changes.
- **Errors (`P0001`)**:
  - `'wrong host password'`
  - `'add at least one criterion'` — `_criteria` is not a non-empty JSON array.
  - `'each criterion needs a name and a max above 0'` — blank `name` or `max !~ '^\d+(\.\d+)?$'` or `max <= 0`.
  - `'jury weight must be 0–100'` — `_jury_weight is null` or outside `0..100`.

#### `public.admin_change_password`
- **Signature**: `public.admin_change_password(_pass text, _new text) returns void` (`volatile`)
- **Behavior**: Updates `app.event.host_hash` to SHA-256 hex of `_new`; logs `'password_changed'`.
- **Errors (`P0001`)**: `'wrong host password'`, `'new password needs 8+ characters'` (`length(coalesce(_new, '')) < 8`).

#### `public.admin_save_team`
- **Signature**: `public.admin_save_team(_pass text, _id int, _name text, _pitch text, _position int) returns int` (`volatile`)
- **Behavior**:
  - `_id is null`: inserts team (trims `_name`, defaults `_pitch` to `''` and `_position` to `coalesce(max(position), 0) + 1`), logs `'team_added'`, returns new `id`.
  - `_id is not null`: updates team (`position = coalesce(_position, position)`), logs `'team_renamed'` if trimmed name changed, returns `_id`.
- **Errors (`P0001`)**: `'wrong host password'`, `'team name required'` (`btrim(coalesce(_name, '')) = ''`).

#### `public.admin_delete_team`
- **Signature**: `public.admin_delete_team(_pass text, _id int) returns void` (`volatile`)
- **Behavior**: Logs `'team_deleted'`, sets `event.current_team = null` if it matched `_id`, deletes row from `app.teams`.
- **Errors (`P0001`)**: `'wrong host password'`, `'this team already has votes and cannot be deleted'` (if any row exists in `audience_votes` or `jury_scores` for `_id`).

#### `public.admin_save_juror`
- **Signature**: `public.admin_save_juror(_pass text, _id int, _name text, _designation text default null, _institution text default null) returns int` (`volatile`)
- **Behavior**:
  - `_id is null`: generates 32-hex `token`, assigns `coalesce(max(position), 0) + 1`, trims `_designation` and `_institution` (empty string becomes `null`), logs `'juror_added'`, returns new `id`.
  - `_id is not null`: preserves `token` and `position`, updates `name`/`designation`/`institution`, logs `'juror_renamed'` if trimmed name changed, returns `_id`.
- **Errors (`P0001`)**: `'wrong host password'`, `'juror name required'`.

#### `public.admin_delete_juror`
- **Signature**: `public.admin_delete_juror(_pass text, _id int) returns void` (`volatile`)
- **Behavior**: Logs `'juror_removed'`, deletes row from `app.jurors`.
- **Errors (`P0001`)**: `'wrong host password'`, `'this juror has already scored and cannot be removed'` (if any row exists in `jury_scores` for `_id`).

#### `public.admin_set_screen`
- **Signature**: `public.admin_set_screen(_pass text, _screen text, _team int default null) returns void` (`volatile`)
- **Behavior**:
  - If `_team` is non-null and differs from `event.current_team`, closes any open voting (`closes_at = now() where closes_at > now()`).
  - Sets `event.screen = _screen`, `current_team = coalesce(_team, current_team)`, and `winners_shown = winners_shown or _screen = 'winners'`.
  - Logs `'screen'`.
- **Errors**:
  - `P0001`: `'wrong host password'`, `'no such team'` (`_team` non-null and missing in `app.teams`).
  - `23514` (`event_screen_check`): invalid `_screen` not in `('idle','pitch','voting','reveal','leaderboard','winners')` (masked by `local/server.mjs`).

#### `public.admin_open_voting`
- **Signature**: `public.admin_open_voting(_pass text, _team int, _seconds int) returns void` (`volatile`)
- **Behavior**: Closes any other team with `closes_at > now()`. Sets `opened_at = coalesce(opened_at, now())`, `closes_at = now() + make_interval(secs => _seconds)`, `event.current_team = _team`, `event.screen = 'voting'`. Logs `'voting_opened'` (first open) or `'voting_reopened'` (subsequent open).
- **Errors (`P0001`)**: `'wrong host password'`, `'no such team'`, `'results already revealed — voting cannot reopen'`, `'timer must be 5–900 s'`.

#### `public.admin_extend`
- **Signature**: `public.admin_extend(_pass text, _seconds int) returns void` (`volatile`)
- **Behavior**: Sets `closes_at = greatest(closes_at, now()) + make_interval(secs => _seconds)` on `event.current_team` (reopening voting if already closed), sets `event.screen = 'voting'`, logs `'voting_extended'`.
- **Errors (`P0001`)**: `'wrong host password'`, `'voting has not started'` (no current team or `opened_at is null`), `'results already revealed'`, `'extend by 5–600 s'` (`coalesce(_seconds, 0) not between 5 and 600`).

#### `public.admin_close_now`
- **Signature**: `public.admin_close_now(_pass text) returns void` (`volatile`)
- **Behavior**: If current team has `closes_at > now()`, sets `closes_at = now()` and logs `'voting_closed_early'`. Silent no-op otherwise.
- **Errors (`P0001`)**: `'wrong host password'`.

#### `public.admin_reveal`
- **Signature**: `public.admin_reveal(_pass text) returns void` (`volatile`)
- **Behavior**: If `not t.revealed`, marks `revealed = true` and logs `'revealed'` with summary stats. Always sets `event.screen = 'reveal'`.
- **Errors (`P0001`)**: `'wrong host password'`, `'voting has not started'`, `'close voting before revealing'` (`now() < t.closes_at`).

#### `public.admin_reset_all`
- **Signature**: `public.admin_reset_all(_pass text, _confirm text) returns void` (`volatile`)
- **Behavior**: Calls `app.new_session('Host started a new event')`:
  1. Archives `app.snapshot()` into `app.archive` if `audience_votes > 0` or `jury_scores > 0` or any team has `opened_at is not null`.
  2. Temporarily sets `app.allow_wipe = 'on'`, wipes `audience_votes` and `jury_scores`, restores `'off'`.
  3. Resets `teams` (`opened_at = null, closes_at = null, revealed = false`), `event` (`current_team = null, screen = 'idle', winners_shown = false`), and `audit_log`; logs `'new_session'`.
  4. Preserves teams, jurors (and tokens), criteria, colours, the four text lines, `app.logos`, `brand_rev`, `custom_sounds`, and `host_hash`.
- **Errors (`P0001`)**: `'wrong host password'`, `'type RESET to confirm'` (`_confirm is distinct from 'RESET'`).

#### `public.admin_list_archives`
- **Signature**: `public.admin_list_archives(_pass text) returns jsonb` (`stable`)
- **Returns**: JSON array ordered by `id desc`: `[{ "id": bigint, "at": timestamptz, "label": text, "votes": int, "scores": int, "title": text, "round": text }]` (defaults to `[]`). `round` is the round label stored in the snapshot; it is `null` for archives made before branding existed.
- **Errors (`P0001`)**: `'wrong host password'`.

#### `public.admin_get_archive`
- **Signature**: `public.admin_get_archive(_pass text, _id bigint) returns jsonb` (`stable`)
- **Returns**: `snapshot || { "id": bigint, "archived_at": timestamptz, "label": text }`, or SQL `NULL` if `_id` not found. `snapshot` contains `{ taken_at, event: { title, subtitle, round_label, jury_weight, criteria }, standings, audience, jury, log }` (juror tokens omitted; audience device IDs anonymized to 10-char MD5 hex prefixes).
- **Errors (`P0001`)**: `'wrong host password'`.

#### `public.admin_export`
- **Signature**: `public.admin_export(_pass text, _sounds boolean default false) returns jsonb` (`stable`)
- **Returns**: `{ event, teams, jurors, votes, scores, log, sounds_sig, sounds, logos }` for `local/server.mjs --mirror` (`app.import_state`). `event` is the whole `app.event` row (text lines, `brand_rev` and `logos_seeded` included). `sounds_sig` is an `md5` over the custom sounds and over every logo's `id/position/name/group_label/size/aspect/builtin` and `md5(b64)`, so it changes when a sound or a logo changes. `sounds` and `logos` (the large files) are `null` unless `_sounds = true`; the laptop asks for them only when `sounds_sig` changes.
- **Errors (`P0001`)**: `'wrong host password'`.

#### `public.admin_set_sound`
- **Signature**: `public.admin_set_sound(_pass text, _sound jsonb) returns void` (`volatile`)
- **Behavior**: Updates `app.event.sound` to `{ enabled, volume, picks }`.
- **Errors (`P0001`)**:
  - `'wrong host password'`
  - `'sound.enabled must be true or false'`
  - `'sound volume must be 0–1'`
  - `'sound.picks must be an object'`
  - `'sound for <moment> must be gen, rec, custom or off'` (invalid numeric string for `volume` raises `22P02`).

#### `public.admin_set_custom_sound`
- **Signature**: `public.admin_set_custom_sound(_pass text, _moment text, _mime text, _b64 text) returns void` (`volatile`)
- **Behavior**:
  - If `_b64 is null`: deletes `app.custom_sounds` row for `_moment` and logs `'custom_sound_removed'`.
  - Otherwise upserts `(moment, mime, b64)` and logs `'custom_sound_uploaded'`.
- **Errors (`P0001`)**:
  - `'wrong host password'`
  - `'invalid moment'` (`coalesce(_moment, '') !~ '^[a-zA-Z]{1,30}$'`)
  - `'only audio files can be uploaded'` (`coalesce(_mime, '') !~ '^audio/[a-z0-9.+-]+$'`)
  - `'sound file too large (max about 3 MB)'` (`length(_b64) > 4200000`)

#### `public.admin_set_branding`
- **Signature**: `public.admin_set_branding(_pass text, _round_label text, _welcome_line text, _theme_line text, _footer_line text) returns void` (`volatile`)
- **Behavior**: Trims each line (`null` becomes `''`). An empty line is hidden on every page. Writes `app.event.round_label`, `welcome_line`, `theme_line` and `footer_line` only when at least one differs, and then logs `'branding_changed'`. Does not change `brand_rev`: the lines travel with every `get_state` / `get_results` / `jury_get` poll. Where each line shows: round label in every page header, big screen, Excel record and archive list; welcome and theme lines on the big-screen welcome page; footer line at the bottom of the phone, jury and results pages.
- **Errors (`P0001`)**: `'wrong host password'`, `'each text line can be at most 200 characters'`.

#### `public.admin_save_logo`
- **Signature**: `public.admin_save_logo(_pass text, _id int, _name text, _group_label text, _size text, _aspect numeric, _mime text, _b64 text) returns int` (`volatile`)
- **Behavior**:
  - `_id is null`: uploads a new logo at the end of the row (`position = max + 1`), logs `'logo_added'`, returns the new `id`. `_b64` is required.
  - `_id is not null`: updates name, heading and size. With `_b64 is null` the image, `aspect` and `mime` stay as they are (a built-in logo stays built-in). With `_b64` given, the image is replaced and `builtin` is cleared. Logs `'logo_changed'` (adds `(new image)` when the image changed), returns `_id`.
  - Trims `_name` and `_group_label` (`null` heading becomes `''`). Always raises `brand_rev` by 1.
  - Image checks run only when `_b64` is given: `_mime` in `image/png`, `image/jpeg`, `image/svg+xml`, `image/webp`; `length(_b64) <= 1,400,000`; `_b64` matches `^[A-Za-z0-9+/]+={0,2}$`; `_aspect` between `0.2` and `8`.
- **Errors (`P0001`)**: `'wrong host password'`, `'each logo needs a name (at most 120 characters)'`, `'a group heading can be at most 80 characters'`, `'logo size must be normal or large'`, `'logos must be PNG, JPG, SVG or WebP images'`, `'logo file too large (max about 1 MB)'`, `'not a valid image file'`, `'logo shape out of range (width divided by height must be 0.2 to 8)'`, `'choose an image file to upload'` (new logo without an image), `'at most 16 logos'`, `'logo not found'` (`_id` does not exist).

#### `public.admin_delete_logo`
- **Signature**: `public.admin_delete_logo(_pass text, _id int) returns void` (`volatile`)
- **Behavior**: Deletes the row, logs `'logo_removed'`, raises `brand_rev` by 1. The host may delete all logos; `logos_seeded` stops them coming back.
- **Errors (`P0001`)**: `'wrong host password'`, `'logo not found'`.

#### `public.admin_order_logos`
- **Signature**: `public.admin_order_logos(_pass text, _order jsonb) returns void` (`volatile`)
- **Parameters**: `_order` is a JSON array of logo ids in the new left-to-right order, for example `[3, 1, 2]`. It must list every logo exactly once. (A JSON array, not an `int[]`, because the browser sends the same body online and on the laptop.)
- **Behavior**: Sets `position` to the place in the list (1, 2, 3…), logs `'logos_reordered'` with the names in order, raises `brand_rev` by 1.
- **Errors (`P0001`)**: `'wrong host password'`, `'the new order must list every logo exactly once'` (not an array, an element is not a number, wrong length, a duplicate, or an unknown id).

### Copy-Pasteable RPC Examples

**1. Check live event state (`curl` against local server):**
```bash
curl -s -X POST http://localhost:8787/rest/v1/rpc/get_state \
  -H "apikey: local" \
  -H "Content-Type: application/json" \
  -d "{}"
```

**2. Open 60-second voting for team `1` (host password `change-me`):**
```bash
curl -s -X POST http://localhost:8787/rest/v1/rpc/admin_open_voting \
  -H "apikey: local" \
  -H "Content-Type: application/json" \
  -d '{"_pass":"change-me","_team":1,"_seconds":60}'
```

**3. Client `rpc()` call from a browser module (`app/src/lib/api.js`):**
```js
import { rpc, deviceId } from '../lib/api.js';

const res = await rpc('cast_vote', { _team: 1, _device: deviceId(), _score: 8 });
// 'ok' on first vote for team 1, 'already' on duplicate device vote
```

---

## Local Server HTTP API, CLI, Environment & Storage (`local/server.mjs`)

`local/server.mjs` binds `0.0.0.0:<port>` and runs PGlite calls through a single-file `serial()` promise queue under `set role anon` / `reset role`. Any unhandled request handler exception returns HTTP `400`.

### HTTP Routes

| Method & Path | Behavior | Response / Side Effects |
|---|---|---|
| `POST /rest/v1/rpc/:fn` | Body capped at `MAX_BODY = 6e6` (6,000,000 bytes; returns `413` `Connection: close` and destroys socket if exceeded). Filters JSON keys matching `/^_[a-z0-9_]+$/` (`fn` must match `/^[a-z_]+$/`), serializes object values, calls `public.<fn>(...)` as `anon`. | `200 application/json` with result, or `400 application/json` (`P0001` verbatim or masked). Writes not in `READS` schedule 1 s debounced `saveSnapshot()` and trigger `takeOver(fn)` if `--mirror` is active. `cast_vote` (`'ok'`) and `jury_submit` (`'ok'`) `fsync` to `journal.jsonl`. `admin_reset_all` runs `saveNow(); clearJournal();`. |
| `GET /host.html` (non-local + tunnel active) | When `publicUrl` is active and client IP is not local (`127.0.0.1`, `::1`, or `lanIp`, stripping `::ffff:`). | `302 Found` → `${publicUrl}/host.html` (protects host password from crossing plain-HTTP Wi-Fi). |
| `GET /(\/\|\.html)$` on `localhost`/`127.0.0.1` | When `lanIp` is detected and `Host` matches `/^(localhost\|127\.0\.0\.1)(:\|$)/`. | `302 Found` → `http://<lanIp>:<port><pathname><search>` so QR codes resolve on Wi-Fi phones. |
| `GET /public-url` (any method) | Returns active Cloudflare quick tunnel URL. | `200 application/json`, `Cache-Control: no-store`, body `{"url": string \| null}`. |
| `GET /status` | Only for requests from this laptop (`127.0.0.1`, `::1` or `lanIp`, same test as `/host.html`). Used by the desktop app's status bar. Other addresses fall through to the static handler and get `404`. | `200 application/json`, `Cache-Control: no-store`, body `{"app": "pitch-poll", "mode": "fresh"\|"resume"\|"memory", "port": number, "lanIp": string \| undefined, "publicUrl": string \| null, "sessionFolder": string \| null, "mirror": boolean, "mirroring": boolean, "copiedAt": epoch ms \| 0, "downSince": epoch ms \| 0, "tookOverAt": epoch ms \| 0}`. `mirror` = started with `--mirror`; `mirroring` = still copying (turns `false` at takeover). |
| `GET /config.js` (any method) | Runtime backend configuration for browser pages. | `200 text/javascript`, body `window.PP_CONFIG={SUPABASE_URL:location.origin,SUPABASE_KEY:'local'};`. |
| `GET /*` (static `dist/`) | `/` maps to `dist/index.html`. Traversal outside `dist/`, directories, or missing files return `404` `'not found'`. | `200` with in-memory gzip cache (keyed by `mtimeMs`) for `/text\|javascript\|svg/` MIME types. `Cache-Control`: `public, max-age=31536000, immutable` for paths under `dist/assets`, else `no-cache`. |

> **Which RPCs count as reads**: the `READS` set in `local/server.mjs` holds 10 names: `get_state`, `get_results`, `admin_get_ballots`, `jury_get`, `admin_get`, `admin_list_archives`, `admin_get_archive`, `get_custom_sound`, `admin_export` and `get_branding`. Every other RPC counts as a change: it schedules a snapshot and, in `--mirror` mode, ends the copying. `get_version` is not in the set, so calling it on the laptop server counts as a change (the desktop app only calls it on the online database).

> **7-extension MIME map quirk (`types` in `local/server.mjs`)**: The static file `types` map defines only 7 extensions: `.html` (`text/html; charset=utf-8`), `.js` (`text/javascript`), `.css` (`text/css`), `.svg` (`image/svg+xml`), `.png` (`image/png`), `.ico` (`image/x-icon`), and `.woff2` (`font/woff2`). Any other extension—including `.webp`, `.ogg`, `.wav`, and `.json`—is served as `application/octet-stream` and skips gzip compression.

### Stopping the server

`SIGINT`, `SIGTERM`, `SIGHUP` and `SIGBREAK` (Ctrl+C, closing the window) run the same clean stop: wait for a pending snapshot, write a last snapshot, write the session's CSV and JSON files, exit with code `0`.

The desktop app starts the server as an Electron utility process (`desktop/main.cjs`) and stops it by sending the parent message `'stop'` (`process.parentPort.on('message')`, event data `'stop'`). That runs the same clean stop. Outside Electron `process.parentPort` does not exist and the line does nothing.

### Security Headers Parity (`SECURITY_HEADERS` in `local/server.mjs` vs `app/public/_headers`)

| Header | `local/server.mjs` | `app/public/_headers` (Netlify) |
|---|---|---|
| `Content-Security-Policy` | `connect-src 'self'` (all other directives identical) | `connect-src 'self' https://*.supabase.co` |
| `X-Frame-Options` | `DENY` | `DENY` |
| `X-Content-Type-Options` | `nosniff` | `nosniff` |
| `Referrer-Policy` | `no-referrer` | `no-referrer` |
| `Strict-Transport-Security` | Not sent (HTTP) | `max-age=31536000` |

Shared CSP directives on both: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`.

### CLI Flags (the `opt()` and `flag()` calls in `local/server.mjs`)

> **Parsing rule**: `opt(name, def)` reads `args[args.indexOf('--' + name) + 1]`. Options with values **must** use space-separated syntax (`--port 8788`), **not** `--port=8788`.

| Flag | Default / Behavior | Notes |
|---|---|---|
| `--fresh` | Default mode if neither `--resume` nor `--memory` is set | Archives prior non-empty session + copies `database.tar.gz`, runs `app.new_session(...)`, clears journal |
| `--resume` | `mode = 'resume'` | Loads newest valid `snap-*.tar.gz` + replays `journal.jsonl`, or restores latest `database.tar.gz` if DB empty |
| `--memory` | `mode = 'memory'` | Pure in-memory PGlite; disables snapshots, journal, archives, and auto-browser launch |
| `--port <N>` | `8787` | HTTP listen port (`0.0.0.0:<N>`); tunnel metrics bind `127.0.0.1:${20241 + (port - 8787)}` |
| `--home <DIR>` | `<repo folder>` (the folder above `local/`) | Folder for the files the server writes: `local-data/` (snapshots, `session-folder.txt`, the projector's browser profile) and `local/bin/cloudflared.exe`. The desktop app passes its own folder because an installed program folder is read-only. Resolved to an absolute path. Does not move the archive folder (`--archive`) or the built site (`dist/` stays in the program folder). |
| `--data <DIR>` | `<home>/local-data/snapshots` | Snapshot directory; also skips legacy `local-data/current` migration and **disables the tunnel unless `--tunnel` is also passed** |
| `--archive <DIR>` | `~/Documents/Pitch Poll Archive` | Archive export directory |
| `--no-browser` | Off | Suppresses opening `host.html` and Edge projector window |
| `--tunnel` / `--no-tunnel` | `flag('tunnel') \|\| (!memory && !flag('no-tunnel') && !args.includes('--data'))` | Enables or disables Cloudflare quick tunnel |
| `--mirror` | Off | Polls online `admin_export` every 5 s and applies `app.import_state`; stops permanently on first local write (`takeOver`) |
| `--mirror-url <URL>` | Parsed from `app/public/config.js` `SUPABASE_URL` | Overrides online source URL in `--mirror` mode |
| `--mirror-key <KEY>` | Parsed from `app/public/config.js` `SUPABASE_KEY` | Overrides online API key in `--mirror` mode |

### Environment Variables & Persistence Paths

| Name / Artifact | Purpose / Path |
|---|---|
| `PP_HOST_PASS` | Supplies online host password to `--mirror` non-interactively; exits with code `1` if rejected (`startMirror()` in `local/server.mjs`) |
| `SUPABASE_DB_URL` | GitHub Actions secret (Supabase Session Pooler URI) used by `.github/workflows/supabase-schema.yml` on `master` pushes |
| `SIGNPATH_API_TOKEN` | GitHub Actions secret (SignPath CI user token) used by `.github/workflows/release-desktop.yml` to sign Windows releases |
| `SIGNPATH_ORGANIZATION_ID` | GitHub Actions secret (SignPath organization ID) used by `.github/workflows/release-desktop.yml` |
| Database snapshots | `<stateDir>/snap-<epoch_ms>.tar.gz` (atomic `.tmp` + `fsyncSync` + `renameSync`; newest 5 retained) |
| Vote WAL journal | `<stateDir>/journal.jsonl` (`fsyncSync` on every accepted `cast_vote` / `jury_submit`; replayed for `ts >= snapshotTs`) |
| Session pointer | `<stateDir>/../session-folder.txt` |
| Session archives | `<archiveDir>/<YYYY-MM-DD HH-mm-ss> session/` with `snapshot.json`, `standings.csv`, `audience-votes.csv`, `jury-scores.csv`, `host-log.csv` (exported every 30 s when non-empty), plus `database.tar.gz` on `--fresh` rotation |
| Cloudflare tunnel binary | `<home>/local/bin/cloudflared.exe` (pinned Windows `2026.9.3`, SHA-256 `f096265ec2fcbe9bb6e2d64268db167ced3fcbb83d894bdb9e2fcdb26f2ea7e2`, launched with `--protocol http2`) |
| Projector Edge profile | `<home>/local-data/projector-browser` (launched with `--autoplay-policy=no-user-gesture-required --start-fullscreen`) |

---

## Pages and Sound Moment Keys

### The 6 pages (`vite.config.js` entries) and the RPCs each calls

Every page also calls [`get_branding`](#publicget_branding) when the `brand_rev` it sees in its poll changes, so every page shows the current logos and text lines.

| Page | Polls | Other calls |
|---|---|---|
| `index.html` | `get_state` | `cast_vote` |
| `jury.html` | `jury_get` | `jury_submit` |
| `screen.html` | `get_state`, `get_results` | none |
| `host.html` | `get_state`, `admin_get` | every `admin_*` function, via the host page's own actions |
| `results.html` | `get_results` | none |
| `soundlab.html` | none | none (auditions sounds in the browser; nothing is written to the database) |

### The 14 sound moment keys

The keys of `app.event.sound.picks` (set by [`admin_set_sound`](#publicadmin_set_sound)) and of `app.custom_sounds.moment` (set by [`admin_set_custom_sound`](#publicadmin_set_custom_sound)). The list lives in `MOMENTS` in `app/src/lib/showSound.js`; `admin_set_custom_sound` accepts any 1–30 letter key, so a key outside this list is stored but never played.

`suspense`, `tick`, `heartbeat`, `votingStart`, `locked`, `voteDrip`, `pitch`, `transition`, `judge`, `riser`, `finalHit`, `applause`, `fanfare`, `ambient`

Each pick is `'gen'` (generated), `'rec'` (recorded), `'custom'` (uploaded) or `'off'`. What each moment is and its default are in [Reference: Sound](reference.md#sound-projector-only-phones-stay-silent).

---

## Browser Globals & Client Storage Keys

| Key / Global | Storage / Scope | Writer(s) | Reader(s) | Format & Lifecycle |
|---|---|---|---|---|
| `window.PP_CONFIG` | Global on all 6 HTML pages | `app/public/config.js` (online) or `GET /config.js` (`local/server.mjs`) | `app/src/lib/api.js`, `app/public/heal.js` | `{ SUPABASE_URL: string, SUPABASE_KEY: string }`. Checked on `window.load` by `heal.js`. |
| `pp_device` | `localStorage['pp_device']` + cookie `pp_device` | `deviceId()` (`app/src/lib/api.js`) | `deviceId()` (`app/src/pages/Audience.jsx:14`) | UUID v4 (`[0-9a-f-]{36}`). Cookie attributes: `max-age=315360000; path=/; SameSite=Lax` (10 years). |
| `pp_host` | `sessionStorage['pp_host']` | `Host.jsx:24, 26, 380` | `Host.jsx:14` | Plaintext host password string; tab-scoped. Saved when `live` succeeds, updated on password change, cleared on login error. |
| `pp_sound_picks` | `localStorage['pp_sound_picks']` | `SoundLab.jsx:37` | `SoundLab.jsx:30` | JSON object mapping the 14 moment keys to `'gen:<fn>'`, `'rec:<file>'`, or `'off'`. Audition-only; never mutates DB. |
| `window.name` (`pp_heal:<n>`) | `window.name` (`index.html` only) | `app/public/heal.js:12, 25` | `app/public/heal.js:9` | `'pp_heal:<n>'` (`n` = `1..12`, `MAX = 12`). Survives same-tab reload on `429` asset failures; reset to `''` on clean `load`. |
| `window.__ppSound` | Global array (`screen.html`, `host.html`) | `createDirector().play()` (`app/src/lib/showSound.js:30, 45`) | Tests / DevTools | Array of `{ at: number, m: string, c: string }` records pushed for every non-`'off'` sound trigger while enabled. |

---

## Verified Dependency Versions & Library API Contracts

Every dependency below was verified against `package.json` / `package-lock.json` and the installed `node_modules/*/package.json` and `.d.ts` / source files in this workspace. Note that several packages in `node_modules/` have newer patch/minor releases installed than the exact version strings recorded in `package.json`.

| Package | `package.json` pinned | Installed (`node_modules`) | Verified APIs & Options Used |
|---|---|---|---|
| `react` / `react-dom` | `19.3.0` | `19.3.1` | `createRoot(container).render(...)` (`react-dom/client` in `entry-*.jsx`); `useState`, `useEffect`, `useLayoutEffect`, `useRef`, `useMemo`, `useCallback`, `forwardRef`, `useImperativeHandle`, `lazy`, `Suspense` |
| `vite` | `8.3.4` | `8.3.8` | `defineConfig(...)` (`vite.config.js`): `root: 'app'`, `base: './'`, `build.outDir: '../dist'`, `build.emptyOutDir: true`, 6-entry `rollupOptions.input`, `server.proxy` (`/rest`, `/config.js` → `http://localhost:8787`) |
| `@vitejs/plugin-react` | `6.1.2` | `6.3.0` | `react()` Vite plugin (`vite.config.js`) |
| `@electric-sql/pglite` | `0.5.8` | `0.5.17` | `new PGlite(dataDirOrOpts)` (`{ loadDataDir?: Blob \| File }`), `db.waitReady`, `db.exec(sql)`, `db.query(sql, params?)`, `db.dumpDataDir('none')`, `db.close()` (`local/server.mjs`, `tests/db.test.mjs`) |
| `tone` | `15.1.22` | `15.1.22` | `Tone.getContext().lookAhead = 0.02`, `.resume()`, `.state`, `Tone.start()`, `Tone.now()`, `Tone.getTransport()`, `Tone.loaded()`, `ToneAudioBuffer`, `Limiter`, `Gain`, `Reverb`, `MembraneSynth`, `FMSynth`, `PolySynth`, `Synth`, `MonoSynth`, `AMSynth`, `NoiseSynth`, `Noise`, `Oscillator`, `Filter`, `AutoFilter`, `AmplitudeEnvelope`, `Loop`, `Player` (`app/src/lib/sounds.js`) |
| `gsap` | `3.15.0` | `3.15.1` | `gsap.registerPlugin(...)`, `gsap.context(fn, scope)`, `gsap.timeline(vars?)`, `gsap.fromTo(...)`, `gsap.to(...)`, `gsap.from(...)`, `gsap.set(...)`; `SplitText` (`gsap/SplitText`), `ScrollTrigger` (`gsap/ScrollTrigger`) |
| `@gsap/react` | `2.1.2` | `2.1.2` | `useGSAP(func?, { scope, dependencies, revertOnUpdate })` (`app/src/ui.jsx`, `app/src/bits/SplitText.jsx`) |
| `exceljs` | `4.4.0` | `4.4.0` | Dynamic `import('exceljs')`: `new ExcelJS.Workbook()`, `wb.addWorksheet(name, opts)`, `wb.addImage({ base64, extension: 'png' })`, `ws.addImage(...)`, `ws.mergeCells(...)`, `ws.addRow(...)`, `ws.autoFilter`, `wb.xlsx.writeBuffer()` (`app/src/lib/record.js`) |
| `@shadergradient/react` | `2.4.20` | `2.4.20` | Lazy-loaded (`screen.html` only): `ShaderGradientCanvas` (`style`, `pixelDensity`, `fov`, `pointerEvents`, `lazyLoad`), `ShaderGradient` (`control: 'props'`, `type: 'waterPlane'`, `animate: 'on'`, `lightType: '3d'`, `grain: 'off'`, `brightness`, `uSpeed`, `uStrength`, `uDensity`, `uAmplitude`, `uFrequency`, `color1..3`, `cAzimuthAngle`, `cPolarAngle`, `cDistance`, `cameraZoom`) (`app/src/pages/ShaderBg.jsx`) |
| `motion` | `14.2.0` | `14.14.0` | `motion/react` subpath: `motion.span` (`app/src/bits/BlurText.jsx`), `animate`, `useInView`, `useMotionValue` (`app/src/bits/CountUp.jsx`) |
| `qrcode-generator` | `2.0.4` | `2.0.4` | `qrcode(0, 'H')`, `.addData(text)`, `.make()`, `.getModuleCount()`, `.isDark(row, col)` (`app/src/lib/api.js`) |
| `lenis` | `1.3.26` | `1.3.27` | `new Lenis({ autoRaf: true })`, `.destroy()` (`Host.jsx`, `Jury.jsx`, `Results.jsx`) |
| `three` / `@react-three/fiber` / `@react-spring/three` | `0.186.1` / `9.8.1` / `10.0.3` | `0.187.0` / `9.8.2` / `10.1.2` | Peer runtime for `ShaderBg.jsx` on `screen.html` |
| `@playwright/test` | `1.62.0` | `1.65.1` | Browser E2E runner dependency in `package.json` |

---

## Related

- [README](../README.md) — project overview and documentation index
- [Architecture](../ARCHITECTURE.md) — system diagrams, security model, and failover design
- [Contributing](../CONTRIBUTING.md) — developer workflow and schema modification rules
- [Reference](reference.md) — operator pages, Windows launchers, sound summary, and test commands
- [Desktop app](desktop-app.md): the Electron app that starts this server (`--home`, `/status` and the `'stop'` message)
- [Local development walkthrough](tutorials/local-dev-walkthrough.md) — hands-on local dev setup
- [How to customize sound and branding](howto-customize-sound-and-branding.md) — configuring audio moments and event branding
- [Architecture Decision Records](decisions/README.md) — design trade-offs and constraints
