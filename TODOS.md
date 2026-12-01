# TODOS

Open work, technical debt, test drift and deferred design items, verified against the codebase on `next` (2026-11-26). Finished items are at the bottom under Completed.

---

## Go-live and handover (open)

### Merge `next` into `master` before 1 Dec 2026

**What:** Take the new version live for Round 2 on 14 Dec 2026.

**Why:** Round 2 runs on the new version (host-editable branding, audience On/Off, desktop app) only if it is on `master` by 1 Dec. Merging deploys the site and upgrades the Round 1 database.

**Context:** Checklist, in order:
1. ~~Switch `app/public/config.js` to the Round 1 project `xoxvpdpyxnlggovknqqs`.~~ Done 2026-11-27.
2. ~~Run `npm test` and `node --test tests/docs.test.mjs`; merge `next` into `master`; wait for Netlify and the schema workflow.~~ Done 2026-11-27.
3. On the live host page, **Start new event** (archives the old session).
4. Enter the Round 2 teams and judges, set the Round / stage and the branding, and set audience voting **Off**.
5. Print the jury cards.
6. Rehearse the whole show once on the live site, then once more with the desktop app and the laptop backup.
7. Delete `next`.

**Effort:** M
**Priority:** P1

### Retire the old Round 2 Supabase project and Netlify site after 14 Dec 2026

**What:** Delete (or pause) the `phic2026-round2` Supabase project (`amuumfbvjrjoptonmgja`) and the manual `pitch-poll-round2-site` Netlify site once Round 2 is done and its archives are saved.

**Why:** After go-live there is one database and one site for every round. The old pair is a second place to keep secure and to confuse the student team.

**Context:** The exact source of the old site stays in the git tag `round-2-site`. Download the Round 2 archives (Excel record) before deleting anything.

**Effort:** S
**Priority:** P2

### Fill `desktop/dev-dropbox.json` after the developer creates the drop box (done 2026-11-27: the old Round 2 project `amuumfbvjrjoptonmgja` is the drop box)

**What:** Create the developer drop box with `desktop/devbox.sql` in a Supabase project, then put its URL and insert-only key into `desktop/dev-dropbox.json` (still empty) and rebuild the installer.

**Why:** Until the file is filled, the app cannot send developer reports or archive copies. See [ADR-011](docs/decisions/ADR-011-developer-reports-to-insert-only-drop-box.md).

**Context:** The key must be able to add rows only. Check that the app's screens still disclose the reports and that the off switch works after the rebuild.

**Effort:** S
**Priority:** P2

### Sign the Windows installer (SignPath setup in progress)

**What:** Finish onboarding `Scoreo` (`DrARaj/pitch-poll`) with SignPath Foundation and add `SIGNPATH_API_TOKEN` and `SIGNPATH_ORGANIZATION_ID` to GitHub repository secrets.

**Why:** Unsigned `.exe` builds trigger Windows SmartScreen / Smart App Control warnings for students and judges.

**Context:** MIT licensing, the [README.md](README.md) SignPath notice, and [.github/workflows/release-desktop.yml](.github/workflows/release-desktop.yml) are in place. Until the SignPath application is approved and secrets are added, the workflow falls back to unsigned builds and [docs/desktop-app.md](docs/desktop-app.md) / [docs/howto-run-a-new-event.md](docs/howto-run-a-new-event.md) explain what to click.

**Effort:** M
**Priority:** P3

### Automatic app updates

**What:** Decide how the desktop app gets new versions, then build it. Decision A: no updates, a person installs each new installer by hand (today). Decision B: the app checks a release page and offers the update.

**Why:** Fixes should reach the event laptop without the developer visiting it. Decide A first (write down who installs, and when), then B.

**Context:** B needs signing (see above) to avoid more SmartScreen warnings, and a place to host releases.

**Effort:** L
**Priority:** P3

### Move Supabase and Netlify to the college's accounts

**What:** Move the Supabase project and the Netlify site from the developer's accounts to accounts made with the college's official email. GitHub stays with the developer, who stays a member for support.

**Why:** The student team must own the live system after the developer leaves. Owners must be able to reset passwords and pay for plans.

**Context:** After the transfer, update the `SUPABASE_DB_URL` secret used by `.github/workflows/supabase-schema.yml`, the Netlify build hook or repository link, and the keys in `app/public/config.js` if the project URL changes. Run the desktop app's Health check afterwards.

**Effort:** M
**Priority:** P2

---

## Audio & UI

### Fix `ReferenceError: BELLS is not defined` in `judgeChime()`

**What:** Define the missing `BELLS` note scale array in `app/src/lib/sounds.js` before `judgeChime()` (`app/src/lib/sounds.js:93-98`).

**Why:** Every time the generated `judge` chime plays, `sounds.js:96` throws `ReferenceError: BELLS is not defined`. This breaks `SoundLab.jsx:82` (`demoReveal()` shows `"A sound failed: BELLS is not defined"`), silently fails `Host.jsx:418-419` Preview, and drops per-judge chimes on `Screen.jsx` reveal and podium ceremonies (`showSound.js:50,144,152-153`).

**Context:** `judgeChime(i = 0)` calls `b.triggerAttackRelease(BELLS[i % BELLS.length], 1.6);` while `BELLS` was never declared in `sounds.js` (unlike `DRIP` at `sounds.js:131`). Fix by defining an ascending pentatonic/major bell array (e.g., `const BELLS = ['C5', 'D5', 'E5', 'G5', 'A5', 'C6'];`) and verifying both `Host` Preview and `SoundLab` `Hear a reveal` play cleanly.

**Effort:** S
**Priority:** P1

### Clean up minor `Host.jsx` JSX defects (`g.name` dead branch and empty-row `colSpan`)

**What:** Remove the dead `g.name` ternary in `Host.jsx:221` and fix the missing attribute space and dynamic `colSpan` in `Host.jsx:167`.

**Why:** `Host.jsx:221` checks `g.name` on `CREDITS` items that only ever define `g.role` (`ui.jsx:54-61`), and `Host.jsx:167` has `<td colSpan="6"className="muted">` (missing space between attributes and `colSpan="6"` even when `juryOnly` renders 5 columns).

**Context:** Inspect `app/src/pages/Host.jsx:167,219-222`. Use `colSpan={juryOnly ? 5 : 6}` in `Live` empty-state row and simplify `CREDITS.map` logo rendering.

**Effort:** S
**Priority:** P3

---

## Local Server

### Add missing static MIME types in `local/server.mjs`

**What:** Add `.ogg`, `.wav`, `.mp3`, `.webp`, and `.json` entries to the `types` map in `local/server.mjs:441`.

**Why:** Currently `types` only maps `.html`, `.js`, `.css`, `.svg`, `.png`, `.ico`, and `.woff2`. Because `SECURITY_HEADERS` sets `X-Content-Type-Options: nosniff` (`local/server.mjs:461`), `campus.webp`, `drama-loop.ogg`, `running-fanfare.ogg`, `applause.wav`, and `sound-lab/manifest.json` are served as `application/octet-stream`, which can cause strict browsers or fetch consumers to reject assets.

**Context:** Add `'.ogg': 'audio/ogg'`, `'.wav': 'audio/wav'`, `'.mp3': 'audio/mpeg'`, `'.webp': 'image/webp'`, and `'.json': 'application/json'` to `local/server.mjs:441`. Verify audio playback on `screen.html` and `soundlab.html` after updating.

**Effort:** S
**Priority:** P2

### Decouple Windows-only launcher and tunnel calls in `local/server.mjs`

**What:** Add cross-platform binary/browser fallbacks for `cloudflared`, process cleanup, and browser launching in `local/server.mjs`.

**Why:** `local/server.mjs` currently hardcodes `cloudflared-windows-amd64.exe` (`280-303`), `taskkill /F /IM cloudflared.exe` (`336`), Windows `exec('start "" ...')` (`196,530,546`), and `msedge` (`524`), preventing full local/tunnel/projector execution on macOS or Linux developer laptops.

**Context:** Guard `process.platform === 'win32'` branches and support platform-appropriate `cloudflared` downloads (with per-platform SHA-256 checksums), `PID`-scoped `kill()` instead of global `taskkill`, and `open` / `xdg-open` browser launches.

**Effort:** M
**Priority:** P3

---

## Tests

### Update integration and Playwright tests for audience Off by default (`jury_weight = 100`) and `.xlsx` export

**What:** Update `tests/mirror_test.mjs`, `tests/archive_test.py`, `tests/stress_event.py`, `tests/full_mock.py`, `tests/load.mjs`, `tests/e2e.py`, `tests/demo_show.py`, and `tests/sound_test.py` so they work against the current defaults and UI. (`tests/e2e.py` already switches audience voting On first.)

**Why:** Only `npm test` (`tests/db.test.mjs` + `tests/walk.test.mjs`, 39 passing) and the desktop tests pass out of the box. The Python and integration scripts either fail on `cast_vote` (`'this round is scored by the jury only'` when `jury_weight === 100`) or assert removed Round 1 UI elements. Originally 8 integration, load, and Playwright scripts either fail on `cast_vote` (`'this round is scored by the jury only'` when `jury_weight === 100`) or assert removed Round 1 UI elements.

**Context:** Verified drift per file:
- `tests/mirror_test.mjs:42`: calls `cast_vote` on a fresh server without setting `jury_weight < 100` first.
- `tests/archive_test.py:43,125-135`: calls `cast_vote` without lowering weight, and asserts 4 separate `.csv` download buttons instead of `Host.jsx:366`'s `Excel record` (`.xlsx`) button.
- `tests/stress_event.py:86,121,153,212,312,364`: asserts `jury_weight == 75`, old two-plate logos with `alpha.svg`, active audience voting, and 4 Excel sheets.
- `tests/full_mock.py:79,143,198,211`: reads `.s-qr small` and assumes audience voting is active.
- `tests/load.mjs:39`: calls `cast_vote` (fails unless `jury_weight < 100`).
- `tests/e2e.py:39,60,102`: expects `.s-qr .qr svg` visible and `61.25` (75/25) final score.
- `tests/demo_show.py:47,118,151`: sends 300 audience votes under default `jury_weight = 100`.
- `tests/sound_test.py:27,46,53`: calls `cast_vote` under `jury_weight = 100` (preventing `voteDrip`) and requires Windows `channel='msedge'`.

Either lower `jury_weight` to `75` during mixed-mode test setup (matching `tests/db.test.mjs:34-39`) or split jury-only vs mixed-mode assertions, and update `archive_test.py` / `stress_event.py` selectors to match current `Host.jsx` / `Screen.jsx`.

**Effort:** L
**Priority:** P1

---

## Deferred Design

Tracked items from [`docs/deferred-design-items.md`](docs/deferred-design-items.md) left intentionally unimplemented pending organizer approval.

### #11 (remaining): Add `'still'` `ShaderBg` mood during Pitch scene

**What:** Add a `'still'` mood to `app/src/pages/ShaderBg.jsx:15-22` (`uSpeed: 0`) and select it when `shown?.kind === 'pitch'` in `app/src/pages/Screen.jsx:70-73`.

**Why:** The animated shader keeps moving behind speakers while pitching, drawing audience attention away from the stage.

**Context:** Displaying `t.pitch` in large type is already implemented (`Screen.jsx:177`); only the background motion freeze remains unimplemented (`Screen.jsx:70` still keeps `mood = 'idle'` for `'pitch'`). Confirm with the organizer before changing live show aesthetics.

**Effort:** S
**Priority:** P3

### #13: Tone down simultaneous visual effects across scenes

**What:** Trim competing animations (such as the welcome-screen loop sheen and `StarBorder` wrappers on phone/jury submit buttons) so `Reveal` and `Winners` stand out and weak event laptops stutter less.

**Why:** Ten separate animation layers (`ShaderBg`, grain, `ClickSpark`, `StarBorder`, `ShinyText`, loop sheen, `SplitText`, `BlurText`, `CountUp`, campus rise) currently compete for attention and GPU time.

**Context:** Inventory and proposed cuts are documented in [`docs/deferred-design-items.md`](docs/deferred-design-items.md). Re-verify Playwright reveal/podium animations after any removal.

**Effort:** M
**Priority:** P3

### #14: Add final-seconds pulse and coral tint on voting countdown digits

**What:** Pulse `numRef.current` (`scale: 1.12 -> 1`) and optionally tint digits `#ff7a5c` when `left <= 10` inside `Voting` (`app/src/pages/Screen.jsx:205-207`).

**Why:** Gives the hall a visual urgency cue alongside the coral timer ring, `'urgent'` shader mood, and heartbeat sound in the final 10 seconds.

**Context:** `Screen.jsx:205-207` currently slides `numRef` vertically (`yPercent: -30 -> 0`) on every second without scaling or tinting in the last 10 seconds; respect `reduced()`.

**Effort:** S
**Priority:** P3

### #9: Update default subtitle wording

**What:** Change the default `app.event.subtitle` from `'Shark Tank-style Innovation Challenge'` to `'A Shark-Tank-style national pitch competition'` (or update via Host settings).

**Why:** Avoids repeating "Innovation Challenge" directly beneath "Public Health Innovation Challenge".

**Context:** Stored as data in `app.event.subtitle` (`supabase/schema.sql:18,107-108`) and editable at runtime in Host settings without a rebuild. Left untouched per organizer preference.

**Effort:** S
**Priority:** P4

### #20: Add subtle PHG-TBI green accent on winner elements

**What:** Add PHG-TBI colour tokens (`#379946` leaf green, `#4cbdce` teal, `#1b3046` navy, `#e62837` red) to `app/src/styles.css:3-24` and apply a subtle green rule/glow on `.pod.first .pod-block` and `.board li.first` in `app/src/pages/screen.css:116,143`.

**Why:** Ties lead organizer PHG-TBI's brand palette subtly into the winning moment without fighting the navy/gold show theme.

**Context:** Documented in [`docs/deferred-design-items.md`](docs/deferred-design-items.md); requires checking on a physical projector because greens shift noticeably across projection hardware.

**Effort:** S
**Priority:** P4

---

## Completed

### Fix inaccurate CC0/public-domain audio licence claim in `Host.jsx`

**What:** The Sound card in `app/src/pages/Host.jsx` told operators that every recorded sound is CC0 or public domain. It now says recorded sounds are CC0, CC BY 4.0 (Kevin MacLeod) or organiser-owned, which matches `app/public/sounds/CREDITS.md` and `NOTICE.md`.

**Completed:** 2026-11-26 on `next` (checked in `app/src/pages/Host.jsx`; `tests/docs.test.mjs` guards it).

### Replace hardcoded `ACIES 2026` remnants in `ui.jsx`, `Audience.jsx` and `Jury.jsx`

**What:** The footer, the phone header fallbacks and the jury header fallbacks no longer hard-code ACIES wording. They show the host-editable lines (`welcome_line`, `theme_line`, `footer_line`) read from the database.

**Completed:** 2026-11-26 on `next` (`1214978`, `6aea436`). Two code comments still name ACIES (`app/src/styles.css:2`, `app/src/pages/ShaderBg.jsx:1`); they affect nothing on screen. `supabase/schema.sql` keeps its historical `where subtitle = 'ACIES 2026 ...'` migration guard on purpose.

### #11 (partial): Display team one-line pitch on Pitch screen

**What:** Render `t.pitch` in large readable type below the team name on the `"Now pitching"` scene (`app/src/pages/Screen.jsx:177` via `<BlurText text={t.pitch} className="s-pitch" ... />` and `.s-pitch` in `app/src/pages/screen.css:27`).

**Why:** Eliminated empty whitespace on the pitch screen while teams present on stage.

**Completed:** v1.0.0 (verified present in `app/src/pages/Screen.jsx:177`)
