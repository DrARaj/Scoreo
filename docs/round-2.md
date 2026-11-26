# Round 2: jury-only scoring

## Where round 2 lives

- **Supabase project:** `phic2026-round2` (`https://amuumfbvjrjoptonmgja.supabase.co`), separate from Round 1's database (`xoxvpdpyxnlggovknqqs.supabase.co`).
- **Round 1 (`master`):** stays on branch `master` with its own database and auto-deploys to `https://phic2026-vote.netlify.app`.
- **Round 2 website (`2nd-round`):** deployed to the **separate Round 2 Netlify site**. `pitch-poll-round2-site` is an operator staging folder outside git: run `npm run build` on `2nd-round` (which bundles `app/public/config.js` pointing to `phic2026-round2`), copy `dist/` into your `pitch-poll-round2-site` folder (or drag `dist/` directly), and upload it on that site's **Deploys** page.
- **Schema updates:** the GitHub schema Action (`.github/workflows/supabase-schema.yml`) runs only for `master`. Paste `supabase/schema.sql` into `phic2026-round2`'s Supabase **SQL Editor** manually.

Round 2 of the Public Health Innovation Challenge is scored by the jury only: jury weight 100%, no audience voting.
If `phic2026-round2` was cloned from Round 1, the same five judges and their card tokens are already present; if starting from a fresh database, add the five judges once in **Host → Jury** (once added, judges and their cards survive **Start new event**).

When `jury_weight` is `100`, the app hides everything audience-related: no QR on the big screen, no audience counts or
decoy bar, no audience rows or columns in the reveal, leaderboard, results page, and Excel record (3 sheets instead of 4), and the phone voting
page shows `"This round is scored by the jury only"`. The database (`public.cast_vote`) also refuses audience votes. Setting **Jury weight in final score (%)** below `100` brings audience voting back.

## Teams, in order

1. Ctrl+Alt+Care
2. Origo
3. Sanjeevani
4. Sehsatva
5. Accesstag
6. Silver connect

## Host checklist (before the event)

1. Deploy this branch: paste `supabase/schema.sql` into `phic2026-round2`'s **SQL Editor** (sets `jury_weight = 100` once via `jury_only_r2`), run `npm run build`, and drag `dist/` onto the separate Round 2 Netlify site's **Deploys** page.
2. Host page → **New event and archives** → type `RESET` → **Start new event** (archives any prior session and clears votes and scores).
3. **Teams**: delete any old teams, then add the six teams above in that order.
4. **Jury**: confirm the five judges are listed (add them if `phic2026-round2` is a fresh database); reprint cards only if needed (tokens are unchanged across **Start new event**).
5. **Event, branding and scoring**: confirm **Jury weight in final score (%)** shows `100`.
6. Open `/screen.html`: the welcome screen should show no QR; optionally open one team's voting to verify `"Jury scoring in progress"` and `"judges scored"` (if you do, click **Close voting now** and run **Start new event** with `RESET` afterward so no test state remains).

## SQL alternative (Supabase SQL editor)

**Run only after "Start new event" (assumes `screen = 'idle'` and `winners_shown = false`); not run automatically.** It replaces all teams (`where true` satisfies `pg_safeupdate`), so it fails if any team still has scores. It does not write to the host log.

```sql
update app.event set current_team = null, jury_weight = 100 where id = 1;
delete from app.teams where true;
insert into app.teams (name, position) values
  ('Ctrl+Alt+Care', 1),
  ('Origo', 2),
  ('Sanjeevani', 3),
  ('Sehsatva', 4),
  ('Accesstag', 5),
  ('Silver connect', 6);
```

## See also

- [online-setup.md](online-setup.md) — Supabase & Netlify setup and `app/public/config.js`
- [event-day.md](event-day.md) — Event-day checklist, backup takeover, and Zoom
- [reference.md](reference.md) — Pages, launchers, sound moments, and tests
- [ADR-007](decisions/ADR-007-configurable-jury-weight-and-round-2-jury-only-default.md) — Rationale for `jury_weight = 100` default and configurable weighting
