# Pitch Poll

Live jury + audience voting for the **Public Health Innovation Challenge (Shark Tank style)**.
Audience scans one QR code and scores each pitch **0 to 10** on a slider; 6 judges score on their own
personal links; the big screen does a countdown and a reveal; everything is publicly auditable.

Design and decisions: [docs/design.md](docs/design.md).

| Page | Who | What |
|---|---|---|
| `index.html` | Audience (QR on the big screen) | Score 0–10, one locked vote per phone per team |
| `jury.html?k=…` | Each judge (printed QR card) | Score each team on the criteria |
| `screen.html` | Projector | Welcome + QR, now pitching, countdown, reveal, leaderboard |
| `host.html` | Organiser (laptop or phone) | Run the show, teams, judges, branding, criteria |
| `results.html` | Anyone | Standings and every judge's scores (the Excel record and the host action log are on the host page) |

## Running it on this laptop (rehearsals, or as the event-day backup)

Two icons on the desktop (also in this folder as `.bat` files):

| Icon | What it does |
|---|---|
| **Start Pitch Poll** | Saves the previous session to `Documents\Pitch Poll Archive`, then starts a clean one. Opens the host panel and projector screen. |
| **Resume Last Session** | After a crash, power cut or closed window: carries on exactly where it stopped. If "Start" was pressed by mistake after a crash, it brings the lost session back from the archive. |
| **Pitch Poll Projector** | Opens the projector screen full screen **with sound already on** (no click). If Pitch Poll isn't running, it starts it. |

- Keep the black window open during the event; close it to stop (the session is saved).
- Saving is crash-safe: a complete snapshot about a second after every change (written whole or not at all, newest 5 kept),
  plus every vote and jury score journalled to disk before the phone is told "recorded". Proof: `tests/archive_test.py`
  kills the program in the middle of a burst of votes and checks that every confirmed vote is still there.
- Turn off "PC boost" / memory-cleanup tools (e.g. Microsoft PC Manager) on the event laptop: they can close programs.
- A clean start keeps teams, judges (so printed jury cards keep working), criteria, branding and password.
  It clears votes, jury scores and the host log.
- Every session has a folder `Documents\Pitch Poll Archive\<date time> session\` with `standings.csv`, `audience-votes.csv`,
  `jury-scores.csv`, `host-log.csv` and `snapshot.json`, saved every 30 s while running. When the next session
  starts it also gets a full `database\` copy. Nothing in it is ever deleted by the program. It is kept outside the program folder on purpose:
  deleting or replacing `pitch-poll` never touches the archives. Desktop shortcut: **Pitch Poll Archive**.
- The same archive is also kept inside the database; the host panel → **New event and archives** lists every
  session with a formatted Excel record (standings, jury scores, audience ballots, host log).
- Phones must be on the same wifi as the laptop. If the wifi blocks devices from reaching each other,
  run the laptop on a phone hotspot.

Proof: `python tests/archive_test.py` (crash, resume, clean start, mistaken Start, downloads: 17 checks).

## Sound

Plays from the projector laptop only (phones stay silent). The projector window opened by the launcher (or the
**Pitch Poll Projector** icon) has sound on by itself. In an ordinary browser tab, the first click or key press turns it on.

| Moment | Default |
|---|---|
| Voting: gong, KBC-style suspense music that speeds up, tick every second, heartbeat in the last 10 s, "lock" stinger, soft pluck as votes arrive | gong recorded, rest generated |
| "Now pitching" sting, screen-change whoosh | generated |
| Reveal: drumroll, a rising chime per judge, build-up, final hit, applause | drumroll + applause recorded, rest generated |
| Leaderboard fanfare | recorded (US Air Force Band, public domain) |
| Welcome-screen ambience | off |

Host panel → **Sound**: on/off, volume, and per moment *generated / recorded / your uploaded file / off*, with preview.
Generated sounds are original (Tone.js). Recorded ones are CC0 / public domain: see `app/public/sounds/CREDITS.md`.
Uploads are for tracks the organisers have the right to play. `soundlab.html` compares every option side by side.
Proof: `tests/sound_test.py` (18 checks).

## Online setup (for the real event) (about 20 minutes)

1. **Create the database.** Sign up at [supabase.com](https://supabase.com) (free) → New project.
2. **Load the schema.** Open `supabase/schema.sql`, change `'change-me'` on the line marked
   `CHANGE THIS PASSWORD` to your host password, then paste the whole file into
   Supabase → SQL Editor → Run.
3. **Build the site.** In this folder: `npm install` then `npm run build`. The finished site is in `dist/`.
4. **Connect it.** Supabase → Project Settings → API. Put the **Project URL** and the **publishable**
   key (or legacy **anon** key) into `dist/config.js` (and `app/public/config.js` so future builds keep it).
   Never use the secret / service_role key here.
5. **Put it online.** Easiest: [app.netlify.com/drop](https://app.netlify.com/drop), drag the `dist` folder onto the page.
6. Open `…/host.html`, log in, fill in **Event, branding and scoring**, **Teams** and **Jury**. Print the jury cards.

## Look and motion

Follows the ACIES 2026 brochure: navy `#03314f` / petrol `#0a5a85` / champagne gold `#c9965e`, the α and IIPH logos,
Gloock + Alegreya type, and the brochure's navy-and-gold wave swoosh.

- **Projector:** live WebGL waves ([ShaderGradient](https://github.com/ruucm/shadergradient) on react-three-fiber) that react
  to the show (calm → voting → urgent last 10 s → reveal). GSAP scene transitions, a live audience average and 0–10 score histogram,
  KBC-style staged reveal (bars → each judge → pause → final score with a gold spark burst). If the laptop can't
  keep 30 fps it automatically falls back to a static gradient.
- **Phones (audience, jury):** no WebGL, so they stay fast: GSAP + [react-bits](https://github.com/DavidHDev/react-bits)
  (SplitText, BlurText, CountUp, ShinyText, StarBorder, ClickSpark), animated brochure waves.
  A "Lock kiya jaaye?" confirmation before every vote.
- **Host / results / jury:** [Lenis](https://github.com/darkroomengineering/lenis) smooth scrolling.
- Everyone with "reduce motion" switched on in their phone settings gets a calm, static version.
- react-bits components are used under their MIT + Commons Clause licence (copy in `app/src/bits/`).

**Projector laptop:** use Chrome or Edge with hardware acceleration on (Settings → System).

## Before the event

- [ ] **Load test** (from this folder): `node tests/load.mjs <project-url> <key> <host-password>`
      must print `LOAD TEST PASSED`. Then in the host panel: *Delete all votes* and delete the "Load test" team.
- [ ] **Rehearsal** with 5–10 real phones (Android + iPhone) and 2 judges on the venue wifi.
- [ ] After the rehearsal: *Delete all votes* (it is recorded in the public log, which is expected).
- [ ] Change the host password from the host panel if you shared it during rehearsal.
- [ ] Open the Supabase project the day before so it is not paused (free projects pause after a week idle).
- [ ] Print a paper backup score sheet for the jury, just in case.

## On the day

1. Projector laptop: open `screen.html`, press **F** for full screen.
2. Host: open `host.html` (can be a phone). For each team:
   **Show on screen → (pitch) → Open voting → (60 s) → Reveal result**.
3. Use **+30 s** if people need more time; **Close voting now** to end early.
4. After the last team: **Screen: leaderboard**.

## Rules the system enforces (not just the screens)

- One vote per phone per team; the first vote is final. Phones keep their id with no expiry.
- Votes are only accepted while the database clock says voting is open.
- Votes and jury scores can't be edited or deleted by anyone, including the host.
  The single exception is *Delete all votes* (for rehearsals), and it is written to the public log.
- Numbers for a team stay hidden until it is revealed, so the results page can't spoil the reveal.
- Every host action is logged publicly with a timestamp.

Limits to know: someone who clears their browser or uses a second phone can vote again.
That's why the audience counts for 25% and the jury for 75%. Keep the host password and jury
cards private: anyone holding them can act as the host or that judge.

## Development

```
npm install
npm test                 # schema + voting rules in an in-memory Postgres
npm run build            # → dist/
npm run dev              # test server with an in-memory database on http://localhost:8787 (password: change-me)
npm run dev:ui           # hot-reload UI on http://localhost:5173 (keep `npm run dev` running for the API)
python tests/e2e.py      # browser run of a whole round, screenshots in tests/shots
node tests/load.mjs http://localhost:8787 local-dev change-me 400 30
```

The dev server is also a fallback: on a laptop on the venue wifi (or a hotspot) phones can use
`http://<laptop-ip>:8787`. Its data lives in memory, so it is lost if the laptop restarts.
