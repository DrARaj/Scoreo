# Round 2: jury-only scoring

## Where round 2 lives

- Supabase project `phic2026-round2` (https://amuumfbvjrjoptonmgja.supabase.co), separate from round 1's database.
- Round 1 stays on branch `master` with its own database, at phic2026-vote.netlify.app.
- The round-2 website is a separate Netlify site. Update it by dragging the `pitch-poll-round2-site` folder onto that site's Deploys page.
- The GitHub schema Action runs only for `master`. Schema changes for round 2 are pasted into the round-2 project's SQL Editor by hand.

Round 2 of the Public Health Innovation Challenge is scored by the jury only: jury weight 100%, no audience voting.
The same five judges as round 1 (judges and their cards survive "Start new event").

When the jury weight is 100 the app hides everything audience-related: no QR on the big screen, no audience counts or
decoy bar, no audience rows or columns in the reveal, leaderboard, results page and Excel record, and the phone voting
page only says this round is jury-scored. The database also refuses audience votes. Setting the weight below 100
brings the audience back.

## Teams, in order

1. Ctrl+Alt+Care
2. Origo
3. Sanjeevani
4. Sehsatva
5. Accesstag
6. Silver connect

## Host checklist (before the event)

1. Deploy this branch (the schema moves an existing database to jury weight 100, once).
2. Host page, "New event and archives" → **Start new event**. This archives round 1 and clears votes and scores.
3. "Teams": delete the round-1 teams, then add the six teams above in that order.
4. "Jury": confirm the five judges are listed; reprint cards only if needed (they are unchanged).
5. "Event, branding and scoring": confirm **Jury weight in final score** shows 100.
6. Open the big screen: the welcome page should show no QR; open a team's voting and check it shows the timer and
   "judges scored" only.

## SQL alternative (Supabase SQL editor)

**Run only after "Start new event"; not run automatically.** It replaces all teams, so it fails if any team already
has scores. It does not write to the host log.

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
