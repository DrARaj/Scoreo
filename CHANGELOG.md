# Changelog

All notable changes to Pitch Poll are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), reconstructed from the verified git history (`8e98643..baa36b3` across `master` and `2nd-round`). Because this repository does not use GitHub PR numbers, entries cite commit dates and short commit hashes. The package version in `package.json` is `1.0.0`.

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
