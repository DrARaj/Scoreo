# How to customize sound and branding

Configure projector audio cues across all 14 show moments, upload custom audio tracks, and update the event text, round / stage, logos, colours, audience voting and scoring criteria.

## Prerequisites

- A running Pitch Poll instance (local via `npm start` / `npm run dev` or online on Netlify + Supabase)
- The host password (`change-me` on a fresh local database)
- Optional custom audio files (`mp3`, `ogg`, `wav`, or `m4a`), each **3 MB or smaller** (`<= 3,145,728` bytes)
- Node.js + `npm run build` only if you need to change compiled static files (the welcome background or favicon); text lines and logos are edited on the host page

---

## Steps

## Audition sounds in Sound Lab

1. Open `soundlab.html` (from `host.html` → **Sound** → **Sound Lab**, or directly at `/soundlab.html`).
2. Click **▶** next to any moment or use **▶ Hear a 20-second vote** and **▶ Hear a reveal** to audition cues together. Use **■ Stop loops** to silence looping previews.
3. Click **Copy picks** if you want a JSON export of your choices.

> **Note:** `soundlab.html` is an offline sandbox,"Nothing here changes the live show." Your selections are stored in browser `localStorage` under `pp_sound_picks`. Because `app/public/sound-lab/` is gitignored and absent by default (`sound-lab/manifest.json` is optional), Sound Lab shows only the built-in generated (`gen`) and `off` options unless you add your own local `app/public/sound-lab/manifest.json` and candidate files.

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

> **Licence attribution note:** Although `host.html` UI text says `"Every recorded sound is CC0 or public domain"`, `app/public/sounds/CREDITS.md` records that `applause.wav` is CC0, `drama-loop.ogg` is the organiser's own work, and `running-fanfare.ogg` is **CC BY 4.0** (Kevin MacLeod, incompetech.com: retain attribution when using the recorded `fanfare`).

---

## Customize the event text, round / stage, logos, colours and scoring

All of this is stored in the database, so you edit it on the host page. No code change and no rebuild. For the full event routine see [How to run a new event, round or year](howto-run-a-new-event.md).

1. In `host.html`, expand **Event, branding and scoring**. It is grouped. A **live preview** beside the form (the 16:9 big-screen welcome page, plus a phone header and footer) updates while you type, before you save.
2. Edit the fields:
   - **Event**: **Event title** (required), **Subtitle**, and **Round / stage** (for example `Round 2`, `Semi-final`, `Grand Finale`; up to 200 characters; empty hides it).
   - **Big screen and pages**: **Welcome line** (big screen, under the subtitle), **Theme line** (big screen, shown in quotes) and **Footer line** (bottom of the phone, jury and results pages). Each is up to 200 characters. **An empty line is hidden everywhere.**
   - **Colours**: **Main colour** (`color_primary`, CSS `--brand`) and **Highlight colour** (`color_accent`, CSS `--gold`).
   - **Scoring**: **Audience voting** **On** or **Off**, **Jury share of the final score (%)** (shown only when On; `0–99`, and switching On starts at 75), and **Jury criteria** (one per line as `Name | max marks`, e.g. `Innovation | 10`; every `max` must be `> 0`). Off means `jury_weight = 100`: the QR code and all audience figures are hidden and the database refuses phone votes.
3. Click **Save event settings**. Saving the text lines raises the branding revision, so open pages fetch the new text and logos within a few seconds.

### Logos

1. Expand the **Logos** card. The logos appear, left to right, on the big screen, every phone, the jury and results pages, the printed jury cards and the Excel record. A preview above the table shows the row.
2. Click **Upload logo…** and choose a PNG, JPG, SVG or WebP file. **Each file must be 1 MB or smaller** (the database stores up to 1,400,000 base64 characters), and **at most 16 logos** are allowed. The image must not be extremely long or thin (width between 0.2 and 8 times its height).
3. In the table, set each logo's **Name** and **Heading**. **Logos next to each other with the same heading form one group** under that heading (for example "Organised by"). Leave the heading empty for no heading.
4. Set **Size** to **Normal** or **Large**. **Large** makes a logo about twice the size of the others.
5. Use the arrows in **Order** to move a logo left or right. **Replace image** swaps the picture and keeps the name, heading and size. **Delete** removes the logo from every page.

The database starts with four logos: IIPH, PHG-TBI (Large) and SGHI, all under the heading "Organised by", then NSPHI with no heading. They are added once and are not added again if you delete them.

> **Limitations:**
> - **Criteria changes after scoring:** Editing criteria after any judge has submitted scores is allowed, but recorded in the public host log as `criteria_changed_after_scoring`.
> - **`logo_url` is not used:** `app.event.logo_url` exists in the schema, but no page renders it. Use the **Logos** card.
> - **Still static files:** the welcome background (`campus.webp`), the favicon (`alpha.svg`) and secondary palette variables (`app/src/styles.css`) are compiled files. To change them, edit the files and run `npm run build` (and redeploy if online).

---

## Verification

1. Open `screen.html` and `results.html` (and reload if already open) to confirm the updated **Event title**, **Subtitle**, **Round / stage**, **Welcome line**, **Theme line**, **Footer line**, logos and `--brand` / `--gold` colours appear. Compare them with the live preview.
2. If **Audience voting** is On (`jury_weight` below `100`), verify the QR code appears on `screen.html` and the `0–10` meter appears on `index.html`; if Off, verify `index.html` displays `"This round is scored by the jury only"`.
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

- [Operator reference](reference.md): pages, launchers, sound summary, and archives
- [API, local server, storage, and library reference](reference-api.md): `admin_set_event`, `admin_set_sound`, `admin_set_custom_sound`, and `window.__ppSound`
- [How to run a new event, round or year](howto-run-a-new-event.md): the full routine for a new event
- [Round 2 jury-only guide](round-2.md): the Round 2 plan and the audience On/Off setting
