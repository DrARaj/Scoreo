# Architecture Decision Records

This directory records the major architectural choices behind Pitch Poll so future maintainers and AI agents understand why the system works the way it does, what alternatives were rejected, and what constraints apply.

## Index

| ID | Title | Status | Date | Summary |
|---|---|---|---|---|
| [ADR-001](ADR-001-dual-mode-postgres-rpc-architecture.md) | Dual-Mode Postgres RPC Architecture | Accepted | 2026-10-13 | Lock 8 private `app.*` tables behind RLS and expose 25 `public.*` `SECURITY DEFINER` RPCs over `POST /rest/v1/rpc/*` so Netlify+Supabase and local PGlite share one build. |
| [ADR-002](ADR-002-adaptive-http-polling-over-realtime-websockets.md) | Adaptive HTTP Polling over Realtime WebSockets | Accepted | 2026-10-13 | Use stateless jittered `usePoll` HTTP polling with `visibilitychange` pausing and RTT clock sync instead of WebSockets to bypass Supabase's 200-connection limit and unstable venue Wi-Fi. |
| [ADR-003](ADR-003-in-memory-pglite-snapshots-and-wal-journal.md) | In-Memory PGlite Snapshots and WAL Journal | Accepted | 2026-10-14 | Run PGlite `0.5.8` in memory behind a serialized `serial()` queue with 1 s debounced atomic `.tar.gz` snapshots, an `fsync`ed `journal.jsonl` WAL, and 30 s archive exports. |
| [ADR-004](ADR-004-cloudflare-quick-tunnel-http2-and-429-self-healing.md) | Cloudflare Quick Tunnel HTTP/2 and 429 Self-Healing | Accepted | 2026-10-14 | Pin `cloudflared` `2026.9.3` with `--protocol http2` and 30 s health replacement, plus `heal.js` reload recovery and `api.js` 429 retries for 200-in-flight tunnel bursts. |
| [ADR-005](ADR-005-active-passive-laptop-mirror-with-atomic-takeover.md) | Active-Passive Laptop Mirror with Atomic Takeover | Accepted | 2026-10-18 | Poll online `admin_export` every 5 s into local `app.import_state`, then atomically flip `mirroring = false` inside `serial()` on the first local write so failover never overwrites live state. |
| [ADR-006](ADR-006-split-bundle-webgl-projector-and-decoy-voting-bar.md) | Split-Bundle WebGL Projector and Decoy Voting Bar | Accepted | 2026-10-13 | Isolate 6 Vite HTML entrypoints (`ShaderBg.jsx` on projector only, `exceljs` dynamic import on host only) and animate an Ornstein-Uhlenbeck decoy bar (`walk.js`) while `avg_score` stays hidden. |
| [ADR-007](ADR-007-configurable-jury-weight-and-round-2-jury-only-default.md) | Configurable Jury Weight and Round 2 Jury-Only Default | Superseded by ADR-009 | 2026-11-25 | Default `jury_weight` to `100` via an idempotent `jury_only_r2` guard, enforce jury-only scoring in SQL and UI, and point `2nd-round` to `phic2026-round2` while keeping mixed scoring configurable. |
| [ADR-008](ADR-008-host-editable-branding-stored-in-the-database.md) | Host-Editable Branding Stored in the Database | Accepted | 2026-11-26 | Keep round, welcome, theme and footer lines as `app.event` columns and logos in the `app.logos` table; pages fetch logos with `get_branding` only when `brand_rev` changes. |
| [ADR-009](ADR-009-one-database-for-every-round-audience-on-off-is-jury-weight-100.md) | One Database for Every Round, Audience On/Off as Jury Weight 100 | Accepted | 2026-11-26 | One permanent database and site for all rounds, separated by Start new event; audience Off is `jury_weight = 100`; a team with no audience votes scores 0 for the audience part (rule A). Supersedes the Round 2-specific parts of ADR-007. |
| [ADR-010](ADR-010-electron-desktop-app.md) | The Electron Desktop App | Accepted | 2026-11-26 | One Windows program (Electron) runs Host, Big Screen and the laptop backup, with `local/server.mjs` in a utility process; Tauri, Perry and a Rust rewrite rejected. |
| [ADR-011](ADR-011-developer-reports-to-insert-only-drop-box.md) | Developer Reports to an Insert-Only Drop Box | Accepted | 2026-11-26 | The app sends usage reports and archive copies to a developer database whose key can only add rows, disclosed on every screen with an off switch. |
| [ADR-012](ADR-012-two-branches-master-live-next-development.md) | Two Branches: master Is Live, next Is Development | Accepted | 2026-11-26 | Only `master` (deploys on merge) and `next` (deploys nothing); go-live is one merge with the right `config.js`. |

## Lifecycle and Conventions

- **Statuses:** `Proposed -> Accepted -> (Superseded by ADR-XXX | Deprecated)`.
- **Immutability:** Never delete an accepted ADR. When a decision changes, create a new ADR that documents the new context and marks the older record as `Superseded by ADR-XXX`.
- **Creating a new ADR:** Use sequential numbering (`ADR-013-<kebab-title>.md`), include `Status`, `Date`, `Context`, `Decision`, `Alternatives Considered` (with Pros, Cons, and Rejected rationale), and `Consequences`, and add the new row to this index.

## Related Documentation

- [System Architecture (`ARCHITECTURE.md`)](../../ARCHITECTURE.md)
- [Contributing Guide (`CONTRIBUTING.md`)](../../CONTRIBUTING.md)
- [System Explanation (`docs/how-it-works.md`)](../how-it-works.md)
- [API Reference (`docs/reference-api.md`)](../reference-api.md)
- [Project Landing Page (`README.md`)](../../README.md)
