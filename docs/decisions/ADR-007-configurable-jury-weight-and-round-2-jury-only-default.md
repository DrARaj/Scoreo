# ADR-007: Configurable Jury Weight and Round 2 Jury-Only Default

## Status
Superseded by ADR-009 (the Round 2-specific parts: the separate Supabase project and the jury-only default as a per-round setup)

## Date
2026-11-25 (`9e8b6bf`, `baa36b3`; evolved from initial `70` in `8e98643` -> `75` in `5d12975` on 2026-10-16 -> `100` in `9e8b6bf`)

## Context
Round 1 (`master` branch) blended jury and audience scores (`jury_weight = 75`, 25% audience), using `localStorage.pp_device` + cookies for one-vote-per-browser enforcement. Because browser-stored IDs can be reset via incognito tabs or secondary devices, Round 2 of PHIC/ACIES 2026 was designated **jury-only (`100%` jury)** and provisioned on its own Supabase project (`phic2026-round2`, `amuumfbvjrjoptonmgja.supabase.co`) and separate manual Netlify site (`pitch-poll-round2-site`).

Requirements for Round 2 without breaking future mixed events:
- Fresh Round 2 databases and upgraded Round 1 databases must default to `jury_weight = 100`.
- Re-running `supabase/schema.sql` must **never** overwrite `jury_weight` back to `100` if a Host intentionally lowers `jury_weight` for a mixed round.
- Both database API and UI must consistently disable audience voting when `jury_weight = 100` (hiding QR codes, audience counts, decoy bar, and Excel ballots sheet).
- Round 2 branding removes the `ACIES 2026` lockup from the credit rail (`CREDITS` / `record.js`) while keeping `alpha.svg` as the page favicon.

## Decision
Keep `jury_weight` (`0..100`) runtime-configurable in `app.event` (`admin_set_event`), change its default to `100`, and guard both DB upgrades and UI surfaces (`supabase/schema.sql:22,134-137,328`, `9e8b6bf`, `baa36b3`):

1. **Idempotent one-time schema migration (`supabase/schema.sql:22,134-137`):**
   - Default `app.event.jury_weight` to `100` for new databases.
   - Add `app.event.jury_only_r2 boolean default false` and run `update app.event set jury_weight = 100, jury_only_r2 = true where id = 1 and jury_only_r2 is not true;` once so existing databases migrate to `100` without clobbering future Host overrides.
2. **Database and UI enforcement at `jury_weight = 100`:**
   - `public.cast_vote` (`supabase/schema.sql:328`) checks `(select jury_weight from event) = 100` and raises `'this round is scored by the jury only'`.
   - `Audience.jsx:31` shows a polite "This round is scored by the jury only" view instead of a slider.
   - `Screen.jsx:35` (`juryOnly = ev?.jury_weight === 100`) hides `.s-qr`, `.mini-qr`, the decoy bar, and audience vote counts; `Host.jsx`, `Results.jsx`, and `record.js` omit audience vote columns and the `Audience ballots` Excel sheet (producing a 3-sheet workbook instead of 4).
3. **Round 2 branding and deployment split (`ui.jsx`, `record.js`, `app/public/config.js`):**
   - `ROUND = 'Round 2'` in `app/src/ui.jsx:99`, 4 partner logos in one row (`iiph.png`, `phgtbi.png`, `sghi.svg`, `nsphi.png`).
   - `2nd-round` branch commits `app/public/config.js` pointing to `phic2026-round2` (`amuumfbvjrjoptonmgja.supabase.co`), deployed manually via `npm run build` -> Netlify drag-and-drop (`pitch-poll-round2-site`), while `master` retains Round 1 (`phic2026-vote.netlify.app` / `xoxvpdpyxnlggovknqqs.supabase.co` + GitHub Actions).

## Alternatives Considered

### Delete audience voting code and `audience_votes` table on `2nd-round`
- Pros: Smaller codebase on `2nd-round`.
- Cons: Makes `2nd-round` irreconcilable with future mixed jury+audience rounds, breaks `app.archive` / `app.snapshot()` schema compatibility, and breaks `tests/db.test.mjs` mixed-score tests.
- Rejected: Keeping `jury_weight` configurable costs only a few conditional checks while preserving full reusability.

### Keep `jury_weight = 75` in `schema.sql` and toggle `100` manually in Host UI
- Pros: Zero SQL changes needed; existing audience integration tests stay green out of the box.
- Cons: Running `Start Pitch Poll.bat` on a fresh laptop or provisioning `phic2026-round2` would silently start in 75/25 audience mode unless the operator remembers to change Host settings first.
- Rejected: Unsafe default for a jury-only round.

### Unconditional `update app.event set jury_weight = 100` in `schema.sql`
- Pros: Simpler than adding `jury_only_r2`.
- Cons: Every re-run of `schema.sql` would silently revert a mixed-mode event back to `100%` jury.
- Rejected: Violates `schema.sql`'s non-destructive re-run guarantee.

## Consequences
- **Zero-config Round 2 safety:** Fresh local sessions and `phic2026-round2` boot directly into jury-only mode while letting a Host switch back to mixed scoring (`jury_weight < 100`) in one click without rebuilding.
- **Integration test prerequisite:** Existing browser/load/mirror tests (`tests/mirror_test.mjs`, `tests/load.mjs`, `tests/e2e.py`, `tests/full_mock.py`, `tests/archive_test.py`, `tests/stress_event.py`, `tests/demo_show.py`, `tests/sound_test.py`) assume `jury_weight < 100` and fail on `cast_vote` or `.s-qr` unless `jury_weight` is lowered first (whereas `tests/db.test.mjs:34-39` explicitly lowers weight to `75` and tests `100` separately). See `TODOS.md` for tracking test updates.
- **Two-branch operations:** `master` (Round 1 CI auto-deploy) and `2nd-round` (Round 2 manual deploy) target separate Supabase projects via `app/public/config.js`; do not merge `2nd-round` blindly into `master` without reconciling `config.js` and `ROUND`.
