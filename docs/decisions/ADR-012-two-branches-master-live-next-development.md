# ADR-012: Two Branches, master Is Live and next Is Development

## Status
Accepted

## Date
2026-11-26

## Context
Merging into `master` deploys. Netlify rebuilds `phic2026-vote.netlify.app` from it, and `.github/workflows/supabase-schema.yml` re-runs `supabase/schema.sql` on the Round 1 Supabase project (`xoxvpdpyxnlggovknqqs`). So a merge is not just a code change. It changes the live site and the live database.

The repository had grown extra branches: `2nd-round` for Round 2 ([ADR-007](ADR-007-configurable-jury-weight-and-round-2-jury-only-default.md)), a local `reusable-branding` branch, and now the desktop app and the new branding work. A student who picks the wrong branch could deploy half-finished work in front of an audience.

## Decision
Keep exactly two branches:

- **`master` is live.** Only reviewed, tested work is merged, and only when the owner says so.
- **`next` is development.** All new work lands here, including reusable branding ([ADR-008](ADR-008-host-editable-branding-stored-in-the-database.md)), the desktop app ([ADR-010](ADR-010-electron-desktop-app.md)) and the documentation pass. Pushing `next` deploys nothing.

Go-live is one merge of `next` into `master`, planned before 1 December 2026 for Round 2 on 14 December 2026. At that merge `app/public/config.js` must point at the Round 1 project, the permanent database ([ADR-009](ADR-009-one-database-for-every-round-audience-on-off-is-jury-weight-100.md)). `next` still carries the Round 2 project from the old branch, so this edit is a checklist item, not an accident to find later. After the merge, delete `next` and make a new one for the next piece of work. The old Round 2 site source stays as git tag `round-2-site`.

## Alternatives Considered

### Keep `2nd-round` as a long-lived release branch
- Pros: Matches how Round 2 was run.
- Cons: Two live configurations to keep in step, a `config.js` that differs per branch, and a manual deploy.
- Rejected: One database for every round removes the reason for it ([ADR-009](ADR-009-one-database-for-every-round-audience-on-off-is-jury-weight-100.md)).

### Feature branches merged straight to master
- Pros: Small, familiar changes.
- Cons: Every merge deploys. Half-finished features, or a schema change without its page code, could go live mid-event.
- Rejected: No safe place to collect work until it is ready.

### A staging site and database for `next`
- Pros: Real tests on real hosting.
- Cons: A second Supabase project and Netlify site to own, secure and keep in sync, which is the burden ADR-009 removes.
- Rejected: The test suites (`npm test`, `cd desktop && npm test`, `npm run e2e`) and the laptop server cover most of it.

## Consequences
- **Safe by default.** Pushing `next` cannot change the live site.
- **The merge is the release.** Run all test suites, check `config.js` and the schema version, and merge only on the owner's word.
- **Docs follow the branch.** Text that talks about `2nd-round` describes history; new work should refer to `master` and `next`.
