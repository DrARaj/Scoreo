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
- **HTTP `429` retry (`app/src/lib/api.js:15-19`)**: On HTTP `429` (Cloudflare quick tunnel concurrency cap), `rpc()` retries up to 4 times (5 total attempts) with jittered backoff `300 + Math.random() * 700 * (i + 1)` ms (`i = 0..3`).
- **Error contract (`local/server.mjs:486-492`, `app/src/lib/api.js:20-21`)**:
  - Explicit PL/pgSQL `raise exception` errors have SQLSTATE `P0001`. `local/server.mjs` returns HTTP `400` with `{"message": "<e.message>"}` verbatim.
  - Non-`P0001` database or parse errors (malformed JSON, `22P02` invalid UUID/numeric cast, `23514` check constraint violation) are logged server-side and masked to HTTP `400` with `{"message": "Request could not be processed"}`.
  - `rpc()` throws `new Error((body && body.message) || \`Server error ${res.status}\`)`.

### Database Isolation, RLS, Triggers, and Scoring Math (`supabase/schema.sql`)

- **Schema isolation (`supabase/schema.sql:10-11, 91-98, 286, 744-759`)**:
  - All 8 tables (`app.event`, `app.teams`, `app.jurors`, `app.audience_votes`, `app.jury_scores`, `app.custom_sounds`, `app.audit_log`, `app.archive`) live in the private `app` schema (`revoke all on schema app from public;`) with `enable row level security` and zero RLS policies, blocking all direct table queries from `anon` and `authenticated`.
  - All 9 private helpers (`app.*`) have `revoke all on all functions in schema app from public;`.
  - On `public`, `EXECUTE` is revoked from `public` and `authenticated`, and granted exclusively to `anon` for the 25 `public.*` functions. Every `public.*` function is `SECURITY DEFINER` with `set search_path = app, pg_temp`.
- **`pg_safeupdate` rule (`tests/db.test.mjs:295-301`)**: Every `UPDATE` and `DELETE` statement in `supabase/schema.sql` carries an explicit `WHERE` clause (such as `where id = 1` or `where true`) so Supabase's `pg_safeupdate` extension does not reject RPC execution.
- **Append-only triggers (`supabase/schema.sql:143-166`)**:
  - `audience_votes_final` (`app.audience_votes`) and `jury_scores_final` (`app.jury_scores`) fire `before update or delete` and raise `P0001` `'votes are final and cannot be changed'` unless transaction-local `app.allow_wipe = 'on'` (set only inside `app.new_session` and `app.import_state`).
  - `archive_permanent` (`app.archive`) fires `before update or delete` and unconditionally raises `P0001` `'archives are permanent and cannot be changed'`.
- **Host authentication (`app.require_host(_pass text)`)**: Compares `encode(sha256(convert_to(coalesce(_pass, ''), 'UTF8')), 'hex')` against `app.event.host_hash`. Default seeded password on a fresh database is `'change-me'` (`supabase/schema.sql:101-103`, `on conflict (id) do nothing`). Every `admin_*` RPC calls `require_host(_pass)` first and raises `P0001` `'wrong host password'` on mismatch.
- **Table defaults (`app.event`, `supabase/schema.sql:15-30, 127-137`)**:
  - Singleton row `id = 1` (`check (id = 1)`).
  - `title`: `'Public Health Innovation Challenge'`, `subtitle`: `'Shark Tank-style Innovation Challenge'`, `logo_url`: `null`, `color_primary`: `'#03314f'`, `color_accent`: `'#c9965e'`.
  - `jury_weight`: `100` (`check (jury_weight between 0 and 100)`); one-time migration flag `jury_only_r2` upgrades legacy DBs to `jury_weight = 100` once without overwriting later host edits.
  - `criteria`: `[{"name":"Innovation","max":10},{"name":"Public-health impact","max":10},{"name":"Feasibility","max":10},{"name":"Scalability","max":10}]`.
  - `sound`: `{"enabled": true, "volume": 0.8, "picks": {}}`, `screen`: `'idle'` (`'idle' | 'pitch' | 'voting' | 'reveal' | 'leaderboard' | 'winners'`), `winners_shown`: `false`.
- **Scoring math (`app.team_stats()`, `supabase/schema.sql:190-214`)**:
  - `avg_score = round(coalesce(avg(score) * 10, 0) / 10, 2)` (0–10 scale, 2 decimals)
  - `audience_pct = round(coalesce(avg(score) * 10, 0), 1)` (0–100 scale, 1 decimal)
  - `jury_pct = round(coalesce(avg(total / max_total * 100), 0), 1)` (0–100 scale, 1 decimal)
  - `final = round(coalesce(jury_pct, 0) * jury_weight / 100.0 + coalesce(audience_pct, 0) * (100 - jury_weight) / 100.0, 2)`

---

## PostgreSQL RPC Reference (All 25 `public.*` Functions)

### Index

| Function | Auth | Volatility | Return type | Purpose |
|---|---|---|---|---|
| [`get_state`](#publicget_state) | `anon` | `stable` | `jsonb` | Current event, active team, server clock, device vote |
| [`cast_vote`](#publiccast_vote) | `anon` | `volatile` | `text` | Submit one 0–10 audience vote per device per team |
| [`jury_get`](#publicjury_get) | `_token` | `stable` | `jsonb` | Fetch juror profile, criteria, and team scoring status |
| [`jury_submit`](#publicjury_submit) | `_token` | `volatile` | `text` | Submit criterion scores once per juror per team |
| [`get_results`](#publicget_results) | `anon` | `stable` | `jsonb` | Public standings and revealed judge score breakdowns |
| [`get_custom_sound`](#publicget_custom_sound) | `anon` | `stable` | `jsonb` | Fetch uploaded custom audio (`mime`, `b64`) for one moment |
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

---

### Public & Jury Endpoints (6 Functions)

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
  - `event`: `{ title, subtitle, logo_url, color_primary, color_accent, jury_weight, criteria, screen, current_team }`
  - `jurors`: `{ id, name }[]` ordered by `position, id` (omits `token`, `designation`, `institution` at top level).
  - `teams`: array ordered by `t.position, t.id`. Each team always includes `{ id, name, pitch, position, revealed, opened, votes, jurors_scored }`. **Only when `t.revealed = true`**, each team also merges:
    `{ avg_score, audience_pct, jury_pct, final, jury: [{ juror, institution, total, max_total, scores }] }` (`jury` ordered by `ju.position, ju.id`).
  - **Anti-spoiler rules**: Unrevealed teams omit `avg_score`, `audience_pct`, `jury_pct`, `final`, and `jury`. The host audit `log` is never returned.
- **Errors**: None.

#### `public.get_custom_sound`
- **Signature**: `public.get_custom_sound(_moment text) returns jsonb` (`stable`, `anon`)
- **Returns**: `{"mime": "audio/mpeg", "b64": "..."}` when present, or SQL `NULL` (JSON `null`) when no custom sound is stored for `_moment`.
- **Errors**: None.

---

### Host Admin Endpoints (19 Functions)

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
  4. Preserves teams, jurors (and tokens), criteria, branding, `custom_sounds`, and `host_hash`.
- **Errors (`P0001`)**: `'wrong host password'`, `'type RESET to confirm'` (`_confirm is distinct from 'RESET'`).

#### `public.admin_list_archives`
- **Signature**: `public.admin_list_archives(_pass text) returns jsonb` (`stable`)
- **Returns**: JSON array ordered by `id desc`: `[{ "id": bigint, "at": timestamptz, "label": text, "votes": int, "scores": int, "title": text }]` (defaults to `[]`).
- **Errors (`P0001`)**: `'wrong host password'`.

#### `public.admin_get_archive`
- **Signature**: `public.admin_get_archive(_pass text, _id bigint) returns jsonb` (`stable`)
- **Returns**: `snapshot || { "id": bigint, "archived_at": timestamptz, "label": text }`, or SQL `NULL` if `_id` not found. `snapshot` contains `{ taken_at, event: { title, subtitle, jury_weight, criteria }, standings, audience, jury, log }` (juror tokens omitted; audience device IDs anonymized to 10-char MD5 hex prefixes).
- **Errors (`P0001`)**: `'wrong host password'`.

#### `public.admin_export`
- **Signature**: `public.admin_export(_pass text, _sounds boolean default false) returns jsonb` (`stable`)
- **Returns**: `{ event, teams, jurors, votes, scores, log, sounds_sig, sounds }` for `local/server.mjs --mirror` (`app.import_state`). `sounds_sig` is `coalesce(md5(string_agg(moment || mime || md5(b64), ',' order by moment)), '')`; `sounds` is `null` unless `_sounds = true`.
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
| `GET /config.js` (any method) | Runtime backend configuration for browser pages. | `200 text/javascript`, body `window.PP_CONFIG={SUPABASE_URL:location.origin,SUPABASE_KEY:'local'};`. |
| `GET /*` (static `dist/`) | `/` maps to `dist/index.html`. Traversal outside `dist/`, directories, or missing files return `404` `'not found'`. | `200` with in-memory gzip cache (keyed by `mtimeMs`) for `/text\|javascript\|svg/` MIME types. `Cache-Control`: `public, max-age=31536000, immutable` for paths under `dist/assets`, else `no-cache`. |

> **7-extension MIME map quirk (`local/server.mjs:441`)**: The static file `types` map defines only 7 extensions: `.html` (`text/html; charset=utf-8`), `.js` (`text/javascript`), `.css` (`text/css`), `.svg` (`image/svg+xml`), `.png` (`image/png`), `.ico` (`image/x-icon`), and `.woff2` (`font/woff2`). Any other extension—including `.webp`, `.ogg`, `.wav`, and `.json`—is served as `application/octet-stream` and skips gzip compression.

### Security Headers Parity (`local/server.mjs:456-463` vs `app/public/_headers:3-8`)

| Header | `local/server.mjs` | `app/public/_headers` (Netlify) |
|---|---|---|
| `Content-Security-Policy` | `connect-src 'self'` (all other directives identical) | `connect-src 'self' https://*.supabase.co` |
| `X-Frame-Options` | `DENY` | `DENY` |
| `X-Content-Type-Options` | `nosniff` | `nosniff` |
| `Referrer-Policy` | `no-referrer` | `no-referrer` |
| `Strict-Transport-Security` | Not sent (HTTP) | `max-age=31536000` |

Shared CSP directives on both: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`.

### CLI Flags (`local/server.mjs:23-36, 282, 355-356`)

> **Parsing rule**: `opt(name, def)` reads `args[args.indexOf('--' + name) + 1]`. Options with values **must** use space-separated syntax (`--port 8788`), **not** `--port=8788`.

| Flag | Default / Behavior | Notes |
|---|---|---|
| `--fresh` | Default mode if neither `--resume` nor `--memory` is set | Archives prior non-empty session + copies `database.tar.gz`, runs `app.new_session(...)`, clears journal |
| `--resume` | `mode = 'resume'` | Loads newest valid `snap-*.tar.gz` + replays `journal.jsonl`, or restores latest `database.tar.gz` if DB empty |
| `--memory` | `mode = 'memory'` | Pure in-memory PGlite; disables snapshots, journal, archives, and auto-browser launch |
| `--port <N>` | `8787` | HTTP listen port (`0.0.0.0:<N>`); tunnel metrics bind `127.0.0.1:${20241 + (port - 8787)}` |
| `--data <DIR>` | `<repo>/local-data/snapshots` | Snapshot directory; also skips legacy `local-data/current` migration and **disables the tunnel unless `--tunnel` is also passed** |
| `--archive <DIR>` | `~/Documents/Pitch Poll Archive` | Archive export directory |
| `--no-browser` | Off | Suppresses opening `host.html` and Edge projector window |
| `--tunnel` / `--no-tunnel` | `flag('tunnel') \|\| (!memory && !flag('no-tunnel') && !args.includes('--data'))` | Enables or disables Cloudflare quick tunnel |
| `--mirror` | Off | Polls online `admin_export` every 5 s and applies `app.import_state`; stops permanently on first local write (`takeOver`) |
| `--mirror-url <URL>` | Parsed from `app/public/config.js` `SUPABASE_URL` | Overrides online source URL in `--mirror` mode |
| `--mirror-key <KEY>` | Parsed from `app/public/config.js` `SUPABASE_KEY` | Overrides online API key in `--mirror` mode |

### Environment Variables & Persistence Paths

| Name / Artifact | Purpose / Path |
|---|---|
| `PP_HOST_PASS` | Supplies online host password to `--mirror` non-interactively; exits with code `1` if rejected (`local/server.mjs:415, 431`) |
| `SUPABASE_DB_URL` | GitHub Actions secret (Supabase Session Pooler URI) used by `.github/workflows/supabase-schema.yml` on `master` pushes |
| Database snapshots | `<stateDir>/snap-<epoch_ms>.tar.gz` (atomic `.tmp` + `fsyncSync` + `renameSync`; newest 5 retained) |
| Vote WAL journal | `<stateDir>/journal.jsonl` (`fsyncSync` on every accepted `cast_vote` / `jury_submit`; replayed for `ts >= snapshotTs`) |
| Session pointer | `<stateDir>/../session-folder.txt` |
| Session archives | `<archiveDir>/<YYYY-MM-DD HH-mm-ss> session/` with `snapshot.json`, `standings.csv`, `audience-votes.csv`, `jury-scores.csv`, `host-log.csv` (exported every 30 s when non-empty), plus `database.tar.gz` on `--fresh` rotation |
| Cloudflare tunnel binary | `<repo>/local/bin/cloudflared.exe` (pinned Windows `2026.9.3`, SHA-256 `f096265ec2fcbe9bb6e2d64268db167ced3fcbb83d894bdb9e2fcdb26f2ea7e2`, launched with `--protocol http2`) |
| Projector Edge profile | `<repo>/local-data/projector-browser` (launched with `--autoplay-policy=no-user-gesture-required --start-fullscreen`) |

---

## Browser Globals & Client Storage Keys

| Key / Global | Storage / Scope | Writer(s) | Reader(s) | Format & Lifecycle |
|---|---|---|---|---|
| `window.PP_CONFIG` | Global on all 6 HTML pages | `app/public/config.js` (online) or `GET /config.js` (`local/server.mjs`) | `app/src/lib/api.js`, `app/public/heal.js` | `{ SUPABASE_URL: string, SUPABASE_KEY: string }`. Checked on `window.load` by `heal.js`. |
| `pp_device` | `localStorage['pp_device']` + cookie `pp_device` | `deviceId()` (`app/src/lib/api.js:34-42`) | `deviceId()` (`app/src/pages/Audience.jsx:14`) | UUID v4 (`[0-9a-f-]{36}`). Cookie attributes: `max-age=315360000; path=/; SameSite=Lax` (10 years). |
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
- [Local development walkthrough](tutorials/local-dev-walkthrough.md) — hands-on local dev setup
- [How to customize sound and branding](howto-customize-sound-and-branding.md) — configuring audio moments and event branding
- [Architecture Decision Records](decisions/README.md) — design trade-offs and constraints
