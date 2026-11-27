# Round 2: 14 December 2026, jury only

Round 2 of the Public Health Innovation Challenge is scored by the jury only: audience voting Off, jury weight 100%.
It runs on the new version of Pitch Poll, in the permanent database, if the `next` branch is merged into `master` by
1 December. This page is the plan and the go-live checklist. For the general routine that every later event follows, see
[How to run a new event, round or year](howto-run-a-new-event.md).

## Where Round 2 lives now

There is one database and one website for every round. Rounds are kept apart by **Start new event**, which archives the old session.

- **Database:** the Round 1 Supabase project (`https://xoxvpdpyxnlggovknqqs.supabase.co`). It is permanent.
- **Website:** `https://phic2026-vote.netlify.app`. It is permanent.
- **Code:** two branches only. `master` is the live site; `next` holds the new work (branding, logos, audience On/Off, the desktop app). Pushing `next` deploys nothing.

### Round 1 vs Round 2 deploys

| | `master` (auto-deploy) | Old Round 2 site (manual deploy) |
|---|---|---|
| Website | Netlify builds `master` and publishes `phic2026-vote.netlify.app` by itself on every push | The separate Netlify site, updated by hand: build, then drag `dist/` (or the `pitch-poll-round2-site` folder) onto its **Deploys** page |
| Database | The GitHub Action `.github/workflows/supabase-schema.yml` re-runs `supabase/schema.sql` on `xoxvpdpyxnlggovknqqs` when the file changes | The separate project `phic2026-round2` (`https://amuumfbvjrjoptonmgja.supabase.co`); `schema.sql` was pasted into its SQL Editor by hand |
| Status | Permanent. Used for Round 2 and every later event | Retired after go-live |

`pitch-poll-round2-site` was an operator staging folder outside git. Its exact source is kept in the git tag `round-2-site`
(`git checkout round-2-site` shows it). Nobody needs to deploy to the old site again.

## Go-live checklist (merge by 1 December)

The developer does steps 1 and 2. A student can do the rest.

1. **Merge `next` into `master`.** At the merge, `app/public/config.js` must point at the permanent project
   (`https://xoxvpdpyxnlggovknqqs.supabase.co`). The `next` branch still carries the old Round 2 project
   (`https://amuumfbvjrjoptonmgja.supabase.co`), so check this file before merging. Merging deploys the site and re-runs
   `schema.sql`, so do it well before the event and never during one.
2. **Check the schema Action** (GitHub → Actions → Supabase schema) finished green. The upgrade keeps all data and the host password. It adds the branding columns and the `app.logos` table (seeded once with the four logos), and moves an older database to jury weight 100 once.
3. **Run the desktop Health check** (see [desktop-app.md](desktop-app.md)). The app and the online database must report the same version.
4. **Start new event.** Host page → **New event and archives** → type `RESET` → **Start new event**. This archives the Round 1 session and clears votes and scores. Teams, judges, criteria and branding stay.
5. **Round 2 teams.** Delete the old teams, then add the six teams below in that order.
6. **Audience voting Off.** Host page → **Event, branding and scoring** → **Scoring** → **Audience voting** → **Off: jury only** → **Save event settings**. Set **Round / stage** to `Round 2` while you are there.
7. **Print the jury cards.** **Jury** → **Print jury cards**. The five judges and their card links survive **Start new event**; print again only if a judge is new.
8. **Rehearse** with the big screen and one judge's link. Then run **Start new event** again so no rehearsal data remains.

When audience voting is Off, `jury_weight` is `100`. The app hides everything audience-related: no QR on the big screen, no audience
figures, no audience columns in the reveal, leaderboard, results page and Excel record (3 sheets instead of 4), and phones
see "This round is scored by the jury only". The database (`public.cast_vote`) also refuses audience votes. For a round with
audience voting later, switch it On (it starts at 75, which you can change).

## Teams, in order

1. Ctrl+Alt+Care
2. Origo
3. Sanjeevani
4. Sehsatva
5. Accesstag
6. Silver connect

## SQL alternative (Supabase SQL editor)

Use this only if the host page is not available. **Run it only after "Start new event" (assumes `screen = 'idle'` and
`winners_shown = false`).** It replaces all teams (`where true` satisfies `pg_safeupdate`), so it fails if any team still has
scores. It does not write to the host log.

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

## If `next` is not merged by 1 December

Round 2 can still run on the old setup: the `phic2026-round2` project and the separate Round 2 Netlify site, updated by a
manual drag-and-drop of the built site. The site's source is the tag `round-2-site` (the `2nd-round` branch no longer exists).
Ask the developer to do this; it is the fallback, not the plan.

## See also

- [howto-run-a-new-event.md](howto-run-a-new-event.md): The runbook for any event, round or year
- [online-setup.md](online-setup.md): Supabase and Netlify setup, schema, and handover
- [event-day.md](event-day.md): Event-day checklist, backup takeover, and Zoom
- [desktop-app.md](desktop-app.md): The desktop app and the handover to the college
- [reference.md](reference.md): Pages, launchers, sound moments, and tests
- [ADR-007](decisions/ADR-007-configurable-jury-weight-and-round-2-jury-only-default.md): Why `jury_weight = 100` is the default and the weight is configurable
