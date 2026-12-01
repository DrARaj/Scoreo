# Changelog

All notable changes to Pitch Poll are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), reconstructed from the verified git history (`8e98643..baa36b3` across `master` and `2nd-round`). Because this repository does not use GitHub PR numbers, entries cite commit dates and short commit hashes. The package version in `package.json` is `1.0.0`.

---

## [Unreleased] - `master` (2026-12-01)

### Changed
- **Open-source release & branding:** Switched [LICENSE](LICENSE), [package.json](package.json), and [desktop/package.json](desktop/package.json) to the **MIT License**, and updated [README.md](README.md) for **Scoreo** *(formerly Pitch Poll)* with positioning copy and the SignPath Foundation code-signing notice.
- **Desktop startup optimization:** Enabled `asar: true` with `asarUnpack` (`bundle/**`, `node_modules/@electric-sql/**`) in [desktop/package.json](desktop/package.json) and lazy-loaded non-startup modules in [desktop/main.cjs](desktop/main.cjs).

### Added
- **Windows release & SignPath workflow:** Added [.github/workflows/release-desktop.yml](.github/workflows/release-desktop.yml) to build NSIS and portable Windows installers on `v*` tags or manual dispatch, signing via SignPath Foundation (`SIGNPATH_API_TOKEN`, `SIGNPATH_ORGANIZATION_ID`) with an unsigned fallback before secrets are configured.

## [Unreleased] - `master` (2026-11-27)

### Fixed (site, and desktop app 1.0.4)
- **Host page on phones:** the page fits the screen (it was 578 px wide on a 390 px phone), the live bar's buttons sit in two columns, and Running order, Teams and Logos become stacked rows. Desktop unchanged (`tests/host-mobile.e2e.mjs` checks every desktop element's position).
- **Reduced motion:** the page title no longer stays hidden when the phone or computer has "reduce animations" on.
- **Buttons and links:** every button has a type (form buttons stay "submit", tested by clicking them), links that open a new tab use `rel="noopener noreferrer"`.

### Fixed (desktop app 1.0.3)
- **Reports never get stuck:** an item the drop box refuses for good (HTTP 4xx other than 408/429) moves to `outbox/rejected/` and the rest are still sent; before, one refused item stopped every later report. Tested end to end with the real drop box (`desktop/test/send.e2e.mjs`: Send now → "N sent, 0 waiting", outbox empty).

### Changed (desktop app 1.0.2)
- **Online settings filled in:** a new install uses the event's own website and database (read from the bundled site's `config.js`); an empty field falls back to them.
- **Host password never saved:** asked each time an online event starts, kept in memory only and forgotten when the event stops; a password saved by 1.0.0 or 1.0.1 is removed. The Setup card for saving it is gone.
- **App updates:** checks the public download page at start and from Setup; **Install update** downloads the installer, checks its SHA-256 against the release and runs it. The portable copy opens the download page.
- **Build guard:** `npm run build` first checks that installed packages match `package-lock.json` (`tests/deps.test.mjs`, run as `prebuild`). A drifted three.js 0.187 had broken the Big Screen's shader background in the site and in the 1.0.0/1.0.1 installers.
- **Fix:** when the online site refused the host password during an event, typing the new one now restarts the backup (it used to answer "An event is already running").

### Security
- **Host password guessing is throttled:** online, `app.require_host` takes one database-wide lock before comparing the password and pauses 1 s on a wrong one; on the laptop, `local/server.mjs` runs admin calls one at a time with the same 1 s pause. Either way about one guess a second, however many requests arrive at once. Votes and jury scores are not slowed. Test: `desktop/test/server.test.mjs`.

## [Unreleased] - `next` (2026-11-26)

Reusable branding, audience On/Off, one database for every round, the desktop app and a documentation pass (`c18ac9c..83ef544` on `next`). Nothing here is live until `next` is merged into `master` (see [ADR-012](docs/decisions/ADR-012-two-branches-master-live-next-development.md)).

### Added
- **Host-editable branding:** `app.event` gained `round_label` (default `Round 2`), `welcome_line`, `theme_line`, `footer_line` and `brand_rev`. The host page sets the Round / stage, welcome, theme and footer lines; an empty line is hidden everywhere. New RPCs `get_branding`, `admin_set_branding` (`517cb9c`, `727a5f5`) and `get_version` (`b1dec1f`). Archive snapshots store `round_label` and `admin_list_archives` returns `round` (`517cb9c`). See [ADR-008](docs/decisions/ADR-008-host-editable-branding-stored-in-the-database.md).
- **Logo table and Logos card:** new private table `app.logos` (seeded once with the 4 starting logos, guarded by `logos_seeded`) and RPCs `admin_save_logo`, `admin_delete_logo`, `admin_order_logos`. The host page has a Logos card: upload, move left or right, name, heading, Normal or Large, replace image, delete, with a preview. Limits: PNG, JPEG, SVG or WebP, about 1 MB, at most 16 logos. Pages fetch logos only when `brand_rev` changes (`517cb9c`, `1214978`, `727a5f5`, `b88489d`). Backups and archives carry the logos (`517cb9c`).
- **Live preview:** beside the grouped "Event, branding and scoring" form, a 16:9 big-screen welcome page and a phone header and footer update while you type, before you save (`75554f4`).
- **Audience On/Off:** a host switch for phone voting, stored as `jury_weight` (Off is `100`, On starts at `75`). Off hides the QR code and audience figures and the database refuses phone votes. A team with no audience votes scores 0 for the audience part (owner rule, 2026-11-26). Tests cover Off, On and switching (`727a5f5`, `75554f4`). See [ADR-009](docs/decisions/ADR-009-one-database-for-every-round-audience-on-off-is-jury-weight-100.md).
- **Desktop app (Electron):** one Windows program for the host page, the big screen and the laptop backup, with an Online event (laptop backup every 5 s and "Switch to this laptop"), an Offline event (New session or Resume), a **Health check**, a **Setup and handover** guide, installer `Pitch Poll Setup 1.0.0.exe` and portable `PitchPoll-portable-1.0.0.exe`. See [docs/desktop-app.md](docs/desktop-app.md) and [ADR-010](docs/decisions/ADR-010-electron-desktop-app.md) (`b1dec1f`).
- **Control from your phone and Sharing on Zoom:** a QR code opens the host page on the organiser's phone, and a help screen explains sharing the big screen on Zoom (`913cb3a`).
- **Developer reports and archive copies:** the app can send usage reports and archive copies to an insert-only developer drop box (`desktop/devbox.sql`), disclosed on every screen with an off switch. See [ADR-011](docs/decisions/ADR-011-developer-reports-to-insert-only-drop-box.md) (`b1dec1f`).
- **Laptop server `--home DIR` and `/status`:** `--home` keeps the writable working files (`local-data`, `cloudflared`) outside the read-only program folder; `GET /status` (this laptop only) feeds the app's status bar; the server stops cleanly on a "stop" message from the app (`b1dec1f`).
- **Documentation pass:** ADR-008 to ADR-012, the student runbook [docs/howto-run-a-new-event.md](docs/howto-run-a-new-event.md), [docs/desktop-app.md](docs/desktop-app.md), updated reference docs, JSDoc comments and `tests/docs.test.mjs` (`a81fa4f`, `83ef544`).

### Changed
- **Headers are centred, and the footer line sits above the wave** on the big screen and the phone pages (`75554f4`).
- **Welcome-screen QR is full size again** (`44vmin`) with a clear top margin, and the round-label rules were shortened so nothing overlaps on 16:9, 16:10 or 4:3 screens (`416c78f`).
- **Welcome screen shows only the host's welcome line** (default `IIPH Gandhinagar`); the hard-coded ACIES wording is gone (`6aea436`).
- **Host settings are grouped** into Event, Big screen and pages, Colours and Scoring, with one-line labels and hints (`75554f4`).
- **One database for every round:** the Round 1 project and site become permanent, and rounds are separated by **Start new event** (plan, effective at go-live).
- **Logo plate shrinks to fit narrow phones**, and `tests/e2e.py` switches audience voting On first (`b88489d`).
- **Reference docs** now list 31 `public.*` RPCs, 9 `app.*` tables, and `npm test` at 39 passing tests (`b88489d`, `83ef544`).

### Fixed
- **Logo order works on the laptop server too:** `admin_order_logos` is sent as JSON (`b88489d`).
- **`get_version` is read-only on the laptop server:** it is in the `READS` set with `get_branding`, so it no longer counts as a change or triggers a mirror takeover (found and fixed during the documentation pass, 2026-11-26).
- **Audio licence wording on the host page** now says recorded sounds are CC0, CC BY 4.0 or organiser-owned (`a81fa4f`).
- **Leftover ACIES lines** in the page header, footer and welcome screen are replaced by the host-editable lines (`1214978`, `6aea436`).

---

## [Unreleased] - `2nd-round` (2026-11-25)

Round 2 configuration and jury-only scoring mode (`9e8b6bf`, `baa36b3`).

### Changed
- **Jury-only scoring default (`jury_weight = 100`):** New Round 2 sessions and upgraded databases start in jury-only mode so audience voting is disabled out of the box (`cast_vote` refuses votes while `jury_weight = 100`), while still allowing a Host to lower `jury_weight` below `100` in Host settings without losing their choice on future schema re-runs (`9e8b6bf`).
- **Round 2 UI and Excel export adaptation:** The projector, audience page, host console, public results page, and Excel workbook (`downloadRecord`) hide QR codes, audience vote counts, the decoy bar, and the `Audience ballots` sheet whenever `jury_weight === 100`, producing a clean 3-sheet workbook (`Standings`, `Jury scores`, `Host log`). Added `Round 2` badges and simplified the credit rail to 4 partner logos in one row (`iiph`, `phgtbi`, `sghi`, `nsphi`) (`9e8b6bf`).
- **Dedicated Round 2 Supabase project:** Pointed `app/public/config.js` to the `phic2026-round2` Supabase project (`amuumfbvjrjoptonmgja.supabase.co`) and added [`docs/round-2.md`](docs/round-2.md) covering manual Netlify drag-and-drop deployment (`pitch-poll-round2-site`) (`baa36b3`, `9e8b6bf`).

---

## [1.0.0] - 2026-10-29

Complete Round 1 platform (`8e98643..9d28261`, 57 commits on `master`).

### Added
- **Dual-mode live pitch-scoring platform (2026-10-13):** Initial launch with a private `app` PostgreSQL schema, `SECURITY DEFINER` `public.*` RPCs, append-only vote triggers, server-clock deadlines, React + Vite multi-page UI (`index`, `jury`, `screen`, `host`, `results`), WebGL `ShaderBg` projector canvas with 30 FPS fallback, GSAP choreography, and `tests/db.test.mjs` / `tests/e2e.py` / `tests/load.mjs` / `tests/demo_show.py` (`8e98643`).
- **One-click Windows laptop server and permanent archives (2026-10-13):** Added `local/server.mjs` (`--fresh`, `--resume`, `--memory`), `Start Pitch Poll.bat`, `Resume Last Session.bat`, LAN IP QR codes, 30 s CSV+JSON exports to `~/Documents/Pitch Poll Archive/`, `app.archive` + `app.new_session` (`admin_list_archives`, `admin_get_archive`), Jury auto-follow across active teams, and `tests/archive_test.py` (`f3c446c`).
- **14-moment projector audio show and Sound Lab (2026-10-14, 2026-10-28):** Added `tone` (`15.1.22`) synthesized audio, recorded tracks (`drama-loop.ogg`, `applause.wav`, `running-fanfare.ogg`), host custom audio uploads up to 3 MB (`admin_set_custom_sound`, `get_custom_sound`), `soundlab.html` audition page (`SoundLab.jsx`), `Open Projector Screen.bat` (Microsoft Edge autoplay window), and `tests/sound_test.py` (`31a2994`, `371c3f1`, `f333b93`, `0582524`, `ff6c7ed`, `9d28261`).
- **Crash-safe persistence and Cloudflare HTTP/2 tunnel (2026-10-14):** Upgraded `@electric-sql/pglite` from `0.3.7` to `0.5.8` in memory with 1 s debounced atomic `snap-*.tar.gz` snapshots (keeping newest 5), `fsync`ed `journal.jsonl` vote/jury WAL recovery, and pinned `cloudflared` (`--protocol http2`) so phones on mobile data can vote without campus UDP/Wi-Fi issues (`31a2994`).
- **Formatted Excel record export (2026-10-16):** Added lazy-loaded `exceljs` workbook generation (`app/src/lib/record.js`) exporting `Standings`, `Jury scores`, `Audience ballots`, and `Host log` with logo headers for live sessions and past archives (`5d12975`).
- **Decoy voting bar and 500-phone stress test (2026-10-16):** Added `app/src/lib/walk.js` + `tests/walk.test.mjs` so the projector shows an animated mean-reverting bar (`?`) during voting without revealing partial averages, plus `tests/stress_event.py` (`5d12975`, `ba12dc5`, `d9d2639`).
- **Active-passive backup laptop mirror (2026-10-18):** Added `public.admin_export`, `app.import_state`, `--mirror` mode in `local/server.mjs`, `Start Backup Laptop.bat`, and `tests/mirror_test.mjs`, enabling 5 s online-to-laptop sync and atomic one-way takeover if cloud connectivity fails (`31ebf91`).
- **Automated Netlify + Supabase CI/CD and security headers (2026-10-18, 2026-10-20):** Added `netlify.toml` (`NODE_VERSION = "22"`), `.github/workflows/supabase-schema.yml` (read-only token + `SUPABASE_DB_URL` single-transaction deploys), `app/public/_headers` (CSP, HSTS, `X-Frame-Options: DENY`, `no-referrer`), and split operator docs under `docs/` (`6efda43`, `1adba06`, `1be41f0`).
- **Judge designation, institution, and running-order controls (2026-10-22, 2026-10-28):** Added `designation` and `institution` fields for jurors (displayed on Host and Projector reveal), Leaf-style QR framing (`qrSvg` / `qrFrame`), and one-click `▲`/`▼` running-order buttons in `Host.jsx` (`c7dae66`, `4409cc3`, `025325a`).

### Changed
- **0 to 10 audience scoring and self-hosted fonts (2026-10-16):** Replaced Invest/Pass voting with a 0 to 10 slider (`audience_pct = avg(score) * 10`, archiving legacy votes automatically), added self-hosted WOFF2 fonts (`Gloock`, `Alegreya`, `Alegreya Sans`), and added partner credit rails (`d950559`, `81fc449`, `f1ca7d2`, `89b45ac`).
- **Winners podium, end-of-event thank-you, and host-only ballots (2026-10-16, 2026-10-29):** Added `winners` screen + podium ceremony, `winners_shown` post-podium thank-you screen (hiding QR when voting is over), enlarged `.board.final` winner row, and restricted raw ballot downloads to `admin_get_ballots` (`ee753a0`, `5d12975`, `ba12dc5`, `f9f10f8`).
- **Adaptive phone polling and slimmed `get_state` (2026-10-16):** Switched audience phones to `1-1.5 s` polling while voting (`2.5-4 s` idle), dropped the 11-bucket histogram from `get_state`, and gated `avg_score` behind `now() >= t.closes_at` (reducing 500-phone p50 poll latency from `851 ms` to `9 ms`) (`5d12975`, `d9d2639`).
- **Online project and documentation updates (2026-10-18, 2026-10-29):** Configured `master` `app/public/config.js` (`xoxvpdpyxnlggovknqqs.supabase.co`), updated live URLs to `phic2026-vote.netlify.app`, set proprietary licensing (`LICENSE`, `NOTICE.md`, `package.json`), and scrubbed personal emails (`95e1f08`, `e5e03d2`, `d73e5f8`, `1be41f0`, `03c506f`).

### Fixed
- **Cloudflare quick-tunnel 429 burst recovery and dead-tunnel replacement (2026-10-15, 2026-10-18):** Added `app/public/heal.js` (up to 12 `window.name`-tracked reloads and `<img>` retries) plus 4x jittered 429 retries in `api.js:rpc()`, lifting simultaneous QR-burst load rates from 46/300 to 500/500 phones, and added 30 s DNS/530 checks to kill and replace stale `cloudflared` processes (`b18eb3c`, `33f7a93`).
- **Supabase `pg_safeupdate` and Security Advisor compliance (2026-10-18):** Added explicit `WHERE` clauses to all `UPDATE`/`DELETE` statements in `supabase/schema.sql`, pinned `set search_path = app, pg_temp` on vote/archive triggers, and revoked `authenticated` execute access (`c97fb4d`, `9096852`).
- **Hardening, Safari compatibility, and UX polish (2026-10-14, 2026-10-18):** Enforced 6 MB POST body cap (`413`), sanitized errors to `P0001` messages only, redirected remote LAN `/host.html` requests to the HTTPS tunnel, fixed non-inline jury card printing, added `-webkit-` CSS prefixes, disabled accidental text selection outside form inputs, and improved QR/timer legibility (`44696cd`, `3aa2759`, `e4930f0`, `7896302`, `9d6d9e7`, `4409cc3`).
