# Reusable branding: one database for every event and round

Date: 2026-11-26 · Branch: `reusable-branding` · Status: approved in chat, awaiting spec review

## Goal

Anyone (a student team taking over Pitch Poll) can run a new event, year or round **from the host page alone**:
no code change, no second database, no second website. Today the round label, three text lines and every logo are
hard-coded, so each round needed its own branch, database and site.

## Decisions (agreed with the owner, 2026-11-26)

| # | Question | Decision |
|---|---|---|
| 1 | Logo grouping | Any number of groups, each with an optional heading typed by the host |
| 2 | Logo size | Automatic sizing from shape, plus Normal / Large per logo (Large = today's PHG-TBI emphasis, 1.45×) |
| 3 | Text lines | Round label, Welcome line, Theme line, Footer line: free text; empty hides the line everywhere |
| 4 | Audience voting | An On / Off switch; Off = jury weight 100 (existing behaviour); On shows the weight box starting at 75 |
| 5 | Timing | Round 2 is on 14 Dec 2026; build separately, change nothing live before approval |
| 6 | Round 2 version | The new version runs Round 2 if finished and tested by 1 Dec 2026; otherwise the current round-2 site |
| 7 | Permanent home | Round 1's Supabase project + phic2026-vote.netlify.app (auto-deploy); built to be transferred to the students |
| 8 | Jury cards | Printed after the switch, from the permanent database |
| — | Storage approach | Approach 1: text in event settings, logos in a database table, fetched only when they change |

## 1. Data

### Event settings (`app.event`, new columns)

| Column | Default (= today's text, so nothing changes on screen) |
|---|---|
| `round_label` | `Round 2` |
| `welcome_line` | `IIPH Gandhinagar` |
| `theme_line` | `Advancing Health through Innovation, Equity and Resilience` |
| `footer_line` | `ACIES 2026 · Indian Institute of Public Health Gandhinagar` |
| `brand_rev` | `0`, raised by 1 on every logo change |

All text columns are `not null`, trimmed on save, max 200 characters. Empty string = line hidden.
The unused `logo_url` column stays (dropping it gains nothing and could break an older laptop backup).

### Logos (`app.logos`, new table)

| Column | Meaning |
|---|---|
| `id` | serial primary key |
| `position` | order on the plate (left to right) |
| `name` | display name, used as the image's alt text (required, max 120 chars) |
| `group_label` | group heading ('' = unlabelled) |
| `size` | `normal` or `large` |
| `aspect` | width ÷ height, measured in the browser at upload (0.2–8) |
| `builtin` | path of a file shipped with the site (`brand/iiph.png`), or null |
| `mime`, `b64` | the uploaded image, or null for a built-in |

Exactly one of `builtin` / `b64` is set (check constraint). Row-level security on, like every other table.

**Seed:** when the table is empty the schema inserts today's four logos as built-ins, with today's order, aspects
and groups: IIPH (1.71), PHG-TBI (2.45, large), SGHI (1.25) under "Organised by"; NSPHI (1.89) unlabelled.
It seeds only once (a marker column, like `jury_only_r2`), so deleting every logo on purpose stays deleted.

**Grouping rule:** neighbouring logos with the same `group_label` form one group; a change of label starts a new
group. Rendering is the existing `Credits` component, fed from the table instead of the constant.

## 2. API (all in `supabase/schema.sql`, so online, laptop and backup run the same code)

| Function | Who | Does |
|---|---|---|
| `get_state`, `get_results`, `jury_get`, `admin_get` | as today | event object also carries the 4 text lines and `brand_rev` |
| `get_branding()` | anyone | `{rev, logos: [{id, name, group_label, size, aspect, src}]}`; `src` is the built-in path or a `data:` URL |
| `admin_set_branding(_pass, _round_label, _welcome_line, _theme_line, _footer_line)` | host | saves the 4 lines, logs `branding_changed` |
| `admin_save_logo(_pass, _id, _name, _group_label, _size, _aspect, _mime, _b64)` | host | `_id` null = upload new (appended last); otherwise edit name / group / size (image kept when `_b64` null) |
| `admin_delete_logo(_pass, _id)` | host | removes one logo |
| `admin_order_logos(_pass, _ids int[])` | host | sets positions to the given order; the list must contain every logo id exactly once |

Every logo function: requires the host password, raises `brand_rev`, writes the host log.
Upload checks: mime in `image/png`, `image/jpeg`, `image/svg+xml`, `image/webp`; base64 ≤ 1.4 MB (≈1 MB file);
at most 16 logos.

## 3. Pages

- `applyBrand(ev)` in `lib/api.js` (already called by every page after each poll, for the colours) also watches
  `ev.brand_rev`: on a new value it fetches `get_branding` once and stores it in a small module-level store.
  `Credits`, the jury card print and the Excel record read the store. A page that fails to fetch keeps its last
  logos and retries on the next change; it never blocks voting.
- `ROUND` and `CREDITS` constants are removed; the round label comes from the event (Masthead prop, projector,
  Excel subtitle). `record.js` loses its own `LOGOS` copy.
- Welcome screen: `welcome_line` and `theme_line` (theme keeps its quotation marks, added by the page).
- Footer on phone / jury / results: `footer_line`.
- The "ACIES 2026" fallback shown while a phone or jury page is still loading becomes empty.

### Host page

- "Event, branding and scoring": Audience voting On/Off; the weight box only when On (starts at 75 when switched
  on from 100); the four text boxes, each with "leave empty to hide". Saved with the existing Save button
  (`admin_set_event` + `admin_set_branding`).
- New card "Logos": live preview of the plate exactly as the projector draws it; one row per logo with ▲ ▼, name,
  group heading, Normal/Large, Delete (with confirm); "Upload logo" (file picker; the browser measures the aspect).

## 4. Safety, backup, archives

- SVGs are only ever shown through `<img>` / canvas, so scripts inside them never run.
- Laptop backup (`local/server.mjs --mirror`): `admin_export` adds logos to the existing large-file payload and
  to `sounds_sig`; `app.import_state` replaces logos when the payload has them. The server already refetches that
  payload only when `sounds_sig` changes, so **the server needs no change**.
- `app.snapshot()` adds `round_label` to its event object, so each archive records which round it was; the archive
  list shows it next to the title.
- "Start new event" keeps branding and logos (it already keeps teams, judges and colours).

## 5. Testing

- `tests/db.test.mjs` (in-memory Postgres): wrong password refused for every new admin function; bad mime, oversize
  file, 17th logo, bad order list refused; seed runs once and not after deleting all; `brand_rev` rises on each
  change; export → import round trip carries logos; snapshot carries `round_label`; text saved, trimmed, emptied.
- Existing suites stay green (`npm test`, `tests/e2e.py`).
- Screenshots of: projector welcome, projector voting/top bar, phone, jury, results, host branding form and logo
  card, after uploading a test logo, reordering and setting one Large.

## 6. Rollout

1. Build on `reusable-branding` in a separate worktree; live sites and databases untouched.
2. Owner reviews the screenshots; nothing merges before approval.
3. Merge into `master` (config stays on Round 1's project, `xoxvpdpy…`); Netlify rebuilds and the GitHub Action
   applies the schema. Note: the schema's one-time `jury_only_r2` step will set that database to jury weight 100
   (audience off), which is what Round 2 needs.
4. Host page: Start new event (Round 1 → archive); add the Round 2 teams; set branding; print jury cards; rehearse.
5. Retire the round-2 Supabase project and Netlify site after 14 Dec.

Deadline: working and tested by 1 Dec 2026, else Round 2 runs on the current round-2 site.

## Out of scope

- The student handover documentation (separate task, when the owner asks). This change adds only a short
  "Branding and logos" section to `docs/reference.md`.
- Transferring GitHub / Supabase / Netlify ownership (part of the handover task).
- Per-logo free size slider, logo links, multiple events running at once.
