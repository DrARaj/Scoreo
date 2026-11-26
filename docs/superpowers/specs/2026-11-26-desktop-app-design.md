# Desktop app: design

Date: 2026-11-26 · Branch: `desktop-app` (from `reusable-branding`) · Approved in chat

## Goal
One Windows program runs an event: host panel, big screen and the laptop backup, with no Node.js install or command
line, plus a health check, a guided one-time handover of Supabase and Netlify to the college, and reports and archive
copies to the developer.

## Decisions (owner, 2026-11-26)
| # | Question | Decision |
|---|---|---|
| 1 | Transfer | Code stays on the developer's GitHub; Supabase and Netlify move to college-email accounts, once |
| 2 | Event day | Start screen: Online event / Offline event, plus Setup and handover |
| 3 | Platform | Windows only: installer + portable exe |
| 4 | Handover | Guide with links and Check buttons + Health check; the app performs no transfer itself |
| 5 | Host password | Saved encrypted (Windows), asked again when the online site refuses it |
| 6 | Updates | Version warning now (app vs online database); automatic updates later |
| 7 | Technology | Electron (Rust/Tauri and Perry/tsrs considered: Tauri needs a Node helper process; Perry has no web view and no WebAssembly PGlite; tsrs is a type-checker) |
| 8 | Developer access | Stay a member of the college Supabase org and Netlify team + usage reports + archive copies to a drop box in the developer's own Supabase; disclosed on every screen, switch in Setup (default on) |

## Architecture
- `desktop/`: Electron main process (`main.cjs`), logic modules (`lib/*.cjs`, unit-tested without Electron), start screen
  (`ui/`), preload with a fixed list of calls, `devbox.sql`, `scripts/stage.mjs` (copies the built website,
  `local/server.mjs` and `supabase/schema.sql` into `bundle/`).
- The laptop server runs unchanged in an Electron utility process; the app stops it with a message (it saves, then
  exits), restarts it with `--resume` after a crash (never `--mirror` again after a takeover), and reads `/status`.
- Server additions: `--home` (writable working folder), local-only `/status`, stop on a parent message.
  Schema: `public.get_version()` = `{schema: 2}`.
- Windows: Host (normal) and Big Screen (full screen on the non-main display, autoplay allowed). Same-site popups
  (results page, jury card print) open in the app; other links in the browser.
- Settings in `<home>/settings.json` (home = `%LOCALAPPDATA%\Pitch Poll`, or `Pitch Poll data` beside the portable exe).
- Developer drop box: insert-only tables `pp_reports`, `pp_archives` (unique source + key); items queued in
  `<home>/outbox` (max 1000) and sent when online.

## Testing
`npm test` in `desktop/` (logic, drop-box rules in PGlite, server additions), root `npm test` (get_version),
`npm run e2e` (real app: offline event, host login, big screen, a vote, stop), build installer + portable, run the
portable exe by hand with screenshots.
