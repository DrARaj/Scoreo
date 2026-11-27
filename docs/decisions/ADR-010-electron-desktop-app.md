# ADR-010: The Electron Desktop App

## Status
Accepted

## Date
2026-11-26

## Context
Running an event on the laptop meant double-clicking `.bat` launchers, a black Node.js window, a browser for the host page, and Edge in kiosk mode for the projector. A student who never saw the code had to know which launcher to use, when to start the backup laptop, and what to do when the internet failed. Node.js also had to be installed.

The organisers wanted one program: no command line, a start screen with plain choices, an automatic backup of the online event, and a clear "Switch to this laptop" button.

## Decision
Ship a Windows desktop app built with **Electron 45.5** and **electron-builder 26.18** in `desktop/` (fully described in `docs/desktop-app.md`):

1. **Main process (`desktop/main.cjs`)** owns the start window, the Host window and the Big Screen window, and polls the server's `/status` for the status bar.
2. **The server runs in a utility process.** `utilityProcess.fork` starts the same `local/server.mjs` the `.bat` files use, with `--home DIR` (writable working files in `%LOCALAPPDATA%\Pitch Poll`, because the install folder is read-only), `--port` and `--no-browser`. The app stops it by posting `'stop'`, which makes the server save and exit. If it dies, the app restarts it with `--resume`, never `--fresh`.
3. **Event types:** Online event (Host and Big Screen for the online site, plus the 5 s laptop backup and the **Switch to this laptop** button, [ADR-005](ADR-005-active-passive-laptop-mirror-with-atomic-takeover.md)), and Offline event (New session or Resume).
4. **Safety and help:** a Health check, Setup and handover steps, a QR code to run the host page from a phone, and Zoom sharing help.
5. **The host password** is saved with Electron `safeStorage`, encrypted by Windows for that user. *Changed in 1.0.2 (owner, 2026-11-27): the password is never saved; it is asked each time an online event starts and kept in memory only.*
6. **Output:** an installer (`Pitch Poll Setup 1.0.0.exe`) and a portable exe (`PitchPoll-portable-1.0.0.exe`). Neither is code-signed, so SmartScreen shows "More info, then Run anyway".
7. **The website, the server and the database do not change.** The app bundles `dist/`, `local/server.mjs` and `supabase/schema.sql` (`desktop/scripts/stage.mjs`) and compares its schema version with the online one through `get_version()`.

## Alternatives Considered

### Tauri
- Pros: Small installer, native feel.
- Cons: Its back end is Rust, so the Node.js server needs a separate helper process to ship and manage. It relies on WebView2, which may be missing on a laptop that runs the portable build.
- Rejected: More moving parts, and a failure mode on exactly the machines where the portable exe is wanted.

### Perry
- Pros: Native user interface.
- Cons: No web view, so the existing React pages and the WebAssembly PGlite cannot run. A long-running server pattern is blocked on its issue #589.
- Rejected: Would mean rewriting the interface and the server.

### Rewrite in Rust
- Pros: One native binary.
- Cons: Weeks of work and a full re-test of every scoring and failover rule that `tests/db.test.mjs` already proves.
- Rejected: Risk and time far above the benefit.

### Keep the `.bat` launchers only
- Pros: Nothing new to build.
- Cons: The problems above stay. The launchers still work and are kept as a fallback.
- Rejected as the main path.

## Consequences
- **One program on the day.** The start screen shows the choices; the status bar shows "Backup: copied 3 s ago" and turns red if the online site stops answering.
- **Large download.** Electron ships its own Chromium, so the installer is much bigger than the `.bat` files.
- **Unsigned.** Every new install meets the SmartScreen warning until a certificate is bought.
- **Two test suites.** `cd desktop && npm test` (16 tests) and `npm run e2e` (offline and online-failover end to end) join the root `npm test` (39 tests).
- **Versions must match.** An older app or an older online database fails the Health check until updated ([ADR-008](ADR-008-host-editable-branding-stored-in-the-database.md)).
