# Reference

## Pages

| Page | Who | What |
|---|---|---|
| `index.html` | Audience (QR on the big screen) | Score each pitch 0–10; one locked vote per phone per team |
| `jury.html?k=…` | Each judge (printed card or host-panel link) | Score each team on the criteria |
| `screen.html` | Projector | Welcome + QR, now pitching, countdown, reveal, leaderboard, winners |
| `host.html` | Organiser (laptop or phone) | Run the show; teams, judges, branding, criteria, sound, archives |
| `results.html` | Anyone | Standings and every judge's scores, for revealed teams only |
| `soundlab.html` | Organiser | Compare every sound option side by side |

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

## Launchers (Windows)

| Desktop icon | File in this folder | Does |
|---|---|---|
| **Start Pitch Poll** | `Start Pitch Poll.bat` (`server.mjs --fresh`) | Archives the previous session, starts a clean one, opens host panel + projector |
| **Resume Last Session** | `Resume Last Session.bat` (`server.mjs --resume`) | Carries on after a crash; restores a session lost to a mistaken Start |
| **Pitch Poll Projector** | `Open Projector Screen.bat` | Projector in Edge, full screen, sound already on; starts Pitch Poll if needed |
| (none) | `Start Backup Laptop.bat` (`server.mjs --fresh --mirror --no-browser`) | Copies the online site every 5 s, ready to take over |

## Laptop server options (`node local/server.mjs …`)

| Option | Meaning |
|---|---|
| `--fresh` (default) / `--resume` / `--memory` | Clean session / continue / in-memory test mode (nothing saved) |
| `--port N` | Port (default 8787) |
| `--data DIR`, `--archive DIR` | Snapshot folder / archive folder (default `Documents\Pitch Poll Archive`) |
| `--no-browser` | Don't open the host panel and projector windows |
| `--tunnel` / `--no-tunnel` | Force the internet address on (tests) / off |
| `--mirror` | Backup mode: copy the online site named in `app/public/config.js` |
| `--mirror-url URL`, `--mirror-key KEY` | Copy a different online site |
| `PP_HOST_PASS` (environment) | Online host password for `--mirror`, instead of typing it |

## npm scripts

| Command | Does |
|---|---|
| `npm install` | Install (once per laptop) |
| `npm run build` | Build the site into `dist/` |
| `npm start` / `npm run resume` | Same as Start Pitch Poll / Resume Last Session |
| `npm run dev` | Test server with an in-memory database on http://localhost:8787 (password `change-me`) |
| `npm run dev:ui` | Hot-reload UI on http://localhost:5173 (keep `npm run dev` running) |
| `npm test` | Database rules and decoy-bar tests |

## Sound (projector only; phones stay silent)

| Moment | Default |
|---|---|
| Voting: drama-score music looping for the whole vote, tick every second, heartbeat in the last 10 s, "lock" stinger, pluck as votes arrive | drama score recorded, rest generated |
| "Now pitching" sting, screen-change whoosh | generated |
| Reveal: a rising chime per judge, build-up, final hit, applause | applause recorded, rest generated |
| Leaderboard fanfare | recorded |
| Welcome-screen ambience | off |

Host panel → **Sound**: on/off, volume, and per moment *generated / recorded / uploaded file / off*. Uploads are for
tracks the organisers have the right to play.

## Archives (laptop)

Each session has a folder in `Documents\Pitch Poll Archive\<date time> session\` with `standings.csv`,
`audience-votes.csv`, `jury-scores.csv`, `host-log.csv` and `snapshot.json`, saved every 30 s. When the next session
starts it also gets a full `database\` copy. The program never deletes anything there, and the folder sits outside
the program folder, so replacing `pitch-poll` never touches it (desktop shortcut: **Pitch Poll Archive**). The
database keeps its own copy too: host panel → **New event and archives**, each with an Excel record.

## Tests

| Command | Proves |
|---|---|
| `npm test` | Voting rules, security, archives, upgrades, backup copy (in-memory Postgres) |
| `node tests/mirror_test.mjs` | Backup laptop: copy, keep copying, online down, takeover, never overwritten |
| `node tests/load.mjs <url> <key> <password> [phones] [seconds]` | The online site holds N phones; every vote counted |
| `python tests/stress_event.py` | 4 teams, 4 judges, 500 phones, real timer, through the real pages |
| `python tests/archive_test.py` | Crash, resume, clean start, mistaken Start: no confirmed vote lost |
| `python tests/sound_test.py` | Right sounds at the right moments; host sound settings |
| `python tests/e2e.py`, `full_mock.py`, `demo_show.py` | A round / a full 10-team event / a recorded demo |

The Python tests need Playwright. Each file's first lines give the exact command (most start a test server first).
