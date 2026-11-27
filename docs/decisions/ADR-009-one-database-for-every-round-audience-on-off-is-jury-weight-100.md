# ADR-009: One Database for Every Round, Audience On/Off as Jury Weight 100

## Status
Accepted

## Date
2026-11-26

## Context
[ADR-007](ADR-007-configurable-jury-weight-and-round-2-jury-only-default.md) gave Round 2 its own Supabase project (`phic2026-round2`), its own Netlify site fed by hand from a `pitch-poll-round2-site` folder, and a `2nd-round` branch. That worked for one event. For a student team running many events it is a trap: each round needs a new project, new keys, a manual deploy and a schema paste, and the two copies drift apart.

Two questions also stayed open. How does a host turn audience voting on or off without a second setting? And what does the final score do for a team that no phone voted for?

## Decision
1. **One database for every round.** The Round 1 project (`xoxvpdpyxnlggovknqqs`) and `phic2026-vote.netlify.app` become permanent. Rounds are separated by **Start new event**, which archives the old session first. At the go-live merge `app/public/config.js` must point at the Round 1 project; `next` still carries the Round 2 project from the old branch.
2. **Audience On/Off is `jury_weight`.** Off is `jury_weight = 100`. On is any value below 100; switching on from the host page starts at 75. No new flag, no new rule. With Off, `cast_vote` raises `'this round is scored by the jury only'` and the pages hide the QR and audience figures, exactly as ADR-007 built. `tests/db.test.mjs` proves Off, On and switching between them.
3. **Rule A for teams without audience votes** (owner decision, 2026-11-26). Final score = jury% x weight + audience x (100 - weight). Audience is the average phone score (0 to 10) x 10. Jury is each judge's total as a percentage of the maximum, averaged over the judges who scored that team. A team with no audience votes scores 0 for the audience part. Only the database computes the final figure (`app.team_stats`); every page shows that number.
4. **What stays from ADR-007:** `jury_weight` is runtime-configurable (0 to 100), a fresh database defaults to 100, and the `jury_only_r2` guard keeps `schema.sql` safe to re-run without resetting a host's chosen weight.
5. **What is retired from ADR-007:** the separate Round 2 Supabase project, the manual drag-and-drop site and the `2nd-round` branch. The exact old site source is kept as git tag `round-2-site`. The round name is now `round_label` in the database ([ADR-008](ADR-008-host-editable-branding-stored-in-the-database.md)), not a constant in code. Round 2-specific setup (jury-only default per round) is now a host setting, not a deployment.
6. **Ownership moves, the data does not.** Supabase and Netlify move to accounts made with the college's official email by project transfer, so the address and keys stay the same. GitHub stays with the developer, who stays a member for support (`docs/desktop-app.md`).

## Alternatives Considered

### One Supabase project per round (the Round 2 way)
- Pros: Hard separation between rounds, nothing to archive.
- Cons: A new project, keys, `config.js` and manual deploy each time. Free-plan project limits. Easy to forget a schema paste.
- Rejected: Too much set-up for a student team. Archives already separate rounds safely.

### A separate "audience enabled" flag
- Pros: Reads clearly in code.
- Cons: A second setting that can disagree with `jury_weight` (flag on, weight 100). Every page and `cast_vote` would need new rules and new tests.
- Rejected: `jury_weight = 100` already means no audience; reuse it.

### Rescale the final score for teams with no audience votes
- Pros: A team is not penalised because no phone voted for it.
- Cons: Two teams could be scored on different formulas in one table, which is hard to explain to a room.
- Rejected: The owner chose rule A. One formula, tested, easy to state.

## Consequences
- **Future rounds are a host task.** Start new event, set teams, set the weight, set the branding. No new project, no new deploy.
- **Rule A has a cost.** With audience On, a team nobody voted for loses its audience share. Hosts should open voting for every team, or turn the audience Off.
- **One database holds many events.** Judges and their card tokens survive Start new event, and old sessions sit in `app.archive`, which is immutable.
- **Test notes in ADR-007 still apply** to Python and mirror tests that assume `jury_weight < 100` (see `TODOS.md`).
- **Go-live check.** The merge of `next` into `master` ([ADR-012](ADR-012-two-branches-master-live-next-development.md)) must carry the right `config.js`.
