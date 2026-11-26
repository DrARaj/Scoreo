# Reference

## Pages

| Page | Who | What |
|---|---|---|
| `index.html` | Audience (QR on the big screen when `jury_weight < 100`) | Shows `"This round is scored by the jury only"` when `jury_weight = 100`; otherwise 0–10 score slider (one locked vote per phone per team). Includes `heal.js` self-healing loader. |
| `jury.html?k=…` | Each judge (printed card or host-panel link) | Score each team on the criteria (`noindex`). |
| `screen.html` | Projector | Welcome (with QR if `jury_weight < 100`), now pitching, countdown, reveal, leaderboard, winners. |
| `host.html` | Organiser (laptop or phone) | Run the show; teams, jury, sound, branding/criteria/weight, Excel records, archives (`noindex`). |
| `results.html` | Anyone | Standings and every judge's scores, for revealed teams only (hides audience columns when `jury_weight = 100`). |
| `soundlab.html` | Organiser (offline audition tool) | Compare generated, core recorded, and optional `app/public/sound-lab/manifest.json` (`gitignored`) sounds side by side. |

## Branding and logos (host page)

Everything a new event, year or round needs is set on the host page; no code change and no second database.

| Host page section | Setting | Shows on |
|---|---|---|
| Event, branding and scoring | **Audience voting** On / Off (Off = jury only: no QR, phones cannot vote) | every page, Excel record |
| | **Jury weight** (only when audience voting is on) | final score |
| | **Round label** (e.g. "Round 2", "Final") | big screen, phone / jury / results headers, Excel record, archive list |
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
| `--data DIR` | Snapshot + `journal.jsonl` folder (default `local-data/snapshots`; passing `--data` also disables the tunnel unless `--tunnel` is set and skips `local-data/current` migration) |
| `--archive DIR` | External archive folder (default `Documents\Pitch Poll Archive`) |
| `--no-browser` | Don't open the host panel and projector windows (non-Windows users should pass `--no-browser --no-tunnel`) |
| `--tunnel` / `--no-tunnel` | Force Cloudflare HTTP/2 quick tunnel (`cloudflared-windows-amd64.exe`) on / off (default: on for normal/`--resume` runs, off for `--memory` and `--data`) |
| `--mirror` | Backup mode: poll `admin_export` every 5 s from the online site in `app/public/config.js` |
| `--mirror-url URL`, `--mirror-key KEY` | Copy a different online site instead of `app/public/config.js` |
| `PP_HOST_PASS` (environment) | Online host password for `--mirror`, instead of typing it (exits with code `1` if rejected) |

## npm scripts

| Command | Does |
|---|---|
| `npm install` | Install dependencies (once per machine) |
| `npm run build` | Build the 6-page static site into `dist/` |
| `npm start` / `npm run resume` | Run `node local/server.mjs --fresh` / `--resume` |
| `npm run dev` | Test server with an in-memory database on `http://localhost:8787` (password `change-me`) |
| `npm run dev:ui` | Hot-reload UI on `http://localhost:5173` (proxies `/rest` and `/config.js` to `http://localhost:8787`) |
| `npm test` | Run `node --test tests/db.test.mjs tests/walk.test.mjs` (database rules and decoy-bar tests) |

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

| Command | Status on `2nd-round` | What it verifies |
|---|---|---|
| `npm test` | **30/30 passing** | Voting rules, `jury_weight = 100` & `75`, security, archives, upgrades, and `walk.js` decoy bar in in-memory PGlite (`db.test.mjs` + `walk.test.mjs`) |
| `node tests/mirror_test.mjs` | **Requires `jury_weight < 100` first** | Backup laptop `--mirror` copy, online outage, atomic takeover, never overwritten (calls `cast_vote`, which rejects at default `100`) |
| `node tests/load.mjs <url> <key> <password> [phones=400] [seconds=60]` | **Requires `jury_weight < 100` first** | Simulates N concurrent audience phones against a live project (`cast_vote` rejects at default `100`) |
| `python tests/archive_test.py` | **Stale / failing on `2nd-round`** | Standalone Windows test (`CTRL_BREAK_EVENT`); fails at `cast_vote` (`jury_weight = 100`) and expects 4 per-archive CSV buttons replaced by **Excel record** |
| `python tests/sound_test.py`, `stress_event.py`, `e2e.py`, `full_mock.py`, `demo_show.py` | **Stale / failing on `2nd-round`** | Playwright tests targeting Round 1 mixed mode (`jury_weight < 100`, welcome QR, split logos). Note: `sound_test.py`, `stress_event.py`, `full_mock.py`, and `demo_show.py` headers reference an external `~/.claude/skills/webapp-testing/scripts/with_server.py` helper not in this repo (run `node local/server.mjs --memory --no-browser --port <N>` in a separate terminal instead). |

See [../CONTRIBUTING.md](../CONTRIBUTING.md) and [../TODOS.md](../TODOS.md) for details.

## See also

- [reference-api.md](reference-api.md) — Complete 25-RPC, HTTP endpoint, and storage specification
- [../ARCHITECTURE.md](../ARCHITECTURE.md) — System architecture & diagrams
- [decisions/README.md](decisions/README.md) — Architecture Decision Records (`ADR-001`–`ADR-007`)
- [tutorials/first-local-event.md](tutorials/first-local-event.md) — Operator getting-started tutorial
- [tutorials/local-dev-walkthrough.md](tutorials/local-dev-walkthrough.md) — Developer walkthrough
- [howto-customize-sound-and-branding.md](howto-customize-sound-and-branding.md) — Sound & branding how-to
