# ADR-011: Developer Reports and Archive Copies to an Insert-Only Drop Box

## Status
Accepted

## Date
2026-11-26

## Context
The developer gives the desktop app ([ADR-010](ADR-010-electron-desktop-app.md)) to the college for free and stays on as support. Without any feedback, a crash or a failed takeover on event day would be invisible. Copies of event archives also help to reproduce a scoring problem.

Those archives hold personal data: judges' names, the host log with times, and the votes. Under India's Digital Personal Data Protection Act 2023 the college and the developer must not collect that quietly.

## Decision
The app sends two kinds of item to a Supabase database in the **developer's own account** (`desktop/devbox.sql`, `desktop/lib/devbox.cjs`, `desktop/lib/outbox.cjs`):

1. **Usage reports:** app version, start and stop, online or offline event, health-check results, takeovers, crashes and error messages, and a random install id per laptop. No votes, no names.
2. **A copy of each event archive:** standings, every vote and score, judges' names and the host log. Phones are anonymous codes. Each archive is sent once.

Rules for the drop box:
- **Insert-only.** `devbox.sql` creates `pp_reports` and `pp_archives`, grants the publishable (`anon`) key `insert` only, and adds insert policies. The key cannot read, change or delete a row, so a key pulled out of the app exposes nothing.
- **Disclosed on every screen.** The start screen says what is sent. `docs/desktop-app.md` repeats it.
- **An off switch.** Setup, Reports to the developer, stops all sending (`settings.sendToDeveloper`). Nothing leaves while it is off.
- **Offline-safe.** Items wait in an outbox on the laptop (at most 1000) and go when the internet returns.
- **Empty until set up.** `desktop/dev-dropbox.json` ships empty; the developer fills in the project URL and key, rebuilds, and hands out the new version.

## Alternatives Considered

### No reports at all
- Pros: Nothing to disclose or secure.
- Cons: The developer cannot see crashes or takeovers, and cannot reproduce a scoring complaint.
- Rejected: Support would depend on someone remembering to email a log.

### A third-party telemetry or crash service
- Pros: Ready-made dashboards.
- Cons: Another account and policy, and personal data goes to a company that neither the college nor the developer controls.
- Rejected: A small table in an account the developer already owns is simpler and easier to explain.

### A drop box the app can read and write
- Pros: The app could show past reports.
- Cons: A key taken from the app (an exe is easy to unpack) would let anyone read every archive.
- Rejected: Insert-only limits the damage to junk rows.

### Send without telling users
- Pros: No friction.
- Cons: Judges' names are personal data. Silent collection is not acceptable under the DPDP Act 2023.
- Rejected: Disclosure and an off switch are required.

## Consequences
- **Junk rows are possible.** Anyone with the key can add rows; they cannot damage real ones. Treat the data as untrusted.
- **The developer holds personal data.** Judges' names and event logs sit in the developer's Supabase project. Keep that account secure and delete data on request.
- **The college can opt out** at any time with the off switch, and the developer loses visibility for that laptop.
- **Setup is a one-time developer task** (create the project, run `devbox.sql`, fill in `dev-dropbox.json`, rebuild).
