# Reference

## Pages

| Page | Who | What |
|---|---|---|
| `index.html` | Audience (QR on the big screen when audience voting is On, that is `jury_weight < 100`) | Centred header: logos, event title, subtitle and the **round label**. Footer line at the bottom. Shows `"This round is scored by the jury only"` when `jury_weight = 100` (audience voting Off); otherwise 0–10 score slider (one locked vote per phone per team). Includes `heal.js` self-healing loader. |
| `jury.html?k=…` | Each judge (printed card or host-panel link) | Same centred header (judge's name as the subtitle, round label) and footer line. Score each team on the criteria (`noindex`). |
| `screen.html` | Projector | Welcome page: title, subtitle, **welcome line**, **theme line** (in quotes), round label and logos, and a full-size QR (`44vmin`, with a top margin) when audience voting is On. After the winners it thanks people and shows no QR. Then now pitching, countdown, reveal, leaderboard, winners. Every page hides an empty text line. |
| `host.html` | Organiser (laptop or phone) | Run the show; sections below (`noindex`). |
| `results.html` | Anyone | Centred header with round label, footer line, standings and every judge's scores, for revealed teams only (hides audience columns when `jury_weight = 100`). |
| `soundlab.html` | Organiser (offline audition tool) | Compare generated, core recorded, and optional `app/public/sound-lab/manifest.json` (`gitignored`) sounds side by side. |

## Host page sections

`host.html` shows the live bar (what the big screen shows, the timer) and the running order, then these cards. Click a card's title to open it.

| Card | What it does |
|---|---|
| Teams | Add, rename, reorder and delete teams (not once a team has votes or scores). |
| Jury | Add judges with designation and institution; each judge's card link and QR code. |
| Sound | Sound on/off, master volume, per-moment choice. |
| **Event, branding and scoring** | One form in four groups: **Event** (title, subtitle, **Round / stage**), **Big screen and pages** (welcome line, theme line, footer line), **Colours** (main and highlight), **Scoring** (**Audience voting** On / Off, **jury share %** when On, jury criteria). A **live preview** beside it (the 16:9 big-screen welcome page and the phone header and footer) changes while you type, before you save. One **Save** button writes the event settings and the text lines together. |
| **Logos** | Upload, move left / right (▲ ▼), name, heading, Normal / Large, replace image, delete, with a preview. Saves at once. |
| Records and host log | Excel record and the host action log. |
| New event and archives | Start a new event (archives the old one), archive list, change host password. |

**Audience voting On / Off** is the jury weight underneath: Off = 100, On = below 100 (switching it on starts at 75, which you can change). Off: the database refuses phone votes, the big screen shows no QR and no audience figures. Final score = jury % × weight + audience × (100 - weight), where audience = the average phone score (0–10) × 10 and a team with no audience votes scores 0 for the audience part. The database works out the final score; every page shows that figure.

## Branding and logos (host page)

Everything a new event, year or round needs is set on the host page; no code change and no second database.

| Host page section | Setting | Shows on |
|---|---|---|
| Event, branding and scoring | **Audience voting** On / Off (Off = jury only: no QR, phones cannot vote) | every page, Excel record |
| | **Jury share of the final score (%)** (only when audience voting is On) | final score |
| | **Round / stage** (e.g. "Round 2", "Final"; the "round label") | big screen, phone / jury / results headers, Excel record, archive list |
| | **Welcome line**, **Theme line** | big screen welcome page |
| | **Footer line** | bottom of the phone, jury and results pages |
| Logos | upload, order (▲ ▼), name, **heading**, Normal / Large, replace image, delete | big screen, every phone page, jury cards, Excel record |

- Leave a text line empty to hide it everywhere.
- Logos next to each other with the same heading form one group under that heading; an empty heading means no heading.
  Large makes a logo about twice the size of the others.
- PNG, JPG, SVG or WebP, up to 1 MB each, at most 16. The four logos used until now are loaded once when the
  database is first set up; delete them like any other.
- "Start new event" keeps the branding and logos (like teams, judges and colours). Each archive records its round label.
- The laptop backup copies logos together with uploaded sounds.

## Launchers (Windows-only)

The `.bat` launchers live in the **repo root folder** and assume Windows (`msedge`, `taskkill`, PowerShell `Invoke-RestMethod`, and `cloudflared-windows-amd64.exe`). Double-clicking any launcher while port `8787` is already running opens `host.html` (or `screen.html` for `Open Projector Screen.bat`) without touching the live session.

| Desktop shortcut (optional) | File in repo root | Does |
|---|---|---|
| **Start Pitch Poll** | `Start Pitch Poll.bat` (`server.mjs --fresh`) | Archives the previous session, starts a clean one, opens host panel + projector |
| **Resume Last Session** | `Resume Last Session.bat` (`server.mjs --resume`) | Carries on after a crash; restores a session lost to a mistaken Start |
| **Pitch Poll Projector** | `Open Projector Screen.bat` | Projector in Edge kiosk (`msedge`), full screen, autoplay sound on; starts Pitch Poll if needed |
| (none) | `Start Backup Laptop.bat` (`server.mjs --fresh --mirror --no-browser`) | Copies the online site every 5 s, ready to take over |

## Laptop server options (`node local/server.mjs …`)

| Option | Meaning |
|---|---|
| `--fresh` (default) / `--resume` / `--memory` | Clean session / continue from snapshot + WAL / in-memory test mode (nothing saved; tunnel off) |
| `--port N` | HTTP port (default `8787`; Cloudflare metrics port `20241 + (port - 8787)`) |
| `--home DIR` | Folder for the files the server writes: `local-data/` (snapshots, projector browser profile) and `local/bin/cloudflared.exe`. Default: the repo folder. The desktop app passes its own folder, because an installed program folder is read-only |
| `--data DIR` | Snapshot + `journal.jsonl` folder (default `<home>/local-data/snapshots`; passing `--data` also disables the tunnel unless `--tunnel` is set and skips `local-data/current` migration) |
| `--archive DIR` | External archive folder (default `Documents\Pitch Poll Archive`) |
| `--no-browser` | Don't open the host panel and projector windows (non-Windows users should pass `--no-browser --no-tunnel`) |
| `--tunnel` / `--no-tunnel` | Force Cloudflare HTTP/2 quick tunnel (`cloudflared-windows-amd64.exe`) on / off (default: on for normal/`--resume` runs, off for `--memory` and `--data`) |
| `--mirror` | Backup mode: poll `admin_export` every 5 s from the online site in `app/public/config.js` |
| `--mirror-url URL`, `--mirror-key KEY` | Copy a different online site instead of `app/public/config.js` |
| `PP_HOST_PASS` (environment) | Online host password for `--mirror`, instead of typing it (exits with code `1` if rejected) |

The server stops cleanly (saves, then exits) on Ctrl+C, when its window closes, or when its parent sends the message `stop` (the desktop app does this). `GET /status`, answered to this laptop only, reports the server's mode, addresses and backup state as JSON. See [reference-api.md](reference-api.md#local-server-http-api-cli-environment--storage-localservermjs) for every route and flag.

## Desktop app

The Electron app in `desktop/` runs the host window, the big screen and the laptop backup together, with no command line. It starts `local/server.mjs` itself (with `--home`) and shows its status bar from `/status`. It has an online event (host and big screen for the online site, laptop backup every 5 s, **Switch to this laptop**), an offline event (new session or resume), a health check, setup and handover pages, a "Control from your phone" QR for the host page, and a "Sharing on Zoom" help page. Installer `Pitch Poll Setup 1.0.4.exe` and portable `PitchPoll-portable-1.0.4.exe` (unsigned: SmartScreen shows "More info > Run anyway"). Full guide: [desktop-app.md](desktop-app.md).

## npm scripts

| Command | Does |
|---|---|
| `npm install` | Install dependencies (once per machine) |
| `npm run build` | Build the 6-page static site into `dist/` |
| `npm start` / `npm run resume` | Run `node local/server.mjs --fresh` / `--resume` |
| `npm run dev` | Test server with an in-memory database on `http://localhost:8787` (password `change-me`) |
| `npm run dev:ui` | Hot-reload UI on `http://localhost:5173` (proxies `/rest` and `/config.js` to `http://localhost:8787`) |
| `npm test` | Run `node --test tests/db.test.mjs tests/walk.test.mjs` (database rules and decoy-bar tests) |
| `cd desktop && npm test` | Desktop app tests (16) |
| `cd desktop && npm run e2e` | Desktop app end to end: an offline event and an online event with failover |
| `cd desktop && npm run dist` | Build the installer and the portable program |

## Sound (projector only; phones stay silent)

All **14 sound moment keys** in `app/src/lib/showSound.js` (`MOMENTS` / `DEFAULT_PICKS`):

| Moment key | Trigger | Default |
|---|---|---|
| `suspense` | Voting music loop (speeds up as time runs out) | `rec` (`sounds/drama-loop.ogg` at `-17` dB) |
| `tick` | Clock tick every second while voting is open | `gen` |
| `heartbeat` | Heartbeat pulse in the last 10 seconds | `gen` |
| `votingStart` | Voting opens | `off` |
| `locked` | Time up, votes locked | `gen` |
| `voteDrip` | Soft pluck as votes arrive (rate-limited ~2/s) | `gen` |
| `pitch` | "Now pitching" screen enters | `gen` |
| `transition` | Screen change whoosh (except into reveal/winners) | `gen` |
| `judge` | Reveal: each judge's score (and podium 3rd/2nd; note known `BELLS` bug in `sounds.js:96`, see [../TODOS.md](../TODOS.md)) | `gen` |
| `riser` | Build-up before final score / winner | `gen` |
| `finalHit` | Final score / winner lands | `gen` |
| `applause` | Applause after final hit | `rec` (`sounds/applause.wav`) |
| `fanfare` | Leaderboard / winner fanfare | `rec` (`sounds/running-fanfare.ogg`) |
| `ambient` | Welcome screen ambience loop | `off` |

Host panel → **Sound**: on/off, master volume, and per-moment choice (`generated` / `recorded` / custom upload up to **3 MB** `audio/*` / `off`). Uploads are for tracks the organisers have the right to play. See [howto-customize-sound-and-branding.md](howto-customize-sound-and-branding.md).

## Archives (laptop)

- **External CSV + JSON archive (`Documents\Pitch Poll Archive\<YYYY-MM-DD HH-MM-SS> session\`):** autosaved every 30 s with `standings.csv`, `audience-votes.csv`, `jury-scores.csv`, `host-log.csv`, and `snapshot.json`. When the next `--fresh` session starts (if the prior session had data), it also writes **`database.tar.gz`** into that session folder so `--resume` can restore it. Pitch Poll never deletes anything in the archive folder, and it sits outside the repo folder.
- **Snapshots & WAL (`local-data/snapshots/`):** keeps up to 5 atomic `snap-*.tar.gz` database snapshots plus `fsync`ed `journal.jsonl` vote/score entries.
- **In-DB archives:** Host panel → **New event and archives** lists archived sessions and downloads formatted `.xlsx` workbooks via **Excel record** (3 sheets when `jury_weight = 100`, 4 sheets when `jury_weight < 100`).

## Tests

| Command | Status | What it verifies |
|---|---|---|
| `npm test` | **39/39 passing** on `next` | Voting rules, `jury_weight = 100` & `75`, security, archives, upgrades, and `walk.js` decoy bar in in-memory PGlite (`db.test.mjs` + `walk.test.mjs`) |
| `node tests/mirror_test.mjs` | **Requires `jury_weight < 100` first** | Backup laptop `--mirror` copy, online outage, atomic takeover, never overwritten (calls `cast_vote`, which rejects at default `100`) |
| `node tests/load.mjs <url> <key> <password> [phones=400] [seconds=60]` | **Requires `jury_weight < 100` first** | Simulates N concurrent audience phones against a live project (`cast_vote` rejects at default `100`) |
| `python tests/archive_test.py` | **Stale / failing on `2nd-round`** | Standalone Windows test (`CTRL_BREAK_EVENT`); fails at `cast_vote` (`jury_weight = 100`) and expects 4 per-archive CSV buttons replaced by **Excel record** |
| `python tests/e2e.py` | Runs the full show on `next` (switches audience voting On first) | Playwright run through every page and the whole event |
| `cd desktop && npm test` / `npm run e2e` | **16 passing** / offline and online-failover end to end | The desktop app (see [desktop-app.md](desktop-app.md)) |
| `python tests/sound_test.py`, `stress_event.py`, `full_mock.py`, `demo_show.py` | **Stale / failing on `2nd-round`** | Playwright tests targeting Round 1 mixed mode (`jury_weight < 100`, welcome QR, split logos). Note: `sound_test.py`, `stress_event.py`, `full_mock.py`, and `demo_show.py` headers reference an external `~/.claude/skills/webapp-testing/scripts/with_server.py` helper not in this repo (run `node local/server.mjs --memory --no-browser --port <N>` in a separate terminal instead). |

See [../CONTRIBUTING.md](../CONTRIBUTING.md) and [../TODOS.md](../TODOS.md) for details.

## See also

- [reference-api.md](reference-api.md): complete 31-RPC, HTTP endpoint, and storage specification
- [desktop-app.md](desktop-app.md): the desktop app guide
- [../ARCHITECTURE.md](../ARCHITECTURE.md) — System architecture & diagrams
- [decisions/README.md](decisions/README.md) — Architecture Decision Records (`ADR-001`–`ADR-007`)
- [tutorials/first-local-event.md](tutorials/first-local-event.md) — Operator getting-started tutorial
- [tutorials/local-dev-walkthrough.md](tutorials/local-dev-walkthrough.md) — Developer walkthrough
- [howto-customize-sound-and-branding.md](howto-customize-sound-and-branding.md) — Sound & branding how-to
