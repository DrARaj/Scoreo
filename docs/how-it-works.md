# How Pitch Poll works

## One site, two ways to run it

The site is built once (`npm run build` → `dist/`). Every page talks to the database through the same small set of
functions (`/rest/v1/rpc/…`), so the same build runs in both modes. Only `config.js` decides where those calls go.

- **Online:** Netlify serves `dist/`; Supabase (hosted Postgres) runs `supabase/schema.sql`. No laptop is involved.
- **Laptop (Windows):** `local/server.mjs` serves `dist/` and runs the same `schema.sql` in an in-memory Postgres (PGlite). It
  answers the same function calls as Supabase and hands out its own `config.js`. The `.bat` launchers, Edge kiosk projector (`msedge`), and auto-downloaded `cloudflared-windows-amd64.exe` target Windows; on other OSes run `node local/server.mjs --no-browser --no-tunnel`.

See [../ARCHITECTURE.md](../ARCHITECTURE.md) and [reference-api.md](reference-api.md) for full technical details.

## Scoring

- Audience: each phone scores a team 0–10. Audience score = average × 10 (out of 100).
- Jury: each judge's total ÷ maximum × 100, averaged over the judges who scored.
- Final = jury × weight + audience × (100 − weight). The weight defaults to 100% jury (round 2: jury only, see
  [round-2.md](round-2.md)) and is editable by the host. At 100 the audience page, QR, counts and columns are hidden
  and `cast_vote` refuses audience votes; below 100 the audience works as before (round 1 used 75%).

## Rules the database enforces (not just the screens)

- One vote per phone per team (`primary key (team_id, device_id)`); the first vote is final.
- Votes are accepted only while the database clock says voting is open. Every countdown uses the server's
  clock, so a phone with a wrong clock, or a Zoom viewer a few seconds behind, still sees the true time left.
- Votes and jury scores can't be edited or deleted by anyone, the host included. The one exception is
  **Start new event**, which archives everything first and is written to the host log.
- A team's numbers stay hidden until it is revealed: the projector shows a moving decoy bar while voting, and the
  results page shows only revealed teams.
- Every host action is logged with a timestamp. Exports show each phone as an anonymous code, not its id.

**Limits:** a phone keeps its id in browser `localStorage` (`pp_device`) plus a 10-year cookie backup, so clearing browser data or using a second phone allows another
vote. That is why round 1 let the audience count for only 25%, and round 2 not at all. Anyone holding the host password or a jury card can act
as the host or that judge, so keep them private.

## Why phones poll

Phones ask for the state (`get_state`) every 1–1.5 s while voting and every 2.5–4 s otherwise, with random spread so they don't
arrive in lockstep. This needs no open connection per phone, works through every network and tunnel, and pauses
while the page is hidden. Other screens poll on fixed schedules suited to their count: projector 1 s (`get_state`) / 2 s (`get_results`), host 1.5 s, jury 4 s, results 5 s. Measured on the laptop with 500 phones: typical answer 2 ms, 95% within 14 ms. See [ADR-002](decisions/ADR-002-adaptive-http-polling-over-realtime-websockets.md).

## Keeping votes safe on the laptop

The laptop's database lives in memory and is saved as whole snapshots (`snap-*.tar.gz`) about a second after every change. Each
snapshot is written to a temporary file, flushed to disk, then renamed, so a snapshot is always complete or absent
(the newest 5 are kept). Every vote and jury score is also written and `fsync`ed to `journal.jsonl` on disk **before** the phone is told
"recorded". After a crash, the newest snapshot is loaded and the journal re-applied, without doubling anything. See [ADR-003](decisions/ADR-003-in-memory-pglite-snapshots-and-wal-journal.md).

## The laptop's internet address and its limit

Phones on mobile data can't reach a laptop's wifi address, so the laptop also opens a free Cloudflare quick tunnel
(`https://….trycloudflare.com`, using `--protocol http2` so campus networks that block QUIC/UDP still connect). The QR uses it once it works. Two measured facts shape how far this goes:

- The tunnel refuses anything past **200 requests in progress** (HTTP 429) and stores no copies of the site's files,
  so every phone downloads the whole voting page from the laptop: **~654 KB transferred over HTTP with gzip (~1.11 MB uncompressed)** — broken down into ~193 KB gzipped (~562 KB raw) HTML/JS/CSS, ~276 KB gzipped (~359 KB raw) brand logos/favicon, and ~185 KB self-hosted `.woff2` fonts. Heavy projector and host export chunks (`ShaderBg` ~1.16 MB raw and `exceljs` ~929 KB raw) are split out and never downloaded by phones.
- 500 phones loading at once is about **327 MB** through one laptop's upload: up to a minute if everyone scans in the
  same 15 seconds. Spread over 3 minutes, measured: typical load 0.8 s, 95% within 4.3 s.

To survive this, `heal.js` retries refused `<img>` elements up to 5 times and reloads the voting page via `window.name` (up to 12 tries with jittered backoff) if a script, stylesheet, or `config.js` fails, while `api.js` retries HTTP `429` RPC calls up to 4 times with jittered backoff. A 429 means the request never reached the laptop, so resending is safe. That
is why online mode is recommended for large crowds: Netlify has neither limit. See [ADR-004](decisions/ADR-004-cloudflare-quick-tunnel-http2-and-429-self-healing.md) and [ADR-006](decisions/ADR-006-split-bundle-webgl-projector-and-decoy-voting-bar.md).

## Look and motion

The palette (navy `#03314f`, petrol `#0a5a85`, champagne gold `#c9965e`), Gloock/Alegreya typography, and navy-and-gold wave swoosh follow the ACIES 2026 brochure; on `2nd-round`, the credit rail shows the 4 partner logos (`IIPHG`, `PHG-TBI`, `SGHI`, `NSPHI`) with `Round 2` labels and keeps `alpha.svg` as favicon-only. Design decisions: [design.md](design.md).

- **Projector:** live WebGL waves (ShaderGradient on react-three-fiber) that follow the show (`idle` → `voting` → `urgent`
  last 10 s → `reveal` → `leaderboard`), GSAP scene changes, and a staged reveal: in mixed mode (`jury_weight < 100`), audience bar → each judge → pause → jury/audience/final score; in Round 2 jury-only mode (`jury_weight = 100`), the audience bar and breakdown boxes are omitted (`each judge → pause → final score + gold sparks`). If the
  laptop can't keep 30 frames a second it switches to a static gradient by itself.
- **Phones:** no WebGL, so they stay fast: in Round 2 (`jury_weight = 100`), phones show `"This round is scored by the jury only"`; when `jury_weight < 100`, phones show the 0–10 slider with GSAP/react-bits effects and a `"Lock kiya jaaye?"` confirmation before every vote.
- Anyone with "reduce motion" switched on in their phone settings gets a calm, static version.

## The backup laptop

**Start Backup Laptop.bat** runs the laptop server with `--mirror`. Every 5 s it calls `admin_export` on the online site
(host password required) and replaces its own copy with the result (`app.import_state`): teams, judges with their
card codes, every vote and score, the log, uploaded sounds and the password. Large sound files are fetched only
when they change.

The first change that succeeds on the laptop (a host action, a vote, a jury score) ends the copying. It happens
inside the database queue, so no copy can land after it, and nothing done on the laptop can be overwritten. The
takeover is written to the host log. See [ADR-005](decisions/ADR-005-active-passive-laptop-mirror-with-atomic-takeover.md) and [ADR-007](decisions/ADR-007-configurable-jury-weight-and-round-2-jury-only-default.md).
