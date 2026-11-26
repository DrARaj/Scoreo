# How to customize sound and branding

Configure projector audio cues across all 14 show moments, upload custom audio tracks, and update the event title, colours, jury weight, and scoring criteria.

## Prerequisites

- A running Pitch Poll instance (local via `npm start` / `npm run dev` or online on Netlify + Supabase)
- The host password (`change-me` on a fresh local database)
- Optional custom audio files (`mp3`, `ogg`, `wav`, or `m4a`), each **3 MB or smaller** (`<= 3,145,728` bytes)
- Node.js + `npm run build` if you need to replace compiled static brand images (`app/public/brand/`)

---

## Steps

## Audition sounds in Sound Lab

1. Open `soundlab.html` (from `host.html` → **Sound** → **Sound Lab**, or directly at `/soundlab.html`).
2. Click **▶** next to any moment or use **▶ Hear a 20-second vote** and **▶ Hear a reveal** to audition cues together. Use **■ Stop loops** to silence looping previews.
3. Click **Copy picks** if you want a JSON export of your choices.

> **Note:** `soundlab.html` is an offline sandbox—"Nothing here changes the live show." Your selections are stored in browser `localStorage` under `pp_sound_picks`. Because `app/public/sound-lab/` is gitignored and absent by default (`sound-lab/manifest.json` is optional), Sound Lab shows only the built-in generated (`gen`) and `off` options unless you add your own local `app/public/sound-lab/manifest.json` and candidate files.

---

## Configure projector sound and upload custom audio

Sound plays from the **projector screen** (`screen.html`) only; audience and judge phones stay silent.

1. Open `host.html`, log in, and expand **Sound**.
2. Set global controls:
   - Toggle **Projector sound on** (`sound.enabled`)
   - Drag **Volume** (`0–100%`, stored as `0–1`)
3. For each of the **14 show moments** (`app/src/lib/showSound.js`), pick one of four modes (`gen`, `rec`, `custom`, `off`) and click **▶ Preview** to test it on your device:

| Moment key | Host UI label | Loop | Default mode |
|---|---|---|---|
| `suspense` | Voting music (speeds up as time runs out) | Yes | `rec` (`drama-loop.ogg`) |
| `tick` | Clock tick every second | No | `gen` |
| `heartbeat` | Heartbeat in the last 10 seconds | No | `gen` |
| `votingStart` | Voting opens | No | `off` |
| `locked` | Time up, votes locked | No | `gen` |
| `voteDrip` | Votes coming in | No | `gen` |
| `pitch` | "Now pitching" | No | `gen` |
| `transition` | Screen change whoosh | No | `gen` |
| `judge` | Reveal: each judge's score | No | `gen` |
| `riser` | Build-up from the audience score to the final score (and before the winner) | No | `gen` |
| `finalHit` | Final score lands | No | `gen` |
| `applause` | Applause | No | `rec` (`applause.wav`) |
| `fanfare` | Leaderboard fanfare | No | `rec` (`running-fanfare.ogg`) |
| `ambient` | Welcome screen ambience | Yes | `off` |

4. **Upload a custom audio clip** (optional):
   - Click **Upload…** in a moment's row and choose an audio file (`audio/*`, MIME matching `^audio/[a-z0-9.+-]+$`, file size `<= 3 MB`).
   - The browser base64-encodes the file and calls `admin_set_custom_sound` (enforcing `<= 4,200,000` base64 characters; `local/server.mjs` caps HTTP request bodies at `6,000,000` bytes). Once uploaded, the host automatically switches that moment to **Your uploaded file** (`custom`), and `--mirror` backups replicate it automatically.
   - Click **Remove** to delete a custom file from `app.custom_sounds` (if `custom` was selected, the row switches back to `gen`).

> **Licence attribution note:** Although `host.html` UI text says `"Every recorded sound is CC0 or public domain"`, `app/public/sounds/CREDITS.md` records that `applause.wav` is CC0, `drama-loop.ogg` is the organiser's own work, and `running-fanfare.ogg` is **CC BY 4.0** (Kevin MacLeod, incompetech.com — retain attribution when using the recorded `fanfare`).

---

## Customize event title, colours, jury weight, and scoring criteria

1. In `host.html`, expand **Event, branding and scoring**.
2. Edit any runtime field:
   - **Event title** (`title`, required) and **Subtitle** (`subtitle`)
   - **Main colour** (`color_primary`, updates CSS `--brand`) and **Gold / highlight** (`color_accent`, updates CSS `--gold`)
   - **Jury weight in final score (%)** (`0–100`; `100` enables Round 2 jury-only mode and hides all audience voting UI; `< 100` enables audience `0–10` voting and QR codes)
   - **Jury criteria** (one per line as `Name | max marks`, e.g. `Innovation | 10`; every `max` must be `> 0`)
3. Click **Save event settings**.

> **Important limitations:**
> - **Criteria changes after scoring:** Editing criteria after any judge has submitted scores is allowed, but recorded in the public host log as `criteria_changed_after_scoring`.
> - **`logo_url` has no UI:** `app.event.logo_url` exists in the database schema (`supabase/schema.sql`), but `host.html` has no input field for it and no page renders `logo_url`.
> - **Static assets require a rebuild:** Partner credit logos (`app/public/brand/iiph.png`, `phgtbi.png`, `sghi.svg`, `nsphi.png`), the welcome background (`campus.webp`), the favicon (`alpha.svg`), the `ROUND` badge (`app/src/ui.jsx`), and secondary palette variables (`app/src/styles.css`) are compiled/static files. To change them, edit the files and run `npm run build` (and redeploy `dist/` if online).

---

## Verification

1. Open `screen.html` and `results.html` (and reload if already open) to confirm the updated **Event title**, **Subtitle**, and `--brand` / `--gold` colours appear.
2. If you changed **Jury weight in final score (%)** below `100`, verify the QR code appears on `screen.html` and the `0–10` meter appears on `index.html`; if `100`, verify `index.html` displays `"This round is scored by the jury only"`.
3. Open a `jury.html?k=<token>` link when a team is open for scoring and verify the criterion names and maximums match your **Jury criteria** list.
4. On `screen.html`, ensure sound is unlocked (click or press **F**), trigger a moment or **▶ Preview** in `host.html`, and check `window.__ppSound` in browser DevTools to confirm the expected `{ at, m, c }` entries were logged.

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `judge` moment is silent in Host preview/projector, or throws `BELLS is not defined` in `soundlab.html` | Known bug in `app/src/lib/sounds.js:96`: `judgeChime()` references an undefined `BELLS` array (caught and logged as a warning in `showSound.js`; unhandled on single-play ▶ in `SoundLab.jsx`). | In `host.html` → **Sound**, upload a custom audio file for **Reveal: each judge's score** (`judge`), or set `judge` to **Off**. |
| Custom upload rejected (`That file is over 3 MB` or `Choose an audio file`) | File MIME is not `audio/*` (`^audio/[a-z0-9.+-]+$`) or file exceeds 3 MB / `4,200,000` base64 chars. | Re-encode to `.ogg` or `.mp3` at a lower bitrate so the file stays well under 3 MB, then upload again. |
| Projector plays no audio in a normal browser tab | Browser autoplay policy blocks Web Audio until a user gesture. | Click anywhere on `screen.html` or press **F** to dismiss `"Click anywhere or press F to turn on sound"`, or launch via `Open Projector Screen.bat` (Edge `--autoplay-policy=no-user-gesture-required`). |
| Sound Lab only lists generated and "No sound here" options | `app/public/sound-lab/manifest.json` is gitignored and optional, so it is absent in a clean checkout. | This is expected; use **host.html → Sound** to pick between `gen`, `rec`, `custom`, and `off`, or add your own `app/public/sound-lab/manifest.json`. |

---

## Related

- [Operator reference](reference.md) — pages, launchers, sound summary, and archives
- [API, local server, storage, and library reference](reference-api.md) — `admin_set_event`, `admin_set_sound`, `admin_set_custom_sound`, and `window.__ppSound`
- [Round 2 jury-only guide](round-2.md) — toggling between `jury_weight = 100` and audience voting
