# ADR-003: In-Memory PGlite Snapshots and WAL Journal

## Status
Accepted

## Date
2026-10-14 (`31a2994`; replaces filesystem-backed PGlite `0.3.7` from 2026-10-13 in `8e98643` and `f3c446c`)

## Context
In local laptop mode (`local/server.mjs`), Pitch Poll runs embedded PostgreSQL (`@electric-sql/pglite`) inside Node.js without requiring operators to install or manage a native PostgreSQL service on Windows.

Two production-blocking failures occurred on 2026-10-13 with PGlite `0.3.7` writing directly to a filesystem `dataDir`:
1. **Crash corruption:** Killing the laptop process mid-burst during voting left the live `local-data/current` database directory unreadable on restart.
2. **WASM memory leak:** PGlite `0.3.7` leaked WebAssembly memory on every query, crashing with `memory access out of bounds` after roughly 12 minutes under 432-phone load.

Event-day requirements demand zero lost confirmed votes/scores on sudden power loss or `Ctrl+C` termination, plus human-readable backups outside the repo directory so upgrading or deleting the app folder never erases past event records.

## Decision
Upgrade to `@electric-sql/pglite` `0.5.8` running purely in memory (`new PGlite()`), serialized through a single promise queue (`serial()`), with three layered persistence mechanisms (`local/server.mjs:53-271`):

1. **Single-connection serialization (`serial()` at `local/server.mjs:101`):**
   - PGlite exposes one single-threaded WASM connection. Every RPC and database query queues onto `serial()`, ensuring sequential execution under `set role anon` / `reset role`.
2. **Synchronous write-ahead vote/jury journal (`local/server.mjs:134-162`):**
   - Every accepted `cast_vote` (`'ok'`) and `jury_submit` (`'ok'`) appends a JSON line (`{ ts, at, k, ... }`) to `local-data/snapshots/journal.jsonl` and calls `fsyncSync(journalFd)` **before** returning `'ok'` to the HTTP client.
   - On startup, `replayJournal(snapshotTs(loadedSnapshot))` replays all journal entries with `e.ts >= sinceTs` idempotently (`ON CONFLICT DO NOTHING`), ignoring truncated tail lines.
3. **Debounced atomic full-database snapshots (`local/server.mjs:165-186`):**
   - Any mutating RPC (functions not in `READS`) calls `changed()`, scheduling `saveSnapshot()` ~1 second after mutations settle (and at most once per second under sustained load).
   - `saveSnapshot()` calls `db.dumpDataDir('none')` inside `serial()` (~50 ms pause), compresses the tarball with `gzip` off the serial queue, writes to `snap-<ts>.tar.gz.tmp`, calls `fsyncSync`, atomically renames to `snap-<ts>.tar.gz`, and prunes older snapshots to retain the newest 5 (with automatic fallback to older snapshots if the newest fails to load).
4. **External 30 s archive exports (`local/server.mjs:75-96, 224-264`):**
   - Every 30 seconds (when data exists), `autosave()` writes `snapshot.json`, `standings.csv`, `audience-votes.csv`, `jury-scores.csv`, and `host-log.csv` to `~/Documents/Pitch Poll Archive/<stamp> session/`.
   - On `--fresh` start when prior data exists, `local/server.mjs` exports the old session, copies the snapshot as `database.tar.gz` (for `--resume` recovery), calls `app.new_session(...)`, and truncates `journal.jsonl`.
   - Legacy `local-data/current` directories from pre-2026-10-13 runs are automatically migrated once to snapshot format (`local/server.mjs:204-216`).

## Alternatives Considered

### PGlite direct filesystem `dataDir`
- Pros: Built-in persistence without custom snapshot code.
- Cons: Observed corruption when killed mid-burst on 2026-10-13; no atomic rollback if a crash lands mid-write.
- Rejected: Unsafe under sudden termination during live voting.

### Native PostgreSQL installer or Docker container on the event laptop
- Pros: Production-grade WAL and multi-connection concurrency.
- Cons: Non-technical event operators run Pitch Poll via `.bat` double-click on arbitrary Windows laptops where Docker or local Postgres installs frequently fail on ports, permissions, or services.
- Rejected: Breaks zero-setup one-click portability.

### SQLite (`better-sqlite3`) for local mode
- Pros: Fast, battle-tested single-file WAL persistence.
- Cons: Does not execute PostgreSQL PL/pgSQL, `jsonb_agg`, `SECURITY DEFINER`, triggers, or `supabase/schema.sql`, requiring a full second backend implementation.
- Rejected: Violates SQL parity with Supabase ([ADR-001](ADR-001-dual-mode-postgres-rpc-architecture.md)).

## Consequences
- **Crash safety verified:** `tests/archive_test.py` kills the local server mid-burst with `CTRL_BREAK_EVENT` and verifies zero confirmed votes are lost after `--resume`.
- **Predictable memory and latency:** PGlite `0.5.8` stays bounded in RAM across sustained 500-phone loads, with snapshot pauses limited to ~50 ms inside `serial()`.
- **Trade-offs:** The entire event database must fit in Node/WASM memory (trivial for hundreds of votes and dozens of teams, unsuitable for multi-gigabyte datasets), and `--memory` test mode disables all disk writes (`snapshots`, `journal.jsonl`, and external archives).
