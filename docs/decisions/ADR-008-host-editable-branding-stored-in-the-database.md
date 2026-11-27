# ADR-008: Host-Editable Branding Stored in the Database

## Status
Accepted

## Date
2026-11-26

## Context
Until now the look of each round lived in code. The round name was the constant `ROUND = 'Round 2'` in `app/src/ui.jsx`, the welcome and footer text were typed into page files, and the partner logos were image files in `app/public/brand/` ([ADR-007](ADR-007-configurable-jury-weight-and-round-2-jury-only-default.md)). Changing any of them meant a programmer, a new build and a new deploy. A student team at IIPH Gandhinagar will run future events and cannot be expected to do that.

The branding must also follow the data. The laptop server and the backup laptop run their own copy of the database ([ADR-005](ADR-005-active-passive-laptop-mirror-with-atomic-takeover.md)). If the logos lived anywhere else, a laptop that takes over mid-event would show a different look from the online site.

## Decision
Keep all branding in the `app` schema and let the host edit it from `host.html` (`supabase/schema.sql`):

1. **Text lines are columns of `app.event`:** `round_label` (default `'Round 2'`), `welcome_line` (`'IIPH Gandhinagar'`), `theme_line` and `footer_line`. Each is at most 200 characters; an empty line is hidden on every page. `admin_set_branding` saves all four at once.
2. **Logos are rows of a new table, `app.logos`** (`id`, `position`, `name`, `group_label`, `size` of `'normal'` or `'large'`, `aspect` from 0.2 to 8, and either a `builtin` path or `mime` plus `b64`). It is seeded once with the four original logos (`iiph`, `phgtbi` as large, `sghi` under the heading "Organised by", and `nsphi` with no heading), guarded by `app.event.logos_seeded`. Neighbouring logos with the same `group_label` form one group. Limits: PNG, JPEG, SVG or WebP, base64 up to 1,400,000 characters (about 1 MB), at most 16 logos.
3. **Four new public RPCs write logos** (`admin_save_logo`, `admin_delete_logo`, `admin_order_logos`, plus `admin_set_branding` for text) and `get_branding()` reads them. `get_version()` was added at the same time so the desktop app can compare database versions ([ADR-010](ADR-010-electron-desktop-app.md)).
4. **Fetch logos only when they change.** Every logo or text change raises `app.event.brand_rev`. `get_state`, `get_results` and `jury_get` carry the text lines and `brand_rev`. A page calls `get_branding` once, and again only when `brand_rev` differs from the one it holds (`app/src/lib/api.js`). Logo files never ride on the 1 to 2.5 s phone poll ([ADR-002](ADR-002-adaptive-http-polling-over-realtime-websockets.md)).
5. **Logos travel with the backup.** `admin_export` includes logos when `_sounds = true` and counts them in `sounds_sig`; `app.import_state` keeps the local `brand_rev` until the logos arrive, so no page caches a stale logo set.
6. **Archives remember the round.** Each archive snapshot stores `round_label`, and `admin_list_archives` returns it as `round`.

## Alternatives Considered

### Supabase Storage for logo files
- Pros: Built for files, with a CDN in front.
- Cons: Exists only on Supabase. The laptop server and the backup laptop have no Storage, so a takeover would lose the logos. It also adds a bucket, policies and a second API to learn.
- Rejected: Branding would differ between online and laptop mode.

### Static files in the code (the old way)
- Pros: Simple, cached by the CDN, nothing to store.
- Cons: Every change needs a programmer, a build and a deploy. The student team could not run an event alone.
- Rejected: Defeats the aim of reusable branding.

### Send the logos inside every `get_state` poll
- Pros: One call, no revision counter.
- Cons: Up to 16 images of about 1 MB each on every 1 s poll from 500 phones.
- Rejected: The `brand_rev` check costs one integer per poll.

## Consequences
- **No code change for a new event.** The host renames the round, edits the lines and swaps logos in the browser. A live preview beside the form shows the result before saving.
- **Same look in every mode.** Online, on the laptop and on the backup laptop, the branding comes from the same tables.
- **Larger exports.** `admin_export` with sounds now also carries logo images, so a backup copy is bigger. Regular 5 s polls stay light because they leave out sounds and logos.
- **Schema version 2.** `get_version()` returns `{"schema": 2}`. The online database must be updated (push to `master`) before an app that needs it will pass the Health check.
- **Public surface grows.** There are now 9 `app.*` tables and 31 `public.*` RPCs, up from 8 and 25 ([ADR-001](ADR-001-dual-mode-postgres-rpc-architecture.md)).
